import json,re,html,sys
from pathlib import Path
def render(raw):
    body=re.sub(r'^```(?:html)?\s*|\s*```$','',raw.strip(),flags=re.I)
    title=re.match(r'<h2>([^<>]+)</h2>',body,re.I)
    if title:body=body[title.end():]
    return Path(__file__).with_name('shell.html').read_text().replace('%%TITLE%%',html.escape(title[1]) if title else '나의 앱').replace('%%BODY%%',body)
if __name__=='__main__':
    out=Path(sys.argv[2]);out.mkdir(exist_ok=True)
    for p in sorted(Path(sys.argv[1]).glob('app*.json')):
        obj=json.loads(p.read_text())
        assert p.stem=='app%02d'%obj['id']
        (out/(p.stem+'.html')).write_text(render(obj['raw']))
