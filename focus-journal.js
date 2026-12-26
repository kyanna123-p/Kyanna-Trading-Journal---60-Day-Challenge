/* Focused journal: append-only compatible with existing local/Supabase data. */
(function(){
'use strict';
const E=esc, choices=['Bullish','Bearish','Sideways / unclear'];
const oldOptions=renderOptions,oldStudies=renderStudies,oldResources=renderResources,oldSettings=renderSettings,oldAnalytics=renderAnalytics;
const pages=[['dashboard','Trade','↗'],['trades','Journal','▤'],['analytics','Performance','▥'],['resources','Resources','◇']];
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
 body='<h2>What are you trading?</h2><div class="focus-form"><input id="focusSymbol" aria-label="Trading symbol" placeholder="NAS100, XAUUSD…" list="focusSymbols" onkeydown="if(event.key===\'Enter\')focusNew()"><button class="focus-button primary" onclick="focusNew()">Continue</button></div><datalist id="focusSymbols">'+[...new Set(['NAS100','XAUUSD','MNQ','MES','MGC','M2K',...data.trades.map(t=>t.market||t.symbol).filter(Boolean)])].map(x=>'<option value="'+E(x)+'">').join('')+'</datalist>';
 }else if(s.status==='entered'){
 body='<div class="focus-kicker">'+E(s.symbol)+' · '+direction(s)+'</div><h2>Manage the trade</h2><p>Follow your stop and exit rules. Capture the exit when complete.</p>'+fileButton('exit')+'<button class="focus-link" onclick="focusDeactivate()">Return to setup list</button>';
 }else if(s.step===questions.length){
 const count=data.trades.filter(t=>t.date===date&&(t.status==='open'||t.capturedEntryAt||t.entry!==''&&t.entry!=null)).length;
 body='<div class="focus-kicker">'+E(s.symbol)+' · '+direction(s)+' only</div><h2>5M entry confirmed</h2>'+(count>=2?'<div class="focus-warning">You have already logged at least two entries this session. Your trade-frequency target is 1–2.</div>':'')+fileButton('entry')+'<button class="focus-link" onclick="focusBack()">Back</button><button class="focus-link" onclick="focusSkip()">Skip setup</button>';
 }else{
 const q=questions[s.step],waiting=s.answers[s.step]!==undefined,study=data.studies.find(x=>x.id===s.studyId);
 body='<div class="focus-kicker">'+E(s.symbol)+' · '+(s.step+1)+' / '+questions.length+'</div><div class="focus-steps">'+questions.map((_,i)=>'<i class="'+(i<=s.step?'on':'')+'"></i>').join('')+'</div><h2>'+q[0]+'</h2><p>'+q[1]+'</p>'+(waiting?'<div class="focus-warning">Waiting for alignment or confirmation. Your progress is saved.</div>':'')+'<div class="focus-choices">'+q[2].map(v=>'<button class="focus-button '+(s.answers[s.step]===v?'selected':'')+'" onclick="focusAnswer(\''+v+'\')">'+v+'</button>').join('')+'</div>'+(s.step===0?'<label class="focus-capture">'+(study?'Replace setup chart':'Attach setup chart (optional)')+'<input type="file" accept="image/*" onchange="focusSetupCapture(this.files[0])"></label>'+(study?'<p class="focus-note">Chart saved. '+E(study.ai?.notes||study.aiStatus||'')+'</p>':''):'')+'<div class="focus-links">'+(s.step?'<button class="focus-link" onclick="focusBack()">Back</button>':'')+'<button class="focus-link" onclick="focusRecheck()">Refresh trend</button><button class="focus-link" onclick="focusDeactivate()">Save & wait</button><button class="focus-link" onclick="focusSkip()">Skip</button></div>';
 }
 root.innerHTML='<div class="focus-work"><div class="focus-panel">'+body+'</div>'+(open.length?'<details class="focus-saved"><summary>Resume another saved setup</summary>'+open.map(({d,s:x})=>'<button class="focus-resume" onclick="focusResume(\''+E(x.id)+'\')"><b>'+E(x.symbol)+'</b><span>'+E(d)+' · '+(x.status==='entered'?'In trade':'Waiting')+'</span></button>').join('')+'</details>':'')+'</div>';
}
const fields=[['entry','Entry'],['exit','Exit'],['stop','Stop'],['target','Target'],['contracts','Size'],['pnl','Realized net P/L ($)'],['commission','Commission ($)'],['swap','Swap ($)'],['confirmation','Setup pattern'],['lesson','Lesson']];
function editTrade(k,key,val){const t=trade(k);if(!t||![...fields.map(x=>x[0]),'plan','actualDirection','exitReason'].includes(key))return;t[key]=val;persist()}
function applyAI(k,stage){const t=trade(k),a=t?.[stage+'AI'];if(!a)return;for(const [key] of fields){if(key==='lesson')continue;if((t[key]===undefined||t[key]==='')&&a[key]!==null&&a[key]!==undefined&&(typeof a[key]==='number'||typeof a[key]==='string'))t[key]=String(a[key])}if(!t.actualDirection&&['Long','Short'].includes(a.actualDirection))t.actualDirection=a.actualDirection;t[stage+'AIStatus']='Suggestions applied';refresh()}
function analyzeAgain(k,stage){let t=trade(k);if(t)analyze(t,stage)}
function review(k){selectedReview=selectedReview===k?null:k;renderJournal()}
function renderJournal(){let root=$('trades'),items=data.trades.slice().sort((a,b)=>String(b.capturedEntryAt||b.date||'').localeCompare(String(a.capturedEntryAt||a.date||'')));
 root.innerHTML='<div class="focus-history"><div class="focus-row"><h2>Trade history</h2><button class="focus-link" onclick="go(\'options\')">Original planner & records</button></div>'+(items.length?items.map(t=>{const k=E(t.id),open=selectedReview===t.id,violation=t.actualDirection&&t.direction&&t.actualDirection!==t.direction;
 return '<article class="focus-trade"><button class="focus-record" onclick="focusReview(\''+k+'\')"><span><b>'+E(t.market||t.symbol||'Unknown')+' · '+E(t.actualDirection||t.direction||'')+'</b><small>'+E(t.date)+' '+E(t.time||'')+' · '+E(t.status||'Recorded')+'</small></span><span>'+ (violation?'Against trend · ':'')+'Review '+(open?'−':'+')+'</span></button>'+(open?'<div class="focus-detail"><div class="focus-images">'+['entry','exit'].map(stage=>{let img=t[stage==='entry'?'image':'exitImage'];let a=t[stage+'AI'];return '<div><b>'+stage[0].toUpperCase()+stage.slice(1)+'</b>'+(img?'<img src="'+E(img)+'" alt="'+stage+' screenshot" loading="lazy"><p class="focus-note">'+E(t[stage+'AIStatus']||'Saved')+'</p>'+(a?'<p class="focus-note">'+E(a.notes||'')+'</p><p class="focus-note">'+E(fields.filter(([key])=>a[key]!==null&&a[key]!==undefined).map(([key,label])=>label+': '+a[key]).join(' · '))+'</p><button class="focus-button" onclick="focusApply(\''+k+'\',\''+stage+'\')">Apply suggested fields</button>':'<button class="focus-link" onclick="focusAnalyze(\''+k+'\',\''+stage+'\')">Analyze screenshot</button>'):'<p class="focus-note">No image</p>')+'</div>'}).join('')+'</div><details><summary>Confirm or edit extracted details</summary><div class="focus-fields">'+fields.map(([key,label])=>'<label>'+label+'<input value="'+E(t[key]??'')+'" onchange="focusEdit(\''+k+'\',\''+key+'\',this.value)"></label>').join('')+'<label>Actual direction<select onchange="focusEdit(\''+k+'\',\'actualDirection\',this.value)">'+['','Long','Short'].map(v=>'<option '+(v===(t.actualDirection||'')?'selected':'')+'>'+v+'</option>').join('')+'</select></label><label>Followed strategy?<select onchange="focusEdit(\''+k+'\',\'plan\',this.value)">'+[['','Not reviewed'],['yes','Yes'],['no','No']].map(([v,l])=>'<option value="'+v+'" '+(v===t.plan?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label>Exit reason<input value="'+E(t.exitReason||'')+'" onchange="focusEdit(\''+k+'\',\'exitReason\',this.value)"></label></div></details></div>':'')+'</article>'}).join(''):'<div class="focus-panel focus-note">No trades captured yet.</div>')+'</div>';
}
function renderPerformance(){const items=data.trades.filter(t=>t.plan!=='no-trade'),valid=items.filter(t=>has(t.pnl)),wins=valid.filter(t=>Number(t.pnl)>0),total=valid.reduce((a,t)=>a+Number(t.pnl),0),feeRows=items.filter(t=>has(t.commission)),swapRows=items.filter(t=>has(t.swap)),dates=new Set(items.map(t=>t.date).filter(Boolean)),groups={};
 for(const t of items){let k=(t.market||t.symbol||'Unknown')+' · '+(t.actualDirection||t.direction||'Unknown');(groups[k]||(groups[k]=[])).push(t)}
 const metric=(l,v)=>'<div class="focus-metric"><small>'+E(l)+'</small><strong>'+E(v)+'</strong></div>';
 const grouped=Object.entries(groups).map(([k,ts])=>{const v=ts.filter(t=>has(t.pnl));return {k,n:ts.length,known:v.length,net:v.reduce((a,t)=>a+Number(t.pnl),0),wr:v.length?v.filter(t=>Number(t.pnl)>0).length/v.length*100:null}}).sort((a,b)=>b.net-a.net);
 $('analytics').innerHTML='<div class="focus-performance"><div class="focus-metrics">'+metric('Recorded net P/L',valid.length?fmt(total):'—')+metric('Win rate',valid.length?(wins.length/valid.length*100).toFixed(1)+'%':'—')+metric('Trades logged',items.length)+metric('Trades per active day',dates.size?(items.length/dates.size).toFixed(1):'—')+metric('Commission recorded',feeRows.length?fmt(feeRows.reduce((a,t)=>a+Number(t.commission),0)):'—')+metric('Swap recorded',swapRows.length?fmt(swapRows.reduce((a,t)=>a+Number(t.swap),0)):'—')+metric('Average net P/L per recorded trade',valid.length?fmt(total/valid.length):'—')+'</div><p class="focus-note">P/L coverage: '+valid.length+' / '+items.length+' trades. Commission: '+feeRows.length+' / '+items.length+'. Missing values are not treated as zero. P/L uses recorded net values; commissions are not deducted again.</p><div class="focus-panel"><h2>Performance by instrument and direction</h2>'+ (grouped.length?grouped.map(g=>'<div class="focus-group"><div><b>'+E(g.k)+'</b><small>'+g.n+' trades · '+g.known+' with P/L</small></div><div><b>'+ (g.known?fmt(g.net):'—')+'</b><small>'+ (g.wr===null?'—':g.wr.toFixed(1)+'% WR')+'</small></div></div>').join(''):'<p class="focus-note">Record completed trades to see results.</p>')+'</div><details><summary>Previous challenge analytics</summary><div id="focusLegacyStats"></div></details></div>';
 const planned=Object.entries(data.optionsPlans||{}).flatMap(([d,p])=>(p.tickers||[]).flatMap(t=>(t.setups||[]).filter(z=>z.status==='Entered'||z.status==='Closed'||z.events?.some(e=>e.action==='Entry')).map(z=>({d,z,t}))));
 if(planned.length){const recorded=planned.filter(x=>has(x.z.pnl));$('analytics').insertAdjacentHTML('beforeend','<div class="focus-panel"><h2>Original planner records</h2><p>'+planned.length+' entered setups · '+recorded.length+' with recorded P/L · '+(recorded.length?fmt(recorded.reduce((a,x)=>a+Number(x.z.pnl),0)):'—')+'</p><p class="focus-note">Separate totals avoid potentially double-counting historical records.</p></div>')}
 const root=$('analytics'),newContent=root.innerHTML;oldAnalytics();const legacyContent=root.innerHTML;root.innerHTML=newContent;$('focusLegacyStats').innerHTML=legacyContent;
}
function renderResourcePage(){oldResources();$('resources').insertAdjacentHTML('afterbegin','<div class="focus-resource-links"><button class="focus-button" onclick="go(\'studies\')">Chart studies</button><a class="focus-button" href="resources/trading-mastery.html">Study guide & flashcards</a><button class="focus-button" onclick="go(\'calendar\')">Challenge calendar</button><button class="focus-button" onclick="go(\'settings\')">Settings</button></div>')}
function settingsPage(){oldSettings();$('settings').insertAdjacentHTML('afterbegin','<div class="panel"><h2>Screenshot AI</h2><label class="check"><input type="checkbox" '+(aiEnabled()?'checked':'')+' onchange="focusSetAI(this.checked)"> Send captured screenshots to configured AI extraction service</label><p class="muted">Requires an active Supabase project, authenticated session and deployed analyze-trade-screenshot function with server-side OpenAI API key. AI suggestions need confirmation. Images save locally even when AI is unavailable.</p><button id="focusAITestButton" class="focus-button" onclick="focusTestAI()">Test AI connection</button><p id="focusAITestStatus" class="focus-note" role="status" aria-live="polite"></p></div>');showAITestStatus()}
function focusedNav(){const all=[...pages];$('nav').innerHTML=all.map(([k,l,i])=>'<button class="nav '+(tab===k?'active':'')+'" onclick="go(\''+k+'\')"><span class="navicon">'+i+'</span>'+l+'</button>').join('')+'<button class="focus-link" onclick="go(\'settings\')">Settings</button>';$('mobileNav').innerHTML=all.map(([k,l,i])=>'<button class="'+(tab===k?'active':'')+'" onclick="go(\''+k+'\')">'+i+'<span>'+l+'</span></button>').join('')}
go=function(k){if(k==='daily'||k==='report')k='options';if(![...pages,...legacy].some(x=>x[0]===k))k='dashboard';tab=k;document.querySelectorAll('main > section').forEach(el=>el.classList.toggle('active',el.id===k));$('pageTitle').textContent=[...pages,...legacy].find(x=>x[0]===k)[1];document.body.classList.toggle('focus-execution',k==='dashboard');render();window.scrollTo(0,0)};
renderDashboard=renderExecution;renderTrades=renderJournal;renderAnalytics=renderPerformance;renderResources=renderResourcePage;renderSettings=settingsPage;nav=focusedNav;
render=function(){focusedNav();if($('activeDate'))$('activeDate').value=date;if(tab==='dashboard')renderExecution();else if(tab==='trades')renderJournal();else if(tab==='analytics')renderPerformance();else if(tab==='resources')renderResourcePage();else if(tab==='settings')settingsPage();else if(tab==='options')oldOptions();else if(tab==='studies')oldStudies();else if(tab==='calendar')renderCalendar()};
Object.assign(window,{focusNew:newSetup,focusResume:resume,focusAnswer:answer,focusBack:back,focusRecheck:recheck,focusSkip:skip,focusDeactivate:deactivate,focusCapture:capture,focusSetupCapture:captureSetup,focusReview:review,focusEdit:editTrade,focusApply:applyAI,focusAnalyze:analyzeAgain,focusSetAI:setAI,focusTestAI:testAIConnection});
document.body.classList.add('focus-journal');document.querySelector('.hero-copy .subtitle')?.remove();document.querySelector('.hero-quote')?.remove();document.querySelector('.sidebar-quote')?.remove();document.querySelector('.hero-progress')?.classList.add('focus-date');document.querySelector('.footer')?.remove();document.querySelector('.brand').textContent='Trade Journal';
const dateControl=$('activeDate');if(dateControl){dateControl.setAttribute('aria-label','Trading session date')}
document.addEventListener('paste',event=>{if(tab!=='dashboard'||document.activeElement?.matches('input,textarea,select'))return;const f=Array.from(event.clipboardData?.files||[]).find(x=>x.type.startsWith('image/'));const s=setup();if(!f||!s||busy)return;event.preventDefault();if(s.status==='entered')capture(f,'exit');else if(s.step===questions.length)capture(f,'entry');else captureSetup(f)});
go('dashboard');
})();
