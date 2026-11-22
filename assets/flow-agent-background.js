const FLOW_AGENT_BRIDGE = "http://127.0.0.1:17841";
let flowAgentActive = null;
let flowAgentSocketLoop = false;
const flowAgentTransfers = new Map();
const flowAgentFileCounts = new Map();
const flowAgentTerminalRuns = new Map();
let flowAgentChat = {agentChatMessages:[],lastAgentReply:"",hasError:false,generatedCardCount:0,agentChatOpen:false};
chrome.runtime.onMessage.addListener((message,_sender,respond) => {
  if(message?.type!=="flow-super:hud") return false;
  flowAgentPost("/update_hud",message.state).then(respond).catch(error=>respond({ok:false,error:String(error)}));
  return true;
});

async function flowAgentPost(path, payload) {
  const response = await fetch(`${FLOW_AGENT_BRIDGE}${path}`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(payload?.base64Data?120000:10000)
  });
  if (!response.ok) throw new Error(`Agent bridge HTTP ${response.status}`);
  const result=await response.json(); if(result.ok===false)throw Error(result.error || "Hub rejected update"); return result;
}

// FLOW_HUB_ZERO_LATENCY_V3
async function detectBrowserBrand() {
  if (navigator.brave && await navigator.brave.isBrave()) return "Brave";
  const ua = navigator.userAgent || "";
  return ua.includes("Edg/") ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : "Chrome";
}
async function flowAgentPresence() {
  const tabs = await chrome.tabs.query({url:["https://flow.google.com/*","https://labs.google/*"]});
  return {version:chrome.runtime.getManifest().version,browser:await detectBrowserBrand(),flowTab:tabs.length>0,loggedIn:tabs.length>0,workerBusy:!!flowAgentActive,activeRunId:flowAgentActive?.runId||"",...flowAgentChat};
}
async function flowAgentSendEvent(message) {
  if(flowAgentTerminalRuns.has(message.runId)) return {ok:true,ignored:true};
  if(message.event==="completed") {
    await Promise.all(flowAgentTransfers.get(message.runId)||[]);
    if(message.liveReady!==true && (flowAgentFileCounts.get(message.runId)||0) < (flowAgentActive?.expected || 1)) {
      message={...message,event:"failed",message:"Flow finished, but no media file was captured. Check the Flow tab and retry."};
    }
  }
  const states = {completed:"completed",failed:"failed",needs_attention:"needs_attention",stopped:"stopped",download_failed:"needs_attention"};
  const payload = {runId:message.runId};
  if(message.event==="submitted" && typeof message.browserPrompt==="string") payload.browserPrompt=message.browserPrompt;
  if(message.message || message.event!=="chat_sync") payload.message=message.message || message.event;
  if(message.event==="chat_sync") {
    Object.assign(payload,flowAgentChat);
    if(flowAgentChat.hasError) {
      payload.status="needs_attention";
      payload.message=flowAgentChat.lastAgentReply || "Flow Agent reported an error.";
    }
  }
  if (states[message.event]) payload.status=states[message.event];
  if (message.progress !== undefined) payload.progress=message.progress;
  if(message.liveReady===true) { payload.liveReady=true; payload.observedMedia=message.observedMedia; }
  if (Array.isArray(message.skippedScenes)) payload.skippedScenes=message.skippedScenes;
  if(states[message.event]) payload.progress=message.event==="completed"?100:payload.progress;
  // Recheck after transfers settle: a failed download must never become success.
  if(flowAgentTerminalRuns.has(message.runId)) return {ok:true,ignored:true};
  const result=await flowAgentPost("/job_update",payload);
  if(["completed","failed","stopped"].includes(states[message.event])) {
    flowAgentTerminalRuns.set(message.runId,states[message.event]);
    while(flowAgentTerminalRuns.size>100) flowAgentTerminalRuns.delete(flowAgentTerminalRuns.keys().next().value);
    flowAgentTransfers.delete(message.runId);
    flowAgentFileCounts.delete(message.runId);
  }
  if (["completed","failed","needs_attention","stopped"].includes(message.event) && flowAgentActive?.runId===message.runId) flowAgentActive=null;
  return result;
}
async function flowAgentUpdatePresence() {
  const tabs=await chrome.tabs.query({url:["https://flow.google.com/*","https://labs.google/*"]});
  const tab=tabs.find(item=>item.active)||tabs[0];
  if(tab?.id) {
    const snapshot=await chrome.tabs.sendMessage(tab.id,{type:"flow-agent:chat-snapshot"}).catch(()=>null);
    if(snapshot?.ok) flowAgentChat=snapshot.chat;
  }
  await flowAgentPost("/heartbeat",await flowAgentPresence());
}
async function flowAgentRunShared(job) {
  if(!globalThis.flowHubQueue)throw Error("Flow executor is not loaded. Reload the extension.");
  const prompts=job.prompts?.length?job.prompts:[job.prompt];
  for(let i=0;i<prompts.length;i++){
    const id=`hub-${job.runId}-${i}`;
    await globalThis.flowHubQueue.enqueue(id,prompts[i],job.mediaType,job.aspectRatio);
    const deadline=Date.now()+25*60*1000;
    let done=false;
    while(Date.now()<deadline){
      const live=await fetch(`${FLOW_AGENT_BRIDGE}/job_status?run_id=${encodeURIComponent(job.runId)}`).then(r=>r.json());
      if(live.status==="cancelled") { await globalThis.flowHubQueue.cancel(id); return; }
      const current=await globalThis.flowHubQueue.get(id);
      if(current?.status==="done"){
        if(!current.files?.length)throw Error("Generation ended without a downloaded file.");
        for(const file of current.files){
          const downloads=await chrome.downloads.search({state:"complete",orderBy:["-startTime"],limit:100});
          const expected=file.path.replace(/\\/g,"/");
          const match=downloads.find(d=>d.filename.replace(/\\/g,"/").endsWith(expected));
          if(!match)throw Error("Downloaded file path could not be resolved: "+file.path);
          await flowAgentPost("/job_update",{runId:job.runId,filePath:match.filename,message:"Saved generated media",status:"running"});
          flowAgentFileCounts.set(job.runId,(flowAgentFileCounts.get(job.runId)||0)+1);
        }
        done=true;break;
      }
      if(["failed","cancelled"].includes(current?.status))throw Error(current.error||current.status);
      await flowAgentPost("/job_update",{runId:job.runId,status:"running",message:"Flow: "+(current?.stage||current?.status||"queued"),progress:Math.min(90,25+Math.floor(i/prompts.length*60))});
      await new Promise(r=>setTimeout(r,1500));
    }
    if(!done)throw Error("Flow generation timed out; inspect the Flow tab before retrying.");
  }
  await flowAgentSendEvent({runId:job.runId,event:"completed",progress:100,message:"Generated and saved all requested files."});
}
async function flowAgentStartJob(job) {
  await flowAgentPost("/job_update",{runId:job.runId,status:"running",message:"Extension received job; locating Flow tab.",progress:12});
  const tabs = await chrome.tabs.query({ url: ["https://flow.google.com/*", "https://labs.google/*"] });
  const tab = tabs.find((candidate) => candidate.active) || tabs.find((candidate) => candidate.id !== undefined)
    || await chrome.tabs.create({url:"https://flow.google.com/",active:true});
  if (!tab?.id) {
    await flowAgentSendEvent({ runId: job.runId, event: "failed", message: "Open Google Flow in Brave or Chrome, then retry." });
    return;
  }
  flowAgentActive = { runId: job.runId, tabId: tab.id, expected: job.prompts?.length || 1 };
  await flowAgentPost("/job_update",{runId:job.runId,status:"running",message:"Extension received job; preparing Flow tab.",progress:15});
  await chrome.tabs.update(tab.id,{active:true});
  await chrome.windows.update(tab.windowId,{focused:true});
  if(tab.status!=="complete") {
    for(let i=0;i<60;i++) {
      const state=await chrome.tabs.get(tab.id);
      if(state.status==="complete") break;
      await new Promise(resolve=>setTimeout(resolve,250));
    }
  }
  const currentTab=await chrome.tabs.get(tab.id);
  if(!/^https:\/\/(?:flow\.google\.com(?:\/|$)|labs\.google\/)/.test(currentTab.url||'')) {
    flowAgentActive=null;
    await flowAgentSendEvent({runId:job.runId,event:"failed",message:"FLOW_TAB_CHANGED_BEFORE_SUBMIT: No generation submitted. Return to the Flow project before retrying."});
    return;
  }
  const prefs = await chrome.storage.local.get("fa:agentAlwaysApprove");
  const request = { ...job, autoApprove: prefs["fa:agentAlwaysApprove"] === true };
  await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["assets/flow_super_sync.js","assets/flow-agent-content.js"] }).catch(() => {});
  // Content may need to wait for an Agent acknowledgement. Resolve safely if
  // the page never replies; a dispatched request must not be repeated.
  let reply = await Promise.race([
    chrome.tabs.sendMessage(tab.id, { type: "flow-agent:start", request }).catch((error) => ({ ok: false, error: error.message })),
    new Promise(resolve=>setTimeout(()=>resolve({ok:false,error:'Start acknowledgement timed out; inspect Flow before retrying.'}),90000))
  ]);
  if(!reply?.ok && /Receiving end does not exist/i.test(reply?.error||"")) {
    for(let i=0;i<60;i++) {
      const state=await chrome.tabs.get(tab.id);
      if(state.status==="complete") break;
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:["assets/flow_super_sync.js","assets/flow-agent-content.js"]});
    reply=await chrome.tabs.sendMessage(tab.id,{type:"flow-agent:start",request}).catch(error=>({ok:false,error:error.message}));
  }
  if (!reply?.ok) {
    if (/message (port|channel) closed|page navigated|acknowledgement timed out/i.test(reply?.error || "")) {
      await flowAgentSendEvent({runId:job.runId,event:"needs_attention",message:"Flow lost the reply after dispatch. Inspect the tab before resubmitting."});
      return;
    }
    await flowAgentSendEvent({ runId: job.runId, event: "failed", message: reply?.error || "Could not start the Flow Agent request." });
    flowAgentActive = null;
    return;
  }
}

