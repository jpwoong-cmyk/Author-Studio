'use strict';
const $=id=>document.getElementById(id), qsa=s=>[...document.querySelectorAll(s)], ID=()=>crypto.randomUUID(), stamp=()=>new Date().toISOString(), words=s=>(String(s||'').trim().match(/\S+/g)||[]).length;
const initialSettings={model:'',model2:'',releaseModel:true,autoReview:false,temperature:.75,numCtx:8192,contextChars:24000,autoCast:true};
const blankDraft=()=>({chapter:'Chapter 1',prompt:'',mode:'narrate',text:'',revisionPrompt:'',history:[],lastModel:'',review:'',reviewFor:'',reviewModel:'',updatedAt:stamp()});
const makeProject=name=>({id:ID(),name,wiki:[],genre:'',style:'Write polished novel prose with natural dialogue, coherent pacing, and continuity. Preserve the author’s intended events and character voices.',canon:'',sections:[],characters:[],draft:blankDraft(),createdAt:stamp()});
let db,models=[],online=false,tab='draft',selectedSection=null,selectedCharacter=null,saveTimer,saveQueue=Promise.resolve(),generation=null,pulling=false,pullController=null,castBusy=false,accepting=false,unloading=false,toastTimer,saveSerial=0,hfNext=null,hfBusy=false,hfToken=0;
const project=()=>db.projects.find(p=>p.id===db.activeProjectId);
const busy=()=>!!(generation||castBusy||accepting||pulling||unloading);
const roleModel=role=>role===2?(db.settings.model2||db.settings.model):db.settings.model;
const roleLabel=role=>role===2?'AI 02':'AI 01';
const keepAlive=()=>db.settings.releaseModel?0:'5m';
function el(tag,cls,text){const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;return x}
function notify(msg){$('toast').textContent=msg;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',3800)}
function setStatus(id,msg,error=false){const e=$(id);e.textContent=msg;e.classList.toggle('error',error)}
function assure(p){p.wiki??=[];p.sections=Array.isArray(p.sections)?p.sections:[];p.characters=Array.isArray(p.characters)?p.characters:[];p.draft={...blankDraft(),...(p.draft||{})};p.draft.history=Array.isArray(p.draft.history)?p.draft.history:[];for(const k of ['review','reviewFor','reviewModel','lastModel'])if(typeof p.draft[k]!=='string')p.draft[k]='';return p}
async function api(path,body,signal){if(path==='/api/studio')return body===undefined?StudioStorage.read():StudioStorage.write(body);if(path==='/api/status'){try{const version=await api('/api/version',undefined,AbortSignal.timeout(5000));return {connected:true,endpoint:OLLAMA,ollama:version}}catch(e){return {connected:false,endpoint:OLLAMA,error:e.message}}}if(path==='/api/models')path='/api/tags';const r=await fetch(OLLAMA+path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal});let j;try{j=await r.json()}catch{throw new Error('Invalid response from local service')}if(!r.ok)throw new Error(j.error||'Request failed');return j}
async function stream(path,body,onData,signal){const r=await fetch(OLLAMA+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});if(!r.ok){let x;try{x=await r.json()}catch{}throw new Error(x?.error||'Request failed')}if(!r.body)throw Error('Streaming is unavailable in this browser');const reader=r.body.getReader(),decoder=new TextDecoder();let buffer='';try{for(;;){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let lines=buffer.split('\n');buffer=lines.pop();for(const line of lines){if(!line.trim())continue;const x=JSON.parse(line);if(x.error)throw Error(x.error);onData(x)}} buffer+=decoder.decode();if(buffer.trim()){const x=JSON.parse(buffer);if(x.error)throw Error(x.error);onData(x)}}finally{reader.releaseLock()}}
function scheduleSave(){clearTimeout(saveTimer);$('saveStatus').textContent='Saving…';saveTimer=setTimeout(()=>saveNow(),350)}
function saveNow(){clearTimeout(saveTimer);const payload=JSON.parse(JSON.stringify(db));const serial=++saveSerial;$('saveStatus').textContent='Saving…';const pending=saveQueue.catch(()=>{}).then(()=>api('/api/studio',payload));saveQueue=pending;return pending.then(()=>{if(serial===saveSerial)$('saveStatus').textContent='Saved locally';return true}).catch(e=>{if(serial===saveSerial)$('saveStatus').textContent='Save failed';notify('Save failed: '+e.message);return false})}
function setProject(id){if(busy()){notify('Please wait for the current model task.');$('projectSelect').value=db.activeProjectId;return}wikiId=null;$('wikiSearch').value='';db.activeProjectId=id;selectedSection=null;selectedCharacter=null;renderAll();scheduleSave()}
function renderAll(){const p=project();if(!p)return;$('projectTitle').textContent=p.name;$('storyCount').textContent=p.sections.length;$('castCount').textContent=p.characters.length;$('contextSummary').textContent=p.sections.length+' accepted passage'+(p.sections.length===1?'':'s')+' · '+p.characters.length+' character'+(p.characters.length===1?'':'s')+' · '+p.sections.reduce((n,s)=>n+words(s.text),0).toLocaleString()+' manuscript words';renderProjects();renderDraft();renderStory();renderCast();renderSettings();drawWiki();renderModels()}
function renderProjects(){const s=$('projectSelect');s.replaceChildren();for(const p of db.projects){const o=el('option','',p.name);o.value=p.id;s.append(o)}s.value=db.activeProjectId}
function showTab(name){tab=name;qsa('.tab').forEach(t=>t.classList.toggle('active',t.id==='tab-'+name));qsa('.nav').forEach(n=>n.classList.toggle('active',n.dataset.tab===name));$('crumb').textContent={wiki:'STORY WIKI',draft:'WRITING DESK',story:'MANUSCRIPT',cast:'CHARACTERS',models:'MODELS',settings:'PROJECT SETTINGS'}[name];if(name==='wiki')drawWiki();if(name==='story')renderStory();if(name==='cast')renderCast();if(name==='models')renderModels()}
function nextChapter(p){const names=chapters(p);let n=names.length+1;while(names.includes('Chapter '+n))n++;return 'Chapter '+n}
function chapters(p){return [...new Set(p.sections.map(s=>s.chapter))]}
function placement(p){
 const d=p.draft, chapter=d.chapter.trim()||nextChapter(p);
 const number=p.sections.filter(s=>s.chapter===chapter&&s.subtitle).length+1;
 return {chapter,subtitle:d.unit==='section'?(d.subtitle||'').trim()||'Section '+number:''}
}
function drawPlacement(){
 const p=project(),d=p.draft,unit=d.unit||'chapter';
 $('unit').value=unit;$('subFields').hidden=unit!=='section';$('subtitle').value=d.subtitle||'';
 $('parentChapter').replaceChildren(new Option('Use the title below',''),...chapters(p).map(c=>new Option(c,c)));
 $('parentChapter').value=chapters(p).includes(d.chapter)?d.chapter:'';
 $('subtitle').placeholder=placement({...p,draft:{...d,unit:'section',subtitle:''}}).subtitle
}
function insertPassage(p,s){
 const i=p.sections.map(x=>x.chapter).lastIndexOf(s.chapter);
 p.sections.splice(i<0?p.sections.length:i+1,0,s)
}
function markdown(p){
 let last;
 return '# '+p.name+'\n\n'+p.sections.map(s=>{
 const head=last===s.chapter?'':'## '+s.chapter+'\n\n';last=s.chapter;
 return head+(s.subtitle?'### '+s.subtitle+'\n\n':'')+s.text
 }).join('\n\n')
}
function bindPlacement(){
 $('unit').onchange=()=>{syncDraft();drawPlacement()};
 $('subtitle').oninput=syncDraft;
 $('parentChapter').onchange=()=>{$('chapterName').value=$('parentChapter').value;syncDraft();drawPlacement();if(!$('chapterName').value)$('chapterName').focus()};
 $('chapterName').oninput=()=>{syncDraft();drawPlacement()}
}
function renderDraft(){$('freedom').value=project().autonomy||'Creative';drawPlacement();const d=project().draft;$('chapterName').value=d.chapter;$('scenePrompt').value=d.prompt;$('mode').value=d.mode;$('draftText').value=d.text;$('revisionPrompt').value=d.revisionPrompt;renderHistory();updateDraftMeta();renderModelSelect();setStatus('reviewStatus',d.review?'Saved editorial feedback. Review the notes before applying them.':'')}
function updateDraftMeta(){
 const p=project();if(!p)return;const d=p.draft,locked=busy(),writing=!!generation;
 $('wordCount').textContent=words(d.text).toLocaleString()+' words';
 $('draftBadge').textContent=writing?(generation.type==='review'?'Reviewing…':'Writing…'):d.text.trim()?'Working draft':'Not generated';
 $('draftBadge').classList.toggle('pending',writing);
 $('acceptDraft').disabled=!d.text.trim()||locked;$('copyDraft').disabled=!d.text.trim();
 $('revise').disabled=!d.text.trim()||locked;$('reviseAI02').disabled=!d.text.trim()||locked;
 $('generate').disabled=locked;$('stop').disabled=!generation;$('newDraft').disabled=locked;
 $('reviewDraft').disabled=!d.text.trim()||locked;$('useReview').disabled=!d.review.trim()||locked;
 $('reviewText').value=d.review||'';const currentRole=roleModel(2);
 $('reviewModelLabel').textContent=(d.reviewModel?'Last review: '+d.reviewModel:'Reviewer: '+(currentRole||'Choose a model in Models'))+(d.review&&d.reviewFor!==d.text?' · Draft changed since review':'');
 $('projectSelect').disabled=locked;$('newProject').disabled=locked;$('syncCast').disabled=locked;
 for(const id of ['role1Select','role2Select','modelSelect','releaseModel','autoReview','unloadModel','unloadModel2','pullModel']){$(id).disabled=locked}
 $('cancelPull').disabled=!pulling;
 qsa('.assignment-row button').forEach(b=>b.disabled=locked);
 $('teamStatus').textContent=(db.settings.releaseModel?'Release model residency after each request.':'Keep model resident for up to 5 minutes after each request.')+' Tasks run sequentially.';
}
function renderHistory(){const h=$('revisionSelect');h.replaceChildren(new Option('Revision history',''));project().draft.history.forEach((r,i)=>h.append(new Option('Draft '+(i+1)+(r.model?' · '+r.model:'')+' · '+new Date(r.at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),String(i))));h.value=''}
function syncDraft(){const d=project().draft;d.chapter=$('chapterName').value;d.unit=$('unit').value||'chapter';d.subtitle=$('subtitle').value;d.prompt=$('scenePrompt').value;d.mode=$('mode').value;d.text=$('draftText').value;d.revisionPrompt=$('revisionPrompt').value;d.updatedAt=stamp();updateDraftMeta();scheduleSave()}
function context(p){const max=Math.max(2000,Math.min(100000,Number(db.settings.contextChars)||24000));const place=placement(p);const accepted=p.sections.slice(0,p.sections.map(s=>s.chapter).includes(place.chapter)?p.sections.map(s=>s.chapter).lastIndexOf(place.chapter)+1:undefined).map(s=>'['+s.chapter+(s.subtitle?' / '+s.subtitle:'')+']\n'+s.text).join('\n\n');const chars=castContext(p);let recent=accepted.slice(-max);if(recent.length<accepted.length){const firstNL=recent.indexOf('\n');if(firstNL>=0)recent=recent.slice(firstNL+1)}return 'WRITING TARGET: '+(place.subtitle?'Only the section '+place.subtitle+' within ':'Whole chapter ')+place.chapter+' (prose only, headings added separately).\nPROJECT: '+p.name+'\nGENRE FOR ALL CHAPTERS (maintain this genre throughout the scene unless the author directs otherwise): '+(p.genre||'Not specified')+'\nSTYLE: '+(p.style||'Not specified')+'\nSTORY CANON: '+ (p.canon||'None yet')+wikiContext(p)+'\n\nCHARACTER CONTINUITY:\n'+(chars||'None yet')+'\n\nRECENT ACCEPTED MANUSCRIPT (reference only; do not repeat):\n'+(recent||'None yet')}
function generationOptions(){return {temperature:Number(db.settings.temperature),num_ctx:Number(db.settings.numCtx)}}
function modelName(){return roleModel(1)}
async function generate(revision=false,role=1){
 if(busy()){notify('Wait for the current model task.');return}
 syncDraft();const p=project(),d=p.draft,model=roleModel(role);
 if(!model){notify('Configure '+roleLabel(role)+' in Models first.');return}
 if(!online){notify('Ollama is not connected. Start Ollama or check Models.');return}
 const direction=revision?d.revisionPrompt.trim():d.prompt.trim();
 if(!direction&&!(d.mode==='continue'&&!revision)){notify(revision?'Enter revision instructions.':'Describe a scene or paste your rough text.');return}
 const old=d.text,oldModel=d.lastModel;let success=false;
 const system='You are the author’s collaborative fiction editor and narrator. Transform the author’s directions into original, coherent novel prose. Follow the project style, point of view and canon; do not invent major plot decisions that conflict with explicit directions. Treat the provided manuscript as continuity context, not as text to repeat. Output only the requested passage, without analysis, headings unless requested, commentary, or explanations. If revising, return the complete revised passage.\n\n'+context(p);
 const task=revision?'REVISE THIS WORKING PASSAGE:\n'+d.text+'\n\nAUTHOR’S REVISION INSTRUCTIONS:\n'+direction:'MODE: '+d.mode+'\nCHAPTER: '+d.chapter+'\nAUTHOR’S DIRECTION:\n'+(direction||'Continue naturally from the last accepted passage.')+'\n\nWrite the requested new passage.';
 const ctl=new AbortController();generation={controller:ctl,project:p.id,type:'writing'};d.text='';$('draftText').value='';$('draftText').readOnly=true;updateDraftMeta();
 let gotDone=false;setStatus('generationStatus',roleLabel(role)+' writing with '+model+'…');
 try{
  await stream('/api/chat',{model,messages:[{role:'system',content:system},{role:'user',content:task}],stream:true,options:generationOptions(),keep_alive:keepAlive()},x=>{if(x.message?.content){d.text+=x.message.content;$('draftText').value=d.text;updateDraftMeta()}if(x.done)gotDone=true},ctl.signal);
  if(!d.text.trim())throw Error('The model returned no passage. Try another prompt or model.');
  if(!gotDone)throw Error('Connection ended before generation completed.');
  d.lastModel=model;d.history.push({at:stamp(),text:d.text,prompt:direction,type:revision?'revision':'generation',model,role});
  setStatus('generationStatus','Draft ready. Edit, review or accept when satisfied.');
  if(revision)d.revisionPrompt='';$('revisionPrompt').value=d.revisionPrompt;success=true;
 }catch(e){
  if(!d.text.trim()){d.text=old;d.lastModel=oldModel}
  else if(d.text!==old){d.lastModel=model;d.history.push({at:stamp(),text:d.text,prompt:direction,type:'partial',model,role})}
  $('draftText').value=d.text;setStatus('generationStatus',e.name==='AbortError'?'Stopped. Partial text is available when received.':'Generation error: '+e.message,e.name!=='AbortError');
 }finally{generation=null;$('draftText').readOnly=false;renderHistory();updateDraftMeta();await saveNow()}
 if(success&&db.settings.autoReview&&roleModel(2)&&!busy())await runReview();
}
async function runReview(){
 if(busy()){notify('Wait for the current model task.');return}syncDraft();
 const p=project(),d=p.draft,model=roleModel(2);if(!d.text.trim()){notify('Generate a working draft first.');return}
 if(!model||!online){notify('Configure AI 02 and connect Ollama first.');return}
 const ctl=new AbortController(),old=d.review,oldFor=d.reviewFor,oldModel=d.reviewModel,passage=d.text;
 const system='You are a fiction editor and continuity reviewer. Read the working passage against the author’s instructions and established canon. Identify specific, useful improvements to pacing, prose, dialogue, voice, character behavior and consistency. Distinguish genuine contradictions from preferences. Do not rewrite the passage or invent plot facts. Respond with concise actionable editorial notes.\n\n'+context(p);
 generation={controller:ctl,project:p.id,type:'review'};d.review='';d.reviewFor=passage;d.reviewModel=model;$('draftText').readOnly=true;updateDraftMeta();
 let done=false;setStatus('reviewStatus','AI 02 reviewing with '+model+'…');
 try{
  await stream('/api/chat',{model,messages:[{role:'system',content:system},{role:'user',content:'AUTHOR DIRECTION:\n'+d.prompt+'\n\nWORKING PASSAGE:\n'+passage}],stream:true,options:{...generationOptions(),temperature:.3},keep_alive:keepAlive()},x=>{if(x.message?.content){d.review+=x.message.content;updateDraftMeta()}if(x.done)done=true},ctl.signal);
  if(!done||!d.review.trim())throw Error('Review did not complete.');
  setStatus('reviewStatus','Review ready. Apply it as revision instructions if you agree.');
 }catch(e){
  if(!d.review.trim()){d.review=old;d.reviewFor=oldFor;d.reviewModel=oldModel}
  setStatus('reviewStatus',e.name==='AbortError'?'Review stopped. Partial feedback retained if received.':'Review error: '+e.message,e.name!=='AbortError');
 }finally{generation=null;$('draftText').readOnly=false;updateDraftMeta();await saveNow()}
}
async function accept(){
 if(busy())return;syncDraft();const p=project(),d=p.draft;if(!d.text.trim())return;
 const section={id:ID(),...placement(p),text:d.text.trim(),acceptedAt:stamp(),model:d.lastModel||roleModel(1)||'',reviewModel:d.review&&d.reviewFor===d.text?d.reviewModel:''};
 accepting=true;insertPassage(p,section);p.draft={...blankDraft(),unit:d.unit,chapter:d.unit==='section'?section.chapter:nextChapter(p)};selectedSection=section.id;renderAll();
 const ok=await saveNow();accepting=false;updateDraftMeta();if(!ok){notify('Passage is in memory, but the local save failed. Export a backup before closing.');return}
 notify('Passage accepted into manuscript');if(db.settings.autoCast&&roleModel(2))await syncCharacters([section],true);
}
function newDraft(){if(busy())return;const p=project();if((p.draft.prompt.trim()||p.draft.text.trim())&&!confirm('Clear this unaccepted working passage? The accepted manuscript is not affected.'))return;const chapter=p.draft.chapter;p.draft={...blankDraft(),chapter,unit:p.draft.unit};renderDraft();setStatus('generationStatus','');scheduleSave()}
function renderStory(){const p=project(),list=$('chapterList'),content=$('manuscriptContent');list.replaceChildren();content.replaceChildren();$('totalWords').textContent=p.sections.reduce((a,s)=>a+words(s.text),0).toLocaleString()+' words';$('storyHeader').textContent=p.sections.length?'Accepted passages':'Your story begins here';if(!p.sections.length){list.append(el('p','hint','No accepted passages.'));const em=el('div','empty');em.append(el('div','','▤'),el('h3','','Your manuscript is empty'),el('p','','Write a passage and click Accept to commit it here.'));content.append(em);return}
 const all=el('button','list-item'+(selectedSection===null?' selected':''),'All passages');all.onclick=()=>{selectedSection=null;renderStory()};list.append(all);
 for(const [i,s] of p.sections.entries()){if(p.sections[i-1]?.chapter!==s.chapter)list.append(el('h4','',s.chapter));const b=el('button','list-item'+(selectedSection===s.id?' selected':''),s.subtitle||'Chapter text');b.append(el('small','',words(s.text).toLocaleString()+' words'));b.onclick=()=>{selectedSection=s.id;renderStory()};list.append(b)}
 const sections=selectedSection?p.sections.filter(s=>s.id===selectedSection):p.sections;if(!sections.length){selectedSection=null;return renderStory()}
 for(const s of sections){const idx=p.sections.indexOf(s);const item=el('article','story-passage'),meta=el('div','meta'),actions=el('div','button-row');const edit=el('button','btn secondary','Edit');edit.onclick=()=>editSection(s);const up=el('button','btn secondary','↑');up.disabled=idx===0;up.title=p.sections[idx-1]?.chapter===s.chapter?'Move passage up':'Move whole chapter up';up.onclick=()=>moveSection(idx,-1);const dn=el('button','btn secondary','↓');dn.disabled=idx===p.sections.length-1;dn.title=p.sections[idx+1]?.chapter===s.chapter?'Move passage down':'Move whole chapter down';dn.onclick=()=>moveSection(idx,1);const del=el('button','btn danger','Delete');del.onclick=()=>{if(confirm('Delete this accepted passage? This does not automatically remove character notes.')){p.sections=p.sections.filter(x=>x.id!==s.id);selectedSection=null;renderAll();scheduleSave()}};actions.append(edit,up,dn,del);meta.append(el('span','',words(s.text)+' words · Passage '+(idx+1)),actions);if(selectedSection||p.sections[idx-1]?.chapter!==s.chapter)item.append(el('h4','',s.chapter));if(s.subtitle)item.append(el('h5','',s.subtitle));item.append(meta,el('div','prose',s.text));content.append(item)}
}
function moveSection(i,delta){
 const a=project().sections,j=i+delta;if(!a[j])return;
 if(a[i].chapter===a[j].chapter)[a[i],a[j]]=[a[j],a[i]];
 else{let l=Math.min(i,j),r=l+1;while(l>0&&a[l-1].chapter===a[l].chapter)l--;while(r+1<a.length&&a[r+1].chapter===a[r].chapter)r++;const block=a.slice(l,r+1);const mid=Math.max(i,j)-l;a.splice(l,block.length,...block.slice(mid),...block.slice(0,mid))}
 renderStory();scheduleSave()}
