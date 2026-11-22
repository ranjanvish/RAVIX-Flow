// =============================================================================
// RAVIX FLOW (by Ranjan Vishwakarma) — BACKGROUND SERVICE WORKER & TELEPATHY ENGINE
// Connects Browser <-> RAVIX Hub (127.0.0.1:17841) <-> RAVIX Studio (Premiere)
// =============================================================================


"use strict";


const RAVIX_HUB_URL = "http://127.0.0.1:17841";
const RAVIX_VERSION = "8.0.9";


// In-Memory State of Active & Pending Flow Generation Jobs
const activeFlowJobs = new Map();
const downloadIdToJobMap = new Map();


let currentActiveJobId = "";
let currentActivePrompt = "";
let currentAspectRatio = "9:16";
let currentAutoBridge = false;
let hubOnlineState = false;
let lastTimelineSummary = "Sequence: Active | Playhead: 00:00:00:00";


// =============================================================================
// 1. KEEP-ALIVE & HUB HEARTBEAT POLLING LOOP
// =============================================================================


chrome.runtime.onInstalled.addListener(() => {
    chrome.alarms.create("ravix_telepathy_heartbeat", { periodInMinutes: 0.25 });
    pollHubAndSyncState();
});


chrome.runtime.onStartup.addListener(() => {
    chrome.alarms.create("ravix_telepathy_heartbeat", { periodInMinutes: 0.25 });
    pollHubAndSyncState();
});


chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm && alarm.name === "ravix_telepathy_heartbeat") {
        pollHubAndSyncState();
    }
});


// Fast 1200ms polling loop while Service Worker is awake
// NOTE: setInterval does NOT keep MV3 service workers alive — the chrome.alarms
// handler above is the reliable heartbeat. This interval only runs while the SW
// is already awake from an alarm or message event.
let _telepathyPollTimer = null;
function startFastPoll() {
    if (_telepathyPollTimer) return;
    _telepathyPollTimer = setInterval(() => {
        pollHubAndSyncState();
    }, 1200);
}
startFastPoll();


async function pollHubAndSyncState() {
    const ac = new AbortController();
    const timeout = setTimeout(() => ac.abort(), 8000);
    try {
        const res = await fetch(`${RAVIX_HUB_URL}/flow_get_job?job_id=@latest_job_id`, {
            method: "GET",
            headers: { "X-Ravix-Agent": "RAVIX-Flow-v8.0.9" },
            signal: ac.signal
        });


        if (!res.ok) {
            hubOnlineState = false;
            return;
        }


        hubOnlineState = true;
        const jobData = await res.json();


        if (jobData && jobData.job_id && jobData.job_id !== "LATEST") {
            const jobId = jobData.job_id;
            const jobState = jobData.job_state || "IDLE";


            if (jobState === "GENERATING" && !activeFlowJobs.has(jobId)) {
                currentActiveJobId = jobId;
                currentAspectRatio = jobData.aspect_ratio || "9:16";
                currentAutoBridge = Boolean(jobData.auto_bridged);


                activeFlowJobs.set(jobId, {
                    jobId: jobId,
                    mode: jobData.mode || "video",
                    aspectRatio: currentAspectRatio,
                    autoBridge: currentAutoBridge,
                    dispatchedAt: Date.now(),
                    status: "DISPATCHING_TO_TAB"
                });


                await dispatchJobToGoogleFlowTab(jobData);
            }
        }
    } catch (err) {
        hubOnlineState = false;
    } finally {
        clearTimeout(timeout);
    }
}


// =============================================================================
// 2. DISPATCH GENERATION JOB TO ACTIVE GOOGLE FLOW TAB
// =============================================================================


