(() => {
  if (document.getElementById("fa-agent-approval-setting")) return;
  const host = document.createElement("section");
  host.id = "fa-agent-approval-setting";
  host.setAttribute("aria-label", "Flow Agent approval setting");
  host.innerHTML = `<style>
    #fa-agent-approval-setting{position:fixed;z-index:2147483647;left:12px;right:12px;bottom:12px;padding:12px 14px;border:1px solid #343744;border-radius:14px;background:#171821;color:#f6f7fb;font:13px/1.35 system-ui,sans-serif;box-shadow:0 5px 22px #0008}
    #fa-agent-approval-setting .fa-row{display:flex;align-items:center;justify-content:space-between;gap:12px}
    #fa-agent-approval-setting .fa-copy{display:flex;flex-direction:column;gap:3px}
    #fa-agent-approval-setting .fa-title{font-weight:650}
    #fa-agent-approval-setting .fa-state{font-size:11px;color:#aeb3c2}
    #fa-agent-approval-setting input{appearance:none;width:42px;height:24px;border-radius:99px;background:#555969;position:relative;cursor:pointer;flex:none;transition:background .15s}
    #fa-agent-approval-setting input:before{content:"";position:absolute;width:18px;height:18px;left:3px;top:3px;border-radius:50%;background:white;transition:transform .15s}
    #fa-agent-approval-setting input:checked{background:#536dfe}
    #fa-agent-approval-setting input:checked:before{transform:translateX(18px)}
  </style><div class="fa-row"><div class="fa-copy"><span class="fa-title">Agent approvals</span><span class="fa-state">Ask every time</span></div><input type="checkbox" aria-label="Always approve Flow Agent image and video requests"></div>`;
  document.body.append(host);
  const checkbox = host.querySelector("input");
  const state = host.querySelector(".fa-state");
  const key = "fa:agentAlwaysApprove";
  const render = (value) => { checkbox.checked = value === true; state.textContent = checkbox.checked ? "Always approve · Flow may spend credits" : "Ask every time"; };
  chrome.storage.local.get(key).then((values) => render(values[key]));
  checkbox.addEventListener("change", () => chrome.storage.local.set({ [key]: checkbox.checked }).then(() => render(checkbox.checked)));
})();