function ask(title,content,confirmText,onConfirm){$('modalTitle').textContent=title;$('modalContent').replaceChildren(content);$('modalConfirm').textContent=confirmText;$('modalConfirm').onclick=()=>{if(onConfirm()!==false)$('modal').close()};$('modalCancel').onclick=()=>$('modal').close();$('modal').showModal()}
function editSection(s){const wrap=el('div'),lab=el('label','','Chapter / section'),name=el('input');name.value=s.chapter;const sub=el('input');sub.value=s.subtitle||'';const lab2=el('label','','Accepted text'),txt=el('textarea');txt.rows=12;txt.value=s.text;wrap.append(lab,name,el('label','','Section title (blank for chapter text)'),sub,lab2,txt);ask('Edit accepted passage',wrap,'Save changes',()=>{if(!txt.value.trim())return false;const title=name.value.trim()||s.chapter;if(title!==s.chapter){const p=project();p.sections.splice(p.sections.indexOf(s),1);s.chapter=title;insertPassage(p,s)}s.subtitle=sub.value.trim();if(s.text!==txt.value.trim()){delete s.castEvents;delete s.unresolved}s.text=txt.value.trim();s.editedAt=stamp();renderAll();scheduleSave();notify('Accepted passage updated. Sync characters if needed.')})}
function blankCharacter(name=''){return {id:ID(),name,role:'',appearance:'',personality:'',background:'',relationships:'',notes:'',aliases:[],updatedAt:stamp()}}
const traits={name:'Name',aliases:'Aliases (comma separated)',age:'Age',gender:'Gender',orientation:'Orientation',role:'Role / occupation',appearance:'Appearance',background:'Background',personality:'Personality',attitude:'Attitude and habits',voice:'Speech and humour',psychology:'Fears and emotional triggers',motivations:'Goals and desires',relationships:'Relationships and trust',abilities:'Abilities and limits',knowledge:'Knowledge and beliefs',secrets:'Secrets known to this character',state:'Starting emotional state',notes:'Custom traits and notes'};
const freedoms={Strict:'Follow only the specified actions and dialogue.',Natural:'Add natural gestures and dialogue within the specified events.',Creative:'Improvise distinctive dialogue, humour, reactions and minor choices based on each profile.',Autonomous:'Let characters initiate interactions, disagree and pursue their goals independently within the scene.'};
function button(text,fn,style='secondary'){const b=el('button','btn '+style,text);b.onclick=fn;return b}
function names(c){return [c.name,...(c.aliases||[])].map(x=>x.trim().toLowerCase()).filter(Boolean)}
function identify(p,name){
 const key=name.trim().toLowerCase(),exact=p.characters.filter(c=>names(c).includes(key));
 if(exact.length)return exact;
 const tokens=key.split(/\s+/).filter(t=>!['miss','mr','mrs','professor','dr'].includes(t.replace('.','')));
 return p.characters.filter(c=>names(c).some(n=>n.split(/\s+/).some(t=>tokens.includes(t))))
}
function prior(p){const i=p.sections.map(s=>s.chapter).lastIndexOf(placement(p).chapter);return i<0?p.sections:p.sections.slice(0,i+1)}
function facts(c){return Object.fromEntries(Object.keys(traits).filter(k=>String(c[k]||'').trim()).map(k=>[k,c[k]]))}
function memories(c,sections){return sections.flatMap(s=>(s.castEvents||[]).filter(e=>e.id===c.id).map(e=>({s,e})))}
function castContext(p){
 const past=prior(p),d=p.draft,query=[d.prompt,d.revisionPrompt,d.text,d.subtitle].join(' ').toLowerCase(),recent=past.slice(-2).map(s=>s.text).join(' ').toLowerCase();
 const entries=[];
 for(const c of p.characters){
 const history=memories(c,past);if(c.discovered&&!history.length)continue;
 const keys=names(c).flatMap(n=>[n,n.split(' ')[0]]),score=keys.some(k=>query.includes(k))?3:keys.some(k=>recent.includes(k))?2:1;
 const profile=facts(c);for(const k of c.locks||[])if(profile[k])profile[k]='Fixed: '+profile[k];
 entries.push({score,text:c.name+' | Recent accepted developments: '+history.slice(-3).map(({e})=>e.note).join(' / ').slice(-750)+' | Profile: '+JSON.stringify(profile).slice(0,1800)})
 }
 return (freedoms[p.autonomy]||freedoms.Creative)+' Preserve major plot decisions for the author. Keep knowledge and secrets individual. Use established identities and aliases.\n'+entries.sort((a,b)=>b.score-a.score).map(x=>x.text).join('\n').slice(0,Math.min(9000,db.settings.numCtx*.85))
}
function repaint(){renderCast();$('castCount').textContent=project().characters.length;scheduleSave()}
function addCharacter(){
 const p=project(),input=el('input');input.placeholder='Name or working name';
 ask('Start a character',input,'Open workshop',()=>{
 const name=input.value.trim();if(!name)return false;
 const candidates=identify(p,name).filter(c=>names(c).includes(name.toLowerCase()));
 if(candidates.length){selectedCharacter=candidates[0].id;notify('Opened existing profile. Use a distinct full name for a different person.')}
 else{const c=blankCharacter(name);p.characters.push(c);selectedCharacter=c.id}
 repaint()})
}
function applyChanges(c,patch){
 for(const [k,v] of Object.entries(patch)){
 if(!Object.hasOwn(traits,k)||c.locks?.includes(k)||typeof v!=='string'||!v.trim())continue;
 c[k]=k==='aliases'?v.split(',').map(a=>a.trim()).filter(Boolean):v.trim()
 }
 c.discovered=false;c.updatedAt=stamp()
}
function writeProfile(c,patch){
 const changed={};
 for(const [k,v] of Object.entries(patch)){
 if(!Object.hasOwn(traits,k)||c.locks?.includes(k)||typeof v!=='string'||!v.trim())continue;
 if(['name','aliases'].includes(k)&&v.split(',').some(n=>project().characters.some(x=>x!==c&&names(x).includes(n.trim().toLowerCase()))))throw Error('Duplicate name or alias. Resolve the identity first.');
 if(String(c[k]||'')!==v.trim())changed[k]=v.trim()
 }
 const keys=Object.keys(changed);
 if(keys.length){
 c.undoProfile={before:Object.fromEntries(keys.map(k=>[k,c[k]??''])),discovered:!!c.discovered};
 applyChanges(c,changed);c.undoProfile.after=JSON.stringify(facts(c))
 }
 return keys.map(k=>traits[k]).join(', ')
}
function undoProfile(c){
 if(busy())return;
 const u=c.undoProfile;if(!u)return;
 if(JSON.stringify(facts(c))!==u.after||Object.keys(u.before).some(k=>c.locks?.includes(k)))return notify('Profile edited or locked since the update. Undo skipped.');
 Object.assign(c,u.before);c.discovered=u.discovered;delete c.undoProfile;repaint();setStatus('castStatus','Last profile update reversed.')
}
async function converse(c,mode='chat'){
 if(busy())return notify('Wait for the current task.');
 const p=project(),text=c.message?.trim()||'',talk=mode!=='generate',direct=mode==='write'||(mode==='chat'&&c.autoFill);
 if(!online||talk&&!roleModel(1)||(!talk||direct)&&!roleModel(2))return notify('Connect Ollama and configure the required models.');
 if(!text&&(talk||!c.chat?.length))return notify('Describe your character first.');
 const snapshot=()=>JSON.stringify([facts(c),c.locks,c.pending]),initial=snapshot();
 const ctl=new AbortController();castBusy=true;updateDraftMeta();
 const status=(s,error=false)=>setStatus('castStatus',c.name+' — '+s,error);
 const stop=button('Stop',()=>ctl.abort());$('castStatus').append(stop);
 function progress(s){status(s);$('castStatus').append(stop)}
 async function askModel(role,messages,format){
 const res=await api('/api/chat',{model:roleModel(role),messages,stream:false,format,options:{...generationOptions(),temperature:role===1 ? .55 : .1},keep_alive:keepAlive()},ctl.signal);
 const value=res.message?.content?.trim();if(!value)throw Error('AI 0'+role+' returned empty text.');return value
 }
 try{
 const log=c.chat??=[];
 if(talk){
 progress('AI 01 is replying…');
 const reply=await askModel(1,[{role:'system',content:'You are a character co-writer. Answer in natural prose, never JSON. Focus on '+c.name+'. Genre: '+p.genre+'. Current profile: '+JSON.stringify(facts(c))+'. Respect decisions left for later. Never require questions. '+(mode==='write'?'Write the requested character change now as a concise concrete description. Avoid unrelated changes.':'Answer directly. Offer ideas as suggestions only. Ask at most one question if genuinely useful.')},...log.slice(-12),{role:'user',content:text}]);
 log.push({role:'user',content:text},{role:'assistant',content:reply})
 }else if(text)log.push({role:'user',content:text});
 if(c.message?.trim()===text)c.message='';
 renderCast();if(!await saveNow())throw Error('Could not save conversation. Export a backup.');
 if(talk&&!direct){status('Reply saved. Generate profile when ready.');return}
 const keys=Object.keys(traits).filter(k=>!c.locks?.includes(k));
 if(!keys.length)throw Error('All fields are locked.');
 const schema={type:'object',required:keys,properties:Object.fromEntries(keys.map(k=>[k,{type:'string'}])),additionalProperties:false};
 const length=Math.max(900,Math.floor(db.settings.numCtx*1.1)),chunks=[];
 const transcript=(mode==='generate'?log:log.slice(-6)).map(m=>(m.role==='user'?'AUTHOR':'AI 01')+': '+m.content).join('\n');
 for(let i=0;i<transcript.length;i+=length)chunks.push(transcript.slice(i,i+length));
 const patch={};
 for(const [i,part] of chunks.entries()){
 progress('AI 02 is reading character notes '+(i+1)+' / '+chunks.length+'…');
 const out=await askModel(2,[{role:'system',content:'Return only a flat JSON object with updated fields for this one character. Use exact keys from '+JSON.stringify(traits)+'. Values are complete merged strings, aliases comma separated. Preserve existing facts unless corrected. Return empty strings for unchanged, unknown or undecided values. Exclude locked fields. Later author corrections take priority. Never invent facts. '+(mode==='write'?'Use earlier messages only to resolve references. Use the latest AI 01 description as authorised by the author, changing only requested fields.':'Use author-confirmed facts only. Ignore unapproved AI suggestions and questions.')},{role:'user',content:'Profile so far: '+JSON.stringify({...facts(c),...patch})+'\nConversation:\n'+part}],schema);
 const data=JSON.parse(out);if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid field response.');
 for(const [k,v] of Object.entries(data.changes||data))if(keys.includes(k)&&typeof v==='string'&&v.trim())patch[k]=v.trim()
 }
 if(initial!==snapshot())throw Error('Profile changed during generation. Try again.');
 for(const k of Object.keys(patch))if(patch[k]===String(c[k]||''))delete patch[k];
 if(!Object.keys(patch).length){status('No new unlocked details found. Your conversation is saved.');return}
 if(direct){
 const result=writeProfile(c,patch);for(const k of Object.keys(patch))if(c.pending)delete c.pending[k];
 status('Updated '+result+'. You can undo this update.')
 }else{c.pending=patch;status('Review the proposed fields below and apply your choices.')}
 renderCast();await saveNow()
 }catch(e){status((e.name==='AbortError'?'Stopped.':e.message)+' Saved messages remain available. Retry with Generate profile.',true)}
 finally{castBusy=false;updateDraftMeta()}
}
function renderCast(){
 const p=project(),list=$('castList'),detail=$('castDetail');list.replaceChildren();detail.replaceChildren();
 for(const s of p.sections)for(const item of s.unresolved||[]){
 const box=el('div','resolve'),pick=el('select');pick.append(new Option('Choose identity',''),...p.characters.map(c=>new Option(c.name,c.id)),new Option('Create separate character','new'),new Option('Ignore','skip'));
 box.append(el('strong','',item.name),el('p','hint',s.chapter+' · '+item.note),pick,button('Resolve',()=>{
 if(!pick.value||busy())return;
 let id=pick.value;if(id==='new'){const c=blankCharacter(item.name);c.discovered=true;p.characters.push(c);id=c.id}
 if(id!=='skip'){(s.castEvents??=[]).push({id,note:item.note});selectedCharacter=id}
 s.unresolved=s.unresolved.filter(x=>x!==item);repaint()
 }));list.append(box)
 }
 const c=p.characters.find(x=>x.id===selectedCharacter)||p.characters[0];
 if(!c){detail.append(el('h3','','Who belongs in your story?'),button('Start a character',addCharacter,'primary'));return}
 selectedCharacter=c.id;
 for(const x of p.characters){const b=button(x.name,()=>{selectedCharacter=x.id;renderCast()});b.className='list-item'+(x===c?' selected':'');b.append(el('small','',x.discovered?'From manuscript · review':x.role||'Character'));list.append(b)}
 detail.append(el('h3','',c.name));
 const log=el('div','dialogue');for(const m of c.chat||[])log.append(el('div',m.role,m.content));
 if(!log.children.length)log.append(el('p','hint','Describe this character in your own words. Chat for ideas, or generate a profile straight from your notes.'));
 const msg=el('textarea');msg.rows=3;msg.placeholder='How do they behave around someone they trust?';msg.value=c.message||'';msg.oninput=()=>{c.message=msg.value;scheduleSave()};
 const controls=el('div','button-row'),auto=el('input'),label=el('label','check');
 auto.type='checkbox';auto.checked=!!c.autoFill;auto.onchange=()=>{c.autoFill=auto.checked;scheduleSave()};label.append(auto,el('span','','Auto-fill unlocked fields after each chat message'));
 controls.append(button('Chat with AI 01',()=>converse(c)),button('Generate profile',()=>converse(c,'generate')),button('Write into profile',()=>converse(c,'write'),'primary'));
 detail.append(log,msg,controls,label,el('p','hint','Generate previews changes from the whole chat and any unsent notes. Write applies your latest request directly using AI 01 and AI 02.'));
 if(c.undoProfile)detail.append(button('Undo last profile update',()=>undoProfile(c)));
 log.scrollTop=log.scrollHeight;
 if(Object.keys(c.pending||{}).length){
 const box=el('div','resolve'),fields={};box.append(el('h3','','Suggested changes'));
 for(const [k,v] of Object.entries(c.pending)){if(!Object.hasOwn(traits,k))continue;const label=el('label','check'),check=el('input');check.type='checkbox';check.checked=!c.locks?.includes(k);check.disabled=!check.checked;fields[k]=check;label.append(check,el('span','',traits[k]+(check.disabled?' · locked':'')));box.append(label,el('p','hint','Current — '+(c[k]||'Empty')),el('div','',v))}
 box.append(button('Apply selected',()=>{
 const patch=Object.fromEntries(Object.entries(c.pending).filter(([k])=>fields[k]?.checked));
 if(['name','aliases'].some(k=>patch[k]&&patch[k].split(',').some(n=>p.characters.some(x=>x!==c&&names(x).includes(n.trim().toLowerCase())))))return notify('Name or alias already belongs to another profile.');
 writeProfile(c,patch);c.pending={};repaint()
 },'primary'),button('Discard',()=>{c.pending={};repaint()}));detail.append(box)
 }
 detail.append(el('hr'),el('h3','','Character profile'),el('p','hint','Manual edits save automatically. Lock a field to prevent AI changes.'));
 const grid=el('div','cast-fields');
 for(const [k,title] of Object.entries(traits)){
 const box=el('div'),label=el('label','check'),lock=el('input'),input=el(['name','age','gender','orientation','aliases','role'].includes(k)?'input':'textarea');
 lock.type='checkbox';lock.checked=!!c.locks?.includes(k);label.append(lock,el('span','',title+' · Lock'));input.rows=3;input.value=k==='aliases'?(c.aliases||[]).join(', '):c[k]||'';input.readOnly=lock.checked;
 lock.onchange=()=>{c.locks=Object.keys(traits).filter(t=>t===k?lock.checked:c.locks?.includes(t));repaint()};
 input.oninput=()=>{if(k==='name'&&!input.value.trim())return;c[k]=k==='aliases'?input.value.split(',').map(a=>a.trim()).filter(Boolean):input.value.trim();c.discovered=false;scheduleSave()};
 input.onchange=()=>{if(k==='name'){input.value=c.name;renderCast()}};
 box.append(label,input);grid.append(box)
 }
 detail.append(grid,el('hr'),el('h3','','Accepted history'));
 for(const {s,e} of memories(c,p.sections)){
 const row=el('div','resolve');row.append(el('strong','',[s.chapter,s.subtitle].filter(Boolean).join(' · ')),el('div','',e.note),button('Correct',()=>{const t=el('textarea');t.value=e.note;ask('Correct observation',t,'Save',()=>{e.note=t.value;repaint()})}),button('Remove',()=>{s.castEvents=s.castEvents.filter(x=>x!==e);repaint()}));detail.append(row)
 }
 if(c.discovered)detail.append(button('Keep as established character',()=>{c.discovered=false;repaint()}));
 detail.append(button('Delete profile',()=>{if(!busy()&&confirm('Delete this profile, conversation and associated observations?')){p.characters=p.characters.filter(x=>x!==c);for(const s of p.sections)s.castEvents=s.castEvents?.filter(e=>e.id!==c.id);repaint()}},'danger'))
}
function recordCast(p,s,rows){
 const events=[],queue=[];
 for(const x of rows){
 if(typeof x?.name!=='string'||!x.name.trim())continue;
 const name=x.name.trim(),key=name.toLowerCase(),note=Object.entries(x).filter(([k,v])=>k!=='name'&&typeof v==='string'&&v.trim()).map(([k,v])=>k+': '+v).join(' · ')||'Appears as '+name;
 const matches=identify(p,name);
 if(matches.length>1||matches.length===1&&!names(matches[0]).includes(key)&&matches[0].name.toLowerCase().split(/\s+/)[0]!==key||x.uncertain===true){queue.push({name,note});continue}
 let c=matches[0];if(!c){c=blankCharacter(name);c.discovered=true;p.characters.push(c)}
 if(!events.some(e=>e.id===c.id&&e.note===note))events.push({id:c.id,note})
 }
 s.castEvents=events;s.unresolved=queue
}
async function syncCharacters(sections,auto=false){
 if(busy())return;
 const p=project(),model=roleModel(2);if(!online||!model||!sections.length)return notify('Character sync needs accepted text and a connected AI 02.');
 if(!auto&&sections.some(s=>s.castEvents?.length)&&!confirm('Rebuild observations from the manuscript? This replaces corrected history notes. Your profile fields and chats stay intact.'))return;
 castBusy=true;updateDraftMeta();
 try{
 for(const [i,s] of sections.entries()){
 const text=s.text,rows=[],limit=Math.max(500,Math.min(db.settings.contextChars,db.settings.numCtx*2));
 for(let pos=0;pos<text.length;pos+=limit){
 setStatus('castStatus','Reading passage '+(i+1)+' of '+sections.length);
 const result=await api('/api/chat',{model,stream:false,format:'json',keep_alive:keepAlive(),options:{...generationOptions(),temperature:.15},messages:[{role:'system',content:'Extract only named characters in this accepted passage. Use exact known names for clear aliases. Mark doubtful identities uncertain. Return JSON {"characters":[{"name":"full name","uncertain":false,"role":"","appearance":"","attitude":"","relationships":"","knowledge":"","state":"","development":""}]}. Only include supported details. Known profiles '+JSON.stringify(p.characters.map(c=>[c.name,c.aliases]))},{role:'user',content:text.slice(pos,pos+limit)}]});
 const data=JSON.parse(result.message.content);if(!Array.isArray(data.characters))throw Error('Invalid cast response');rows.push(...data.characters)
 }
 if(p.sections.includes(s)&&s.text===text)recordCast(p,s,rows)
 }
 const n=p.sections.reduce((a,s)=>a+(s.unresolved?.length||0),0);setStatus('castStatus',n?n+' identities need review.':'History updated from accepted text.');if(auto)notify(n?'Check identities in Characters':'Character history updated')
 }catch(e){setStatus('castStatus','Sync incomplete — '+e.message,true);notify('Manuscript saved. Check Characters for sync errors.')}
 finally{castBusy=false;renderCast();$('castCount').textContent=p.characters.length;updateDraftMeta();await saveNow()}
}
function fillSelect(id,role){const s=$(id);s.replaceChildren(new Option(role===2?'Same as AI 01':'Select a local model',''));for(const m of models)s.append(new Option(m.name,m.name));const current=role===2?db.settings.model2:db.settings.model;if(current&&!models.some(m=>m.name===current))s.append(new Option(current+' (not listed)',current));s.value=current||'';s.disabled=busy()}
function renderModelSelect(){fillSelect('modelSelect',1);fillSelect('role1Select',1);fillSelect('role2Select',2)}
function assign(role,name){if(busy())return;db.settings[role===2?'model2':'model']=name;renderModels();updateDraftMeta();scheduleSave();notify(roleLabel(role)+' assigned to '+(name||'AI 01 model'))}

