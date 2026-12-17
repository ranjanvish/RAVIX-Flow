from pathlib import Path
import json,re
root=Path(__file__).resolve().parent.parent
data=json.loads((root/'FlowControl/catalog.json').read_text(encoding='utf-8'))
target=root.parent/'Chrome_Extension/assets/flow_super_sync.js'
text=target.read_text(encoding='utf-8')
replacement='  const FLOW_CONTROL_CATALOG = '+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';'
text,count=re.subn(r'^  const FLOW_CONTROL_CATALOG = .*;$',lambda m:replacement,text,count=1,flags=re.M)
if count!=1:raise RuntimeError('Embedded catalog marker missing')
target.write_text(text,encoding='utf-8')
print('Catalog synchronized')
