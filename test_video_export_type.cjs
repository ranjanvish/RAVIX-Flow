'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const s=fs.readFileSync(__dirname+'/assets/flow_super_sync.js','utf8');
const start=s.indexOf('  async function downloadSelectedZip(arg) {'),end=s.indexOf('  async function handleFlowInstantAction(',start);
const f=new Function('detectAllCenterGridCards','location','fetch','AbortSignal','FileReader','createImageBitmap',s.slice(start,end)+';return downloadSelectedZip;');
function runner(type,tag,mime){let fetched=0;const grid=[{name:'Scene 1',type,mediaEl:{tagName:tag,src:'https://flow.google.com/asb/abc'}}];const run=f(()=>grid,{pathname:'/'},async()=>{fetched++;return {ok:true,url:grid[0].mediaEl.src,blob:async()=>({size:1,type:mime})}},AbortSignal,class{readAsDataURL(){this.result='data:image/jpeg;base64,AA==';this.onload()}},async()=>({width:100,height:100,close(){}}));return {run,get fetched(){return fetched}}}
test('video poster cannot be exported as video',async()=>{const a=runner('VIDEO','IMG','image/jpeg'),r=await a.run({indices:[0],expected_names:['Scene 1']});assert.equal(r.ok,false);assert.equal(a.fetched,0);assert.match(r.exported[0].error,/POSTER_ONLY/)});
test('video response rejects image mime',async()=>{const a=runner('VIDEO','VIDEO','image/jpeg'),r=await a.run({indices:[0],expected_names:['Scene 1']});assert.equal(r.ok,false);assert.match(r.exported[0].error,/NON_VIDEO/)});
test('image response remains exportable',async()=>{const a=runner('IMAGE','IMG','image/jpeg'),r=await a.run({indices:[0],expected_names:['Scene 1']});assert.equal(r.ok,true);assert.equal(r.count,1)});