async function flowAgentReceiveFile(message, sender) {
  if(typeof message.url==="string" && /^https:\/\/flow\.google\.com\/asb\//.test(message.url))
    message={...message,url:message.url.replace(/=s\d+(?:-[a-z]+)*$/, '=s0')};
  if(flowAgentTerminalRuns.has(message.runId)) return;
  try {
    let base64Data=message.base64Data;
    let mediaType=message.mediaType;
    if(!base64Data) {
      const tabId=sender.tab?.id || flowAgentActive?.tabId;
      if(!tabId) throw Error("Flow tab is unavailable for media capture.");
      try {
        const result=await chrome.scripting.executeScript({
          target:{tabId},world:"MAIN",args:[message.url],
          func:async url=>{
            const response=await fetch(url,{credentials:"include"});
            if(!response.ok) throw Error(`Flow media returned HTTP ${response.status}`);
            const blob=await response.blob();
            return await new Promise((resolve,reject)=>{
              const reader=new FileReader();
              reader.onload=()=>resolve({base64Data:reader.result,mediaType:blob.type});
              reader.onerror=()=>reject(reader.error);
              reader.readAsDataURL(blob);
            });
          }
        });
        if(!result[0]?.result?.base64Data) throw Error("Page media fetch returned no data.");
        base64Data=result[0].result.base64Data;
        mediaType=result[0].result.mediaType || mediaType;
      } catch(pageError) {
        if(message.url.startsWith("blob:")) throw pageError;
        const response=await fetch(message.url,{credentials:"include",signal:AbortSignal.timeout(60000)});
        if(!response.ok) throw Error(`Flow media returned HTTP ${response.status}`);
        const blob=await response.blob();
        mediaType=blob.type || mediaType;
        const bytes=new Uint8Array(await blob.arrayBuffer());
        let binary="";
        for(let offset=0;offset<bytes.length;offset+=32768) binary+=String.fromCharCode(...bytes.subarray(offset,offset+32768));
        base64Data=`data:${mediaType||"application/octet-stream"};base64,${btoa(binary)}`;
      }
    }
    if(flowAgentTerminalRuns.has(message.runId)) return;
    const saved=await flowAgentPost("/job_update",{runId:message.runId,base64Data,mediaType,
      status:"running",progress:90});
    if(saved.is_thumbnail===true) throw Error('Only a video thumbnail was captured; the actual video is still missing.');
    if(!saved.filePath) throw Error('The hub did not confirm a saved media file.');
    flowAgentFileCounts.set(message.runId,(flowAgentFileCounts.get(message.runId)||0)+1);
    return {ok:true};
  } catch (error) {
    await flowAgentSendEvent({ runId: message.runId, event: "download_failed", message: error instanceof Error ? error.message : String(error) });
    return {ok:false,error:String(error)};
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === "flow-agent:event" && (message.runId || message.event==="chat_sync")) {
    if(message.event==="chat_sync") {
      for(const key of Object.keys(flowAgentChat)) if(message[key]!==undefined) flowAgentChat[key]=message[key];
      void flowAgentUpdatePresence().catch(()=>{});
      if(!message.runId) return;
    }
    if (message.event === "media" && (typeof message.url === "string" || typeof message.base64Data === "string")) {
      // Do not automatically fetch or save generation results. Explicit export is separate.
      respond({ok:false,error:"Automatic media capture is disabled; download only on explicit user request."});
      return false;
    } else {
      void flowAgentSendEvent(message).catch(() => {});
    }
  }
});

