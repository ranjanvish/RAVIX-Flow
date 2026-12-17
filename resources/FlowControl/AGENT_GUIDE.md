## Default generation workflow (user preference)

1. For one or many image or video prompts, use Google Flow **Agent Mode** by default. Choose Direct Mode only when the user explicitly asks for it. Select mode through RAVIX controls, not by adding “Use Google Flow Agent”, test instructions, debugging notes, or internal process text to the creative prompt.
2. Read live state with `flow_status`, `flow_hud_state`, and `flow_instant_action(action=inspect_ui)` when navigation or recovery is needed. If on Home, create a project only when appropriate for the requested work; otherwise reuse the current matching project. Inspect again and switch to Agent Mode if needed. Fresh semantic target IDs only; a click is not proof of success.
3. Do not impose a default model for image, video or audio. If the user specifies a model, pass the exact model name as the model field of flow_agent_generate and include it in the creative request; check the model named by Flow before approving. If Flow names a different model, do not approve; report the mismatch. If the user does not name a model, leave selection to the provider and report the model actually observed. Models, prices, durations, and settings change; read the actual controls and cost. Do not assume image generation is free or that a requested setting was applied.
4. Send the creative prompt unchanged for one item. For a video batch, include one concise batch instruction, then each scene with its own user-requested duration and aspect ratio where specified. Do not inject test/routing instructions into Flow. Preserve user text and scene identifiers. In Direct Mode configure the requested media type, model, ratio and duration as applicable; reuse settings only after confirming they still match.
5. For the requested image or video, an approval may appear in the Agent chat as a Permission options radio group rather than a dialog. Inspect the live prompt, media type and displayed charge; select the exact one-time Approve once for that requested generation. Some image generations start without asking. After clicking, verify that approval disappeared or generation began; if the outcome is uncertain, inspect instead of clicking or submitting again. Do not select Always Approve without a separate explicit instruction; do not approve unrelated prompts or guess a price. If the confirmation is ambiguous, stop and report it. Never disable safety controls.
6. Retain the run ID and inspect live job/Flow state before recovery. If a result is unknown, do not replay. Use the maintained control catalog and fresh Eye/HUD/visible control inspection to diagnose; report exact blockers. Only attribute an output when it is linked to this run/scene; old cards or new URLs alone are not proof. Never invent a completed result or return unrelated media.
7. Verify that the requested output files are present and associated with the run. Do not play or judge video content or regenerate unsolicited: the user will review and identify scenes requiring repair. A completed receipt is not creative-quality approval.
8. Agent Instructions are project-specific: use Add Instruction, title, reference and guideline fields, explicitly save, and reopen to verify. Preserve other instructions. Attach the user-provided reference to its intended character/name; do not claim identity consistency without checking.


## Approval and truthful status checklist

After sending the requested prompt once, inspect the Agent chat itself using fresh `flow_instant_action(action=inspect_ui)` controls and visibleText. A HUD toast or modal value of NONE does not rule out an in-chat permission question. Video commonly asks; images may or may not ask. In Permission options: **Approve** authorizes only this request; **Always approve in project** changes future behavior and must not be selected unless explicitly requested; **Reject** declines this request. Match the current request and displayed charge, select the single enabled radio labelled exactly Approve using its fresh targetId, and inspect again to confirm the selection or generation started. Never select a disabled, stale or ambiguous control. If no permission question is present, inspect chat and the associated job instead of asserting it was not requested. If Flow reports confirmation timed out and generation did not run, report that specific failure; if submission or payment outcome is uncertain, do not retry. Do not describe elapsed time or unrelated card counts as generation percentage, and do not claim a video or file exists without evidence.

# RAVIX Flow category control guide

## Saved operating preferences and verified lessons — 2026-11-08

