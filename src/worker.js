const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const VALID_INTERVALS=new Set(["1min","5min","15min"]);
const PO_SYMBOL="po.EURUSD_otc";
async function getPocketOptionCandles(interval){
 const tf=interval==="1min"?"1m":interval==="5min"?"5m":"15m";
 const url=new URL("https://otcfeed.com/v1/candles");
 url.searchParams.set("symbol",PO_SYMBOL);url.searchParams.set("tf",tf);url.searchParams.set("limit","180");
 const response=await fetch(url,{headers:{"accept":"application/json"},cf:{cacheTtl:0,cacheEverything:false}});
 if(!response.ok)throw new Error("Pocket Option OTC data provider returned HTTP "+response.status+".");
 const payload=await response.json();
 if(!payload.ok||!Array.isArray(payload.candles))throw new Error(payload.error||"Pocket Option EUR/USD OTC candles are not available right now.");
 const rows=payload.candles.filter(c=>c.complete===true&&[c.open,c.high,c.low,c.close,c.time].every(Number.isFinite));
 if(rows.length<40)throw new Error("Not enough completed Pocket Option OTC candles are available yet.");
 const last=rows[rows.length-1],age=(Date.now()/1000-last.time)/60,minutes=interval==="1min"?1:interval==="5min"?5:15;
 if(age>minutes*2.5)throw new Error("Pocket Option EUR/USD OTC data is delayed or inactive. No signal was generated.");
 return rows.map(c=>({time:c.time,open:c.open,high:c.high,low:c.low,close:c.close}));
}
function ema(values,period){const k=2/(period+1);let value=values[0];return values.map((x,i)=>{value=i===0?x:x*k+value*(1-k);return value;});}
function rsi(values,period=14){let gain=0,loss=0;for(let i=1;i<=period;i++){const d=values[i]-values[i-1];gain+=Math.max(0,d);loss+=Math.max(0,-d);}let avgGain=gain/period,avgLoss=loss/period;for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];avgGain=(avgGain*(period-1)+Math.max(0,d))/period;avgLoss=(avgLoss*(period-1)+Math.max(0,-d))/period;}return avgLoss===0?100:100-100/(1+avgGain/avgLoss);}
function makeSignal(candles){
 const closes=candles.map(c=>c.close),e9=ema(closes,9),e21=ema(closes,21),e12=ema(closes,12),e26=ema(closes,26);
 const macd=e12.map((v,i)=>v-e26[i]),signal=ema(macd,9),hist=macd.map((v,i)=>v-signal[i]),last=candles.at(-1),prev=candles.at(-2),rv=rsi(closes);
 let up=0,down=0;
 if(e9.at(-1)>e21.at(-1))up+=2;else down+=2;
 if(last.close>e9.at(-1))up++;else down++;
 if(hist.at(-1)>0&&hist.at(-1)>=hist.at(-2))up+=2;else if(hist.at(-1)<0&&hist.at(-1)<=hist.at(-2))down+=2;
 if(rv>=52&&rv<70)up++;else if(rv<=48&&rv>30)down++;
 if(last.close>last.open&&last.close>prev.close)up++;else if(last.close<last.open&&last.close<prev.close)down++;
 const action=up>=down?"UP":"DOWN";
 return {action,interval:null,symbol:"EUR/USD OTC",source:"Pocket Option-specific OTC candles via OTCFeed",candleTime:new Date(last.time*1000).toISOString(),generatedAt:new Date().toISOString()};
}
const INDEX="";
const STYLES="";
const APP="";
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(request.method==="OPTIONS")return new Response(null,{headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,OPTIONS","access-control-allow-headers":"content-type"}});
 try{
  if(url.pathname==="/api/health")return json({ok:true,app:"Pocket Signal AI",database:!!env.DB,marketDataSource:"Pocket Option-specific OTC candles via OTCFeed (third-party, not official)",symbol:PO_SYMBOL,registrationRequired:false});
  if(url.pathname==="/api/analyze"&&request.method==="GET"){
   const interval=url.searchParams.get("interval")||"1min";
   if(!VALID_INTERVALS.has(interval))return json({error:"Choose 1, 5, or 15 minutes."},400);
   const candles=await getPocketOptionCandles(interval),result=makeSignal(candles);
   return json({...result,interval});
  }
  if(url.pathname==="/styles.css")return new Response(STYLES,{headers:{"content-type":"text/css; charset=utf-8"}});
  if(url.pathname==="/app.js")return new Response(APP,{headers:{"content-type":"application/javascript; charset=utf-8"}});
  return new Response(INDEX,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-cache"}});
 }catch(error){return json({error:error.message||"Unexpected server error."},502);}
}};
