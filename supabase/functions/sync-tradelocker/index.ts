// TradeLocker history only. No order creation, editing, position closure, or trading API route.
import {decode,normalizeHistory} from './normalize.mjs';
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
class BrokerError extends Error {status:number;constructor(message:string,status=502){super(message);this.status=status}}
const digit=(v:unknown)=>typeof v==='string'&&/^\d{1,20}$/.test(v);
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 try{
  const auth=req.headers.get('authorization');if(!auth)return reply({error:'Sign in to your journal first.'},401);
  const project=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY');
  if(!project||!anon)return reply({error:'Journal authentication is not configured.'},503);
  const user=await fetch(project+'/auth/v1/user',{headers:{authorization:auth,apikey:anon},signal:AbortSignal.timeout(10000)});
  if(!user.ok)return reply({error:'Sign in to your journal first.'},401);
  const profile=await user.json(),allowed=(Deno.env.get('TRADELOCKER_ALLOWED_EMAIL')||'').trim().toLowerCase();
  if(!allowed||!profile.email_confirmed_at||String(profile.email||'').toLowerCase()!==allowed)return reply({error:'GenesisFX sync is not enabled for this journal account.'},403);
  const text=await req.text();if(text.length>2000)return reply({error:'Invalid request.'},400);
  const body=JSON.parse(text);if(body.action==='authorize-flexbook')return reply({authorized:true});if(!['accounts','preview'].includes(body.action))return reply({error:'Invalid action.'},400);
  const defaultEnv=(Deno.env.get('TRADELOCKER_ENV')||'live').trim().toLowerCase();
  if(!['live','demo','both'].includes(defaultEnv))return reply({error:'Invalid TradeLocker environment.'},503);
  const environment=body.environment??(defaultEnv==='both'?'demo':defaultEnv);
  if(!['live','demo'].includes(environment))return reply({error:'Choose Live or Demo.'},400);
  const prefix='TRADELOCKER_'+environment.toUpperCase()+'_';
  const specificEmail=Deno.env.get(prefix+'EMAIL')?.trim(),specificPassword=Deno.env.get(prefix+'PASSWORD');
  if(Boolean(specificEmail)!==Boolean(specificPassword))return reply({error:'Add both '+prefix+'EMAIL and '+prefix+'PASSWORD in Supabase Secrets.'},503);
  // Shared credentials require the owner to explicitly set TRADELOCKER_ENV=both.
  const useShared=defaultEnv==='both'||environment===defaultEnv;
  const email=specificEmail||(useShared?Deno.env.get('TRADELOCKER_EMAIL')?.trim():undefined);
  const password=specificPassword||(useShared?Deno.env.get('TRADELOCKER_PASSWORD'):undefined);
  if(!email||!password)return reply({error:'Add '+prefix+'EMAIL and '+prefix+'PASSWORD in Supabase Secrets to connect this environment.'},503);
  const server=(Deno.env.get(prefix+'SERVER')||(useShared?Deno.env.get('TRADELOCKER_SERVER'):undefined)||'GENFX').trim();
  if(!/^[a-zA-Z0-9_-]{1,64}$/.test(server))return reply({error:'Invalid TradeLocker server setting.'},503);
  const base='https://'+environment+'.tradelocker.com/backend-api';
  const upstream=async(path:string,opts:RequestInit)=>{
    const stage=path==='/auth/jwt/token'?'login':path==='/auth/jwt/all-accounts'?'account list':path.includes('/ordersHistory')?'orders history':path.includes('/positions')?'open positions':path.includes('/instruments')?'instruments':'configuration';
    let resp:Response;
    try{resp=await fetch(base+path,{...opts,redirect:'error',signal:AbortSignal.timeout(20000)})}
    catch{console.warn('TradeLocker '+stage+' network failure ('+environment+')');throw new BrokerError('TradeLocker '+stage+' could not be reached. Try again later.')}
    if(!resp.ok){
      console.warn('TradeLocker '+stage+' HTTP '+resp.status+' ('+environment+')');
      if(resp.status===429)throw new BrokerError('TradeLocker '+stage+' rate limit. Wait before retrying.',429);
      if(stage==='login'&&[400,401,403].includes(resp.status))throw new BrokerError('TradeLocker login rejected (HTTP '+resp.status+', '+environment+', server '+server+'). Verify your trading email, trading password, and Live/Demo environment.',502);
      if(resp.status===401||resp.status===403)throw new BrokerError('TradeLocker '+stage+' rejected access (HTTP '+resp.status+'). Check broker API permissions.',502);
      throw new BrokerError('TradeLocker '+stage+' failed (HTTP '+resp.status+', '+environment+').',502);
    }
    const json=await resp.json();
    if(json.s&&json.s!=='ok'){console.warn('TradeLocker '+stage+' unsuccessful response ('+environment+')');throw new BrokerError('TradeLocker '+stage+' returned an unsuccessful response.')}
    return json
  };
  const login=await upstream('/auth/jwt/token',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({email,password,server})});
  if(typeof login.accessToken!=='string'||!login.accessToken)return reply({error:'GenesisFX did not return an access token.'},502);
  const headers:Record<string,string>={Authorization:'Bearer '+login.accessToken,Accept:'application/json'};
  const accountResult=await upstream('/auth/jwt/all-accounts',{method:'GET',headers});
  if(!Array.isArray(accountResult.accounts))throw new BrokerError('TradeLocker account list format was not recognized.');
  const accounts=accountResult.accounts.map((a:Record<string,unknown>)=>({id:String(a.id),accNum:String(a.accNum),name:String(a.name||'Account').slice(0,100),currency:String(a.currency||''),status:String(a.status||'')})).filter((a:{id:string,accNum:string})=>digit(a.id)&&digit(a.accNum));
  if(body.action==='accounts')return reply({accounts:accounts.map(({id,name,currency,status}:{id:string,name:string,currency:string,status:string})=>({id,name,currency,status})),environment});
  if(!digit(body.accountId)||![7,30,90,365].includes(body.days))return reply({error:'Select an account and history range.'},400);
  const account=accounts.find((a:{id:string})=>a.id===body.accountId);if(!account)return reply({error:'This account is not available to the GenesisFX login.'},403);
  if(account.currency!=='USD')return reply({error:'This initial journal integration supports USD accounts only.'},400);
  headers.accNum=account.accNum;
  const root='/trade/accounts/'+account.id;
  const config=(await upstream('/trade/config',{method:'GET',headers})).d;
  if(!config?.ordersHistoryConfig?.columns||!config?.positionsConfig?.columns)throw new BrokerError('TradeLocker did not return the needed column definitions.');
  const current=(await upstream(root+'/positions',{method:'GET',headers})).d;
  const instruments=(await upstream(root+'/instruments',{method:'GET',headers})).d;
  if(!Array.isArray(current?.positions)||!Array.isArray(instruments?.instruments))throw new BrokerError('TradeLocker did not return positions or instruments.');
  const openPositions=decode(config.positionsConfig.columns,current.positions);
  if(openPositions.some(p=>!p.id))throw new BrokerError('Open position identifiers were not recognized.');
  const to=Date.now(),from=to-body.days*86400000;
  const rawRows:unknown[]=[];let calls=0;
  // Split a truncated range; never import a response whose history is known incomplete.
  async function history(a:number,b:number):Promise<void>{
    if(++calls>16)throw new BrokerError('History exceeds the preview limit. Select a shorter range.',422);
    const out=(await upstream(root+'/ordersHistory?from='+a+'&to='+b,{method:'GET',headers})).d;
    if(!Array.isArray(out?.ordersHistory))throw new BrokerError('TradeLocker history was not returned.');
    if(out.hasMore===true||out.hasMore==='true'){
      if(b-a<1000)throw new BrokerError('TradeLocker history is truncated; select a shorter range.',422);
      const mid=Math.floor((a+b)/2);await history(a,mid);await history(mid+1,b);return;
    }
    rawRows.push(...out.ordersHistory);
    if(rawRows.length>15000)throw new BrokerError('Too many orders for one sync. Select a shorter range.',422);
  }
  await history(from,to);
  const result=normalizeHistory({rows:decode(config.ordersHistoryConfig.columns,rawRows),openPositions,instruments:instruments.instruments,accountId:account.id,currency:account.currency,environment,from,to});
  return reply({...result,account:{id:account.id,name:account.name,currency:account.currency},environment,from:new Date(from).toISOString(),to:new Date(to).toISOString()});
 }catch(e){if(e instanceof BrokerError)return reply({error:e.message},e.status);return reply({error:'Could not complete GenesisFX history retrieval. Check connection and retry.'},502)}
});