- Use the RAVIX connector/CLI for this user's Flow work. Do not use Computer Use or browser screenshots. Read compact `inspect_ui.visibleText` for chat, price and errors; filter controls to the relevant section instead of repeatedly returning the entire page.
- Generate requested media without automatic visual/audio quality review or unsolicited regeneration. The user identifies outputs to inspect/remake. Check job success/failure and real file export only; never label unreviewed output quality-approved.
- Allow at most two additional attempts after a definite failed generation. Record attempt count and receipt. A policy failure requires a policy-compliant prompt, never bypass wording. Queued/running/timeout/unknown is not a failure and must not cause duplicate generation. No paid test generations.
- Reuse the current matching project, saved characters, voices and active Agent instructions. In each character guideline attach its saved Character under Reference, specify a stable name and saved voice, and instruct the agent to resolve that name automatically. If no Character exists, use the user's existing/generated image. Do not recreate a character on every prompt. This is prompt guidance, not a guarantee of perfect identity/voice matching.
- An inline name input has its own adjacent Done button. Commit that before the overall Done, then reopen once to verify persistence. Setting input text alone is insufficient. Reference selection and `Add to instruction` are separate steps. Preserve existing unrelated guidelines.
- `open_section` receives the section ID in `targetId`, never `value` or `mode`. `inspect_ui` invalidates prior semantic IDs. Wait for actual changed state after a click; click acknowledgement alone is not completion. Do not repeat a submission while its outcome is unknown.
- Contenteditable adds layout newlines; submit preflight compares whitespace-normalized text without dropping or changing words. This patch was syntax-checked; do not claim end-to-end validation until a fresh MCP submission succeeds.
- Download only explicit fresh card indices/names. Grid READY and thumbnails are not proof of completed video export. Image export from extension context was verified for Ravan. Failed isolated-world fetch may require the logged-in page/extension or browser-download path; never deliver sign-in HTML as MP4. USER_CANCELED requires checking whether the user or a download manager stopped it before repeating. Do not disable download managers/security settings automatically.
- Keep native clip dialogue/SFX when assembling dialogue videos. A narration-first renderer that mutes source audio is unsuitable. Honor the user's no-review preference; disclose unreviewed timing/quality rather than claiming checks.
- Fast path: one connectivity check when needed, one targeted inspection for settings, reuse verified project defaults, submit once, persist receipt, poll only the pending job. Do not rescan the installation or reread full guides for every prompt. Generation completion depends on Google's queue; never promise zero latency.

### Resume current Ram–Ravan project

Project: https://flow.google.com/project/25820364-70ec-4bf7-92d6-d44b9650d6b3


Verified 2026-11-07 in a new Google Flow project in Brave. This catalog records observed controls and distinguishes navigation from a completed workflow. No paid media generation, uploads, avatar onboarding, populated scene edit or custom-tool generation was used for this audit.

## Commands shared by Codex, Antigravity and CLI agents

`ravix flow run --type video --ratio 9:16 --project MyFilm "RAM raises his bow"` submits once to Agent Mode and returns the job receipt immediately. Use `--mode direct` only when requested. `--file prompt.txt` preserves exact multiline Hindi prompts. `ravix flow job <run_id>` reads progress; `ravix flow status` reads connectivity. The CLI forwards natural-language creative requests to Google Flow Agent; arbitrary administrative commands still use the category controls below. A submission_unknown result must never be automatically replayed. This command accelerates dispatch, not Google's generation queue.

- Read `flow_guide` and `flow_status` for navigation/settings requests.
- `flow_instant_action({action:"open_section",targetId:"characters.voices"})` opens a catalog section. Start in the project editor with popups closed. It never invents a target or submits a media prompt. `project.new` and `library.create` are real creation actions and must only be used for requested creation.
- Queue receipts are not completion. Poll the returned `action_id` using the same tool. Do not repeat an uncertain request.
- `inspect_ui` returns visible controls, current text values, checked/selected/disabled/readOnly/expanded states and group headings. Offscreen or unlabeled controls may still require scrolling or visual inspection. It does not enumerate all account data.
- `click_target` uses a fresh returned targetId. IDs expire in 60 seconds or on another inspection, navigation, detached element or label change. Refresh after each action. Never store IDs in the catalog.
- `set_target` with `value` edits a text field without submission. Read back the current value; choose Save/Done only when the requested edit is ready.
- `set_checked` with string `value:"true"` or `"false"` changes a checkbox/switch only if needed. A radio option can be selected with true; select another radio to change it. Unknown state fails rather than toggling blindly.
- `scroll_target` with `value:"up"` or `"down"` scrolls the target's nearest scrollable pane and returns fresh controls. Use it for voices, Agent settings and long lists.
- `OPEN_EDITOR_OR_CLOSE_PANEL_FIRST` means close the visible menu or finish/cancel the open form, then retry from the editor. Do not abandon unsaved user edits automatically. `DESTINATION_NOT_VERIFIED` means inspect the destination rather than assuming success.
- Existing `flow_generate` and `flow_agent_generate` remain the generation entry points. Preserve the requested mode. Never substitute a navigation command for actual generation or claim a card exists from a successful click.

