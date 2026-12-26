export const HEADERS=['SYMBOL','TYPE','VOLUME','OPEN PRICE','CLOSE PRICE','OPEN TIME','CLOSE TIME','CLOSED P&L'];
export function shareLink(input){
 const u=new URL(String(input));
 if(u.origin!=='https://dashboard.genesisfxmarkets.com'||u.username||u.password||u.search||u.hash||!/^\/share\/[a-f0-9]{32}$/i.test(u.pathname))throw Error('Use your GenesisFX FlexBook share link.');
 return u.href
}
export function money(v){const s=String(v).replace(/[\s,$]/g,'');if(!/^[+-]?\d+(\.\d+)?$/.test(s))throw Error('Unrecognized financial value.');const n=Number(s);if(!Number.isFinite(n))throw Error('Unrecognized financial value.');return n}
export function minute(v){const m=String(v).trim().match(/^([A-Za-z]{3})\s+(\d{1,2}),\s+(\d{4}),\s+(\d{1,2}):(\d{2})\s+(AM|PM)$/i);if(!m)throw Error('Unrecognized trade time.');const mon='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(m[1].toLowerCase())+1;const h=Number(m[4]);if(!mon||h<1||h>12||Number(m[5])>59||Number(m[2])>31||Number(m[2])<1)throw Error('Invalid trade time.');return m[3]+'-'+String(mon).padStart(2,'0')+'-'+m[2].padStart(2,'0')+'T'+String(h%12+(m[6].toUpperCase()==='PM'?12:0)).padStart(2,'0')+':'+m[5]}
export function report(account, stats, raw){
 const m=String(account).match(/^([LD])#(\d{1,20})$/);if(!m)throw Error('Shared account number is not visible.');
 const fields=stats.split('\n').map(x=>x.trim()).filter(Boolean), get=name=>fields[fields.indexOf(name)+1];
 if(!fields.includes('Total Trades')||!fields.includes('Net Profit'))throw Error('Trading statistics are not visible.');
 const count=money(get('Total Trades')), net=money(get('Net Profit'));if(!Number.isInteger(count)||count<0||count!==raw.length)throw Error('Closed trade list is incomplete; nothing was imported.');
 const environment=m[1]==='D'?'demo':'live', accountId=m[2], accountKey='tradelocker:'+environment+':'+accountId;
 const rows=raw.map(r=>{if(r.length!==8)throw Error('Unexpected closed-trade columns.');const market=r[0].trim().split(/\s+/).at(-1);if(!/^[A-Za-z0-9._/-]{1,30}$/.test(market)||!['BUY','SELL'].includes(r[1]))throw Error('Unrecognized market or direction.');const entry=money(r[3]),exit=money(r[4]),contracts=money(r[2]),pnl=money(r[7]),openedMinute=minute(r[5]),closedMinute=minute(r[6]);if(entry<=0||exit<=0||contracts<=0||closedMinute<openedMinute)throw Error('Unexpected execution values.');return {market,direction:r[1]==='BUY'?'Long':'Short',contracts,entry,exit,openedMinute,closedMinute,pnl,entryDecimals:(r[3].split('.')[1]||'').length,exitDecimals:(r[4].split('.')[1]||'').length}});
 const sum=rows.reduce((a,r)=>a+Math.round(r.pnl*100),0), reconciled=Math.abs(sum-Math.round(net*100))<=Math.max(1,rows.length/2);
 return {accountId,accountKey,environment,count,net,reportedSum:sum/100,reconciled,rows};
}