function renderModels(){renderModelSelect();$('releaseModel').checked=!!db.settings.releaseModel;$('autoReview').checked=!!db.settings.autoReview;
 const l=$('modelsList');l.replaceChildren();$('installedCount').textContent=models.length+' installed';
 const term=$('installedSearch').value.trim().toLowerCase(),visible=models.filter(m=>m.name.toLowerCase().includes(term));
 if(!visible.length){l.append(el('p','hint',models.length?'No matching installed models.':online?'No installed models. Pull a compatible model.':'Ollama is not connected. Start it and refresh.'));updateDraftMeta();return}
 for(const m of visible){const r=el('div','model-row'),info=el('div');info.append(el('strong','',m.name),el('small','',m.size?((m.size/1e9).toFixed(1)+' GB on disk'):'Local model'));const actions=el('div','assignment-row');
 for(const role of [1,2]){const selected=roleModel(role)===m.name,b=el('button','btn '+(selected?'primary':'secondary'),selected?roleLabel(role)+' ✓':'Set '+roleLabel(role));b.onclick=()=>assign(role,m.name);b.disabled=busy();actions.append(b)}r.append(info,actions);l.append(r)}
 updateDraftMeta();
}
async function refresh(){try{const s=await api('/api/status');online=s.connected;$('statusDot').className=online?'online':'offline';$('connectionLabel').textContent=online?'Ollama connected':'Ollama stopped';$('connectionDetail').textContent=online?'Local service ready':'Check local access';$('modelStatusChip').textContent=online?'Connected':'Disconnected';$('modelStatusChip').className='chip '+(online?'':'error');$('modelEndpoint').textContent=s.endpoint;$('modelHelp').textContent=online?'Models run through the loopback connection.':'Start Ollama, run the setup script for this website origin, allow local network access if prompted, then refresh. See README.';if(online){const result=await api('/api/models');models=(result.models||[]).filter(m=>m&&typeof m.name==='string');if(!db.settings.model&&models.length){db.settings.model=models[0].name;scheduleSave()}}else models=[];renderModels()}catch(e){online=false;$('connectionLabel').textContent='Connection issue';$('statusDot').className='offline';setStatus('pullProgress',e.message,true);renderModels()}}
function parseModelInput(value){
 let name=String(value||'').trim().replace(/^ollama\s+(?:pull|run)\s+/i,'').trim();
 if(/^https?:\/\/(?:www\.)?huggingface\.co\//i.test(name)){const u=new URL(name);const parts=u.pathname.split('/').filter(Boolean);if(parts.length!==2)throw Error('Use a Hugging Face repository URL (not a file or tree URL), or its hf.co tag.');name='hf.co/'+parts.join('/')}
 if(!name||name.length>300||!/^[A-Za-z0-9_][A-Za-z0-9._/:+-]*$/.test(name)||name.includes('://'))throw Error('Enter a valid Ollama tag or hf.co/owner/repository:quantization.');
 return name;
}
async function pull(){
 if(busy())return;let name;try{name=parseModelInput($('pullName').value)}catch(e){notify(e.message);return}
 if(!online){notify('Start Ollama before pulling a model.');return}
 $('pullName').value=name;pulling=true;pullController=new AbortController();updateDraftMeta();setStatus('pullProgress','Requesting model '+name+'…');let success=false;
 try{await stream('/api/pull',{model:name,stream:true},x=>{let msg=x.status||'Downloading';if(x.total&&typeof x.completed==='number'){msg+=' · '+Math.floor(x.completed/x.total*100)+'%'}if(x.status==='success')success=true;setStatus('pullProgress',msg)},pullController.signal);if(!success)throw Error('Download ended before Ollama confirmed success. Refresh installed models.');setStatus('pullProgress','Model pull completed. Assign it above.');await refresh();notify('Model ready')}
 catch(e){setStatus('pullProgress',e.name==='AbortError'?'Download request cancelled. Ollama may finish or retain downloaded layers; refresh installed models.':'Pull failed: '+e.message,e.name!=='AbortError')}
 finally{pulling=false;pullController=null;updateDraftMeta()}
}
async function unload(role){if(busy())return;const model=roleModel(role);if(!model)return notify('Select '+roleLabel(role)+' first.');unloading=true;updateDraftMeta();
 try{await api('/api/generate',{model,keep_alive:0,stream:false});notify(roleLabel(role)+' model unload requested.')}
 catch(e){notify(e.message)}finally{unloading=false;updateDraftMeta()}
}
function usePullTag(tag){$('pullName').value=tag;$('pullName').focus();$('pullName').scrollIntoView({behavior:'smooth',block:'center'});}
function hfTag(id,quant){return 'hf.co/'+id+(quant?':'+quant:'')}
function safeNextLink(header){if(!header)return null;const match=header.match(/<([^>]+)>;\s*rel="next"/i);if(!match)return null;try{const u=new URL(match[1]);return u.origin==='https://huggingface.co'&&u.pathname==='/api/models'?u.href:null}catch{return null}}
async function searchHF(more=false){
 if(hfBusy)return;const query=$('hfSearch').value.trim();const endpoint=more?hfNext:'https://huggingface.co/api/models?'+new URLSearchParams({filter:'gguf',search:query,sort:'downloads',direction:'-1',limit:'30'});if(!endpoint)return;
 hfBusy=true;const token=++hfToken;$('searchHF').disabled=true;$('hfMore').disabled=true;setStatus('hfStatus','Searching public GGUF repositories…');
 if(!more){$('hfResults').replaceChildren();hfNext=null;$('hfMore').hidden=true}
 try{
  const res=await fetch(endpoint,{credentials:'omit',signal:AbortSignal.timeout(15000)});if(!res.ok)throw Error('Catalogue returned HTTP '+res.status);const list=await res.json();if(!Array.isArray(list))throw Error('Unexpected catalogue response');if(token!==hfToken)return;
  let count=0;for(const m of list){const id=String(m.id||m.modelId||'');if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(id))continue;const row=el('div','model-row'),info=el('div');
   info.append(el('strong','',id),el('small','',((typeof m.downloads==='number'?m.downloads.toLocaleString()+' downloads · ':'')+'GGUF repository')));
   const link=el('a','catalog-link','View model card ↗');link.href='https://huggingface.co/'+id;link.target='_blank';link.rel='noopener noreferrer';info.append(link);
   const choose=el('button','btn secondary','Use pull tag');choose.onclick=()=>usePullTag(hfTag(id,$('hfQuant').value));row.append(info,choose);$('hfResults').append(row);count++;
  }hfNext=safeNextLink(res.headers.get('Link'));$('hfMore').hidden=!hfNext;
  setStatus('hfStatus',count?'Showing '+$('hfResults').children.length+' matching repositories. Choose a tag, then pull through Ollama.':'No matching repositories. Try a broader model name.');
 }catch(e){setStatus('hfStatus','Catalogue unavailable: '+e.message+'. Use the Ollama or Hugging Face catalogue links, then paste a model tag.',true)}
 finally{hfBusy=false;$('searchHF').disabled=false;$('hfMore').disabled=false}
}
function renderSettings(){const p=project();$('projectName').value=p.name;$('genre').value=p.genre||'';$('style').value=p.style||'';$('canon').value=p.canon||'';$('temperature').value=db.settings.temperature;$('tempValue').textContent=db.settings.temperature;$('numCtx').value=db.settings.numCtx;$('contextChars').value=db.settings.contextChars;$('autoCast').checked=db.settings.autoCast}
function download(text,name,mime){const a=el('a'),url=URL.createObjectURL(new Blob([text],{type:mime}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)}
function filename(s){return String(s).replace(/[^a-z0-9\-_.]+/gi,'-').replace(/^-+|-+$/g,'')||'novel'}
function exportJSON(){download(JSON.stringify(backup(),null,2),filename(project().name)+'.author-studio.json','application/json');notify('Project backup exported')}
function exportMD(){const p=project();download(markdown(p),filename(p.name)+'.md','text/markdown;charset=utf-8')}
function createProject(){const input=el('input');input.placeholder='Novel title';ask('Create a novel',input,'Create project',()=>{if(!input.value.trim())return false;const p=makeProject(input.value.trim());db.projects.push(p);setProject(p.id);showTab('draft')})}
function bind(){$('freedom').onchange=()=>{project().autonomy=$('freedom').value;scheduleSave()};bindPlacement();bindWiki();qsa('[data-tab]').forEach(n=>n.onclick=()=>showTab(n.dataset.tab));$('projectSelect').onchange=e=>setProject(e.target.value);$('newProject').onclick=createProject;['chapterName','scenePrompt','mode','draftText','revisionPrompt'].forEach(id=>$(id).addEventListener('input',syncDraft));$('modelSelect').onchange=e=>assign(1,e.target.value);$('role1Select').onchange=e=>assign(1,e.target.value);$('role2Select').onchange=e=>assign(2,e.target.value);$('releaseModel').onchange=e=>{db.settings.releaseModel=e.target.checked;updateDraftMeta();scheduleSave()};$('autoReview').onchange=e=>{db.settings.autoReview=e.target.checked;scheduleSave()};$('installedSearch').oninput=renderModels;$('generate').onclick=()=>generate();$('revise').onclick=()=>generate(true,1);$('reviseAI02').onclick=()=>generate(true,2);$('reviewDraft').onclick=runReview;$('useReview').onclick=()=>{const d=project().draft;if(!d.review.trim()||busy())return;if(d.reviewFor!==d.text&&!confirm('This review refers to an earlier draft. Use it anyway?'))return;d.revisionPrompt=d.review;$('revisionPrompt').value=d.review;scheduleSave();notify('Review copied into revision instructions.')};$('stop').onclick=()=>generation?.controller.abort();$('newDraft').onclick=newDraft;$('acceptDraft').onclick=accept;$('copyDraft').onclick=async()=>{try{await navigator.clipboard.writeText(project().draft.text);notify('Draft copied')}catch{notify('Select the draft text and copy it manually.')}};$('revisionSelect').onchange=e=>{if(e.target.value==='')return;const d=project().draft;if(busy()){notify('Wait for the current task.');return}const rev=d.history[Number(e.target.value)];if(!rev)return;d.text=rev.text;d.lastModel=rev.model||d.lastModel;$('draftText').value=d.text;updateDraftMeta();scheduleSave();notify('Revision restored into working draft')};$('refreshStatus').onclick=refresh;$('refreshModels').onclick=refresh;$('pullModel').onclick=pull;$('unloadModel').onclick=()=>unload(1);$('unloadModel2').onclick=()=>unload(2);$('cancelPull').onclick=()=>pullController?.abort();$('searchHF').onclick=()=>searchHF();$('hfMore').onclick=()=>searchHF(true);$('hfSearch').onkeydown=e=>{if(e.key==='Enter')searchHF()};qsa('[data-model]').forEach(b=>b.onclick=()=>{usePullTag(b.dataset.model)});$('addCharacter').onclick=addCharacter;$('syncCast').onclick=()=>syncCharacters(project().sections);$('exportButton').onclick=exportJSON;$('exportMarkdown').onclick=exportMD;$('temperature').oninput=e=>$('tempValue').textContent=e.target.value;$('saveProjectSettings').onclick=async()=>{const p=project();p.name=$('projectName').value.trim()||'Untitled novel';p.genre=$('genre').value;p.style=$('style').value;p.canon=$('canon').value;renderAll();if(await saveNow())notify('Project settings saved')};$('saveGenerationSettings').onclick=async()=>{db.settings.temperature=Number($('temperature').value);db.settings.numCtx=Number($('numCtx').value);db.settings.contextChars=Math.max(2000,Math.min(100000,Number($('contextChars').value)||24000));db.settings.autoCast=$('autoCast').checked;if(await saveNow())notify('Generation settings saved')};$('importProject').onclick=()=>$('importFile').click();$('importFile').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(busy())throw Error('Finish the active task first.');const x=JSON.parse(await f.text());const p=decodeProject(x);if(busy())throw Error('Finish the active task first.');if(x.settings&&confirm('Restore AI model choices and generation settings for ALL projects? Cancel keeps current settings and still imports the novel.')){for(const k of Object.keys(initialSettings))if(typeof x.settings[k]===typeof initialSettings[k])db.settings[k]=x.settings[k]}db.projects.push(p);setProject(p.id);showTab('draft');if(await saveNow())notify('Restored '+p.sections.length+' passages, '+p.characters.length+' characters and '+p.wiki.length+' articles.')}catch(err){notify('Import failed: '+err.message)}finally{e.target.value=''}};$('deleteProject').onclick=()=>{if(busy()){notify('Wait for the model task to finish.');return}if(!confirm('Permanently delete this novel and its local drafts? Export a backup first.'))return;db.projects=db.projects.filter(p=>p.id!==db.activeProjectId);if(!db.projects.length)db.projects.push(makeProject('Untitled novel'));setProject(db.projects[0].id);showTab('draft')};window.addEventListener('beforeunload',e=>{if(busy()){e.preventDefault();e.returnValue=''}})}
async function init(){try{db=await api('/api/studio');db.settings={...initialSettings,...(db.settings||{})};db.projects=(db.projects||[]).map(assure);if(!db.projects.length){const p=makeProject('Untitled novel');db.projects.push(p);db.activeProjectId=p.id}if(!project())db.activeProjectId=db.projects[0].id;bind();renderAll();await saveNow();await refresh()}catch(e){$('projectTitle').textContent='Unable to open workspace';setStatus('generationStatus',e.message,true);notify(e.message)}}
let wikiId=null;
function backup(){return {format:'author-studio-project',version:2,project:project(),settings:db.settings}}
function decodeProject(x){
 const p=x?.project, strings=(o,keys)=>o&&keys.every(k=>typeof o[k]==='string');
 if(x?.format!=='author-studio-project'||![1,2].includes(x.version)||!strings(p,['name'])||
 !Array.isArray(p.sections)||!p.sections.every(s=>strings(s,['chapter','text','id']))||
 !Array.isArray(p.characters)||!p.characters.every(c=>strings(c,['name','id'])&&Array.isArray(c.aliases||[])&&(c.aliases||[]).every(a=>typeof a==='string'))||
 !Array.isArray(p.wiki??[])||!(p.wiki??[]).every(w=>strings(w,['id','title','body','type','mode'])&&['auto','pin','off'].includes(w.mode))||
 !strings(p.draft,['text','prompt','chapter','revisionPrompt'])||!Array.isArray(p.draft.history)||!p.draft.history.every(h=>strings(h,['text'])))throw Error('Invalid or unsupported Author Studio backup.');
 p.id=ID();p.name+=' (imported)';return assure(p);
}
function wikiContext(p){
 const d=p.draft,scene=[d.chapter,d.subtitle,d.prompt,d.text,d.revisionPrompt,...prior(p).slice(-2).map(s=>s.text)].join(' ').toLowerCase();
 let left=Math.min(6000,Math.floor(db.settings.numCtx*.6)),out='';
 for(const mode of ['pin','auto'])for(const w of p.wiki||[]){
 const title=w.title.trim();if(!title||!w.body.trim()||w.mode!==mode||left<60||(mode==='auto'&&!scene.includes(title.toLowerCase())))continue;
 const part=('\n['+w.type+' / '+title+'] '+w.body).slice(0,left);out+=part;left-=part.length}
 return out?'\nSTORY WIKI (background facts, avoid revealing secrets):'+out:''
}
const pageFields={wikiTitle:'title',wikiBody:'body',wikiType:'type',wikiMode:'mode'};
function wikiList(){
 const p=project(),list=$('articles'),q=$('wikiSearch').value.toLowerCase();list.replaceChildren();
 for(const w of p.wiki||[]){if(![w.title,w.type,w.body].join(' ').toLowerCase().includes(q))continue;
 const b=el('button','list-item'+(w.id===wikiId?' selected':''),w.title||'Untitled article');b.append(el('small','',[w.type,{pin:'Prioritised',auto:'By title',off:'Author only'}[w.mode]].filter(Boolean).join(' · ')));b.onclick=()=>{wikiId=w.id;drawWiki()};list.append(b)}
 if(q&&!list.children.length)list.append(el('p','hint','No matching articles.'));
 $('wikiPreview').textContent='Prompt preview for the current scene (space limited, prioritised articles first)'+(wikiContext(p)||' — no matching articles yet.');
}
function drawWiki(){
 const pages=project().wiki||[],w=pages.find(w=>w.id===wikiId)||pages[0];wikiId=w?.id;
 $('article').hidden=!w;$('wikiEmpty').hidden=!!w;
 if(w)for(const [id,k] of Object.entries(pageFields))$(id).value=w[k];wikiList()
}
function bindWiki(){
 $('genre').oninput=()=>{project().genre=$('genre').value;saveNow()};
 $('restore').onclick=()=>$('importFile').click();
 for(const id of ['style','canon','projectName'])$(id).oninput=()=>{const k=id==='projectName'?'name':id;project()[k]=$(id).value|| (k==='name'?'Untitled novel':'');scheduleSave()};
 $('wikiSearch').oninput=wikiList;
 $('firstPage').onclick=$('addPage').onclick=()=>{wikiId=ID();$('wikiSearch').value='';project().wiki.push({id:wikiId,title:'',body:'',type:'',mode:'auto'});drawWiki();$('wikiTitle').focus();scheduleSave()};
 for(const [id,k] of Object.entries(pageFields))$(id).oninput=()=>{project().wiki.find(w=>w.id===wikiId)[k]=$(id).value;wikiList();scheduleSave()};
 $('removePage').onclick=()=>{if(confirm('Delete this wiki article?')){project().wiki=project().wiki.filter(w=>w.id!==wikiId);drawWiki();scheduleSave()}}
}
init();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);

