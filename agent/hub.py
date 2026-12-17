"""RAVIX-Flow: isolated three-connector hub. Development preview."""
import argparse,json,time,uuid,threading,queue,urllib.request,urllib.parse,base64,os,sys
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
ROOT=Path(__file__).resolve().parents[1]
PORT=17841
lock=threading.RLock()
jobs={}; controls=queue.Queue(); studio=queue.Queue(); presence={}; eye={}; agents={}
STATE=Path(os.environ.get('RAVIX_PRO_STATE',str(Path(os.environ.get('LOCALAPPDATA',str(ROOT)))/'RAVIX-Flow')));STATE.mkdir(parents=True,exist_ok=True)
RECEIPTS=STATE/'jobs.json'
if RECEIPTS.exists():
    jobs.update(json.loads(RECEIPTS.read_text(encoding='utf-8')))
    for j in jobs.values():
        if j['status'] in ('queued','dispatched','running'):j.update(status='needs_review',message='Hub restarted; inspect the extension before retrying.')
def save():
    with lock:
        temp=RECEIPTS.with_suffix('.tmp');temp.write_text(json.dumps(jobs,ensure_ascii=False),encoding='utf-8');temp.replace(RECEIPTS)

def request(path,data=None):
    req=urllib.request.Request('http://127.0.0.1:17842'+path,data=None if data is None else json.dumps(data).encode(),headers={'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=10) as r:return json.load(r)

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def reply(self,data,status=200):
        raw=json.dumps(data,ensure_ascii=False).encode(); self.send_response(status)
        self.send_header('Content-Type','application/json'); self.send_header('Access-Control-Allow-Origin','*');self.end_headers();self.wfile.write(raw)
    def do_OPTIONS(self):
        self.send_response(204); self.send_header('Access-Control-Allow-Origin','*');self.send_header('Access-Control-Allow-Headers','Content-Type');self.send_header('Access-Control-Allow-Methods','GET, POST, OPTIONS');self.end_headers()
    def do_GET(self):self.route()
    def do_POST(self):self.route()
    def route(self):
        try:
            origin=self.headers.get('Origin','')
            if origin and not (origin in (f'http://127.0.0.1:{PORT}',) or origin.startswith(('chrome-extension://','moz-extension://'))):raise ValueError('Untrusted origin')
            if self.headers.get('Host','').split(':')[0] not in ('127.0.0.1','localhost'):raise ValueError('Invalid local host')
            parsed=urllib.parse.urlsplit(self.path); path=parsed.path; q=dict(urllib.parse.parse_qsl(parsed.query))
            if origin in ('null','file://') and not path.startswith(('/premiere_poll','/premiere_task_done','/premiere_heartbeat','/premiere_reset','/premiere_result','/cep_','/ravix_bin_sync','/status')):
                raise ValueError('Panel callbacks only')
            length=int(self.headers.get('Content-Length',0))
            if length>256*1024*1024:raise ValueError('Request too large')
            data=json.loads(self.rfile.read(length)) if length else {}
            if path=='/api/action' and not origin and data.get('module')=='flow':
                return self.reply(features.action('flow',data['action'],data.get('payload',{})))
            if path=='/api/status' and not origin:
                return self.reply({'modules':{'flow':features.action('flow','status',{})}})
            if path=='/' or path.startswith('/api/') or (path.startswith(('/premiere','/cep_','/ravix_bin')) != (PORT==17843) and path!='/status'):
                return self.reply({'ok':False,'error':'Endpoint unavailable'},404)
            if path in ('/premiere_live_command','/premiere_instant','/premiere_batch','/premiere_tool_catalog') and origin:
                raise ValueError('Local adapter required')
            # Synchronous adapters must not hold the state lock while CEP posts results.
            routed=features.route(path,data,q,self.command)
            if routed is not None:return self.reply(routed)
            if path in ('/poll','/next','/claim','/runs/next') and q.get('wait'):
                deadline=time.monotonic()+2
                while time.monotonic()<deadline and not any(j['status']=='queued' and 'prompt' in j for j in jobs.values()):time.sleep(.1)
            with lock:
                if path in ('/heartbeat','/poll','/next','/claim','/runs/next'):
                    presence['flow']={**presence.get('flow',{}),**data,'seen':time.time()}
                    if path=='/heartbeat':return self.reply({'ok':True})
                    job=next((j for j in jobs.values() if j['module']=='flow' and j['status']=='queued' and 'prompt' in j),None)
                    if job:job['status']='dispatched';save()
                    return self.reply({'ok':True,'ready':True,'job':job,'run':job})
                if path=='/control_poll':return self.reply({'ok':True,'control':None if controls.empty() else controls.get_nowait()})
                if path in ('/job_status','/flow_get_job'):return self.reply(jobs.get(q.get('run_id',q.get('job_id','')),{'ok':False,'error':'Unknown job'}))
                if path=='/job_update':
                    j=jobs[data['runId']]
                    if data.get('base64Data'):
                        content=data.pop('base64Data');prefix,encoded=content.split(',',1)
                        suffix='.mp4' if 'video/' in prefix else '.png' if 'png' in prefix else '.webp' if 'webp' in prefix else '.jpg'
                        media=STATE/'media';media.mkdir(exist_ok=True)
                        target=media/(j['id']+'-'+uuid.uuid4().hex[:8]+suffix)
                        target.write_bytes(base64.b64decode(encoded,validate=True));data['filePath']=str(target)
                    if j.get('mediaType')=='video' and data.get('filePath') and Path(data['filePath']).suffix.lower() not in ('.mp4','.webm','.mov'):raise ValueError('Video job returned a thumbnail, not a video')
                    j.update(data)
                    if data.get('filePath'):j['files'].append(data['filePath'])
                    save();return self.reply({'ok':True,'filePath':data.get('filePath')})
                if path=='/flow_instant_action/result':
                    j=jobs[data['actionId']];j.update(result=data,status='completed' if data.get('ok') else 'failed');eye['flow']=data;save();return self.reply({'ok':True})
                if path in ('/update_hud','/god_eye_sync'):
                    eye['flow']=data;return self.reply({'ok':True})
                if path=='/cep_poll_command':
                    presence['studio']={'seen':time.time()};return self.reply({'has_command':False} if studio.empty() else studio.get_nowait())
                if path=='/cep_report_result':
                    ident=data['command_id'];jobs[ident].update(result=data,status='completed' if data.get('ok',False) else 'needs_review');eye['studio']=data;save();return self.reply({'ok':True})
                if path=='/ravix_bin_sync':
                    presence['studio']={'seen':time.time()};eye['studio']=data;return self.reply({'ok':True})
                if path=='/status':
                    current=presence.get('flow',{})
                    tab=time.time()-current.get('seen',0)<15 and current.get('flowTab') is True
                    return self.reply({'ok':True,'ready':True,'flowTab':tab,'hubVersion':'10.0.149','product':'RAVIX-Flow','install_root':str(ROOT),'pid':os.getpid(),'state_root':str(STATE)})
                return self.reply({'ok':False,'error':'Unsupported endpoint: '+path},404)
        except Exception as e:self.reply({'ok':False,'error':str(e)},400)

sys.path.insert(0,str(Path(__file__).resolve().parent))
from features import Features
class _Globals:
    def __getattr__(self,name):return globals()[name]
features=Features(_Globals())
action=features.action
