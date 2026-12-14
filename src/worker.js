const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const VALID_INTERVALS=new Set(["1min","5min","15min"]);
const PO_SYMBOL="po.EURUSD_otc";
async function otcRequest(url,apiKey){
 const headers={"accept":"application/json"};
 if(apiKey)headers.authorization="Bearer "+apiKey;
 let response=await fetch(url,{headers,cf:{cacheTtl:0,cacheEverything:false}});
 if(response.status===401&&apiKey){
  response=await fetch(url,{headers:{"accept":"application/json"},cf:{cacheTtl:0,cacheEverything:false}});
 }
 return response;
}
async function getPocketOptionSymbols(apiKey){
 const response=await otcRequest("https://otcfeed.com/v1/symbols",apiKey);
 if(response.status===401||response.status===403)throw new Error("OTCFeed rejected the API key. Check that it is active.");
 if(response.status===429)throw new Error("OTCFeed request limit reached. Wait before trying again.");
 if(!response.ok)throw new Error("OTCFeed symbols request failed (HTTP "+response.status+").");
 const payload=await response.json();
 if(!Array.isArray(payload.symbols))throw new Error("OTCFeed did not return its symbol list.");
 return payload.symbols.filter(s=>s.broker==="pocketoption"&&typeof s.symbol==="string"&&s.symbol.length>0).map(s=>({symbol:s.symbol,name:s.name||s.symbol.replace(/^po\./,""),live:s.live!==false}));
}
async function getPocketOptionCandles(interval,symbol,apiKey){
 const symbols=await getPocketOptionSymbols(apiKey);
 const selected=symbols.find(s=>s.symbol===symbol);
 if(!selected)throw new Error("That pair is not currently available in OTCFeed's Pocket Option catalogue. Choose an available Pocket Option OTC pair.");
 const seconds=interval==="1min"?60:interval==="5min"?300:900;
 const tf=interval==="1min"?"1m":interval==="5min"?"5m":"15m";
 const url=new URL("https://otcfeed.com/v1/candles");
 // OTCFeed identifies Pocket Option pairs with po. in /v1/symbols, but the candles endpoint uses the bare instrument code. The catalogue check above preserves broker identity before this conversion.
 url.searchParams.set("symbol",symbol.replace(/^po\./,""));url.searchParams.set("tf",tf);url.searchParams.set("limit","180");
 const response=await otcRequest(url,apiKey);
 if(response.status===401||response.status===403)throw new Error("OTCFeed rejected the API key. Check that it is active.");
 if(response.status===429)throw new Error("OTCFeed request limit reached. Wait before trying again.");
 if(!response.ok)throw new Error("OTCFeed candle request failed (HTTP "+response.status+").");
 const payload=await response.json();
 if(!Array.isArray(payload.candles))throw new Error(payload.error||"OTCFeed did not return candles for this pair.");
 const returnedSymbol=String(payload.symbol||"");
 const expectedSymbol=symbol.startsWith("po.")?symbol.slice(3):symbol;
 if(returnedSymbol&&returnedSymbol!==expectedSymbol&&returnedSymbol!==symbol.replace(/^po\./,""))throw new Error("OTCFeed returned "+returnedSymbol+" instead of the selected Pocket Option pair "+symbol+".");
 if(payload.broker&&payload.broker!=="pocketoption")throw new Error("OTCFeed returned data from "+payload.broker+" instead of Pocket Option. No signal generated.");
 const rows=payload.candles.filter(c=>c.complete===true&&[c.open,c.high,c.low,c.close,c.time].every(v=>Number.isFinite(Number(v)))).map(c=>({time:Number(c.time),open:Number(c.open),high:Number(c.high),low:Number(c.low),close:Number(c.close)})).sort((x,y)=>x.time-y.time);
 const unique=rows.filter((c,i)=>i===0||c.time!==rows[i-1].time);
 const latestBlock=[];for(let i=unique.length-1;i>=0;i--){if(latestBlock.length&&unique[i+1].time-unique[i].time!==seconds)break;latestBlock.unshift(unique[i]);}
 if(latestBlock.length<40)throw new Error("Only "+latestBlock.length+" recent consecutive completed candles are available for "+selected.name+". At least 40 are required. Try another active pair or timeframe.");
 const last=latestBlock[latestBlock.length-1],age=Date.now()/1000-(last.time+seconds);
 if(age>seconds*2.5||age< -seconds)throw new Error("The newest completed candle is delayed by "+Math.round(age)+" seconds. No signal generated until fresh data arrives.");
 return {candles:latestBlock,name:selected.name};
}
function ema(values,period){const k=2/(period+1);let value=values[0];return values.map((x,i)=>{value=i===0?x:x*k+value*(1-k);return value;});}
function rsi(values,period=14){let gain=0,loss=0;for(let i=1;i<=period;i++){const d=values[i]-values[i-1];gain+=Math.max(0,d);loss+=Math.max(0,-d);}let avgGain=gain/period,avgLoss=loss/period;for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];avgGain=(avgGain*(period-1)+Math.max(0,d))/period;avgLoss=(avgLoss*(period-1)+Math.max(0,-d))/period;}return avgLoss===0?100:100-100/(1+avgGain/avgLoss);}
function makeSignal(candles,symbolName){
 const closes=candles.map(c=>c.close),e9=ema(closes,9),e21=ema(closes,21),e12=ema(closes,12),e26=ema(closes,26);
 const macd=e12.map((v,i)=>v-e26[i]),signal=ema(macd,9),hist=macd.map((v,i)=>v-signal[i]),last=candles.at(-1),prev=candles.at(-2),rv=rsi(closes);
 let up=0,down=0;
 if(e9.at(-1)>e21.at(-1))up+=2;else down+=2;
 if(last.close>e9.at(-1))up++;else down++;
 if(hist.at(-1)>0&&hist.at(-1)>=hist.at(-2))up+=2;else if(hist.at(-1)<0&&hist.at(-1)<=hist.at(-2))down+=2;
 if(rv>=52&&rv<70)up++;else if(rv<=48&&rv>30)down++;
 if(last.close>last.open&&last.close>prev.close)up++;else if(last.close<last.open&&last.close<prev.close)down++;
 const action=up>=down?"UP":"DOWN";
 return {action,interval:null,symbol:symbolName,source:"Pocket Option OTC candles via OTCFeed",candleTime:new Date(last.time*1000).toISOString(),generatedAt:new Date().toISOString()};
}
const INDEX="<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"theme-color\" content=\"#080d18\"><title>Pocket Signal AI</title><link rel=\"stylesheet\" href=\"/styles.css\"></head>\n<body><div class=\"shell\"><header><div class=\"brand\"><div class=\"logo\">PS</div><div><b>POCKET SIGNAL <span>AI</span></b><small>POCKET OPTION OTC SIGNALS</small></div></div><div class=\"status\"><i id=\"statusDot\"></i><span id=\"statusText\">Connecting…</span></div></header>\n<main><section class=\"intro\"><p class=\"eyebrow\">LIVE INSTRUMENT</p><h1><span id=\"selectedPair\">Loading pairs…</span> <em>OTC</em></h1><p class=\"muted\">Pocket Option-specific market data</p></section>\n<section class=\"panel controls\"><div class=\"field\"><label>POCKET OPTION OTC PAIR</label><select id=\"symbol\"><option value=\"\">Loading available pairs…</option></select></div><div class=\"field\"><label>TIMEFRAME</label><select id=\"interval\"><option value=\"1min\">1 minute</option><option value=\"5min\" selected>5 minutes</option><option value=\"15min\">15 minutes</option></select></div><button id=\"analyze\">GET SIGNAL</button></section>\n<section class=\"panel result\"><div class=\"result-top\"><div><p class=\"eyebrow\">YOUR SIGNAL</p><h2 id=\"signalPair\">Choose a pair</h2></div><span class=\"tag\" id=\"signalTag\">READY</span></div><div class=\"signal-main\"><div class=\"signal-word\" id=\"signalWord\">—</div><p class=\"muted\" id=\"signalSub\">Choose your Pocket Option OTC pair, then tap Get Signal.</p></div><p class=\"timestamp\" id=\"timestamp\">No signal yet</p></section>\n<section class=\"warning\"><b>Data source</b><p>Uses OTCFeed's third-party read-only Pocket Option market data. This app does not access your Pocket Option account or place trades. Signals are not guarantees; verify the pair and direction on your own chart.</p></section></main>\n<footer>POCKET OPTION OTC · UP / DOWN ONLY · NO AUTO-TRADING</footer></div><script src=\"/app.js\"></script></body></html>";
const STYLES=":root{color-scheme:dark;--bg:#080d18;--panel:#101a2b;--line:#22314a;--text:#eef4ff;--muted:#91a1ba;--green:#35d6a0;--red:#ff647c;--blue:#7fa7ff}*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 80% -20%,#1c3155 0,transparent 40%),var(--bg);color:var(--text);font-family:Inter,system-ui,-apple-system,sans-serif}.shell{max-width:700px;margin:auto;padding:22px 18px}header,.brand,.status,.result-top,footer{display:flex;align-items:center;justify-content:space-between}header{padding:8px 0 22px;border-bottom:1px solid var(--line)}.brand{justify-content:flex-start;gap:11px}.logo{width:42px;height:42px;border-radius:12px;background:linear-gradient(135deg,#70a1ff,#3456d7);display:grid;place-items:center;font-weight:900}.brand b{font-size:13px;letter-spacing:1.2px}.brand b span{color:#79a4ff}.brand small,.eyebrow,.field label{display:block;color:var(--muted);font-size:10px;letter-spacing:1.3px;margin-top:4px}.status{gap:7px;color:var(--muted);font-size:11px}.status i{width:8px;height:8px;border-radius:50%;background:#e9bd68}main{padding-top:32px}.intro{margin-bottom:24px}.eyebrow{color:var(--blue);font-weight:800}.intro h1{font-size:clamp(34px,8vw,52px);line-height:1.05;margin:9px 0}.intro h1 em{font-style:normal;color:#81a8ff}.muted{color:var(--muted);font-size:13px}.panel{background:linear-gradient(145deg,rgba(18,30,49,.97),rgba(12,20,34,.97));border:1px solid var(--line);border-radius:16px;padding:20px;margin-bottom:16px}.controls{display:flex;align-items:end;gap:14px}.field{flex:1}.field label{margin:0 0 8px}select{width:100%;padding:14px;border:1px solid #30415e;border-radius:10px;background:#0b1423;color:var(--text);font-size:14px}button{min-height:47px;border:0;border-radius:10px;background:#5b85f5;color:white;font-weight:850;padding:13px 22px;cursor:pointer;font-size:12px}button:disabled{opacity:.5;cursor:wait}.result{margin-top:18px}.result-top h2{margin:6px 0 0;font-size:18px}.tag{border:1px solid var(--line);border-radius:30px;padding:8px 11px;font-size:10px;color:#9eb8ef;white-space:nowrap}.signal-main{padding:30px 0 22px;border-bottom:1px solid var(--line);text-align:center}.signal-word{font-size:clamp(68px,18vw,110px);font-weight:950;letter-spacing:-4px;line-height:1.1}.signal-word.up{color:var(--green)}.signal-word.down{color:var(--red)}.signal-main .muted{margin:10px 0 0;font-size:14px}.timestamp{font-size:11px;color:var(--muted);margin:15px 0 0}.warning{border:1px solid #66532d;background:#2a2316;border-radius:12px;padding:15px;color:#e8d7ad;font-size:11px;line-height:1.6}.warning p{margin:7px 0 0}footer{justify-content:center;color:#63748e;font-size:9px;letter-spacing:1.2px;padding:18px}@media(max-width:520px){.shell{padding:15px 12px}.panel{padding:16px}.controls{display:grid;grid-template-columns:1fr}.controls button{width:100%}.status{font-size:10px}}";
const APP="const $=id=>document.getElementById(id);\nfunction setStatus(ok,message){$(\"statusDot\").style.background=ok?\"#35d6a0\":\"#ff647c\";$(\"statusText\").textContent=message;}\nasync function api(path){const response=await fetch(path,{cache:\"no-store\"});const data=await response.json();if(!response.ok)throw new Error(data.error||\"Request failed\");return data;}\nfunction selectedLabel(){const select=$(\"symbol\");return select.selectedOptions[0]?.textContent||\"Choose a pair\";}\nfunction updatePair(){const label=selectedLabel();$(\"selectedPair\").textContent=label.replace(/\\s*\\(OTC\\)$/i,\"\");$(\"signalPair\").textContent=label;}\nasync function loadPairs(){try{const data=await api(\"/api/symbols\");const select=$(\"symbol\");select.innerHTML=\"\";for(const item of data.symbols){const option=document.createElement(\"option\");option.value=item.symbol;option.textContent=item.name;select.appendChild(option);}if(!data.symbols.length)throw new Error(\"No Pocket Option OTC pairs are currently available.\");updatePair();select.addEventListener(\"change\",updatePair);setStatus(true,\"Pocket Option OTC pairs loaded\");}catch(error){$(\"symbol\").innerHTML=\"<option value=''>Pairs unavailable</option>\";setStatus(false,error.message);$(\"signalSub\").textContent=error.message;}}\nfunction render(data){$(\"signalWord\").textContent=data.action;$(\"signalWord\").className=\"signal-word \"+data.action.toLowerCase();$(\"signalTag\").textContent=\"SIGNAL READY\";$(\"signalSub\").textContent=data.action===\"UP\"?\"UPWARD direction\":\"DOWNWARD direction\";$(\"timestamp\").textContent=\"Completed candle: \"+new Date(data.candleTime).toLocaleString()+\" · \"+data.interval.replace(\"min\",\" minute\")+\" timeframe\";}\nasync function analyze(){const button=$(\"analyze\");const symbol=$(\"symbol\").value;if(!symbol){$(\"signalSub\").textContent=\"Choose an available Pocket Option OTC pair first.\";return;}button.disabled=true;button.textContent=\"ANALYZING…\";$(\"signalWord\").textContent=\"…\";$(\"signalSub\").textContent=\"Reading completed Pocket Option OTC candles.\";try{const params=new URLSearchParams({interval:$(\"interval\").value,symbol});const data=await api(\"/api/analyze?\"+params.toString());render(data);setStatus(true,\"Pocket Option OTC feed connected\");}catch(error){$(\"signalWord\").textContent=\"—\";$(\"signalWord\").className=\"signal-word\";$(\"signalTag\").textContent=\"NO SIGNAL\";$(\"signalSub\").textContent=error.message;$(\"timestamp\").textContent=\"No signal generated. Try again when complete candles are available.\";setStatus(false,\"OTC feed unavailable\");}finally{button.disabled=false;button.textContent=\"GET SIGNAL\";}}\n$(\"analyze\").addEventListener(\"click\",analyze);loadPairs();";
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(request.method==="OPTIONS")return new Response(null,{headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,OPTIONS","access-control-allow-headers":"content-type"}});
 try{
  if(url.pathname==="/api/health")return json({ok:true,app:"Pocket Signal AI",database:!!env.DB,provider:"OTCFeed",providerConfigured:true,apiKeyRequired:false,marketDataSource:"Pocket Option OTC candles via third-party OTCFeed API",registrationRequired:false});
  if(url.pathname==="/api/symbols"&&request.method==="GET"){const symbols=await getPocketOptionSymbols(env.OTCFEED_API_KEY);return json({ok:true,symbols});}
  if(url.pathname==="/api/analyze"&&request.method==="GET"){
   const interval=url.searchParams.get("interval")||"1min";
   const symbol=url.searchParams.get("symbol")||"";
   if(!VALID_INTERVALS.has(interval))return json({error:"Choose 1, 5, or 15 minutes."},400);
   if(!symbol)return json({error:"Choose a Pocket Option OTC pair first."},400);
   const market=await getPocketOptionCandles(interval,symbol,env.OTCFEED_API_KEY),result=makeSignal(market.candles,market.name);
   return json({...result,interval,symbol});
  }
  if(url.pathname==="/styles.css")return new Response(STYLES,{headers:{"content-type":"text/css; charset=utf-8"}});
  if(url.pathname==="/app.js")return new Response(APP,{headers:{"content-type":"application/javascript; charset=utf-8"}});
  return new Response(INDEX,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-cache"}});
 }catch(error){return json({error:error.message||"Unexpected server error."},502);}
}};
