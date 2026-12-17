(() => {
  if (globalThis.__rvFlowAgentInstalled) return;
  globalThis.__rvFlowAgentInstalled = true;
  const PREFIX = "[RAVIX Flow Agent]";
  let activeRun = null;
  let observer = null;
  let lastSignature = "";
  let lastChangeAt = 0;
  let approvalReported = false;
  let approvalAutoClicked = false;
  const sentUrls = new Set();

  const report = (runId, event, extra = {}) => chrome.runtime.sendMessage({
    type: "flow-agent:event", runId, event, ...extra
  }).catch(() => {});

  const visible = (element) => {
    if (!(element instanceof HTMLElement)) return false;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };

  const agentToggle = () => [...document.querySelectorAll('button,[role="button"],[role="switch"]')]
    .find((element) => visible(element) && /^\s*(?:flow )?agent\s*$/i.test(element.getAttribute("aria-label") || element.innerText || ""));

  const agentDrawer = () => {
    for(const input of document.querySelectorAll('textarea,[contenteditable="true"],[role="textbox"]')) {
      if(!visible(input) || input.getBoundingClientRect().left < innerWidth * 0.48) continue;
      const root=input.closest('aside,[role="complementary"],[role="dialog"],[data-testid*="chat"],[class*="chat"],[class*="drawer"]');
      if(root && visible(root) && root.getBoundingClientRect().left > innerWidth * 0.35) return root;
      let parent=input.parentElement;
      for(let depth=0;parent && depth<7;depth++,parent=parent.parentElement) {
        const close=[...parent.querySelectorAll('button,[role="button"]')].find(button=>
          /close|dismiss/i.test(`${button.getAttribute("aria-label")||""} ${button.getAttribute("title")||""}`));
        if(close && visible(close) && parent.getBoundingClientRect().left > innerWidth * 0.35) return parent;
      }
    }
    return null;
  };
  const drawerComposer = () => {
    const drawer=agentDrawer();
    if(!drawer) {
      if(window.FlowSuperSync?.collectFlowHudState()?.isAgentExpanded)
        return [...document.querySelectorAll('textarea,[contenteditable="true"],[role="textbox"]')]
          .filter(el=>visible(el) && el.getBoundingClientRect().left > innerWidth * 0.45).pop() || null;
      return null;
    }
    return [...drawer.querySelectorAll('textarea,[contenteditable="true"],[role="textbox"]')]
      .filter(visible).find(el=>/what do you want to create|ask|message|prompt/i.test(
        `${el.getAttribute("placeholder")||""} ${el.getAttribute("aria-label")||""}`))
      || [...drawer.querySelectorAll('textarea,[contenteditable="true"],[role="textbox"]')].filter(visible).pop() || null;
  };
  const expandButton = () => [...document.querySelectorAll('button,[role="button"]')]
    .filter(el=>visible(el) && el.getBoundingClientRect().top > innerHeight * 0.5)
    .find(el=>/expand|fullscreen|open chat|use side panel|right_panel_open/i.test(
      `${el.getAttribute("aria-label")||""} ${el.getAttribute("title")||""} ${el.getAttribute("data-tooltip")||""} ${el.innerText||""}`));

  const selected = (element) => {
    for (const name of ["aria-pressed", "aria-checked", "data-state", "data-selected"]) {
      const value=element.getAttribute(name);
      if(value!==null) return ["true","on","checked","selected"].includes(value.toLowerCase());
    }
    if(/\b(selected|active|checked|enabled)\b/.test(typeof element.className==="string"?element.className.toLowerCase():"")) return true;
    const rgb=getComputedStyle(element).backgroundColor.match(/\d+/g)?.slice(0,3).map(Number);
    return !!rgb && rgb.every(channel=>channel>170);
  };

  const trustedClick = async (element, options = {}) => {
    element.scrollIntoView({block:"center",inline:"center"});
    const rect=element.getBoundingClientRect();
    if(!visible(element) && rect.width === 0 && rect.height === 0) throw new Error("Flow control is hidden.");
    const x = Math.round(rect.left + rect.width / 2);
    const y = Math.round(rect.top + rect.height / 2);
    let response = await chrome.runtime.sendMessage({
      type: "FLOW_TRUSTED_CLICK", x, y, button: options.button || "left", key: Object.prototype.hasOwnProperty.call(options,"key") ? options.key : "Enter"
    }).catch(() => null);
    if (!response?.ok) {
      response = await chrome.runtime.sendMessage({
        t: "click.trusted", x, y, button: options.button || "left"
      }).catch(() => null);
    }
    if (!response?.ok) {
      try { element.click(); } catch {}
    }
    return response || { ok: true };
  };

  const ensureAgentDrawer = async () => {
    if(drawerComposer()) return drawerComposer();
    // Settings has a Memory textarea, not the Agent composer. Only navigate
    // Back when the explicit settings heading and a unique Back are visible.
    const headings=[...document.querySelectorAll('h1,h2,h3,[role="heading"]')].filter(el=>visible(el)&&el.textContent.trim()==='Agent settings');
    if(headings.length===1) {
      const backs=[...document.querySelectorAll('button,[role="button"]')].filter(el=>visible(el)&&el.getBoundingClientRect().left>innerWidth*.45&&(el.getAttribute('aria-label')||'').trim()==='Back');
      if(backs.length!==1) throw Error('Agent settings Back control is missing or ambiguous; inspect Flow.');
      const point=clickablePoint(backs[0]);
      if(!point.ok) throw Error('Agent settings Back control is obstructed; inspect Flow.');
      const result=await chrome.runtime.sendMessage({type:'FLOW_TRUSTED_CLICK',x:point.x,y:point.y,button:'left',key:''});
      if(!result?.ok) throw Error('Agent settings Back outcome unknown; inspect Flow before retrying.');
      for(let i=0;i<30&&!drawerComposer();i++) await new Promise(resolve=>setTimeout(resolve,100));
      if(!drawerComposer()) throw Error('Agent settings Back did not restore the chat composer.');
      return drawerComposer();
    }
    if(window.FlowSuperSync?.openAgentModeExpanded) {
      const opened=await window.FlowSuperSync.openAgentModeExpanded();
      if(opened?.ok) {
        for(let i=0;i<20 && !drawerComposer();i++) await new Promise(resolve=>setTimeout(resolve,150));
        if(drawerComposer()) return drawerComposer();
      }
    }
    const toggle=agentToggle();
    if(!toggle) throw Error("Google Flow Agent pill and Chat Drawer were not found.");
    if(!selected(toggle)) await trustedClick(toggle);
    for(let i=0;i<20 && !expandButton() && !drawerComposer();i++) await new Promise(resolve=>setTimeout(resolve,150));
    if(drawerComposer()) return drawerComposer();
    const expand=expandButton();
    if(!expand) throw Error("Google Flow Agent Expand button was not found.");
    await trustedClick(expand);
    for(let i=0;i<30 && !drawerComposer();i++) await new Promise(resolve=>setTimeout(resolve,150));
    if(!drawerComposer()) throw Error("Google Flow Agent Chat Drawer did not open.");
    return drawerComposer();
  };

  const composer = () => {
    const direct = [...document.querySelectorAll('textarea,input,[contenteditable="true"],[role="textbox"]')]
      .filter(visible)
      .find((element) => /what do you want to create|describe|prompt/i.test(
        `${element.getAttribute("placeholder") || ""} ${element.getAttribute("aria-label") || ""} ${element.getAttribute("data-placeholder") || ""}`
      ));
    if (direct) return direct;
    return [...document.querySelectorAll('textarea,[contenteditable="true"],[role="textbox"]')]
      .filter(visible)
      .sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0] || null;
  };

  const setComposerValue = (element, value) => {
    element.focus();
    element.dispatchEvent(new InputEvent("beforeinput",{bubbles:true,cancelable:true,inputType:"insertText",data:value}));
    if(element.isContentEditable || element.getAttribute("role")==="textbox") {
      const selection=window.getSelection(),range=document.createRange();
      range.selectNodeContents(element);selection.removeAllRanges();selection.addRange(range);
      if(!document.execCommand("insertText",false,value)) {
        element.textContent=value;
        element.dispatchEvent(new InputEvent("input",{bubbles:true,composed:true,inputType:"insertText",data:value}));
      }
    } else {
      const setter=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element),"value")?.set;
      setter?setter.call(element,value):(element.value=value);
      element.dispatchEvent(new InputEvent("input",{bubbles:true,composed:true,inputType:"insertText",data:value}));
    }
    element.dispatchEvent(new Event("input",{bubbles:true,composed:true}));
    element.dispatchEvent(new Event("change",{bubbles:true,composed:true}));
    element.dispatchEvent(new KeyboardEvent("keyup",{key:" ",code:"Space",keyCode:32,which:32,bubbles:true,composed:true}));
  };

  const submitButton = (input) => {
    const isEnabled = b => !b.disabled && b.getAttribute("aria-disabled") !== "true" && !b.classList.contains("disabled");
    const drawer = agentDrawer();
    const insideDrawer = !!drawer && drawer.contains(input);
    const allButtons = [...document.querySelectorAll('button,[role="button"]')].filter(visible);
    const scopeButtons = allButtons
      .filter(button => (insideDrawer ? drawer.contains(button) : !drawer?.contains(button)))
      .filter(button => !insideDrawer || button.getBoundingClientRect().left > innerWidth * 0.45);
    const buttons = scopeButtons.length > 0 ? scopeButtons : allButtons;
    const label = button => `${button.getAttribute("aria-label")||""} ${button.getAttribute("title")||""} ${button.innerText||""}`.trim();

    // Priority 1: Exact Start generation button inside drawer/composer.
    // If multiple candidates exist, fail closed (do not pick an ambiguous or unrelated arrow button).
    const startGenCandidates = buttons.filter(b => isEnabled(b) && /start generation/i.test(label(b)));
    if (startGenCandidates.length === 1) return startGenCandidates[0];
    if (startGenCandidates.length > 1) return null; // Ambiguous Start generation candidates

    // Priority 2: In drawer composer, exact arrow_forward icon if unambiguous
    const arrowCandidates = buttons.filter(b => isEnabled(b) && /^(arrow_forward|arrow_upward)$/i.test(label(b)));
    if (arrowCandidates.length === 1) return arrowCandidates[0];
    if (arrowCandidates.length > 1) return null; // Ambiguous arrow buttons

    // Priority 3: Fallback only when not ambiguous
    const sendSubmitCandidates = buttons.filter(b => isEnabled(b) && /^(send|submit)$/i.test(label(b)));
    if (sendSubmitCandidates.length === 1) return sendSubmitCandidates[0];

    const generateCandidates = buttons.filter(b => isEnabled(b) && /^generate$/i.test(label(b)) && !/concept art|prompts|expand|fullscreen|settings/i.test(label(b)));
    if (generateCandidates.length === 1) return generateCandidates[0];

    return null;
  };

  // A CDP acknowledgement only means an input event was dispatched. It does
  // not prove that the intended control was under the pointer or accepted it.
  const clickablePoint = (element, doc=document) => {
    if(!element || !visible(element) || element.disabled || element.getAttribute('aria-disabled')==='true') return {ok:false,reason:'control unavailable'};
    const r=element.getBoundingClientRect(), x=Math.round(r.left+r.width/2), y=Math.round(r.top+r.height/2);
    if(x<0 || y<0 || x>=innerWidth || y>=innerHeight) return {ok:false,reason:'control outside viewport'};
    const hit=doc.elementFromPoint(x,y);
    if(!hit || (hit!==element && !element.contains(hit))) return {ok:false,reason:'control obscured',x,y,hit:hit?.tagName||'none'};
    return {ok:true,x,y};
  };

  const ensureDirectSettings = async (request) => {
    const ratio=String(request.aspectRatio||"").trim();
    if(ratio && !["16:9","4:3","1:1","3:4","9:16"].includes(ratio))
      throw Error("Unsupported Flow aspect ratio: "+ratio);
    const settings=()=>{
      return [...document.querySelectorAll('button,[role="button"]')]
        .find(el=>visible(el) && el.getBoundingClientRect().top>innerHeight*0.5 &&
          el.getBoundingClientRect().left<innerWidth*0.75 &&
          /settings trigger/i.test(`${el.getAttribute("aria-label")||""} ${el.getAttribute("title")||""} ${el.innerText||""}`));
    };
    for(let i=0;i<80 && !settings();i++) await new Promise(resolve=>setTimeout(resolve,150));
    const trigger=settings();
    if(!trigger) throw Error("Flow Direct Mode settings button was not found.");
    const optionFor=value=>[...document.querySelectorAll('[role="radio"],mat-button-toggle button')]
      .find(el=>visible(el) && [el.getAttribute("aria-label"),el.innerText,el.textContent]
        .some(label=>new RegExp("(?:^|\\s)"+value+"$","i")
          .test(String(label||"").trim().replace(/\s+/g," "))));
    const hasOptions=()=>!!optionFor("Image") && !!optionFor("Video");
    if(!hasOptions()) {
      trigger.click();
      for(let i=0;i<30 && !hasOptions();i++) await new Promise(resolve=>setTimeout(resolve,100));
      if(!hasOptions()) {
        await trustedClick(trigger);
        for(let i=0;i<30 && !hasOptions();i++) await new Promise(resolve=>setTimeout(resolve,100));
      }
      if(!hasOptions()) throw Error("Flow generation settings did not open.");
    }
    const choose=async (value) => {
      let option=null;
      for(let i=0;i<20 && !option;i++) {
        option=optionFor(value);
        if(!option) await new Promise(resolve=>setTimeout(resolve,100));
      }
      if(!option) throw Error("Flow setting not found: "+value);
      const isSelected=()=>option.getAttribute("aria-checked")==="true" ||
        option.closest('mat-button-toggle')?.classList.contains('mat-button-toggle-checked');
      if(!isSelected()) {
        option.click();
        for(let i=0;i<10 && !isSelected();i++) await new Promise(resolve=>setTimeout(resolve,100));
        if(!isSelected()) {
          await trustedClick(option);
          for(let i=0;i<10 && !isSelected();i++) await new Promise(resolve=>setTimeout(resolve,100));
        }
        if(!isSelected()) throw Error("Flow setting did not take effect: "+value);
      }
    };
    await choose(request.mediaType==="video"?"Video":"Image");
    if(ratio) await choose(ratio);
    if(ratio && optionFor(ratio)?.getAttribute("aria-checked")!=="true")
      throw Error("Flow aspect ratio was not confirmed: "+ratio);
    if(hasOptions()) trigger.click();
  };

  const mediaCount = () => mediaCandidates().length;

  const mediaCandidates = () => {
    const found=[];
    const seen=new Set();
    if(window.FlowSuperSync?.detectAllCenterGridCards) {
      for(const c of window.FlowSuperSync.detectAllCenterGridCards()) {
        const u = c.mediaEl?.currentSrc || c.mediaEl?.src;
        if(u && !seen.has(u)) { seen.add(u); found.push({url:u, mediaType:c.type||"image",card:c.el,status:c.status}); }
      }
    }
    for(const img of document.querySelectorAll("img[src]")) {
      const u = img.currentSrc || img.src;
      if(!u || seen.has(u)) continue;
      if(Math.max(img.naturalWidth || 0, img.naturalHeight || 0) >= 350 || u.includes('/asb/')) {
        seen.add(u);
        found.push({url: u, mediaType: "image"});
      }
    }
    for(const video of document.querySelectorAll("video")) {
      const url=video.currentSrc||video.src||video.querySelector("source[src]")?.src;
      if(url && !seen.has(url)) { seen.add(url); found.push({url, mediaType:"video"}); }
    }
    for(const canvas of document.querySelectorAll("canvas")) {
      if(canvas.width<=256 || canvas.height<=256) continue;
      try {
        const u = canvas.toDataURL("image/png");
        if(!seen.has(u)) { seen.add(u); found.push({url: u, mediaType: "image"}); }
      } catch {}
    }
    return found;
  };

  const chatSnapshot = () => {
    const cardCount=activeRun?.existingMedia ? mediaCandidates().filter(media=>!activeRun.existingMedia.has(media.url)).length : mediaCandidates().length;
    const root=agentDrawer();
    // Some Flow builds expose the expanded drawer without a semantic wrapper.
    // Its visible message paragraphs are in the right-hand panel, just as in inspect_ui.
    const fallback=!root && window.FlowSuperSync?.collectFlowHudState?.()?.isAgentExpanded;
    if(!root && !fallback) return {agentChatOpen:false,agentChatMessages:[],lastAgentReply:"",hasError:false,generatedCardCount:cardCount};
    const nodes=root ? [...root.querySelectorAll('[data-message-author-role],[data-testid*="message"],[class*="message"]')].filter(visible) : [];
    const fallbackText=fallback ? [...document.querySelectorAll('p,h3,h4,[role="alert"]')].filter(el=>visible(el)&&el.getBoundingClientRect().left>=innerWidth*.62).map(el=>el.innerText) : [];
    const messages=[...new Set((nodes.length?nodes.map(node=>node.innerText):root?root.innerText.split(/\n\s*\n/):fallbackText)
      .map(value=>(value||"").trim()).filter(Boolean))].slice(-50).map(value=>value.slice(0,1500));
    const lastAgentReply=messages[messages.length-1]||"";
    return {agentChatOpen:true,agentChatMessages:messages,lastAgentReply,
      hasError:/response was cancelled|policy block|blocked by policy|generation failed|unable to generate|not an? aspect ratio supported|aspect ratio (?:is )?not supported|error:/i.test(lastAgentReply),
      generatedCardCount:cardCount};
  };

  // This acknowledgement is scoped to the visible Agent conversation, not a
  // project-wide flag: changing sessions requires a fresh instruction.
  const namingInstruction = 'For all future scene prompts, rename each generated image or video to its Scene number. For variants use Scene 1A, 1B, 1C and so on. Ask if unclear. Do not generate now. Reply SCENE_NAMING_READY.';
  const namingAcknowledged = messages => messages.some(m=>/^SCENE_NAMING_READY(?:\b|\s|[.!:,;-])/i.test(String(m||'').trim()));
  const ensureNamingInstruction = async () => {
    const input=await ensureAgentDrawer();
    if(namingAcknowledged(chatSnapshot().agentChatMessages||[])) return;
    if(String(input.value ?? input.innerText ?? '').trim()) throw Error('Naming instruction not sent: the Agent composer contains a draft. Preserve it and initialize naming first.');
    const ingredients=[...document.querySelectorAll('button,[role="button"]')].filter(el=>visible(el)&&/^ingredient$/i.test(el.getAttribute('aria-label')||''));
    if(ingredients.length) throw Error('Naming instruction must be initialized before attaching references. Existing ingredients were preserved; initialize it in Agent chat first.');
    const before=new Set(chatSnapshot().agentChatMessages||[]);
    setComposerValue(input,namingInstruction);
    let point=null,last=null,stable=0;
    for(let i=0;i<60;i++) {
      if(String(input.value ?? input.innerText ?? '').replace(/\s+/g,' ').trim()!==namingInstruction.replace(/\s+/g,' ').trim()) throw Error('Naming instruction draft changed; inspect before retrying.');
      const send=submitButton(input);
      if(send && i===0) send.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      point=clickablePoint(send);
      if(point.ok&&last&&point.x===last.x&&point.y===last.y) stable++; else stable=0;
      last=point.ok?{x:point.x,y:point.y}:null;
      if(stable>=3)break;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    if(stable<3||!point?.ok) throw Error('Naming instruction send unavailable; draft preserved.');
    const sent=await chrome.runtime.sendMessage({type:'FLOW_TRUSTED_CLICK',x:point.x,y:point.y,button:'left',key:''});
    if(!sent?.ok) throw Error('Naming instruction outcome unknown; inspect chat before retrying.');
    for(let i=0;i<300;i++) {
      const fresh=(chatSnapshot().agentChatMessages||[]).filter(m=>!before.has(m));
      if(namingAcknowledged(fresh)) return;
      await new Promise(resolve=>setTimeout(resolve,200));
    }
    throw Error('Naming instruction sent, but Agent acknowledgement was not verified. Inspect chat before generation or retrying.');
  };

  const promptText = (request) => {
    const ratio=request.aspectRatio ? `Aspect ratio: ${request.aspectRatio}\n\n` : '';
    const model=request.mode==='agent' && request.requestedModel ? `Use the model ${request.requestedModel}.\n\n` : '';
    const medium=request.mediaType==='video'?'video':'image';
    const count=request.prompts.length;
    const durations=medium==='video'?request.prompts.map((prompt,index)=>{
      const matches=String(prompt).match(/\b\d+(?:\.\d+)?\s*(?:seconds?|secs?)\b/gi)||[];
      const scene=String(prompt).trim().match(/^Scene\s+(\d+)\b/i);
      return matches.length===1?(count===1?matches[0]:`Scene ${scene?scene[1]:index+1}: ${matches[0]}`):'';
    }).filter(Boolean):[];
    const duration=durations.length?`Duration: ${durations.join('; ')}.\n\n`:'';
    const quantity=count===1
      ? `Generate exactly one ${medium} for this scene, with no extra variants, unless the request explicitly specifies another quantity.\n\n`
      : `Generate exactly ${count} ${medium}s in total: one ${medium} for each of the ${count} scenes, with no extra variants, unless a scene explicitly specifies another quantity.\n\n`;
    if(count===1)return ratio+duration+model+quantity+request.prompts[0];
    const lines=request.prompts.map((prompt,index)=>/^Scene\s+\d+\b/i.test(String(prompt).trim())?String(prompt).trim():`Scene ${index+1}: ${String(prompt).trim()}`);
    return ratio+duration+model+quantity+`Generate all the following ${medium} scenes in one batch:\n\n`+lines.join('\n\n');
  };

  const cancellationCount = text => (String(text||'').match(/response was cancell?ed\b/gi)||[]).length;
  const batchReadyForRename = ({messages, baseline, readyCount, generatingCount, expected, busy}) =>
    !busy && generatingCount===0 && readyCount>=expected && messages.some(message =>
      !baseline.has(message) && (/\b(?:i(?:'|’)ve|i have)\s+(?:successfully\s+)?(?:generated|created)\b/i.test(message) || /\b(?:image|video) generations?\b.{0,100}\b(?:have |has )?started\b/i.test(message) || /\bhere (?:are|is)\b.{0,80}\b(?:images?|videos?)\b/i.test(message))
      && /\b(?:images?|videos?)\b/i.test(message));
  const installMonitor = (request, initialMediaCount, existingMedia, baselineCards, baselineApprovals, baselineMessageSet, baselineCancelledCount) => {
    if (observer) observer.disconnect();
    const startedAt = Date.now();
    const deadlineMs=Math.max(600000,request.prompts.length*120000);
    lastSignature = "";
    lastChangeAt = startedAt;
    approvalReported = false;
    approvalAutoClicked = false;
    let lastMediaScan=0;
    let lastChatSignature="";
    const skippedScenes=new Set(), attemptedApprovalControls=new WeakSet();
    let approvalInFlight=false;
    const pendingUrls=new Set(),captureAttempts=new Map();
    const generatedCards=new Set();
    // Preserve baseline labels now; Flow can recycle the same card nodes.
    const baselineCardText=[...baselineCards].map(el=>String(el.innerText||'').replace(/\s+/g,' ').trim());
    let renameRequested=false;
    const projectUrl=location.href;
    function currentCards(){return window.FlowSuperSync?.detectAllCenterGridCards?.()||[];}
    function observeGeneratingCards(){
      if(location.href!==projectUrl)return;
      for(const card of currentCards())if(card.el&&!baselineCards.has(card.el)&&card.status==='GENERATING')generatedCards.add(card.el);
      // Some Flow placeholders have no image until ready, so retain the same
      // stable grid/card node when its progress indicator appears.
      for(const el of document.querySelectorAll('[data-card-id],.asset-card,[role="gridcell"],.media-card,figure,article')){
        if(baselineCards.has(el)||!visible(el))continue;
        const rect=el.getBoundingClientRect();if(rect.left<75||rect.width<80||rect.width>520||rect.height<90||rect.height>680)continue;
        if(el.querySelector('[role="progressbar"],.spinner,.shimmer')||/\b(generating|creating|loading)\b|\b\d{1,3}%/.test((el.innerText||'').toLowerCase()))generatedCards.add(el);
      }
    }
    const tick = () => {
      if (activeRun?.runId !== request.runId) return;
      if(location.href!==projectUrl){report(request.runId,'needs_attention',{message:'Flow project changed during generation. Result was not attributed.'});activeRun=null;observer?.disconnect();return;}
      // A new explicit Flow cancellation is distinct from merely stopping the CLI.
      // The remote media outcome can still be uncertain, so never resubmit here.
      if(request.mode==='agent' && cancellationCount(document.body?.innerText)>baselineCancelledCount) {
        report(request.runId,'stopped',{message:'Flow reported the agent response was cancelled; any already accepted media may still finish. Inspect Flow before retrying.'});
        activeRun=null;observer?.disconnect();return;
      }
      // Only a fresh, enabled, unambiguous one-time approval for this run is actionable.
      // Old in-chat groups remain visible but disabled after their request times out.
      const candidates = new Set();
      const approvalNodes = [...document.querySelectorAll('[role="dialog"],mat-dialog-container,[aria-modal="true"],[role="radiogroup"],fieldset')]
        .filter(node => visible(node) && !baselineApprovals.has(node));
      for (const node of approvalNodes) {
        const label=node.getAttribute('aria-label')||'';
        const text=(node.innerText||'').replace(/\s+/g,' ');
        const typeMatches=(request.mediaType==='video' && !/\bimage\b/i.test(text)) || (request.mediaType==='image' && !/\bvideo\b/i.test(text));
        if(!typeMatches || !(/credit/i.test(text)||/permission/i.test(label)) || !/image|video|generat|approve/i.test(text)) continue;
        for(const button of node.querySelectorAll('button,[role="button"],[role="radio"]')) {
          const label=(button.getAttribute('aria-label')||button.innerText||'').trim();
          if(visible(button)&&!button.disabled&&button.getAttribute('aria-disabled')!=='true'&&/\b(approve|approved)$/i.test(label)&&!/always/i.test(label)) candidates.add(button);
        }
      }
      if(candidates.size===1) {
        const oneTime=[...candidates][0];
        // A named model must be confirmed in a new Flow reply, not merely echoed
        // in the user's prompt or an older conversation message.
        if(request.requestedModel) {
          const wanted=request.requestedModel.toLowerCase().replace(/\s+/g,' ').trim();
          const verified=(chatSnapshot().agentChatMessages||[]).filter(m=>!baselineMessageSet.has(m)).some(m=>{
            const text=String(m).toLowerCase().replace(/\s+/g,' ');
            const escaped=wanted.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
            const selection=new RegExp('\\busing\\s+(?:your\\s+)?(?:default\\s+)?(?:(?:image|video)\\s+)?(?:model\\s*[,::\\-]?\\s*)?'+escaped+'(?![a-z0-9])','i');
            return /(?:i(?:'|’)ll|i will|i(?:'|’)m going to|i am going to) generate\b/.test(text) && selection.test(text);
          });
          if(!verified) {
            if(!approvalReported){report(request.runId,'approval_required',{message:'Requested model is not confirmed in a new Flow reply. Inspect the model and cost before approving.'});approvalReported=true;}
            return;
          }
        }
        if(!approvalInFlight && !attemptedApprovalControls.has(oneTime)) {
          approvalInFlight=true;
          void (async()=>{
            try {
              oneTime.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
              // Allow Flow to finish its scroll/layout before reading coordinates.
              await Promise.race([new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))),new Promise(resolve=>setTimeout(resolve,120))]);
              if(activeRun?.runId!==request.runId || !oneTime.isConnected) return;
              const name=(oneTime.getAttribute('aria-label')||oneTime.innerText||'').trim();
              if(!/^approve$/i.test(name) || oneTime.disabled || oneTime.getAttribute('aria-disabled')==='true' || oneTime.getAttribute('aria-checked')==='true') return;
              const point=clickablePoint(oneTime);
              // Preflight failures send no input; later mutations/timer retry safely.
              if(!point.ok) return;
              attemptedApprovalControls.add(oneTime);
              const reply=await chrome.runtime.sendMessage({type:'FLOW_TRUSTED_CLICK',x:point.x,y:point.y,button:'left',key:''});
              // A bridge acknowledgement is dispatch only. Never resend an uncertain click.
              if(!reply?.ok){report(request.runId,'approval_required',{message:'Approval click outcome unknown; inspect Flow before retrying.'});return;}
              for(let i=0;i<20;i++) {
                if(!oneTime.isConnected || !visible(oneTime) || oneTime.disabled || oneTime.getAttribute('aria-disabled')==='true' || oneTime.getAttribute('aria-checked')==='true') {
                  approvalAutoClicked=true;
                  report(request.runId,'progress',{message:'One-time approval state changed; checking generation.'});return;
                }
                await new Promise(resolve=>setTimeout(resolve,100));
              }
              report(request.runId,'approval_required',{message:'Approval was dispatched but Flow did not confirm it; inspect before retrying.'});
            } catch(error) {report(request.runId,'approval_required',{message:'Approval outcome unknown; inspect Flow before retrying: '+String(error)});}
            finally {approvalInFlight=false;}
          })();
        }
      } else if(candidates.size>1 && !approvalReported) {
        report(request.runId,'approval_required',{message:'Multiple possible one-time approvals are visible; inspect Flow before choosing.'});approvalReported=true;
      }
      observeGeneratingCards();
      if(request.mode==="agent") {
        const chat=chatSnapshot();
        chat.generatedCardCount=mediaCandidates().filter(media=>!existingMedia.has(media.url)).length;
        const signature=JSON.stringify(chat);
        if(signature!==lastChatSignature) {
          lastChatSignature=signature;
          if(chat.hasError) {
            const blocked=/policy|safety|blocked|unable to generate/i.test(chat.lastAgentReply||"");
            const sceneMatch=(chat.lastAgentReply||"").match(/\bScene\s+(\d+)\b/i);
            const blockedIndex=sceneMatch?Number(sceneMatch[1])-1:-1;
            if(blocked && blockedIndex>=0 && blockedIndex<request.prompts.length && !skippedScenes.has(blockedIndex)) {
              skippedScenes.add(blockedIndex);
              const skipped=[...skippedScenes].sort((a,b)=>a-b).map(i=>`Scene ${i+1}`);
              report(request.runId,"progress",{message:`SKIPPED_SCENES: ${skipped.join(", ")}; continuing remaining scenes.`,skippedScenes:skipped});
              report(request.runId,"needs_attention",{message:'A scene was blocked. Inspect Flow; no replacement was submitted.',skippedScenes:skipped});
              activeRun=null;observer?.disconnect();
              return;
            }
            if(!(blocked && skippedScenes.has(blockedIndex))) {
              report(request.runId,"needs_attention",{message:chat.lastAgentReply,observedMedia:chat.generatedCardCount,skippedScenes:[...skippedScenes].map(i=>`Scene ${i+1}`)});
              activeRun=null;
              observer?.disconnect();
              return;
            }
          }
          if(!chat.hasError) report(request.runId,"chat_sync",chat);
        }
      }
      if(Date.now()-lastMediaScan>=300) {
        lastMediaScan=Date.now();
        const candidates = mediaCandidates();
        const isSingle = request.prompts.length === 1;

        if (isSingle) {
          // Record live readiness only. Generation never fetches or downloads media.
          for(const media of candidates) {
            if(!media.card || !generatedCards.has(media.card) || media.status!=="READY") continue;
            if(String(media.mediaType).toLowerCase()!==request.mediaType || existingMedia.has(media.url)) continue;
            sentUrls.add(media.url);
          }
        } else if(request.mode==='agent' && !renameRequested) {
          // Request scene names only after a fresh completion reply and all
          // observed run cards have stopped generating. Names are not proof of
          // identity; the downstream ZIP importer still validates each scene.
          const cards=currentCards().filter(card=>card.el&&!baselineCards.has(card.el) && String(card.type||'').toLowerCase()===request.mediaType);
          const busy=[...document.querySelectorAll('button,[role="button"]')].some(el=>visible(el)&&/^(stop|stop generation|cancel generation)$/i.test((el.getAttribute('aria-label')||el.innerText||'').trim()));
          if(batchReadyForRename({messages:chatSnapshot().agentChatMessages,baseline:baselineMessageSet,readyCount:cards.filter(card=>card.status==='READY').length,generatingCount:cards.filter(card=>card.status==='GENERATING').length,expected:request.prompts.length-skippedScenes.size,busy})) {
            renameRequested=true;
            (async()=>{
              const input=await ensureAgentDrawer();
              if(String(input.value ?? input.innerText ?? '').trim()) throw Error('Flow composer is not empty; preserving its contents.');
              const sceneIds=request.prompts.map((p,i)=>String(p).match(/^\s*Scene\s+(\d+)\b/i)?.[1] || String(i+1));
              const text='Rename only this batch by matching outputs to their scene prompts ('+sceneIds.map(id=>'Scene '+id).join(', ')+'). For multiple outputs of one scene use Scene 1A, Scene 1B, etc. Preserve unrelated assets and report ambiguity.';
              setComposerValue(input,text);
              // Flow enables Send asynchronously after the composer updates.
              // Reacquire and hit-test a stable control; never repeat a dispatched click.
              let send=null, point=null, last=null, stable=0;
              for(let i=0;i<50;i++) {
                if(String(input.value ?? input.innerText ?? '').replace(/\s+/g,' ').trim()!==text.replace(/\s+/g,' ').trim()) throw Error('Rename draft changed; preserving composer.');
                send=submitButton(input); point=clickablePoint(send);
                if(point.ok && last && point.x===last.x && point.y===last.y) stable++; else stable=0;
                last=point.ok?{x:point.x,y:point.y}:null;
                if(stable>=3) break;
                await new Promise(resolve=>setTimeout(resolve,100));
              }
              if(stable<3 || !point?.ok)throw Error('Rename send control unavailable; draft preserved.');
              const clicked=await chrome.runtime.sendMessage({type:'FLOW_TRUSTED_CLICK',x:point.x,y:point.y,button:'left',key:''});
              if(!clicked?.ok)throw Error('Rename submission outcome is unknown.');
              for(let i=0;i<100;i++) {
                await new Promise(resolve=>setTimeout(resolve,500));
                const ready=currentCards().filter(card=>String(card.type||'').toLowerCase()===request.mediaType && card.status==='READY');
                const matchesName=(text,id)=>new RegExp('(?:^|\\s)Scene\\s+'+id+'$','i').test(String(text||'').replace(/\s+/g,' ').trim());
                const unambiguous=sceneIds.every(id=>!baselineCardText.some(text=>matchesName(text,id)) && ready.filter(card=>matchesName(card.name,id)).length===1);
                const renameReply=chatSnapshot().agentChatMessages.some(m=>!baselineMessageSet.has(m) && /\brenamed\b/i.test(m) && sceneIds.every(id=>new RegExp('\\bScene\\s+'+id+'\\b','i').test(m)));
                if(unambiguous && renameReply) {
                  report(request.runId,'completed',{liveReady:true,observedMedia:sceneIds.length,message:'Batch is live in Flow and scene names were verified. No files were downloaded.'});return;
                }
              }
              report(request.runId,'needs_attention',{message:'Scene rename requested once, but card names could not be verified. Inspect Flow before retrying.'});
            })().catch(error=>report(request.runId,'needs_attention',{message:'Could not request scene renaming: '+String(error)+' Inspect Flow before retrying.'})).finally(()=>{activeRun=null;observer?.disconnect();});
            return;
          }
        }
      }
      const body = (document.body?.innerText || "").slice(-8000);
      const signature = `${body.slice(-1800)}|${mediaCount()}`;
      if (signature !== lastSignature) {
        lastSignature = signature;
        lastChangeAt = Date.now();
        report(request.runId, "progress", {
          // Elapsed time is not generation progress. Never invent a percentage.
          message: generatedCards.size ? "Observed a new generating card; waiting for its result." : "Waiting for a new generating card associated with this submission.",
          observedMedia: sentUrls.size
        });
      }
      const expected = request.prompts.length-skippedScenes.size;
      const observed = sentUrls.size;
      const busy=[...document.querySelectorAll('button,[role="button"]')].some(el=>visible(el) &&
        /^(stop|stop generation|cancel generation)$/i.test((el.getAttribute('aria-label')||el.innerText||'').trim()));
      const completedReply=sentUrls.size>=expected && request.mode==='agent' && chatSnapshot().agentChatMessages.some(message=>
        !baselineMessageSet.has(message) && /\b(?:i(?:'|’)ve|i have)\s+(?:successfully\s+)?(?:generated|created)\b/i.test(message));
      const settleMs=completedReply?1500:12000;
      if (sentUrls.size >= expected && !pendingUrls.size && !busy && Date.now() - lastChangeAt > settleMs) {
        report(request.runId, "completed", { liveReady: true, observedMedia: observed, message: "Run-associated result is ready in Flow. No file was downloaded. SKIPPED_SCENES: " + ([...skippedScenes].map(i=>`Scene ${i+1}`).join(", ")||"NONE"), skippedScenes:[...skippedScenes].map(i=>`Scene ${i+1}`) });
        activeRun = null;
        observer?.disconnect();
      } else if (Date.now() - startedAt > deadlineMs) {
        report(request.runId, "needs_attention", { observedMedia: observed, message: "No verifiable generating-to-ready card was captured; inspect Flow before retrying. Generation may still finish. SKIPPED_SCENES: " + ([...skippedScenes].map(i=>`Scene ${i+1}`).join(", ")||"NONE"), skippedScenes:[...skippedScenes].map(i=>`Scene ${i+1}`) });
        activeRun = null;
        observer?.disconnect();
      }
    };
    // Coalesce Flow's rapid DOM mutations and yield between scans, keeping
    // the trusted click and acknowledgement timers responsive.
    let tickQueued = false;
    observer = new MutationObserver(() => {
      if (tickQueued) return;
      tickQueued = true;
      setTimeout(() => { tickQueued = false; tick(); }, 0);
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    const timer = setInterval(() => {
      if (!activeRun || activeRun.runId !== request.runId) return clearInterval(timer);
      tick();
    }, 200);
    tick();
  };

  const run = async (request) => {
    if(!Array.isArray(request.prompts)||!request.prompts.length||request.prompts.some(p=>typeof p!=="string"||!p.trim()||/^(?:Scene\s+\d+[:. -]*)?Create a high quality visual scene[.!]?$/i.test(p.trim())))throw new Error("Invalid generation prompt");
    if(activeRun) throw new Error("Google Flow is already handling another request.");
    if(!/^https:\/\/(flow\.google\.com|labs\.google)\//.test(location.href)) throw new Error("Open Google Flow first.");
    if(!composer()) {
      const newProject=[...document.querySelectorAll('button,a,[role="button"]')]
        .find(element=>visible(element) && /(?:\+\s*)?new project/i.test(
          `${element.innerText || ""} ${element.getAttribute("aria-label") || ""}`));
      if(newProject) {
        await trustedClick(newProject);
        for(let i=0;i<80 && !composer();i++) await new Promise(resolve=>setTimeout(resolve,250));
      }
    }
    // Initialize naming before attaching new media, writing the creative prompt,
    // or submitting generation. This applies even to a single scene request.
    await ensureNamingInstruction();
    let input;
    if(request.mode==="agent") input=await ensureAgentDrawer();
    else {
      if(window.FlowSuperSync?.openDirectMode) await window.FlowSuperSync.openDirectMode();
      const drawer=agentDrawer();
      if(drawer) {
        const close=[...drawer.querySelectorAll('button,[role="button"]')].find(button=>
          /close|dismiss/i.test(`${button.getAttribute("aria-label")||""} ${button.getAttribute("title")||""}`));
        if(close) await trustedClick(close);
        for(let i=0;i<20 && agentDrawer();i++) await new Promise(resolve=>setTimeout(resolve,150));
      }
      const toggle=agentToggle();
      if(toggle && selected(toggle)) await trustedClick(toggle);
      await ensureDirectSettings(request);
      input=[...document.querySelectorAll('textarea,input,[contenteditable="true"],[role="textbox"]')]
        .filter(el=>visible(el) && el.getBoundingClientRect().left<innerWidth*0.75)
        .find(el=>/what do you want to create|describe|prompt/i.test(
          `${el.getAttribute("placeholder")||""} ${el.getAttribute("aria-label")||""} ${el.getAttribute("data-placeholder")||""}`))
        || composer();
    }
    if(!input) throw new Error("Google Flow prompt box was not found.");
    const existingMedia=new Set([...document.querySelectorAll("img[src],video[src],video source[src]")]
      .map(node=>node.currentSrc||node.src).filter(Boolean));
    for(const canvas of document.querySelectorAll("canvas")) {
      try { existingMedia.add(canvas.toDataURL("image/png")); } catch {}
    }
    const beforeCards=window.FlowSuperSync?.detectAllCenterGridCards?.()||[];
    if(beforeCards.some(c=>c.status==='GENERATING'))throw Error('Another Flow generation is already visible; wait for it to finish before submitting.');
    const baselineCards=new Set([...beforeCards.map(c=>c.el),...document.querySelectorAll('[data-card-id],.asset-card,[role="gridcell"],.media-card,figure,article')]);
    activeRun={runId:request.runId,existingMedia,mediaType:request.mediaType};
    sentUrls.clear();
    const initialMediaCount=mediaCount();
    const text=promptText(request);
    setComposerValue(input,text);
    let send=null;
    for(let i=0;i<30;i++) {
      send=submitButton(input);
      if(send && !send.disabled && send.getAttribute("aria-disabled")!=="true") break;
      input.dispatchEvent(new Event("input",{bubbles:true,composed:true}));
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    const actual=String(input.value ?? input.innerText ?? "").replace(/\r\n/g,"\n").trim();
    // Contenteditable serializes paragraph breaks differently from the inserted
    // string. Compare all words while ignoring only layout whitespace.
    const comparablePrompt=value=>String(value).replace(/\s+/gu," ").trim();
    if(comparablePrompt(actual)!==comparablePrompt(text) || !send || send.disabled || send.getAttribute("aria-disabled")==="true"){
      activeRun=null;throw new Error("Prompt mismatch or disabled submit. No generation submitted.");
    }
    const baselineChat = request.mode === "agent" ? chatSnapshot() : null;
    const baselineCancelledCount = cancellationCount(document.body?.innerText);
    const baselineMessageCount = baselineChat ? (baselineChat.agentChatMessages || []).length : 0;
    const baselineMessageSet = new Set(baselineChat ? (baselineChat.agentChatMessages || []) : []);
    const baselineApprovals = new Set(
      [...document.querySelectorAll('[role="dialog"],mat-dialog-container,[aria-modal="true"],[role="radiogroup"],fieldset')]
        // A disabled historical group can be reused and enabled by Flow later.
        .filter(node => visible(node) && [...node.querySelectorAll('button,[role="button"],[role="radio"]')].some(button => {
          const label=(button.getAttribute('aria-label')||button.innerText||'').trim();
          return visible(button) && !button.disabled && button.getAttribute('aria-disabled')!=='true' && /\b(approve|approved)$/i.test(label) && !/always/i.test(label);
        }))
    );

    // Activate once through the browser input bridge. A click acknowledgement alone
    // is not proof that Flow accepted a generation, so never retry automatically.
    // The expanding composer can animate after input and move the button after
    // coordinates are read. Wait for a stable live control and hit-test before
    // dispatching the one and only trusted click. Never retry after dispatch.
    let point={x:0,y:0}, clickResult;
    if(document.hidden) {
      send=submitButton(input);
      const unchanged=String(input.value ?? input.innerText ?? '').replace(/\s+/gu,' ').trim()===actual.replace(/\s+/gu,' ').trim();
      if(!send || !send.isConnected || !unchanged || document.querySelector('[aria-modal="true"]')) {
        report(request.runId,'needs_attention',{message:'Background submit blocked: composer changed or a dialog needs attention.'});
        activeRun=null;return;
      }
      send.click();
      clickResult={ok:true};
    } else {
    let previousPoint=null, stableSamples=0;
    for(let attempt=0;attempt<40;attempt++) {
      send=submitButton(input);
      if(send && attempt===0) send.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
      point=clickablePoint(send);
      if(point.ok && previousPoint && point.x===previousPoint.x && point.y===previousPoint.y) stableSamples++;
      else stableSamples=0;
      previousPoint=point.ok ? {x:point.x,y:point.y} : null;
      if(stableSamples>=5) break;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    if(stableSamples<5) point={ok:false,reason:'submit control did not stabilize'};
    if(!point?.ok){
      report(request.runId,'needs_attention',{browserPrompt:actual,message:'Submit not attempted: '+(point?.reason||'control unavailable')+'. Inspect the Flow control and retry only after resolving it.'});
      activeRun=null;return;
    }
    clickResult=await chrome.runtime.sendMessage({type:"FLOW_TRUSTED_CLICK",x:point.x,y:point.y,button:"left",key:""}).catch(()=>null);
    }
    if(!clickResult?.ok){
      report(request.runId,'needs_attention',{browserPrompt:actual,message:`Submit outcome is unknown at (${point.x}, ${point.y}); the input bridge did not confirm the click. Inspect Flow before any retry.`});
      activeRun=null;return;
    }
    // Begin observing immediately after the trusted click, not after the
    // acceptance wait. Approval can appear while Flow is still responding.
    installMonitor(request,initialMediaCount,existingMedia,baselineCards,baselineApprovals,baselineMessageSet,baselineCancelledCount);
    const submissionAccepted=()=>{
      const now=String(input.value ?? input.innerText ?? '').replace(/\s+/gu,' ').trim();
      const busy=[...document.querySelectorAll('button,[role="button"]')].some(el=>visible(el)&&/^(stop|stop generation|cancel generation)$/i.test((el.getAttribute('aria-label')||el.innerText||'').trim()));
      // 1. Composer cleared
      if (busy || (!now && comparablePrompt(actual))) return true;

      // 2. Generating card appeared
      const nowCards = window.FlowSuperSync?.detectAllCenterGridCards?.() || [];
      if (nowCards.some(c => c.status === 'GENERATING' && !baselineCards.has(c.el))) return true;
      for (const el of document.querySelectorAll('[data-card-id],.asset-card,[role="gridcell"],.media-card,figure,article')) {
        if (!baselineCards.has(el) && visible(el)) {
          if (el.querySelector('[role="progressbar"],.spinner,.shimmer') || /\b(generating|creating|loading)\b|\b\d{1,3}%/.test((el.innerText||'').toLowerCase())) return true;
        }
      }

      // 3. New exact video credit approval dialog or in-drawer radio permission appeared (must NOT be pre-existing)
      const currentApprovals = [...document.querySelectorAll('[role="dialog"],mat-dialog-container,[aria-modal="true"],[role="radiogroup"],fieldset')]
        .filter(node => visible(node) && !baselineApprovals.has(node));
      for (const approvalNode of currentApprovals) {
        const text = (approvalNode.innerText || "").replace(/\s+/g, ' ');
        const typeMatches = (request.mediaType === 'video' && !/\bimage\b/i.test(text)) || (request.mediaType === 'image' && !/\bvideo\b/i.test(text));
        const isCreditApproval = typeMatches && (/credit/i.test(text) || /permission/i.test(approvalNode.getAttribute('aria-label') || '')) && /image|video|generat|approve/i.test(text);
        const hasApproveBtn = [...approvalNode.querySelectorAll('button,[role="button"],[role="radio"]')].some(b => {
          const l = (b.getAttribute('aria-label') || b.innerText || '').trim();
          return visible(b) && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && (/\b(approve|approved)$/i.test(l) && !/always/i.test(l));
        });
        if (isCreditApproval && hasApproveBtn) return true;
      }

      // 4. In Agent Mode: Observe exact newly observed user message containing complete submitted prompt or all full scene texts
      if (request.mode === "agent") {
        const currentChat = chatSnapshot();
        const currentMsgs = currentChat.agentChatMessages || [];
        if (currentMsgs.length > baselineMessageCount) {
          const newMsgs = currentMsgs.filter(m => !baselineMessageSet.has(m));
          const normSubmitted = comparablePrompt(text).toLowerCase();
          const normActual = comparablePrompt(actual).toLowerCase();
          const allSceneTexts = (request.prompts || []).map(p => comparablePrompt(p).toLowerCase());

          const matchesCompletePrompt = newMsgs.some(m => {
            const normMsg = comparablePrompt(m).toLowerCase();
            if (normMsg.includes(normSubmitted) || normMsg.includes(normActual)) return true;
            if (allSceneTexts.length > 0 && allSceneTexts.every(scene => normMsg.includes(scene))) return true;
            return false;
          });

          if (matchesCompletePrompt) return true;
        }
      }

      return false;
    };
    for(let i=0;i<50&&!submissionAccepted();i++) await new Promise(resolve=>setTimeout(resolve,100));
    if(activeRun?.runId!==request.runId) return;
    if(!submissionAccepted() && !approvalAutoClicked){
      report(request.runId,'needs_attention',{browserPrompt:actual,message:`Submit was attempted once at (${point.x}, ${point.y}), but Flow acceptance was not confirmed (no clear, no new message, no generating card or approval). Inspect this run and composer before retrying.`});
      activeRun=null;observer?.disconnect();return;
    }
    report(request.runId,"submitted",{browserPrompt:actual,message:"Submit activated once and a valid Flow acceptance state (cleared, new chat, approval or generating card) was observed; result identity remains unverified."});
    // The monitor was installed immediately after the single trusted click.
  };

  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if(message?.type==="flow-agent:chat-snapshot") {
      respond({ok:true,chat:chatSnapshot()});
      return;
    }
    if(message?.type==="flow-agent:chat-sync") {
      ensureAgentDrawer().then(()=>{
        const chat=chatSnapshot();
        report(message.runId||activeRun?.runId,"chat_sync",chat);
        respond({ok:true,chat});
      }).catch(error=>respond({ok:false,error:String(error)}));
      return true;
    }
    if(message?.type==="flow-agent:chat-send") {
      (async()=>{
        const input=await ensureAgentDrawer();
        if(String(input.value ?? input.innerText ?? '').trim()) throw Error('Agent composer is not empty; draft preserved.');
        setComposerValue(input,message.text);
        let point=null,last=null,stable=0;
        for(let i=0;i<50;i++) {
          if(String(input.value ?? input.innerText ?? '').replace(/\s+/g,' ').trim()!==String(message.text).replace(/\s+/g,' ').trim()) throw Error('Agent draft changed; preserving it.');
          point=clickablePoint(submitButton(input));
          if(point.ok&&last&&point.x===last.x&&point.y===last.y)stable++;else stable=0;
          last=point.ok?{x:point.x,y:point.y}:null;
          if(stable>=3)break;
          await new Promise(resolve=>setTimeout(resolve,100));
        }
        if(stable<3||!point?.ok) throw Error('Agent send unavailable; draft preserved.');
        const clicked=await chrome.runtime.sendMessage({type:'FLOW_TRUSTED_CLICK',x:point.x,y:point.y,button:'left',key:''});
        if(!clicked?.ok)throw Error('Send outcome unknown; inspect chat before retrying.');
        await new Promise(r=>setTimeout(r,200));
        report(message.runId||activeRun?.runId,"chat_sync",chatSnapshot());
        return {ok:true};
      })().then(respond).catch(error=>respond({ok:false,error:String(error)}));
      return true;
    }
    if(message?.type==="flow-agent:bulk-scan") {
      respond({ok:true,media:mediaCandidates().filter(item=>item.url).map(item=>({url:item.url,mediaType:item.mediaType}))});
      return;
    }
    if (message?.type === "flow-agent:start") {
      run(message.request).then(() => respond({ ok: true })).catch((error) => {
        activeRun = null;
        respond({ ok: false, error: error instanceof Error ? error.message : String(error) });
      });
      return true;
    }
    if (message?.type === "flow-agent:release" && activeRun?.runId === message.runId) {
      // Reset our monitoring only: do not cancel or resubmit the remote generation.
      activeRun = null; observer?.disconnect(); respond({ok:true}); return;
    }
    if (message?.type === "flow-agent:stop" && activeRun?.runId === message.runId) {
      const stop = [...document.querySelectorAll('button,[role="button"]')].find((button) =>
        visible(button) && /stop|cancel/i.test(`${button.getAttribute("aria-label") || ""} ${button.innerText || ""}`));
      stop?.click();
      activeRun = null;
      observer?.disconnect();
      report(message.runId, "stopped", { message: "Agent monitoring stopped; a Flow generation already accepted may still finish." });
      respond({ ok: true });
    }
  });

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.__faNet !== true || event.data.kind !== "media-ready") return;
    const url = event.data.url;
    if (!activeRun || typeof url !== "string" || activeRun.existingMedia.has(url) || sentUrls.has(url)) return;
    // A page-wide network event has no job identity and can belong to old media
    // loaded on hover. Only the scoped monitor may accept generation results.
    return;
  });
  void PREFIX;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      submitButton,
      promptText,
      batchReadyForRename,
      namingAcknowledged,
      clickablePoint,
      comparablePrompt: value => String(value).replace(/\s+/gu, " ").trim()
    };
  }
})();
