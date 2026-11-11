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
    .find((element) => visible(element) && /^\s*agent\s*$/i.test(element.innerText || element.getAttribute("aria-label") || ""));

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
    .find(el=>/expand|fullscreen|open chat/i.test(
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
      type: "FLOW_TRUSTED_CLICK", x, y, button: options.button || "left", key: options.key || "Enter"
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
    const drawer=agentDrawer();
    const insideDrawer=!!drawer && drawer.contains(input);
    const allButtons=[...document.querySelectorAll('button,[role="button"]')].filter(visible);
    const scopeButtons=allButtons
      .filter(button=>(insideDrawer ? drawer.contains(button) : !drawer?.contains(button)))
      .filter(button=>!insideDrawer || button.getBoundingClientRect().left>innerWidth*0.55);
    const buttons = scopeButtons.length > 0 ? scopeButtons : allButtons;
    const label=button=>`${button.getAttribute("aria-label")||""} ${button.getAttribute("title")||""} ${button.innerText||""}`;
    const nearest=list=>{
      const enabled = list.filter(isEnabled);
      const pool = enabled.length > 0 ? enabled : list;
      return pool.sort((a,b)=>Math.abs(a.getBoundingClientRect().top-input.getBoundingClientRect().top)-Math.abs(b.getBoundingClientRect().top-input.getBoundingClientRect().top))[0];
    };
    return nearest(buttons.filter(button=>/start generation|arrow_forward|arrow_upward/i.test(label(button))))
      || nearest(buttons.filter(button=>/^(send|submit)$/i.test(label(button).trim())))
      || nearest(buttons.filter(button=>/generate/i.test(label(button)) && !/concept art|prompts|expand|fullscreen|settings/i.test(label(button))))
      || nearest(allButtons.filter(button=>/start generation|arrow_forward|arrow_upward|send|submit/i.test(label(button))))
      || null;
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
        if(u && !seen.has(u)) { seen.add(u); found.push({url: u, mediaType: c.type || "image"}); }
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
    if(!root) return {agentChatOpen:false,agentChatMessages:[],lastAgentReply:"",hasError:false,generatedCardCount:cardCount};
    const nodes=[...root.querySelectorAll('[data-message-author-role],[data-testid*="message"],[class*="message"]')].filter(visible);
    const messages=[...new Set((nodes.length?nodes.map(node=>node.innerText):root.innerText.split(/\n\s*\n/))
      .map(value=>(value||"").trim()).filter(Boolean))].slice(-50).map(value=>value.slice(0,1500));
    const lastAgentReply=messages[messages.length-1]||"";
    return {agentChatOpen:true,agentChatMessages:messages,lastAgentReply,
      hasError:/response was cancelled|policy block|blocked by policy|generation failed|unable to generate|error:/i.test(lastAgentReply),
      generatedCardCount:cardCount};
  };

  const promptText = (request) => {
    const kind = request.mediaType === "video" ? "video" : "image";
    const ratio = request.aspectRatio ? ` Use a ${request.aspectRatio} aspect ratio for every result.` : "";
    if (request.mode === "direct") return `Create one ${kind} from this prompt.${ratio}\n\n${request.prompts[0]}`;
    const entries = request.prompts.map((prompt, index) => (/^Scene\s+\d+\b/i.test(String(prompt).trim()) ? String(prompt).trim() : `Scene ${index + 1} ${String(prompt).trim()}`)).join("\n");
    return `Use Google Flow Agent to create ${kind}s from this list. Make one result for each numbered prompt; do not skip or combine prompts. Follow any requested sequencing or concurrent scheduling in the prompts.${ratio}\n\n${entries}`;
  };

  const installMonitor = (request, initialMediaCount, existingMedia) => {
    if (observer) observer.disconnect();
    const startedAt = Date.now();
    const deadlineMs=Math.max(600000,request.prompts.length*120000);
    lastSignature = "";
    lastChangeAt = startedAt;
    approvalReported = false;
    let lastMediaScan=0;
    let lastChatSignature="";
    const skippedScenes=new Set();
    const pendingUrls=new Set(),captureAttempts=new Map();
    const tick = () => {
      if (activeRun?.runId !== request.runId) return;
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
              const remaining=request.prompts.slice(blockedIndex+1).map((prompt,offset)=>
                `Scene ${blockedIndex+offset+2} ${String(prompt).trim().replace(/^Scene\s+\d+\s*/i,"")}`);
              if(remaining.length) {
                const input=drawerComposer();
                const send=input&&submitButton(input);
                if(input&&send) {
                  setComposerValue(input,`Skip the blocked Scene ${blockedIndex+1}. Continue only these remaining scenes in order:\n${remaining.join("\n")}`);
                  void trustedClick(send).catch(error=>report(request.runId,"needs_attention",{message:String(error),skippedScenes:skipped}));
                } else report(request.runId,"needs_attention",{message:"Agent composer unavailable after blocked scene.",skippedScenes:skipped});
              }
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
      if(Date.now()-lastMediaScan>=1500) {
        lastMediaScan=Date.now();
        for(const media of mediaCandidates()) {
          if(String(media.mediaType).toLowerCase()!==request.mediaType || existingMedia.has(media.url) || sentUrls.has(media.url) || pendingUrls.has(media.url)) continue;
          const previous=captureAttempts.get(media.url)||{count:0,time:0};
          if(previous.count>=3 || Date.now()-previous.time<15000) continue;
          captureAttempts.set(media.url,{count:previous.count+1,time:Date.now()});
          pendingUrls.add(media.url);
          report(request.runId,"media",media.url.startsWith("data:")
            ? {base64Data:media.url,mediaType:media.mediaType}
            : {url:media.url,mediaType:media.mediaType}).then(result=>{
              if(result?.ok) sentUrls.add(media.url);
            }).finally(()=>pendingUrls.delete(media.url));
        }
      }
      const body = (document.body?.innerText || "").slice(-8000);
      const signature = `${body.slice(-1800)}|${mediaCount()}`;
      if (signature !== lastSignature) {
        lastSignature = signature;
        lastChangeAt = Date.now();
        report(request.runId, "progress", {
          progress: Math.min(95, Math.floor((Date.now() - startedAt) / 15000)),
          message: body.match(/(?:thinking|generating|creating|checking|reviewing)[^\n]*/i)?.[0]?.slice(0, 240) || "Flow Agent is working",
          observedMedia: Math.max(0, mediaCount() - initialMediaCount, sentUrls.size)
        });
      }
      const approval = [...document.querySelectorAll('[role="dialog"],mat-dialog-container,[aria-modal="true"]')]
        .find((node) => visible(node) && /allow|approve|credit|permission|confirm/i.test(node.innerText || ""));
      if (approval) {
        const alwaysApprove = [...approval.querySelectorAll('button,[role="button"]')]
          .find((button) => visible(button) && (button.innerText || button.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().toLowerCase() === "always approve");
        if (request.autoApprove === true && alwaysApprove && !approvalAutoClicked) {
          approvalAutoClicked = true;
          alwaysApprove.click();
          report(request.runId, "approval_autoapproved", { message: "The configured Always approve option was selected in Google Flow." });
        } else if (!(request.autoApprove === true && approvalAutoClicked)) {
          if (!approvalReported) report(request.runId, "approval_required", { message: request.autoApprove === true ? "Always approve was enabled, but that exact option was not found; manual approval is required." : "Google Flow needs an approval in its page before the Agent can continue." });
          approvalReported = true;
        }
      } else {
        approvalReported = false;
        approvalAutoClicked = false;
      }
      const expected = request.prompts.length-skippedScenes.size;
      const observed = Math.max(0, mediaCount() - initialMediaCount, sentUrls.size);
      const busy=[...document.querySelectorAll('button,[role="button"]')].some(el=>visible(el) &&
        /^(stop|stop generation|cancel generation)$/i.test((el.getAttribute('aria-label')||el.innerText||'').trim()));
      if (sentUrls.size >= expected && !pendingUrls.size && !busy && Date.now() - lastChangeAt > 12000) {
        report(request.runId, "completed", { observedMedia: observed, message: "Flow Agent finished the requested batch. SKIPPED_SCENES: " + ([...skippedScenes].map(i=>`Scene ${i+1}`).join(", ")||"NONE"), skippedScenes:[...skippedScenes].map(i=>`Scene ${i+1}`) });
        activeRun = null;
        observer?.disconnect();
      } else if (Date.now() - startedAt > deadlineMs) {
        report(request.runId, "needs_attention", { observedMedia: observed, message: "Capture deadline reached; inspect existing cards before retrying. Generation may still finish. SKIPPED_SCENES: " + ([...skippedScenes].map(i=>`Scene ${i+1}`).join(", ")||"NONE"), skippedScenes:[...skippedScenes].map(i=>`Scene ${i+1}`) });
        activeRun = null;
        observer?.disconnect();
      }
    };
    observer = new MutationObserver(tick);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    const timer = setInterval(() => {
      if (!activeRun || activeRun.runId !== request.runId) return clearInterval(timer);
      tick();
    }, 1500);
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
    // One activation only. Never replay a submission whose outcome is unknown.
    send.click();
    report(request.runId,"submitted",{browserPrompt:actual,message:"Verified composer text and activated submit once."});
    installMonitor(request,initialMediaCount,existingMedia);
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
        setComposerValue(input,message.text);
        let send=submitButton(input);
        const isEnabled=b=>b&&!b.disabled&&b.getAttribute("aria-disabled")!=="true"&&!b.classList.contains("disabled");
        if(send && isEnabled(send)) {
          await trustedClick(send, {key: "Enter"});
        }
        await new Promise(r=>setTimeout(r, 200));
        input.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",code:"Enter",keyCode:13,which:13,bubbles:true,cancelable:true}));
        input.dispatchEvent(new KeyboardEvent("keyup",{key:"Enter",code:"Enter",keyCode:13,which:13,bubbles:true,cancelable:true}));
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
})();
