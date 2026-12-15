const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const PROVIDER="https://biquote.io";
const TIMEFRAMES={"1min":{api:"1m",seconds:60,label:"1 minute"},"5min":{api:"5m",seconds:300,label:"5 minutes"},"15min":{api:"15m",seconds:900,label:"15 minutes"}};

async function providerJson(path){
  const response=await fetch(PROVIDER+path,{headers:{accept:"application/json"},signal:AbortSignal.timeout(12000)});
  const body=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(body.message||body.error||"Market data provider returned HTTP "+response.status+".");
  return body;
}

async function analyzeTwelveData(symbol,interval,env){
  if(!env.TWELVEDATA_API_KEY)throw new Error("Twelve Data backup is not configured.");
  const tf=TIMEFRAMES[interval];if(!tf)throw new Error("Select a valid timeframe.");
  if(!/^[A-Za-z0-9._-]{3,24}$/.test(symbol))throw new Error("Select a valid market pair.");
  const url=new URL("https://api.twelvedata.com/time_series");
  url.searchParams.set("symbol",symbol.length===6?symbol.slice(0,3)+"/"+symbol.slice(3):symbol.replace("-","/"));
  url.searchParams.set("interval",interval);url.searchParams.set("outputsize","180");url.searchParams.set("timezone","UTC");url.searchParams.set("apikey",env.TWELVEDATA_API_KEY);
  const response=await fetch(url,{headers:{accept:"application/json"},signal:AbortSignal.timeout(12000)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||data.status==="error"||!Array.isArray(data.values))throw new Error(data.message||"Twelve Data returned no candle series.");
  const bars=data.values.map(v=>({time:Date.parse(v.datetime+"Z")/1000,open:Number(v.open),high:Number(v.high),low:Number(v.low),close:Number(v.close)})).filter(b=>Number.isFinite(b.time)&&[b.open,b.high,b.low,b.close].every(Number.isFinite)).sort((a,b)=>a.time-b.time);
  const now=Date.now()/1000,closed=bars.filter(b=>b.time+tf.seconds<=now),contiguous=[];
  for(let i=closed.length-1;i>=0;i--){if(contiguous.length&&closed[i+1].time-closed[i].time!==tf.seconds)break;contiguous.unshift(closed[i]);}
  if(contiguous.length<40)throw new Error("Twelve Data has only "+contiguous.length+" consecutive completed candles; 40 are required.");
  if(now-(contiguous.at(-1).time+tf.seconds)>tf.seconds*2.5)throw new Error("Twelve Data latest candle is stale.");
  const out=buildSignal(contiguous,symbol,interval);out.dataSource="Twelve Data (backup independent forex feed)";return out;
}
async function analyzeWithFallback(symbol,interval,env){
  try{const out=await analyze(symbol,interval);out.dataSource="BiQuote (primary independent forex feed)";out.sourceUsed="BiQuote";return out;}
  catch(primaryError){
    if(!env.TWELVEDATA_API_KEY)throw new Error("BiQuote unavailable: "+primaryError.message+" Twelve Data backup key is not configured.");
    try{const out=await analyzeTwelveData(symbol,interval,env);out.sourceUsed="Twelve Data";out.primaryIssue=primaryError.message;return out;}
    catch(backupError){throw new Error("BiQuote: "+primaryError.message+" | Twelve Data: "+backupError.message);}
  }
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
  const trend=fast.at(-1)>slow.at(-1)?"Bullish":fast.at(-1)<slow.at(-1)?"Bearish":"Neutral";
  const macdDirection=histogram.at(-1)>0?"Bullish":histogram.at(-1)<0?"Bearish":"Neutral";
  const candleDirection=last.close>last.open?"Bullish":last.close<last.open?"Bearish":"Neutral";
  const momentum=last.close>previous.close?"Rising":last.close<previous.close?"Falling":"Flat";
  const scoreTotal=up+down;
  const strength=scoreTotal?Math.round(Math.max(up,down)/scoreTotal*100):50;
  return {
    action,symbol,interval,candleTime:new Date(last.time*1000).toISOString(),generatedAt:new Date().toISOString(),
    dataSource:"Independent forex market feed",
    analysis:{
      trend,ema9:fast.at(-1),ema21:slow.at(-1),open:last.open,high:last.high,low:last.low,close:last.close,macdHistogram:histogram.at(-1),previousMacdHistogram:histogram.at(-2),
      macdDirection,rsi:Number(rsi.toFixed(2)),candleDirection,momentum,
      bullishPoints:up,bearishPoints:down,totalChecks:5,scoreStrength:strength,
      checks:[
        {name:"EMA 9 vs EMA 21",result:trend,points:fast.at(-1)>slow.at(-1)?2:0,side:fast.at(-1)>slow.at(-1)?"UP":fast.at(-1)<slow.at(-1)?"DOWN":"NEUTRAL"},
        {name:"Price vs EMA 9",result:last.close>fast.at(-1)?"Above":"Below",points:last.close>fast.at(-1)?1:0,side:last.close>fast.at(-1)?"UP":"DOWN"},
        {name:"MACD histogram",result:macdDirection,points:Math.abs(histogram.at(-1))>=Math.abs(histogram.at(-2))&&histogram.at(-1)>0?2:histogram.at(-1)<0&&histogram.at(-1)<=histogram.at(-2)?2:0,side:histogram.at(-1)>0?"UP":histogram.at(-1)<0?"DOWN":"NEUTRAL"},
        {name:"RSI (14)",result:rsi.toFixed(2),points:rsi>=52&&rsi<70||rsi<=48&&rsi>30?1:0,side:rsi>=52&&rsi<70?"UP":rsi<=48&&rsi>30?"DOWN":"NEUTRAL"},
        {name:"Latest candle",result:candleDirection,points:last.close>last.open&&last.close>previous.close||last.close<last.open&&last.close<previous.close?1:0,side:last.close>last.open&&last.close>previous.close?"UP":last.close<last.open&&last.close<previous.close?"DOWN":"NEUTRAL"}
      ]
    }
  };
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
</style></head><body><div class="wrap"><header><div class="brand"><div class="logo">PS</div><div><b>POCKET SIGNAL AI</b><small>LIVE MARKET DIRECTION</small></div></div><div class="status"><i class="dot" id="dot"></i><span id="status">Connecting</span></div></header><main><section class="hero"><div class="eyebrow">MARKET SIGNAL</div><h1 id="pairTitle">Loading markets…</h1><p>Choose a pair and timeframe. The bot returns UP or DOWN only.</p></section><section class="panel controls"><div class="field"><label>MARKET PAIR</label><select id="pair"><option>Loading…</option></select></div><div class="field"><label>TIMEFRAME</label><select id="timeframe"><option value="1min">1 minute</option><option value="5min" selected>5 minutes</option><option value="15min">15 minutes</option></select></div><button id="go">GET SIGNAL</button></section><section class="panel"><div class="result-head"><div><div class="eyebrow">LATEST RESULT</div><h2 id="resultPair">Waiting for pair</h2></div><span class="tag" id="tag">READY</span></div><div class="signal" id="signal">—</div><div class="signal-sub" id="message">The next signal will appear here.</div><p class="time" id="time">No signal generated yet</p></section><section class="panel" id="analysisPanel"><div class="result-head"><div><div class="eyebrow">TECHNICAL BREAKDOWN</div><h2>Why this signal?</h2></div><span class="tag" id="strength">—</span></div><div class="controls" style="margin-top:16px"><div class="field"><label>EMA 9 / EMA 21</label><b id="emaTrend">—</b></div><div class="field"><label>RSI (14)</label><b id="rsiValue">—</b></div><div class="field"><label>MACD HISTOGRAM (NOW / PRIOR)</label><b id="macdValue">—</b></div><div class="field"><label>LAST CANDLE OHLC</label><b id="ohlcValue">—</b></div><div class="field"><label>CANDLE MOMENTUM</label><b id="momentumValue">—</b></div><div class="field"><label>BULLISH POINTS</label><b class="up" id="bullPoints">—</b></div><div class="field"><label>BEARISH POINTS</label><b class="down" id="bearPoints">—</b></div></div><div id="checks" style="margin-top:18px;border-top:1px solid var(--line);padding-top:8px"></div><p class="time" id="generatedAt">Analysis timestamp: —</p></section><section class="panel"><div class="result-head"><div><div class="eyebrow">AUTOMATIC TRACKER</div><h2>Signal performance</h2></div><span class="tag">THIS DEVICE</span></div><div class="controls" style="margin-top:16px"><div class="field"><label>WINS</label><b class="up" id="wins">0</b></div><div class="field"><label>LOSSES</label><b class="down" id="losses">0</b></div><div class="field"><label>WIN RATE</label><b id="winRate">—</b></div><div class="field"><label>TRACKED SIGNALS</label><b id="tracked">0</b></div></div><p class="time" id="journalNote">Signals are checked against the next available completed candle. This is paper tracking, not real-money P/L.</p><div id="journalList"></div></section><section class="notice"><b>Market-data and risk limits</b><p>This uses independent BiQuote forex/CFD candles, with Twelve Data as automatic backup. It is not Pocket Option's private chart or OTC feed, so broker prices may differ. The $4 daily objective on a $20 balance equals 20% per day and is extremely aggressive; it is not a reliable or guaranteed target. The tracker measures signal direction only, not real-money profit or loss. No trades are placed automatically.</p></section></main><footer>UP / DOWN SIGNALS · AUTOMATIC REFRESH WHILE OPEN</footer></div><script src="/app.js"></script></body></html>`;
const APP=`const el=id=>document.getElementById(id);
const JOURNAL_KEY="pocket-signal-ai-journal-v1";
function status(ok,msg){el("dot").style.background=ok?"#35d6a0":"#ff647c";el("status").textContent=msg;}
async function get(path){const r=await fetch(path,{cache:"no-store"});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"Request failed");return d;}
function readJournal(){try{return JSON.parse(localStorage.getItem(JOURNAL_KEY)||'{"pending":[],"done":[]}');}catch{return {pending:[],done:[]};}}
function saveJournal(j){localStorage.setItem(JOURNAL_KEY,JSON.stringify(j));}
function renderJournal(){
 const j=readJournal(),wins=j.done.filter(x=>x.result==="WIN").length,losses=j.done.filter(x=>x.result==="LOSS").length,total=wins+losses;
 el("wins").textContent=String(wins);el("losses").textContent=String(losses);
 el("winRate").textContent=total?Math.round(wins/total*100)+"%":"—";
 el("tracked").textContent=String(total+j.pending.length);
 const list=el("journalList");list.innerHTML="";
 j.done.slice(-5).reverse().forEach(item=>{
  const row=document.createElement("div");row.style.cssText="display:flex;justify-content:space-between;padding:10px 0;border-top:1px solid var(--line);font-size:12px";
  const left=document.createElement("span");left.textContent=item.pair+" · "+item.action+" · "+new Date(item.candleTime).toLocaleString();
  const right=document.createElement("b");right.textContent=item.result;right.style.color=item.result==="WIN"?"var(--green)":"var(--red)";
  row.append(left,right);list.appendChild(row);
 });
 if(!j.done.length)list.textContent="No completed signal checks yet.";
}
function pairChanged(){el("pairTitle").textContent=el("pair").selectedOptions[0]?.textContent||"Choose a pair";el("resultPair").textContent=el("pair").selectedOptions[0]?.textContent||"Waiting for pair";}
async function loadPairs(){const data=await get("/api/symbols");const select=el("pair");select.innerHTML="";for(const item of data.symbols){const opt=document.createElement("option");opt.value=item.symbol;opt.textContent=item.name;select.appendChild(opt);}const preferred=[...select.options].find(o=>o.value==="EURUSD");if(preferred)select.value=preferred.value;select.addEventListener("change",pairChanged);pairChanged();status(true,"Markets ready");}
function updateJournal(data){
 const j=readJournal(),a=data.analysis||{},time=Date.parse(data.candleTime),pair=data.symbol,interval=data.interval;
 const stillPending=[];
 for(const p of j.pending){
  if(p.pair===pair&&p.interval===interval&&time>p.candleTime){
   const diff=Number(a.close)-p.referencePrice;
   if(Math.abs(diff)>0){j.done.push({...p,result:(p.action==="UP"&&diff>0)||(p.action==="DOWN"&&diff<0)?"WIN":"LOSS",checkedAt:time,checkedPrice:Number(a.close)});}
  }else stillPending.push(p);
 }
 j.pending=stillPending;
 const key=pair+"|"+interval+"|"+time;
 if(!j.pending.some(p=>p.key===key)&&!j.done.some(p=>p.key===key)){
  j.pending.push({key,pair,interval,action:data.action,candleTime:time,referencePrice:Number(a.close)});
 }
 j.done=j.done.slice(-100);j.pending=j.pending.slice(-30);saveJournal(j);renderJournal();
}
async function runSignal(){
 const pair=el("pair").value;if(!pair)return;
 const button=el("go");button.disabled=true;button.textContent="ANALYZING…";
 el("signal").textContent="…";el("signal").className="signal";el("tag").textContent="WORKING";
 el("message").textContent="Checking completed market candles.";
 try{
  const q=new URLSearchParams({symbol:pair,interval:el("timeframe").value});
  const d=await get("/api/analyze?"+q);
  el("signal").textContent=d.action;el("signal").className="signal "+d.action.toLowerCase();
  el("tag").textContent="SIGNAL READY";el("message").textContent=d.action==="UP"?"UPWARD direction":"DOWNWARD direction";
  el("time").textContent="Last completed candle: "+new Date(d.candleTime).toLocaleString();
  const a=d.analysis||{};
  el("strength").textContent=(a.scoreStrength??"—")+"% score dominance";
  el("emaTrend").textContent=(a.trend||"—")+" · "+Number(a.ema9).toPrecision(7)+" / "+Number(a.ema21).toPrecision(7);
  el("rsiValue").textContent=a.rsi??"—";
  el("macdValue").textContent=Number(a.macdHistogram).toPrecision(5)+" / "+Number(a.previousMacdHistogram).toPrecision(5);
  el("ohlcValue").textContent=[a.open,a.high,a.low,a.close].map(v=>Number(v).toPrecision(7)).join(" / ");
  el("momentumValue").textContent=a.momentum||"—";el("bullPoints").textContent=a.bullishPoints??"—";el("bearPoints").textContent=a.bearishPoints??"—";
  el("generatedAt").textContent="Analysis generated: "+new Date(d.generatedAt).toLocaleString();
  el("checks").innerHTML=(a.checks||[]).map(c=>'<div style="display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid var(--line);font-size:12px"><span>'+c.name+'</span><b style="color:'+(c.side==="UP"?"var(--green)":c.side==="DOWN"?"var(--red)":"var(--muted)")+'">'+c.result+' · '+c.side+'</b></div>').join("");
  updateJournal(d);status(true,d.sourceUsed==="Twelve Data"?"Twelve Data backup connected":"BiQuote primary connected");
 }catch(e){el("signal").textContent="—";el("tag").textContent="NO SIGNAL";el("message").textContent=e.message;el("time").textContent="Waiting for fresh market data.";status(false,"Feed unavailable");}
 finally{button.disabled=false;button.textContent="GET SIGNAL";}
}
el("go").addEventListener("click",runSignal);
loadPairs().then(()=>runSignal()).catch(e=>{status(false,"Feed unavailable");el("pairTitle").textContent="Markets unavailable";el("message").textContent=e.message;el("tag").textContent="OFFLINE";});
renderJournal();
setInterval(()=>{if(document.visibilityState==="visible"&&el("pair").value)runSignal();},300000);`;
export default {async fetch(request,env){
  const url=new URL(request.url);
  if(url.pathname==="/api/health")return json({ok:true,service:"Pocket Signal AI",provider:"biquote",apiKeyRequired:false,twelveDataBackupConfigured:!!env.TWELVEDATA_API_KEY,primaryProvider:"BiQuote",backupProvider:"Twelve Data",databaseBindingPresent:!!env.DB});
  if(url.pathname==="/api/symbols"&&request.method==="GET"){
    try{return json({ok:true,venue:"independent-forex",symbols:await loadSymbols()});}
    catch(e){return json({error:e.message},502);}
  }
  if(url.pathname==="/api/analyze"&&request.method==="GET"){
    try{const symbol=url.searchParams.get("symbol")||"";const interval=url.searchParams.get("interval")||"5min";return json(await analyzeWithFallback(symbol,interval,env));}
    catch(e){return json({error:e.message},502);}
  }
  if(url.pathname==="/app.js")return new Response(APP,{headers:{"content-type":"application/javascript; charset=utf-8","cache-control":"no-cache"}});
  return new Response(HTML,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-cache"}});
}};