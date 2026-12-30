import fs from 'node:fs'
import { build } from 'esbuild'
const { outputFiles } = await build({
  entryPoints: ['live.mjs'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  charset: 'utf8',
  write: false,
  minify: true,
})
const shell = fs.readFileSync('../compact/gallery.html', 'utf8').split('<header>')[0]
if (shell.includes('/*BUNDLE*/')) throw Error('shell')
fs.writeFileSync(
  'live.html',
  shell +
    `
<header><h1>Daero · Instant</h1><span class="end">GPT + Daero</span></header>
<main style="display:block;max-width:760px">
 <section>
 <label for="goal"><b>어떤 앱이 필요한가요?</b></label>
 <textarea id="goal" maxlength="1000" rows="3" style="width:100%;margin:14px 0" placeholder="원하는 작업을 설명해 주세요"></textarea>
 <div class="row"><button class="primary" id="make">앱 생성</button><button id="voice">음성 입력</button><button id="cancel">중단</button></div>
 <p style="font-size:13px">요청은 OpenAI로 전달되며 API 요금이 발생할 수 있습니다. 음성은 브라우저의 인식 서비스를 사용합니다.</p>
 <label><input type="checkbox" id="early"> 발화 중 미리 생성하기 · 요청 최대 1회 추가</label>
 <p id="status" role="status"></p>
 <div id="preview" inert></div><div id="app"></div>
 <details><summary>생성 코드</summary><pre style="white-space:pre-wrap" id="code"></pre></details>
 </section>
</main><script>${outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script')}</script></html>`
)
