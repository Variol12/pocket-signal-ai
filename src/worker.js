const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","access-control-allow-origin":"*"}});
const ALLOWED_SYMBOLS=new Set(["EUR/USD","GBP/USD"]);
const VALID_INTERVALS=new Set(["1min","5min","15min"]);
async function candles(symbol,interval){
 const ticker=symbol==="EUR/USD"?"EURUSD=X":"GBPUSD=X";
 const period=interval==="1min"?"1m":interval==="5min"?"5m":"15m";
 const url=new URL("https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(ticker));
 url.searchParams.set("range","5d");url.searchParams.set("interval",period);
 const r=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0 PocketSignalAI/1.1"}});
 if(!r.ok)throw new Error("Market feed unavailable (HTTP "+r.status+"). Try again shortly.");
 const d=await r.json(),result=d.chart?.result?.[0];
 if(!result)throw new Error(d.chart?.error?.description||"No market candles were returned.");
 const q=result.indicators?.quote?.[0];
 const values=(result.timestamp||[]).map((t,i)=>({time:new Date(t*1000).toISOString(),open:q.open[i],high:q.high[i],low:q.low[i],close:q.close[i]})).filter(x=>[x.open,x.high,x.low,x.close].every(Number.isFinite));
 if(values.length<40)throw new Error("Not enough recent candles to make a responsible analysis.");
 return values;
}
function ema(values,p){const k=2/(p+1);let v=values[0];return values.map((x,i)=>{v=i===0?x:x*k+v*(1-k);return v;});}
function rsi(values,p=14){if(values.length<=p)return 50;let gain=0,loss=0;for(let i=1;i<=p;i++){const d=values[i]-values[i-1];gain+=Math.max(d,0);loss+=Math.max(-d,0);}let ag=gain/p,al=loss/p;for(let i=p+1;i<values.length;i++){const d=values[i]-values[i-1];ag=(ag*(p-1)+Math.max(d,0))/p;al=(al*(p-1)+Math.max(-d,0))/p;}if(al===0)return 100;return 100-100/(1+ag/al);}
function analyze(data){
 if(data.length<40)throw new Error("Not enough candles to analyze.");
 const c=data.map(x=>x.close),e9=ema(c,9),e21=ema(c,21),e12=ema(c,12),e26=ema(c,26);
 const macd=c.map((_,i)=>e12[i]-e26[i]),signal=ema(macd,9),hist=macd.map((x,i)=>x-signal[i]);
 const last=data.at(-1),prev=data.at(-2),rv=rsi(c);
 const up=e9.at(-1)>e21.at(-1),priceUp=last.close>e9.at(-1),macdUp=hist.at(-1)>0&&hist.at(-1)>hist.at(-2);
 const rsiUp=rv>=52&&rv<=68,rsiDown=rv<=48&&rv>=32;
 const candleUp=last.close>last.open&&last.close>prev.close,candleDown=last.close<last.open&&last.close<prev.close;
 let bull=0,bear=0,reasons=[];
 if(up){bull+=25;reasons.push("Trend: EMA 9 is above EMA 21 (bullish).");}else{bear+=25;reasons.push("Trend: EMA 9 is below EMA 21 (bearish).");}
 if(priceUp){bull+=15;reasons.push("Price is above EMA 9.");}else{bear+=15;reasons.push("Price is below EMA 9.");}
 if(macdUp){bull+=25;reasons.push("MACD momentum is rising.");}else if(hist.at(-1)<0&&hist.at(-1)<hist.at(-2)){bear+=25;reasons.push("MACD momentum is falling.");}else reasons.push("MACD momentum is mixed.");
 if(rsiUp){bull+=20;reasons.push("RSI supports bullish momentum ("+rv.toFixed(1)+").");}else if(rsiDown){bear+=20;reasons.push("RSI supports bearish momentum ("+rv.toFixed(1)+").");}else reasons.push("RSI is neutral or stretched ("+rv.toFixed(1)+").");
 if(candleUp){bull+=15;reasons.push("Latest candle confirms upward movement.");}else if(candleDown){bear+=15;reasons.push("Latest candle confirms downward movement.");}else reasons.push("Latest candle has no clear confirmation.");
 const score=Math.max(bull,bear),gap=Math.abs(bull-bear);
 let action="WAIT";
 if(bull>=70&&gap>=35&&up&&macdUp)action="CALL";
 else if(bear>=70&&gap>=35&&!up&&hist.at(-1)<0&&hist.at(-1)<hist.at(-2))action="PUT";
 if(action==="WAIT")reasons.push("No trade: the setup has not met the minimum strength and agreement rules.");
 const stamp=Date.parse(last.time),age=(Date.now()-stamp)/60000;
 const maxAge=last.time.includes("T")?intervalMinutes(data,age):99999;
 if(age>maxAge){action="WAIT";reasons.push("Latest candle is delayed; waiting for fresh market data.");}
 return {action,score,scoreLabel:"Setup strength — not a win rate",price:last.close,rsi:+rv.toFixed(1),ema9:+e9.at(-1).toFixed(6),ema21:+e21.at(-1).toFixed(6),bullishPoints:bull,bearishPoints:bear,minimumScore:70,reasons,generatedAt:new Date().toISOString(),candleTime:last.time,disclaimer:"A setup-strength score measures indicator agreement. It does not estimate the probability of winning."};
}
function intervalMinutes(data){const a=Date.parse(data.at(-1).time),b=Date.parse(data.at(-2).time);return Math.max(1,(a-b)/60000*2.5);}
export default {async fetch(request,env){
 const u=new URL(request.url);
 if(request.method==="OPTIONS")return new Response(null,{headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type"}});
 try{
  if(u.pathname==="/api/health")return json({ok:true,app:"Pocket Signal AI",database:!!env.DB,marketDataSource:"Yahoo Finance external FX",registrationRequired:false,supportedPairs:["EUR/USD","GBP/USD"]});
  if(u.pathname==="/api/analyze"&&request.method==="GET"){
   const symbol=(u.searchParams.get("symbol")||"EUR/USD").toUpperCase(),interval=u.searchParams.get("interval")||"5min";
   if(!ALLOWED_SYMBOLS.has(symbol))return json({error:"Only EUR/USD and GBP/USD are supported."},400);
   if(!VALID_INTERVALS.has(interval))return json({error:"Choose 1, 5, or 15 minutes."},400);
   const data=await candles(symbol,interval);return json({symbol,interval,...analyze(data)});
  }
  if(u.pathname==="/api/signals"&&env.DB){
   if(request.method==="GET"){const rows=await env.DB.prepare("SELECT * FROM signals ORDER BY id DESC LIMIT 30").all();return json(rows.results||[]);}
   if(request.method==="POST"){const b=await request.json();if(!ALLOWED_SYMBOLS.has(b.symbol)||!VALID_INTERVALS.has(b.interval)||!["CALL","PUT","WAIT"].includes(b.action))return json({error:"Invalid signal record."},400);const r=await env.DB.prepare("INSERT INTO signals(symbol,interval,action,score,price,reasons) VALUES(?,?,?,?,?,?)").bind(b.symbol,b.interval,b.action,Math.min(100,Math.max(0,Number(b.score)||0)),Number(b.price)||null,JSON.stringify(b.reasons||[])).run();return json({ok:true,id:r.meta.last_row_id},201);}
  }
  return new Response(INDEX,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-cache"}});
 }catch(e){return json({error:e.message||"Unexpected server error."},502);}
}};
