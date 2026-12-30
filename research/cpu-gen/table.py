"""Generate tables from captured, scored model outputs."""
import json
import statistics as st
from pathlib import Path

report = json.loads(Path('report.json').read_text())
lengths = json.loads(Path('reference-lengths.json').read_text())
names = dict(smol='SmolLM2 135M', q25='Qwen2.5 0.5B', q3='Qwen3 0.6B', gemma='Gemma 3 1B')
lines = ['# CPU 앱 생성 실측', '']
for prefix, title, expected in [('full/', '자유 생성', 6), ('short/', '문법 제한 단순 앱',3), ('', '초기 진단 · 빈 줄 종료',6)]:
    lines += ['## '+title, '', '|모델|첫 텍스트 중앙값|종료 중앙값|출력 토큰 중앙값|한도 도달|컴파일|동작 통과|',
              '|---|---:|---:|---:|---:|---:|---:|']
    for key, model in names.items():
        data = report[prefix+key+'.jsonl']
        x = data['stats']
        assert x['n'] == expected
        assert [r['id'] for r in data['rows']] == ([-1,-2,-3] if expected == 3 else [-1,17,3,-2,7,18])
        lines.append(f"|{model}|{x['medianFirst']:.2f}초|{x['medianSeconds']:.2f}초|{x['medianTokens']}|{x['limit']}|{x['compiled']}/{expected}|{x['passed']}/{expected}|")
    lines.append('')
lines += ['## GPT 평가 앱 20개의 실제 원본 길이', '', '|어휘|평균|중앙값|p95|192토큰 이내|', '|---|---:|---:|---:|---:|']
for key,model in names.items():
    meta = report['full/'+key+'.jsonl']['meta']
    x = lengths[meta['model']]['blindGPT']
    lines.append(f"|{model}|{x['mean']:.2f}|{x['median']}|{x['p95']}|{x['within192']}/20|")
Path('RESULTS.ko.md').write_text('\n'.join(lines)+'\n')
