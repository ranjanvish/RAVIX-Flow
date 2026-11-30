<p align="center">
  <img src="docs/images/ravix-logo.png" width="320" alt="RAVIX Flow Logo" />
</p>

# RAVIX Flow

> **Author**: Ranjan Vishwakarma ([@ranjanvish](https://github.com/ranjanvish))  
> **Repository**: [https://github.com/ranjanvish/RAVIX-Flow](https://github.com/ranjanvish/RAVIX-Flow)  
> **Version**: `10.0.147`  
> **Architecture**: Manifest V3 Google Flow Browser Extension & Agent Automation Bridge

---

## 🖼️ User Interface & Side Panel

<p align="center">
  <img src="docs/images/ui-flow-sidepanel.png" width="380" alt="RAVIX Flow Side Panel" />
</p>

---

## Overview

**RAVIX Flow** is a high-performance Google Flow automation and agent-bridging extension designed for Google Chrome and Brave Browser. It connects your active Google Flow browser session with the local **RAVIX Hub** (`http://127.0.0.1:17841`) and coding agents (Antigravity, Claude Code, Cursor, Codex).

### Key Features
- **Direct & Agent Mode Generation**: Enables AI agents to dispatch visual prompts and scene workflows directly through your active Google Flow session with zero API costs.
- **Bi-directional Telepathy Engine**: Communicates with the local RAVIX Hub on `127.0.0.1:17841` to exchange live prompt status, job queues, and download progress.
- **Top HUD & Overlay**: Injects real-time operational indicators directly onto `flow.google.com` to display scene queues and active agent status.
- **Automated Media Pipeline**: Captures generated image and video assets seamlessly and forwards them to **RAVIX Studio** (Adobe Premiere Pro).

---

## Installation & Setup

### Option 1: Install from Release ZIP (Recommended)
1. Download `RAVIX-Flow-v10.0.147.zip` from the [Releases](https://github.com/ranjanvish/RAVIX-Flow/releases) page and extract it to a permanent folder.
2. Open Google Chrome or Brave and navigate to `chrome://extensions/` (or `brave://extensions/`).
3. Enable **Developer mode** (toggle in the top-right corner).
4. Click **Load unpacked** and select the extracted folder (containing `manifest.json`).
5. Open [Google Flow](https://labs.google/fx/tools/flow) (or `flow.google.com`) and ensure the local **RAVIX Hub** (`http://127.0.0.1:17841`) from [ranjanvish/RAVIX](https://github.com/ranjanvish/RAVIX) is running.

### Option 2: Clone Repository
```bash
git clone https://github.com/ranjanvish/RAVIX-Flow.git
```
Then follow steps 2–5 above and select the cloned `RAVIX-Flow` folder when clicking **Load unpacked**.

---

## License

Copyright © 2026 Ranjan Vishwakarma. All rights reserved.  
Licensed for personal and automated production workflows.
