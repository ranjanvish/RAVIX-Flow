// Read the local Hub without treating an MCP configuration entry as a live connection.
globalThis.__flowHubReady = false;
globalThis.__flowHubFlowTab = false;
async function refreshFlowHubPanelStatus() {
  try {
    const response = await fetch("http://127.0.0.1:17841/status", { cache: "no-store", signal: AbortSignal.timeout(2500) });
    const state = await response.json();
    globalThis.__flowHubReady = response.ok && state.ok === true && state.ready === true;
    globalThis.__flowHubFlowTab = globalThis.__flowHubReady && (state.flowTab === true || state.flowTabOpen === true);
  } catch {
    globalThis.__flowHubReady = false;
    globalThis.__flowHubFlowTab = false;
  }
}
void refreshFlowHubPanelStatus();
setInterval(refreshFlowHubPanelStatus, 3000);
