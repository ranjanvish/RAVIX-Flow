"""Local stdio MCP endpoint. Its loopback listener exits with the agent."""
import json, os, sys, threading
from pathlib import Path
from http.server import ThreadingHTTPServer
MODULE = 'flow'
PORT = 17841
ROOT = Path(__file__).resolve().parent.parent
state = Path(os.environ.get('RAVIX_DATA_DIR', Path(os.getenv('LOCALAPPDATA', Path.home())) / ('RAVIX-' + MODULE)))
os.environ['RAVIX_PRO_STATE'] = str(state)
os.environ['SPEECH_BRIDGE_DATA'] = str(state/'speech')
sys.path.insert(0, str(ROOT/'agent'))
import hub
hub.PORT = PORT
if MODULE == 'speech':
    sys.path.insert(0, str(ROOT/'bridge'))
    import server
    handler = server.BridgeHandler
else:
    handler = hub.Handler
listener = ThreadingHTTPServer(('127.0.0.1', PORT), handler)
threading.Thread(target=listener.serve_forever,daemon=True).start()
tool = {'name':'ravix_'+MODULE,'description':'Read guide and status first. generate with payload.prompt and media_type image or video, inspect_ui, hud, cancel, recover_job. Use job with payload.job_id to check results. Require explicit approval for generation or edits. Never retry uncertain actions.',
        'inputSchema':{'type':'object','properties':{'action':{'type':'string'},'payload':{'type':'object'}},'required':['action']}}
for line in sys.stdin:
    msg = {}
    try:
        msg = json.loads(line)
        if 'id' not in msg: continue
        method = msg['method']
        if method == 'initialize':
            result = {'protocolVersion':msg.get('params',{}).get('protocolVersion','2024-11-05'),'capabilities':{'tools':{}},'serverInfo':{'name':tool['name'],'version':'10.0.149'}}
        elif method == 'ping': result = {}
        elif method == 'tools/list': result = {'tools':[tool]}
        elif method == 'tools/call':
            params = msg['params']
            if params['name'] != tool['name']: raise ValueError('Unknown tool')
            args = params['arguments']
            try:
                value = hub.action(MODULE,args['action'],args.get('payload',{}))
            except Exception as e:
                value = {'ok':False,'error':str(e)}
            result = {'content':[{'type':'text','text':json.dumps(value)}],'isError':value.get('ok') is False}
        else: raise ValueError('Unsupported method')
        reply = {'jsonrpc':'2.0','id':msg['id'],'result':result}
    except Exception as e:
        reply = {'jsonrpc':'2.0','id':msg.get('id') if isinstance(msg,dict) else None,'error':{'code':-32603,'message':str(e)}}
    print(json.dumps(reply),flush=True)
listener.shutdown()
listener.server_close()
