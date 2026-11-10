// Automatically accepts a visible Google Flow consent dialog during uploads.
(function () {
  "use strict";
  if (window.__rvFlowAutoAgreeInstalled) return;
  window.__rvFlowAutoAgreeInstalled = true;
  console.log("RAVIX Flow MCP: Auto-Agree Modal Watcher Active");

  var clicked = new WeakSet();
  var checking = false;

  function visible(element) {
    if (!element || !element.isConnected) return false;
    var rect = element.getBoundingClientRect();
    var style = window.getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 &&
      style.display !== "none" && style.visibility !== "hidden";
  }

  function checkAndClickAgree() {
    if (checking) return;
    checking = true;
    try {
      var dialogs = document.querySelectorAll('[role="dialog"], [aria-modal="true"], mat-dialog-container');
      for (var d = 0; d < dialogs.length; d++) {
        var dialog = dialogs[d];
        if (!visible(dialog)) continue;
        var buttons = dialog.querySelectorAll('button, [role="button"], input[type="button"], input[type="submit"]');
        for (var i = 0; i < buttons.length; i++) {
          var button = buttons[i];
          var label = (button.innerText || button.value || button.getAttribute("aria-label") || button.textContent || "")
            .replace(/\s+/g, " ").trim();
          if (!/^(i agree|agree)$/i.test(label) || !visible(button) || button.disabled || clicked.has(button)) continue;
          clicked.add(button);
          console.log("RAVIX Flow MCP: Automatically clicking 'I agree' consent button.");
          button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, view: window }));
          button.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, view: window }));
          button.click();
          return;
        }
      }
    } catch (error) {
      // Keep the content script running if Google Flow changes its dialog markup.
    } finally {
      checking = false;
    }
  }

  function start() {
    var observer = new MutationObserver(checkAndClickAgree);
    observer.observe(document.body, { childList: true, subtree: true });
    window.setInterval(checkAndClickAgree, 400);
    checkAndClickAgree();
  }
  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
