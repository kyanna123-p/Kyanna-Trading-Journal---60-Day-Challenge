/* Focused journal: append-only compatible with existing local/Supabase data. */
(function(){
'use strict';
const E=esc, choices=['Bullish','Bearish','Sideways / unclear'];
const oldOptions=renderOptions,oldStudies=renderStudies,oldResources=renderResources,oldSettings=renderSettings,oldAnalytics=renderAnalytics;
const pages=[['dashboard','Trade','↗'],['trades','Journal','▤'],['analytics','Performance','▥'],['resources','Resources','◇'],['settings','Settings','⚙']];
const legacy=[['options','Original planner'],['studies','Chart studies'],['calendar','Calendar'],['settings','Settings']];
const id=()=> 'focus-'+(crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random().toString(36).slice(2));
const now=()=>new Date().toISOString();
const has=v=>v!==''&&v!==null&&v!==undefined&&Number.isFinite(Number(v));
const fmt=v=>has(v)?Number(v).toLocaleString('en-US',{style:'currency',currency:'USD'}):'—';
const symbol=v=>String(v||'').trim().toUpperCase().replace(/[^A-Z0-9._/-]/g,'').slice(0,30);
const localDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let busy=false,selectedReview=null;
function focusState(){const r=rec();return r.focusJournal||(r.focusJournal={active:'',setups:[]})}
function setup(){let f=focusState();return f.setups.find(x=>x.id===f.active)}
function findSetup(k){for(const [d,r] of Object.entries(data.daily||{})){let s=r.focusJournal?.setups?.find(x=>x.id===k);if(s)return {d,s}}}
function history(){return Object.entries(data.daily||{}).flatMap(([d,r])=>(r.focusJournal?.setups||[]).map(s=>({d,s})))}
function persist(){save()}
function refresh(){persist();render()}
function newSetup(){const s=symbol($('focusSymbol')?.value);if(!s){$('focusSymbol')?.focus();return}let f=focusState(),existing=history().find(x=>x.s.symbol===s&&!['captured','skipped'].includes(x.s.status));if(existing){date=existing.d;focusState().active=existing.s.id;refresh();return}let x={id:id(),symbol:s,status:'watching',step:0,answers:[],createdAt:now()};const previous=f.setups.slice().reverse().find(y=>y.symbol===s&&aligned(y));if(previous){x.answers=previous.answers.slice(0,3);x.step=3}f.setups.push(x);f.active=x.id;refresh()}
function resume(k){let found=findSetup(k);if(!found)return;date=found.d;focusState().active=k;go('dashboard')}
function direction(s){return s.answers[0]==='Bullish'?'Long':s.answers[0]==='Bearish'?'Short':''}
function aligned(s){return !!direction(s)&&s.answers[1]===s.answers[0]&&s.answers[2]==='Yes'}
const questions=[
 ['Daily trend?','Check market structure and key levels.',choices],
 ['1H trend?','Only trade in the same direction as the daily.',choices],
 ['15M confirms the trend?','Wait for alignment and price to clear or hold the key zone.',['Yes','Not yet','No']],
 ['Valid 5M entry?','Confirm a valid setup with the trend, not a chase.',['Yes','Waiting','No']],
 ['Risk within your plan?','Verify stop, size and account drawdown allowance.',['Yes','No']]
];
/* Saved account settings and contract-based futures sizing. Prices and notes
   belong to each setup, not to global settings or executed fills. */
const sizingSpecs={
 NNQ:[0.5,0.1,23.54,470.80],NES:[0.5,0.25,28.05,280.50],
 '1OZ':[0.25,0.25,47.52,237.60],MNQ:[0.25,0.50,164.82,4709.10],
 MES:[0.25,1.25,98.37,2810.50],MGC:[0.10,1,237.49,2374.90],MYM:[1,0.50,57.37,1639]
};
function sizingSymbol(raw){const v=symbol(raw);return Object.keys(sizingSpecs).find(k=>v===k||v===k+'MAIN'||new RegExp('^'+k+'[FGHJKMNQUVXZ][0-9]{1,4}$').test(v))}
function sizingSettings(){return data.settings?.focusSizing||{}}
function sizingPlan(s,cfg=sizingSettings()){
 const k=sizingSymbol(s.symbol),p=s.positionPrices||{};
 if(!k)return {error:'No futures contract specification for this symbol. Verify risk manually.'};
 if(!has(cfg.balance)||Number(cfg.balance)<=0||!has(cfg.risk)||Number(cfg.risk)<0||Number(cfg.risk)>100)return {error:'Set your account balance and risk percentage once in Settings.'};
 if(!['entry','stop','target'].every(x=>has(p[x])&&Number(p[x])>0))return {error:'Enter entry, stop and target prices.'};
 const dir=direction(s),short=dir==='Short',long=dir==='Long';
 const [tick,value,intraday,full]=sizingSpecs[k],marginBasis=cfg.marginBasis==='Full'?'Full':'Intraday',margin=marginBasis==='Full'?full:intraday;
 const cost=cfg.cost==null||cfg.cost===''?0:Number(cfg.cost);
 if(!Number.isFinite(cost)||cost<0)return {error:'Check the saved trading cost in Settings.'};
 const e=Number(p.entry),sl=Number(p.stop),tp=Number(p.target);
 if(!(short&&sl>e&&tp<e||long&&sl<e&&tp>e))return {error:'Stop and target must be on opposite sides of entry, in the confirmed direction.'};
 const et=Math.round(e/tick),st=short?Math.ceil(sl/tick-1e-8):Math.floor(sl/tick+1e-8),tt=short?Math.ceil(tp/tick-1e-8):Math.floor(tp/tick+1e-8);
 const riskTicks=short?st-et:et-st,targetTicks=short?et-tt:tt-et;
 if(riskTicks<=0||targetTicks<=0)return {error:'Prices must be at least one valid tick apart.'};
 const riskPer=riskTicks*value+cost,rewardPer=targetTicks*value-cost,budget=Number(cfg.balance)*Number(cfg.risk)/100;
 const riskSize=Math.max(0,Math.floor(budget/riskPer+1e-9)),marginSize=Math.max(0,Math.floor(Number(cfg.balance)/margin+1e-9));
 const qty=Math.min(riskSize,marginSize);
 return {symbol:k,direction:dir,entry:et*tick,stop:st*tick,target:tt*tick,qty,riskPer,rewardPer,risk:qty*riskPer,reward:qty*rewardPer,ratio:rewardPer/riskPer,margin:qty*margin,marginBasis,budget,balance:Number(cfg.balance),riskPct:Number(cfg.risk),cost,riskSize,marginSize,rounded:Math.abs(et*tick-e)>1e-8||Math.abs(st*tick-sl)>1e-8||Math.abs(tt*tick-tp)>1e-8};
}
function sizingResults(s){
 const q=sizingPlan(s),cfg=sizingSettings();
 if(q.error)return '<p class="focus-note" role="status">'+E(q.error)+'</p>'+(!has(cfg.balance)||!has(cfg.risk)?'<button type="button" class="focus-link" onclick="go(\'settings\')">Open risk settings</button>':'');
 const price=v=>Number(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 const result=(name,value,cls='')=>'<div><small>'+E(name)+'</small><strong class="'+cls+'">'+E(value)+'</strong></div>';
 return (q.riskPct>=10?'<div class="focus-warning">High risk setting: '+E(q.riskPct)+'% of account balance.</div>':'')+
 '<div class="journal-summary" style="margin-top:12px">'+result('Max contracts',q.qty)+result('Risk at stop',fmt(q.risk),'journal-negative')+result('Net target',fmt(q.reward),q.reward>=0?'journal-positive':'journal-negative')+'</div>'+
 '<div class="focus-note" style="margin-top:10px">Per contract: '+E(fmt(q.riskPer))+' risk / '+E(fmt(q.rewardPer))+' target<br>Reward-to-risk: '+E(q.ratio.toFixed(2))+' : 1 · '+E(q.marginBasis)+' margin: '+E(fmt(q.margin))+'<br>Risk budget: '+E(fmt(q.budget))+' · Estimated cost: '+E(fmt(q.cost))+'/contract</div>'+
 (q.rounded?'<div class="focus-note">Tick-adjusted prices: '+price(q.entry)+' entry / '+price(q.stop)+' stop / '+price(q.target)+' target.</div>':'')+
 (!q.qty?'<div class="focus-warning">No whole contracts fit your saved risk and margin limits.</div>':'')+
 '<p class="focus-note">Maximum is a calculation, not an order size recommendation. Confirm broker margin and costs; stop losses can exceed estimates.</p>';
}
function focusPositionHTML(s){
 if(!sizingSymbol(s.symbol))return '';
 const p=s.positionPrices||{};
 return '<div style="border-top:1px solid #303c51;margin:16px 0;padding-top:14px"><div class="focus-row"><h3>Position size</h3><button type="button" class="focus-link" onclick="go(\'settings\')">Risk settings</button></div><div class="focus-fields">'+
 [['entry','Entry'],['stop','Stop'],['target','Target']].map(([k,label])=>'<label>'+label+'<input aria-label="'+label+' price" type="number" inputmode="decimal" step="any" min="0" value="'+E(p[k]??'')+'" oninput="focusSizingPrice(\''+k+'\',this.value)"></label>').join('')+
 '</div><div id="focusSizingResults" aria-live="polite">'+sizingResults(s)+'</div></div>';
}
function sizingPrice(k,v){const s=setup();if(!s||s.status!=='watching'||!['entry','stop','target'].includes(k))return;s.positionPrices=s.positionPrices||{};s.positionPrices[k]=v;persist();const result=$('focusSizingResults');if(result)result.innerHTML=sizingResults(s)}
function sizingSettingsHTML(){
 const cfg=sizingSettings();
 return '<div class="panel" style="margin-bottom:14px"><h2>Position sizing</h2><form onsubmit="event.preventDefault();focusSaveSizingSettings()"><div class="focus-fields"><label>Account balance ($)<input id="focusSizingBalance" required type="number" inputmode="decimal" min="0.01" step="any" value="'+E(cfg.balance??'')+'"></label><label>Risk per trade (%)<input id="focusSizingRisk" required type="number" inputmode="decimal" min="0" max="100" step="any" value="'+E(cfg.risk??'')+'"></label></div><details style="margin:10px 0"><summary>Margin and estimated fees</summary><div class="focus-fields"><label>Margin basis<select id="focusSizingMargin"><option '+(cfg.marginBasis!=='Full'?'selected':'')+'>Intraday</option><option '+(cfg.marginBasis==='Full'?'selected':'')+'>Full</option></select></label><label>Round-trip cost per contract ($)<input id="focusSizingCost" type="number" inputmode="decimal" min="0" step="any" value="'+E(cfg.cost??0)+'"></label></div><p class="focus-note">Margin and tick values use your supplied futures specifications, not live broker rates. Check the margin required for your session.</p></details><button class="focus-button primary" type="submit">Save risk settings</button><p class="focus-note" id="focusSizingSaved" role="status">'+(has(cfg.balance)&&has(cfg.risk)?'Saved on this journal; uses your existing cloud sync.':'Enter once. Change only when your balance or risk plan changes.')+'</p></form></div>';
}
function saveSizingSettings(){const balance=$('focusSizingBalance')?.value,risk=$('focusSizingRisk')?.value,cost=$('focusSizingCost')?.value||'0',marginBasis=$('focusSizingMargin')?.value;
 if(!has(balance)||Number(balance)<=0||!has(risk)||Number(risk)<0||Number(risk)>100||!has(cost)||Number(cost)<0)return;
 data.settings=data.settings||{};data.settings.focusSizing={balance:Number(balance),risk:Number(risk),marginBasis:marginBasis==='Full'?'Full':'Intraday',cost:Number(cost)};persist();const el=$('focusSizingSaved');if(el)el.textContent='Risk settings saved.';}
function waitingReason(s){
 if(s.status==='entered')return 'In trade';
 const reason=['Daily trend to become clear','1H to align with Daily','15M confirmation / key-zone hold','Valid 5M entry','Risk and position size confirmation','Entry screenshot'][Math.min(5,Math.max(0,Number(s.step)||0))];
 return 'Waiting for '+reason;
}
function waitingNote(s){return String(s.waitingNotes?.[s.step]||'')}
function waitingNoteHTML(s){return '<details style="margin:12px 0" '+(waitingNote(s)?'open':'')+'><summary>What are you waiting for?</summary><div class="focus-fields"><label>Setup note (optional)<input value="'+E(waitingNote(s))+'" placeholder="e.g. 1H candle close above key level" maxlength="250" oninput="focusWaitingNote(this.value)"></label></div></details>'}
function setWaitingNote(v){const s=setup();if(!s||s.status!=='watching')return;s.waitingNotes=s.waitingNotes||{};s.waitingNotes[s.step]=String(v).slice(0,250);persist()}
function plannedSizingHTML(t){const q=t.plannedPosition;if(!q)return '';return '<div class="focus-note"><b>Planned position size</b><br>'+E(q.qty)+' max contracts · '+E(fmt(q.risk))+' risk · '+E(fmt(q.reward))+' target · '+E(Number(q.ratio).toFixed(2))+' : 1<br>Entry '+E(q.entry)+' / stop '+E(q.stop)+' / target '+E(q.target)+'<br>Actual trade fills stay separate below.</div>'}


function answer(v){let s=setup();if(!s||s.status!=='watching'||s.step>=questions.length||!questions[s.step][2].includes(v))return;s.answers[s.step]=v;s.answers.length=s.step+1;let pass=s.step===0?v!=='Sideways / unclear':s.step===1?v===s.answers[0]:v==='Yes';if(pass)s.step++;refresh()}
function back(){let s=setup();if(!s||s.status!=='watching')return;s.step=Math.max(0,s.step-1);s.answers.length=s.step;refresh()}
function recheck(){let s=setup();if(!s||s.status!=='watching')return;s.step=0;s.answers=[];refresh()}
function skip(){let s=setup();if(!s||s.status!=='watching')return;s.status='skipped';s.skippedAt=now();focusState().active='';refresh()}
function deactivate(){focusState().active='';refresh()}
function readImage(file){return new Promise((resolve,reject)=>{let im=new Image(),u=URL.createObjectURL(file);im.onload=()=>{try{const scale=Math.min(1,1800/im.width,1800/im.height),c=document.createElement('canvas');c.width=Math.round(im.width*scale);c.height=Math.round(im.height*scale);c.getContext('2d').drawImage(im,0,0,c.width,c.height);let out=c.toDataURL('image/jpeg',.78);if(out.length>2500000)out=c.toDataURL('image/jpeg',.58);if(out.length>2700000)throw Error('Screenshot is too large');resolve(out)}catch(e){reject(e)}finally{URL.revokeObjectURL(u)}};im.onerror=()=>{URL.revokeObjectURL(u);reject(Error('Cannot open image'))};im.src=u})}
const trade=k=>data.trades.find(t=>t.id===k);
function aiEnabled(){return localStorage.getItem('focus-ai-enabled')==='yes'}
function setAI(v){localStorage.setItem('focus-ai-enabled',v?'yes':'no');renderSettings()}
let aiTestRunning=false,aiTestStatus='';
function showAITestStatus(){const el=$('focusAITestStatus');if(el)el.textContent=aiTestStatus;const button=$('focusAITestButton');if(button)button.disabled=aiTestRunning}
async function describeAIError(error){try{const response=error?.context;if(response&&typeof response.json==='function'){const body=await response.clone().json();if(typeof body.error==='string')return body.error.slice(0,160)}}catch{}return String(error?.message||'AI service unavailable').slice(0,160)}
async function testAIConnection(){if(aiTestRunning)return;aiTestRunning=true;aiTestStatus='Testing AI with a synthetic sample (no journal data)…';showAITestStatus();
 try{await cloudInit();if(!cloudUser)throw Error('Sign in below with your authorized journal account first.');
 const c=document.createElement('canvas');c.width=900;c.height=400;const ctx=c.getContext('2d');ctx.fillStyle='#101827';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#f6f7fb';ctx.font='bold 35px sans-serif';ctx.fillText('TEST ONLY — synthetic execution record',35,60);ctx.font='30px sans-serif';['Instrument: DEMO','Executed entry: 123.45','Stop loss: 120.00','Executed position: Long'].forEach((line,i)=>ctx.fillText(line,35,130+i*55));
 const result=await cloudClient.functions.invoke('analyze-trade-screenshot',{body:{stage:'entry',image:c.toDataURL('image/png'),market:'DEMO',direction:'Long'}});
 if(result.error)throw Error(await describeAIError(result.error));
 const a=result.data;if(!a||typeof a!=='object'||a.error)throw Error(a?.error||'No extraction returned');
 const matched=Number(a.entry)===123.45&&Number(a.stop)===120;
 aiTestStatus=matched?'AI connected — sample entry and stop extracted correctly. No trade saved.':'AI connected — sample response returned, but one or more values need review. No trade saved.';
 }catch(err){aiTestStatus='Test stopped: '+String(err.message||err).slice(0,200)}finally{aiTestRunning=false;showAITestStatus()}}
async function analyze(t,stage){const image=stage==='entry'?t.image:t.exitImage;if(!image)return;if(!aiEnabled()){t[stage+'AIStatus']='AI not enabled';persist();return}t[stage+'AIStatus']='Processing';persist();try{
 await cloudInit();if(!cloudUser)throw Error('Sign in to Supabase first');
 const result=await cloudClient.functions.invoke('analyze-trade-screenshot',{body:{stage,image,market:t.market,direction:t.direction}});
 if(result.error)throw Error(await describeAIError(result.error));
 if(!result.data||typeof result.data!=='object')throw Error('No extraction returned');
 const saved=trade(t.id);if(!saved||saved[stage==='entry'?'image':'exitImage']!==image)return;
 saved[stage+'AI']=result.data;saved[stage+'AIStatus']='Review suggested fields';persist();
 }catch(err){const saved=trade(t.id);if(saved){saved[stage+'AIStatus']='AI unavailable — '+String(err.message).slice(0,160);persist()}}
 if(tab==='trades'&&!document.activeElement?.matches('input,select,textarea'))renderJournal()
}
async function capture(file,stage){let s=setup(),d=date;if(!s||!file||busy)return;
 if(stage==='entry'&&(s.status!=='watching'||s.step!==questions.length||!aligned(s)||s.answers[3]!=='Yes'||s.answers[4]!=='Yes'))return;
 if(stage==='exit'&&s.status!=='entered')return;
 busy=true;const captureAt=now();renderExecution();
 try{let img=await readImage(file),t;
 if(stage==='entry'){
 t={id:id(),date:d,market:s.symbol,direction:direction(s),time:new Date(captureAt).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit'}),capturedEntryAt:captureAt,image:img,focusSetupId:s.id,trendAnswers:s.answers.slice(),plan:'',entry:'',exit:'',stop:'',target:'',contracts:'',pnl:'',commission:'',swap:'',confirmation:'',status:'open'};
 const planned=sizingPlan(s);if(!planned.error)t.plannedPosition=planned;
 data.trades.unshift(t);s.tradeId=t.id;s.status='entered';s.entryAt=captureAt;
 }else{t=trade(s.tradeId);if(!t)throw Error('Entry record missing');t.exitImage=img;t.capturedExitAt=captureAt;t.status='closed';s.status='captured';s.exitAt=captureAt;const found=findSetup(s.id);if(found&&data.daily[found.d].focusJournal.active===s.id)data.daily[found.d].focusJournal.active=''}
 persist();analyze(t,stage);
 }catch(e){alert('Could not save screenshot: '+e.message)}
 finally{busy=false;render()}
}
async function analyzeSetup(study,image,dir){if(!aiEnabled())return;study.aiStatus='Processing';persist();try{await cloudInit();if(!cloudUser)throw Error('Sign in to Supabase first');const result=await cloudClient.functions.invoke('analyze-trade-screenshot',{body:{stage:'setup',image,market:study.market,direction:dir}});if(result.error)throw Error(result.error.message);const current=data.studies.find(x=>x.id===study.id);if(current&&current.image===image){current.ai=result.data;current.aiStatus='Analysis available';persist()}}catch(e){const current=data.studies.find(x=>x.id===study.id);if(current&&current.image===image){current.aiStatus='AI unavailable';persist()}}if(tab==='dashboard')renderExecution()}
async function captureSetup(file){let s=setup(),d=date;if(!s||!file||busy)return;busy=true;try{const image=await readImage(file),old=data.studies.find(x=>x.id===s.studyId);const study=old||{id:id(),date:d,market:s.symbol,type:'Trend setup screenshot',source:'focus-setup'};study.image=image;study.capturedAt=now();if(!old)data.studies.unshift(study);s.studyId=study.id;persist();analyzeSetup(study,image,direction(s))}catch(e){alert('Could not save chart: '+e.message)}finally{busy=false;render()}}
function fileButton(stage){return '<label class="focus-capture '+(stage==='entry'?'primary':'')+'">'+(busy?'Saving screenshot…':stage==='entry'?'Capture entry screenshot':'Capture exit screenshot')+'<input type="file" accept="image/*" '+(busy?'disabled':'')+' onchange="focusCapture(this.files[0],\''+stage+'\')"></label>'}
function renderExecution(){const root=$('dashboard'),s=setup();let body='';
 const open=history().filter(x=>!['captured','skipped'].includes(x.s.status)&&x.s.id!==s?.id);
 if(!s||['captured','skipped'].includes(s.status)){
 body='<h2>What are you trading?</h2><div class="focus-form"><input id="focusSymbol" aria-label="Trading symbol" placeholder="NAS100, XAUUSD…" list="focusSymbols" onkeydown="if(event.key===\'Enter\')focusNew()"><button class="focus-button primary" onclick="focusNew()">Continue</button></div><datalist id="focusSymbols">'+[...new Set(['NNQ','NES','1OZ','MNQ','MES','MGC','MYM','NAS100','XAUUSD','M2K',...data.trades.map(t=>t.market||t.symbol).filter(Boolean)])].map(x=>'<option value="'+E(x)+'">').join('')+'</datalist>';
 }else if(s.status==='entered'){
 body='<div class="focus-kicker">'+E(s.symbol)+' · '+direction(s)+'</div><h2>Manage the trade</h2><p>Follow your stop and exit rules. Capture the exit when complete.</p>'+fileButton('exit')+'<button class="focus-link" onclick="focusDeactivate()">Return to setup list</button>';
 }else if(s.step===questions.length){
 const count=data.trades.filter(t=>t.date===date&&(t.status==='open'||t.capturedEntryAt||t.entry!==''&&t.entry!=null)).length;
 body='<div class="focus-kicker">'+E(s.symbol)+' · '+direction(s)+' only</div><h2>5M entry confirmed</h2>'+(count>=2?'<div class="focus-warning">You have already logged at least two entries this session. Your trade-frequency target is 1–2.</div>':'')+focusPositionHTML(s)+fileButton('entry')+waitingNoteHTML(s)+'<button class="focus-link" onclick="focusBack()">Back</button><button class="focus-link" onclick="focusDeactivate()">Save &amp; wait</button><button class="focus-link" onclick="focusSkip()">Skip setup</button>';
 }else{
 const q=questions[s.step],waiting=s.answers[s.step]!==undefined,study=data.studies.find(x=>x.id===s.studyId);
 body='<div class="focus-kicker">'+E(s.symbol)+' · '+(s.step+1)+' / '+questions.length+'</div><div class="focus-steps">'+questions.map((_,i)=>'<i class="'+(i<=s.step?'on':'')+'"></i>').join('')+'</div><h2>'+q[0]+'</h2><p>'+q[1]+'</p>'+(waiting?'<div class="focus-warning">'+E(waitingReason(s))+'. Your progress is saved.</div>':'')+(s.step===4?focusPositionHTML(s):'')+'<div class="focus-choices">'+q[2].map(v=>'<button class="focus-button '+(s.answers[s.step]===v?'selected':'')+'" onclick="focusAnswer(\''+v+'\')">'+v+'</button>').join('')+'</div>'+(s.step===0?'<label class="focus-capture">'+(study?'Replace setup chart':'Attach setup chart (optional)')+'<input type="file" accept="image/*" onchange="focusSetupCapture(this.files[0])"></label>'+(study?'<p class="focus-note">Chart saved. '+E(study.ai?.notes||study.aiStatus||'')+'</p>':''):'')+waitingNoteHTML(s)+'<div class="focus-links">'+(s.step?'<button class="focus-link" onclick="focusBack()">Back</button>':'')+'<button class="focus-link" onclick="focusRecheck()">Refresh trend</button><button class="focus-link" onclick="focusDeactivate()">Save & wait</button><button class="focus-link" onclick="focusSkip()">Skip</button></div>';
 }
 root.innerHTML='<div class="focus-work"><div class="focus-panel">'+body+'</div>'+(open.length?'<details class="focus-saved" '+(!s?'open':'')+'><summary>Resume another saved setup</summary>'+open.map(({d,s:x})=>'<button class="focus-resume" style="align-items:center;flex-wrap:wrap" onclick="focusResume(\''+E(x.id)+'\')"><b>'+E(x.symbol)+'</b><span style="min-width:140px;flex:1;text-align:right;overflow-wrap:anywhere">'+E(d)+'<br>'+E(waitingReason(x))+(x.status==='watching'&&waitingNote(x)?'<br>'+E(waitingNote(x)):'')+'</span></button>').join('')+'</details>':'')+'</div>';
}
const fields=[['entry','Entry'],['exit','Exit'],['stop','Stop'],['target','Target'],['contracts','Size'],['pnl','Realized net P/L ($)'],['commission','Commission ($)'],['swap','Swap ($)'],['confirmation','Setup pattern'],['lesson','Lesson']];
function editTrade(k,key,val){const t=trade(k);if(!t||![...fields.map(x=>x[0]),'plan','actualDirection','exitReason'].includes(key))return;t[key]=val;persist()}
function applyAI(k,stage){const t=trade(k),a=t?.[stage+'AI'];if(!a)return;for(const [key] of fields){if(key==='lesson')continue;if((t[key]===undefined||t[key]==='')&&a[key]!==null&&a[key]!==undefined&&(typeof a[key]==='number'||typeof a[key]==='string'))t[key]=String(a[key])}if(!t.actualDirection&&['Long','Short'].includes(a.actualDirection))t.actualDirection=a.actualDirection;t[stage+'AIStatus']='Suggestions applied';refresh()}
function analyzeAgain(k,stage){let t=trade(k);if(t)analyze(t,stage)}
function review(k){selectedReview=selectedReview===k?null:k;renderJournal()}
// GenesisFX import. Credentials never enter the browser. Preview before writing.
let tlAccounts=[],tlAccount='',tlDays=90,tlStatus='',tlBusy=false,tlPreview=null,tlLinks={},tlExplicitNew=new Set(),tlFilter='all',tlEnvironment='';
const tlFindExisting=p=>data.trades.find(t=>t.brokerKey===p.brokerKey);
const tlEnvLabel=v=>v==='live'?'Live':v==='demo'?'Demo':'Saved connection';
const tlLabel=k=>k==='all'?'All accounts (combined)':k==='local'?'Unassigned / screenshots':k==='env:live'?'All Live accounts':k==='env:demo'?'All Demo accounts':('GenesisFX '+tlEnvLabel(k.split(':')[1])+' #'+k.split(':').pop());
function tlMatches(t){return tlFilter==='all'||(tlFilter==='local'?!t.accountKey:tlFilter.startsWith('env:')?String(t.accountKey||'').startsWith('tradelocker:'+tlFilter.slice(4)+':'):t.accountKey===tlFilter)}
function tlFilterHTML(){const keys=[...new Set(data.trades.map(t=>t.accountKey).filter(Boolean))];if(!keys.length)return '';return '<label class="focus-note">Account <select aria-label="Account filter" onchange="focusTLFilter(this.value)">'+['all','env:live','env:demo','local',...keys].map(k=>'<option value="'+E(k)+'" '+(tlFilter===k?'selected':'')+'>'+E(tlLabel(k))+'</option>').join('')+'</select></label>'}
function tlSetFilter(v){tlFilter=v;journalLimit=10;render()}
function tlTime(v){return new Date(v).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}
function tlDate(v){const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(v));const get=k=>p.find(x=>x.type===k)?.value;return get('year')+'-'+get('month')+'-'+get('day')}
function tlSymbol(s){return String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'')}
function tlCandidates(p){return data.trades.filter(t=>{
 if(t.brokerKey||(t.accountKey&&t.accountKey!==p.accountKey)||t.plan==='no-trade'||tlSymbol(t.market||t.symbol)!==tlSymbol(p.market))return false;
 const dir=t.actualDirection||t.direction;if(dir&&dir!==p.direction)return false;
 const at=Date.parse(t.capturedEntryAt||t.brokerOpenedAt||'');return Number.isFinite(at)?Math.abs(at-Date.parse(p.openedAt))<=10*60000||t.date===tlDate(p.openedAt):t.date===tlDate(p.openedAt)
})}
function tlPending(p){return !tlFindExisting(p)}
function tlChangeEnv(v){if(tlBusy||!['','live','demo'].includes(v))return;tlEnvironment=v;tlAccounts=[];tlAccount='';tlPreview=null;tlLinks={};tlExplicitNew.clear();tlStatus='Selected '+tlEnvLabel(v)+'. Connect to load accounts.';renderBrokerSettings()}
function tlSelect(v){tlAccount=v;tlPreview=null;tlLinks={};tlExplicitNew.clear();renderBrokerSettings()}
function tlRange(v){tlDays=Number(v);tlPreview=null;tlLinks={};tlExplicitNew.clear();renderBrokerSettings()}
function tlLink(i,v){tlLinks[i]=v;if(v==='new')tlExplicitNew.add(i);else tlExplicitNew.delete(i);renderBrokerSettings()}
function tlCancel(){tlPreview=null;tlLinks={};tlExplicitNew.clear();tlStatus='Preview discarded; no trade changes.';renderBrokerSettings()}
async function tlCall(action,extra={}){
 await cloudInit();if(!cloudUser)throw Error('Sign in to Supabase in Settings first.');
 const r=await cloudClient.functions.invoke('sync-tradelocker',{body:{action,...(tlEnvironment?{environment:tlEnvironment}:{}),...extra}});
 if(r.error)throw Error(await describeAIError(r.error));if(!r.data||r.data.error)throw Error(r.data?.error||'TradeLocker did not return data.');
 return r.data;
}
async function tlLoad(){
 if(tlBusy)return;tlBusy=true;tlStatus='Connecting to GenesisFX · '+tlEnvLabel(tlEnvironment)+'…';tlPreview=null;tlLinks={};tlExplicitNew.clear();renderBrokerSettings();
 try{const r=await tlCall('accounts');tlAccounts=r.accounts||[];tlEnvironment=r.environment;tlAccount=tlAccounts.some(a=>a.id===tlAccount)?tlAccount:tlAccounts.length===1?tlAccounts[0].id:'';tlStatus=tlAccounts.length?'Connected to '+tlEnvLabel(tlEnvironment)+'. Choose your account and history range.':'No '+tlEnvLabel(tlEnvironment)+' TradeLocker accounts found.'}
 catch(e){tlStatus=String(e.message||e).slice(0,240)}finally{tlBusy=false;if(tab==='settings')renderBrokerSettings()}
}
async function tlFetch(){
 if(tlBusy||!tlAccount)return;tlBusy=true;tlStatus='Retrieving closed positions…';tlPreview=null;tlLinks={};tlExplicitNew.clear();renderBrokerSettings();
 try{const r=await tlCall('preview',{accountId:tlAccount,days:tlDays});if(!Array.isArray(r.positions)||r.environment!==tlEnvironment||String(r.account?.id)!==tlAccount)throw Error('History account or environment did not match. Reconnect and try again.');tlPreview=r;tlStatus=r.positions.length?'Review import preview. No trades changed yet.':'No complete closed positions in this range.';r.positions.forEach((p,i)=>{if(tlFindExisting(p))return;const c=tlCandidates(p);tlLinks[i]=c.length?'':'new'})}
 catch(e){tlStatus=String(e.message||e).slice(0,240)}finally{tlBusy=false;if(tab==='settings')renderBrokerSettings()}
}
function tlApply(p,t){
 // Broker information replaces conflicting manually estimated execution fields.
 // Unreported cash fields never replace existing confirmed amounts.
 t.brokerKey=p.brokerKey;t.accountKey=p.accountKey;t.brokerAccountId=p.accountId;t.brokerPositionId=p.positionId;t.brokerOrderIds=p.orderIds;
 t.brokerOpenedAt=p.openedAt;t.brokerClosedAt=p.closedAt;t.durationMinutes=p.durationMinutes;t.brokerSource='TradeLocker · GenesisFX';t.currency=p.currency;t.status='closed';
 if(!t.date)t.date=tlDate(p.openedAt);t.market=p.market;t.actualDirection=p.direction;if(!t.direction)t.direction=p.direction;
 for(const k of ['entry','exit','contracts','pnl','commission','swap'])if(p[k]!==null&&p[k]!==undefined&&Number.isFinite(Number(p[k])))t[k]=String(p[k]);
}
function tlCommit(){
 if(!tlPreview||tlBusy)return;
 const selected=new Set();let added=0,linked=0,updated=0,deferred=0;
 // Validate assignments against latest data and prevent linking one screenshot to multiple positions.
 for(const [i,p] of tlPreview.positions.entries()){
  const choice=tlLinks[i];if(tlFindExisting(p)||!choice||choice==='new'||choice==='skip')continue;
  if(selected.has(choice)||!tlCandidates(p).some(t=>t.id===choice)){tlStatus='A screenshot is selected more than once or no longer matches. Review match choices.';renderBrokerSettings();return}selected.add(choice);
 }
 for(const [i,p] of tlPreview.positions.entries()){
  let existing=tlFindExisting(p);if(existing){tlApply(p,existing);updated++;continue}
  const choice=tlLinks[i];if(!choice||choice==='skip'){deferred++;continue}
  if(choice==='new'){
   // A possible screenshot match may have appeared since preview; do not auto-add it.
   if(tlCandidates(p).length&&!tlExplicitNew.has(i)){deferred++;continue}
   const t={id:id(),date:tlDate(p.openedAt),time:new Date(p.openedAt).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit'}),plan:'',entry:'',exit:'',contracts:'',pnl:'',commission:'',swap:'',confirmation:'',lesson:''};tlApply(p,t);data.trades.unshift(t);added++
  }else{const t=trade(choice);if(t&&!t.brokerKey){tlApply(p,t);linked++}else deferred++}
 }
 tlFilter='tradelocker:'+tlPreview.environment+':'+tlPreview.account.id;tlStatus=added+' added · '+linked+' screenshot records linked · '+updated+' updated · '+deferred+' deferred.';tlPreview=null;tlLinks={};tlExplicitNew.clear();persist();renderBrokerSettings();
}
function tlPanel(){
 const rows=tlPreview?.positions||[],existing=rows.filter(p=>!!tlFindExisting(p)).length,pending=rows.length-existing,possible=rows.filter(p=>tlPending(p)&&tlCandidates(p).length).length,missing=rows.filter(p=>p.pnl===null||p.commission===null||p.swap===null).length;
 return '<details class="focus-saved" '+(tlBusy||tlStatus||tlPreview?'open':'')+'><summary><b>TradeLocker sync (fallback)</b></summary><p class="focus-note">Retrieval only. No trades are placed, changed or closed on your broker account.</p><div class="focus-links"><label>Environment <select aria-label="TradeLocker environment" onchange="focusTLChangeEnv(this.value)" '+(tlBusy?'disabled':'')+'>'+['','demo','live'].map(v=>'<option value="'+v+'" '+(v===tlEnvironment?'selected':'')+'>'+tlEnvLabel(v)+'</option>').join('')+'</select></label><button class="focus-button" onclick="focusTLLoad()" '+(tlBusy?'disabled':'')+'>'+ (tlAccounts.length?'Refresh accounts':'Connect / load accounts')+'</button>'+(tlAccounts.length?'<label>Account <select aria-label="GenesisFX account" onchange="focusTLSelect(this.value)" '+(tlBusy?'disabled':'')+'><option value="">Choose account</option>'+tlAccounts.map(a=>'<option value="'+E(a.id)+'" '+(a.id===tlAccount?'selected':'')+'>'+E(tlEnvLabel(tlEnvironment)+' #'+a.id+' · '+a.currency+' · '+a.status)+'</option>').join('')+'</select></label><label>History <select aria-label="History range" onchange="focusTLRange(this.value)" '+(tlBusy?'disabled':'')+'>'+[7,30,90,365].map(n=>'<option value="'+n+'" '+(n===tlDays?'selected':'')+'>'+n+' days</option>').join('')+'</select></label><button class="focus-button primary" onclick="focusTLFetch()" '+(tlBusy||!tlAccount?'disabled':'')+'>Preview history</button>':'')+'</div><p class="focus-note" role="status" aria-live="polite">'+E(tlStatus)+'</p>'+
 (tlPreview?'<div class="focus-panel"><h2>Import preview</h2><p>'+rows.length+' closed positions · '+existing+' already linked · '+pending+' new or unmatched · '+possible+' possible screenshot matches.</p><p class="focus-note">'+E(tlPreview.environment)+' · '+E(tlDate(tlPreview.from))+' through '+E(tlDate(tlPreview.to))+' · '+Number(tlPreview.skipped||0)+' incomplete/ambiguous position groups excluded. '+Number(tlPreview.unknown||0)+' order rows lacked an identifier or quantity.</p>'+(missing?'<p class="focus-warning">'+missing+' positions lack one or more monetary fields from the API. Missing net P/L, commission and swap stay blank; use a broker statement or screenshot to complete them.</p>':'')+
 '<details '+(possible?'open':'')+'><summary>Review possible matches / positions</summary><div style="max-height:420px;overflow:auto">'+rows.map((p,i)=>{const found=tlFindExisting(p),c=tlCandidates(p);return '<div class="focus-group"><div><b>'+E(p.market)+' · '+E(p.direction)+'</b><small>'+E(tlTime(p.openedAt))+' ET · '+Number(p.contracts)+' lots · '+E(p.pnl==null?'P/L unavailable':fmt(p.pnl))+'</small></div><div>'+(found?'Already linked':c.length?'<select aria-label="Match position '+i+'" onchange="focusTLLink('+i+',this.value)"><option value="">Defer - possible duplicate</option>'+c.map(t=>'<option value="'+E(t.id)+'" '+(tlLinks[i]===t.id?'selected':'')+'>'+E('Link '+(t.time||t.date)+' · '+(t.image?'screenshot':'record'))+'</option>').join('')+'<option value="new" '+(tlLinks[i]==='new'?'selected':'')+'>Import separately</option><option value="skip" '+(tlLinks[i]==='skip'?'selected':'')+'>Skip</option></select>':'New position')+'</div></div>'}).join('')+'</div></details><div class="focus-links"><button class="focus-button primary" onclick="focusTLCommit()" '+(!rows.length?'disabled':'')+'>Import confirmed positions</button><button class="focus-link" onclick="focusTLCancel()">Discard preview</button></div></div>':'')+'</details>';
}
Object.assign(window,{focusTLLoad:tlLoad,focusTLChangeEnv:tlChangeEnv,focusTLSelect:tlSelect,focusTLRange:tlRange,focusTLFetch:tlFetch,focusTLLink:tlLink,focusTLCommit:tlCommit,focusTLCancel:tlCancel,focusTLFilter:tlSetFilter});

// FlexBook share links stay in this signed-in user's local browser storage.
// Only the user's explicitly chosen public link is sent to the authenticated read-only endpoint.
let fbBusy=false,fbStatus='',fbPreview=null,fbSelected='',fbNew=true,fbDraft='';
function fbStorageKey(){return cloudUser?.id?'tradecraftFlexBook:'+cloudUser.id:null}
function fbLinks(){const key=fbStorageKey();if(!key)return [];try{const a=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(a)?a.filter(x=>typeof x.link==='string'&&typeof x.accountKey==='string'):[]}catch{return []}}
function fbSaveLinks(a){const k=fbStorageKey();if(!k)throw Error('Sign in first.');localStorage.setItem(k,JSON.stringify(a))}
function fbSelect(v){if(fbBusy)return;fbSelected=v;fbNew=!v;fbDraft='';fbPreview=null;fbStatus='';renderBrokerSettings()}
function fbRemove(){if(fbBusy||!fbSelected)return;try{fbSaveLinks(fbLinks().filter(x=>x.accountKey!==fbSelected));fbSelect('');fbStatus='Link removed. Imported trades and screenshots are unchanged.';renderBrokerSettings()}catch(e){fbStatus=e.message;renderBrokerSettings()}}
function fbMinute(v){if(!v)return '';const d=new Date(v);if(!Number.isFinite(d.valueOf()))return '';const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d),g=k=>p.find(x=>x.type===k)?.value;return g('year')+'-'+g('month')+'-'+g('day')+'T'+g('hour')+':'+g('minute')}
function fbSig(r){return [tlSymbol(r.market),r.direction,r.contracts,r.entry,r.exit,r.openedMinute,r.closedMinute].join('|')}
function fbExact(t,r){const o=t.flexOpenedMinute||fbMinute(t.brokerOpenedAt),c=t.flexClosedMinute||fbMinute(t.brokerClosedAt);return tlSymbol(t.market||t.symbol)===tlSymbol(r.market)&&(t.actualDirection||t.direction)===r.direction&&has(t.contracts)&&Math.abs(Number(t.contracts)-r.contracts)<1e-8&&has(t.entry)&&has(t.exit)&&Math.abs(Number(t.entry)-r.entry)<=0.5*10**(-r.entryDecimals)+1e-9&&Math.abs(Number(t.exit)-r.exit)<=0.5*10**(-r.exitDecimals)+1e-9&&o===r.openedMinute&&c===r.closedMinute}
function fbPlan(report){
 const groups=new Map(), used=new Set(), result=[],accountTrades=data.trades.filter(t=>t.accountKey===report.accountKey);
 for(const r of report.rows){const key=fbSig(r);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r)}
 for(const [sig,rs] of groups){
  const prefix='flexbook:'+report.accountKey+':'+sig+':', existing=accountTrades.filter(t=>t.flexKey?.startsWith(prefix));
  if(rs.some(r=>r.pnl!==rs[0].pnl)||existing.length>rs.length){result.push({action:'skip',count:rs.length,reason:'Indistinguishable records or changed count'});continue}
  const candidate=accountTrades.filter(t=>!t.flexKey&&!used.has(t.id)&&fbExact(t,rs[0])).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  if(candidate.length>rs.length-existing.length){result.push({action:'skip',count:rs.length,reason:'Multiple execution matches'});continue}
  const unmatched=rs.length-existing.length-candidate.length;
  const nearby=accountTrades.some(t=>!t.flexKey&&!candidate.includes(t)&&!used.has(t.id)&&tlSymbol(t.market||t.symbol)===tlSymbol(rs[0].market)&&(t.actualDirection||t.direction)===rs[0].direction&&((t.flexOpenedMinute||fbMinute(t.brokerOpenedAt)||t.date||'').slice(0,10)===rs[0].openedMinute.slice(0,10)));
  const manual=data.trades.some(t=>!t.accountKey&&t.plan!=='no-trade'&&tlSymbol(t.market||t.symbol)===tlSymbol(rs[0].market)&&t.date===rs[0].openedMinute.slice(0,10)&&(!(t.actualDirection||t.direction)||(t.actualDirection||t.direction)===rs[0].direction));
  if(unmatched>0&&(nearby||manual)){result.push({action:'skip',count:rs.length,reason:'Possible unmatched existing trade or screenshot'});continue}
  for(let i=0;i<rs.length;i++){let key=prefix+i,t=existing.find(x=>x.flexKey===key),r=rs[i];if(!t)t=candidate.shift();if(t)used.add(t.id);result.push({action:t?'update':'add',row:r,key,id:t?.id})}
 }
 return result
}
async function fbRefresh(){
 if(fbBusy)return;fbBusy=true;fbPreview=null;fbStatus='Reading FlexBook history…';
 const draft=$('fbLinkInput')?.value.trim()||fbDraft;fbDraft=draft;renderBrokerSettings();
 try{
  await cloudInit();if(!cloudUser)throw Error('Sign in to Supabase in Settings first.');
  const saved=fbLinks().find(x=>x.accountKey===fbSelected),link=fbNew?draft:saved?.link;
  if(!link||!/^https:\/\/dashboard\.genesisfxmarkets\.com\/share\/[a-f0-9]{32}$/i.test(link))throw Error('Paste a GenesisFX FlexBook share link.');
  const {data:{session}}=await cloudClient.auth.getSession();if(!session)throw Error('Sign in again.');
  const response=await fetch('/api/flexbook',{method:'POST',headers:{'Content-Type':'application/json',authorization:'Bearer '+session.access_token,apikey:cloudCfg().key},body:JSON.stringify({link})});
  const reply=await response.json().catch(()=>null);if(!response.ok||!reply)throw Error(reply?.error||'FlexBook connection failed (HTTP '+response.status+').');
  if(!Array.isArray(reply.rows)||reply.count!==reply.rows.length||!/^tradelocker:(live|demo):\d+$/.test(reply.accountKey)||!Number.isFinite(reply.net)||!reply.rows.every(r=>Number.isFinite(r.pnl)))throw Error('Unexpected FlexBook report.');
  if(saved&&saved.accountKey!==reply.accountKey)throw Error('The link now points to a different account. Add it as a new connection.');
  const list=fbLinks().filter(x=>x.accountKey!==reply.accountKey);list.push({accountKey:reply.accountKey,link});fbSaveLinks(list);fbSelected=reply.accountKey;fbNew=false;fbDraft='';
  fbPreview=reply;fbStatus='Connected. Review before importing.';
 }catch(e){fbStatus=String(e.message||e).slice(0,260)}finally{fbBusy=false;if(tab==='settings')renderBrokerSettings()}
}
function fbCommit(){
 if(!fbPreview||fbBusy)return;const report=fbPreview,plan=fbPlan(report);let added=0,updated=0,skipped=0,conflicts=0;
 for(const p of plan){
  if(p.action==='skip'){skipped+=p.count;continue}
  const r=p.row,t=p.action==='update'?trade(p.id):{id:id(),date:r.openedMinute.slice(0,10),time:r.openedMinute.slice(11),market:r.market,actualDirection:r.direction,direction:r.direction,status:'closed',plan:'',entry:String(r.entry),exit:String(r.exit),contracts:String(r.contracts),pnl:'',commission:'',swap:'',confirmation:'',lesson:''};
  if(!t){skipped++;continue}t.accountKey=report.accountKey;t.flexKey=p.key;t.flexOpenedMinute=r.openedMinute;t.flexClosedMinute=r.closedMinute;t.flexReportedPnl=r.pnl;t.flexSource='GenesisFX FlexBook';
  if(!has(t.durationMinutes))t.durationMinutes=(Date.parse(r.closedMinute+'Z')-Date.parse(r.openedMinute+'Z'))/60000;
  if(report.reconciled){if(!has(t.pnl)||t.pnlSource==='FlexBook'){t.pnl=String(r.pnl);t.pnlSource='FlexBook'}else if(Math.abs(Number(t.pnl)-r.pnl)>0.005)conflicts++}
  if(p.action==='add'){data.trades.unshift(t);added++}else updated++;
 }
 tlFilter=report.accountKey;fbStatus=added+' added · '+updated+' matched · '+skipped+' deferred · '+conflicts+' existing P/L values preserved.';fbPreview=null;persist();renderBrokerSettings()
}
function fbPanel(){
 const saved=fbLinks(),p=fbPreview,plan=p?fbPlan(p):[],added=plan.filter(x=>x.action==='add').length,matched=plan.filter(x=>x.action==='update').length,deferred=plan.filter(x=>x.action==='skip').reduce((a,x)=>a+x.count,0);
 return '<details class="focus-saved" '+'open'+'><summary><b>GenesisFX FlexBook</b></summary><p class="focus-note">Save one share link per account. Refresh and review closed trades. No trading access.</p><label>Account <select aria-label="FlexBook account" onchange="focusFBSelect(this.value)" '+(fbBusy?'disabled':'')+'><option value="">Add a new account link</option>'+saved.map(x=>'<option value="'+E(x.accountKey)+'" '+(x.accountKey===fbSelected?'selected':'')+'>'+E(tlLabel(x.accountKey))+'</option>').join('')+'</select></label>'+(fbNew?'<label>FlexBook share link<input type="url" id="fbLinkInput" value="'+E(fbDraft)+'" placeholder="https://dashboard.genesisfxmarkets.com/share/…" autocomplete="off" '+(fbBusy?'disabled':'')+'></label>':'')+'<div class="focus-links"><button class="focus-button primary" onclick="focusFBRefresh()" '+(fbBusy?'disabled':'')+'>'+ (fbBusy?'Reading…':fbNew?'Connect & preview':'Refresh & preview')+'</button>'+(!fbNew?'<button class="focus-link" onclick="focusFBRemove()" '+(fbBusy?'disabled':'')+'>Remove saved link</button>':'')+'</div><p class="focus-note" role="status">'+E(fbStatus)+'</p>'+(p?'<div class="focus-panel"><h2>'+E(tlLabel(p.accountKey))+'</h2><p>'+p.count+' closed trades · '+E(fmt(p.net))+' reported net P/L</p><p>'+matched+' matched · '+added+' new · '+deferred+' deferred to prevent duplicates.</p>'+(p.reconciled?'<p class="focus-note">Closed-trade P/L reconciles with reported net profit. Existing confirmed P/L is preserved if it differs. Separate commission and swap values are not available.</p>':'<p class="focus-warning">Trade P/L totals do not reconcile to reported net profit. Amounts are saved as reported values separately, not counted as net P/L.</p>')+'<div class="focus-links"><button class="focus-button primary" onclick="focusFBCommit()" '+(!matched&&!added?'disabled':'')+'>Import confirmed trades</button><button class="focus-link" onclick="focusFBCancel()">Discard preview</button></div></div>':'')+'</details>'
}
Object.assign(window,{focusFBSelect:fbSelect,focusFBRemove:fbRemove,focusFBRefresh:fbRefresh,focusFBCommit:fbCommit,focusFBCancel:()=>{fbPreview=null;fbStatus='Preview discarded.';renderBrokerSettings()}});

function journalRecords(items){return (items.length?items.map(t=>{const k=E(t.id),open=selectedReview===t.id,violation=t.actualDirection&&t.direction&&t.actualDirection!==t.direction;
 return '<article class="focus-trade"><button class="focus-record" onclick="focusReview(\''+k+'\')"><span><b>'+E(t.market||t.symbol||'Unknown')+' · '+E(t.actualDirection||t.direction||'')+'</b><small>'+E(t.date)+' '+E(t.time||'')+' · '+E(t.status||'Recorded')+(t.accountKey&&tlFilter==='all'?' · '+E(tlLabel(t.accountKey)):'')+'</small></span><span class="review-result">'+(has(t.pnl)?'<b class="'+(Number(t.pnl)<0?'journal-negative':Number(t.pnl)>0?'journal-positive':'')+'">'+E(fmt(t.pnl))+'</b>':'')+'<small>'+ (violation?'Against trend · ':'')+(t.plan==='yes'||t.plan==='no'?'Reviewed':'Review')+' '+(open?'−':'+')+'</small></span></button>'+(open?'<div class="focus-detail">'+plannedSizingHTML(t)+(t.brokerKey?'<p class="focus-note">GenesisFX · Position #'+E(t.brokerPositionId)+' · '+E(tlTime(t.brokerOpenedAt))+' → '+E(tlTime(t.brokerClosedAt))+' ET · '+Math.round(t.durationMinutes)+' min · '+E(t.contracts)+' lots</p>':'')+'<div class="focus-images">'+['entry','exit'].map(stage=>{let img=t[stage==='entry'?'image':'exitImage'];let a=t[stage+'AI'];return '<div><b>'+stage[0].toUpperCase()+stage.slice(1)+'</b>'+(img?'<img src="'+E(img)+'" alt="'+stage+' screenshot" loading="lazy"><p class="focus-note">'+E(t[stage+'AIStatus']||'Saved')+'</p>'+(a?'<p class="focus-note">'+E(a.notes||'')+'</p><p class="focus-note">'+E(fields.filter(([key])=>a[key]!==null&&a[key]!==undefined).map(([key,label])=>label+': '+a[key]).join(' · '))+'</p><button class="focus-button" onclick="focusApply(\''+k+'\',\''+stage+'\')">Apply suggested fields</button>':'<button class="focus-link" onclick="focusAnalyze(\''+k+'\',\''+stage+'\')">Analyze screenshot</button>'):'<p class="focus-note">No image</p>')+'</div>'}).join('')+'</div><details><summary>Confirm or edit extracted details</summary><div class="focus-fields">'+fields.map(([key,label])=>'<label>'+label+'<input value="'+E(t[key]??'')+'" onchange="focusEdit(\''+k+'\',\''+key+'\',this.value)"></label>').join('')+'<label>Actual direction<select onchange="focusEdit(\''+k+'\',\'actualDirection\',this.value)">'+['','Long','Short'].map(v=>'<option '+(v===(t.actualDirection||'')?'selected':'')+'>'+v+'</option>').join('')+'</select></label><label>Followed strategy?<select onchange="focusEdit(\''+k+'\',\'plan\',this.value)">'+[['','Not reviewed'],['yes','Yes'],['no','No']].map(([v,l])=>'<option value="'+v+'" '+(v===t.plan?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label>Exit reason<input value="'+E(t.exitReason||'')+'" onchange="focusEdit(\''+k+'\',\'exitReason\',this.value)"></label></div></details></div>':'')+'</article>'}).join(''):'<div class="focus-panel focus-note">No trades captured yet.</div>');}

let journalRange='all',journalObserver=null,journalLimit=10;
function journalDay(t){return String(t.flexClosedMinute||fbMinute(t.brokerClosedAt)||fbMinute(t.capturedExitAt)||fbMinute(t.capturedEntryAt)||t.date||'').slice(0,10)}
function journalData(items,range,today){
 const cutoff=range==='all'?'':new Date(Date.parse(today+'T00:00:00Z')-(Number(range)-1)*86400000).toISOString().slice(0,10);
 const rows=items.filter(t=>t.plan!=='no-trade'&&(!cutoff||journalDay(t)>=cutoff));
 const known=rows.filter(t=>has(t.pnl)),total=known.reduce((sum,t)=>sum+Number(t.pnl),0),wins=known.filter(t=>Number(t.pnl)>0).length;
 const dated=rows.filter(t=>/^\d{4}-\d{2}-\d{2}$/.test(journalDay(t)));
 const days=new Set(dated.map(journalDay)),monthly=days.size>60,weekly=days.size>21&&!monthly,groups={};
 const key=t=>{const d=journalDay(t);if(monthly)return d.slice(0,7);if(weekly){const dt=new Date(d+'T00:00:00Z');dt.setUTCDate(dt.getUTCDate()-(dt.getUTCDay()+6)%7);return dt.toISOString().slice(0,10)}return d};
 for(const t of dated){const k=key(t),g=groups[k]||(groups[k]={label:k,count:0,known:0,net:0});g.count++;if(has(t.pnl)){g.known++;g.net+=Number(t.pnl)}}
 let running=0;const buckets=Object.values(groups).sort((a,b)=>a.label.localeCompare(b.label)).map(g=>({...g,cumulative:g.known?(running+=g.net):null}));
 return {rows,known,total,wins,buckets,period:monthly?'Monthly':weekly?'Weekly':'Daily',undated:rows.length-dated.length};
}
function journalChart(title,id,empty){return '<section class="journal-graph"><h3>'+E(title)+'</h3>'+(empty?'<div class="journal-chart-empty">'+E(empty)+'</div>':'<canvas id="'+id+'" role="img" aria-label="'+E(title)+'"></canvas>')+'</section>'}
function journalOverview(items){
 const d=journalData(items,journalRange,localDate()),hasChart=d.buckets.some(b=>b.known),hasTrades=d.buckets.length>0;
 const metric=(name,value,cls='')=>'<div><small>'+name+'</small><strong class="'+cls+'">'+E(value)+'</strong></div>';
 return '<div class="journal-range" aria-label="Date range">'+[['7','7D'],['30','30D'],['90','90D'],['all','All']].map(([k,l])=>'<button class="'+(journalRange===k?'active':'')+'" aria-pressed="'+(journalRange===k)+'" onclick="focusJournalRange(\''+k+'\')">'+l+'</button>').join('')+'</div>'+
 '<div class="journal-summary">'+metric('Net P/L',d.known.length?fmt(d.total):'—',d.known.length?(d.total<0?'journal-negative':d.total>0?'journal-positive':''):'')+metric('Win rate',d.known.length?(d.wins/d.known.length*100).toFixed(1)+'%':'—')+metric('Trades',String(d.rows.length))+'</div>'+
 '<div class="journal-charts">'+journalChart('Cumulative recorded P/L','journalPnlLine',hasChart?'':'No dated P/L recorded yet')+journalChart(d.period+' net P/L','journalPnlBars',hasChart?'':'No dated P/L recorded yet')+journalChart(d.period+' trade activity','journalCount',hasTrades?'':'No dated trades in this range')+'</div>'+
 (d.known.length!==d.rows.length||d.undated?'<small class="journal-coverage">P/L recorded for '+d.known.length+' of '+d.rows.length+' trades.'+(d.undated?' '+d.undated+' undated; omitted from charts.':'')+'</small>':'');
}
function journalDraw(canvas,buckets,mode){
 if(!canvas)return;const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
 const scale=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
 const c=canvas.getContext('2d');if(!c)return;c.scale(scale,scale);
 const vals=buckets.map(b=>mode==='count'?b.count:mode==='line'?b.cumulative:b.known?b.net:null);
 const nums=vals.filter(v=>v!==null);if(!nums.length)return;
 let low=Math.min(0,...nums),high=Math.max(0,...nums);if(low===high)high=low+1;
 const fmtAxis=v=>mode==='count'?String(Math.round(v)):((v<0?'−':'')+'$'+(Math.abs(v)>=1000?(Math.abs(v)/1000).toFixed(1)+'k':Math.abs(v).toFixed(Math.abs(v)<10?1:0)));
 const left=Math.max(44,Math.min(82,8+Math.max(fmtAxis(low).length,fmtAxis(high).length)*7)),right=w-12,top=12,bottom=h-28,plot=Math.max(1,right-left),y=v=>bottom-(v-low)/(high-low)*(bottom-top),x=i=>left+(i+.5)*plot/buckets.length;
 c.font='11px system-ui, sans-serif';c.textBaseline='middle';c.textAlign='right';
 const ticks=mode==='count'?Array.from({length:Math.min(4,high)+1},(_,i)=>Math.round(high*i/Math.min(4,high))):Array.from({length:5},(_,i)=>low+(high-low)*i/4);
 for(const v of ticks){const yy=y(v);c.strokeStyle='#293449';c.lineWidth=1;c.beginPath();c.moveTo(left,yy);c.lineTo(right,yy);c.stroke();c.fillStyle='#aebbd0';c.fillText(fmtAxis(v),left-7,yy)}
 if(low<0&&high>0){c.strokeStyle='#65728a';c.beginPath();c.moveTo(left,y(0));c.lineTo(right,y(0));c.stroke()}
 if(mode==='line'){
  c.strokeStyle='#bb9bff';c.lineWidth=2.4;c.lineJoin='round';c.beginPath();let connected=false;
  vals.forEach((v,i)=>{if(v===null){connected=false;return}if(connected)c.lineTo(x(i),y(v));else c.moveTo(x(i),y(v));connected=true});c.stroke();
  vals.forEach((v,i)=>{if(v===null)return;c.fillStyle='#d2baff';c.beginPath();c.arc(x(i),y(v),buckets.length>35?2:3,0,2*Math.PI);c.fill()});
 }else{
  const bw=Math.max(1,Math.min(27,plot/buckets.length*.65));vals.forEach((v,i)=>{if(v===null)return;const yy=y(v),z=y(0);c.fillStyle=mode==='count'?'#af91f3':v<0?'#f2798b':'#5ed9aa';c.fillRect(x(i)-bw/2,Math.min(yy,z),bw,Math.max(1,Math.abs(z-yy)))});
 }
 const n=Math.min(buckets.length,Math.max(1,Math.floor(plot/78))),indices=n===1?[buckets.length-1]:Array.from({length:n},(_,i)=>Math.round(i*(buckets.length-1)/(n-1)));
 c.fillStyle='#aebbd0';c.textBaseline='top';indices.forEach((i,j)=>{c.textAlign=n===1?'center':j===0?'left':j===indices.length-1?'right':'center';const b=buckets[i].label;const label=b.length===7?b.slice(5)+'/'+b.slice(0,4):b.slice(5).replace('-','/');c.fillText(label,n===1?x(i):j===0?left:j===indices.length-1?right:x(i),bottom+9)});
}
function journalMount(items){
 if(journalObserver){journalObserver.disconnect();journalObserver=null}
 const d=journalData(items,journalRange,localDate());
 const charts=[['journalPnlLine','line'],['journalPnlBars','pnl'],['journalCount','count']].map(([id,mode])=>[$(id),mode]).filter(([el])=>el);
 if(!charts.length)return;
 const draw=()=>{for(const [el,mode] of charts)journalDraw(el,d.buckets,mode)};
 draw();if(typeof ResizeObserver!=='undefined'){journalObserver=new ResizeObserver(draw);for(const [el] of charts)journalObserver.observe(el)}
}
function journalSetRange(range){journalRange=['7','30','90','all'].includes(range)?range:'all';renderPerformance()}
function journalMore(){journalLimit+=10;renderJournal()}
function renderJournal(){
 const root=$('trades'),items=data.trades.filter(t=>t.plan!=='no-trade'&&tlMatches(t)).slice().sort((a,b)=>(journalDay(b)+' '+String(b.capturedExitAt||b.flexClosedMinute||b.brokerClosedAt||b.time||'')).localeCompare(journalDay(a)+' '+String(a.capturedExitAt||a.flexClosedMinute||a.brokerClosedAt||a.time||'')));
 root.innerHTML='<div class="focus-history journal-shell journal-review">'+tlFilterHTML()+journalRecords(items.slice(0,journalLimit))+(items.length>journalLimit?'<button class="focus-button" onclick="focusJournalMore()">Show more trades</button>':'')+'<button class="focus-link" onclick="go(\'options\')">Original planner & records</button></div>';
}
Object.assign(window,{focusJournalRange:journalSetRange,focusJournalMore:journalMore});
function renderPerformance(){const filtered=data.trades.filter(t=>t.plan!=='no-trade'&&tlMatches(t)),items=journalData(filtered,journalRange,localDate()).rows,valid=items.filter(t=>has(t.pnl)),total=valid.reduce((a,t)=>a+Number(t.pnl),0),feeRows=items.filter(t=>has(t.commission)),swapRows=items.filter(t=>has(t.swap)),dates=new Set(items.map(journalDay).filter(Boolean)),held=items.filter(t=>has(t.durationMinutes)),groups={};
 for(const t of items){let k=(t.market||t.symbol||'Unknown')+' · '+(t.actualDirection||t.direction||'Unknown');(groups[k]||(groups[k]=[])).push(t)}
 const metric=(l,v)=>'<div class="focus-metric"><small>'+E(l)+'</small><strong>'+E(v)+'</strong></div>';
 const grouped=Object.entries(groups).map(([k,ts])=>{const v=ts.filter(t=>has(t.pnl));return {k,n:ts.length,known:v.length,net:v.reduce((a,t)=>a+Number(t.pnl),0),wr:v.length?v.filter(t=>Number(t.pnl)>0).length/v.length*100:null}}).sort((a,b)=>b.net-a.net);
 $('analytics').innerHTML='<div class="focus-performance journal-shell">'+tlFilterHTML()+journalOverview(filtered)+'<details class="focus-saved"><summary><b>Detailed statistics</b></summary><div class="focus-metrics">'+metric('Trades per active day',dates.size?(items.length/dates.size).toFixed(1):'—')+metric('Commission recorded',feeRows.length?fmt(feeRows.reduce((a,t)=>a+Number(t.commission),0)):'—')+metric('Swap recorded',swapRows.length?fmt(swapRows.reduce((a,t)=>a+Number(t.swap),0)):'—')+metric('Average net P/L per recorded trade',valid.length?fmt(total/valid.length):'—')+metric('Average recorded hold time',held.length?(held.reduce((a,t)=>a+Number(t.durationMinutes),0)/held.length).toFixed(1)+' min':'—')+'</div><p class="focus-note">P/L coverage: '+valid.length+' / '+items.length+' trades. Commission: '+feeRows.length+' / '+items.length+'. Missing values are not treated as zero. P/L uses recorded net values, including reconciled FlexBook results; commissions are not deducted again.</p><div class="focus-panel"><h2>Performance by instrument and direction</h2>'+ (grouped.length?grouped.map(g=>'<div class="focus-group"><div><b>'+E(g.k)+'</b><small>'+g.n+' trades · '+g.known+' with P/L</small></div><div><b>'+ (g.known?fmt(g.net):'—')+'</b><small>'+ (g.wr===null?'—':g.wr.toFixed(1)+'% WR')+'</small></div></div>').join(''):'<p class="focus-note">Record completed trades to see results.</p>')+'</div></details><details><summary>Previous challenge analytics</summary><div id="focusLegacyStats"></div></details></div>';
 const planned=Object.entries(data.optionsPlans||{}).flatMap(([d,p])=>(p.tickers||[]).flatMap(t=>(t.setups||[]).filter(z=>z.status==='Entered'||z.status==='Closed'||z.events?.some(e=>e.action==='Entry')).map(z=>({d,z,t}))));
 if(planned.length){const recorded=planned.filter(x=>has(x.z.pnl));$('analytics').insertAdjacentHTML('beforeend','<div class="focus-panel"><h2>Original planner records</h2><p>'+planned.length+' entered setups · '+recorded.length+' with recorded P/L · '+(recorded.length?fmt(recorded.reduce((a,x)=>a+Number(x.z.pnl),0)):'—')+'</p><p class="focus-note">Separate totals avoid potentially double-counting historical records.</p></div>')}
 const root=$('analytics'),newContent=root.innerHTML;oldAnalytics();const legacyContent=root.innerHTML;root.innerHTML=newContent;$('focusLegacyStats').innerHTML=legacyContent;journalMount(filtered);
}
function renderResourcePage(){oldResources();$('resources').insertAdjacentHTML('afterbegin','<div class="focus-resource-links"><button class="focus-button" onclick="go(\'studies\')">Chart studies</button><a class="focus-button" href="resources/trading-mastery.html">Study guide & flashcards</a><button class="focus-button" onclick="go(\'calendar\')">Challenge calendar</button><button class="focus-button" onclick="go(\'settings\')">Settings</button></div>')}
function renderBrokerSettings(){const root=$('focusBrokerSettings');if(root)root.innerHTML=fbPanel()+tlPanel()}
function settingsPage(){oldSettings();$('settings').insertAdjacentHTML('afterbegin',sizingSettingsHTML());$('settings').insertAdjacentHTML('afterbegin','<div class="panel"><h2>Screenshot AI</h2><label class="check"><input type="checkbox" '+(aiEnabled()?'checked':'')+' onchange="focusSetAI(this.checked)"> Send captured screenshots to configured AI extraction service</label><p class="muted">Requires an active Supabase project, authenticated session and deployed analyze-trade-screenshot function with server-side OpenAI API key. AI suggestions need confirmation. Images save locally even when AI is unavailable.</p><button id="focusAITestButton" class="focus-button" onclick="focusTestAI()">Test AI connection</button><p id="focusAITestStatus" class="focus-note" role="status" aria-live="polite"></p></div>');$('settings').insertAdjacentHTML('afterbegin','<div class="journal-connections" id="focusBrokerSettings"></div>');renderBrokerSettings();showAITestStatus()}
function focusedNav(){const all=[...pages];$('nav').innerHTML=all.map(([k,l,i])=>'<button class="nav '+(tab===k?'active':'')+'" onclick="go(\''+k+'\')"><span class="navicon">'+i+'</span>'+l+'</button>').join('');$('mobileNav').innerHTML=all.map(([k,l,i])=>'<button class="'+(tab===k?'active':'')+'" onclick="go(\''+k+'\')">'+i+'<span>'+l+'</span></button>').join('')}
go=function(k){if(k==='daily'||k==='report')k='options';if(![...pages,...legacy].some(x=>x[0]===k))k='dashboard';if(k!=='analytics'&&journalObserver){journalObserver.disconnect();journalObserver=null}if(k==='trades'&&tab!=='trades')journalLimit=10;tab=k;document.querySelectorAll('main > section').forEach(el=>el.classList.toggle('active',el.id===k));$('pageTitle').textContent=[...pages,...legacy].find(x=>x[0]===k)[1];document.body.classList.toggle('focus-execution',k==='dashboard');render();window.scrollTo(0,0)};
renderDashboard=renderExecution;renderTrades=renderJournal;renderAnalytics=renderPerformance;renderResources=renderResourcePage;renderSettings=settingsPage;nav=focusedNav;
render=function(){focusedNav();if($('activeDate'))$('activeDate').value=date;if(tab==='dashboard')renderExecution();else if(tab==='trades')renderJournal();else if(tab==='analytics')renderPerformance();else if(tab==='resources')renderResourcePage();else if(tab==='settings')settingsPage();else if(tab==='options')oldOptions();else if(tab==='studies')oldStudies();else if(tab==='calendar')renderCalendar()};
Object.assign(window,{focusNew:newSetup,focusResume:resume,focusAnswer:answer,focusBack:back,focusRecheck:recheck,focusSkip:skip,focusDeactivate:deactivate,focusCapture:capture,focusSetupCapture:captureSetup,focusReview:review,focusEdit:editTrade,focusApply:applyAI,focusAnalyze:analyzeAgain,focusSetAI:setAI,focusTestAI:testAIConnection,focusSizingPrice:sizingPrice,focusSaveSizingSettings:saveSizingSettings,focusWaitingNote:setWaitingNote});
document.body.classList.add('focus-journal');document.querySelector('.hero-copy .subtitle')?.remove();document.querySelector('.hero-quote')?.remove();document.querySelector('.sidebar-quote')?.remove();document.querySelector('.hero-progress')?.classList.add('focus-date');document.querySelector('.footer')?.remove();document.querySelector('.brand').textContent='Trade Journal';
const dateControl=$('activeDate');if(dateControl){dateControl.setAttribute('aria-label','Trading session date')}
document.addEventListener('paste',event=>{if(tab!=='dashboard'||document.activeElement?.matches('input,textarea,select'))return;const f=Array.from(event.clipboardData?.files||[]).find(x=>x.type.startsWith('image/'));const s=setup();if(!f||!s||busy)return;event.preventDefault();if(s.status==='entered')capture(f,'exit');else if(s.step===questions.length)capture(f,'entry');else captureSetup(f)});
go('dashboard');
})();