async function dispatchJobToGoogleFlowTab(jobPacket) {
    try {
        const tabs = await chrome.tabs.query({
            url: ["https://flow.google.com/*", "https://labs.google/*", "https://*.google.com/fx/*"]
        });


        let targetTab = tabs && tabs.length > 0 ? tabs[0] : null;
        if (!targetTab) {
            targetTab = await chrome.tabs.create({
                url: "https://labs.google/fx/tools/flow",
                active: true
            });
            await sleepMs(2500);
        }


        // Fetch full prompt from Cortex magic variables via /ravix_index_status or /ravix_ask
        const statusRes = await fetch(`${RAVIX_HUB_URL}/ravix_omni_search?q=flow_get_job`, {
            method: "GET"
        });
        let resolvedPrompt = jobPacket.prompt || currentActivePrompt || "";
        if (statusRes.ok) {
            const omniData = await statusRes.json();
            if (omniData && omniData.magic_variables && omniData.magic_variables["@user_prompt"]) {
                resolvedPrompt = omniData.magic_variables["@user_prompt"];
            }
            if (omniData && omniData.live_context) {
                lastTimelineSummary = omniData.live_context;
            }
        }


        currentActivePrompt = resolvedPrompt;


        const command = {
            type: "RAVIX_FLOW_EXECUTE_JOB",
            job_id: jobPacket.job_id,
            mode: jobPacket.mode || "video",
            aspect_ratio: jobPacket.aspect_ratio || "9:16",
            auto_bridge: Boolean(jobPacket.auto_bridged),
            prompt: resolvedPrompt,
            live_timeline: lastTimelineSummary
        };
        try {
            await chrome.tabs.sendMessage(targetTab.id, command);
        } catch (missingContentScript) {
            await chrome.scripting.executeScript({ target: { tabId: targetTab.id }, files: ["content.js"] });
            await chrome.tabs.sendMessage(targetTab.id, command);
        }
    } catch (err) {
        console.error("[RAVIX Flow v8.0.9] Tab dispatch error:", err);
    }
}


// =============================================================================
// 3. ZERO-LATENCY DOWNLOAD INTERCEPTOR & TELEPATHY PUSH (/ravix_telepathy_push)
// =============================================================================


// Rename downloaded Google Flow files cleanly with job_id and aspect ratio
chrome.downloads.onDeterminingFilename.addListener((downloadItem, suggest) => {
    try {
        const urlLower = (downloadItem.url || "").toLowerCase();
        const refLower = (downloadItem.referrer || "").toLowerCase();
        const isFlowAsset =
            refLower.includes("labs.google") ||
            refLower.includes("google.com/fx") ||
            urlLower.includes("googleusercontent.com") ||
            urlLower.includes("blob:https://labs.google") ||
            Boolean(currentActiveJobId);


        if (!isFlowAsset) {
            suggest();
            return;
        }


        const origName = downloadItem.filename || "flow_asset.mp4";
        const dotIdx = origName.lastIndexOf(".");
        const ext = dotIdx >= 0 ? origName.substring(dotIdx).toLowerCase() : ".mp4";


        const safeRatio = (currentAspectRatio || "9x16").replace(":", "x");
        const safeJobTag = currentActiveJobId ? currentActiveJobId.toLowerCase() : ("ts_" + Date.now());
        const cleanSlug = sanitizePromptForFilename(currentActivePrompt);


        const newRelativeFilename = `RAVIX_Flow_${safeJobTag}_${safeRatio}_${ext}`;


        if (currentActiveJobId) {
            downloadIdToJobMap.set(downloadItem.id, {
                jobId: currentActiveJobId,
                prompt: currentActivePrompt,
                aspectRatio: currentAspectRatio,
                autoBridge: currentAutoBridge
            });
        }


        suggest({
            filename: newRelativeFilename,
            conflictAction: "uniquify"
        });
    } catch (e) {
        suggest();
    }
});


// Listen for the exact millisecond a download completes on disk
chrome.downloads.onChanged.addListener((delta) => {
    if (!delta || !delta.state || delta.state.current !== "complete") {
        return;
    }


    const downloadId = delta.id;
    chrome.downloads.search({ id: downloadId }, async (items) => {
        if (!items || items.length === 0) {
            return;
        }


        const item = items[0];
        const fullDiskPath = item.filename || "";
        if (!fullDiskPath) {
            return;
        }


        const mappedMeta = downloadIdToJobMap.get(downloadId) || {
            jobId: currentActiveJobId || ("FLOW_AUTO_" + Date.now()),
            prompt: currentActivePrompt || item.url || "",
            aspectRatio: currentAspectRatio || "9:16",
            autoBridge: currentAutoBridge
        };


        await pushDownloadedAssetToHubTelepathy(
            mappedMeta.jobId,
            fullDiskPath,
            mappedMeta.prompt
        );


        downloadIdToJobMap.delete(downloadId);
    });
});


