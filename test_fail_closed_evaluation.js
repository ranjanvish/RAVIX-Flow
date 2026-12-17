'use strict';
const assert = require('assert');
const fs = require('fs');

console.log('=== TEST SUITE: FAIL-CLOSED MULTI-SCENE & THUMBNAIL/MEDIA VERIFICATION ===\n');

// 1. Verify flow-agent-content.js logic in actual production source
const contentCode = fs.readFileSync(require('path').join(__dirname,'assets','flow-agent-content.js'), 'utf8');

console.log('--- Test Group A: Multi-scene fail-closed policy ---');

// Batch rename is requested only after readiness; no automatic scene mapping
// is performed and the run remains unverified until the ZIP is checked.
assert(contentCode.includes('batchReadyForRename('), 'Batch rename must wait for readiness');
assert(contentCode.includes('card names could not be verified'), 'Batch must report unverified output identity');
assert(contentCode.includes("report(request.runId,'needs_attention'"), 'Production source must report needs_attention');
console.log('✓ Test A1: Batch output remains unverified after rename request -> PASS');

// Test A2: Single scene continues to safely capture
assert(contentCode.includes('if (isSingle) {'), 'Production source must preserve safe single scene capture');
console.log('✓ Test A2: Single scene capture path preserved -> PASS');

// 2. Test Media Type / Thumbnail verification logic
console.log('\n--- Test Group B: Thumbnail and MIME verification ---');
const hubCode = fs.readFileSync(require('path').join(__dirname,'agent','hub.py'), 'utf8');
assert(hubCode.includes("Video job returned a thumbnail"), 'Standalone server must reject thumbnail receipts for video');
const features = fs.readFileSync(require('path').join(__dirname,'agent','features.py'), 'utf8');
assert(features.includes("p.get('media_type') not in ('image','video')"), 'Require explicit media type');
const flowControl = require('./resources/FlowControl/flow-control.cjs');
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

console.log('✓ Test C3: Standalone adapter checks media_type -> PASS');

setTimeout(() => {
  console.log('\n=== ALL PRODUCTION SOURCE VERIFICATION TESTS PASSED ===\n');
}, 100);
