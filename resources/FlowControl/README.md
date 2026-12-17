# Flow Control

Google Flow controls grouped by user task. The source of truth is catalog.json, with stable section IDs and live label routes. The Hub serves the panel/catalog and appends AGENT_GUIDE.md to flow_guide. The existing MCP action tool and CLI share the extension runtime.

After catalog edits run `python FlowControl/sync-catalog.py`. After UI/runtime edits run `node FlowControl/test-control.cjs` and `node ui-registry/verify-ui-invariants.js`. C# or embedded dashboard changes deploy only through the workspace FastBuild.cmd. Extension sources are junction-linked to the installed extension, so changing them affects the next injected action; use a new runtime version when changing code.

Coverage: 30 sections, 10 categories. Visible controls are inventoried; workflow completeness requires actual inputs and resulting asset verification. No test generation is automatic.
