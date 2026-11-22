const {test}=require('node:test'), assert=require('node:assert/strict'),fs=require('fs');
const s=fs.readFileSync(__dirname+'/assets/flow-agent-background.js','utf8');
const a=s.indexOf('async function flowAgentSendEvent('),b=s.indexOf('\nasync function flowAgentUpdatePresence(',a);
function setup(){const posts=[];const active={runId:'r',expected:1};const f=new Function('flowAgentTerminalRuns','flowAgentTransfers','flowAgentFileCounts','flowAgentActive','flowAgentPost','flowAgentChat',s.slice(a,b)+'; return flowAgentSendEvent')(new Map(),new Map(),new Map(),active,async(path,payload)=>{posts.push(payload);return {ok:true}},{});return {f,posts}}
test('run-associated live result completes without file capture',async()=>{const x=setup();await x.f({runId:'r',event:'completed',liveReady:true,observedMedia:1});assert.equal(x.posts[0].status,'completed');assert.equal(x.posts[0].liveReady,true);assert.equal(x.posts[0].observedMedia,1);assert.equal('filePath' in x.posts[0],false)});
test('completion without live evidence or file fails closed',async()=>{const x=setup();await x.f({runId:'r',event:'completed'});assert.equal(x.posts[0].status,'failed')});