## CLI and editable ownership

`ravix flow catalog`, `ravix flow catalog voices`, `ravix flow open view.settings`, `ravix flow inspect`, `ravix flow result <action_id>`.
For exact multiline edits, `ravix flow request <request.json>` reads a structured action. The same CLI is `node FlowControl/flow-control.cjs` from the source/install directory.
The desktop panel is RAVIX Flow > Control library; its standalone local URL is http://127.0.0.1:17841/flow-control. Search Hindi/English feature names and section IDs.

Maintain only `FlowControl/catalog.json` for categories/routes/features, `FlowControl/panel.html` for this panel, `FlowControl/flow-control.cjs` for CLI, and `../Chrome_Extension/assets/flow_super_sync.js` for live controls. `FlowControl/sync-catalog.py` refreshes the extension's embedded catalog. The HubServer routes and dashboard iframe are the integration points. `ui-registry/ravix-component-map.json` owns component `flow.control_library`. Keep unrelated RAVIX modules unchanged.

## Category map

### Project / प्रोजेक्ट

- `project.home` — Home / होम: Project list, New project. Home is outside the project editor.
- `project.new` — New project / नया प्रोजेक्ट: Create an empty project. Run from Home only. Creates a real project; never repeat after an uncertain result.
- `project.options` — Project options / प्रोजेक्ट विकल्प: Project menu, Download project. Read the actual menu before choosing an operation.
- `project.search` — Search & filters / खोज और फ़िल्टर: Search, Filter, Sort, Clear all filters. Search uses the input with label Search, not the Search button. Some filter labels need live inspection after scrolling.

### Media / मीडिया

- `media.all` — All media / सभी मीडिया: Images, Videos, Asset cards, Selection, Card menu, Rename, Download. Empty project inspected; populated card operations depend on real assets.
- `media.add` — Add media / मीडिया जोड़ें: Upload, New collection, Create character, New scene. 
- `media.upload` — Upload / अपलोड: File picker, Upload media. Choose Upload next, then supply an actual user-requested file. The connector does not yet set native file-picker paths.
- `media.ingredients` — References / रेफरेंस: All, Images, Videos, Voices, Characters, Avatars, Uploads, Upload media. 
- `media.images` — Images / इमेज: Select existing reference, Upload media. Only choose matching requested assets; attaching a reference is not generation.
- `media.videos` — Videos / वीडियो: Select existing reference, Upload media. Only choose matching requested assets; attaching a reference is not generation.
- `media.uploads` — Uploads / अपलोड: Select existing reference, Upload media. Only choose matching requested assets; attaching a reference is not generation.

### Characters & voices / पात्र और आवाज़

- `characters.design` — Character designer / पात्र डिज़ाइन: The Eccentric, The Professional, The Wildcard, The Familiar, The Wicked, The Fantastical, Describe your character, Format, Model, Upload, Add from project. Empty Characters view opens the designer. Presets and generation were not submitted. With existing characters, inspect their list and choose Create character to enter the designer.
- `characters.references` — Character references / पात्र रेफरेंस: Choose saved character, Attach to prompt. Character availability depends on this project.
- `characters.voices` — Voices / आवाज़: Voice list, Gender and pitch descriptions, Play preview, Preview text, Performance style, Add to prompt. Read live voices; scroll for more. This is a Flow reference voice, not RAVIX narration alignment.
- `characters.avatars` — Avatars / अवतार: Get started, Avatar references. Onboarding was observed, not completed. User identity/camera steps are not automatically configured.

### Scenes / सीन

- `scenes.list` — Scenes / सीन: Scene filter, Existing scenes. Empty scene list inspected; timeline controls require an actual scene.
- `scenes.new` — New scene / नया सीन: New scene, Scene builder. Choose New scene after inspection. Clip ordering, trim and export require eligible clips.

