import assert from 'node:assert/strict';
import {decode,normalizeHistory} from './normalize.mjs';
const from=Date.parse('2026-12-01T00:00:00Z'),to=Date.parse('2026-12-26T00:00:00Z');
const columns='id positionId tradableInstrumentId side isOpen filledQty avgPrice lastModified status'.split(' ').map(id=>({id}));
const make=(id,p,side,open,qty,price,m)=>[id,p,'99',side,open,String(qty),String(price),String(from+m*60000),'Filled'];
const fixture=[
 make('90071992547409931','111','buy','true',2,100,1),
 make('90071992547409932','111','sell','false',1,105,10),
 make('90071992547409933','111','sell','false',1,107,15),
 make('90071992547409933','111','sell','false',1,107,15), // boundary duplicate
 make('10','222','sell','true',1,200,1),
 make('11','222','buy','false',1,198,7),
 make('12','333','buy','true',1,50,1), // still open
 make('13','444','sell','false',1,90,2), // entry outside range
 make('14','555','buy','true',2,80,1),
 make('15','555','sell','false',1,79,5), // partial/incomplete
 make('16','666','sell','false',1,80,1),
 make('17','666','buy','true',1,90,5), // chronologically invalid
];
const result=normalizeHistory({rows:decode(columns,fixture),openPositions:[{id:'333'}],instruments:[{tradableInstrumentId:99,name:'NAS100'}],accountId:'12345',currency:'USD',environment:'live',from,to});
assert.equal(result.positions.length,2);
const a=result.positions.find(p=>p.positionId==='111'),b=result.positions.find(p=>p.positionId==='222');
assert.equal(a.entry,100);assert.equal(a.exit,106);assert.equal(a.contracts,2);assert.equal(a.durationMinutes,14);assert.equal(a.pnl,null);assert.equal(a.commission,null);assert.equal(a.swap,null);assert.equal(a.orderIds.length,3);assert.equal(a.orderIds[0],'90071992547409931');assert.equal(b.direction,'Short');assert.equal(result.skipped,3);
assert.throws(()=>decode(columns,[['bad']]));
console.log('PASS: closed positions, partial exits, large IDs, missing fees, repeated orders, open/incomplete groups, unknown layouts');
