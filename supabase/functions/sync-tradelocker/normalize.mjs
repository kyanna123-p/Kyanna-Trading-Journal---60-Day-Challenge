// Pure conversion of documented TradeLocker order-history rows into closed positions.
const validId = v => typeof v==='string' ? /^\d+$/.test(v) && v!=='0' : Number.isSafeInteger(v)&&v>0;
const number = v => v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v)) ? Number(v):null;
const stamp = v => {const n=number(v);return n!==null&&n>=946684800000&&n<=4102444800000?n:null};
const flag = v => /^(true|1)$/i.test(String(v))?true:/^(false|0)$/i.test(String(v))?false:null;
const side = v => /^(buy|sell)$/i.test(String(v))?String(v).toLowerCase():null;
export function decode(columns, rows){
 if(!Array.isArray(columns)||!columns.length||!Array.isArray(rows))throw Error('TradeLocker returned an unknown history layout.');
 const ids=columns.map(c=>typeof c==='string'?c:c?.id);
 if(ids.some(c=>typeof c!=='string')||new Set(ids).size!==ids.length)throw Error('TradeLocker column layout is invalid.');
 return rows.map(row=>{if(!Array.isArray(row)||row.length!==ids.length)throw Error('TradeLocker returned mismatched row columns.');return Object.fromEntries(ids.map((id,i)=>[id,row[i]]))});
}
function total(rows,aliases,absolute=false){
 const each=rows.map(r=>{for(const k of aliases){const n=number(r[k]);if(n!==null)return absolute?Math.abs(n):n}return null});
 return each.length&&each.every(v=>v!==null)?each.reduce((a,b)=>a+b,0):null;
}
export function normalizeHistory({rows,openPositions,instruments,accountId,currency,environment,from,to}){
 const names=new Map(instruments.map(x=>[String(x.tradableInstrumentId??x.id),String(x.name||x.localizedName||'')]));
 const openIds=new Set(openPositions.map(p=>String(p.id)));
 const group=new Map(), orderIds=new Set();let skipped=0, unknown=0;
 for(const r of rows){
   if(!validId(r.id)||!validId(r.positionId)){if(number(r.filledQty)>0)unknown++;continue}
   const oid=String(r.id);if(orderIds.has(oid))continue;orderIds.add(oid);
   const qty=number(r.filledQty);
   if(qty===null){unknown++;continue}
   if(qty<=0)continue;
   const p=String(r.positionId), a=group.get(p)||[];a.push(r);group.set(p,a);
 }
 const positions=[];
 for(const [pid,orders] of group){
   if(openIds.has(pid))continue;
   const entries=orders.filter(r=>flag(r.isOpen)===true),exits=orders.filter(r=>flag(r.isOpen)===false);
   if(!entries.length||!exits.length||entries.length+exits.length!==orders.length){skipped++;continue}
   const dir=side(entries[0].side),inst=String(entries[0].tradableInstrumentId);
   if(!dir||orders.some(r=>!side(r.side)||String(r.tradableInstrumentId)!==inst)||entries.some(r=>side(r.side)!==dir)||exits.some(r=>side(r.side)===dir)){skipped++;continue}
   if(orders.some(r=>number(r.avgPrice)===null||number(r.avgPrice)<=0||stamp(r.lastModified)===null)){skipped++;continue}
   const entryQty=entries.reduce((a,r)=>a+number(r.filledQty),0),exitQty=exits.reduce((a,r)=>a+number(r.filledQty),0);
   if(Math.abs(entryQty-exitQty)>Math.max(1e-8,entryQty*1e-7)){skipped++;continue}
   const opened=Math.min(...entries.map(r=>stamp(r.lastModified))),closed=Math.max(...exits.map(r=>stamp(r.lastModified)));
   if(opened>closed||closed<from||closed>to){skipped++;continue}
   // A position ID must not have a negative running inventory; this catches left-truncated history.
   let inventory=0,valid=true;const sorted=orders.slice().sort((a,b)=>stamp(a.lastModified)-stamp(b.lastModified)||(flag(b.isOpen)?1:0)-(flag(a.isOpen)?1:0));
   for(const r of sorted){inventory+=(flag(r.isOpen)?1:-1)*number(r.filledQty);if(inventory< -1e-7)valid=false}
   if(!valid){skipped++;continue}
   const avg=(a,q)=>a.reduce((sum,r)=>sum+number(r.avgPrice)*number(r.filledQty),0)/q;
   const net=total(exits,['netPl','netPL','netPnl','netPnL','netProfit','netProfitLoss']);
   const commission=total(orders,['commission','commissionAmount'],true);
   const swap=total(exits,['swap','swapAmount']);
   const name=names.get(inst);if(!name){skipped++;continue}
   positions.push({brokerKey:'tradelocker:'+environment+':'+accountId+':'+pid,accountKey:'tradelocker:'+environment+':'+accountId,accountId:String(accountId),positionId:pid,market:name,direction:dir==='buy'?'Long':'Short',entry:avg(entries,entryQty),exit:avg(exits,exitQty),contracts:entryQty,openedAt:new Date(opened).toISOString(),closedAt:new Date(closed).toISOString(),durationMinutes:(closed-opened)/60000,pnl:net,commission,swap,currency,orderIds:orders.map(r=>String(r.id))});
 }
 return {positions:positions.sort((a,b)=>b.closedAt.localeCompare(a.closedAt)),skipped,unknown};
}