let flowSuperPollBusy=false;
async function injectGodEyeIntoOpenFlowTabs() {
  const tabs=await chrome.tabs.query({url:["https://flow.google.com/*","https://labs.google/*"]});
  let injectedTabs=0;
  for(const tab of tabs) {
    if(!tab.id) continue;
    try {
      await chrome.scripting.executeScript({target:{tabId:tab.id},world:"MAIN",files:["assets/flow-god-eye-network.js"]});
      await chrome.scripting.executeScript({target:{tabId:tab.id},files:["assets/flow_super_sync.js"]});
      await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>window.FlowSuperSync?.pushGodEyeToRamMirror(true)});
      injectedTabs++;
    } catch(error) { console.warn("Flow God-Eye injection skipped",tab.id,error); }
  }
  return {ok:true,injectedTabs};
}
async function flowAgentPollControl() {
  if(flowSuperPollBusy) return;
  flowSuperPollBusy=true;
  try {
  const reply=await fetch(`${FLOW_AGENT_BRIDGE}/control_poll`,{signal:AbortSignal.timeout(5000)}).then(r=>r.json());
  const control=reply?.control;
  if(!control) return;
  if(control.type==="super_action") {
    const tabs=await chrome.tabs.query({url:["https://flow.google.com/*","https://labs.google/*"]});
    const tab=tabs.find(item=>item.active)||tabs[0];
    let result;
    try {
      if(!tab?.id) throw Error("NO_FLOW_TAB");
      await chrome.scripting.executeScript({target:{tabId:tab.id},files:["assets/flow_super_sync.js"]});
      if(control.action==="god_eye"||control.action==="hud_state"||control.action==="page_vision") {
        const scan=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>window.FlowSuperSync?.pushGodEyeToRamMirror(true)});
        result=scan[0]?.result?{ok:true,...scan[0].result}:{ok:false,error:"GOD_EYE_NOT_INJECTED"};
      } else result=await chrome.tabs.sendMessage(tab.id,{type:"flow-super:action:v2",action:control.action,...control.arguments});
      // A rendered Flow asset can redirect to the media CDN, which an isolated
      // content script cannot fetch. Retry only the explicitly selected assets
      // in the extension context with its existing media host permissions.
      if(control.action==="download_selected_zip" && result?.exported) {
        for(const item of result.exported) {
          if(item.dataUrl || /POSTER_ONLY|NON_VIDEO|NON_IMAGE/.test(item.error||'') || !/^https:\/\/(?:flow\.google\.com\/asb\/|flow-content\.google\/)/.test(item.sourceUrl||"")) continue;
          try {
            const page=await chrome.scripting.executeScript({target:{tabId:tab.id},world:"MAIN",args:[item.sourceUrl,item.mediaType],func:async (url,expectedType)=>{
              const response=await fetch(url,{credentials:"include",signal:AbortSignal.timeout(60000)});
              if(!response.ok) throw Error(`MEDIA_HTTP_${response.status}`);
              const blob=await response.blob();
              if(!blob.size || !/^(image|video)\//.test(blob.type)) throw Error("INVALID_MEDIA_RESPONSE");
              if(expectedType && !blob.type.toLowerCase().startsWith(expectedType.toLowerCase()+"/")) throw Error("MEDIA_TYPE_MISMATCH");
              return await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(blob);});
            }}).catch(()=>[]);
            if(page[0]?.result) {item.dataUrl=page[0].result;item.via="page_source_fetch";delete item.error;continue;}
            const response=await fetch(item.sourceUrl,{credentials:"include",signal:AbortSignal.timeout(60000)});
            if(!response.ok) throw Error(`MEDIA_HTTP_${response.status}`);
            const blob=await response.blob();
            if(!blob.size || !/^(image|video)\//.test(blob.type)) throw Error("INVALID_MEDIA_RESPONSE");
            if(item.mediaType && !blob.type.toLowerCase().startsWith(item.mediaType.toLowerCase()+"/")) throw Error("MEDIA_TYPE_MISMATCH");
            const bytes=new Uint8Array(await blob.arrayBuffer());
            let binary="";
            for(let offset=0;offset<bytes.length;offset+=32768) binary+=String.fromCharCode(...bytes.subarray(offset,offset+32768));
            item.dataUrl=`data:${blob.type};base64,${btoa(binary)}`;
            item.via="extension_source_fetch";
            delete item.error;
          } catch(error) {
            item.error=String(error);
            // Browser downloads can follow authenticated media redirects even
            // when fetch cannot read the CDN response because of CORS.
            if(/=mm,/.test(item.sourceUrl)) {
              try {
                const safeName=String(item.name||'Flow-video').replace(/[^a-z0-9_-]+/gi,'_').slice(0,90);
                const downloadId=await chrome.downloads.download({url:item.sourceUrl,filename:`RAVIX/${safeName}.mp4`,saveAs:false,conflictAction:'uniquify'});
                item.downloadId=downloadId;
                for(let attempt=0;attempt<30;attempt++) {
                  const [download]=await chrome.downloads.search({id:downloadId});
                  if(download?.state==='complete') {item.browserFilePath=download.filename;item.via='browser_download';delete item.error;break;}
                  if(download?.state==='interrupted') throw Error(download.error||'DOWNLOAD_INTERRUPTED');
                  await new Promise(resolve=>setTimeout(resolve,500));
                }
              } catch(downloadError) {item.error=String(downloadError);}
            }
          }
        }
        result.count=result.exported.filter(item=>item.dataUrl||item.browserFilePath).length;
        result.ok=result.count===result.requestedCount;
        result.status=result.ok?"EXPORTED":"PARTIAL_EXPORT";
      }
    } catch(error) { result={ok:false,error:String(error)}; }
    await flowAgentPost("/flow_instant_action/result",{actionId:control.actionId,...result}).catch(()=>{});
    return;
  }
  if(control.type==="reload_extension") {
    await injectGodEyeIntoOpenFlowTabs();
    const expected=String(control.expectedVersion||"");
    if(control.force===true || (expected && chrome.runtime.getManifest().version!==expected)) {
      console.log("[RAVIX] Suite version changed; reloading extension.");
      chrome.runtime.reload();
    }
    return;
  }
  const tabs=await chrome.tabs.query({url:["https://flow.google.com/*","https://labs.google/*"]});
  const tab=flowAgentActive?.tabId ? tabs.find(item=>item.id===flowAgentActive.tabId) : tabs.find(item=>item.active)||tabs[0];
  if(!tab?.id) throw Error("No Google Flow tab for control request.");
  if(control.type==="asset") {
    try {
      await chrome.scripting.executeScript({target:{tabId:tab.id},files:["assets/flow-asset-engine-v5.js"]});
      const result = await chrome.tabs.sendMessage(tab.id, {...control,type:"flow-asset:action"});
      await flowAgentPost("/asset_action/result", {actionId:control.actionId,...result,status:result?.ok?"completed":"failed"});
    } catch(error) {
      await flowAgentPost("/asset_action/result", {actionId:control.actionId,ok:false,status:"failed",error:String(error)}).catch(()=>{});
    }
    return;
  }
  if(control.type==="chat" || control.type==="sync") {
    try {
      await chrome.scripting.executeScript({target:{tabId:tab.id},files:["assets/flow_super_sync.js","assets/flow-agent-content.js"]});
      const result=await chrome.tabs.sendMessage(tab.id,{type:control.type==="chat"?"flow-agent:chat-send":"flow-agent:chat-sync",runId:control.runId,text:control.text});
      if(!result?.ok) throw Error(result?.error||"Agent Chat send failed.");
      if(result.chat) flowAgentChat=result.chat;
      await flowAgentUpdatePresence().catch(()=>{});
    } catch(error) {
      flowAgentChat={...flowAgentChat,hasError:true,lastAgentReply:String(error)};
      await flowAgentPost("/heartbeat",await flowAgentPresence()).catch(()=>{});
      if(control.runId) await flowAgentPost("/job_update",{runId:control.runId,hasError:true,lastAgentReply:String(error),message:"Agent Chat control failed: "+String(error)}).catch(()=>{});
    }
  }
  if(control.type==="bulk") {
    try {
      await chrome.scripting.executeScript({target:{tabId:tab.id},files:["assets/flow_super_sync.js","assets/flow-agent-content.js"]});
      const indices=control.indices;
      if(!Array.isArray(indices)) throw Error("Explicit card indices required for uncaptured scenes; refusing to guess scene order.");
      const chosen=(control.missing||[]).map(index=>indices[index]);
      const result=await chrome.tabs.sendMessage(tab.id,{type:"flow-super:action:v2",action:"download_selected_zip",indices:chosen});
      for(let offset=0;offset<(control.missing||[]).length;offset++) {
        const item=result?.exported?.[offset];
        if(!item?.dataUrl) throw Error(item?.error||"Scene capture failed");
        await flowAgentPost("/download_all_scenes/media",{bulkId:control.bulkId,index:control.missing[offset],base64Data:item.dataUrl});
      }
    } catch(error) {
      await flowAgentPost("/download_all_scenes/error",{bulkId:control.bulkId,error:String(error)}).catch(()=>{});
    }
  }
  } finally { flowSuperPollBusy=false; }
}

