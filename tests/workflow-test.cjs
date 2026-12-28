/* Offline regression harness: DOM and Ollama are mocked, no real model is downloaded. */
const fs=require('fs'),vm=require('vm'),assert=require('assert'),crypto=require('crypto');
const html=fs.readFileSync('index.html','utf8'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(ids.length,new Set(ids).size,'Duplicate DOM IDs');
const js=fs.readFileSync('app.js','utf8');
for(const m of js.matchAll(/\$\('([^']+)'\)/g))assert(ids.includes(m[1]),'Missing DOM ID: '+m[1]);
class E{
 constructor(tag='div',text='',value=''){this.tagName=tag.toUpperCase();this.textContent=text;this.value=value;this.children=[];this.style={};this.classList={toggle(){}};this.dataset={};this.hidden=false;this.disabled=false;}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children}
 addEventListener(){}
 focus(){}
 scrollIntoView(){}
 showModal(){}
 close(){}
}
const dom=Object.fromEntries(ids.map(id=>[id,new E()]));
const ctx=vm.createContext({console,crypto:{randomUUID:crypto.randomUUID},navigator:{},document:{getElementById:id=>dom[id],querySelectorAll:()=>[],createElement:tag=>new E(tag)},Option:function(t,v){return new E('option',t,v)},AbortController,AbortSignal,URL,URLSearchParams,Blob,setTimeout,clearTimeout,confirm:()=>true,window:{addEventListener(){}},fetch:async()=>{throw Error('Unexpected real fetch')}});
vm.runInContext(js.slice(0,js.lastIndexOf('\ninit();')),ctx);
const run=x=>vm.runInContext(x,ctx);
(async()=>{
 run(`db={version:1,projects:[makeProject('Existing v2 novel')],settings:{model:'narrator:7b',autoCast:true}};db.activeProjectId=db.projects[0].id;db.settings={...initialSettings,...db.settings};db.projects=db.projects.map(assure);models=[{name:'narrator:7b',size:4e9},{name:'editor:3b',size:2e9},{name:'hf.co/owner/example-GGUF:Q4_K_M'}];online=true;var requests=[], saved=[];api=async(path,body)=>{requests.push({path,body});if(path==='/api/studio'){saved.push(body);return{ok:true}}if(path==='/api/status')return{connected:true,endpoint:'http://127.0.0.1:11434'};if(path==='/api/models')return{models};if(path==='/api/chat')return{message:{content:JSON.stringify({characters:[{name:'Elena',aliases:[],role:'Student'}]})}};return{ok:true}};stream=async(path,body,fn)=>{requests.push({path,body});if(path==='/api/pull'){fn({status:'success'});return}const editing=body.messages[0].content.startsWith('You are a fiction editor');fn({message:{content:editing?'Clarify what Elena decides.':'Elena walked into the hall.'}});fn({done:true})};bind();renderAll();`);
 assert.equal(run('roleModel(1)'), 'narrator:7b');assert.equal(run('roleModel(2)'), 'narrator:7b','v2 settings migration defaults AI02 to AI01');
 run("assign(2,'editor:3b');");assert.equal(run('roleModel(2)'),'editor:3b');
 dom.genre.value='Gothic mystery';dom.genre.oninput();
 dom.scenePrompt.value='Elena enters the hall';dom.chapterName.value='Chapter One';dom.mode.value='narrate';
 await run('generate(false,1)');assert.equal(run('project().draft.text'),'Elena walked into the hall.');assert.equal(run('requests.filter(r=>r.path===\'/api/chat\').at(-1).body.model'),'narrator:7b');
 await run('runReview()');assert.equal(run('project().draft.review'),'Clarify what Elena decides.');assert.equal(run('project().draft.text'),'Elena walked into the hall.');assert.equal(run('requests.filter(r=>r.path===\'/api/chat\').at(-1).body.model'),'editor:3b');
 dom.revisionPrompt.value='Improve pacing';await run('generate(true,2)');assert.equal(run('project().draft.lastModel'),'editor:3b');
 await run('accept()');assert.equal(run('project().sections.length'),1);assert.equal(run('project().sections[0].model'),'editor:3b');assert.equal(run('project().characters[0].name'),'Elena');
 assert.equal(run("requests.filter(r=>r.path==='/api/chat').at(-1).body.model"),'editor:3b');assert.equal(run("requests.filter(r=>r.path==='/api/chat').every(r=>r.body.keep_alive===0)"),true);
 assert.equal(run("parseModelInput('ollama run hf.co/owner/repo:Q4_K_M')"),'hf.co/owner/repo:Q4_K_M');
 assert.equal(run("parseModelInput('https://huggingface.co/owner/repo')"),'hf.co/owner/repo');
 assert.throws(()=>run("parseModelInput('https://example.com/model')"));
 dom.pullName.value='hf.co/owner/repo:Q4_K_M';await run('pull()');assert.equal(run("requests.filter(r=>r.path==='/api/pull').at(-1).body.model"),'hf.co/owner/repo:Q4_K_M');
 run("db.settings.autoReview=true;");dom.scenePrompt.value='Continue the story';dom.mode.value='continue';await run('generate(false,1)');
 assert.equal(run('project().draft.review'),'Clarify what Elena decides.','auto review runs with AI02 after narration');
 assert.equal(run('roleModel(2)'),'editor:3b');assert(run('saved.length>0'));
 run("fetch=async(url)=>({ok:true,json:async()=>[{id:'owner/Test-GGUF',downloads:100}],headers:{get:()=>null}})");
 dom.hfSearch.value='test';dom.hfQuant.value='Q4_K_M';await run('searchHF()');
 assert.equal(dom.hfResults.children.length,1);
 assert.equal(run("hfTag('owner/Test-GGUF','Q4_K_M')"),'hf.co/owner/Test-GGUF:Q4_K_M');
 assert(run("requests.filter(r=>r.path==='/api/chat'&&r.body.stream).every(r=>r.body.messages[0].content.includes('Gothic mystery'))"));
 run("newDraft();db=JSON.parse(JSON.stringify(saved.at(-1)));renderAll()");
 assert.equal(dom.genre.value,'Gothic mystery');
 console.log('PASS: genre across streamed prompts, acceptance and simulated reload');
 run("project().genre='Fantasy, mystery';project().wiki=['auto','pin','off'].map((mode,i)=>({id:ID(),title:['Elena','Lore','Secret'][i],type:'History',body:'wikiFact'+i,mode}));project().draft.prompt='Elena';var restored=decodeProject(JSON.parse(JSON.stringify(backup())))");
 assert(run("restored.id!==project().id && restored.genre===project().genre && ['sections','characters','draft','wiki'].every(k=>JSON.stringify(restored[k])===JSON.stringify(project()[k]))"));
 assert(run("context(restored).includes('wikiFact0')&&context(restored).includes('wikiFact1')&&!context(restored).includes('wikiFact2')"));
 assert.throws(()=>run("decodeProject({})"));
 console.log('PASS: JSON round trip, wiki inclusion and exclusion, invalid input');
 run("db.settings.autoCast=false;project().sections=[];renderAll()");
 for(const [chapter,unit,sub] of [['One','chapter',''],['Two','chapter',''],['One','section','Arrival'],['One','section','']]){
 dom.chapterName.value=chapter;dom.unit.value=unit;dom.subtitle.value=sub;dom.draftText.value='Story';await run('accept()');
 }
 assert.equal(run("project().sections.map(s=>s.chapter).join()"),'One,One,One,Two');
 assert.equal(run("project().draft.chapter"),'One');
 assert.equal(run("project().sections[2].subtitle"),'Section 2');
 assert.equal(run("markdown(decodeProject(JSON.parse(JSON.stringify(backup())))).split('#'+'# One').length"),2);
 assert(run("markdown(project()).includes('### Arrival')"));
 run("moveSection(2,1)");assert.equal(run("project().sections[0].chapter"),'Two');
 console.log('PASS: chapter insertion, section numbering, export and group movement');
 run(`var wp=project(),wc=blankCharacter('Claire Blythewood');wp.characters=[wc];wc.locks=['age'];wc.age='21';wc.message='She jokes when worried';var originalApi=api;api=async(path,b)=>path==='/api/chat'?{message:{content:b.model==='narrator:7b'?'She uses dry wit.':JSON.stringify({age:'44',voice:'dry wit',aliases:'CB'})}}:originalApi(path,b)`);
 await run("converse(wc)");
 assert(run("wc.chat[1].content==='She uses dry wit.'&&!wc.voice"));
 await run("converse(wc,'generate')");
 assert(run("wc.chat.length===2&&!wc.voice&&!wc.pending.age&&!castContext(wp).includes('dry wit')"));
 run("applyChanges(wc,wc.pending);recordCast(wp,wp.sections[0],[{name:'CB',state:'worried'}]);recordCast(wp,wp.sections[1],[{name:'Claire',state:'relieved'},{name:'Marcus'}])");
 assert(run("wc.age==='21'&&wp.characters.length===2&&memories(wc,wp.sections).length===2"));
 run("wp.draft.chapter=wp.sections[0].chapter;wp.characters.push(blankCharacter('Claire Mason'));recordCast(wp,wp.sections[2],[{name:'Claire'}])");
 assert(run("wp.sections[2].unresolved.length===1&&castContext(wp).includes('dry wit')&&!castContext(wp).includes('relieved')"));
 assert(run("decodeProject(JSON.parse(JSON.stringify(backup()))).characters[0].chat.length===2"));
 console.log('PASS: workshop chat, pending isolation, lock, alias, ambiguity, chapter cutoff and backup');
 run("wc.message='Give her a quiet voice';var goodApi=api;api=async(path,b)=>b?.format?{message:{content:JSON.stringify({voice:'quiet'})}}:goodApi(path,b)");
 await run("converse(wc,'write')");
 assert(run("wc.voice==='quiet'&&wc.chat.length===4"));
 run("undoProfile(wc);wc.autoFill=true;wc.message='More';api=async(path,b)=>b?.format?{message:{content:'invalid'}}:goodApi(path,b)");
 await run("converse(wc)");
 assert(run("wc.voice==='dry wit'&&wc.chat.length===6"));
 console.log('PASS: direct update, undo, retained conversation after failed extraction');
 run("clearTimeout(saveTimer);clearTimeout(toastTimer);");
 console.log('PASS: v2 migration, distinct roles, AI01 generation, AI02 review/revision, AI02 cast extraction, acceptance, auto-review, local save calls, pull tag normalization, mock catalogue and DOM IDs.');
})().catch(e=>{console.error(e);process.exitCode=1});
