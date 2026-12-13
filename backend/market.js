// https://gu-st.ru/content/lending/russian_trusted_root_ca_pem.crt
// SHA256 d26d2d0231b7c39f92cc738512ba54103519e4405d68b5bd703e9788ca8ecf31
const root=`-----BEGIN CERTIFICATE-----
MIIFwjCCA6qgAwIBAgICEAAwDQYJKoZIhvcNAQELBQAwcDELMAkGA1UEBhMCUlUx
PzA9BgNVBAoMNlRoZSBNaW5pc3RyeSBvZiBEaWdpdGFsIERldmVsb3BtZW50IGFu
ZCBDb21tdW5pY2F0aW9uczEgMB4GA1UEAwwXUnVzc2lhbiBUcnVzdGVkIFJvb3Qg
Q0EwHhcNMjIwMzAxMjEwNDE1WhcNMzIwMjI3MjEwNDE1WjBwMQswCQYDVQQGEwJS
VTE/MD0GA1UECgw2VGhlIE1pbmlzdHJ5IG9mIERpZ2l0YWwgRGV2ZWxvcG1lbnQg
YW5kIENvbW11bmljYXRpb25zMSAwHgYDVQQDDBdSdXNzaWFuIFRydXN0ZWQgUm9v
dCBDQTCCAiIwDQYJKoZIhvcNAQEBBQADggIPADCCAgoCggIBAMfFOZ8pUAL3+r2n
qqE0Zp52selXsKGFYoG0GM5bwz1bSFtCt+AZQMhkWQheI3poZAToYJu69pHLKS6Q
XBiwBC1cvzYmUYKMYZC7jE5YhEU2bSL0mX7NaMxMDmH2/NwuOVRj8OImVa5s1F4U
zn4Kv3PFlDBjjSjXKVY9kmjUBsXQrIHeaqmUIsPIlNWUnimXS0I0abExqkbdrXbX
YwCOXhOO2pDUx3ckmJlCMUGacUTnylyQW2VsJIyIGA8V0xzdaeUXg0VZ6ZmNUr5Y
Ber/EAOLPb8NYpsAhJe2mXjMB/J9HNsoFMBFJ0lLOT/+dQvjbdRZoOT8eqJpWnVD
U+QL/qEZnz57N88OWM3rabJkRNdU/Z7x5SFIM9FrqtN8xewsiBWBI0K6XFuOBOTD
4V08o4TzJ8+Ccq5XlCUW2L48pZNCYuBDfBh7FxkB7qDgGDiaftEkZZfApRg2E+M9
G8wkNKTPLDc4wH0FDTijhgxR3Y4PiS1HL2Zhw7bD3CbslmEGgfnnZojNkJtcLeBH
BLa52/dSwNU4WWLubaYSiAmA9IUMX1/RpfpxOxd4Ykmhz97oFbUaDJFipIggx5sX
ePAlkTdWnv+RWBxlJwMQ25oEHmRguNYf4Zr/Rxr9cS93Y+mdXIZaBEE0KS2iLRqa
OiWBki9IMQU4phqPOBAaG7A+eP8PAgMBAAGjZjBkMB0GA1UdDgQWBBTh0YHlzlpf
BKrS6badZrHF+qwshzAfBgNVHSMEGDAWgBTh0YHlzlpfBKrS6badZrHF+qwshzAS
BgNVHRMBAf8ECDAGAQH/AgEEMA4GA1UdDwEB/wQEAwIBhjANBgkqhkiG9w0BAQsF
AAOCAgEAALIY1wkilt/urfEVM5vKzr6utOeDWCUczmWX/RX4ljpRdgF+5fAIS4vH
tmXkqpSCOVeWUrJV9QvZn6L227ZwuE15cWi8DCDal3Ue90WgAJJZMfTshN4OI8cq
W9E4EG9wglbEtMnObHlms8F3CHmrw3k6KmUkWGoa+/ENmcVl68u/cMRl1JbW2bM+
/3A+SAg2c6iPDlehczKx2oa95QW0SkPPWGuNA/CE8CpyANIhu9XFrj3RQ3EqeRcS
AQQod1RNuHpfETLU/A2gMmvn/w/sx7TB3W5BPs6rprOA37tutPq9u6FTZOcG1Oqj
C/B7yTqgI7rbyvox7DEXoX7rIiEqyNNUguTk/u3SZ4VXE2kmxdmSh3TQvybfbnXV
4JbCZVaqiZraqc7oZMnRoWrXRG3ztbnbes/9qhRGI7PqXqeKJBztxRTEVj8ONs1d
WN5szTwaPIvhkhO3CO5ErU2rVdUr89wKpNXbBODFKRtgxUT70YpmJ46VVaqdAhOZ
D9EUUn4YaeLaS8AjSF/h7UkjOibNc4qVDiPP+rkehFWM66PVnP1Msh93tc+taIfC
EYVMxjh8zNbFuoc7fzvvrFILLe7ifvEIUqSVIC/AzplM/Jxw7buXFeGP1qVCBEHq
391d/9RAfaZ12zkwFsl+IKwE/OZxW8AHa9i1p4GO0YSNuczzEm4=
-----END CERTIFICATE-----`;
// Authenticated, fixed upstream only. No account data is forwarded.
const cache=new Map();
Deno.serve(async req=>{
 const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'GET, OPTIONS'};
 if(req.method==='OPTIONS')return new Response('ok',{headers});
 const board=new URL(req.url).searchParams.get('board');
 if(req.method!=='GET'||!['TQBR','TQOB','TQCB'].includes(board))return new Response(null,{status:400,headers});
 const params=new URL(req.url).searchParams;
 const query=(params.get('q')||'').trim();
 const ids=params.get('ids')||'';
 if((query||ids)&&(board!=='TQCB'||(query&&ids)||(query&&!/^[\p{L}\d .&()_-]{2,64}$/u.test(query))||(ids&&!/^[A-Z0-9]{12}(,[A-Z0-9]{12}){0,39}$/.test(ids))))return new Response(null,{status:400,headers});
 const market=board==='TQBR'?'shares':'bonds';
 const url='https://iss.moex.com/iss/engines/stock/markets/'+market+'/boards/'+board+'/securities.json?iss.meta=off&iss.only=securities,marketdata&securities.columns=SECID,SHORTNAME,PREVPRICE,PREVDATE,FACEVALUE,FACEUNIT,ACCRUEDINT&marketdata.columns=SECID,LAST,SYSTIME,UPDATETIME';
 const cached=cache.get(board);
 if(!query&&!ids&&cached&&Date.now()-cached.at<60000)return Response.json(cached.data,{headers});
 for(const timeout of (board==='TQCB'?[7500,10500]:[4500,8500])){
  // Trust the additional CA only on this fixed MOEX connection.
  const client=Deno.createHttpClient({caCerts:[root]});
  try{
   const signal=AbortSignal.timeout(timeout);
   const get=async path=>{
    const result=await fetch(path,{client,redirect:'error',headers:{'Accept-Encoding':'gzip'},signal});
    if(!result.ok)throw Error('HTTP '+result.status);
    return await result.json();
   };
   let data;
   if(board==='TQCB'){
    if(query||ids){
     let codes=ids?ids.split(','):[];
     if(query){
      const result=await get('https://iss.moex.com/iss/securities.json?iss.meta=off&iss.only=securities&securities.columns=secid,isin,primary_boardid&is_trading=1&market=bonds&engine=stock&limit=100&q='+encodeURIComponent(query));
      const table=result.securities;
      const col=table.columns.findIndex(k=>k.toLowerCase()==='secid');
      codes=[...new Set(table.data.map(r=>r[col]).filter(t=>/^[A-Z0-9]{12}$/.test(t)))].slice(0,40);
     }
     if(!codes.length)return Response.json({empty:true},{headers});
     data=await get(url+'&securities='+codes.join(','));
     if(!data.securities?.data?.length)return Response.json({empty:true},{headers});
     return Response.json(data,{headers});
    }
    let codes=["RU000A10C5K9","RU000A10D3X6","RU000A10DTA2","RU000A1062M5","RU000A106XD7","RU000A108RQ7","RU000A10ABK5","RU000A10B1X2","RU000A10B933","RU000A10C5L7","RU000A10D3S6","RU000A10DTF1","RU000A10EC22","RU000A10EXW6","RU000A0JUAH8","RU000A0JX1S1","RU000A0JX5W4","RU000A0JXQ44","RU000A0JXZB2","RU000A0ZYG52","RU000A0ZYLG5","RU000A0ZYNY4","RU000A0ZYQY7"];
    if(timeout===7500){
     const index=await get('https://iss.moex.com/iss/statistics/engines/stock/markets/index/analytics/RUCBITR.json?iss.meta=off&iss.only=analytics&analytics.columns=ticker');
     const available=index.analytics.data.map(row=>row[0]).filter(t=>/^[A-Z0-9]{12}$/.test(t));
     codes=[...new Set([...codes,...available])];
    }
    data=await get(url+'&securities='+codes.slice(0,80).join(','));
   }else data=await get(url);
   if(!data.securities?.data?.length||!data.marketdata?.data?.length)throw Error('Empty feed');
   cache.set(board,{at:Date.now(),data});
   return Response.json(data,{headers});
  }catch(e){console.warn('MOEX error',board,e.name,e.message.slice(0,200))}
  finally{client.close()}
 }
 return Response.json({error:'quotes unavailable'},{headers,status:502});
});