### Library / लाइब्रेरी

- `library.list` — Library / लाइब्रेरी: Collections, Organized assets. Library expands/collapses collections. Its label includes an arrow once collections exist.
- `library.create` — Create collection / कलेक्शन: Create collection immediately, Untitled collection, Rename and organize using its live controls. Creates an Untitled collection immediately. This is a real project change, not a preview form.

### Tools / टूल्स

- `tools.list` — Tools / टूल्स: Saved custom tools, Open tool. No saved tool was present in the inspection project.
- `tools.create` — Create tool / टूल बनाएँ: Style morph, Voice over, Image filter, Describe a tool, Start generation. Tool generation was not run. Built tools expose their own controls.

### View & sound / दृश्य और आवाज़

- `view.settings` — Project settings / प्रोजेक्ट सेटिंग्स: Grid, Batch, Grid size S M L, Sound on hover, Return silent videos, Show tile details, Clear prompt on submit. Top-bar Settings is different from Agent Settings and Direct Settings trigger.
- `view.sidebar` — Sidebar / साइडबार: Collapse, Expand. Collapse hides labels. Restore with the observed left_panel_open button. Clash means Collapse here.

### Direct generation / डायरेक्ट

- `direct.settings` — Direct settings / डायरेक्ट सेटिंग्स: Image or Video, Aspect ratio, Model family, Output count, Credits. Switches to Direct Mode without generating. Read current model capabilities before changing settings.
- `direct.image` — Image generation / इमेज: 16:9 4:3 1:1 3:4 9:16, Model, Quality Low Medium High, x1 x2 x3 x4, Credit estimate. Observed models: Nano Banana Pro, Nano Banana 2 Lite, Nano Banana 2.1. Availability can change.
- `direct.video` — Video generation / वीडियो: Frames, Ingredients, 16:9 9:16, Model, Resolution, Duration, x1 x2 x3 x4, Credit estimate. Observed Omni 1.2 Flash, Omni 1.1 Flash and Veo 3.1 Lite/Fast/Quality. Do not assume every model supports every setting.

### Agent / एजेंट

- `agent.chat` — Agent conversation / एजेंट चैट: Expand, Prompt, Conversation, Reference attachments, Generate. Uses existing Agent expanded action. No message is sent by opening this section.
- `agent.instructions` — Agent instructions / एजेंट निर्देश: Add instruction, Instruction name, Instruction description, Reference, Active toggle, Delete instruction, Done. Project-specific Google Flow instructions; different from RAVIX CLI agent instructions.
- `agent.settings` — Agent settings / एजेंट सेटिंग्स: Generation confirmation, Default image model, Image ratio and count, Default video model, Video ratio and count, Save. Requires Agent composer active. Confirmation and hidden fields must be read live; Save commits changes.

### Trash / ट्रैश

- `trash.list` — Trash / ट्रैश: Restore all, Delete all, Individual trashed assets. Empty Trash observed. Permanent delete is never an inspection action.

## Distinctions that prevent wrong edits

- Project Settings is the top-bar Settings button; Agent Settings is the bottom composer Settings button in Agent mode; Direct Settings is Settings trigger. Image/video settings may repeat identical ratios and count labels. Use groups and fresh position context, never the first text match.
- Sound on hover affects preview audio. Return silent videos changes generated output. A voice reference affects voice performance. These are three separate controls.
- Library collections organize assets. Scenes arrange clips. Tools are custom creative applications. Collapse only hides the navigation rail; it is not a feature named Clash.
- Google Flow Agent instructions are project-specific. They do not configure the RAVIX CLI agent. This guide and catalog do that.
- Upload needs a real requested file and native file-dialog support; current typed connector arguments do not upload arbitrary local paths. Avatar onboarding and any identity steps are separate user tasks. Do not mark these configured from seeing their buttons.
- New empty projects cannot verify clip trim/reorder/export, existing character edits, asset-stack actions, tool execution or trash restore. Inspect real applicable assets before using those workflows. Opening Trash is safe navigation; permanent deletion requires a specific user request.
- Models and prices are live state. The audit saw Omni 1.2 Flash and Nano Banana Pro/2 Lite/2.1; do not hardcode them or assume all combinations work.
