// =============================================================================
// RAVIX FLOW (by Ranjan Vishwakarma) — GOOGLE FLOW DOM AUTOMATOR & TOP HUD
// Injects ZONE_1_TOP_BAR & Auto-Chains Generated Media to RAVIX Studio
// =============================================================================


(function () {
    "use strict";


    if (window.__RAVIX_FLOW_V809_INJECTED__) {
        return;
    }
    window.__RAVIX_FLOW_V809_INJECTED__ = true;


    var seenMediaUrls = new Set();
    var activeJobState = {
        jobId: "",
        prompt: "",
        mode: "video",
        aspectRatio: "9:16",
        autoBridge: false,
        isWaitingForNewMedia: false
    };


    // =========================================================================
    // 1. INJECT ZONE_1_TOP_BAR DARK NEON GLASSMORPHIC HUD
    // =========================================================================


    function injectRavixTopBarHud() {
        if (document.getElementById("ravix-zone-1-top-bar")) {
            return;
        }


        var bar = document.createElement("div");
        bar.id = "ravix-zone-1-top-bar";
        bar.style.cssText = [
            "position: fixed",
            "top: 10px",
            "right: 16px",
            "z-index: 2147483647",
            "display: flex",
            "align-items: center",
            "gap: 10px",
            "padding: 7px 14px",
            "background: rgba(10, 13, 23, 0.92)",
            "backdrop-filter: blur(14px)",
            "border: 1px solid rgba(168, 85, 247, 0.45)",
            "border-radius: 999px",
            "box-shadow: 0 8px 32px rgba(0, 0, 0, 0.65), 0 0 18px rgba(168, 85, 247, 0.25)",
            "font-family: 'Segoe UI', Inter, system-ui, sans-serif",
            "font-size: 12px",
            "color: #F8FAFC",
            "user-select: none"
        ].join(";");


        bar.innerHTML = [
            '<span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:6px;background:linear-gradient(135deg,#EF4444,#F97316,#EAB308);font-weight:800;font-size:11px;color:#fff;letter-spacing:-0.5px;">RX</span>',
            '<span style="font-weight:700;letter-spacing:0.3px;background:linear-gradient(90deg,#F8FAFC,#C084FC);-webkit-background-clip:text;-webkit-text-fill-color:transparent;">RAVIX Flow v8.0.9</span>',
            '<span id="ravix-flow-conn-dot" style="width:8px;height:8px;border-radius:50%;background:#22C55E;box-shadow:0 0 8px #22C55E;"></span>',
            '<span id="ravix-flow-status-label" style="color:#94A3B8;font-size:11px;">Telepathy Ready • Port 17841</span>'
        ].join("");


        document.body.appendChild(bar);
        refreshHudConnectionTelemetry();
    }


    function updateHudLabel(text, isHighlight) {
        var lbl = document.getElementById("ravix-flow-status-label");
        var dot = document.getElementById("ravix-flow-conn-dot");
        if (lbl) {
            lbl.textContent = text;
            lbl.style.color = isHighlight ? "#E9D5FF" : "#94A3B8";
        }
        if (dot) {
            dot.style.background = isHighlight ? "#A855F7" : "#22C55E";
            dot.style.boxShadow = isHighlight ? "0 0 10px #A855F7" : "0 0 8px #22C55E";
        }
    }


    function refreshHudConnectionTelemetry() {
        try {
            chrome.runtime.sendMessage({ type: "RAVIX_GET_HUB_STATUS" }, function (resp) {
                if (resp && resp.online && resp.telemetry) {
                    var count = resp.telemetry.indexed_assets_in_ram || 0;
                    updateHudLabel("Hub Online • " + count + " Assets in RAM", false);
                } else {
                    updateHudLabel("Standby • Start RAVIX.exe (17841)", false);
                }
            });
        } catch (e) {}
    }


    // =========================================================================
    // 2. LISTEN FOR AI GENERATION COMMANDS FROM BACKGROUND SERVICE WORKER
    // =========================================================================


    chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
        if (!msg || !msg.type) {
            return;
        }


        if (msg.type === "RAVIX_FLOW_EXECUTE_JOB") {
            activeJobState.jobId = msg.job_id || ("FLOW_" + Date.now());
            activeJobState.prompt = msg.prompt || "";
            activeJobState.mode = msg.mode || "video";
            activeJobState.aspectRatio = msg.aspect_ratio || "9:16";
            activeJobState.autoBridge = Boolean(msg.auto_bridge);
            activeJobState.isWaitingForNewMedia = true;


            // Snapshot currently visible media so we only auto-download the newly generated output
            snapshotExistingDomMedia();


            updateHudLabel(
                "Generating " + activeJobState.aspectRatio + " " + activeJobState.mode.toUpperCase() +
                (activeJobState.autoBridge ? " -> Premiere V+1" : ""),
                true
            );


            automateGoogleFlowPromptSubmission(activeJobState.prompt, activeJobState.mode, activeJobState.aspectRatio);
            sendResponse({ status: "PROMPT_INJECTED", job_id: activeJobState.jobId });
        }


        if (msg.type === "RAVIX_TELEPATHY_ASSET_SYNCED") {
            var fileName = (msg.file_path || "").split("\\").pop();
            if (msg.auto_bridged) {
                updateHudLabel("⚡ Overlaid in Premiere: " + fileName, true);
            } else {
                updateHudLabel("✓ Indexed in RAM: " + fileName, false);
            }
        }
    });


    // =========================================================================
    // 3. GOOGLE FLOW PROMPT & ASPECT RATIO DOM AUTOMATOR
    // =========================================================================


    function automateGoogleFlowPromptSubmission(promptText, mode, aspectRatio) {
        if (!promptText) {
            return;
        }


        // 1. Find Prompt Textarea or ContentEditable Input
        var inputEl =
            document.querySelector("textarea[placeholder*='prompt' i]") ||
            document.querySelector("textarea[placeholder*='describe' i]") ||
            document.querySelector("textarea") ||
            document.querySelector("[contenteditable='true']");


        if (!inputEl) {
            updateHudLabel("⚠ Prompt input box not found on page", false);
            return;
        }


        inputEl.focus();


        if (inputEl.tagName.toLowerCase() === "textarea" || inputEl.tagName.toLowerCase() === "input") {
            var proto = inputEl.tagName.toLowerCase() === "textarea" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
            var nativeSetter = Object.getOwnPropertyDescriptor(proto, "value");
            if (nativeSetter && nativeSetter.set) {
                nativeSetter.set.call(inputEl, promptText);
            } else {
                inputEl.value = promptText;
            }
            inputEl.dispatchEvent(new Event("input", { bubbles: true }));
            inputEl.dispatchEvent(new Event("change", { bubbles: true }));
        } else {
            inputEl.textContent = promptText;
            inputEl.dispatchEvent(new InputEvent("input", { bubbles: true, data: promptText }));
        }


        // 2. Attempt Aspect Ratio Button Selection if visible in UI
        selectAspectRatioButtonIfPresent(aspectRatio);


        // 3. Click Generate / Submit Button after 350ms React state settle
        setTimeout(function () {
            var buttons = Array.from(document.querySelectorAll("button"));
            var genBtn = buttons.find(function (b) {
                var txt = (b.textContent || b.getAttribute("aria-label") || "").toLowerCase();
                return (
                    txt.includes("generate") ||
                    txt.includes("create") ||
                    txt.includes("run") ||
                    txt.includes("submit") ||
                    txt.includes("arrow_upward") ||
                    txt.includes("send")
                );
            });


            if (genBtn && !genBtn.disabled) {
                genBtn.click();
            } else {
                // Fallback Enter key dispatch
                inputEl.dispatchEvent(
                    new KeyboardEvent("keydown", {
                        key: "Enter",
                        code: "Enter",
                        keyCode: 13,
                        which: 13,
                        bubbles: true
                    })
                );
            }
        }, 350);
    }


    function selectAspectRatioButtonIfPresent(targetRatio) {
        if (!targetRatio) return;
        var buttons = Array.from(document.querySelectorAll("button, [role='option'], [role='menuitem'], [role='tab']"));
        for (var i = 0; i < buttons.length; i++) {
            var txt = (buttons[i].textContent || buttons[i].getAttribute("aria-label") || "").trim();
            if (txt.includes(targetRatio)) {
                try {
                    buttons[i].click();
                    break;
                } catch (e) {}
            }
        }
    }


    // =========================================================================
    // 4. MUTATION OBSERVER: AUTO-DETECT NEW MEDIA & ATTACH "SEND TO PREMIERE"
    // =========================================================================


    function snapshotExistingDomMedia() {
        var mediaNodes = document.querySelectorAll("video, img");
        for (var i = 0; i < mediaNodes.length; i++) {
            var src = extractMediaUrl(mediaNodes[i]);
            if (src) {
                seenMediaUrls.add(src);
            }
        }
    }


    function extractMediaUrl(el) {
        if (!el) return "";
        if (el.tagName.toLowerCase() === "video") {
            if (el.currentSrc) return el.currentSrc;
            if (el.src) return el.src;
            var sourceChild = el.querySelector("source");
            if (sourceChild && sourceChild.src) return sourceChild.src;
        }
        if (el.tagName.toLowerCase() === "img") {
            var w = el.naturalWidth || el.width || 0;
            var h = el.naturalHeight || el.height || 0;
            // Ignore tiny icons and avatars
            if (w > 0 && w < 220 && h > 0 && h < 220) {
                return "";
            }
            return el.src || "";
        }
        return "";
    }


    function scanDomForGeneratedMedia() {
        var mediaElements = document.querySelectorAll("video, img");
        for (var i = 0; i < mediaElements.length; i++) {
            var el = mediaElements[i];
            var mediaUrl = extractMediaUrl(el);
            if (!mediaUrl || mediaUrl.startsWith("data:image/svg")) {
                continue;
            }


            // Attach 1-Click "⚡ Send to Premiere V+1" overlay button to every valid media card
            attachOneClickPremiereOverlayButton(el, mediaUrl);


            if (!seenMediaUrls.has(mediaUrl)) {
                seenMediaUrls.add(mediaUrl);


                if (activeJobState.isWaitingForNewMedia) {
                    activeJobState.isWaitingForNewMedia = false;
                    chrome.runtime.sendMessage({
                        type: "RAVIX_TRIGGER_MEDIA_DOWNLOAD",
                        job_id: activeJobState.jobId,
                        prompt: activeJobState.prompt,
                        aspect_ratio: activeJobState.aspectRatio,
                        auto_bridge: activeJobState.autoBridge,
                        media_url: mediaUrl
                    });
                }
            }
        }
    }


    function attachOneClickPremiereOverlayButton(mediaEl, mediaUrl) {
        var parent = mediaEl.parentElement;
        if (!parent || parent.querySelector(".ravix-instant-bridge-btn")) {
            return;
        }


        var computedPos = window.getComputedStyle(parent).position;
        if (computedPos === "static") {
            parent.style.position = "relative";
        }


        var btn = document.createElement("button");
        btn.className = "ravix-instant-bridge-btn";
        btn.textContent = "⚡ Send to Premiere (V+1)";
        btn.style.cssText = [
            "position: absolute",
            "bottom: 10px",
            "left: 10px",
            "z-index: 99999",
            "padding: 5px 11px",
            "border-radius: 8px",
            "border: 1px solid rgba(168, 85, 247, 0.7)",
            "background: rgba(7, 9, 17, 0.88)",
            "color: #F8FAFC",
            "font-size: 11px",
            "font-weight: 600",
            "cursor: pointer",
            "box-shadow: 0 4px 12px rgba(0,0,0,0.6)",
            "transition: all 0.15s ease"
        ].join(";");


        btn.addEventListener("click", function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            btn.textContent = "⏳ Bridging to Studio...";
            btn.style.background = "linear-gradient(90deg, #7C3AED, #EC4899)";


            chrome.runtime.sendMessage(
                {
                    type: "RAVIX_ONE_CLICK_SEND_TO_PREMIERE",
                    media_url: mediaUrl,
                    mode: mediaEl.tagName.toLowerCase() === "video" ? "video" : "image",
                    aspect_ratio: activeJobState.aspectRatio || "9:16",
                    prompt: activeJobState.prompt || "Flow Quick Overlay"
                },
                function () {
                    setTimeout(function () {
                        btn.textContent = "✓ Overlaid on Top Track!";
                    }, 600);
                }
            );
        });


        parent.appendChild(btn);
    }


    // =========================================================================
    // 5. BOOTSTRAP CONTENT SCRIPT & MUTATION OBSERVER
    // =========================================================================


    function startTelepathyObserver() {
        injectRavixTopBarHud();
        snapshotExistingDomMedia();


        var observer = new MutationObserver(function () {
            scanDomForGeneratedMedia();
        });


        observer.observe(document.documentElement || document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["src"]
        });


        setInterval(scanDomForGeneratedMedia, 1500);
        setInterval(refreshHudConnectionTelemetry, 5000);
    }


    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", startTelepathyObserver);
    } else {
        startTelepathyObserver();
    }
})();
