'use strict';
const base='http://127.0.0.1:17841';
const emit=x=>process.stdout.write(JSON.stringify(x,null,2)+'\n');
async function api(route,body){
 if(route==='/flow-control/catalog')return (await api('/api/action',{module:'flow',action:'guide',payload:{}})).controls;
 if(route==='/flow_guide')return api('/api/action',{module:'flow',action:'guide',payload:{}});
 if(route==='/flow_instant_action')return api('/api/action',{module:'flow',action:body.action,payload:body});
 if(route.startsWith('/flow_instant_action/status?')){const j=await api('/api/action',{module:'flow',action:'job',payload:{job_id:new URLSearchParams(route.split('?')[1]).get('action_id')}});return j.result||j;}
 if(route==='/agent/generate'||route==='/direct/generate')return api('/api/action',{module:'flow',action:'generate',payload:{...body,mode:route.split('/')[1]}});
 if(route==='/status')return api('/api/action',{module:'flow',action:'status',payload:{}});
const r=await fetch(base+route,{...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('RAVIX HTTP '+r.status);return r.json();}
async function action(request){let r=await api('/flow_instant_action',request);if(r.ok===false)throw Error(r.error);const id=r.action_id;emit({receipt:id,request});for(let i=0;['queued','pending','dispatched','running'].includes(r.status)&&i<60;i++){await new Promise(resolve=>setTimeout(resolve,500));r=await api('/flow_instant_action/status?action_id='+encodeURIComponent(id));}if(['queued','pending','dispatched','running'].includes(r.status))return {ok:false,status:'pending',action_id:id,message:'Do not resubmit. Use result with this action ID.'};return r;}
async function main(args){const [cmd,id,value]=args;let r;
 if(cmd==='run'){
   const options={mode:'agent'};const words=[];
   const names={'--mode':'mode','--type':'media_type','--ratio':'aspect_ratio','--project':'project_name','--scene':'scene_id','--file':'file'};
   for(let i=1;i<args.length;i++){const token=args[i];if(token==='--'){words.push(...args.slice(i+1));break;}if(names[token]){if(!args[i+1]||args[i+1].startsWith('--'))throw Error('Missing value for '+token);options[names[token]]=args[++i];}else if(token.startsWith('--'))throw Error('Unknown option '+token);else words.push(token);}
   if(!['agent','direct'].includes(options.mode))throw Error('Mode must be agent or direct');
   if(!options.media_type)throw Error("Explicit media type required: pass '--type image' or '--type video'");
   if(!['image','video'].includes(options.media_type))throw Error("Type must be image or video; received: '"+options.media_type+"'");
   if(options.aspect_ratio&&!['1:1','16:9','9:16','4:3','3:4'].includes(options.aspect_ratio))throw Error('Unsupported aspect ratio');
   if(options.file&&words.length)throw Error('Use either --file or prompt text');
   const prompt=options.file?require('node:fs').readFileSync(options.file,'utf8').replace(/^\uFEFF/,''):words.join(' ');
   if(!prompt.trim())throw Error('A prompt or --file is required');
   const mode=options.mode;delete options.mode;delete options.file;
   // Submit once and return immediately. A transport timeout must not trigger a replay.
   try {r=await api('/'+mode+'/generate',{...options,prompt});}
   catch(e){emit({ok:false,status:'submission_unknown',error:e.message,message:'Do not resubmit automatically. Check Flow and the hub for an existing job.'});process.exitCode=1;return;}
 }
 else if(cmd==='job'&&/^[a-zA-Z0-9_-]+$/.test(id||''))r=await api('/job_status?run_id='+encodeURIComponent(id));
 else if(cmd==='doctor'){
   const state=await api('/api/status');r={observed_at:new Date().toISOString(),modules:state.modules,note:'Live connector readiness; no generation submitted.'};
 }
 else if(cmd==='status')r=await api('/status');
 else if(cmd==='catalog'){r=await api('/flow-control/catalog');if(id)r.sections=r.sections.filter(s=>s.category===id||JSON.stringify(s).toLocaleLowerCase().includes(id.toLocaleLowerCase()));}
 else if(cmd==='inspect'){
   r=await action({action:'inspect_ui'});
   if(id!=='--full'&&r.controls)r={ok:r.ok,url:r.url,mode:r.mode,hud:r.hud,visibleText:r.visibleText,controls:r.controls.map(({targetId,role,label,value,checked,disabled,group})=>({targetId,role,label,...(value?{value}:{}),...(checked!==null?{checked}:{}),...(disabled?{disabled}:{}),...(group?{group}:{})})),coverage:r.coverage};
 }
 else if(cmd==='open'&&id)r=await action({action:'open_section',targetId:id});
 else if(cmd==='result'&&/^[a-f0-9]{32}$/.test(id||''))r=await api('/flow_instant_action/status?action_id='+id);
 else if(cmd==='guide')r=await api('/flow_guide');
 else if(cmd==='request'&&id){const fs=require('node:fs');const request=JSON.parse(fs.readFileSync(id,'utf8').replace(/^\uFEFF/,''));if(!['inspect_ui','open_section','click_target','set_target','set_checked','scroll_target'].includes(request.action))throw Error('Use the generation-specific MCP tool for generation.');r=await action(request);}
 else if(['click','set','check','scroll'].includes(cmd)&&/^@ui_\d+_[a-z0-9]+$/.test(id||'')){if(cmd!=='click'&&value===undefined)throw Error('A value is required');r=await action({action:{click:'click_target',set:'set_target',check:'set_checked',scroll:'scroll_target'}[cmd],targetId:id,...(cmd!=='click'?{value}:{} )});}
 else {console.log('RAVIX Flow CLI\n  run [--mode agent|direct] [--type image|video] [--ratio 9:16] [--project name] [--scene id] [--file prompt.txt] <prompt>\n  job <run_id>\n  status\n  doctor\n  catalog [category-or-search]\n  open <section.id>\n  inspect\n  result <action_id>\n  guide\n  click <fresh-targetId>\n  set <fresh-targetId> <text>\n  check <fresh-targetId> true|false\n  scroll <fresh-targetId> up|down\n  request <json-file>\nUse fresh inspect targets; prefer a JSON file for multiline text.');if(cmd&&!['--help','-h'].includes(cmd))process.exitCode=1;return;}
 emit(r);if(r.ok===false)process.exitCode=1;
}
module.exports={main};if(require.main===module)main(process.argv.slice(2)).catch(e=>{emit({ok:false,error:e.message});process.exitCode=1;});
