"""Flow/Speech/Studio feature adapters. No dependency on the old hub."""
import json,queue,time,uuid,subprocess,os,hashlib,base64,zipfile,re,shutil
from pathlib import Path

class Features:
 def __init__(self,h):
  self.h=h;self.tasks=queue.Queue();self.events={};self.batches={}
 def media(self,ident,content,name='media',folder=None):
  header,encoded=content.split(',',1)
  if not header.startswith('data:') or ';base64' not in header:raise ValueError('Expected base64 media data URL')
  raw=base64.b64decode(encoded,validate=True)
  if not raw:raise ValueError('Empty media')
  suffix='.mp4' if 'video/mp4' in header else '.webm' if 'video/webm' in header else '.png' if 'image/png' in header else '.webp' if 'image/webp' in header else '.jpg' if 'image/jpeg' in header else None
  if not suffix:raise ValueError('Unsupported media MIME type')
  root=Path(folder) if folder else self.h.STATE/'media'/ident
  root.mkdir(parents=True,exist_ok=True)
  clean=re.sub(r'[^\w .-]','_',Path(name).stem).strip(' .')[:100] or 'media'
  target=root/(clean+'-'+uuid.uuid4().hex[:8]+suffix)
  with target.open('xb') as f:f.write(raw)
  return str(target)
 def job(self,module,payload,kind):
  h=self.h
  fingerprint=hashlib.sha256(json.dumps([module,kind,payload],sort_keys=True).encode()).hexdigest()
  rid=payload.get('request_id')
  with h.lock:
   if rid:
    old=next((j for j in h.jobs.values() if j.get('request_id')==rid),None)
    if old:
     if old.get('fingerprint')!=fingerprint:raise ValueError('request_id reused for different operation')
     return old,False
   ident=uuid.uuid4().hex
   j={'ok':True,'id':ident,'run_id':ident,'runId':ident,'job_id':ident,'action_id':ident,'module':module,'kind':kind,'status':'queued','created':time.time(),'files':[],'request_id':rid,'fingerprint':fingerprint}
   h.jobs[ident]=j;h.save();return j,True
 def connected(self,module):
  if time.time()-self.h.presence.get(module,{}).get('seen',0)>15:raise ValueError(module+' connector is disconnected')
 def speech_status(self):
  h=self.h;status=h.request('/status')
  h.eye['speech']=status.get('client',{})
  remote={j['id']:j for j in status.get('jobs',[])}
  changed=False
  with h.lock:
   for j in h.jobs.values():
    if j.get('module')!='speech':continue
    record=remote.get(j.get('speech_job_id'))
    if record and j.get('status')!=record.get('state'):
     j['status']=record['state'];j['result']=record.get('result');changed=True
   if changed:h.save()
  return status
 def finish(self,ident,result):
  h=self.h
  with h.lock:
   if ident not in h.jobs:raise ValueError('Unknown job receipt')
   j=h.jobs[ident];j.update(result=result,status='completed' if isinstance(result,dict) and result.get('ok',False) else 'needs_review');h.save()
   if ident in self.events:self.events[ident].set()
  return {'ok':True}
 def studio_script(self,script,payload=None,wait=False):
  self.connected('studio');j,new=self.job('studio',payload or {'script':script},'jsx')
  if new:
   import threading
   self.events[j['id']]=threading.Event();self.tasks.put({'hasTask':True,'taskId':j['id'],'jsx':script})
  if wait and j['status'] not in ('completed','needs_review'):
   self.events.get(j['id'],__import__('threading').Event()).wait(25)
  if wait:
   if 'result' not in j:return {'ok':False,'status':'pending','job_id':j['id'],'error':'Execution state unknown; poll this job, do not repeat.'}
   return {'ok':True,'job_id':j['id'],'result':j['result']}
  return j
 def catalog(self,p):
  h=self.h
  node=h.ROOT/'runtime'/'node.exe';adapter=h.ROOT/'resources'/'studio-catalog'/'ravix-adapter.mjs'
  result=subprocess.run([str(node),str(adapter)],input=json.dumps(p)+'\n',capture_output=True,text=True,encoding='utf-8',timeout=65,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
  lines=[s for s in result.stdout.splitlines() if s.startswith('{')]
  if not lines:raise ValueError('Studio catalog adapter failed: '+result.stderr[-400:])
  return json.loads(lines[-1])
 def action(self,module,name,p):
  h=self.h
  if name=='recover_job':
   if module not in ('flow','speech'):raise ValueError('Unsupported recovery module')
   if module=='speech':return h.request('/recover_job',p)
   with h.lock:
    job=h.jobs.get(p.get('job_id'))
    if not job or job.get('module')!='flow':raise ValueError('Unknown Flow job')
    if job.get('status') in ('completed','cancelled','failed','stopped'):return job
    job.update(status='needs_attention',recovery_requested=True,message='Local monitor released. Inspect remote results before submitting another generation.')
    h.save()
   return {'ok':True,'job_id':job['id'],'remote_outcome':'unknown','automatic_retry':False}
  if name=='reset_pending':
   if module not in ('flow','speech'):raise ValueError('Reset is available for Flow and Speech')
   if module=='speech':return h.request('/reset_pending',{})
   cleared=[]
   with h.lock:
    for job in h.jobs.values():
     if job.get('module')=='flow' and job.get('status')=='queued' and job.get('kind')=='generate':
      job.update(status='cancelled',message='Pending generation cleared by user')
      cleared.append(job['id'])
    h.save()
   return {'ok':True,'cleared':cleared,'message':'Pending generations cleared. Inspect dispatched jobs before retrying.'}
  if module=='speech' and name=='plan_dialogue':
   code="const fs=require('fs'),planner=require(process.argv[1]),p=JSON.parse(fs.readFileSync(0,'utf8'));console.log(JSON.stringify(planner.plan(p.cast,p.turns,p.options||{})));"
   result=subprocess.run([str(h.ROOT/'runtime'/'node.exe'),'-e',code,str(h.ROOT/'resources'/'dialogue-planner.cjs')],input=json.dumps(p),capture_output=True,text=True,encoding='utf-8',timeout=10,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
   if result.returncode:raise ValueError('Dialogue planning failed: '+result.stderr[:1200])
   return {'ok':True,'plan':json.loads(result.stdout)}
  if name=='guide':
   if module=='flow':return {'ok':True,'instructions':(h.ROOT/'resources'/'FLOW_GUIDE.md').read_text(encoding='utf-8-sig'),'controls':json.loads((h.ROOT/'resources'/'FlowControl'/'catalog.json').read_text(encoding='utf-8-sig'))}
   if module=='speech':return {'ok':True,'actions':['plan_dialogue','configure_voice','recover_page','status','scan','setup_screenplay','setup_and_run','run','get_audio','download','generate_screenplay','job'],'instructions':'Use scan before setup. Generation consumes service credits. Submit once; retain job id and poll. A timeout is unknown state. Use your signed-in AI Studio account.'}
   return {'ok':True,'actions':['eye','catalog','catalog_call','command','script','history','timeline','job'],'instructions':'Read catalog before executing. Use eye to verify project and sequence. Check nested results; never retry uncertain edits. Keep original timeline and source files.'}
  if name=='status':
   if module=='speech':return self.speech_status()
   return {'ok':True,'connected':time.time()-h.presence.get(module,{}).get('seen',0)<15,'presence':h.presence.get(module,{}),'eye':h.eye.get(module)}
  if name in ('job','result'):
   ident=p.get('job_id',p.get('run_id',p.get('action_id',p.get('bulk_id'))))
   if module=='speech':
    receipt=h.jobs.get(ident) or next((j for j in h.jobs.values() if j.get('speech_job_id')==ident),None)
    if receipt:
     if receipt['module']!='speech':raise ValueError('Unknown speech job')
     if not receipt.get('speech_job_id'):return receipt
     ident=receipt['speech_job_id']
    result=h.request('/job/'+str(ident))
    if receipt and result.get('job'):
     receipt.update(status=result['job']['state'],result=result['job'].get('result'));h.save()
    return result
   j=h.jobs.get(ident)
   if not j or j['module']!=module:raise ValueError('Unknown job for connector')
   return j
  if module=='speech':
   if name not in ('configure_voice','recover_page','scan','setup_screenplay','setup_and_run','run','get_audio','download','generate_screenplay','list_tabs','reload_extension','reload_tab','inject_content_script','eval_js'):raise ValueError('Unsupported speech action')
   status=h.request('/status')
   if not status.get('extension_connected'):raise ValueError('Speech extension is disconnected')
   j,new=self.job('speech',p,name)
   if not new:return j
   try:r=h.request('/enqueue',{'action':name,'payload':p})
   except Exception:
    j['status']='needs_review';h.save();raise
   j.update(job_id=r['id'],speech_job_id=r['id'],status='dispatched');h.save();return {**r,'receipt_id':j['id']}
  if module=='studio':
   if name=='catalog':return self.catalog({'action':'catalog'})
   if name=='catalog_call':self.connected('studio');return self.catalog({'action':'call','name':p['name'],'args':p.get('args',{})})
   if name=='timeline':
    tool=h.ROOT/'runtime'/'StudioTimeline.exe'
    env=os.environ.copy();env['PATH']=str(h.ROOT/'runtime')+os.pathsep+env.get('PATH','')
    r=subprocess.run([str(tool)],input=json.dumps(p)+'\n',capture_output=True,text=True,encoding='utf-8',timeout=300,env=env,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    if r.returncode or not r.stdout.strip():raise ValueError('Timeline helper failed: '+r.stderr[-300:])
    return json.loads(r.stdout)
   if name=='history':script='PremiereGodV7.history('+json.dumps(p.get('operation','status'))+')'
   elif name=='eye':script='PremiereGodV7.scanLiveEye()'
   elif name=='script':script=p['script']
   elif name=='command':script='PremiereGodV7.executeInstantDictionaryAction('+json.dumps(json.dumps(p))+')'
   else:raise ValueError('Unsupported Studio action')
   return self.studio_script(script,p)
  if module!='flow':raise ValueError('Unknown connector')
  if name=='hud':return {'ok':True,'state':h.eye.get('flow'),'presence':h.presence.get('flow',{})}
  self.connected('flow')
  if name=='download_all_scenes':
   names=p.get('scene_names',[]);indices=p.get('indices',[])
   if not names or len(names)!=len(indices) or not all(isinstance(i,int) and i>=0 for i in indices):raise ValueError('Explicit scene_names and matching card indices required')
   if not p.get('target_folder') or not Path(p['target_folder']).is_absolute():raise ValueError('Absolute target_folder required')
   j,new=self.job('flow',p,name)
   if new:
    j.update(scene_names=names,indices=indices,target_folder=p['target_folder'],received=[])
    h.controls.put({'type':'bulk','bulkId':j['id'],'missing':list(range(len(names))),'indices':indices});h.save()
   return {**j,'bulk_id':j['id']}
  if name in ('generate','agent_generate','smart_generate'):
   prompts=p.get('prompts') or [p.get('prompt')]
   if p.get('media_type') not in ('image','video') or not all(isinstance(s,str) and s.strip() for s in prompts):raise ValueError('Explicit image/video media_type and nonempty prompts required')
   if p.get('mode','agent') not in ('agent','direct'):raise ValueError('Invalid generation mode')
   if p.get('reference_asset_name'):raise ValueError('Tag the exact reference asset and verify its receipt before generation')
   j,new=self.job('flow',p,'generate')
   if new:
    j.update(prompt=prompts[0],prompts=prompts,mediaType=p['media_type'],requestedModel=p.get('model',''),aspectRatio=p.get('aspect_ratio','16:9'),aspectRatioExplicit='aspect_ratio' in p,mode=p.get('mode','agent'),projectName=p.get('project_name','RAVIX-Flow'),sceneId=p.get('scene_id',''),timecode=p.get('timecode',''),progress=0,dispatchAttempts=0)
    h.save()
   return j
  if name=='cancel':
   j=h.jobs[p['job_id']]
   if j['module']!='flow' or j.get('kind')!='generate':raise ValueError('Only a Flow generation job can be cancelled here')
   if j['status'] in ('completed','failed','stopped','cancelled'):return j
   j['status']='cancelled';h.save();return j
  if name=='chat_sync':
   h.controls.put({'type':'chat' if p.get('message') else 'sync','runId':p.get('run_id',''),'text':p.get('message','')});return {'ok':True,'status':'queued','last_observation':h.presence.get('flow',{})}
  if name in ('tag_asset','rename_asset','animate_asset') and not p.get('asset_name'):raise ValueError('Exact asset_name required')
  if name=='rename_asset' and not p.get('new_name'):raise ValueError('new_name required')
  j,new=self.job('flow',p,name)
  if not new:return j
  if name in ('tag_asset','rename_asset','animate_asset'):
   if not p.get('asset_name'):raise ValueError('Exact asset_name required')
   h.controls.put({'type':'asset','actionId':j['id'],'action':name.split('_')[0],'asset_name':p['asset_name'],'source_tab':p.get('source_tab','all'),'new_name':p.get('new_name','')})
  elif name=='reload_extension':h.controls.put({'type':'reload_extension','force':True});j['status']='dispatched'
  else:
   valid={'god_eye','hud_state','page_vision','inspect_ui','open_section','click_target','set_target','set_checked','scroll_target','download_selected_zip','open_direct_mode','direct_mode','switch_to_direct','close_agent_mode','switch_mode','open_agent_mode','open_agent_expanded','agent_mode','switch_to_agent','smart_route_scenes','batch_agent_generate','send_batch_scenes','build_contact_sheet','select_cards_ctrl','rename_selected_only'}
   if name not in valid:
    j.update(status='failed',error='Unsupported Flow action');h.save();raise ValueError('Unsupported Flow action; consult guide and inspect_ui')
   h.controls.put({'type':'super_action','actionId':j['id'],'action':name,'arguments':p})
  h.save();return j
 def route(self,path,data,q,method):
  h=self.h
  if path=='/api/action':return self.action(data['module'],data['action'],data.get('payload',{}))
  if path=='/premiere_poll_task':
   h.presence['studio']={**h.presence.get('studio',{}),'seen':time.time()}
   try:p=self.tasks.get(timeout=0.7 if q.get('wait') else 0)
   except queue.Empty:return {'hasTask':False}
   h.jobs[p['taskId']]['status']='dispatched';h.save();return p
  if path=='/premiere_task_done':
   h.presence['studio']={**h.presence.get('studio',{}),'seen':time.time()}
   try:h.eye['studio']=json.loads(data.get('updatedEyeJson','{}'))
   except Exception:pass
   if data.get('taskId'):
    try:result=json.loads(data.get('resultJson','null'))
    except Exception:result={'ok':False,'raw':data.get('resultJson'),'error':'Unparsed JSX result'}
    return self.finish(data['taskId'],result)
   return {'ok':True}
  if path=='/premiere_live_command':return self.studio_script(data['script'],data,wait=True)
  if path=='/premiere_instant':
   script='PremiereGodV7.executeInstantDictionaryAction('+json.dumps(json.dumps(data))+')'
   return self.studio_script(script,data,wait=True)
  if path=='/premiere_batch':return self.studio_script('RAVIX_ExecuteInstantCommand('+json.dumps(json.dumps(data))+')',data,wait=True)
  if path=='/premiere_tool_catalog':return self.catalog(data)
  if path=='/premiere_ui_status':
   seen=h.presence.get('studio',{}).get('seen',0)
   return {'ok':True,'panelLive':time.time()-seen<15,'eye':h.eye.get('studio'),'observedUtc':__import__('datetime').datetime.fromtimestamp(seen,__import__('datetime').timezone.utc).isoformat()}
  if path=='/premiere_eye':return {'ok':True,'connected':time.time()-h.presence.get('studio',{}).get('seen',0)<15,'eye':h.eye.get('studio')}
  if path=='/premiere_self_test':return {'ok':time.time()-h.presence.get('studio',{}).get('seen',0)<15,'checks':{'panelConnected':time.time()-h.presence.get('studio',{}).get('seen',0)<15,'eyeObserved':bool(h.eye.get('studio'))}}
  if path=='/premiere_heartbeat':h.presence['studio']={**data,'seen':time.time()};return {'ok':True}
  if path in ('/premiere_poll','/premiere_reset','/premiere_reset_route'):
   if path=='/premiere_poll':time.sleep(0.5)
   return {'ok':True,'command':None,'status':'No command replayed; Pro uses durable task lane'}
  if path=='/asset_action/result':return self.finish(data['actionId'],data)
  if path=='/flow_instant_action/result':
   ident=data['actionId'];j=h.jobs[ident]
   for index,item in enumerate(data.get('exported',[])):
    if item.get('dataUrl'):
     saved=self.media(ident,item.pop('dataUrl'),item.get('name','asset-'+str(index)));item['saved_path']=saved;j['files'].append(saved)
    elif item.get('browserFilePath'):j['files'].append(item['browserFilePath'])
   h.eye['flow']=data;return self.finish(ident,data)
  if path=='/download_all_scenes/media':
   j=h.jobs[data['bulkId']];i=int(data['index'])
   if i<0 or i>=len(j['scene_names']):raise ValueError('Scene index out of range')
   if i not in j['received']:
    saved=self.media(j['id'],data['base64Data'],j['scene_names'][i],j['target_folder']);j['files'].append(saved);j['received'].append(i)
   j['status']='completed' if len(j['received'])==len(j['scene_names']) else 'running';h.save();return {'ok':True}
  if path=='/download_all_scenes/error':
   j=h.jobs[data['bulkId']];j.update(status='needs_review',error=data.get('error'));h.save();return {'ok':True}
  if path in ('/asset_action/status','/flow_instant_action/status'):return h.jobs[q['action_id']]
  if path=='/flow_instant_action':return self.action('flow',data.pop('action'),data)
  if path in ('/flow_generate','/agent_generate'):return self.action('flow','generate',data)
  if path=='/agent_chat_sync':return self.action('flow','chat_sync',data) if method=='POST' else {'ok':True,**h.presence.get('flow',{})}
  if path in ('/hud_state','/flow_hud_state','/ram_mirror'):return {'ok':True,'state':h.eye.get('flow',{})}
  if path in ('/ravix_telepathy_push','/flow_god_eye','/god_eye','/update_god_eye'):
   h.eye['flow']=data;return {'ok':True}
  return None
