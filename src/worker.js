const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const FRAMES={"1min":60,"5min":300,"15min":900};
async function otcCandles(frame,env){
  if(!env.OTCHARTS_API_KEY)throw new Error("OTCharts key is not configured. Add OTCHARTS_API_KEY as a Cloudflare Worker secret.");
  const url="https://otcharts.com/v1/candles?venue=otc&symbol=EURUSD_otc&tf="+frame+"&limit=180";
  const response=await fetch(url,{headers:{Authorization:"Bearer "+env.OTCHARTS_API_KEY,Accept:"application/json"},signal:AbortSignal.timeout(12000)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||data.message||"OTCharts HTTP "+response.status);
  if(!Array.isArray(data.candles))throw new Error("OTCharts returned no candle list.");
  if(data.open===false)throw new Error("EUR/USD OTC is currently marked closed by the data feed.");
  if(data.gaps?.runs>0||data.gaps?.missingBars>0)throw new Error("OTC candle history contains gaps. No signal will be generated.");
  const now=Date.now()/1000;
  // Pocket Option OTC candle timestamps use UTC+2. Normalize to UTC before freshness checks.
  const bars=data.candles.map(c=>({time:Number(c.time)-7200,open:Number(c.open),high:Number(c.high),low:Number(c.low),close:Number(c.close)}))
    .filter(c=>Number.isFinite(c.time)&&[c.open,c.high,c.low,c.close].every(Number.isFinite))
    .sort((a,b)=>a.time-b.time);
  const unique=bars.filter((c,i)=>i===0||c.time!==bars[i-1].time);
  const completed=unique.filter(c=>c.time+frame<=now+1);
  if(completed.length<40)throw new Error("Only "+completed.length+" completed OTC candles are available; 40 are required.");
  const last=completed.at(-1),age=now-(last.time+frame);
  if(age>frame*2.5||age< -1)throw new Error("Latest EUR/USD OTC candle is stale or its timestamp is unexpected.");
  for(let i=1;i<completed.length;i++)if(completed[i].time-completed[i-1].time!==frame)throw new Error("OTC candles are not consecutive. No signal will be generated.");
  return {bars:completed,feedSymbol:data.symbol||"EURUSD_otc",ageSeconds:Math.max(0,Math.round(age)),count:completed.length};
}
function ema(values,period){const k=2/(period+1);let v=values[0];return values.map((n,i)=>(v=i===0?n:n*k+v*(1-k)));}
function rsi(values,period=14){let gain=0,loss=0;for(let i=1;i<=period;i++){const d=values[i]-values[i-1];gain+=Math.max(d,0);loss+=Math.max(-d,0);}let ag=gain/period,al=loss/period;for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];ag=(ag*(period-1)+Math.max(d,0))/period;al=(al*(period-1)+Math.max(-d,0))/period;}return al===0?100:100-100/(1+ag/al);}
function analyze(bars){const closes=bars.map(x=>x.close),last=bars.at(-1),prev=bars.at(-2),e9=ema(closes,9),e21=ema(closes,21),m12=ema(closes,12),m26=ema(closes,26),mac=m12.map((v,i)=>v-m26[i]),sig=ema(mac,9),hist=mac.map((v,i)=>v-sig[i]),rv=rsi(closes);let up=0,down=0;
if(e9.at(-1)>e21.at(-1))up+=2;else if(e9.at(-1)<e21.at(-1))down+=2;
if(last.close>e9.at(-1))up++;else if(last.close<e9.at(-1))down++;
if(hist.at(-1)>0&&hist.at(-1)>hist.at(-2))up+=2;else if(hist.at(-1)<0&&hist.at(-1)<hist.at(-2))down+=2;
if(rv>=52&&rv<70)up++;else if(rv<=48&&rv>30)down++;
if(last.close>last.open&&last.close>prev.close)up++;else if(last.close<last.open&&last.close<prev.close)down++;
const total=up+down,agreement=total?Math.round(Math.max(up,down)/total*100):50;
return {action:up===down||agreement<65?"WAIT":up>down?"UP":"DOWN",indicatorAgreement:agreement,bullishPoints:up,bearishPoints:down,rsi:Number(rv.toFixed(1)),trend:e9.at(-1)>e21.at(-1)?"Bullish":e9.at(-1)<e21.at(-1)?"Bearish":"Neutral",macd:hist.at(-1)>0?"Positive":"Negative",close:last.close,candleTime:new Date(last.time*1000).toISOString()};}
export default {async fetch(request,env){const u=new URL(request.url);
if(u.pathname==="/api/health")return json({ok:true,service:"Pocket Signal AI",provider:"OTCharts Pocket Option OTC",symbol:"EURUSD_otc",apiKeyConfigured:!!env.OTCHARTS_API_KEY,brokerAccountConnected:false,autoTrading:false});
if(u.pathname==="/api/symbols")return json({ok:true,symbols:[{symbol:"EURUSD_otc",name:"EUR/USD OTC · Pocket Option"}]});
if(u.pathname==="/api/analyze"){try{const interval=u.searchParams.get("interval")||"5min",frame=FRAMES[interval];if(!frame)throw new Error("Choose a valid timeframe.");const result=await otcCandles(frame,env),technical=analyze(result.bars);return json({symbol:"EURUSD_otc",pair:"EUR/USD OTC",interval,generatedAt:new Date().toISOString(),action:technical.action,reason:technical.action==="WAIT"?"Indicator agreement is weak. Wait for a clearer setup.":"Signal based on the latest completed Pocket Option OTC candles. This is not a win-probability estimate.",feed:"OTCharts · Pocket Option OTC",brokerAccountConnected:false,autoTrading:false,candleCount:result.count,ageSeconds:result.ageSeconds,primary:technical,dataSources:["OTCharts Pocket Option OTC"]});}catch(e){return json({action:"WAIT",error:e.message,reason:"No reliable OTC data; no signal."},400);}}
if(env.ASSETS)return env.ASSETS.fetch(request);return json({error:"Dashboard assets unavailable."},404);}};
