'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const src=fs.readFileSync(__dirname+'/assets/flow-agent-background.js','utf8');
const from=src.indexOf('async function flowAgentReceiveFile('),to=src.indexOf('\nchrome.runtime.onMessage.addListener',from);
assert(from>=0&&to>from);
function setup(reply){const counts=new Map(),events=[];const run=new Function('flowAgentTerminalRuns','flowAgentActive','flowAgentPost','flowAgentFileCounts','flowAgentSendEvent',`${src.slice(from,to)}; return flowAgentReceiveFile`)(new Map(),{},async()=>reply,counts,async event=>events.push(event));return {counts,events,run};}
test('thumbnail never counts as video file',async()=>{const x=setup({ok:true,file:'thumb.jpg',is_thumbnail:true});const r=await x.run({runId:'run',base64Data:'data:image/jpeg;base64,AA==',mediaType:'image/jpeg'},{});assert.equal(r.ok,false);assert.equal(x.counts.get('run'),undefined);assert.equal(x.events[0].event,'download_failed')});
test('missing receipt never counts as capture',async()=>{const x=setup({ok:true,files:[]});const r=await x.run({runId:'run',base64Data:'data:video/mp4;base64,AA==',mediaType:'video/mp4'},{});assert.equal(r.ok,false);assert.equal(x.counts.get('run'),undefined)});
test('confirmed file receipt counts exactly once',async()=>{const x=setup({ok:true,filePath:'result.mp4'});const r=await x.run({runId:'run',base64Data:'data:video/mp4;base64,AA==',mediaType:'video/mp4'},{});assert.equal(r.ok,true);assert.equal(x.counts.get('run'),1)});
