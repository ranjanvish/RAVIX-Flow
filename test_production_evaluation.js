const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

// 1. Read production source directly
const sourcePath = 'C:\\Users\\ranja\\Documents\\Codex\\2026-10-18\\master-god-mode-upgrade-omniscient-neural-5\\RAVIX\\Chrome_Extension\\assets\\flow-agent-content.js';
const sourceCode = fs.readFileSync(sourcePath, 'utf8');

function HTMLElement() {}

// 2. Setup mock browser DOM & Chrome APIs in VM context
function runInContext(customDOM = {}) {
  const context = {
    innerWidth: 1920,
    innerHeight: 1080,
    location: { href: 'https://flow.google.com/project/test' },
    document: customDOM.document || {
      querySelectorAll: () => [],
      querySelector: () => null,
      body: { innerText: '' },
      addEventListener: () => {}
    },
    chrome: {
      runtime: {
        sendMessage: async () => ({ ok: true }),
        onMessage: { addListener: () => {} }
      }
    },
    window: {
      addEventListener: () => {},
      FlowSuperSync: customDOM.FlowSuperSync || {}
    },
    getComputedStyle: () => ({ visibility: 'visible', display: 'block', backgroundColor: 'rgb(0,0,0)' }),
    HTMLElement,
    module: { exports: {} },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Promise,
    Set,
    Map,
    Date,
    Math,
    String,
    Number,
    JSON,
    Error,
    console
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(sourceCode, context);
  return context;
}

console.log('=== TEST SUITE: PRODUCTION FLOW-AGENT-CONTENT EVALUATION ===');

// --- Test Group A: submitButton Exactness & Ambiguity Rejection ---
console.log('\n--- Group A: submitButton tests ---');

// Test A1: Unambiguous exact "Start generation" button
{
  const mockButton = Object.create(HTMLElement.prototype);
  mockButton.disabled = false;
  mockButton.getAttribute = attr => attr === 'aria-label' ? 'Start generation' : null;
  mockButton.innerText = 'arrow_forward';
  mockButton.getBoundingClientRect = () => ({ left: 1200, top: 600, width: 40, height: 40 });
  mockButton.classList = { contains: () => false };

  const mockDrawer = Object.create(HTMLElement.prototype);
  mockDrawer.contains = el => true;
  mockDrawer.querySelectorAll = () => [];
  mockDrawer.innerText = '';
  mockDrawer.getBoundingClientRect = () => ({ left: 1000, top: 0, width: 500, height: 1000 });

  const mockInput = Object.create(HTMLElement.prototype);
  mockInput.getBoundingClientRect = () => ({ left: 1100, top: 400, width: 400, height: 100 });
  mockInput.closest = () => mockDrawer;

  const customDOM = {
    document: {
      querySelectorAll: selector => {
        if (selector.includes('button')) return [mockButton];
        if (selector.includes('textarea') || selector.includes('textbox')) return [mockInput];
        return [];
      },
      body: { innerText: '' },
      addEventListener: () => {}
    }
  };

  const ctx = runInContext(customDOM);
  const found = ctx.module.exports.submitButton(mockInput);
  assert.strictEqual(found, mockButton, 'A1 Failed: Exact Start generation button must be resolved');
  console.log('✓ Test A1: Exact unambiguous Start generation button resolved -> PASS');
}

// Test A2: Multiple Start generation candidates (Ambiguity -> must return null)
{
  const btn1 = Object.create(HTMLElement.prototype);
  btn1.disabled = false;
  btn1.getAttribute = attr => attr === 'aria-label' ? 'Start generation' : null;
  btn1.innerText = 'arrow_forward';
  btn1.getBoundingClientRect = () => ({ left: 1200, top: 600, width: 40, height: 40 });
  btn1.classList = { contains: () => false };

  const btn2 = Object.create(HTMLElement.prototype);
  btn2.disabled = false;
  btn2.getAttribute = attr => attr === 'aria-label' ? 'Start generation' : null;
  btn2.innerText = 'arrow_forward';
  btn2.getBoundingClientRect = () => ({ left: 1250, top: 600, width: 40, height: 40 });
  btn2.classList = { contains: () => false };

  const mockDrawer = Object.create(HTMLElement.prototype);
  mockDrawer.contains = () => true;
  mockDrawer.querySelectorAll = () => [];
  mockDrawer.innerText = '';
  mockDrawer.getBoundingClientRect = () => ({ left: 1000, top: 0, width: 500, height: 1000 });

  const mockInput = Object.create(HTMLElement.prototype);
  mockInput.getBoundingClientRect = () => ({ left: 1100, top: 400, width: 400, height: 100 });
  mockInput.closest = () => mockDrawer;

  const customDOM = {
    document: {
      querySelectorAll: selector => {
        if (selector.includes('button')) return [btn1, btn2];
        if (selector.includes('textarea') || selector.includes('textbox')) return [mockInput];
        return [];
      },
      body: { innerText: '' },
      addEventListener: () => {}
    }
  };

  const ctx = runInContext(customDOM);
  const found = ctx.module.exports.submitButton(mockInput);
  assert.strictEqual(found, null, 'A2 Failed: Multiple Start generation candidates must return null (fail closed)');
  console.log('✓ Test A2: Multiple Start generation candidates fail closed -> PASS');
}

// Test A3: Unrelated arrow buttons (e.g., carousel navigation / dropdown) must NOT be selected
{
  const unrelatedArrow = Object.create(HTMLElement.prototype);
  unrelatedArrow.disabled = false;
  unrelatedArrow.getAttribute = attr => attr === 'aria-label' ? 'Next item in carousel' : null;
  unrelatedArrow.innerText = 'arrow_forward';
  unrelatedArrow.getBoundingClientRect = () => ({ left: 200, top: 200, width: 40, height: 40 }); // Outside drawer
  unrelatedArrow.classList = { contains: () => false };

  const mockDrawer = Object.create(HTMLElement.prototype);
  mockDrawer.contains = el => false;
  mockDrawer.querySelectorAll = () => [];
  mockDrawer.innerText = '';
  mockDrawer.getBoundingClientRect = () => ({ left: 1000, top: 0, width: 500, height: 1000 });

  const mockInput = Object.create(HTMLElement.prototype);
  mockInput.getBoundingClientRect = () => ({ left: 1100, top: 400, width: 400, height: 100 });
  mockInput.closest = () => mockDrawer;

  const customDOM = {
    document: {
      querySelectorAll: selector => {
        if (selector.includes('button')) return [unrelatedArrow];
        if (selector.includes('textarea') || selector.includes('textbox')) return [mockInput];
        return [];
      },
      body: { innerText: '' },
      addEventListener: () => {}
    }
  };

  const ctx = runInContext(customDOM);
  const found = ctx.module.exports.submitButton(mockInput);
  assert.strictEqual(found, null, 'A3 Failed: Unrelated arrow button must NOT be selected');
  console.log('✓ Test A3: Unrelated arrow button outside drawer rejected -> PASS');
}

// --- Test Group B: Submission Acceptance Logic Evaluation ---
console.log('\n--- Group B: Production submissionAccepted Logic Tests ---');

// Extract submissionAccepted body from production code to test in VM with controlled states
const submissionLogicMatch = sourceCode.match(/const submissionAccepted=\(\)=>\{([\s\S]*?)\};\s*for\(let i=0;i<50&&!submissionAccepted\(\);i\+\+\)/m);
assert.ok(submissionLogicMatch, 'Could not locate submissionAccepted in production source');
const submissionAcceptedFn = new Function(
  'input', 'text', 'actual', 'request', 'baselineCards', 'baselineApprovals',
  'baselineChat', 'baselineMessageCount', 'baselineMessageSet', 'chatSnapshot',
  'comparablePrompt', 'document', 'window', 'visible',
  submissionLogicMatch[1]
);

const comparablePrompt = value => String(value).replace(/\s+/gu, ' ').trim();
const visible = () => true;

function createMockDoc(dialogs = []) {
  return {
    querySelectorAll: selector => {
      if (selector.includes('button')) return [];
      if (selector.includes('dialog') || selector.includes('radiogroup')) return dialogs;
      return [];
    }
  };
}

// Test B1: Complete normalized prompt matched in newly added user message -> ACCEPTED
{
  const submittedPrompt = 'Aspect ratio: 16:9\n\nGenerate all the following video scenes in one batch:\n\nScene 1: Red paper boat, 4 seconds.\n\nScene 2: Yellow paper boat, 6 seconds.';
  const request = {
    mode: 'agent',
    prompts: ['Scene 1: Red paper boat, 4 seconds.', 'Scene 2: Yellow paper boat, 6 seconds.']
  };

  const baselineChat = { agentChatMessages: ['Old user message', 'Old assistant reply'], lastAgentReply: 'Old assistant reply' };
  const currentChat = {
    agentChatMessages: [
      'Old user message',
      'Old assistant reply',
      // Newly added user chat message containing COMPLETE submitted text
      'Aspect ratio: 16:9\n\nGenerate all the following video scenes in one batch:\n\nScene 1: Red paper boat, 4 seconds.\n\nScene 2: Yellow paper boat, 6 seconds.'
    ],
    lastAgentReply: 'Old assistant reply'
  };

  const input = { value: submittedPrompt, innerText: submittedPrompt }; // Still unchanged in composer
  const accepted = submissionAcceptedFn(
    input, submittedPrompt, submittedPrompt, request, new Set(), new Set(),
    baselineChat, 2, new Set(baselineChat.agentChatMessages), () => currentChat,
    comparablePrompt, createMockDoc(), {}, visible
  );
  assert.strictEqual(accepted, true, 'B1 Failed: Full prompt match in new chat must be accepted');
  console.log('✓ Test B1: Complete normalized prompt in new chat message -> ACCEPTED');
}

// Test B2: Generic new assistant message (WITHOUT full user prompt) -> REJECTED
{
  const submittedPrompt = 'Scene 1: Red boat, 4 seconds.';
  const request = { mode: 'agent', prompts: [submittedPrompt] };

  const baselineChat = { agentChatMessages: ['Old chat'], lastAgentReply: 'Old reply' };
  const currentChat = {
    agentChatMessages: [
      'Old chat',
      // Unrelated new assistant response!
      'Sure, I can help you brainstorm mythological art or characters!'
    ],
    lastAgentReply: 'Sure, I can help you brainstorm mythological art or characters!'
  };

  const input = { value: submittedPrompt, innerText: submittedPrompt };
  const accepted = submissionAcceptedFn(
    input, submittedPrompt, submittedPrompt, request, new Set(), new Set(),
    baselineChat, 1, new Set(baselineChat.agentChatMessages), () => currentChat,
    comparablePrompt, createMockDoc(), {}, visible
  );
  assert.strictEqual(accepted, false, 'B2 Failed: Generic assistant message must be REJECTED');
  console.log('✓ Test B2: Generic new assistant message without prompt match -> REJECTED');
}

// Test B3: Pre-existing approval dialog (already in baseline) -> REJECTED
{
  const submittedPrompt = 'Scene 1: Red boat, 4 seconds.';
  const request = { mode: 'agent', prompts: [submittedPrompt] };

  const oldDialog = {
    innerText: 'Would you like to approve 38 credits for video generation?',
    getAttribute: () => null,
    querySelectorAll: () => [{
      disabled: false,
      innerText: 'Approve',
      getAttribute: () => 'Approve'
    }]
  };
  const baselineApprovals = new Set([oldDialog]);

  const input = { value: submittedPrompt, innerText: submittedPrompt };
  const accepted = submissionAcceptedFn(
    input, submittedPrompt, submittedPrompt, request, new Set(), baselineApprovals,
    { agentChatMessages: [] }, 0, new Set(), () => ({ agentChatMessages: [] }),
    comparablePrompt, createMockDoc([oldDialog]), {}, visible
  );
  assert.strictEqual(accepted, false, 'B3 Failed: Pre-existing approval dialog must be REJECTED');
  console.log('✓ Test B3: Pre-existing approval dialog in baseline -> REJECTED');
}

// Test B4: Newly appeared exact video credit approval dialog -> ACCEPTED
{
  const submittedPrompt = 'Scene 1: Red boat, 4 seconds.';
  const request = { mode: 'agent', mediaType: 'video', prompts: [submittedPrompt] };

  const oldDialog = { innerText: 'Old dialog', getAttribute: () => null, querySelectorAll: () => [] };
  const newCreditDialog = {
    innerText: 'Would you like to approve 38 credits for 2 video generations?',
    getAttribute: () => null,
    querySelectorAll: selector => {
      if (selector.includes('button')) return [{
        disabled: false,
        innerText: 'Approve',
        getAttribute: () => 'Approve'
      }];
      return [];
    }
  };
  const baselineApprovals = new Set([oldDialog]);

  const input = { value: submittedPrompt, innerText: submittedPrompt };
  const accepted = submissionAcceptedFn(
    input, submittedPrompt, submittedPrompt, request, new Set(), baselineApprovals,
    { agentChatMessages: [] }, 0, new Set(), () => ({ agentChatMessages: [] }),
    comparablePrompt, createMockDoc([oldDialog, newCreditDialog]), {}, visible
  );
  assert.strictEqual(accepted, true, 'B4 Failed: Newly appeared exact video credit approval must be ACCEPTED');
  request.mediaType='image';
  const imageAccepted=submissionAcceptedFn(input, submittedPrompt, submittedPrompt, request, new Set(), baselineApprovals, {agentChatMessages:[]}, 0, new Set(), () => ({agentChatMessages:[]}), comparablePrompt, createMockDoc([oldDialog,newCreditDialog]), {}, visible);
  assert.strictEqual(imageAccepted,false,'A video credit dialog must not confirm an image request');
  console.log('✓ Test B4: Fresh exact video credit approval dialog -> ACCEPTED');
}

// Test B5: Partial 20-character substring only (without full prompt) -> REJECTED
{
  const submittedPrompt = 'Scene 1: A red paper boat slowly floats left to right on a calm blue pond, gentle daylight, 4 seconds.';
  const request = { mode: 'agent', prompts: [submittedPrompt] };

  const baselineChat = { agentChatMessages: ['Old chat'], lastAgentReply: 'Old reply' };
  const currentChat = {
    agentChatMessages: [
      'Old chat',
      // Incomplete partial match (e.g. user just said "scene 1: a red paper boat")
      'Scene 1: A red paper boat'
    ],
    lastAgentReply: 'Old reply'
  };

  const input = { value: submittedPrompt, innerText: submittedPrompt };
  const accepted = submissionAcceptedFn(
    input, submittedPrompt, submittedPrompt, request, new Set(), new Set(),
    baselineChat, 1, new Set(baselineChat.agentChatMessages), () => currentChat,
    comparablePrompt, createMockDoc(), {}, visible
  );
  assert.strictEqual(accepted, false, 'B5 Failed: Partial substring match must be REJECTED');
  console.log('✓ Test B5: Partial short substring without full prompt -> REJECTED');
}

// Test B6: In-drawer Permission options radiogroup with Approve radio button -> ACCEPTED
{
  const submittedPrompt = 'A red paper kite gliding over a quiet snowy forest at sunrise, cinematic camera movement, duration 4 seconds.';
  const request = { mode: 'agent', mediaType: 'video', prompts: [submittedPrompt] };

  const radioApprove = {
    disabled: false,
    getAttribute: attr => attr === 'aria-label' ? 'Approve' : (attr === 'role' ? 'radio' : null),
    innerText: 'check Approve'
  };
  const radioAlways = {
    disabled: false,
    getAttribute: attr => attr === 'aria-label' ? 'Always approve in project' : (attr === 'role' ? 'radio' : null),
    innerText: 'check Always approve in project'
  };

  const newRadioGroup = {
    getAttribute: attr => attr === 'aria-label' ? 'Permission options' : (attr === 'role' ? 'radiogroup' : null),
    innerText: 'Approve Always approve in project Reject',
    querySelectorAll: selector => {
      if (selector.includes('button') || selector.includes('radio')) return [radioApprove, radioAlways];
      return [];
    }
  };

  const input = { value: submittedPrompt, innerText: submittedPrompt }; // Unchanged in composer
  const accepted = submissionAcceptedFn(
    input, submittedPrompt, submittedPrompt, request, new Set(), new Set(), // baseline has no approvals
    { agentChatMessages: [] }, 0, new Set(), () => ({ agentChatMessages: [] }),
    comparablePrompt, createMockDoc([newRadioGroup]), {}, visible
  );
  assert.strictEqual(accepted, true, 'B6 Failed: In-drawer permission radiogroup with Approve button must be ACCEPTED');
  request.mediaType = 'image';
  const imageRadioAccepted = submissionAcceptedFn(input, submittedPrompt, submittedPrompt, request, new Set(), new Set(), { agentChatMessages: [] }, 0, new Set(), () => ({ agentChatMessages: [] }), comparablePrompt, createMockDoc([newRadioGroup]), {}, visible);
  assert.strictEqual(imageRadioAccepted, true, 'Image requests can also require one-time approval');
  console.log('✓ Test B6: In-drawer Permission options for video and image -> ACCEPTED');
}

console.log('\n=== ALL TESTS EVALUATING ACTUAL PRODUCTION SOURCE PASSED ===');
