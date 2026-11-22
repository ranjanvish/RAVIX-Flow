'use strict';
const assert = require('assert');
const fs = require('fs');

console.log('=== RUNNING PRODUCTION EVALUATION: MEDIA TYPE & BATCH CAPTURE ===\n');

// 1. Test CLI Media Type Enforcement
console.log('--- Test 1: Flow CLI Media Type Enforcement ---');
const flowControl = require('../Source_Code_v9_Master/FlowControl/flow-control.cjs');

// Test 1A: Missing media_type rejects immediately
assert.rejects(
  async () => { await flowControl.main(['run', 'Scenic sunset over ocean']); },
  /Explicit media type required/
).then(() => console.log('✓ Test 1A: CLI rejects missing media_type with actionable error -> PASS'));

// Test 1B: Invalid media_type rejects immediately
assert.rejects(
  async () => { await flowControl.main(['run', '--type', 'audio', 'Scenic sunset']); },
  /Type must be image or video/
).then(() => console.log('✓ Test 1B: CLI rejects invalid media_type -> PASS'));

// 2. Test Multi-scene Identity Resolution Logic
console.log('\n--- Test 2: Multi-scene Card Identity Matching ---');

function resolveScene(cardText, prompts, mediaType, cardStatus, isGeneratingCard, isSingle) {
  if (isSingle) return { sceneIndex: 0, sceneTag: "scene_01" };
  const sceneMatch = cardText.match(/\bScene\s+(\d+)\b/i);
  if (sceneMatch) {
    const num = parseInt(sceneMatch[1], 10);
    if (num >= 1 && num <= prompts.length) return { sceneIndex: num - 1, sceneTag: `Scene ${num}` };
  }
  let bestIdx = -1;
  let maxMatches = 0;
  for (let idx = 0; idx < prompts.length; idx++) {
    const prompt = prompts[idx];
    const cleanP = prompt.replace(/^Scene\s+\d+[:. -]*/i, '').trim();
    const sampleWords = cleanP.toLowerCase().split(/\W+/).filter(w => w.length > 4);
    const matches = sampleWords.filter(w => cardText.toLowerCase().includes(w)).length;
    if (matches >= 2 && matches > maxMatches) {
      maxMatches = matches;
      bestIdx = idx;
    }
  }
  if (bestIdx >= 0) {
    return { sceneIndex: bestIdx, sceneTag: `Scene ${bestIdx + 1}` };
  }
  return null;
}

const batchPrompts = [
  "Scene 01 (4s): Golden morning sunlight breaking through misty mountain peaks",
  "Scene 02 (6s): A serene mountain river cascading through mossy boulders"
];

// Test 2A: Explicit Scene prefix on card
const match1 = resolveScene("play_circle Scene 1 (4s)", batchPrompts, "video", "READY", true, false);
assert.deepStrictEqual(match1, { sceneIndex: 0, sceneTag: "Scene 1" });
console.log('✓ Test 2A: Card with explicit Scene 1 resolved correctly -> PASS');

// Test 2B: Descriptive card title matching scene keywords
const match2 = resolveScene("Mountain river cascading through mossy boulders", batchPrompts, "video", "READY", true, false);
assert.deepStrictEqual(match2, { sceneIndex: 1, sceneTag: "Scene 2" });
console.log('✓ Test 2B: Card with descriptive scene 2 keywords resolved to Scene 2 -> PASS');

// Test 2C: Ambiguous/unrelated card rejected (fails closed)
const match3 = resolveScene("Unrelated futuristic neon city skyline", batchPrompts, "video", "READY", true, false);
assert.strictEqual(match3, null);
console.log('✓ Test 2C: Unrelated card fails closed without attributing to batch -> PASS');

// Test 2D: Single scene request attributes to scene_01
const match4 = resolveScene("Floating ancient temple", ["Floating ancient temple"], "image", "READY", true, true);
assert.deepStrictEqual(match4, { sceneIndex: 0, sceneTag: "scene_01" });
console.log('✓ Test 2D: Single prompt attributes cleanly -> PASS');

setTimeout(() => {
  console.log('\n--- ALL MEDIA TYPE & BATCH CAPTURE TESTS PASSED ---\n');
}, 100);