setInterval(() => void flowAgentPollControl().catch(()=>{}), 250);
async function flowAgentPoll() {
  if (flowAgentSocketLoop) return;
  flowAgentSocketLoop=true;
  while(true) {
    try {
      if(flowAgentActive) {
        await flowAgentPollControl().catch(()=>{});
        const active=flowAgentActive;
        try {
          const state=await fetch(`${FLOW_AGENT_BRIDGE}/job_status?run_id=${encodeURIComponent(active.runId)}`,{signal:AbortSignal.timeout(10000)}).then(r=>r.json());
          // A running receipt with no progress for three minutes is ambiguous. Do not
          // regenerate, cancel, or mark it failed: surface it for inspection.
          if(state.status === "running" && state.updatedAt && Date.now()-state.updatedAt > 180000) {
            await flowAgentPost("/job_update", {runId:active.runId,status:"needs_attention",message:"No job update for three minutes. Generation may still be running: inspect Flow and this run before any retry."});
          }
          if(state.status === "needs_attention") {
            // Release only the local monitor; a submitted Flow operation can still finish.
            // Never retry or press Flow's Stop as part of this recovery.
            await chrome.tabs.sendMessage(active.tabId,{type:"flow-agent:release",runId:active.runId}).catch(()=>{});
            if(flowAgentActive?.runId===active.runId) flowAgentActive=null;
            continue;
          }
          if(["cancelled","failed","completed","stopped"].includes(state.status)) {
            await chrome.tabs.sendMessage(active.tabId,{type:"flow-agent:stop",runId:active.runId}).catch(()=>{});
            flowAgentActive=null;
          }
        } catch {}
        await new Promise(resolve=>setTimeout(resolve,1500)); continue;
      }
      await flowAgentPollControl().catch(()=>{});
      const response=await fetch(`${FLOW_AGENT_BRIDGE}/poll?wait=1`,{
        method:"POST",headers:{"content-type":"application/json; charset=utf-8"},
        body:JSON.stringify(await flowAgentPresence()),signal:AbortSignal.timeout(15000)
      });
      if(!response.ok) throw new Error(`Hub HTTP ${response.status}`);
      const result=await response.json();
      if(result?.job) await flowAgentStartJob(result.job).catch(async error=>{
        try {await flowAgentSendEvent({runId:result.job.runId,event:"failed",message:String(error)});} finally {flowAgentActive=null;}
      });
    } catch { await new Promise(resolve=>setTimeout(resolve,1500)); }
  }
}

