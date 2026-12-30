"""Observe frozen return sites on a temporary copy and check output identity."""
from pathlib import Path
import tempfile, subprocess

src = Path('predict.mjs').read_text()
src = src.replace("if (!value) return ''", """if (!value) {
  reason = 'missing value: ' + op + ' ' + raw
  return ''
}""").replace('if (/^\\$', 'const raw = value; if (/^\\$')
src = src.replace("if (!(e instanceof TypeError)) throw e", "reason = e.message; if (!(e instanceof TypeError)) throw e")
with tempfile.NamedTemporaryFile('w', dir='.', suffix='.mjs') as f:
    f.write(src + """
import cases from './generated.json' with {type:'json'}
import assert from 'node:assert/strict'
let reason
for(const {id,...r} of cases) {
 reason='slot limit'
 assert.deepEqual(predict(r.text),r)
 console.log(id,r.graph.length,reason)
}
""")
    f.flush()
    subprocess.run(['node',f.name],check=True)
