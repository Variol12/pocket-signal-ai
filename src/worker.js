const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const PROVIDER="https://biquote.io";
const TIMEFRAMES={"1min":{api:"1m",seconds:60,label:"1 minute"},"5min":{api:"5m",seconds:300,label:"5 minutes"},"15min":{api:"15m",seconds:900,label:"15 minutes"}};

async function providerJson(path){
  const response=await fetch(PROVIDER+path,{headers:{accept:"application/json"},signal:AbortSignal.timeout(12000)});
  const body=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(body.message||body.error||"Market data provider returned HTTP "+response.status+".");
  return body;
}
async function loadSymbols(){
  const rows=await providerJson("/api/active");
  if(!Array.isArray(rows))throw new Error("The market provider returned an invalid symbol list.");
  const symbols=rows.filter(x=>x&&typeof x.name==="string"&&["forex","commodity"].includes(String(x.type||"forex").toLowerCase()))
    .map(x=>({symbol:x.name,name:x.description||x.name,type:x.type||"Forex"}))
    .sort((a,b)=>a.name.localeCompare(b.name));
  if(!symbols.length)throw new Error("No forex or commodity pairs are available right now.");
  return symbols;
}
function ema(values,period){
  const k=2/(period+1);let current=values[0];
  return values.map((v,i)=>{current=i===0?v:v*k+current*(1-k);return current;});
}
function calculateRsi(values,period=14){
  let gains=0,losses=0;
  for(let i=1;i<=period;i++){const d=values[i]-values[i-1];gains+=Math.max(d,0);losses+=Math.max(-d,0);}
  let avgGain=gains/period,avgLoss=losses/period;
  for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];avgGain=(avgGain*(period-1)+Math.max(d,0))/period;avgLoss=(avgLoss*(period-1)+Math.max(-d,0))/period;}
  if(avgLoss===0)return 100;
  return 100-(100/(1+avgGain/avgLoss));
}
function buildSignal(candles,symbol,interval){
  const closes=candles.map(c=>c.close);
  const fast=ema(closes,9),slow=ema(closes,21),macdFast=ema(closes,12),macdSlow=ema(closes,26);
  const macd=macdFast.map((v,i)=>v-macdSlow[i]),macdSignal=ema(macd,9);
  const histogram=macd.map((v,i)=>v-macdSignal[i]);
  const rsi=calculateRsi(closes),last=candles[candles.length-1],previous=candles[candles.length-2];
  let up=0,down=0;
  if(fast.at(-1)>slow.at(-1))up+=2;else down+=2;
  if(last.close>fast.at(-1))up++;else down++;
  if(histogram.at(-1)>0&&histogram.at(-1)>=histogram.at(-2))up+=2;
  else if(histogram.at(-1)<0&&histogram.at(-1)<=histogram.at(-2))down+=2;
  if(rsi>=52&&rsi<70)up++;else if(rsi<=48&&rsi>30)down++;
  if(last.close>last.open&&last.close>previous.close)up++;
  else if(last.close<last.open&&last.close<previous.close)down++;
  const action=up===down?(last.close>=previous.close?"UP":"DOWN"):(up>down?"UP":"DOWN");
  return {action,symbol,interval,candleTime:new Date(last.time*1000).toISOString(),generatedAt:new Date().toISOString(),dataSource:"Independent forex market feed"};
}
async function analyze(symbol,interval){
  const tf=TIMEFRAMES[interval];
  if(!tf)throw new Error("Select a valid timeframe.");
  if(!/^[A-Za-z0-9._-]{3,24}$/.test(symbol))throw new Error("Select a valid market pair.");
  const payload=await providerJson("/api/"+encodeURIComponent(symbol)+"/ohlc?interval="+tf.api+"&limit=180");
  if(!Array.isArray(payload.bars))throw new Error("No candle data was returned for "+symbol+".");
  const bars=payload.bars.filter(b=>b&&b.isOpen!==true)
    .map(b=>({time:Date.parse(b.openTime)/1000,open:Number(b.open),high:Number(b.high),low:Number(b.low),close:Number(b.close)}))
    .filter(b=>Number.isFinite(b.time)&&[b.open,b.high,b.low,b.close].every(Number.isFinite))
    .sort((a,b)=>a.time-b.time);
  const candles=bars.filter((b,i)=>i===0||b.time!==bars[i-1].time);
  const contiguous=[];
  for(let i=candles.length-1;i>=0;i--){
    if(contiguous.length&&candles[i+1].time-candles[i].time!==tf.seconds)break;
    contiguous.unshift(candles[i]);
  }
  if(contiguous.length<40)throw new Error("Not enough completed candles for "+symbol+". Only "+contiguous.length+" consecutive candles are available; 40 are required.");
  const newest=contiguous[contiguous.length-1],age=Date.now()/1000-(newest.time+tf.seconds);
  if(age>tf.seconds*2.5||age< -tf.seconds)throw new Error("The latest completed candle is not fresh. No signal was generated.");
  return buildSignal(contiguous,symbol,interval);
}
const HTML=`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#080d18"><title>Pocket Signal AI</title><style>
:root{color-scheme:dark;--bg:#080d18;--panel:#111c2e;--line:#263650;--muted:#91a1ba;--blue:#82a9ff;--green:#35d6a0;--red:#ff647c}*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 80% -20%,#20365d,transparent 45%),var(--bg);color:#eef4ff;font-family:system-ui,-apple-system,Segoe UI,sans-serif}.wrap{max-width:680px;margin:auto;padding:20px 16px}header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--line);padding:8px 0 20px}.brand{display:flex;align-items:center;gap:11px}.logo{width:43px;height:43px;border-radius:13px;background:linear-gradient(135deg,#79a6ff,#3e5ed7);display:grid;place-items:center;font-weight:900}.brand b{font-size:13px;letter-spacing:1px}.brand small{display:block;color:var(--muted);font-size:9px;letter-spacing:1px;margin-top:4px}.status{font-size:11px;color:var(--muted)}.dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#d8a84e;margin-right:6px}main{padding-top:30px}.eyebrow{font-size:10px;letter-spacing:1.5px;color:var(--blue);font-weight:800}.hero h1{font-size:clamp(34px,8vw,50px);margin:8px 0;line-height:1.05}.hero p,.sub{color:var(--muted);font-size:13px}.panel{background:linear-gradient(145deg,#142139,#0e1727);border:1px solid var(--line);border-radius:16px;padding:19px;margin:18px 0}.controls{display:grid;grid-template-columns:1fr 1fr;gap:14px}.field label{display:block;color:var(--muted);font-size:10px;letter-spacing:1px;margin-bottom:8px}select{width:100%;padding:14px 12px;border-radius:10px;border:1px solid #344765;background:#0a1424;color:#fff;font-size:14px}button{width:100%;grid-column:1/-1;border:0;border-radius:10px;background:#5c86f6;color:white;font-weight:850;letter-spacing:.5px;padding:16px;cursor:pointer}button:disabled{opacity:.55}.result-head{display:flex;align-items:center;justify-content:space-between}.result-head h2{font-size:17px;margin:5px 0}.tag{font-size:10px;border:1px solid var(--line);border-radius:20px;padding:7px 10px;color:#b5c7e7}.signal{text-align:center;padding:28px 0 20px;border-bottom:1px solid var(--line);font-size:clamp(74px,20vw,108px);font-weight:950;letter-spacing:-4px}.up{color:var(--green)}.down{color:var(--red)}.signal-sub{text-align:center;color:var(--muted);font-size:13px;margin-top:12px}.time{font-size:11px;color:var(--muted);margin:14px 0 0}.notice{font-size:11px;line-height:1.6;color:#e8d7ad;background:#2a2316;border:1px solid #66532d;border-radius:12px;padding:14px}.notice p{margin:6px 0 0}footer{text-align:center;color:#65758f;font-size:9px;letter-spacing:1px;padding:16px}@media(max-width:460px){.wrap{padding:14px 12px}.panel{padding:15px}.controls{grid-template-columns:1fr}}
</style></head><body><div class="wrap"><header><div class="brand"><div class="logo">PS</div><div><b>POCKET SIGNAL AI</b><small>LIVE MARKET DIRECTION</small></div></div><div class="status"><i class="dot" id="dot"></i><span id="status">Connecting</span></div></header><main><section class="hero"><div class="eyebrow">MARKET SIGNAL</div><h1 id="pairTitle">Loading markets…</h1><p>Choose a pair and timeframe. The bot returns UP or DOWN only.</p></section><section class="panel controls"><div class="field"><label>MARKET PAIR</label><select id="pair"><option>Loading…</option></select></div><div class="field"><label>TIMEFRAME</label><select id="timeframe"><option value="1min">1 minute</option><option value="5min" selected>5 minutes</option><option value="15min">15 minutes</option></select></div><button id="go">GET SIGNAL</button></section><section class="panel"><div class="result-head"><div><div class="eyebrow">LATEST RESULT</div><h2 id="resultPair">Waiting for pair</h2></div><span class="tag" id="tag">READY</span></div><div class="signal" id="signal">—</div><div class="signal-sub" id="message">The next signal will appear here.</div><p class="time" id="time">No signal generated yet</p></section><section class="notice"><b>Important market-data limitation</b><p>This uses independent forex/CFD candles, not Pocket Option's private chart or OTC prices. The broker's prices may differ. Signals are not guaranteed and do not place trades.</p></section></main><footer>UP / DOWN SIGNALS · AUTOMATIC REFRESH WHILE OPEN</footer></div><script src="/app.js"></script></body></html>`;
const APP=`const el=id=>document.getElementById(id);
function status(ok,msg){el("dot").style.background=ok?"#35d6a0":"#ff647c";el("status").textContent=msg;}
async function get(path){const r=await fetch(path,{cache:"no-store"});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"Request failed");return d;}
function pairChanged(){el("pairTitle").textContent=el("pair").selectedOptions[0]?.textContent||"Choose a pair";el("resultPair").textContent=el("pair").selectedOptions[0]?.textContent||"Waiting for pair";}
async function loadPairs(){const data=await get("/api/symbols");const select=el("pair");select.innerHTML="";for(const item of data.symbols){const opt=document.createElement("option");opt.value=item.symbol;opt.textContent=item.name;select.appendChild(opt);}const preferred=[...select.options].find(o=>o.value==="EURUSD");if(preferred)select.value=preferred.value;select.addEventListener("change",pairChanged);pairChanged();status(true,"Markets ready");}
async function runSignal(){const pair=el("pair").value;if(!pair)return;const button=el("go");button.disabled=true;button.textContent="ANALYZING…";el("signal").textContent="…";el("signal").className="signal";el("tag").textContent="WORKING";el("message").textContent="Checking completed market candles.";try{const q=new URLSearchParams({symbol:pair,interval:el("timeframe").value});const d=await get("/api/analyze?"+q);el("signal").textContent=d.action;el("signal").className="signal "+d.action.toLowerCase();el("tag").textContent="SIGNAL READY";el("message").textContent=d.action==="UP"?"UPWARD direction":"DOWNWARD direction";el("time").textContent="Last completed candle: "+new Date(d.candleTime).toLocaleString();status(true,"Live feed connected");}catch(e){el("signal").textContent="—";el("tag").textContent="NO SIGNAL";el("message").textContent=e.message;el("time").textContent="Waiting for fresh market data.";status(false,"Feed unavailable");}finally{button.disabled=false;button.textContent="GET SIGNAL";}}
el("go").addEventListener("click",runSignal);
loadPairs().then(()=>runSignal()).catch(e=>{status(false,"Feed unavailable");el("pairTitle").textContent="Markets unavailable";el("message").textContent=e.message;el("tag").textContent="OFFLINE";});
setInterval(()=>{if(document.visibilityState==="visible"&&el("pair").value)runSignal();},60000);`;
export default {async fetch(request,env){
  const url=new URL(request.url);
  if(url.pathname==="/api/health")return json({ok:true,service:"Pocket Signal AI",provider:"biquote",apiKeyRequired:false,databaseBindingPresent:!!env.DB});
  if(url.pathname==="/api/symbols"&&request.method==="GET"){
    try{return json({ok:true,symbols:await loadSymbols()});}
    catch(e){return json({error:e.message},502);}
  }
  if(url.pathname==="/api/analyze"&&request.method==="GET"){
    try{const symbol=url.searchParams.get("symbol")||"";const interval=url.searchParams.get("interval")||"5min";return json(await analyze(symbol,interval));}
    catch(e){return json({error:e.message},502);}
  }
  if(url.pathname==="/app.js")return new Response(APP,{headers:{"content-type":"application/javascript; charset=utf-8","cache-control":"no-cache"}});
  return new Response(HTML,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-cache"}});
}};