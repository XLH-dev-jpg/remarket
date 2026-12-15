from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]; web=root/'web'
html=(web/'template.html').read_text(encoding='utf-8')
for token,name in [('STYLE','style.css'),('ENGINE','engine.js'),('APP','app.js')]:
    html=html.replace(f'/*{token}*/',(web/name).read_text(encoding='utf-8'))
data=json.loads((root/'data/demo-products.json').read_text(encoding='utf-8'))
html=html.replace('/*DATA*/',json.dumps(data,ensure_ascii=False).replace('<','\\u003c'))
(root/'docs/index.html').write_text(html,encoding='utf-8')
print('Built docs/index.html')
