import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import {shareLink,report,HEADERS} from '../lib/flexbook.mjs';
const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
let running=false,lastRequest=0;
const allowHost=h=>h==='dashboard.genesisfxmarkets.com'||h.endsWith('.genesisfxmarkets.com')||h.endsWith('.supabase.co')||h==='cdn.jsdelivr.net'||h==='fonts.googleapis.com'||h==='fonts.gstatic.com';
const wait=async(page,fn,...args)=>page.waitForFunction(fn,{timeout:14000},...args);
async function clickTab(page,name){
 await wait(page,n=>[...document.querySelectorAll('[role=tab]')].some(e=>e.innerText.trim()===n),name);
 await page.evaluate(n=>{const e=[...document.querySelectorAll('[role=tab]')].find(e=>e.innerText.trim()===n);if(e&&e.getAttribute('aria-selected')!=='true')e.click()},name);
 await wait(page,n=>[...document.querySelectorAll('[role=tab]')].some(e=>e.innerText.trim()===n&&e.getAttribute('aria-selected')==='true'),name);
}
export async function readPublicPage(page,url){
 await page.emulateTimezone('America/New_York');
 await page.setRequestInterception(true);
 page.on('request',r=>{try{const u=new URL(r.url());const ok=(u.protocol==='https:'&&allowHost(u.hostname))||['data:','blob:','about:'].includes(u.protocol); if(!ok||['image','media','font'].includes(r.resourceType()))r.abort();else r.continue()}catch{r.abort()}});
 const nav=await page.goto(url,{waitUntil:'domcontentloaded',timeout:20000});
 if(!nav||!nav.ok()||page.url()!==url)throw Error('Shared FlexBook page is unavailable.');
 await wait(page,()=>[...document.querySelectorAll('h1')].some(e=>/^[LD]#\d+$/.test(e.innerText.trim())));
 const account=await page.evaluate(()=>[...document.querySelectorAll('h1')].map(e=>e.innerText.trim()).find(s=>/^[LD]#\d+$/.test(s)));
 await clickTab(page,'Trading Statistics');
 await wait(page,()=>[...document.querySelectorAll('[role=tabpanel]')].some(e=>!e.hidden&&e.innerText.includes('Total Trades')&&e.innerText.includes('Net Profit')));
 const stats=await page.evaluate(()=>[...document.querySelectorAll('[role=tabpanel]')].find(e=>!e.hidden&&e.innerText.includes('Total Trades')).innerText);
 const count=Number(stats.match(/Total Trades\s+([\d,]+)/)?.[1]?.replaceAll(',',''));if(!Number.isInteger(count)||count<0||count>2000)throw Error('History exceeds the current 2,000-trade preview limit or is unavailable.');
 if(count===0)return report(account,stats,[]);
 await clickTab(page,'Closed Trades');
 const readRows=()=>page.evaluate(headers=>{const table=[...document.querySelectorAll('table')].find(t=>JSON.stringify([...t.querySelectorAll('thead th')].map(e=>e.innerText.trim()))===JSON.stringify(headers));return table?[...table.querySelectorAll('tbody tr')].map(r=>[...r.querySelectorAll('td')].map(e=>e.innerText.trim())):null},HEADERS);
 await wait(page,headers=>[...document.querySelectorAll('table')].some(t=>JSON.stringify([...t.querySelectorAll('thead th')].map(e=>e.innerText.trim()))===JSON.stringify(headers)&&t.querySelector('tbody tr')),HEADERS);
 const all=[], deadline=Date.now()+75000;
 while(all.length<count&&Date.now()<deadline){
  const rows=await readRows();if(!rows?.length||rows.some(r=>r.length!==8))throw Error('Closed trade data unavailable.');
  all.push(...rows);if(all.length===count)break;if(all.length>count)throw Error('Closed trade count changed; retry.');
  const before=JSON.stringify(rows), button='button[aria-label="Go to next page"]';
  const advanced=await page.evaluate(sel=>{const b=document.querySelector(sel);if(!b||b.disabled||b.getAttribute('aria-disabled')==='true')return false;b.click();return true},button);
  if(!advanced)throw Error('Closed trade history is incomplete.');
  await wait(page,(headers,prior)=>{const table=[...document.querySelectorAll('table')].find(t=>JSON.stringify([...t.querySelectorAll('thead th')].map(e=>e.innerText.trim()))===JSON.stringify(headers));const rows=table&&[...table.querySelectorAll('tbody tr')].map(r=>[...r.querySelectorAll('td')].map(e=>e.innerText.trim()));return rows?.length&&JSON.stringify(rows)!==prior},HEADERS,before);
 }
 return report(account,stats,all);
}
export async function POST(req){
 const auth=req.headers.get('authorization'),key=req.headers.get('apikey');if(!auth?.startsWith('Bearer ')||!key||auth.length>5000||key.length>1500)return response({error:'Sign in to your journal.'},401);
 const text=await req.text();if(text.length>1000)return response({error:'Invalid link.'},400);
 let url;try{url=shareLink(JSON.parse(text).link)}catch{return response({error:'Use a valid GenesisFX FlexBook share link.'},400)}
 try{
  const check=await fetch('https://zbciefjqxnttjwwqvxtl.supabase.co/functions/v1/sync-tradelocker',{method:'POST',headers:{authorization:auth,apikey:key,'Content-Type':'application/json'},body:JSON.stringify({action:'authorize-flexbook'}),signal:AbortSignal.timeout(10000)});
  if(!check.ok||!(await check.json()).authorized)return response({error:'FlexBook sync is restricted to your signed-in journal account.'},403)
 }catch{return response({error:'Could not verify journal access.'},503)}
 if(running||Date.now()-lastRequest<8000)return response({error:'Another refresh is underway. Wait a moment.'},429);
 running=true;lastRequest=Date.now();let browser;
 try{
  browser=await puppeteer.launch({args:chromium.args,executablePath:await chromium.executablePath(),headless:'shell',timeout:25000});
  const page=await browser.newPage();const result=await readPublicPage(page,url);return response(result);
 }catch(e){console.warn('FlexBook retrieval failed:',e instanceof Error?e.name:'Error');return response({error:'Could not read complete FlexBook history. Check public sharing, closed trades and P&L are enabled, then retry. No records changed.'},502)}
 finally{if(browser)await browser.close().catch(()=>{});running=false}
}
