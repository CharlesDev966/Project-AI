/* Project AI: standalone app logic */
(function(){
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const NT_IC={ok:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',err:'<path d="M12 7.5v6M12 17h.01"/>',info:'<path d="M12 11v6M12 7.5h.01"/>',mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'};
function ntBox(){let b=document.getElementById("nts");if(!b){b=document.createElement("div");b.id="nts";b.className="nts";b.setAttribute("aria-live","polite");document.body.appendChild(b)}return b}
function ntKind(m){if(/(not right|cannot|can't|could not|couldn't|failed|invalid|wrong|unavailable|not saved|not deleted|not installed|expired|error|offline|not reachable|not set up|denied|too large|try again|please sign in|sign in to|enter |give |pick |add a|is not)/i.test(m))return"err";if(/(copied|saved|added|deleted|removed|updated|published|started|unlocked|sent|imported|applied|created|approved|welcome|ready|moved|done)/i.test(m))return"ok";return"info"}
const toast=(m,o)=>{o=o||{};m=String(m==null?"":m);if(!m)return;const box=ntBox();[...box.children].forEach(x=>{if(x._m===m)x.remove()});
 const k=o.kind||ntKind(m),d=o.ms||(k==="err"?5200:3400),el=document.createElement("div");el.className="nt "+k;el.setAttribute("role","status");el._m=m;
 el.innerHTML='<span class="ntI"><svg viewBox="0 0 24 24" aria-hidden="true">'+(k==="err"?'<circle cx="12" cy="12" r="0"/>':"")+NT_IC[k]+'</svg></span><span class="ntM"></span><i class="ntB" style="--d:'+d+'ms"></i>';
 el.querySelector(".ntM").textContent=m;const kill=()=>{clearTimeout(el._t);el.classList.add("out");setTimeout(()=>el.remove(),260)};
 el.onclick=kill;box.appendChild(el);while(box.children.length>3)box.firstChild.remove();el._t=setTimeout(kill,d);return el};

(function(){
const E=t=>String(t==null?"":t).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function dlg(o){return new Promise(res=>{
 const old=document.getElementById("dcf");if(old)old.remove();
 const m=String(o.msg||""),danger=o.danger!=null?o.danger:/delete|reject|remove|cannot be undone|replace/i.test(m);
 const lab=o.ok||(/delete/i.test(m)?"Delete":/reject/i.test(m)?"Reject":/remove/i.test(m)?"Remove":/regenerate/i.test(m)?"Regenerate":/move /i.test(m)?"Move":/new project/i.test(m)?"Start new":o.prompt?"OK":"Continue");
 const ttl=o.title||(o.prompt?"Enter a value":danger?"Are you sure?":"Please confirm");
 const ic=danger?'<path d="M12 7.5v6M12 17h.01"/>':o.prompt?'<path d="M4 20h4l10-10-4-4L4 16z"/>':'<path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5M12 17h.01"/>';
 const el=document.createElement("div");el.id="dcf";el.className="dcf";
 el.innerHTML='<div class="dcfC'+(danger?" danger":"")+'" role="alertdialog" aria-modal="true"><div class="dcfI"><svg viewBox="0 0 24 24" aria-hidden="true">'+ic+'</svg></div><h3>'+E(ttl)+'</h3><p>'+E(m).replace(/\n/g,"<br>")+'</p>'+(o.prompt?'<input class="inp" id="dcfIn" autocomplete="off" value="'+E(o.def||"")+'">':"")+'<div class="dcfB"><button type="button" class="btn s" data-n>Cancel</button><button type="button" class="btn p" data-y>'+E(lab)+'</button></div></div>';
 const done=v=>{document.removeEventListener("keydown",kd,true);el.remove();res(v)},val=()=>o.prompt?(el.querySelector("#dcfIn").value):true;
 const kd=e=>{if(e.key==="Escape"){e.stopPropagation();done(o.prompt?null:false)}else if(e.key==="Enter"&&o.prompt){e.preventDefault();done(val())}};
 el.addEventListener("click",e=>{if(e.target===el)done(o.prompt?null:false);else if(e.target.closest("[data-n]"))done(o.prompt?null:false);else if(e.target.closest("[data-y]"))done(val())});
 document.addEventListener("keydown",kd,true);document.body.appendChild(el);const f=el.querySelector("#dcfIn")||el.querySelector("[data-y]");if(f)f.focus()})}
window.dconfirm=(msg,o)=>dlg(Object.assign({msg},o||{}));
})();
const SEM="";

/* ---------- Project AI page ---------- */
/* Parts in the order they appear in the document. "title" and "appx" are built on the device from the study plan (no AI call). */
const PJS=[["title","Cover and preliminary pages"],["abs","Abstract"],["c1","Chapter 1: Introduction"],["c2a","Chapter 2: Conceptual and Theoretical Framework"],["c2b","Chapter 2: Empirical Review and Knowledge Gaps"],["c3","Chapter 3: Methodology"],["c4","Chapter 4: Data Analysis"],["c5","Chapter 5: Summary and Conclusion"],["refs","References"],["appx","Appendix"]],
PJO=PJS.map(x=>x[0]),PJL=Object.fromEntries(PJS),
PJGEN=["c1","c2a","c2b","c3","c4","c5","abs","refs"], /* AI writing order: the abstract and references come last so they describe the finished chapters */
PJSH={title:"Preliminary pages",abs:"Abstract",c1:"Chapter 1",c2a:"Chapter 2, part 1",c2b:"Chapter 2, part 2",c3:"Chapter 3",c4:"Chapter 4",c5:"Chapter 5",refs:"References",appx:"Appendix"},
PJN="Academic integrity note: this is an AI-generated draft to support your own research and writing. Review and fact-check every claim, confirm that every reference really exists, replace the illustrative data with your own findings, rewrite it in your own voice, and follow your department's and supervisor's rules before submitting anything.",
PJK="projectAiProjects",
PJD0=()=>({topic:"",level:"Undergraduate / Bachelor's",field:"Accounting",cite:"APA 7th edition",method:"auto",org:"",population:"",groups:"",details:{name:"",regNo:"",supervisor:"",monthYear:"",faculty:"",university:"",hod:"",examiner:""}});
let PJ={id:null,form:PJD0(),bp:null,parts:{},done:{},bak:{},run:false,ctl:null,err:"",cur:"",fail:null,edit:null,view:"home",tab:"draft",splash:false,sT:0};
const pjHTML=t=>PJDoc.toHTML(PJDoc.parse(PJDoc.clean(t))),
 pjList=()=>{try{return JSON.parse(localStorage.getItem(PJK)||"[]")}catch(e){return []}},
 pjAllDone=()=>PJS.every(x=>PJ.done[x[0]]),pjCount=()=>PJS.filter(x=>PJ.done[x[0]]).length,
 pjWait=ms=>new Promise(r=>setTimeout(r,ms)),
 pjPlain=t=>String(t||"").replace(/\[\[TB[^\]]*\]\][\s\S]*?\[\[\/TB\]\]/g,"").replace(/\[\[(?:CH|CT|H2|H3|H4|LI|BL|EQ|TC|TN|TS|CTR|CTRN|RF|PH|PL|FC)\]\]\s*/g,"").replace(/\[\[(?:PB|SP|SEC \w+|TOC|LOF|LOT|LOA)\]\]/g,"").replace(/\*\*|__/g,"");
function pjSave(){if(!PJ.id)return;const parts=Object.fromEntries(Object.entries(PJ.parts).filter(([k])=>PJ.done[k]));if(!Object.keys(parts).length)return;
 const l=pjList().filter(p=>p.id!==PJ.id);l.unshift({id:PJ.id,form:PJ.form,bp:PJ.bp,parts,done:{...PJ.done},t:Date.now()});
 try{localStorage.setItem(PJK,JSON.stringify(l.slice(0,6)))}catch(e){toast("Could not save on this device: storage is full.")}}
function pjTitleOf(p){if(p.bp&&p.bp.title)return p.bp.title;const t=(p.parts&&p.parts.title||"").split("\n").map(x=>x.replace(/\[\[[A-Z0-9]+\]\]|[#*_]/g,"").trim()).find(Boolean);return t||p.form.topic}
/* text of the chapters written so far, without tables, so the writer stays consistent without wasting its allowance */
function pjPrior(id){const s=PJO.filter(k=>k!==id&&!["title","abs","appx","refs"].includes(k)&&PJ.done[k]).map(k=>pjPlain(PJ.parts[k])).join("\n\n"),cap=(id==="refs"||id==="abs")?14000:9000;return s.length>cap?s.slice(0,Math.floor(cap*.35))+"\n[...]\n"+s.slice(-Math.floor(cap*.65)):s}
/* every "Author (Year)" or "(Author, Year)" citation in the text, so the reference list matches the chapters */
function pjCites(){const t=PJO.filter(k=>PJ.done[k]&&!["title","appx","refs"].includes(k)).map(k=>PJ.parts[k]).join("\n"),set=new Set(),nm="[A-Z][A-Za-z\u2019'\\-]+",au=nm+"(?:(?:,| and| &) "+nm+")*(?: et al\\.)?",add=(a,y)=>{y=+y;if(y>=1900&&y<=2025)set.add(a.replace(/\s+/g," ").trim()+" ("+y+")")};
 for(const m of t.matchAll(new RegExp("("+au+")\\s*\\((\\d{4})\\)","g")))add(m[1],m[2]);
 for(const m of t.matchAll(new RegExp("\\(("+au+"),? (\\d{4})\\)","g")))add(m[1],m[2]);
 return [...set].filter(x=>x.length<80).slice(0,90)}
function pjReadForm(){const g=id=>{const e=document.getElementById(id);return e?e.value:null},f=PJ.form;let v;
 if((v=g("pjT"))!==null)f.topic=v;if((v=g("pjF"))!==null)f.field=v;if((v=g("pjC"))!==null)f.cite=v;if((v=g("pjOrg"))!==null)f.org=v;if((v=g("pjPop"))!==null)f.population=v.replace(/\D/g,"");if((v=g("pjGrp2"))!==null)f.groups=v;
 const d=f.details=f.details||{};[["pjDn","name"],["pjDr","regNo"],["pjDs","supervisor"],["pjDm","monthYear"],["pjDf","faculty"],["pjDu","university"],["pjDh","hod"],["pjDx","examiner"]].forEach(([i,k])=>{const x=g(i);if(x!==null)d[k]=x})}
const pjFormOut=()=>{const f=PJ.form;return{topic:f.topic,level:f.level,field:f.field,cite:f.cite,population:f.population,details:f.details}};
/* local, no-AI parts built from the plan */
function pjLocal(){const S=PJStudy.buildStudy(PJ.bp,{population:PJ.form.population});PJ.parts.title=PJStudy.titlePage(PJ.bp,PJ.form);PJ.done.title=1;PJ.parts.appx=PJStudy.appendix(PJ.bp,S,PJ.form);PJ.done.appx=1}

/* ---------- Project Topic Generator ---------- */
const TGK="projectAiTopics";
let TG={form:{field:"Accounting",interest:"",scope:"",level:"Undergraduate / Bachelor's",method:"Any"},list:[],busy:false,err:""};
try{const s=JSON.parse(localStorage.getItem(TGK)||"null");if(s&&Array.isArray(s.list)){TG.form={...TG.form,...(s.form||{})};TG.list=s.list}}catch(e){}
const tgSave=()=>{try{localStorage.setItem(TGK,JSON.stringify({form:TG.form,list:TG.list}))}catch(e){}};
function tgRead(){const g=id=>{const e=document.getElementById(id);return e?e.value.trim():null};
 const f=g("tgF"),i=g("tgI"),s=g("tgS"),l=g("tgL"),m=g("tgM");
 if(f!==null)TG.form={...TG.form,field:f,interest:i,scope:s,level:l,method:m}}
function tgView(){const f=TG.form,opt=(a,v)=>a.map(x=>`<option ${x===v?"selected":""}>${esc(x)}</option>`).join("");
 const res=TG.busy?[0,1,2].map(()=>'<div class="tgSk"><i style="width:38%"></i><i></i><i style="width:88%"></i><i style="width:60%"></i></div>').join(""):
  TG.list.length?TG.list.map((t,i)=>`<article class="tgCard" style="animation-delay:${i*70}ms"><div class="tgN">${String(i+1).padStart(2,"0")}</div><div><h3>${esc(t.title)}</h3><p class="tgAngle">${esc(t.angle)}</p><dl class="tgMeta"><div><dt>Method</dt><dd>${esc(t.method)}</dd></div><div><dt>Data</dt><dd>${esc(t.data)}</dd></div></dl><div class="tgFoot"><span class="tgChip ${esc(t.difficulty)}">${esc(t.difficulty)}</span><span class="tgAct"><button class="pjT" data-tgcp="${i}">Copy</button><button class="btn p" data-tguse="${i}">Use this topic</button></span></div></div></article>`).join(""):
  '<div class="tgEmpty"><b>Your topics will appear here</b>Enter your field and an interest or two, then tap Generate. You get six topics with a research angle, method and data source for each.</div>';
 return `<div class="pjSetup tg"><div><span class="pjBadge"><i></i>Topic generator</span><h1>Find a topic worth writing.</h1><p class="pjLead">Get researchable project topics shaped for a Nigerian university, each with a clear angle, a method and a realistic data source.</p>
 <div class="pjCard"><label>Field or department<input class="inp" id="tgF" maxlength="100" value="${esc(f.field)}" placeholder="e.g. Law, Nursing, Computer Science, Accounting"></label>
 <label><span>What interests you? <span class="note">Optional</span></span><input class="inp" id="tgI" maxlength="120" value="${esc(f.interest)}" placeholder="e.g. taxation, SMEs, fintech, fraud, public sector"></label>
 <label><span>Place or sector <span class="note">Optional</span></span><input class="inp" id="tgS" maxlength="100" value="${esc(f.scope)}" placeholder="e.g. Akwa Ibom State, Nigerian banks, manufacturing"></label>
 <div class="pjTwo"><label>Level<select class="inp" id="tgL">${opt(["High School","Undergraduate / Bachelor's","Master's"],f.level)}</select></label><label>Approach<select class="inp" id="tgM">${opt(["Any","Quantitative","Qualitative","Mixed"],f.method)}</select></label></div>
 <p class="note" style="color:var(--r)">${esc(TG.err||"")}</p><button class="btn p" id="tgGo" style="height:52px;font-size:17px" ${TG.busy?"disabled":""}>${TG.busy?"Finding topics...":(TG.list.length?"Generate new topics":"Generate topics")}</button>
 <p class="note">Each generation uses a small part of your daily allowance. Topics are ideas to discuss with your supervisor, not approved titles.</p></div></div>
 <div class="tgRes"><div class="tgHd"><h3>${TG.list.length&&!TG.busy?"Suggested topics":"Ideas"}</h3>${TG.list.length&&!TG.busy?`<span class="note">${TG.list.length} topics</span>`:""}</div>${res}</div></div>`}
async function tgGen(){if(TG.busy)return;tgRead();if(TG.form.field.length<3){TG.err="Enter your field of study.";return pjRender()}
 TG.busy=true;TG.err="";pjRender();const tok="ok";
 try{const r=await fetch("/api/project",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({mode:"topics",form:TG.form})});
  if(!r.ok){let m="";try{m=(await r.json()).error}catch(e){}throw new Error(m||"The assistant is unavailable right now (error "+r.status+"). Please try again shortly.")}
  const d=await r.json();if(!d.topics||!d.topics.length)throw new Error("No topics came back. Tap Generate again.");TG.list=d.topics;tgSave()}
 catch(e){TG.err=e.message||"Something went wrong."}
 TG.busy=false;if($("#pjp").classList.contains("show")&&PJ.tab==="topics")pjRender()}
function pjTabs(){return `<div class="pjTabs" role="tablist"><button class="pjTab ${PJ.tab==="topics"?"":"on"}" role="tab" data-tab="draft">Draft writer</button><button class="pjTab ${PJ.tab==="topics"?"on":""}" role="tab" data-tab="topics">Topic generator</button></div>`}
$("#pjp").addEventListener("click",e=>{const t=e.target,c=s=>t.closest(s);let b;
 if(b=c("[data-tab]")){const to=b.dataset.tab;if(to===PJ.tab)return;pjReadForm();tgRead();PJ.tab=to;pjRender();return}
 if(c("#pjToTopics")){pjReadForm();PJ.tab="topics";pjRender();return}
 if(c("#tgGo"))return void tgGen();
 if(b=c("[data-tgcp]")){const x=TG.list[+b.dataset.tgcp];if(x&&navigator.clipboard)navigator.clipboard.writeText(x.title).then(()=>toast("Topic copied."),()=>toast("Could not copy."));return}
 if(b=c("[data-tguse]")){const x=TG.list[+b.dataset.tguse];if(!x)return;if(PJ.run)return toast("Wait for your current draft to finish first.");tgRead();
  PJ.form={...PJ.form,topic:x.title,field:TG.form.field||PJ.form.field,level:TG.form.level};PJ.tab="draft";PJ.view="setup";PJ.err="";pjRender();toast("Topic added. Review the details and generate your draft.");return}});

function pjOpen(){if(PJ.run){PJ.view="work"}else{PJ.view="home";PJ.splash=true}pjRender()}
function pjClose(){clearTimeout(PJ.sT);PJ.view="home";pjRender()}
function pjStatText(){if(PJ.run)return PJ.cur==="plan"?"Planning your study":"Writing "+(PJSH[PJ.cur]||"")+", "+pjCount()+" of "+PJS.length+" done";if(pjAllDone())return"Draft complete and saved on this device";return PJ.err?"":"Paused, "+pjCount()+" of "+PJS.length+" done"}
function pjStat(){const s=$("#pjStat");if(s)s.textContent=pjStatText();const b=$("#pjBar");if(b)b.style.width=(pjCount()/PJS.length*100)+"%";if(window.PJKin)PJKin.sync(pjKinInfo())}
/* everything the Kin stage shows, worked out from the draft state */
function pjKinInfo(){const total=PJS.length,n=pjCount(),run=PJ.run,cur=PJ.cur,all=pjAllDone(),has=Object.keys(PJ.parts).length>0,f=PJ.form||{};
 let state="pause",small,big,msg;
 if(run&&cur==="plan"){state="run";small="Planning your study";big="The plan";msg="Fixing the variables, objectives, questions and hypotheses once, so every chapter and the questionnaire agree."}
 else if(run){state="run";small="Writing now";big=PJSH[cur]||"Your draft";msg="Keep this screen open. Each section takes a short while and appears below as it is written."}
 else if(all){state="done";small="Your draft is";big="Complete";msg="Edit or regenerate any section below, then download it as a real Word file."}
 else if(PJ.err){state="err";small="Stopped at";big=n+" of "+total;msg=PJ.err}
 else if(!has){state="pause";small="Getting ready";big="Your draft";msg="Tap Continue to start writing."}
 else{state="pause";small="Paused at";big=n+" of "+total;msg="Tap Continue to write the remaining sections."}
 let fi=run&&cur&&PJO.indexOf(cur)>=0?PJO.indexOf(cur):PJO.findIndex(k=>!PJ.done[k]);if(fi<0)fi=PJO.length-1;
 const st=Math.min(Math.max(fi-1,0),Math.max(PJO.length-3,0)),chips=PJO.slice(st,st+3).map(id=>({t:PJSH[id],s:pjSt(id)}));
 const lv=(f.level||"").split(" / ").pop(),mt=PJ.bp?(PJ.bp.design==="expost"?"Ex post facto":"Questionnaire"):({survey:"Questionnaire",expost:"Ex post facto"}[f.method]||"Method: auto");
 const pillMap={run:cur==="plan"?"Project AI is planning":"Project AI is writing",done:"Draft complete",err:"Project AI stopped",pause:"Project AI is paused"};
 return{state,cur:run?cur:"",small,big,msg,n,total,run,has,chips,steps:PJO.map(id=>({id,t:PJSH[id],s:pjSt(id)})),pill:pillMap[state],
  canCont:!run&&!all,hasPlan:!!PJ.bp,pills:[lv||"Project",mt],topic:(f.topic||"").trim()}}
function pjSt(id){return PJ.done[id]?"done":(PJ.run&&PJ.cur===id?"run":(PJ.fail===id?"err":"wait"))}
const pjLocalPart=id=>id==="title"||id==="appx";
function pjSecHTML(id){const st=pjSt(id),has=!!PJ.parts[id],ed=PJ.edit===id;
 const tools=PJ.done[id]&&!ed?`<button class="pjT" data-re="${id}">${pjLocalPart(id)?"Rebuild":"Regenerate"}</button><button class="pjT" data-ed="${id}">Edit</button>`:(st==="run"?'<span class="pjSp" role="status" aria-label="Writing"></span>':"");
 const body=ed?`<p class="note" style="font-family:var(--b)">Lines that begin with [[ ]] are formatting codes for headings, lists and tables. Change the words and keep the codes.</p><textarea class="inp pjTa" id="pjTa" spellcheck="true">${esc(PJ.parts[id]||"")}</textarea><div style="display:flex;gap:8px;margin-top:10px"><button class="btn p" data-sv="${id}" style="height:40px">Save</button><button class="btn s" data-cn style="height:40px">Cancel</button></div>`
  :has?`<div class="dp" id="pjb-${id}">${pjHTML(PJ.parts[id])}</div>`:(`<div class="pjSk ${st==="run"?"run":""}"><i></i><i style="width:92%"></i><i style="width:97%"></i><i style="width:60%"></i></div>`);
 return `<section class="pjS" id="pjs-${id}"><div class="pjSh"><span class="pjD ${st}"></span>${esc(PJL[id])}<span class="pjSt">${tools}</span></div>${body}</section>`}
function pjSec(id){const el=document.getElementById("pjs-"+id);if(el)el.outerHTML=pjSecHTML(id);const r=document.querySelector(`[data-go="${id}"]`);if(r){r.className="pjRi "+pjSt(id);const d=r.querySelector(".pjD");if(d)d.className="pjD "+pjSt(id)}pjStat()}
let pjRaf={};function pjPaint(id){if(pjRaf[id])return;pjRaf[id]=requestAnimationFrame(()=>{pjRaf[id]=0;const b=document.getElementById("pjb-"+id);if(b)b.innerHTML=pjHTML(PJ.parts[id]||"");else pjSec(id)})}

/* the Tailwind home screen (template in the page) with the 3 second splash in front of it */
function pjHomeHTML(splash){const t=$("#pjHomeTpl");if(!t)return"";const d=document.createElement("div");d.innerHTML=t.innerHTML;
 if(!splash){const s=d.querySelector("#pjSplash");if(s)s.remove()}
 if(pjList().length||Object.keys(PJ.parts).length){const c=d.querySelector('[data-pj="continue"]');if(c)c.classList.remove("tw-hidden")}
 return d.innerHTML}
function pjRender(){const p=$("#pjp"),keep=p.querySelector(".pjMain"),vk=PJ.view+"|"+PJ.tab,sy=keep&&p.dataset.vk===vk?keep.scrollTop:0;p.dataset.vk=vk;clearTimeout(PJ.sT);
 if(PJ.view==="home"){p.classList.add("home");p.innerHTML='<div class="pjMain pjHomeMain">'+pjHomeHTML(PJ.splash)+"</div>";
  const sp=$("#pjSplash"),hm=$("#pjHomeIn");
  if(PJ.splash&&sp&&hm)PJ.sT=setTimeout(()=>{const s=$("#pjSplash");if(s)s.remove();const h=$("#pjHomeIn");if(h)h.dataset.ready="true"},3000);   /* exactly 3 seconds, then the home page is revealed */
  else if(hm)hm.dataset.ready="true";
  PJ.splash=false;return}
 p.classList.remove("home");
 const work=PJ.view==="work",top=`<div class="pjTop"><button class="ib" id="pjBack" aria-label="${work?"Close":"Back"}">←</button><b>Project AI</b><span class="note pjStat" id="pjStat">${work?esc(pjStatText()):""}</span>${work?"":pjTabs()}${work?"":'<button class="btn s" data-acct="account" style="margin-left:auto">Account</button>'}${work?`<span class="pjAct">${PJ.run?'<button class="btn s" id="pjStop">Stop</button>':(!pjAllDone()&&Object.keys(PJ.parts).length?'<button class="btn p" id="pjCont">Continue</button>':"")}<button class="btn s" id="pjCopy">Copy</button><button class="btn p" id="pjDoc">Word file</button>${PJ.run?"":'<button class="btn s" id="pjNew">New</button>'}</span>`:""}</div>${work?'<div class="pjBarW"><i id="pjBar" style="width:'+(pjCount()/PJS.length*100)+'%"></i></div>':""}`;
 p.innerHTML=top+`<div class="pjMain">${work?pjWork():(PJ.tab==="topics"?tgView():pjSetup())}</div>`;const m=p.querySelector(".pjMain");if(m)m.scrollTop=sy;if(window.PJKin)PJKin.mount()}
function pjSetup(){const f=PJ.form,d=f.details||{},l=pjList(),opt=(a,v)=>a.map(x=>`<option ${x==v?"selected":""}>${x}</option>`).join(""),inp=(id,v,ph,ml)=>`<input class="inp" id="${id}" maxlength="${ml||80}" placeholder="${ph}" value="${esc(v||"")}">`;
 return `<div class="kinWork">${PJKin.setupStage({topic:f.topic,level:f.level,method:f.method})}</div>
 <div class="pjSetup kinSetup"><div><div class="pjCard"><div class="pjLb">More details</div>
 <label>Field of study<input class="inp" id="pjF" maxlength="100" value="${esc(f.field)}"></label>
 <label>Case study organisation <span class="note">(optional)</span>${inp("pjOrg",f.org,"e.g. AIT Port Harcourt",80)}</label>
 <div class="pjRow2"><label>Population size <span class="note">(optional)</span><input class="inp" id="pjPop" inputmode="numeric" maxlength="3" placeholder="e.g. 65" value="${esc(f.population||"")}"></label><label>Citation style<select class="inp" id="pjC">${opt(["APA 7th edition","Harvard","MLA","Chicago","IEEE"],f.cite)}</select></label></div>
 <p class="note" style="margin-top:-6px">Questionnaire: the staff or respondents you can reach. Ex post facto: the number of firms you will study. Leave blank and the writer picks a sensible size.</p>
 <label>Respondent groups <span class="note">(optional, questionnaire only, up to three, separated by commas)</span>${inp("pjGrp2",f.groups,"e.g. Accounts, Administration, Programmes",140)}</label>
 <details class="pjDet"${d.name||d.regNo||d.supervisor?" open":""}><summary>Cover and title page details (optional)</summary><div class="pjRow2"><label>Your full name${inp("pjDn",d.name,"",80)}</label><label>Registration number${inp("pjDr",d.regNo,"",30)}</label></div><div class="pjRow2"><label>Supervisor${inp("pjDs",d.supervisor,"",80)}</label><label>Month and year${inp("pjDm",d.monthYear,"e.g. October 2026",30)}</label></div><div class="pjRow2"><label>Head of Department${inp("pjDh",d.hod,"",80)}</label><label>External examiner <span class="note">(optional)</span>${inp("pjDx",d.examiner,"",80)}</label></div><div class="pjRow2"><label>Faculty${inp("pjDf",d.faculty,"e.g. Faculty of Management Sciences",80)}</label><label>University${inp("pjDu",d.university,"e.g. University of Uyo",80)}</label></div></details>
 <p class="note" id="pjE" style="color:var(--r)">${esc(PJ.err||"")}</p><button class="btn p" id="pjGo" style="height:52px;font-size:17px;margin-top:12px">Generate draft</button>
 <p class="note">A full draft takes about 9 requests from your daily allowance (one to plan the study and eight to write it). Do not type personal details in the topic.</p></div></div>
 <aside><div class="pjSide"><h3>A draft is a starting point</h3><p>The tables of results use illustrative sample data and say so. Replace them with your own field results, check every reference, and write it up in your own words before you submit anything.</p></div>
 ${l.length?`<div class="pjSide"><h3>Your projects</h3>${l.map(p=>`<div class="pjPr"><div style="min-width:0;flex:1"><div class="pjPt">${esc(pjTitleOf(p))}</div><div class="note">${Object.keys(p.done||{}).length} of ${PJS.length} sections, ${new Date(p.t).toLocaleDateString(undefined,{day:"numeric",month:"short"})}</div></div><button class="btn s" style="height:36px" data-open="${esc(p.id)}">Open</button><button class="btn s dng" style="height:36px" data-delp="${esc(p.id)}" aria-label="Delete project">Delete</button></div>`).join("")}</div>`:""}</aside></div>`}
function pjPlanCard(){const b=PJ.bp;if(!b)return"";let S;try{S=PJStudy.buildStudy(b,{population:PJ.form.population})}catch(e){return""}
 const post=b.design==="expost",rows=[["Title",b.title],["Method",post?"Ex post facto, using annual report data and regression":"Descriptive survey with a structured questionnaire"],["Dependent variable",b.dv.name+" ("+b.dv.abbr+")"],["Independent variables",b.ivs.map(v=>v.name+" ("+v.abbr+")").join("; ")],
  post?["Data","Panel of "+S.k+" firms over "+S.T+" years ("+S.start+" to "+S.end+"), "+S.N+" observations"]:["Sampling","Population "+S.N+", sample "+S.n+" (Taro Yamane, 5%), "+S.R+" usable questionnaires"],["Hypotheses",b.ivs.length+" null hypotheses, one per independent variable"]];
 return `<details class="pjPlan"${PJ.run?" open":""}><summary>Study plan <span class="note">Figures in the tables are illustrative sample data</span></summary><dl>${rows.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl></details>`}
function pjWork(){return `<div class="pjWork kinWork">${PJKin.workStage(pjKinInfo())}
 <div class="pjCol">${PJ.err&&!PJ.run?`<div class="pjErr"><span>${esc(PJ.err)}</span><button class="btn s" id="pjRetry" style="height:38px">Try again</button></div>`:""}${pjPlanCard()}<article class="pjPaper">${PJO.map(pjSecHTML).join("")}${pjAllDone()?`<p class="note" style="font-family:var(--b)">${esc(PJN)}</p>`:""}</article></div></div>`}

/* sign-in is handled by pj-account.js; no session means the sign-in box opens and the run stops */
const pjTok=async()=>{if(!window.PJAcct)return "ok";const t=await PJAcct.token();if(!t){PJ.run=false;pjRender()}return t};
const pjHead=tok=>({"content-type":"application/json",authorization:"Bearer "+tok});
async function pjErrMsg(r){let m="";try{m=(await r.json()).error}catch(e){}if(r.status===402&&window.PJAcct)setTimeout(()=>PJAcct.openPay(),60);if(r.status===401&&window.PJAcct)setTimeout(()=>PJAcct.openAccount(),60);if(!m&&r.status===404)m="The /api/project endpoint was not found. Deploy the api folder with the site.";return m||"The assistant is unavailable right now (error "+r.status+"). Please try again shortly."}
/* step 1: the study plan (variables, objectives, questions, hypotheses, questionnaire items), made once */
async function pjPlan(tok){PJ.cur="plan";PJ.fail=null;PJ.err="";pjStat();PJ.ctl=new AbortController();
 try{const f=PJ.form,r=await fetch("/api/project",{method:"POST",signal:PJ.ctl.signal,headers:pjHead(tok),body:JSON.stringify({mode:"blueprint",form:{topic:f.topic,level:f.level,field:f.field,method:f.method,org:f.org,groups:f.groups,population:f.population}})});
  if(!r.ok)throw new Error(await pjErrMsg(r));const d=await r.json();if(!d.bp)throw new Error("The assistant returned an incomplete plan. Tap Try again.");
  PJ.bp=d.bp;pjLocal();pjSave();pjRender();return true}
 catch(e){PJ.fail="plan";PJ.err=e.name==="AbortError"?"Stopped. Tap Continue to resume.":(e.message||"Something went wrong.");return false}}
async function pjGen(id,tok){const had=!!PJ.done[id],old=PJ.parts[id];PJ.cur=id;PJ.fail=null;PJ.err="";PJ.done[id]=0;PJ.parts[id]="";PJ.edit=null;pjSec(id);PJ.ctl=new AbortController();
 /* the Kin stage at the top shows what is being written, so the page no longer jumps down to each section */
 try{const r=await fetch("/api/project",{method:"POST",signal:PJ.ctl.signal,headers:pjHead(tok),body:JSON.stringify({section:id,form:pjFormOut(),bp:PJ.bp,prior:pjPrior(id),cites:id==="refs"?pjCites():[]})});
  if(!r.ok)throw new Error(await pjErrMsg(r));
  const rd=r.body.getReader(),dc=new TextDecoder();let acc="";
  for(;;){const {done,value}=await rd.read();if(done)break;acc+=dc.decode(value,{stream:true});PJ.parts[id]=PJDoc.clean(acc.replace(/\[\[ERROR\]\]\s*$/,""));pjPaint(id)}
  if(/\[\[ERROR\]\]\s*$/.test(acc))throw new Error("The connection was interrupted. Tap Try again to continue.");
  if(acc.trim().length<20)throw new Error("The assistant returned nothing. Tap Try again.");
  PJ.parts[id]=PJDoc.clean(acc);PJ.done[id]=1;pjSave();pjSec(id);return true}
 catch(e){if(had){PJ.parts[id]=old;PJ.done[id]=1}else delete PJ.parts[id];PJ.fail=id;PJ.err=e.name==="AbortError"?"Stopped. Tap Continue to resume.":(e.message||"Something went wrong.");return false}}
async function pjRun(){if(PJ.run)return;PJ.run=true;PJ.err="";const tok=await pjTok();if(!tok)return;pjRender();
 if(!PJ.bp){if(!await pjPlan(tok)){PJ.run=false;pjRender();return}await pjWait(3500)}
 for(const id of PJGEN){if(PJ.done[id])continue;if(!await pjGen(id,tok)){PJ.run=false;pjRender();return}await pjWait(6500)}
 PJ.run=false;PJ.cur="";pjRender();if(!$("#pjp").classList.contains("show"))toast("Your project draft is ready. Open Project AI to view it.")}
async function pjRegen(id){if(PJ.run)return toast("Wait for the draft to finish, or tap Stop first.");
 if(pjLocalPart(id)){if(!PJ.bp)return;pjLocal();pjSave();pjRender();toast((id==="title"?"Title page":"Appendix")+" rebuilt.");return}
 PJ.run=true;const tok=await pjTok();if(!tok)return;pjStat();const ok=await pjGen(id,tok);PJ.run=false;PJ.cur="";if(!ok)toast(PJ.err);pjRender()}
/* the whole document as markup, in the order of a printed project */
function pjMarkup(){const o=[],strip=(t,w)=>t.replace(new RegExp("^\\s*(?:\\[\\[(?:CT|PH)\\]\\]|#+)?\\s*"+w+"\\s*\\n+","i"),"");
 PJO.forEach(k=>{if(!PJ.parts[k])return;let t=PJDoc.clean(PJ.parts[k]).trim();
  if(k==="abs"){o.push("[[PH]] ABSTRACT",strip(t,"ABSTRACT"),"[[PB]]","[[PH]] TABLE OF CONTENTS","[[TOC]]","[[PH]] LIST OF FIGURES","[[LOF]]","[[PH]] LIST OF TABLES","[[LOT]]","[[PH]] LIST OF APPENDICES","[[LOA]]","[[SEC roman]]")}
  else if(k==="refs"){o.push("[[PH]] REFERENCES",strip(t,"REFERENCES"))}
  else o.push(t)});
 o.push("[[SP]]","[[TS]] "+PJN);return o.join("\n\n")}
function pjDoc(){if(!PJ.parts.c1&&!PJ.parts.title)return toast("Nothing to download yet.");if(window.PJAcct&&!PJAcct.paid()){toast("The Word file is part of the paid plan.");return PJAcct.openPay()}
 const blob=PJDoc.toDocx(PJDoc.parse(pjMarkup()),{title:(PJ.bp&&PJ.bp.title)||PJ.form.topic}),a=document.createElement("a");
 a.href=URL.createObjectURL(blob);a.download="project-draft.docx";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5e3);
 toast("Word file downloaded. Replace the illustrative data and check every reference before you submit.")}
document.addEventListener("pj-access",()=>{if(PJ.bp&&!PJ.run&&PJ.view==="work"&&!pjAllDone())pjRun()});
$("#pjp").addEventListener("click",async e=>{const t=e.target,c=s=>t.closest(s);let b;
 if(b=c("[data-pj]")){const a=b.dataset.pj;
  if(a==="back")return pjClose();
  if(a==="start"){PJ.tab="draft";PJ.view=PJ.run?"work":"setup";return pjRender()}
  if(a==="topics"){PJ.tab="topics";PJ.view="setup";return pjRender()}
  if(a==="continue"){if(!Object.keys(PJ.parts).length){const p=pjList()[0];if(p){PJ.id=p.id;PJ.form={...PJD0(),...p.form,details:{...PJD0().details,...(p.form.details||{})}};PJ.bp=p.bp||null;PJ.parts={...p.parts};PJ.done={...(p.done||{})};if(PJ.parts.c2&&!PJ.parts.c2a){PJ.parts.c2a=PJ.parts.c2;PJ.done.c2a=PJ.done.c2;delete PJ.parts.c2;delete PJ.done.c2}}}PJ.view=Object.keys(PJ.parts).length?"work":"setup";return pjRender()}}
 if(b=c("[data-pj-scroll]")){const el=document.getElementById({how:"pjHow",pricing:"pjPricing"}[b.dataset.pjScroll]||"pjFeatures");if(el)el.scrollIntoView({behavior:"smooth",block:"start"});return}
 if(c("#pjBack")){if(PJ.view==="setup"){pjReadForm();PJ.view="home";return pjRender()}return pjClose()}
 if(c("#pjStop")){PJ.ctl&&PJ.ctl.abort();return}
 if(c("#pjCont")||c("#pjRetry"))return pjRun();
 if(c("#pjCopy")){const x=PJDoc.toText(PJDoc.parse(pjMarkup()));return void(navigator.clipboard?navigator.clipboard.writeText(x).then(()=>toast("Copied."),()=>toast("Could not copy. Use the Word file instead.")):toast("Could not copy. Use the Word file instead."))}
 if(c("#pjDoc"))return pjDoc();
 if(c("#pjNew")){if(await dconfirm("Start a new project? This draft stays saved in Your projects.")){PJ.id=null;PJ.bp=null;PJ.parts={};PJ.done={};PJ.err="";PJ.fail=null;PJ.edit=null;PJ.form=PJD0();PJ.view="setup";PJ.tab="draft";pjRender()}return}
 if(c("#pjGo")){pjReadForm();const f=PJ.form,tp=(f.topic||"").trim();if(tp.length<8){$("#pjE").textContent="Describe your topic in a sentence.";return}
  f.topic=tp;f.field=(f.field||"").trim()||"Accounting";const n=parseInt(f.population,10);if(f.population&&!(n>=5&&n<=600)){$("#pjE").textContent="Population size should be a number between 5 and 600, or leave it blank.";return}
  PJ.id="p"+Date.now();PJ.bp=null;PJ.parts={};PJ.done={};PJ.bak={};PJ.err="";PJ.fail=null;PJ.view="work";pjRun();return}
 if(b=c("[data-lv]")){PJ.form.level=b.dataset.lv;$$("#pjLv .pjOpt").forEach(x=>x.classList.toggle("on",x===b));return}
 if(b=c("[data-mt]")){PJ.form.method=b.dataset.mt;$$("#pjMt .pjOpt").forEach(x=>x.classList.toggle("on",x===b));return}
 if(b=c("[data-open]")){const p=pjList().find(x=>x.id===b.dataset.open);if(p){PJ.id=p.id;PJ.form={...PJD0(),...p.form,details:{...PJD0().details,...(p.form.details||{})}};PJ.bp=p.bp||null;PJ.parts={...p.parts};PJ.done={...(p.done||{})};
   if(PJ.parts.c2&&!PJ.parts.c2a){PJ.parts.c2a=PJ.parts.c2;PJ.done.c2a=PJ.done.c2;delete PJ.parts.c2;delete PJ.done.c2}   /* drafts saved by the older writer */
   PJ.err="";PJ.fail=null;PJ.view="work";pjRender()}return}
 if(b=c("[data-delp]")){if(await dconfirm("Delete this saved project from this device?")){try{localStorage.setItem(PJK,JSON.stringify(pjList().filter(p=>p.id!==b.dataset.delp)))}catch(e){}pjRender()}return}
 if(b=c("[data-go]")){const el=document.getElementById("pjs-"+b.dataset.go);if(el)el.scrollIntoView({behavior:"smooth",block:"start"});return}
 if(b=c("[data-re]")){const id=b.dataset.re;if(pjLocalPart(id)||await dconfirm("Regenerate this section? The current text will be replaced.\nThis uses part of your daily allowance."))pjRegen(id);return}
 if(b=c("[data-ed]")){PJ.edit=b.dataset.ed;pjSec(PJ.edit);const ta=$("#pjTa");if(ta){ta.style.height=Math.min(ta.scrollHeight+4,560)+"px";ta.focus()}return}
 if(b=c("[data-sv]")){const id=b.dataset.sv,v=($("#pjTa").value||"").trim();if(v){PJ.parts[id]=v;pjSave()}PJ.edit=null;pjSec(id);return}
 if(c("[data-cn]")){const id=PJ.edit;PJ.edit=null;if(id)pjSec(id);return}});
pjOpen();
})();