async function pushDownloadedAssetToHubTelepathy(jobId, fullDiskPath, promptText) {
    try {
        const payload = {
            job_id: jobId || "DIRECT_FLOW",
            file_path: fullDiskPath,
            prompt: promptText || "",
            version: RAVIX_VERSION,
            timestamp_utc: new Date().toISOString()
        };


        const res = await fetch(`${RAVIX_HUB_URL}/ravix_telepathy_push`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json; charset=utf-8",
                "X-Ravix-Agent": "RAVIX-Flow-v8.0.9"
            },
            body: JSON.stringify(payload)
        });


        let hubAck = {};
        if (res.ok) {
            hubAck = await res.json();
        }


        // Notify Content Script HUD inside Google Flow tab that asset is indexed & bridged!
        const tabs = await chrome.tabs.query({
            url: ["https://flow.google.com/*", "https://labs.google/*", "https://*.google.com/fx/*"]
        });


        for (let i = 0; i < tabs.length; i++) {
            chrome.tabs.sendMessage(tabs[i].id, {
                type: "RAVIX_TELEPATHY_ASSET_SYNCED",
                job_id: jobId,
                file_path: fullDiskPath,
                auto_bridged: Boolean(hubAck.auto_bridged),
                hub_response: hubAck
            });
        }
    } catch (err) {
        console.error("[RAVIX Flow v8.0.9] Telepathy push failed:", err);
    }
}


// =============================================================================
// 4. MESSAGE LISTENER FROM CONTENT SCRIPT (DIRECT DOWNLOAD & 1-CLICK BRIDGE)
// =============================================================================


chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || !message.type) {
        return false;
    }


    if (message.type === "RAVIX_TRIGGER_MEDIA_DOWNLOAD") {
        const mediaUrl = message.media_url;
        if (message.job_id) currentActiveJobId = message.job_id;
        if (message.prompt) currentActivePrompt = message.prompt;
        if (message.aspect_ratio) currentAspectRatio = message.aspect_ratio;
        if (typeof message.auto_bridge === "boolean") currentAutoBridge = message.auto_bridge;


        chrome.downloads.download(
            {
                url: mediaUrl,
                saveAs: false
            },
            (downloadId) => {
                sendResponse({
                    status: "DOWNLOAD_STARTED",
                    download_id: downloadId,
                    job_id: currentActiveJobId
                });
            }
        );
        return true;
    }


    if (message.type === "RAVIX_ONE_CLICK_SEND_TO_PREMIERE") {
        const mediaUrl = message.media_url;
        currentActiveJobId = "BRIDGE_" + Date.now();
        currentActivePrompt = message.prompt || "Direct Flow Overlay";
        currentAutoBridge = true;


        // Register a live auto-bridged job on the Hub and download the media
        fetch(`${RAVIX_HUB_URL}/flow_generate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                mode: message.mode || "video",
                aspect_ratio: message.aspect_ratio || "9:16",
                ravix_studio_bridge: true,
                bridge_action: "overlay_top_track",
                prompt: currentActivePrompt
            })
        })
            .then((r) => r.json())
            .then((regData) => {
                if (regData && regData.job_id) {
                    currentActiveJobId = regData.job_id;
                }
                chrome.downloads.download({ url: mediaUrl, saveAs: false }, (dlId) => {
                    sendResponse({ status: "BRIDGING_TO_STUDIO", download_id: dlId, job_id: currentActiveJobId });
                });
            })
            .catch(() => {
                chrome.downloads.download({ url: mediaUrl, saveAs: false }, (dlId) => {
                    sendResponse({ status: "DOWNLOAD_FALLBACK", download_id: dlId });
                });
            });
        return true;
    }


    if (message.type === "RAVIX_GET_HUB_STATUS") {
        fetch(`${RAVIX_HUB_URL}/ravix_index_status`)
            .then((r) => r.json())
            .then((data) => sendResponse({ online: true, telemetry: data }))
            .catch(() => sendResponse({ online: false }));
        return true;
    }


    return false;
});


// =============================================================================
// 5. UTILITY HELPERS
// =============================================================================


function sanitizePromptForFilename(promptStr) {
    if (!promptStr || typeof promptStr !== "string") {
        return "cinematic";
    }
    const cleaned = promptStr
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
    return cleaned.substring(0, 28) || "cinematic";
}


function sleepMs(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
