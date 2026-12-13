// Authenticated, fixed upstream only. No account data is forwarded.
Deno.serve(async req=>{
 const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'GET, OPTIONS'};
 if(req.method==='OPTIONS')return new Response('ok',{headers});
 const board=new URL(req.url).searchParams.get('board');
 if(req.method!=='GET'||!['TQBR','TQOB','TQCB'].includes(board))return new Response(null,{status:400,headers});
 const market=board==='TQBR'?'shares':'bonds';
 const url='https://iss.moex.com/iss/engines/stock/markets/'+market+'/boards/'+board+'/securities.json?iss.meta=off&iss.only=securities,marketdata&securities.columns=SECID,SHORTNAME,PREVPRICE,PREVDATE,FACEVALUE,FACEUNIT,ACCRUEDINT&marketdata.columns=SECID,LAST,SYSTIME,UPDATETIME';
 try{
  const result=await fetch(url,{signal:AbortSignal.timeout(8500)});
  if(result.ok)return Response.json(await result.json(),{headers});
 }catch{}
 return Response.json({error:'quotes unavailable'},{headers,status:502});
});
