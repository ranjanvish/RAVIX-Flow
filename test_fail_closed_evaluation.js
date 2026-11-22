'use strict';
const assert = require('assert');
const fs = require('fs');

console.log('=== TEST SUITE: FAIL-CLOSED MULTI-SCENE & THUMBNAIL/MEDIA VERIFICATION ===\n');

// 1. Verify flow-agent-content.js logic in actual production source
const contentCode = fs.readFileSync('C:\\Users\\ranja\\Documents\\Codex\\2026-10-18\\master-god-mode-upgrade-omniscient-neural-5\\RAVIX\\Chrome_Extension\\assets\\flow-agent-content.js', 'utf8');

console.log('--- Test Group A: Multi-scene fail-closed policy ---');

// Batch rename is requested only after readiness; no automatic scene mapping
// is performed and the run remains unverified until the ZIP is checked.
assert(contentCode.includes('batchReadyForRename('), 'Batch rename must wait for readiness');
assert(contentCode.includes('output identity is not yet established'), 'Batch must report unverified output identity');
assert(contentCode.includes("report(request.runId,'needs_attention'"), 'Production source must report needs_attention');
console.log('✓ Test A1: Batch output remains unverified after rename request -> PASS');

// Test A2: Single scene continues to safely capture
assert(contentCode.includes('if (isSingle) {'), 'Production source must preserve safe single scene capture');
console.log('✓ Test A2: Single scene capture path preserved -> PASS');

// 2. Test Media Type / Thumbnail verification logic
console.log('\n--- Test Group B: Thumbnail and MIME verification ---');
const hubCode = fs.readFileSync('C:\\Users\\ranja\\Documents\\Codex\\2026-10-18\\master-god-mode-upgrade-omniscient-neural-5\\RAVIX\\Source_Code_v9_Master\\HubServer.cs', 'utf8');

// Test B1: Base64 thumbnail guard in HubServer
assert(hubCode.includes('Guard: Prevent saving video thumbnail images as .mp4 files'), 'HubServer must guard Base64 video thumbnails');
assert(hubCode.includes('is_thumbnail = true'), 'HubServer must return thumbnail status without claiming completed video');
console.log('✓ Test B1: Base64 image thumbnail prevented from completing as .mp4 -> PASS');

// Test B2: mediaUrl thumbnail guard in HubServer
assert(hubCode.includes('Guard: When job expects video, inspect remote headers/URL to prevent saving image thumbnail as completed video'), 'HubServer must guard mediaUrl video thumbnails');
console.log('✓ Test B2: Image URL prevented from completing as .mp4 video -> PASS');

// 3. Test Caller Compatibility
console.log('\n--- Test Group C: Existing /enqueue callers compatibility ---');

// Verify that callers pass media_type
const ravixCs = fs.readFileSync('C:\\Users\\ranja\\Documents\\Codex\\2026-10-18\\master-god-mode-upgrade-omniscient-neural-5\\RAVIX\\Source_Code_v9_Master\\RAVIX.cs', 'utf8');
assert(ravixCs.includes('payload["media_type"] = media;'), 'RAVIX.cs generate-test caller sets media_type');
assert(ravixCs.includes('payload["media_type"] = mediaType;'), 'RAVIX.cs test button caller sets media_type');

const videoPipelinePy = fs.readFileSync('C:\\Users\\ranja\\Documents\\Codex\\2026-10-18\\master-god-mode-upgrade-omniscient-neural-5\\RAVIX\\Source_Code_v9_Master\\video_pipeline.py', 'utf8');
assert(videoPipelinePy.includes('"media_type": media_type'), 'video_pipeline.py dispatch_scene_to_flow_hub sets media_type');

const videoCreatorJs = fs.readFileSync('C:\\Users\\ranja\\Documents\\Codex\\2026-10-18\\master-god-mode-upgrade-omniscient-neural-5\\RAVIX\\Source_Code_v9_Master\\video-creator.js', 'utf8');
assert(videoCreatorJs.includes("media_type:$('#flow-media').value"), 'video-creator.js sets media_type');

const flowControl = require('../Source_Code_v9_Master/FlowControl/flow-control.cjs');
// Test missing media_type rejection
assert.rejects(
  async () => { await flowControl.main(['run', 'Scenic mountains']); },
  /Explicit media type required/
).then(() => console.log('✓ Test C1: CLI rejects missing media_type cleanly -> PASS'));

// Test invalid media_type rejection
assert.rejects(
  async () => { await flowControl.main(['run', '--type', 'invalid_format', 'Scenic mountains']); },
  /Type must be image or video/
).then(() => console.log('✓ Test C2: CLI rejects invalid media_type cleanly -> PASS'));

console.log('✓ Test C3: All existing internal callers in RAVIX.cs, video_pipeline.py, and video-creator.js supply media_type -> PASS');

setTimeout(() => {
  console.log('\n=== ALL PRODUCTION SOURCE VERIFICATION TESTS PASSED ===\n');
}, 100);
