/* One-screen quick journal — mirrors the user's trading plan.
 * All data uses the existing optionPlans/day and daily record; old records are preserved. */
(function(){
'use strict';
const stages=[['night','Night prep'],['pre','Premarket'],['live','Execution'],['review','Review']];
const emaPlaces=['','Above','In between','Below','On top'];
const emaShapes=['','Flat','Sharp','Weak','~45°'];
const cycleChoices=['','Confirmed valley','Confirmed peak','Noise candle','Trending','Not clear'];
const eventChoices=['','Bull Elephant Bar','Bear Elephant Bar','Bottoming Tail','Topping Tail','Bull 180','Bear 180','Anticipation Bull 180','Anticipation Bear 180','Other'];
const escaped=val=>esc(String(val??''));
function state(){let r=rec();r.workflow=r.workflow||{};return r.workflow}
function stage(){return stages.some(([id])=>id===state().quickStage)?state().quickStage:'night'}
function saveStage(id){if(!stages.some(x=>x[0]===id))return;state().quickStage=id;save();renderOptions()}
function quickUpdate(table,id,key,value,refresh){
 if(table==='day')rec().notes[key]=value;
 else if(table==='workflow')state()[key]=value;
 else if(table==='ticker'){const t=planTicker(id);if(!t)return;const before=t.instrument;t[key]=value;if(key==='instrument'&&before!==value){for(const s of t.setups||[]){if(value==='Options'&&s.direction==='Long')s.direction='Call';else if(value==='Options'&&s.direction==='Short')s.direction='Put';else if(value!=='Options'&&s.direction==='Call')s.direction='Long';else if(value!=='Options'&&s.direction==='Put')s.direction='Short'}}}
 else if(table==='setup'){const [tid,sid]=id.split(':');const s=planSetup(tid,sid);if(!s)return;s[key]=value}
 save();if(refresh)renderOptions();
}
function quickSetFocus(value){rec().focus=value;save();renderOptions()}
function quickSymbol(){
 const input=$('quickNewSymbol');let symbol=(input?.value||'').trim().toUpperCase().replace(/[^A-Z0-9./_-]/g,'');
 if(!symbol)return;
 let t=planDay().tickers.find(x=>x.symbol===symbol);
 if(!t){t={id:planId(),symbol,instrument:'Stocks',weekly:'',daily:'',mas:'',context:'',setups:[]};planDay().tickers.push(t)}
 if(!t.setups.length)quickAddSetup(t.id,false);
 save();renderOptions();$('quickNewSymbol')?.focus();
}
function quickAddSetup(tid,refresh=true){
 let t=planTicker(tid);if(!t)return;
 t.setups=t.setups||[];
 const newSetupId=planId();
 t.setups.push({id:newSetupId,play:'',direction:(t.instrument==='Options'?'Call':'Long'),zone:'',timeframe:'5m',confirmation:'',entry:'',sl:'',tps:'',expiry:'',strike:'',contracts:'',premium:'',exitPremium:'',pnl:'',rules:'',status:'Watching',events:[],note:''});
 state().quickSelected=tid+':'+newSetupId;
 save();if(refresh)renderOptions();
}
function quickDeleteSetup(tid,sid){if(!confirm('Remove this planned setup?'))return;let t=planTicker(tid);if(!t)return;t.setups=t.setups.filter(s=>s.id!==sid);save();renderOptions()}
function quickRemoveSymbol(tid){if(!confirm('Remove this symbol and its setups?'))return;planDay().tickers=planDay().tickers.filter(t=>t.id!==tid);save();renderOptions()}
function quickActiveSet(value){state().quickSelected=value;save();renderOptions()}
function allSetups(){return planDay().tickers.flatMap(t=>(t.setups||[]).map(s=>({t,s,id:t.id+':'+s.id})))}
function quickCurrent(){
 let a=allSetups();if(!a.length)return null;
 return a.find(x=>x.id===state().quickSelected)||a.find(x=>x.s.status==='Premarket approved'||x.s.status==='Entered')||a[0];
}
function quickTap(action){
 const active=quickCurrent();if(!active)return;
 const s=active.s;s.events=s.events||[];
 const once=['Confirmation','Entry','Add','Close','Stop out'];
 if(once.includes(action)&&s.events.some(x=>x.action===action))return;
 if(action==='Add'&&(!s.events.some(x=>x.action==='Entry')||s.status==='Closed'))return;
 if(action==='Entry'&&s.status==='Closed')return;
 if(action==='Confirmation')s.status='Confirmed';
 if(action==='Entry'){s.status='Entered';state().noTrade=false;}
 if(action==='Close'||action==='Stop out')s.status='Closed';
 if(action==='Skip')s.status='Skipped';
 if(action!=='Skip'||!s.events.some(x=>x.action==='Skip'))s.events.push({action,at:new Date().toISOString()});
 state().quickSelected=active.id;
 state().market=true;
 save();renderOptions();renderDashboard();
}
function quickNoTrade(){if(allSetups().some(x=>x.s.events?.some(e=>e.action==='Entry')))return;state().noTrade=!state().noTrade;state().market=state().noTrade||allSetups().some(x=>x.s.events?.length);save();renderOptions();renderDashboard()}
function quickMark(id,next){state()[id]=true;state().quickStage=next;save();renderOptions();renderDashboard()}
function quickReviewed(){const w=state();w.quickReview=true;w.review=true;w.quickStage='review';w.finishedAt=w.finishedAt||new Date().toISOString();save();renderOptions();renderDashboard()}
function quickToday(){return iso(new Date())}
function quickSessionDay(day){return days.find(d=>d>=day)||days[days.length-1]}
function quickOpenSession(day){
 if(!day||!days.includes(day))return;
 selectDate(day);
 const w=state();if(!w.quickStage)w.quickStage=w.quickNight?'pre':'night';
 save();render();
}
function quickNextSession(){
 const i=days.indexOf(date);
 if(i>=0&&i<days.length-1){quickOpenSession(days[i+1]);go('options')}
}
function quickCurrentSession(){const d=quickSessionDay(quickToday());if(d){quickOpenSession(d);go('options')}}
let quickLastLocalDate=quickToday();
function quickRollover(){
 const now=quickToday();
 if(now===quickLastLocalDate)return;
 quickLastLocalDate=now;
 const next=quickSessionDay(now);
 if(next&&next!==date)quickOpenSession(next);
}
function quickReviewGrade(key,v){rec().grades[key]=v;save();renderDashboard()}
function quickHealth(i,v){rec().checks['health'+i]=v;save()}
function quickTag(text,selected,onclick){return '<button type="button" class="qj-chip '+(selected?'active':'')+'" onclick="'+onclick+'">'+escaped(text)+'</button>'}
function drop(values,value,action,label){return '<label class="qj-field"><span>'+escaped(label)+'</span><select onchange="'+action+'">'+values.map(x=>'<option value="'+escaped(x)+'" '+(x===value?'selected':'')+'>'+escaped(x||'Choose…')+'</option>').join('')+'</select></label>'}
function input(label,value,action,placeholder){return '<label class="qj-field"><span>'+escaped(label)+'</span><input value="'+escaped(value||'')+'" placeholder="'+escaped(placeholder||'')+'" onchange="'+action+'"></label>'}

/* Numbered checklists follow the attached Trading Plan/Execution PDF.
   Exactly three screenshots, one per session phase: night, premarket, review. */
const nightSteps=[
 'Mark nearby Daily and Weekly EMAs, Move those stocks to watching list and set alerts',
 'Draw Demand Zones, make notes, set alerts',
 'Make zones on chart. State, position',
 'Daily cycle position? Confirmed valley/peak? noise candle? Trending?',
 'Screenshot Chart',
 'What am I focusing on tomorrow?'
];
const executionSteps=[
 'POWERBAR, TAILBAR(WITH LARGE WICK), OR BULL/BEAR 180 ABOVE OR BELOW MAs - ENTRY',
 'STOPLOSS BELOW ENTRY BAR',
 'COLOR CHANGE - ADD ONCE',
 '20 EMA 2 BAR BREAK - TAKE PROFIT'
];
function checklistFlags(){const w=state();return w.nightChecklist||(w.nightChecklist={})}
function checklistSetNight(index,checked){
 if(index<0||index>=nightSteps.length)return;
 checklistFlags()[index]=checked;
 save();
 const count=$('nightChecklistCount');
 if(count)count.textContent=nightSteps.filter((_,i)=>!!checklistFlags()[i]).length+' / 6';
}
function checklistSetExecution(tid,sid,index,checked){
 const s=planSetup(tid,sid);
 if(!s||index<0||index>=executionSteps.length)return;
 s.executionChecklist=s.executionChecklist||{};
 s.executionChecklist[index]=checked;
 save();
 const count=$('executionChecklistCount');
 if(count)count.textContent=executionSteps.filter((_,i)=>!!s.executionChecklist[i]).length+' / 4';
}
function checklistChart(source){return data.studies.find(x=>x.date===date&&x.source===source)}
async function checklistSaveChart(source,id,type,step){
 try{
  const image=await imageFile(id);if(!image)return;
  const existing=checklistChart(source);
  if(existing)existing.image=image;
  else data.studies.push({id:planId(),date,market:'Session',source,type,image});
  if(typeof step==='number')checklistFlags()[step]=true;
  save();renderOptions();
 }catch(e){alert('Could not save screenshot. Please choose a smaller image.')}
}
function saveNightScreenshot(){return checklistSaveChart('quick-night-checklist','nightChecklistImage','Night prep chart',4)}
function savePremarketScreenshot(){return checklistSaveChart('quick-premarket-checklist','premarketChecklistImage','Premarket chart')}
function checklistScreenshot(source,inputId,action,caption){
 const image=checklistChart(source)?.image;
 return '<div class="qj-check-screenshot"><label class="qj-upload-label">'+escaped(caption)+
 '<input id="'+inputId+'" type="file" accept="image/*" onchange="'+action+'()"></label>'+
 (image?'<a href="'+escaped(image)+'" target="_blank" rel="noopener noreferrer" title="Open saved screenshot">'+
 '<img class="qj-review-img" src="'+escaped(image)+'" alt="'+escaped(caption)+'"></a>':'')+'</div>';
}
function checklistNightMarkup(focus){
 const flags=checklistFlags(),count=nightSteps.filter((_,i)=>flags[i]).length;
 return '<section class="qj-numbered"><div class="qj-numbered-head"><h3>Night Prep Checklist</h3><span id="nightChecklistCount">'+count+' / 6</span></div>'+
 nightSteps.map((step,i)=>'<div class="qj-numbered-step">'+
 '<label class="qj-numbered-label"><input type="checkbox" '+(flags[i]?'checked':'')+' onchange="checklistSetNight('+i+',this.checked)">'+
 '<b>'+(i+1)+'.</b><span>'+escaped(step)+'</span></label>'+
 (i===4?checklistScreenshot('quick-night-checklist','nightChecklistImage','saveNightScreenshot','Night prep screenshot'):'')+
 (i===5?'<div class="qj-check-extra">'+todayFocusDropdown(focus)+'</div>':'')+'</div>').join('')+
 '</section>';
}
function checklistExecutionMarkup(tid,sid){
 const s=planSetup(tid,sid);if(!s)return '';
 const flags=s.executionChecklist||{},count=executionSteps.filter((_,i)=>flags[i]).length;
 return '<section class="qj-numbered"><div class="qj-numbered-head"><h3>Execution Checklist</h3><span id="executionChecklistCount">'+count+' / 4</span></div>'+
 executionSteps.map((step,i)=>'<label class="qj-numbered-label qj-numbered-execution">'+
 '<input type="checkbox" '+(flags[i]?'checked':'')+
 ' onchange="checklistSetExecution(\''+tid+'\',\''+sid+'\','+i+',this.checked)">'+
 '<b>'+(i+1)+'.</b><span>'+escaped(step)+'</span></label>').join('')+'</section>';
}

function night(){
 const tickers=planDay().tickers,r=rec();
 let html='<div class="qj-head"><div><h2>Night prep · '+escaped(date)+'</h2><p>Mark charts, set alerts, choose focus, add watchlist.</p></div></div>'+
 checklistNightMarkup(r.focus)+
 '<div class="qj-add"><input id="quickNewSymbol" aria-label="Add symbol" placeholder="Ticker / symbol (AAPL, MNQ…)" onkeydown="if(event.key===\'Enter\'){event.preventDefault();quickSymbol()}"><button class="btn" onclick="quickSymbol()">+ Add symbol</button></div>';
 if(!tickers.length)html+='<div class="qj-empty">Add your first symbol. You only need to enter details relevant to tomorrow.</div>';
 for(const t of tickers){
 html+='<article class="qj-symbol"><div class="qj-symbolhead"><strong>'+escaped(t.symbol)+'</strong>'+
 '<div class="qj-symbolbuttons"><button class="qj-quiet" onclick="quickAddSetup(\''+t.id+'\')">+ Setup</button><button class="qj-quiet qj-danger" onclick="quickRemoveSymbol(\''+t.id+'\')" aria-label="Remove '+escaped(t.symbol)+'">Remove</button></div></div>'+
 '<p class="qj-sub">'+(t.setups||[]).length+' potential setup(s)</p>'+
 '<div class="qj-setups">'+(t.setups||[]).map(s=>'<div class="qj-setup"><div class="qj-setupline">'+
 drop(eventChoices,s.play,"quickUpdate('setup','"+t.id+':'+s.id+"','play',this.value,false)",'Potential event')+
 '<button class="qj-small-danger" title="Remove this setup" onclick="quickDeleteSetup(\''+t.id+'\',\''+s.id+'\')">×</button></div>'+
 '<details class="qj-details"><summary>Optional setup plan · location / entry / stop</summary><div class="qj-three">'+
 input('Zone or MA',s.zone,"quickUpdate('setup','"+t.id+':'+s.id+"','zone',this.value,false)",'e.g. daily 200')+
 input('Entry confirmation',s.confirmation,"quickUpdate('setup','"+t.id+':'+s.id+"','confirmation',this.value,false)",'Event to confirm')+
 input('Stop below/above entry bar',s.sl,"quickUpdate('setup','"+t.id+':'+s.id+"','sl',this.value,false)",'Planned stop')+
 '</div></details></div>').join('')+'</div>'+
 '<details class="qj-details"><summary>Chart context (optional)</summary><div class="qj-three">'+
 drop(['Stocks','Options','Futures','Forex','Crypto','Other'],t.instrument||'Stocks',"quickUpdate('ticker','"+t.id+"','instrument',this.value,true)",'Market')+
 input('Nearby daily/weekly EMAs',t.mas,"quickUpdate('ticker','"+t.id+"','mas',this.value,false)",'10 / 20 / 50 / 200')+
 input('Weekly zones',t.weekly,"quickUpdate('ticker','"+t.id+"','weekly',this.value,false)",'Nearby weekly level')+
 input('Daily zones',t.daily,"quickUpdate('ticker','"+t.id+"','daily',this.value,false)",'Nearby daily level')+
 input('Demand zones / state / position',t.context,"quickUpdate('ticker','"+t.id+"','context',this.value,false)",'Mark on chart')+
 drop(cycleChoices,t.cycle||'',"quickUpdate('ticker','"+t.id+"','cycle',this.value,false)",'Daily cycle')+
 '</div></details></article>';
 }
 html+='<div class="qj-next"><button class="btn" onclick="quickMark(\'quickNight\',\'pre\')">Done planning <span aria-hidden="true">→</span></button></div>';
 return html;
}
function premarket(){
 const tks=planDay().tickers;
 let h='<div class="qj-head"><div><h2>Premarket checks</h2><p>Price vs. MAs · 20 EMA state. Flat for narrow-state entries; directional 20 for pullback entries.</p></div></div>';
 if(!tks.length)h+='<div class="qj-empty">Your watchlist is empty. <button class="qj-link" onclick="saveStage(\'night\')">Build the night-before plan</button></div>';
 for(const t of tks){
 const shape=t.ema20||'', flat=shape==='Flat';
 h+='<div class="qj-symbol qj-premarket"><div class="qj-symbolhead"><strong>'+escaped(t.symbol)+'</strong>'+
 '<span class="qj-status '+(flat?'ready':shape?'wait':'')+'">'+(flat?'Flat condition':shape?'Wait / reassess':'Not checked')+'</span></div>'+
 '<div class="qj-two">'+
 drop(emaPlaces,t.emaRelative||'',"quickUpdate('ticker','"+t.id+"','emaRelative',this.value,false)",'Price relative to EMAs')+
 drop(emaShapes,shape,"quickUpdate('ticker','"+t.id+"','ema20',this.value,true)",'20 EMA state')+
 '</div>'+
 (shape&&shape!=='Flat'?'<p class="qj-caution">Not flat: wait for a narrow-state entry, or assess a separate trending pullback.</p>':'')+
 '<details class="qj-details"><summary>Setups to watch ('+t.setups.length+')</summary>'+
 t.setups.map(s=>'<div class="qj-statusrow"><span>'+escaped(s.play||'Unselected event')+'</span>'+
 drop(['Watching','Premarket approved','Invalidated','Skipped'],s.status,"quickUpdate('setup','"+t.id+':'+s.id+"','status',this.value,true)",'Status')+'</div>').join('')+
 '</details></div>';
 }
 h+='<section class="qj-strip"><h3>Premarket chart</h3>'+
 checklistScreenshot('quick-premarket-checklist','premarketChecklistImage','savePremarketScreenshot','Premarket screenshot')+
 '</section>'+
 ''+
 '<div class="qj-next"><button class="btn" onclick="quickMark(\'quickPremarket\',\'live\')">Premarket checked <span aria-hidden="true">→</span></button></div>';
 return h;
}
/* Single-tap execution sequence. Existing events and checklist flags are preserved. */
const executionFlow=[
 ['state','State','Narrow / flat 20 EMA'],
 ['position','Position','Position 1 in trade direction'],
 ['power','Power bar','Elephant / large-tail / Bull or Bear 180'],
 ['Entry','Entry','Anticipation when applicable'],
 ['stop','Stop','Beyond the entry bar'],
 ['Add','Add','First color change · once only'],
 ['Profit take','Profit take','3 pushes · take partial profit'],
 ['Break even','Trailing stop','Move stop to break even'],
 ['Close','Exit runner','20 EMA · two candle closes beyond']
];
const pullbackFlow=[
 ['pullback20','Trend','20 rising for longs / falling for shorts'],
 ['pullbackRead','Three reads','Legs → start → depth; gift, not collapse'],
 ['power','Trigger','First valid pullback entry signal'],
 ...executionFlow.slice(3)
].map(x=>x[0]==='Entry'?['Entry','Entry','First valid pullback trigger']:x[0]==='Profit take'?['Profit take','Profit take','New high / low beyond prior run']:x);
function executionStepTap(key){
 const a=quickCurrent();if(!a)return;
 const s=a.s;
 s.executionV2=s.executionV2||{};
 if(['Entry','Add','Close','Stop out','Skip','Profit take','Break even'].includes(key)){
  const done=k=>(s.events||[]).some(e=>e.action===k);
  if(done(key))return;
  if(key==='Entry'&&(done('Close')||done('Stop out')||done('Skip')||s.status==='Closed'||s.status==='Skipped'))return;
  if(['Add','Close','Stop out','Profit take','Break even'].includes(key)&&(!done('Entry')||done('Close')||done('Stop out')||s.status==='Closed'))return;
  if(key==='Skip'&&(done('Entry')||s.status==='Closed'))return;
  if(key==='Profit take'||key==='Break even'){
   s.events=s.events||[];s.events.push({action:key,at:new Date().toISOString()});
   state().market=true;state().quickSelected=a.id;save();renderOptions();renderDashboard();return;
  }
  quickTap(key);return;
 }
 const legacy=s.executionChecklist||{};
 const prior=s.executionV2[key]??((key==='power'&&!!legacy[0])||(key==='stop'&&!!legacy[1]));
 s.executionV2[key]=!prior;save();renderOptions();
}
function executionMode(value){
 const a=quickCurrent();if(!a||!['breakout','pullback'].includes(value))return;
 if((a.s.events||[]).some(e=>e.action==='Entry'))return;
 a.s.executionMode=value;save();renderOptions();
}
function executionRead(key,value){
 const a=quickCurrent();if(!a)return;
 a.s.pullbackReads=a.s.pullbackReads||{};a.s.pullbackReads[key]=value;save();
}
function executionPullbackReference(s){
 const p=s.pullbackReads||{};
 return '<details class="qj-details"><summary>Pullback reference · three reads</summary><p class="qj-sub">Use the rising 20 for longs (reverse for shorts). Legs 1–2: enter; leg 3: ride; legs 4–5: take profits. One topping sign: alert; two or more: suspicious.</p>'+
 '<div class="qj-two">'+
 drop(['','1','2','3','4','5+'],p.legs||'',"executionRead('legs',this.value)",'Legs in run')+
 drop(['','Drift','Fall / crash bar'],p.start||'',"executionRead('start',this.value)",'Start of pullback')+
 drop(['','Zone 1 · 80%','Zone 2 · 65%','Zone 3 · 35%','Zone 4 · 15%'],p.depth||'',"executionRead('depth',this.value)",'Depth at color change')+
 drop(['','0','1','2','3','4'],p.signs||'',"executionRead('signs',this.value)",'Topping signs')+
 drop(['','Gift','Collapse','Unclear'],p.verdict||'',"executionRead('verdict',this.value)",'Verdict')+
 drop(['','Color change','Halt at the 20','Tail at the bottom / top','Elephant near the 20'],p.trigger||'',"executionRead('trigger',this.value)",'First valid entry trigger')+
 '</div><p class="qj-sub">Topping signs: 3–5 legs, steepest final leg, biggest final bar, three-finger spread. Drift near 45° is healthy; a crash bar or first unusually large decline is a warning. A gift turns above half, ideally zone 1. Measure from prior close if the run began with a gap. Ignore color changes after a collapse. The zone percentages are the instructor’s observations, not guarantees.</p></details>';
}
function live(){
 const a=allSetups(),current=quickCurrent(),r=state();
 let h='<div class="qj-head"><div><h2>Execution checklist</h2><p>One tap per step. Record what actually happened; optional management steps may be skipped.</p></div></div>';
 if(!a.length)h+='<div class="qj-empty">No setup yet. Add a symbol to begin.</div><div class="qj-add"><input id="quickNewSymbol" aria-label="Add symbol" placeholder="Ticker / symbol" onkeydown="if(event.key===\'Enter\'){event.preventDefault();quickSymbol()}"><button class="btn" onclick="quickSymbol()">+ Add symbol</button></div>';
 else{
 const c=current.s,done=act=>(c.events||[]).some(e=>e.action===act),status=c.status||'Watching';
 const entered=done('Entry'),closed=done('Close')||done('Stop out')||status==='Closed',skipped=done('Skip')||status==='Skipped';
 const pullback=c.executionMode==='pullback',flow=pullback?pullbackFlow:executionFlow,flags=c.executionV2||{};
 const legacy=c.executionChecklist||{};
 const checked=k=>['Entry','Add','Profit take','Break even','Close'].includes(k)?done(k):(flags[k]??((k==='power'&&!!legacy[0])||(k==='stop'&&!!legacy[1])));
 h+='<div class="qj-add"><input id="quickNewSymbol" aria-label="Add symbol" placeholder="Add another symbol" onkeydown="if(event.key===\'Enter\'){event.preventDefault();quickSymbol()}"><button class="btn secondary" onclick="quickSymbol()">+ Symbol</button></div>'+
 '<label class="qj-field qj-choice"><span>Active setup</span><select onchange="quickActiveSet(this.value)">'+a.map(x=>'<option value="'+x.id+'" '+(x.id===current.id?'selected':'')+'>'+escaped(x.t.symbol+' · '+(x.s.play||'Setup')+(x.s.status==='Entered'?' · In trade':''))+'</option>').join('')+'</select></label>'+
 '<div class="qj-active"><div class="qj-symbolhead"><strong>'+escaped(current.t.symbol)+'</strong><span class="qj-status">'+escaped(status)+'</span></div>'+
 '<div class="qj-two">'+
 drop(current.t.instrument==='Options'?['Call','Put']:['Long','Short'],c.direction,"quickUpdate('setup','"+current.id+"','direction',this.value,false)",'Direction')+
 drop(eventChoices,c.play,"quickUpdate('setup','"+current.id+"','play',this.value,false)",'Power bar / event')+
 '</div><div class="actions" style="margin:10px 0"><button type="button" class="btn '+(!pullback?'':'secondary')+'" onclick="executionMode(\'breakout\')" '+(entered?'disabled':'')+'>Narrow-state entry</button><button type="button" class="btn '+(pullback?'':'secondary')+'" onclick="executionMode(\'pullback\')" '+(entered?'disabled':'')+'>Pullback entry</button></div>'+
 (!pullback&&current.t.ema20&&current.t.ema20!=='Flat'?'<p class="qj-caution">20 EMA was marked '+escaped(current.t.ema20)+'. Reassess flat / narrow conditions before entry.</p>':'')+
 (pullback?executionPullbackReference(c):'')+
 '<section class="qj-numbered"><div class="qj-numbered-head"><h3>Trade sequence</h3><span>'+flow.filter(x=>checked(x[0])).length+' / '+flow.length+'</span></div>'+
 flow.map(([key,label,detail],i)=>{
 const isEvent=['Entry','Add','Profit take','Break even','Close'].includes(key),isDone=checked(key);
 const blocked=isEvent&&(isDone||closed||skipped||(key!=='Entry'&&!entered)||(key==='Entry'&&entered));
 return '<button type="button" class="qj-action '+(isDone?'tapped':'')+'" style="display:flex;text-align:left;align-items:center;justify-content:space-between;width:100%;gap:10px;margin:6px 0;min-height:46px" aria-pressed="'+isDone+'" onclick="executionStepTap(\''+key+'\')" '+(blocked?'disabled':'')+'><span><strong>'+(i+1)+'. '+escaped(label)+'</strong><br><span class="qj-sub">'+escaped(detail)+'</span></span><span aria-hidden="true">'+(isDone?'✓':'○')+'</span></button>';
 }).join('')+'</section>'+
 '<div class="qj-actiongrid"><button type="button" class="qj-action" onclick="executionStepTap(\'Stop out\')" '+(!entered||closed?'disabled':'')+'>Stopped out</button><button type="button" class="qj-action" onclick="executionStepTap(\'Skip\')" '+(entered||closed||skipped?'disabled':'')+'>Skip setup</button></div>'+
 '<div class="qj-history">'+(c.events?.length?c.events.map(e=>'<span>'+escaped(e.action)+' · '+new Date(e.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'</span>').join(''):'Trade actions are timestamped automatically.')+'</div>'+
 '<details class="qj-details"><summary>Prices / P&L (optional)</summary><div class="qj-three">'+
 input('Entry price / premium',c.premium,"quickUpdate('setup','"+current.id+"','premium',this.value,false)")+
 input('Stop price',c.sl,"quickUpdate('setup','"+current.id+"','sl',this.value,false)")+
 input('Exit price / premium',c.exitPremium,"quickUpdate('setup','"+current.id+"','exitPremium',this.value,false)")+
 input('Realized P/L ($)',c.pnl,"quickUpdate('setup','"+current.id+"','pnl',this.value,false)")+
 input('Contracts / size',c.contracts,"quickUpdate('setup','"+current.id+"','contracts',this.value,false)")+
 input('Targets',c.tps,"quickUpdate('setup','"+current.id+"','tps',this.value,false)")+
 '</div></details><button class="btn secondary small" style="margin-top:10px" onclick="quickAddSetup(\''+current.t.id+'\')">+ Another setup for '+escaped(current.t.symbol)+'</button></div>';
 }
 h+='<div class="qj-no-trade"><label class="qj-tick"><input type="checkbox" onchange="quickNoTrade()" '+(r.noTrade?'checked':'')+' '+(allSetups().some(x=>x.s.events?.some(e=>e.action==='Entry'))?'disabled':'')+'> No trade today</label></div>'+
 '<div class="qj-next"><button class="btn" onclick="saveStage(\'review\')">Go to review →</button></div>';
 return h;
}
function review(){
 const r=rec(),w=state(),trades=allSetups().filter(x=>x.s.events?.some(e=>e.action==='Entry'));
 const grade=Object.entries(todayFocusDescriptions).map(([key,label])=>({key,label}));
 const emotional=['','Calm','Focused','Anxious','Tired','Frustrated','Distracted'];
 let h='<div class="qj-head"><div><h2>Quick review</h2><p>Screenshot · emotion · rules · one improvement.</p></div></div>'+
 '<div class="qj-review-summary"><span>'+trades.length+' entr'+(trades.length===1?'y':'ies')+' recorded</span><span>Focus: '+escaped(r.focus||'Not set')+'</span></div>'+
 '<div class="qj-two">'+
 drop(emotional,r.notes.mindsetStatus||'',"quickUpdate('day',null,'mindsetStatus',this.value,false)",'Emotional check-in')+
 drop(['','Yes','No','No trade'],w.quickRules||'',"quickUpdate('workflow',null,'quickRules',this.value,false)",'Followed my rules?')+
 '</div>'+
 '<label class="qj-field"><span>What went right / wrong? (optional)</span><textarea rows="2" placeholder="One sentence is enough" onchange="quickUpdate(\'day\',null,\'learned\',this.value,false)">'+escaped(r.notes.learned||'')+'</textarea></label>'+
 '<label class="qj-field"><span>What could I do better? (optional)</span><textarea rows="2" placeholder="One thing for next time" onchange="quickUpdate(\'day\',null,\'changes\',this.value,false)">'+escaped(r.notes.changes||'')+'</textarea></label>'+
 checklistScreenshot('quick-review','quickReviewImage','quickSaveReviewChart','Post-review screenshot')+
 '<details class="qj-details"><summary>Mindset report card · four constraints (optional)</summary>'+ 
 '<div class="qj-constraint-reference" aria-label="Trading constraints reference"><span class="qj-ref-heading">Four constraints · quick reference</span><div class="qj-ref-grid">'+
 '<div><strong>Edge</strong><span>Only A+ / strong setups</span></div>'+
 '<div><strong>Execution</strong><span>Follow rules with discipline and precision</span></div>'+
 '<div><strong>Opportunity</strong><span>Read market conditions</span></div>'+
 '<div><strong>Risk</strong><span>Execute stop-losses as planned</span></div>'+
 '</div></div><div class="qj-four">'+
 categories.map(k=>drop(['','0','1','2','3','4'],String(r.grades[k]??''),"quickReviewGrade('"+k+"',this.value)",k)).join('')+'</div></details>'+
 '<details class="qj-details"><summary>Health reminders (sleep, nutrition, movement)</summary><div class="qj-wellness">'+
 keys.health.map((txt,i)=>'<label class="qj-tick"><input type="checkbox" '+(r.checks['health'+i]?'checked':'')+' onchange="quickHealth('+i+',this.checked)"> '+escaped(txt)+'</label>').join('')+
 '</div></details>'+
 '<div class="qj-next"><button class="btn" onclick="quickReviewed()">'+(w.finishedAt?'✓ Day saved':'Finish & save day')+'</button>'+(w.finishedAt&&days.indexOf(date)<days.length-1?'<button class="btn secondary" onclick="quickNextSession()">Plan next session →</button>':'')+'</div>'+(w.finishedAt?'<p class="qj-sub" role="status">Saved for '+escaped(date)+'. This record stays in your Calendar and remains editable.</p>':'');
 return h;
}
function quickReviewChart(){return data.studies.find(x=>x.source==='quick-review'&&x.date===date)}
async function quickSaveReviewChart(){
 try{
 const image=await imageFile('quickReviewImage');if(!image)return;
 const old=quickReviewChart();if(old)old.image=image;
 else data.studies.push({id:planId(),date,source:'quick-review',market:'Session',type:'Post-market chart',image});
 save();renderOptions();
 }catch(e){alert('Unable to save this chart. Try a smaller image.')}
}
/* Stateless trading utility; intentionally separate from saved journal records. */
const pipTickInstruments=[
 ['MNQ','Micro Nasdaq',0.25,0.50],['MES','Micro S&P 500',0.25,1.25],
 ['MYM','Micro Dow',1,0.50],['MGC','Micro Gold',0.10,1],
 ['M2K','Micro Russell',0.10,0.50],['MBT','Micro Bitcoin',5,0.50],
 ['MCL','Micro Crude Oil',0.01,1],
 ['XAUUSD','Gold',0.01,null,'pip'],['US30','Dow',1,null,'point'],
 ['NAS100','Nasdaq',1,null,'point'],['SP500','S&P 500',1,null,'point'],
 ['US100','Nasdaq',1,null,'point'],['BTCUSD','Bitcoin',1,null,'point'],
 ['EURUSD','',0.0001,null,'pip'],['USDCAD','',0.0001,null,'pip'],
 ['GBPUSD','',0.0001,null,'pip'],['USDJPY','',0.01,null,'pip'],
 ['AUDUSD','',0.0001,null,'pip'],['GBPJPY','',0.01,null,'pip'],
 ['USDCHF','',0.0001,null,'pip'],['NZDUSD','',0.0001,null,'pip'],
 ['EURJPY','',0.01,null,'pip']
];
const pipTickState={open:false,symbol:'MNQ',entry:'',target:'',contracts:'1',overrides:{}};
const pipTickFormat=n=>n.toLocaleString('en-US',{maximumFractionDigits:8});
const pipTickMoney=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD'});
function pipTickPanel(){
 const p=pipTickState;
 return '<details id="qjPipTick" class="qj-details qj-strip" '+(p.open?'open':'')+' style="margin:0 0 16px;padding:12px 14px"><summary style="font-size:14px">Quick pip &amp; tick calculator</summary>'+
 '<p class="qj-sub">Measure entry to target or stop. Futures show dollar exposure before fees.</p>'+
 '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px">'+
 '<label class="qj-field"><span>Instrument</span><select id="qjPtSymbol">'+pipTickInstruments.map(x=>'<option value="'+x[0]+'" '+(x[0]===p.symbol?'selected':'')+'>'+escaped(x[0]+(x[1]?' · '+x[1]:''))+'</option>').join('')+'</select></label>'+
 '<label class="qj-field"><span>Entry price</span><input id="qjPtEntry" type="number" step="any" inputmode="decimal" placeholder="Entry" value="'+escaped(p.entry)+'"></label>'+
 '<label class="qj-field"><span>Target or stop price</span><input id="qjPtTarget" type="number" step="any" inputmode="decimal" placeholder="Target / SL" value="'+escaped(p.target)+'"></label>'+
 '<label class="qj-field" id="qjPtContractsField"><span>Number of contracts</span><input id="qjPtContracts" type="number" min="1" step="1" inputmode="numeric" value="'+escaped(p.contracts)+'"></label>'+
 '<label class="qj-field" id="qjPtOverrideField"><span>Broker pip / point size</span><input id="qjPtOverride" type="number" min="0" step="any" inputmode="decimal"></label></div>'+
 '<p class="qj-sub" id="qjPtSpec"></p>'+
 '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr));gap:8px" aria-live="polite">'+
 '<div class="item"><div class="muted">Price movement</div><strong id="qjPtMove">—</strong></div>'+
 '<div class="item"><div class="muted" id="qjPtUnitsLabel">Total ticks</div><strong id="qjPtUnits">—</strong></div>'+
 '<div class="item" id="qjPtMoneyField"><div class="muted">Potential P/L magnitude</div><strong id="qjPtMoney">—</strong></div></div>'+
 '<p class="qj-sub" role="status" id="qjPtNotice"></p><button type="button" id="qjPtReset" class="btn secondary small">Clear prices</button></details>';
}
function bindPipTickPanel(){
 const root=$('qjPipTick');if(!root)return;
 const p=pipTickState,el=id=>document.getElementById(id);
 const symbol=el('qjPtSymbol'),entry=el('qjPtEntry'),target=el('qjPtTarget'),contracts=el('qjPtContracts'),override=el('qjPtOverride');
 function refresh(loadOverride){
  const i=pipTickInstruments.find(x=>x[0]===p.symbol),futures=i[3]!==null;
  const configurable=!futures&&['XAUUSD','US30','NAS100','SP500','US100','BTCUSD'].includes(i[0]);
  const unit=futures?'tick':i[4];
  if(loadOverride)override.value=p.overrides[i[0]]??String(i[2]);
  const size=configurable?Number(override.value):i[2];
  el('qjPtContractsField').style.display=futures?'':'none';
  el('qjPtOverrideField').style.display=configurable?'':'none';
  el('qjPtMoneyField').style.display=futures?'':'none';
  el('qjPtUnitsLabel').textContent='Total '+unit+'s';
  el('qjPtSpec').textContent=Number.isFinite(size)&&size>0?'1 '+unit+' = '+pipTickFormat(size)+(futures?' · '+pipTickMoney(i[3])+' per tick / contract':''):'Enter a positive pip / point size.';
  const notice=el('qjPtNotice');
  notice.textContent=configurable?'Default convention only. Verify your broker size; dollar value depends on contract/lot specifications.':futures?'Absolute P/L magnitude, excluding commissions and slippage.':'Standard forex pip convention; not fractional pipettes.';
  el('qjPtMove').textContent=el('qjPtUnits').textContent=el('qjPtMoney').textContent='—';
  if(!entry.value.trim()||!target.value.trim()||!Number.isFinite(size)||size<=0)return;
  const a=Number(entry.value),b=Number(target.value),n=Number(contracts.value);
  if(!Number.isFinite(a)||!Number.isFinite(b))return;
  const movement=Math.abs(b-a),count=movement/size;
  if(!Number.isFinite(count))return;
  el('qjPtMove').textContent=pipTickFormat(movement);
  if(futures){
   const onGrid=x=>Math.abs(x/size-Math.round(x/size))<1e-6;
   if(!onGrid(a)||!onGrid(b)){notice.textContent='Entry or target is off the exchange tick grid. Adjust prices before calculating futures P/L.';return;}
   el('qjPtUnits').textContent=pipTickFormat(Math.round(count));
   if(!Number.isInteger(n)||n<1){notice.textContent='Enter a positive whole number of contracts.';return;}
   el('qjPtMoney').textContent=pipTickMoney(Math.round(count)*i[3]*n);
  }else el('qjPtUnits').textContent=pipTickFormat(count);
 }
 root.addEventListener('toggle',()=>{p.open=root.open});
 symbol.addEventListener('change',()=>{p.symbol=symbol.value;refresh(true)});
 entry.addEventListener('input',()=>{p.entry=entry.value;refresh(false)});
 target.addEventListener('input',()=>{p.target=target.value;refresh(false)});
 contracts.addEventListener('input',()=>{p.contracts=contracts.value;refresh(false)});
 override.addEventListener('input',()=>{p.overrides[p.symbol]=override.value;refresh(false)});
 el('qjPtReset').addEventListener('click',()=>{p.entry=p.target='';entry.value=target.value='';refresh(false);entry.focus()});
 refresh(true);
}

function renderQuick(){
 const root=$('options');if(!root)return;
 const selected=stage();
 root.innerHTML='<div class="qj-shell"><div class="qj-top"><div><h2>Quick Journal</h2><p>'+escaped(date)+' · Autosaved by session date.</p></div><div class="qj-header-actions"><button class="qj-today-link" onclick="quickCurrentSession()">Current session</button><span class="qj-progress">'+(stages.findIndex(x=>x[0]===selected)+1)+' / 4</span></div></div>'+
 '<nav class="qj-steps" aria-label="Trading workflow">'+stages.map(([id,label],i)=>'<button class="'+(selected===id?'is-active':'')+'" onclick="saveStage(\''+id+'\')"><span>'+String(i+1)+'</span> '+label+'</button>').join('')+'</nav>'+
 '<div class="qj-body">'+pipTickPanel()+(selected==='night'?night():selected==='pre'?premarket():selected==='live'?live():review())+'</div></div>';
 bindPipTickPanel();
}
function quickScore(d){
 const w=data.daily[d]?.workflow||{},r=data.daily[d]||{};
 const planned=wfTickers(d).length>0||!!r.focus;
 const tested=!!w.quickPremarket;
 const executed=!!w.noTrade||wfSetups(d).some(x=>(x.setup.events||[]).length);
 const reviewed=!!w.quickReview;
 return 25*([planned,tested,executed,reviewed].filter(Boolean).length);
}
function quickCompleted(d){let w=data.daily[d]?.workflow||{};return quickScore(d)===100&&!!w.quickReview}
function quickDashboard(){
 const w=state(),r=rec(),setupCount=allSetups().length,
 done=days.filter(d=>data.daily[d]&&completed(d)).length,
 n=days.indexOf(date);
 $('heroDay').textContent=n>=0?'Day '+(n+1)+' of 60':'Outside challenge';
 $('heroBar').style.width=(done/60*100)+'%';
 const st=stage(),sc=score(date);
 $('dashboard').innerHTML='<div class="qj-dashboard"><div class="qj-top"><div><h2>Today’s trading process</h2><p>'+escaped(date)+' · Stay focused on the next step.</p></div><span class="qj-progress">'+sc+'% complete</span></div>'+
 '<div class="qj-stats"><div><b>'+wfTickers(date).length+'</b><span>Symbols</span></div><div><b>'+setupCount+'</b><span>Setups</span></div><div><b>'+done+'/60</b><span>Days completed</span></div></div>'+
 '<div class="qj-dashboard-focus"><strong>Today’s Focus:</strong> '+escaped(r.focus||'Not selected')+
 (todayFocusDescriptions[r.focus]?' — '+escaped(todayFocusDescriptions[r.focus]):'')+'</div>'+
 '<button class="btn" onclick="go(\'options\')">Continue journaling · '+escaped(stages.find(x=>x[0]===st)[1])+' →</button>'+
 '<p class="qj-sub">No separate forms required. Move through Night prep → Premarket → Execution → Review.</p></div>';
}
const originalGo=go;
go=function(id){
 if(id==='daily'||id==='trades'||id==='report'){
   state().quickStage=id==='daily'?'pre':id==='trades'?'live':'review';
   save();id='options';
 }
 originalGo(id);
};
tabs.splice(0,tabs.length,
 ['dashboard','Dashboard','⌂'],['options','Journal','☑'],
 ['studies','Chart Studies','▥'],['analytics','Analytics','▥'],
 ['calendar','Calendar','▦'],['resources','Resources','◇'],['settings','Settings','⚙']);
renderOptions=renderQuick;
renderDashboard=quickDashboard;
score=quickScore;
completed=quickCompleted;
render();
Object.assign(window,{saveStage,quickUpdate,quickSetFocus,quickSymbol,quickAddSetup,
 quickDeleteSetup,quickRemoveSymbol,quickActiveSet,quickTap,quickNoTrade,
 quickMark,quickReviewed,quickReviewGrade,quickHealth,quickSaveReviewChart,quickNextSession,quickCurrentSession,
 checklistSetNight,checklistSetExecution,saveNightScreenshot,savePremarketScreenshot,executionStepTap,executionMode,executionRead});
const initialDay=quickSessionDay(quickToday());
if(initialDay&&initialDay!==date)quickOpenSession(initialDay);
if(window.addEventListener)window.addEventListener('focus',quickRollover);
if(document.addEventListener)document.addEventListener('visibilitychange',()=>{if(!document.hidden)quickRollover()});
if(typeof setInterval==='function')setInterval(quickRollover,60000);
})();