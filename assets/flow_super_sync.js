// Additive Flow HUD and direct action layer. Existing agent handlers remain untouched.
(() => {
  if (globalThis.__FLOW_SUPER_SYNC_LOADED__ === '6.2.4' && window.FlowSuperSync) return;
  if (typeof globalThis.__FLOW_SUPER_SYNC_UNLOAD__ === 'function') globalThis.__FLOW_SUPER_SYNC_UNLOAD__();
  if (globalThis.__FLOW_GOD_EYE_OBSERVER__) try { globalThis.__FLOW_GOD_EYE_OBSERVER__.disconnect(); } catch {}
  if (globalThis.__FLOW_GOD_EYE_INTERVAL__) clearInterval(globalThis.__FLOW_GOD_EYE_INTERVAL__);
  globalThis.__FLOW_SUPER_SYNC_LOADED__ = '6.2.4';
  const hub = 'http://127.0.0.1:17841';
  const targetRegistry = new Map();
  let previousMatrix = null;
  let latestGodEyeReport = '';
  const wiretap = {lastApiEvent:'NO_NETWORK_EVENT',lastPolicyCode:'NONE',lastEventUtc:''};
  const onNetworkMessage=event=>{
    if(event.source!==window||event.origin!==location.origin||event.data?.source!=='flow-god-eye-network-v6') return;
    const data=event.data;
    if(!Number.isInteger(data.status)||!/^([A-Z_]+)$/.test(data.code||'')) return;
    wiretap.lastApiEvent=data.status>=400?`HTTP_${data.status}_ERROR`:data.code==='NONE'?'API_OK':data.code;
    wiretap.lastPolicyCode=data.code;
    wiretap.lastEventUtc=data.eventUtc;
    schedulePublish();
  };
  window.addEventListener('message',onNetworkMessage);
  function visiblyRendered(el,minW=14,minH=14) {
    if(!el?.getBoundingClientRect) return false;
    const st=getComputedStyle(el),r=el.getBoundingClientRect();
    return st.display!=='none' && st.visibility!=='hidden' && Number(st.opacity)!==0 && r.width>=minW && r.height>=minH;
  }
  function mediaDna(el) {
    const r=el.getBoundingClientRect(),w=el.naturalWidth||el.videoWidth||r.width,h=el.naturalHeight||el.videoHeight||r.height;
    const ratio=h ? w/h>1.2?'16:9':w/h<.85?'9:16':'1:1' : 'UNK';
    try {
      const c=document.createElement('canvas');c.width=c.height=8;
      const ctx=c.getContext('2d');ctx.drawImage(el,0,0,8,8);
      const data=ctx.getImageData(0,0,8,8).data;let lum=0;
      for(let i=0;i<data.length;i+=4) lum+=.299*data[i]+.587*data[i+1]+.114*data[i+2];
      lum=Math.round(lum/64);return `${ratio}|${lum<25?'DARK':lum>215?'BRIGHT':'BALANCED'}(L:${lum})`;
    } catch {return `${ratio}|READY`;}
  }
  function detectAllCenterGridCards() {
    const close=findAgentDrawerCloseButton();
    const drawerLeft=close ? innerWidth*.62 : innerWidth;
    const seen=new Set(),found=[];
    for(const media of document.querySelectorAll('video,img')) {
      if(!visiblyRendered(media,65,65)) continue;
      const mr=media.getBoundingClientRect();
      if(mr.left<75||mr.top<60||mr.left>=drawerLeft-10) continue;
      let card=media.closest('[data-card-id],.asset-card,[role="gridcell"],.media-card,figure,article');
      if(!card) {
        let parent=media.parentElement;
        while(parent&&parent!==document.body) {
          const r=parent.getBoundingClientRect();
          if(r.width>600) break;
          if(r.width>=80&&r.width<=520&&r.height>=90&&r.height<=680) card=parent;
          parent=parent.parentElement;
        }
      }
      card=card||media.parentElement||media;
      if(seen.has(card)) continue;seen.add(card);
      const r=card.getBoundingClientRect(),name=(card.innerText||media.getAttribute('alt')||'Untitled').trim().replace(/\s+/g,' ').replace(/^(image|video)\s+(?=Scene\s+\d)/i,'').slice(0,55);
      // Flow can render a video card as an image poster with a play_circle
      // icon. This is a UI classification only; downloads still validate MIME.
      const videoCard=media.tagName==='VIDEO'||!!card.querySelector('video')||/\bplay_circle\b/i.test(card.innerText||'');
      found.push({el:card,mediaEl:media,top:r.top,left:r.left,name,type:videoCard?'VIDEO':'IMAGE',selected:selected(card),status:/generating|loading|creating|%/i.test(name)||!!card.querySelector('[role="progressbar"],.spinner,.shimmer')?'GENERATING':'READY',dna:mediaDna(media)});
    }
    found.sort((a,b)=>Math.abs(a.top-b.top)>35?a.top-b.top:a.left-b.left);
    found.forEach((c,i)=>{c.index=i;c.targetId=`@card_${i}`;targetRegistry.set(c.targetId,c.el);});
    return found;
  }
  const cards = () => detectAllCenterGridCards().map(c=>c.el);
  const visible = el => !!el && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0;
  const label = el => `${el.getAttribute('aria-label')||''} ${el.getAttribute('title')||''} ${el.innerText||''}`.trim().toLowerCase();
  const selected = c => c.getAttribute('aria-selected') === 'true' || c.getAttribute('data-selected') === 'true' || c.classList.contains('selected') || !!c.querySelector('[aria-checked="true"]');
  const controls = () => [...document.querySelectorAll('button,[role="button"]')].filter(visible);
  const chatInput = () => [...document.querySelectorAll('textarea,[contenteditable="true"],[role="textbox"]')].find(el => visible(el) && el.getBoundingClientRect().left > innerWidth * .45);
  function isElementVisiblyOpen(el,minWidth=20) {
    if(!el) return false;
    const style=getComputedStyle(el),r=el.getBoundingClientRect();
    return style.display!=='none' && style.visibility!=='hidden' && Number(style.opacity)!==0 && r.width>=minWidth && r.height>=15;
  }
  function findAgentDrawerCloseButton() {
    return controls().find(el=>{
      if(!isElementVisiblyOpen(el,12)) return false;
      const r=el.getBoundingClientRect(),t=label(el),icon=(el.innerText||'').trim().toLowerCase();
      return r.left>=innerWidth*.8 && r.top<180 && (/close|dismiss/.test(t)||icon==='x'||icon==='×'||!!el.querySelector('svg path[d*="M19 6.41"],svg path[d*="M18 6"]'));
    })||null;
  }
  function findAgentToggleButtonInfo() {
    const candidates=[...document.querySelectorAll('button,[role="button"],[role="switch"],md-filled-button,md-text-button')].filter(el=>isElementVisiblyOpen(el,35));
    const btn=candidates.find(el=>{
      const r=el.getBoundingClientRect(),t=(el.innerText||'').trim().toLowerCase(),aria=(el.getAttribute('aria-label')||'').trim().toLowerCase();
      return r.top>innerHeight*.45 && (t==='agent'||aria==='agent'||aria==='agent mode'||aria==='flow agent');
    });
    if(!btn) return {btn:null,isActive:false};
    const attrs=['aria-pressed','aria-selected','aria-checked'].map(k=>btn.getAttribute(k));
    const state=(btn.getAttribute('data-state')||'').toLowerCase();
    const cls=typeof btn.className==='string'?btn.className.toLowerCase():'';
    const bg=getComputedStyle(btn).backgroundColor;
    const hasExplicitState=attrs.some(x=>x==='true'||x==='false')||!!state||/\b(active|selected|checked)\b/.test(cls);
    const color=bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    const lightPill=!!color && (Number(color[1])+Number(color[2])+Number(color[3]))/3>180 && Number(color[4]||1)>.2;
    const isActive=attrs.includes('true')||['active','on','checked'].includes(state)||/\b(active|selected|checked)\b/.test(cls)||(!hasExplicitState&&lightPill);
    return {btn,isActive};
  }
  let directRateLimited = false;
  let directModeConfirmedByToggle = false;
  const hud = () => {
    targetRegistry.clear();
    const grid=detectAllCenterGridCards(),input=chatInput(),toggle=findAgentToggleButtonInfo(),close=findAgentDrawerCloseButton();
    if(toggle.btn) targetRegistry.set('@nav_agent_toggle',toggle.btn);
    if(close) targetRegistry.set('@drawer_close_x',close);
    if(input) targetRegistry.set('@prompt_input',input);
    const search=document.querySelector('input[type="search"],input[placeholder*="Search" i]');
    if(search) targetRegistry.set('@top_search',search);
    const notices=[...document.querySelectorAll('[role="alert"],[role="status"],.mat-mdc-snack-bar-label')].filter(visible);
    const toast=(notices.at(-1)?.innerText||'NONE').replace(/\s+/g,' ').slice(0,90);
    if(/unusual activity|too quickly|generating too quickly/i.test(toast)) directRateLimited=true;
    const menu=[...document.querySelectorAll('[role="menuitem"],[role="menu"] button,[role="menu"] li')].filter(visible);
    for(const item of menu) {const name=(item.innerText||'').trim();if(/^download$/i.test(name))targetRegistry.set('@ctx_download',item);if(/rename/i.test(name))targetRegistry.set('@ctx_rename',item);}
    const selectedIndices=grid.filter(c=>c.selected).map(c=>c.index);
    const drawerOpen=!!close&&!!input&&isElementVisiblyOpen(input,120);
    const mode=drawerOpen?'AGENT_EXPANDED':toggle.isActive?'AGENT_ACTIVE':(toggle.btn||directModeConfirmedByToggle)?'DIRECT':'UNKNOWN';
    const projectInput=document.querySelector('input[aria-label="Editable text"]');
    const title=(projectInput?.value||'').trim()||(document.title||'Flow Project').replace(/^Google Flow\s+-\s+/i,''),busy=grid.filter(c=>c.status==='GENERATING').length;
    const rightNodes=drawerOpen?[...document.querySelectorAll('p,h3,h4')].filter(el=>visiblyRendered(el,20,12)&&el.getBoundingClientRect().left>=innerWidth*.62):[];
    const chatSnippet=(rightNodes.at(-1)?.innerText||'NONE').trim().replace(/\s+/g,' ').slice(0,110);
    const refs=drawerOpen?[...document.querySelectorAll('img')].filter(el=>{const r=el.getBoundingClientRect();return visiblyRendered(el,24,24)&&r.left>=innerWidth*.62&&r.top>=innerHeight*.55&&r.width<=110;}).length:0;
    const chatButtons=drawerOpen?controls().filter(el=>{const r=el.getBoundingClientRect();return r.left>innerWidth*.55&&r.top>innerHeight*.5;}).map(el=>`${label(el).replace(/\s+/g,' ').slice(0,45)}@${Math.round(el.getBoundingClientRect().left)},${Math.round(el.getBoundingClientRect().top)}${el.disabled?'[disabled]':''}`).slice(-12):[];
    const matrix={mode,title,cards:grid.map(c=>[c.name,c.type,c.selected,c.status,c.dna]),toast,menu:menu.map(el=>(el.innerText||'').trim()),chatSnippet,refs};
    const delta=previousMatrix?Object.keys(matrix).filter(k=>JSON.stringify(matrix[k])!==JSON.stringify(previousMatrix[k])).map(k=>k.toUpperCase()).join(',')||'NO_CHANGE':'INITIAL_SYNC';
    previousMatrix=matrix;
    const hudLine=`MODE:${mode} | PROJECT:${JSON.stringify(title)} | CARDS:${grid.length} | SEL:[${selectedIndices}] | GEN:${busy} | TOAST:${JSON.stringify(toast)} | CHAT:${input?'READY':'IDLE'}`;
    const godEyeReport=[
      '[LIVE DOM MATRIX — LAST EXTENSION OBSERVATION]',
      `ZONE_1_TOP_BAR    : Project=${JSON.stringify(title)} | Search=${search?JSON.stringify(search.value||'EMPTY'):'NONE'}`,
      `ZONE_2_MODE_RAIL  : ActiveMode=${mode} | LeftAgentToggle=${toggle.isActive?'ON':'OFF'} | RightDrawerCloseBtn=${close?'VISIBLE':'HIDDEN'}`,
      `ZONE_3_GRID_CARDS : Total=${grid.length} | Selected=[${selectedIndices}] | Generating=${busy} | Items=${grid.map(c=>`${c.targetId}:${JSON.stringify(c.name)}[${c.type}|${c.dna}${c.selected?'|SELECTED':''}${c.status==='READY'?'':'|'+c.status}]`).join(' ; ')||'EMPTY_GRID'}`,
      `ZONE_4_AGENT_CHAT : Drawer=${drawerOpen?'OPEN':'CLOSED'} | AttachedRefs=${refs} | PromptBox=${input?JSON.stringify((input.value||input.innerText||'').slice(0,60)):'NONE'} | LastChat=${JSON.stringify(chatSnippet)}`,
      `ZONE_4_CHAT_BTNS : ${chatButtons.join(' ; ')||'NONE'}`,
      `ZONE_5_POPUP_NET  : ContextMenu=[${matrix.menu.join(',')||'NONE'}] | Toast=${JSON.stringify(toast)} | NetworkWiretap=${wiretap.lastApiEvent}`,
      `DELTA_DIFF        : ${delta}`,
      `TARGETS_AVAILABLE : ${[...targetRegistry.keys()].join(', ')}`
    ].join('\n');
    latestGodEyeReport=godEyeReport;
    return {mode,isAgentExpanded:mode==='AGENT_EXPANDED',isDirectMode:mode==='DIRECT',cardCount:grid.length,selectedIndices,activeGen:busy,lastToast:toast,chatState:input?'READY':'IDLE',hudLine,godEyeReport,cards:grid.map(({index,targetId,name,type,selected,status,dna})=>({index,targetId,name,type,selected,status,dna})),wiretap};
  };
  const scanOmniscientMatrix=hud;
  const pushGodEyeToRamMirror=()=>{const state=hud();publishState(state);return state;};
  const FLOW_CONTROL_CATALOG = {"version":"1.0.0","verified_date":"2026-11-21","scope":"Google Flow project editor in Brave; live labels remain authoritative","categories":[{"id":"project","title":"Project / प्रोजेक्ट"},{"id":"media","title":"Media / मीडिया"},{"id":"characters","title":"Characters & voices / पात्र और आवाज़"},{"id":"scenes","title":"Scenes / सीन"},{"id":"library","title":"Library / लाइब्रेरी"},{"id":"tools","title":"Tools / टूल्स"},{"id":"view","title":"View & sound / दृश्य और आवाज़"},{"id":"direct","title":"Direct generation / डायरेक्ट"},{"id":"agent","title":"Agent / एजेंट"},{"id":"trash","title":"Trash / ट्रैश"}],"sections":[{"id":"project.home","category":"project","title":"Home / होम","route":[{"label":"Home"}],"features":["Project list","New project"],"notes":"Home is outside the project editor.","status":"observed","expect":null},{"id":"project.new","category":"project","title":"New project / नया प्रोजेक्ट","route":[{"label":"add New project"}],"features":["Create an empty project"],"notes":"Run from Home only. Creates a real project; never repeat after an uncertain result.","status":"observed","expect":null},{"id":"project.options","category":"project","title":"Project options / प्रोजेक्ट विकल्प","route":[{"label":"More options for the project"}],"features":["Project menu","Download project"],"notes":"Read the actual menu before choosing an operation.","status":"observed","expect":null},{"id":"project.search","category":"project","title":"Search & filters / खोज और फ़िल्टर","route":[{"label":"Filtering and sorting options"}],"features":["Search","Filter","Sort","Clear all filters"],"notes":"Search uses the input with label Search, not the Search button. Some filter labels need live inspection after scrolling.","status":"observed","expect":null},{"id":"media.all","category":"media","title":"All media / सभी मीडिया","route":[{"label":"dashboard All media","role":"button"}],"features":["Images","Videos","Asset cards","Selection","Card menu","Rename","Download"],"notes":"Empty project inspected; populated card operations depend on real assets.","status":"observed","expect":null},{"id":"media.add","category":"media","title":"Add media / मीडिया जोड़ें","route":[{"label":"Add media menu"}],"features":["Upload","New collection","Create character","New scene"],"notes":"","status":"observed","expect":"upload Upload"},{"id":"media.upload","category":"media","title":"Upload / अपलोड","route":[{"label":"Add media menu"}],"features":["File picker","Upload media"],"notes":"Choose Upload next, then supply an actual user-requested file. The connector does not yet set native file-picker paths.","status":"observed","expect":null},{"id":"media.ingredients","category":"media","title":"References / रेफरेंस","route":[{"label":"Add ingredients to the prompt box"}],"features":["All","Images","Videos","Voices","Characters","Avatars","Uploads","Upload media"],"notes":"","status":"observed","expect":"dashboard All"},{"id":"media.images","category":"media","title":"Images / इमेज","route":[{"label":"Add ingredients to the prompt box"},{"label":"image Images","role":"tab"}],"features":["Select existing reference","Upload media"],"notes":"Only choose matching requested assets; attaching a reference is not generation.","status":"observed","expect":"image Images"},{"id":"media.videos","category":"media","title":"Videos / वीडियो","route":[{"label":"Add ingredients to the prompt box"},{"label":"videocam Videos","role":"tab"}],"features":["Select existing reference","Upload media"],"notes":"Only choose matching requested assets; attaching a reference is not generation.","status":"observed","expect":"videocam Videos"},{"id":"media.uploads","category":"media","title":"Uploads / अपलोड","route":[{"label":"Add ingredients to the prompt box"},{"label":"drive_folder_upload Uploads","role":"tab"}],"features":["Select existing reference","Upload media"],"notes":"Only choose matching requested assets; attaching a reference is not generation.","status":"observed","expect":"drive_folder_upload Uploads"},{"id":"characters.design","category":"characters","title":"Character designer / पात्र डिज़ाइन","route":[{"label":"accessibility_new Characters","role":"button"}],"features":["New character","Portrait generation","Create body","Body and outfit prompt","Character name","Character personality","Select a voice","Voice customization","Done"],"notes":"In an existing Characters list choose New character. Portrait generates first; Create body opens a separate body/outfit prompt with portrait ingredient and requires a separate generation. Review adult anatomy, head-to-body scale, height and face against portrait before using. Save named voice and then Add to character; Done and reopen to verify. Create body is not an identity guarantee. Do not regenerate an unknown job.","status":"observed","expect":null},{"id":"characters.references","category":"characters","title":"Character references / पात्र रेफरेंस","route":[{"label":"Add ingredients to the prompt box"},{"label":"accessibility_new Characters","role":"tab"}],"features":["Choose saved character","Attach to prompt"],"notes":"Character availability depends on this project.","status":"observed","expect":"accessibility_new Characters"},{"id":"characters.voices","category":"characters","title":"Voices / आवाज़","route":[{"label":"Add ingredients to the prompt box"},{"label":"voice_selection Voices","role":"tab"}],"features":["Voice list","Gender and pitch descriptions","Play preview","Preview text","Performance style","Add to prompt"],"notes":"Read live voices; scroll for more. This is a Flow reference voice, not RAVIX narration alignment.","status":"observed","expect":"Add to prompt"},{"id":"characters.avatars","category":"characters","title":"Avatars / अवतार","route":[{"label":"Add ingredients to the prompt box"},{"label":"face Avatars","role":"tab"}],"features":["Get started","Avatar references"],"notes":"Onboarding was observed, not completed. User identity/camera steps are not automatically configured.","status":"observed","expect":"face Avatars"},{"id":"scenes.list","category":"scenes","title":"Scenes / सीन","route":[{"label":"movie Scenes"}],"features":["Scene filter","Existing scenes"],"notes":"Empty scene list inspected; timeline controls require an actual scene.","status":"observed","expect":null},{"id":"scenes.new","category":"scenes","title":"New scene / नया सीन","route":[{"label":"Add media menu"}],"features":["New scene","Scene builder"],"notes":"Choose New scene after inspection. Clip ordering, trim and export require eligible clips.","status":"observed","expect":null},{"id":"library.list","category":"library","title":"Library / लाइब्रेरी","route":[{"label":"folder Library add","alternatives":["folder Library add keyboard_arrow_up"]}],"features":["Collections","Organized assets"],"notes":"Library expands/collapses collections. Its label includes an arrow once collections exist.","status":"observed","expect":null},{"id":"library.create","category":"library","title":"Create collection / कलेक्शन","route":[{"label":"Create collection"}],"features":["Create collection immediately","Untitled collection","Rename and organize using its live controls"],"notes":"Creates an Untitled collection immediately. This is a real project change, not a preview form.","status":"observed","expect":null},{"id":"tools.list","category":"tools","title":"Tools / टूल्स","route":[{"label":"apps_spark_2 Tools"}],"features":["Saved custom tools","Open tool"],"notes":"No saved tool was present in the inspection project.","status":"observed","expect":null},{"id":"tools.create","category":"tools","title":"Create tool / टूल बनाएँ","route":[{"label":"add Create tool"}],"features":["Style morph","Voice over","Image filter","Describe a tool","Start generation"],"notes":"Tool generation was not run. Built tools expose their own controls.","status":"observed","expect":"Style morph Use preset styles to reimagine your image"},{"id":"view.settings","category":"view","title":"Project settings / प्रोजेक्ट सेटिंग्स","route":[{"label":"Settings","role":"button","position":"top"}],"features":["Grid","Batch","Grid size S M L","Sound on hover","Return silent videos","Show tile details","Clear prompt on submit"],"notes":"Top-bar Settings is different from Agent Settings and Direct Settings trigger.","status":"observed","expect":"Sound on hover toggle"},{"id":"view.sidebar","category":"view","title":"Sidebar / साइडबार","route":[{"label":"left_panel_close Collapse"}],"features":["Collapse","Expand"],"notes":"Collapse hides labels. Restore with the observed left_panel_open button. Clash means Collapse here.","status":"observed","expect":null},{"id":"direct.settings","category":"direct","title":"Direct settings / डायरेक्ट सेटिंग्स","route":[{"mode":"direct"},{"label":"Settings trigger"}],"features":["Image or Video","Aspect ratio","Model family","Output count","Credits"],"notes":"Switches to Direct Mode without generating. Read current model capabilities before changing settings.","status":"observed","expect":"image Image"},{"id":"direct.image","category":"direct","title":"Image generation / इमेज","route":[{"mode":"direct"},{"label":"Settings trigger"},{"label":"image Image","role":"radio"}],"features":["16:9 4:3 1:1 3:4 9:16","Model","Quality Low Medium High","x1 x2 x3 x4","Credit estimate"],"notes":"Observed models: Nano Banana Pro, Nano Banana 2 Lite, Nano Banana 2.1. Availability can change.","status":"observed","expect":"Select model family"},{"id":"direct.video","category":"direct","title":"Video generation / वीडियो","route":[{"mode":"direct"},{"label":"Settings trigger"},{"label":"videocam Video","role":"radio"}],"features":["Frames","Ingredients","16:9 9:16","Model","Resolution","Duration","x1 x2 x3 x4","Credit estimate"],"notes":"Observed Omni 1.2 Flash, Omni 1.1 Flash and Veo 3.1 Lite/Fast/Quality. Do not assume every model supports every setting.","status":"observed","expect":"crop_free Frames"},{"id":"trash.list","category":"trash","title":"Trash / ट्रैश","route":[{"label":"delete Trash"}],"features":["Restore all","Delete all","Individual trashed assets"],"notes":"Empty Trash observed. Permanent delete is never an inspection action.","status":"observed","expect":"undo Restore all"},{"id":"agent.chat","category":"agent","title":"Agent conversation / एजेंट चैट","route":[{"mode":"agent"}],"features":["Flow Agent toggle","Use side panel","Prompt","Conversation","Session history","Agent settings"],"notes":"Opens the agent side panel without sending a message.","status":"observed","expect":null,"expectHeading":null},{"id":"agent.settings","category":"agent","title":"Agent settings / एजेंट सेटिंग्स","route":[{"mode":"agent"},{"label":"Agent settings","role":"button"}],"features":["Generation confirmation","Image defaults","Video defaults","Instructions"],"notes":"Project-specific settings. Do not change confirmation or defaults without request.","status":"observed","expect":null,"expectHeading":"Agent settings"},{"id":"agent.image_defaults","category":"agent","title":"Agent image defaults / इमेज डिफ़ॉल्ट","route":[{"mode":"agent"},{"label":"Agent settings","role":"button"},{"labelPrefix":"image Image defaults","role":"button"}],"features":["Image model","Aspect ratio","Output count","Quality"],"notes":"Inspect live options; changes affect project defaults.","status":"observed","expect":null,"expectHeading":"Image defaults"},{"id":"agent.video_defaults","category":"agent","title":"Agent video defaults / वीडियो डिफ़ॉल्ट","route":[{"mode":"agent"},{"label":"Agent settings","role":"button"},{"labelPrefix":"videocam Video defaults","role":"button"}],"features":["Video model","Aspect ratio","Output count"],"notes":"Inspect live options; changes affect project defaults.","status":"observed","expect":null,"expectHeading":"Video defaults"},{"id":"agent.history","category":"agent","title":"Agent session history / सेशन इतिहास","route":[{"mode":"agent"},{"label":"Open session history","role":"button"}],"features":["Session list","Create new session","Open existing session"],"notes":"Opening history does not create or switch a session.","status":"observed","expect":null,"expectHeading":"Session history"},{"id":"agent.memory","title":"Agent Memory / एजेंट मेमोरी","category":"agent","route":[{"mode":"agent"},{"label":"Agent settings","role":"button"}],"features":["Add new","Memory title","Memory description","Use memory","Add reference","Delete memory"],"notes":"Project-specific Memory replaces the earlier Agent instructions UI. Open settings to inspect. Add new creates a blank entry; mutate only on explicit request. Use fresh controls, match the exact entry, and verify persistence by reopening. Never delete or change unrelated entries.","status":"observed","expect":null,"expectHeading":"Agent settings"},{"id":"agent.instructions","title":"Agent instructions (Memory) / एजेंट निर्देश","category":"agent","route":[{"mode":"agent"},{"label":"Agent settings","role":"button"}],"features":["Add new","Memory title","Memory description","Use memory","Add reference","Delete memory"],"notes":"Project-specific Memory replaces the earlier Agent instructions UI. Open settings to inspect. Add new creates a blank entry; mutate only on explicit request. Use fresh controls, match the exact entry, and verify persistence by reopening. Never delete or change unrelated entries.","status":"observed","expect":null,"expectHeading":"Agent settings"}]};
  // FLOW_CONTROL_RUNTIME_BEGIN
  const semanticTargets = new Map();
  let semanticSequence = 0;
  function controlName(el) {
    const labelled = (el.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>document.getElementById(id)?.textContent||'').join(' ').trim();
    const nativeLabel = el.labels ? [...el.labels].map(l=>l.textContent||'').join(' ') : '';
    return (el.getAttribute('aria-label')||labelled||nativeLabel||el.getAttribute('title')||el.getAttribute('placeholder')||el.innerText||'').trim().replace(/\s+/g,' ').slice(0,180);
  }
  function checkedState(el) {
    const aria=el.getAttribute('aria-checked');
    if(aria==='true'||aria==='false') return aria==='true';
    if(aria==='mixed') return 'mixed';
    if(el.matches('input[type="checkbox"],input[type="radio"]')) return el.checked;
    const s=el.getAttribute('data-state');
    if(s==='checked'||s==='unchecked') return s==='checked';
    return null;
  }
  function inspectUi() {
    const state=hud(),items=[]; semanticTargets.clear();
    const selector='button,a,input:not([type="password"]),textarea,select,[role="button"],[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[role="tab"],[role="radio"],[role="checkbox"],[role="switch"],[role="option"],[role="combobox"],[role="slider"],[role="textbox"],[contenteditable="true"]';
    let omitted=0;
    for(const el of document.querySelectorAll(selector)) {
      if(!visiblyRendered(el,8,8)) continue;
      const r=el.getBoundingClientRect();
      if(r.right<=0||r.bottom<=0||r.left>=innerWidth||r.top>=innerHeight) continue;
      const name=controlName(el); if(!name) continue;
      if(items.length>=300){omitted++;continue;}
      const role=el.getAttribute('role')||el.tagName.toLowerCase();
      let hash=2166136261;for(const char of `${role}:${name}`)hash=Math.imul(hash^char.charCodeAt(0),16777619)>>>0;
      const targetId=`@ui_${++semanticSequence}_${hash.toString(36)}`;
      const checked=checkedState(el), selected=el.getAttribute('aria-selected')==='true'||el.getAttribute('aria-pressed')==='true'||checked===true;
      const editable=el.matches('textarea,input:not([type="file"]):not([type="password"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]),[contenteditable="true"],[role="textbox"]');
      const group=el.closest('fieldset,[role="radiogroup"],[role="group"],[role="dialog"]');
      const item={targetId,role,label:name,displayText:editable?'':String(el.innerText||'').trim().replace(/\s+/g,' ').slice(0,180),disabled:!!el.disabled||el.getAttribute('aria-disabled')==='true',readOnly:!!el.readOnly,selected,checked,expanded:el.getAttribute('aria-expanded'),value:editable?String(el.isContentEditable?el.innerText:el.value??'').slice(0,10000):null,group:group?(group.getAttribute('aria-label')||group.querySelector('legend,h1,h2,h3')?.textContent||'').trim().slice(0,160):'',x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};
      semanticTargets.set(targetId,{el,name,role,url:location.href,at:Date.now()});items.push(item);
    }
    const headings=[...document.querySelectorAll('h1,h2,h3,[role="dialog"] [role="heading"]')].filter(el=>visiblyRendered(el,8,8)).map(el=>el.textContent.trim()).slice(0,30);
    const visibleText=[...document.querySelectorAll('p,h3,h4,[role="alert"]')].filter(el=>visiblyRendered(el,8,8)).map(el=>el.innerText?.trim()).filter(Boolean).slice(-30).join('\n').slice(-12000);
    const media=[...document.querySelectorAll('video,img')].filter(el=>visiblyRendered(el,65,65)).map(el=>({type:el.tagName,src:el.currentSrc||el.src,alt:el.alt||'',width:el.videoWidth||el.naturalWidth,height:el.videoHeight||el.naturalHeight,duration:Number.isFinite(el.duration)?el.duration:null})).slice(0,30);
    return {ok:true,controlVersion:'1.0.2',url:location.origin+location.pathname,mode:state.mode,headings,visibleText,media,controls:items,coverage:{visibleOnly:true,truncated:omitted>0,omitted},hud:state.hudLine};
  }
  function semanticElement(targetId) {
    const t=semanticTargets.get(targetId);
    if(!t||Date.now()-t.at>60000||t.url!==location.href||!t.el.isConnected||controlName(t.el)!==t.name||(t.el.getAttribute('role')||t.el.tagName.toLowerCase())!==t.role||!visiblyRendered(t.el,8,8)) throw Error('STALE_TARGET_INSPECT_AGAIN');
    if(t.el.disabled||t.el.getAttribute('aria-disabled')==='true')throw Error('TARGET_DISABLED');
    const r=t.el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
    if(x<0||y<0||x>=innerWidth||y>=innerHeight)throw Error('TARGET_OFFSCREEN_SCROLL_FIRST');
    const hit=typeof document.elementFromPoint==='function'?document.elementFromPoint(x,y):t.el;
    if(hit&&hit!==t.el&&!t.el.contains(hit)&&t.el.getAttribute('aria-expanded')!=='true')throw Error('TARGET_OCCLUDED_INSPECT_AGAIN:'+t.name+':'+hit.tagName+':'+controlName(hit).slice(0,80));
    return t.el;
  }
  async function clickSemanticTarget(targetId) {
    let el;
    if(/^@ui_\d+_[a-z0-9]+$/.test(targetId)) {
      try { el=semanticElement(targetId); }
      catch(error) {
        if(!String(error).includes('TARGET_OCCLUDED_INSPECT_AGAIN')) throw error;
        const menus=[...document.querySelectorAll('[role="menu"]')].filter(m=>visiblyRendered(m,8,8));
        if(menus.length!==1) throw error;
        const reply=await chrome.runtime.sendMessage({type:'FLOW_ESCAPE_ONLY',x:0,y:0});
        if(!reply?.ok) throw Error('OVERLAY_DISMISS_FAILED:'+String(reply?.error||'unknown'));
        await new Promise(r=>setTimeout(r,180));
        if(menus[0].isConnected && visiblyRendered(menus[0],8,8)) throw Error('OVERLAY_DISMISS_UNVERIFIED_INSPECT_AGAIN');
        semanticTargets.clear();
        return {ok:false,error:'OVERLAY_DISMISSED_INSPECT_AGAIN',message:'Menu closed. Inspect UI again and choose a fresh target; no original click was sent.'};
      }
    }
    else {hud();el=targetRegistry.get(targetId);}
    if(!el)return {ok:false,error:'TARGET_NOT_FOUND'};
    if(el.disabled||el.getAttribute('aria-disabled')==='true')return {ok:false,error:'TARGET_DISABLED'};
    if(el.getAttribute('aria-expanded')==='true'){await trustedClick(el,{key:'Escape'});}else await trustedClick(el,{key:'none'});await new Promise(r=>setTimeout(r,180));const state=pushGodEyeToRamMirror();
    return {ok:true,clicked:targetId,hud:state.hudLine,godEyeReport:state.godEyeReport};
  }
  function setSemanticTarget(targetId,value) {
    if(typeof value!=='string'||value.length>10000)return {ok:false,error:'STRING_VALUE_REQUIRED_MAX_10000'};
    const el=semanticElement(targetId);
    if(el.readOnly||!el.matches('input:not([type="file"]):not([type="password"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]),textarea,[role="textbox"],[contenteditable="true"]'))return {ok:false,error:'TARGET_NOT_EDITABLE'};
    setInput(el,value);const actual=el.isContentEditable?el.innerText:el.value;
    return {ok:actual===value,targetId,applied:actual===value,hud:hud().hudLine};
  }
  async function setCheckedTarget(targetId,value) {
    if(!['true','false'].includes(value))return {ok:false,error:'VALUE_MUST_BE_TRUE_OR_FALSE'};
    const el=semanticElement(targetId),before=checkedState(el),wanted=value==='true';
    if(typeof before!=='boolean')return {ok:false,error:'CHECKED_STATE_UNKNOWN'};
    if(!wanted&&/radio/.test(el.getAttribute('role')||el.type||''))return {ok:false,error:'SELECT_ANOTHER_RADIO_OPTION'};
    if(before!==wanted)await trustedClick(el,{key:'none'});
    const after=checkedState(el);
    return {ok:after===wanted,before,checked:after,changed:before!==wanted};
  }
  async function scrollTarget(targetId,value) {
    if(!['up','down'].includes(value))return {ok:false,error:'VALUE_MUST_BE_UP_OR_DOWN'};
    let el=semanticElement(targetId);
    while(el&&!(el.scrollHeight>el.clientHeight+5&&/auto|scroll/.test(getComputedStyle(el).overflowY)))el=el.parentElement;
    el=el||document.scrollingElement;const before=el.scrollTop;
    el.scrollBy({top:(value==='up'?-1:1)*Math.max(200,el.clientHeight*.7),behavior:'instant'});
    await new Promise(r=>setTimeout(r,100));
    return {...inspectUi(),scrolled:el.scrollTop!==before};
  }
  async function openFlowSection(id) {
    const section=FLOW_CONTROL_CATALOG.sections.find(s=>s.id===id);
    if(!section)return {ok:false,error:'UNKNOWN_SECTION',available:FLOW_CONTROL_CATALOG.sections.map(s=>s.id)};
    const steps=[];
    for(const step of section.route){
      const settingsVisible=inspectUi().headings.includes('Agent settings');
      if(step.mode==='agent' && settingsVisible && section.route.some(s=>s.label==='Agent settings')) {steps.push({mode:'agent',alreadySelected:true});continue;}
      if(step.label==='Agent settings' && settingsVisible) {steps.push({label:step.label,alreadySelected:true});continue;}
      if(step.mode){const r=step.mode==='direct'?await openDirectMode():await openAgentExpanded();if(r?.ok===false)return {...r,section:id,steps};steps.push({mode:step.mode});continue;}
      let scan=inspectUi(),matches=scan.controls.filter(c=>(step.labelPrefix?c.label.startsWith(step.labelPrefix):[step.label,...(step.alternatives||[])].includes(c.label))&&(!step.role||c.role===step.role));
      if(step.position==='top')matches=matches.filter(c=>c.y<100);
      if(step.position==='bottom')matches=matches.filter(c=>c.y>innerHeight*.45);
      if(matches.length!==1)return {ok:false,error:matches.length?'AMBIGUOUS_CONTROL':'OPEN_EDITOR_OR_CLOSE_PANEL_FIRST',section:id,expected:step,steps,controls:scan.controls};
      if(matches[0].expanded==='true'||(matches[0].role==='radio'&&matches[0].checked===true)){steps.push({label:step.label,alreadySelected:true});continue;}
      const r=await clickSemanticTarget(matches[0].targetId);if(!r.ok)return {...r,section:id,steps};steps.push({label:step.label});
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    let scan=inspectUi();
    for(let i=0;section.expect&&!scan.controls.some(c=>c.label===section.expect)&&i<6;i++){await new Promise(r=>setTimeout(r,250));scan=inspectUi();}
    const verified=section.expectHeading ? scan.headings.includes(section.expectHeading) : !section.expect?null:scan.controls.some(c=>c.label===section.expect);
    return {...scan,ok:verified!==false,section:id,navigationVerified:verified,steps,...(verified===false?{error:'DESTINATION_NOT_VERIFIED'}:{})};
  }
  // FLOW_CONTROL_RUNTIME_END

  function publishState(state) {chrome.runtime.sendMessage({type:'flow-super:hud',state}).catch(()=>{});}
  let last = '', timer = null, lastScanAt = -Infinity;
  const publish = (state = hud()) => {
    lastScanAt = performance.now();
    const signature=state.hudLine+'|'+state.godEyeReport;
    if(signature === last) return;
    last = signature;
    publishState(state);
  };
  function schedulePublish() {
    if (timer !== null) return;
    // Publish the first change promptly; cap full DOM scans during animation.
    const delay = Math.max(0, 80 - (performance.now() - lastScanAt));
    timer = setTimeout(() => { timer = null; publish(); }, delay);
  }
  const observer = new MutationObserver(schedulePublish);
  observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,characterData:true});
  globalThis.__FLOW_GOD_EYE_OBSERVER__ = observer;
  const heartbeat=setInterval(publish,1800);
  globalThis.__FLOW_GOD_EYE_INTERVAL__ = heartbeat;
  globalThis.__FLOW_SUPER_SYNC_UNLOAD__ = () => {observer.disconnect();clearTimeout(timer);clearInterval(heartbeat);window.removeEventListener('message',onNetworkMessage);chrome.runtime.onMessage.removeListener(onActionMessage);};

  async function trustedClick(el, options={}) {
    if(!el?.isConnected || !visible(el)) throw Error('CONTROL_NOT_VISIBLE');
    el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
    // Scrolling and composer expansion can move controls asynchronously. Only
    // dispatch once the same enabled element and hit target stay stable.
    let last=null, stable=0, point=null;
    for(let i=0;i<40;i++) {
      if(!el.isConnected || !visible(el) || el.disabled || el.getAttribute('aria-disabled')==='true') throw Error('CONTROL_CHANGED_INSPECT_AGAIN');
      const r=el.getBoundingClientRect(), x=Math.round(r.left+r.width/2), y=Math.round(r.top+r.height/2);
      const hit=x>=0&&y>=0&&x<innerWidth&&y<innerHeight?document.elementFromPoint(x,y):null;
      const valid=hit && (hit===el || el.contains(hit));
      if(valid && last && last.x===x && last.y===y) stable++; else stable=0;
      last=valid?{x,y}:null; point=last;
      if(stable>=5) break;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    if(stable<5 || !point) throw Error('CONTROL_UNSTABLE_OR_OCCLUDED_INSPECT_AGAIN');
    const result=await chrome.runtime.sendMessage({
      type:'FLOW_TRUSTED_CLICK', x:point.x, y:point.y,
      button:options.button||'left', ctrlKey:!!options.ctrlKey,
      key:options.key||'Enter'
    });
    if(!result?.ok) throw Error('CLICK_OUTCOME_UNKNOWN_INSPECT_BEFORE_RETRY:'+String(result?.error||'bridge failure'));
  }
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function waitFor(check,timeout=280) {
    const end=performance.now()+timeout;
    do {if(check()) return true;await pause(25);} while(performance.now()<end);
    return !!check();
  }
  async function openDirectMode() {
    let closedDrawerX=false,toggledOffAgentButton=false;
    const close=findAgentDrawerCloseButton();
    if(close && chatInput()) {
      await trustedClick(close);closedDrawerX=true;
      await waitFor(()=>!findAgentDrawerCloseButton()&&!!findAgentToggleButtonInfo().btn,1200);
    }
    await waitFor(()=>!!findAgentToggleButtonInfo().btn,850);
    let toggle=findAgentToggleButtonInfo();
    if(!toggle.btn) return {ok:false,status:'AGENT_TOGGLE_NOT_FOUND',stepsExecuted:{closedDrawerX,toggledOffAgentButton},hud:hud().hudLine};
    if(toggle.isActive) {
      await trustedClick(toggle.btn);toggledOffAgentButton=true;
      await waitFor(()=>!findAgentToggleButtonInfo().isActive,450);
      if(findAgentToggleButtonInfo().isActive && !findAgentDrawerCloseButton()) {
        const retry=findAgentToggleButtonInfo().btn;
        if(retry) {retry.click();await waitFor(()=>!findAgentToggleButtonInfo().isActive,250);}
      }
    }
    directModeConfirmedByToggle=!!findAgentToggleButtonInfo().btn && !findAgentToggleButtonInfo().isActive && !findAgentDrawerCloseButton();
    const state=hud();publish(state);
    return {ok:state.isDirectMode,status:state.isDirectMode?'DIRECT_MODE_OPENED':'DIRECT_MODE_UNCONFIRMED',stepsExecuted:{closedDrawerX,toggledOffAgentButton},hud:state.hudLine,godEyeReport:state.godEyeReport};
  }
  async function openAgentExpanded() {
    directModeConfirmedByToggle=false;
    if(hud().isAgentExpanded) return {ok:true,status:'AGENT_EXPANDED_OPENED',hud:hud().hudLine};
    const toggle=findAgentToggleButtonInfo();
    if(!toggle.btn) return {ok:false,status:'AGENT_TOGGLE_NOT_FOUND',hud:hud().hudLine};
    if(!toggle.isActive) {
      await trustedClick(toggle.btn);
      await waitFor(()=>findAgentToggleButtonInfo().isActive,400);
      if(!findAgentToggleButtonInfo().isActive && !hud().isAgentExpanded) {
        toggle.btn.click();
        await waitFor(()=>findAgentToggleButtonInfo().isActive||hud().isAgentExpanded,350);
      }
    }
    let expandClicked=false,expandFallbackClicked=false;
    if(!findAgentDrawerCloseButton()) {
      const r=(findAgentToggleButtonInfo().btn||toggle.btn).getBoundingClientRect();
      const findExpand=()=>controls().find(el=>{const e=el.getBoundingClientRect();return e.left>r.left-160&&e.left<r.left+650&&e.top>r.top-130&&e.top<r.top+30&&/expand|open_in_full|fullscreen|open panel|use side panel|right_panel_open/i.test(label(el));});
      await waitFor(()=>!!findExpand()||hud().isAgentExpanded,400);
      const expand=findExpand();
      if(expand) {await trustedClick(expand);expandClicked=true;}
    }
    await waitFor(()=>hud().isAgentExpanded,750);
    if(!hud().isAgentExpanded && findAgentToggleButtonInfo().isActive) {
      const r=(findAgentToggleButtonInfo().btn||toggle.btn).getBoundingClientRect();
      const retry=controls().find(el=>{const e=el.getBoundingClientRect();return e.left>r.left-160&&e.left<r.left+650&&e.top>r.top-130&&e.top<r.top+30&&/expand|open_in_full|fullscreen|use side panel|right_panel_open/i.test(label(el));});
      if(retry) {retry.click();expandFallbackClicked=true;await waitFor(()=>hud().isAgentExpanded,500);}
    }
    const state=hud();publish(state);
    return {ok:state.isAgentExpanded,status:state.isAgentExpanded?'AGENT_EXPANDED_OPENED':'AGENT_EXPAND_UNCONFIRMED',toggleActive:findAgentToggleButtonInfo().isActive,expandClicked,expandFallbackClicked,hud:state.hudLine,godEyeReport:state.godEyeReport};
  }
  async function switchMode(mode) {
    if(String(mode).toLowerCase().includes('agent')) return openAgentExpanded();
    if(String(mode).toLowerCase().includes('direct')) return openDirectMode();
    throw Error('INVALID_MODE');
  }
  function setInput(el,text) {
    el.focus();
    if(el.isContentEditable || el.getAttribute("role")==="textbox"){
      const sel=window.getSelection(), range=document.createRange();
      range.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(range);
      if(!document.execCommand('insertText', false, text)) {
        el.textContent=text;
      }
      el.dispatchEvent(new InputEvent('beforeinput',{bubbles:true,data:text,inputType:'insertText'}));
      el.dispatchEvent(new InputEvent('input',{bubbles:true,data:text,inputType:'insertText'}));
    } else {
      const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value')?.set?.call(el,text);
      el.value=text;
      el.dispatchEvent(new InputEvent('input',{bubbles:true,data:text,inputType:'insertText'}));
    }
    el.dispatchEvent(new Event('change',{bubbles:true}));
  }
  async function sendChat(text) {
    const opened=await openAgentExpanded();
    if(!opened.ok) throw Error(opened.status);
    const input=chatInput(); if(!input) throw Error('CHAT_INPUT_NOT_FOUND');
    setInput(input,text);
    const findSend = () => controls().find(el=>/send|generate|generation|submit|arrow_forward/i.test(label(el)) && !el.disabled);
    await waitFor(() => !!findSend(), 800);
    let send = findSend();
    if(!send) throw Error('AGENT_SEND_UNAVAILABLE');
    await trustedClick(send,{key:'none'});
    return {ok:true,status:'SUBMISSION_ATTEMPTED_VERIFY_CHAT'};
  }
  async function batchScenes(scenes) {
    if(!Array.isArray(scenes)||!scenes.length) throw Error('SCENES_REQUIRED');
    if(scenes.length===1)return sendChat(String(scenes[0]).trim());
    const lines=scenes.map((s,i)=>/^Scene\s+\d+\b/i.test(String(s).trim())?String(s).trim():`Scene ${i+1}: ${String(s).trim()}`);
    return sendChat(lines.join('\n\n'));
  }
  async function smartRouteScenes(scenesInput, forceAgentMode=false) {
    const scenesArray = Array.isArray(scenesInput) ? scenesInput : [String(scenesInput)];
    if (!scenesArray.length || scenesArray.some(scene=>!String(scene).trim())) throw Error('SCENES_REQUIRED');
    const opened = await openAgentExpanded();
    if (!opened.ok) return {...opened,routedTo:'AGENT_EXPANDED',sceneCount:scenesArray.length,hud:hud().hudLine};
    const sent = await batchScenes(scenesArray);
    return {...sent,routedTo:'AGENT_EXPANDED',sceneCount:scenesArray.length,hud:hud().hudLine};
  }
  async function contactSheet() {
    const grid=detectAllCenterGridCards(),list=grid.map(c=>c.el); if(!list.length) throw Error('NO_MEDIA_CARDS');
    const width=160,height=116,cols=4,canvas=document.createElement('canvas');
    canvas.width=cols*width;canvas.height=Math.ceil(list.length/cols)*height;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#111';ctx.fillRect(0,0,canvas.width,canvas.height);
    const metadata=[];
    list.forEach((card,i)=>{
      const x=(i%cols)*width,y=Math.floor(i/cols)*height,media=grid[i].mediaEl;
      const caption=(card.innerText||'').replace(/\s+/g,' ').slice(0,40);metadata.push({index:i,caption});
      try {ctx.drawImage(media,x+2,y+2,width-4,height-25);} catch {}
      ctx.fillStyle='#111';ctx.fillRect(x,y+height-23,width,23);ctx.fillStyle='#0f6';ctx.font='bold 12px sans-serif';ctx.fillText(`#${i} ${caption.slice(0,16)}`,x+4,y+height-7);
    });
    return {ok:true,cardCount:list.length,cardsMetadata:metadata,contactSheetDataUrl:canvas.toDataURL('image/jpeg',.5)};
  }
  async function selectCards(indices) {
    if(!Array.isArray(indices)||!indices.length||!indices.every(Number.isInteger)) throw Error('CARD_INDICES_REQUIRED');
    const list=cards();
    for(const i of indices){if(!list[i]) throw Error(`CARD_${i}_NOT_FOUND`);await trustedClick(list[i],{ctrlKey:true});}
    const actual=hud().selectedIndices;
    return {ok:indices.every(i=>actual.includes(i)),selectedIndices:actual};
  }
  async function renameSelectedOnly() {
    const list=cards(), chosen=list.filter(selected);
    if(!chosen.length) throw Error('NO_SELECTED_CARDS');
    const renamed=[],skipped=[];
    for(const card of chosen){
      const match=(card.innerText||card.getAttribute('aria-label')||'').match(/\bScene\s+(\d+)\b/i);
      if(!match){skipped.push('SCENE_PREFIX_MISSING');continue;}
      const more=[...card.querySelectorAll('button,[role="button"]')].find(el=>/more|options|⋮/i.test(label(el)));
      if(!more){skipped.push(`Scene ${match[1]}:MORE_NOT_FOUND`);continue;}
      await trustedClick(more);
      const rename=controls().find(el=>/^rename$/i.test(label(el)));
      if(!rename){skipped.push(`Scene ${match[1]}:RENAME_NOT_FOUND`);continue;}
      await trustedClick(rename);
      const input=[...card.querySelectorAll('input')].find(visible)||[...document.querySelectorAll('input')].find(el=>visible(el)&&/rename|name/i.test(el.placeholder||''));
      if(!input){skipped.push(`Scene ${match[1]}:INPUT_NOT_FOUND`);continue;}
      setInput(input,`Scene ${match[1]}`);
      const save=controls().find(el=>/save|confirm|done|check|✓/i.test(label(el)));
      if(!save){skipped.push(`Scene ${match[1]}:SAVE_NOT_FOUND`);continue;}
      await trustedClick(save);renamed.push(`Scene ${match[1]}`);
    }
    return {ok:skipped.length===0,renamed,skipped};
  }
  async function downloadSelectedZip(arg) {
    if(arg?.value==='source_url') {
      if(!/^https:\/\/(?:flow\.google\.com\/asb\/|flow-content\.google\/)/.test(arg.targetId||'') || arg.expected_names?.length!==1) throw Error('EXPLICIT_FLOW_MEDIA_SOURCE_REQUIRED');
      return {ok:false,status:'PARTIAL_EXPORT',count:0,requestedCount:1,exported:[{index:0,name:arg.expected_names[0],sourceUrl:arg.targetId,error:'SOURCE_REQUIRES_EXTENSION_FETCH'}]};
    }
    const grid=arg?.value==='editor_video' && /\/edit\//.test(location.pathname)
      ? [...document.querySelectorAll('video')].filter(el=>el.currentSrc||el.src).map((mediaEl,index)=>({index,mediaEl,type:'VIDEO',name:`Editor video ${index}`}))
      : detectAllCenterGridCards();
    const chosen=Array.isArray(arg?.indices) ? arg.indices : grid.filter(c=>c.selected).map(c=>c.index);
    if(!chosen.length || !chosen.every(Number.isInteger) || new Set(chosen).size!==chosen.length)
      throw Error('EXPLICIT_UNIQUE_CARD_INDICES_REQUIRED');
    if(chosen.some(i=>i<0 || !grid[i])) throw Error('CARD_INDEX_OUT_OF_RANGE');
    if(Array.isArray(arg?.expected_names) && (arg.expected_names.length!==chosen.length ||
      chosen.some((index,offset)=>grid[index].name!==arg.expected_names[offset]))) throw Error('CARD_ORDER_CHANGED_REFRESH_HUD');
    const exported=[];
    for(const idx of chosen) {
      const media=grid[idx].mediaEl, url=media?.currentSrc||media?.src||'';
      try {
        if(!url) throw Error('MEDIA_URL_MISSING');
        if(grid[idx].type==='VIDEO' && media?.tagName!=='VIDEO') throw Error('VIDEO_NOT_LOADED_POSTER_ONLY_OPEN_VIDEO_FIRST');
        const originalUrl=/^https:\/\/flow\.google\.com\/asb\//.test(url) ? url.replace(/=s\d+(?:-[a-z]+)*$/, '=s0') : url;
        let response;
        try { response=await fetch(originalUrl,{credentials:'include',signal:AbortSignal.timeout(60000)}); }
        catch(error) {
          if(originalUrl===url) throw error;
          response=await fetch(url,{credentials:'include',signal:AbortSignal.timeout(60000)});
        }
        if(!response.ok && originalUrl!==url) response=await fetch(url,{credentials:'include',signal:AbortSignal.timeout(60000)});
        if(!response.ok) throw Error(`MEDIA_HTTP_${response.status}`);
        const blob=await response.blob();
        if(!blob.size || !/^(image|video)\//.test(blob.type)) throw Error('INVALID_MEDIA_RESPONSE');
        if(grid[idx].type==='VIDEO' && !blob.type.startsWith('video/')) throw Error('VIDEO_EXPORT_RETURNED_NON_VIDEO');
        if(grid[idx].type==='IMAGE' && !blob.type.startsWith('image/')) throw Error('IMAGE_EXPORT_RETURNED_NON_IMAGE');
        let width=0,height=0;
        if(blob.type.startsWith('image/')) {
          const bitmap=await createImageBitmap(blob); width=bitmap.width;height=bitmap.height;bitmap.close();
        }
        const dataUrl=await new Promise((resolve,reject)=>{
          const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);
        });
        exported.push({index:idx,name:grid[idx].name,mediaType:grid[idx].type,dataUrl,sourceUrl:response.url||originalUrl,width,height,
          quality:width&&Math.min(width,height)<720?'preview':'source_resolution',via:'source_fetch'});
      } catch(error) { exported.push({index:idx,name:grid[idx].name,mediaType:grid[idx].type,error:String(error),sourceUrl:url}); }
    }
    const count=exported.filter(x=>x.dataUrl).length;
    return {ok:count===chosen.length,status:count===chosen.length?'EXPORTED':'PARTIAL_EXPORT',count,requestedCount:chosen.length,exported};
  }
  async function handleFlowInstantAction(payload) {
    const action=String(payload?.action||payload?.command||payload?.type||'').trim().toLowerCase();
    if(['god_eye','hud_state','page_vision','status'].includes(action)) {const st=pushGodEyeToRamMirror();return {ok:true,status:'LIVE_GOD_EYE_READY',hud:st.hudLine,godEyeReport:st.godEyeReport,cards:st.cards};}
    if(action==='inspect_ui') return inspectUi();
    if(action==='open_section') return openFlowSection(payload.targetId);
    if(action==='set_checked') return setCheckedTarget(payload.targetId,payload.value);
    if(action==='scroll_target') return scrollTarget(payload.targetId,payload.value);
    if(action==='click_target'&&payload?.targetId) return clickSemanticTarget(payload.targetId);
    if(action==='set_target'&&payload?.targetId) return setSemanticTarget(payload.targetId,payload.value);
    const mode=String(payload?.mode||payload?.targetMode||'').trim().toLowerCase();
    if(['open_direct_mode','direct_mode','switch_to_direct','close_agent_mode'].includes(action)||(action==='switch_mode'&&mode.includes('direct'))) return openDirectMode();
    if(['open_agent_mode','open_agent_expanded','agent_mode','switch_to_agent'].includes(action)||(action==='switch_mode'&&mode.includes('agent'))) return openAgentExpanded();
    if(action==='smart_route_scenes') return smartRouteScenes(payload?.scenes||[],!!payload?.forceAgentMode);
    if(action==='batch_agent_generate'||action==='send_batch_scenes') return batchScenes(payload?.scenes||[]);
    if(action==='build_contact_sheet') return contactSheet();
    if(action==='select_cards_ctrl') return selectCards(payload?.indices||[]);
    if(action==='rename_selected_only') return renameSelectedOnly();
    if(action==='download_selected_zip') return downloadSelectedZip(payload);
    return null;
  }
  window.FlowSuperSync={
    collectFlowHudState:hud,scanOmniscientMatrix,detectAllCenterGridCards,pushGodEyeToRamMirror,clickSemanticTarget,
    openDirectMode,
    openAgentModeExpanded:openAgentExpanded,
    handleFlowInstantAction,
    sendBatchScenesInAgentMode:batchScenes,
    smartRouteScenes,
    buildGridContactSheet:contactSheet,
    selectWinningCardsCtrlClick:selectCards,
    renameSelectedCardsByScenePrefix:renameSelectedOnly,
    rightClickDownloadSelectedZip:downloadSelectedZip
  };
  const actions={god_eye:pushGodEyeToRamMirror,hud_state:pushGodEyeToRamMirror,page_vision:pushGodEyeToRamMirror,status:pushGodEyeToRamMirror,inspect_ui:inspectUi,click_target:({targetId})=>clickSemanticTarget(targetId),set_target:({targetId,value})=>setSemanticTarget(targetId,value),open_agent_expanded:openAgentExpanded,switch_mode:({mode})=>switchMode(mode),send_batch_scenes:({scenes})=>batchScenes(scenes),smart_route_scenes:({scenes,forceAgentMode})=>smartRouteScenes(scenes),build_contact_sheet:contactSheet,select_cards_ctrl:({indices})=>selectCards(indices),rename_selected_only:renameSelectedOnly,download_selected_zip:payload=>downloadSelectedZip(payload)};
  const onActionMessage=(message,_sender,respond)=>{
    if(message?.type!=='flow-super:action:v2') return false;
    const action=actions[message.action];
    Promise.resolve().then(async()=>{
      const result=await handleFlowInstantAction(message);
      if(result!==null) return result;
      if(!action) throw Error('UNKNOWN_ACTION');
      return action(message);
    }).then(result=>{const state=hud();publish(state);respond({...result,hud:state.hudLine});}).catch(error=>respond({ok:false,error:String(error),hud:hud().hudLine}));
    return true;
  };
  chrome.runtime.onMessage.addListener(onActionMessage);
  pushGodEyeToRamMirror(true);
})();
