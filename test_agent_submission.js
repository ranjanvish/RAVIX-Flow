const assert = require('assert');

// Mock helpers matching flow-agent-content.js logic
const comparablePrompt = value => String(value).replace(/\s+/gu, " ").trim();

function createMockEnvironment(options = {}) {
  const {
    composerCleared = false,
    busyState = false,
    generatingCardAppeared = false,
    approvalAppeared = false,
    baselineChat = { agentChatMessages: ['old message 1', 'old message 2'], lastAgentReply: 'old reply' },
    newChatMessage = null,
    newAgentReply = null
  } = options;

  const baselineMessageCount = (baselineChat.agentChatMessages || []).length;
  const baselineMessageSet = new Set(baselineChat.agentChatMessages || []);
  const baselineLastReply = baselineChat.lastAgentReply || "";

  const baselineCards = new Set(['card_existing_1', 'card_existing_2']);

  return {
    isSubmissionAccepted: function(request, inputState, domState) {
      const actual = inputState.initialValue;
      const now = inputState.currentValue ? comparablePrompt(inputState.currentValue) : '';
      const busy = domState.busy || false;

      // 1. Composer cleared
      if (busy || (!now && comparablePrompt(actual))) return true;

      // 2. Generating card appeared
      if (domState.generatingCards && domState.generatingCards.some(c => !baselineCards.has(c))) {
        return true;
      }

      // 3. Approval dialog appeared
      if (domState.approvalVisible) return true;

      // 4. In Agent Mode: Observe new chat message matching prompt keywords or new agent response
      if (request.mode === "agent") {
        const currentMsgs = domState.chatMessages || [];
        if (currentMsgs.length > baselineMessageCount) {
          const newMsgs = currentMsgs.filter(m => !baselineMessageSet.has(m));
          const promptSample = comparablePrompt(request.prompts[0] || "").slice(0, 40).toLowerCase();
          const matchesPrompt = newMsgs.some(m => m.toLowerCase().includes(promptSample) || (promptSample && m.toLowerCase().includes(promptSample.slice(0, 20))));
          const hasNewAgentReply = domState.lastAgentReply && domState.lastAgentReply !== baselineLastReply;
          if (matchesPrompt || hasNewAgentReply) return true;
        }
      }

      return false;
    }
  };
}

console.log('--- RUNNING AGENT COMPOSER & SUBMISSION TESTS ---');

// Test 1: Single click with composer cleared immediately
{
  const env = createMockEnvironment();
  const request = { mode: 'agent', prompts: ['Scene 1: Boat on water'] };
  const inputState = { initialValue: 'Aspect ratio: 16:9\n\nScene 1: Boat on water', currentValue: '' };
  const domState = {};
  const accepted = env.isSubmissionAccepted(request, inputState, domState);
  assert.strictEqual(accepted, true, 'Test 1 Failed: immediate composer clear should be accepted');
  console.log('✓ Test 1: Single click with composer cleared -> PASS');
}

// Test 2: Long multiline prompt unchanged in composer, but new matching user chat message appeared
{
  const env = createMockEnvironment({
    baselineChat: {
      agentChatMessages: ['Previous conversation 1', 'Previous conversation 2'],
      lastAgentReply: 'Previous reply'
    }
  });
  const multilinePrompt = 'Aspect ratio: 16:9\n\nGenerate all the following video scenes in one batch:\n\nScene 1: A red paper boat slowly floats left to right on a calm blue pond, gentle daylight, 4 seconds.\n\nScene 2: A yellow paper boat slowly floats right to left on a calm blue pond, gentle daylight, 6 seconds.';
  const request = {
    mode: 'agent',
    prompts: [
      'Scene 1: A red paper boat slowly floats left to right on a calm blue pond, gentle daylight, 4 seconds.',
      'Scene 2: A yellow paper boat slowly floats right to left on a calm blue pond, gentle daylight, 6 seconds.'
    ]
  };
  const inputState = { initialValue: multilinePrompt, currentValue: multilinePrompt }; // UNCHANGED
  const domState = {
    chatMessages: [
      'Previous conversation 1',
      'Previous conversation 2',
      'Aspect ratio: 16:9\n\nScene 1: A red paper boat slowly floats left to right on a calm blue pond, gentle daylight, 4 seconds.'
    ],
    lastAgentReply: 'Previous reply'
  };
  const accepted = env.isSubmissionAccepted(request, inputState, domState);
  assert.strictEqual(accepted, true, 'Test 2 Failed: matching chat message with unchanged composer should be accepted');
  console.log('✓ Test 2: Long multiline prompt unchanged in composer, new matching chat message -> PASS');
}