chrome.runtime.onStartup.addListener(() => {void flowAgentPoll();void injectGodEyeIntoOpenFlowTabs();});
chrome.runtime.onInstalled.addListener(() => {void flowAgentPoll();void injectGodEyeIntoOpenFlowTabs();});
// MV3 workers may sleep; the alarm wakes this worker again. A timer supplies faster
// presence updates while it is awake. Neither mechanism can override browser sleep.
chrome.alarms.create("flowHubPresence", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "flowHubPresence") {
    void flowAgentUpdatePresence().catch(() => {});
    void flowAgentPoll();
  }
});
setInterval(() => void flowAgentUpdatePresence().catch(() => {}), 5000);
chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && /^https:\/\/(flow\.google\.com|labs\.google)\//.test(tab.url||"")) {
    void flowAgentPoll();
    void flowAgentUpdatePresence().catch(() => {});
    if(/^https:\/\/(flow\.google\.com|labs\.google)\//.test(tab?.url||""))
      void chrome.scripting.executeScript({target:{tabId:_tabId},files:["assets/flow_super_sync.js"]}).catch(()=>{});
  }
});
void injectGodEyeIntoOpenFlowTabs().catch(()=>{});
void flowAgentPoll();


// FLOW_TRUSTED_CLICK: CDP input for Flow's consent and asset controls.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const isClick = msg?.type === 'FLOW_TRUSTED_CLICK' || msg?.t === 'click.trusted' || msg?.type === 'FLOW_ESCAPE_ONLY';
  if (!isClick) return false;
  const tabId = sender?.tab?.id;
  const x = Math.round(Number(msg.x)), y = Math.round(Number(msg.y));
  if (!tabId || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) {
    sendResponse({ok:false,error:'Invalid tab or click coordinates'}); return false;
  }
  const target = {tabId};
  (async () => {
    let attachedHere = false;
    try {
      try { await chrome.debugger.attach(target, '1.3'); attachedHere = true; }
      catch (error) {
        if (!/already attached/i.test(String(error))) throw error;
      }
      const button=msg.button==='right'?'right':'left';
      const modifiers=msg.ctrlKey?2:0;
      if (msg.type !== 'FLOW_ESCAPE_ONLY') {
        await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', {type:'mouseMoved',x,y,button:'none',buttons:0,modifiers});
        await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', {type:'mousePressed',x,y,button,buttons:button==='right'?2:1,clickCount:1,modifiers});
        await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', {type:'mouseReleased',x,y,button,buttons:0,clickCount:1,modifiers});
      }
      const key = msg.type === 'FLOW_ESCAPE_ONLY' ? 'Escape' : msg.key;
      if (key === 'Enter' || key === 'Escape') {
        await chrome.debugger.sendCommand(target, 'Input.dispatchKeyEvent', {type:'keyDown',key,code:key,windowsVirtualKeyCode:key==='Escape'?27:13,nativeVirtualKeyCode:key==='Escape'?27:13});
        await chrome.debugger.sendCommand(target, 'Input.dispatchKeyEvent', {type:'keyUp',key,code:key,windowsVirtualKeyCode:key==='Escape'?27:13,nativeVirtualKeyCode:key==='Escape'?27:13});
      }
      sendResponse({ok:true,trusted:true,x,y});
    } catch (error) { sendResponse({ok:false,error:String(error)}); }
    finally { if (attachedHere) await chrome.debugger.detach(target).catch(() => {}); }
  })();
  return true;
});