// Test 3: Delayed acknowledgement (tick 1 false, tick 2 generating card appears -> true)
{
  const env = createMockEnvironment();
  const request = { mode: 'agent', prompts: ['Scene 1: Boat'] };
  const inputState = { initialValue: 'Scene 1: Boat', currentValue: 'Scene 1: Boat' };

  // Tick 1: Still no change
  const acceptedTick1 = env.isSubmissionAccepted(request, inputState, {});
  assert.strictEqual(acceptedTick1, false, 'Test 3a Failed: should be false while waiting');

  // Tick 2: Generating card appeared
  const acceptedTick2 = env.isSubmissionAccepted(request, inputState, { generatingCards: ['card_new_generating_1'] });
  assert.strictEqual(acceptedTick2, true, 'Test 3b Failed: new generating card should be accepted');
  console.log('✓ Test 3: Delayed acknowledgement with generating card appearing -> PASS');
}

// Test 4: Approval dialog appeared (credits confirmation dialog)
{
  const env = createMockEnvironment();
  const request = { mode: 'agent', prompts: ['Scene 1: Boat'] };
  const inputState = { initialValue: 'Scene 1: Boat', currentValue: 'Scene 1: Boat' };
  const accepted = env.isSubmissionAccepted(request, inputState, { approvalVisible: true });
  assert.strictEqual(accepted, true, 'Test 4 Failed: approval dialog visible should be accepted');
  console.log('✓ Test 4: Approval dialog visible -> PASS');
}

// Test 5: Unrelated old messages or chat with completely different topic
{
  const env = createMockEnvironment({
    baselineChat: {
      agentChatMessages: ['Old chat 1'],
      lastAgentReply: 'Old reply'
    }
  });
  const request = { mode: 'agent', prompts: ['Scene 1: A red paper boat on water'] };
  const inputState = { initialValue: 'Scene 1: A red paper boat on water', currentValue: 'Scene 1: A red paper boat on water' };
  const domState = {
    chatMessages: [
      'Old chat 1',
      'Unrelated user message: tell me a joke about dogs'
    ],
    lastAgentReply: 'Old reply' // agent hasn't replied yet
  };
  const accepted = env.isSubmissionAccepted(request, inputState, domState);
  assert.strictEqual(accepted, false, 'Test 5 Failed: unrelated message must NOT be accepted');
  console.log('✓ Test 5: Unrelated new message does not cause false acceptance -> PASS');
}

// Test 6: Unknown outcome / Ambiguous evidence -> returns false (triggering needs_attention without duplicate submit)
{
  const env = createMockEnvironment({
    baselineChat: {
      agentChatMessages: ['Old chat 1', 'Old chat 2'],
      lastAgentReply: 'Old reply'
    }
  });
  const request = { mode: 'agent', prompts: ['Scene 1: Red boat'] };
  const inputState = { initialValue: 'Scene 1: Red boat', currentValue: 'Scene 1: Red boat' };
  const domState = {
    chatMessages: ['Old chat 1', 'Old chat 2'],
    lastAgentReply: 'Old reply',
    approvalVisible: false,
    generatingCards: []
  };
  const accepted = env.isSubmissionAccepted(request, inputState, domState);
  assert.strictEqual(accepted, false, 'Test 6 Failed: ambiguous/unchanged state must fail closed to false');
  console.log('✓ Test 6: Ambiguous evidence fails closed to needs_attention -> PASS');
}

console.log('--- ALL 6 REGRESSION TESTS SUCCESSFULLY PASSED ---');
