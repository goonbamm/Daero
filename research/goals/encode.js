import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
// Encode one uncut take at its original speed with a caption band.
// Only use local captures from record.js. Requires FFmpeg with drawtext and Noto CJK.
const [wav, dir, target] = process.argv.slice(2)
assert.ok(wav && dir && target, 'Supply the original WAV, the capture directory and a new MP4 path')
const info = JSON.parse(readFileSync(join(dir, 'take.json')))
const { frames, start, rounds, final, added, duration, stop } = info
frames.sort((a, b) => a[0] - b[0])
const t0 = frames[0][0],
  delay = start - t0,
  finish = stop - t0,
  speechEnd = start + duration
assert.ok(
  added.length === 4 &&
    added[0] < final &&
    final <= rounds[0] &&
    rounds.length === 3 &&
    info.pairs.length === 6,
  'Record a complete take with an entry before the final transcript'
)
assert.ok(delay > 0 && delay < 4 && finish > duration && finish < 40)
const top = 1320
const fonts = '/usr/share/fonts/opentype/noto/NotoSansCJK-'
const line = (content, y, size, color, time, until, bold = false, right = false) =>
  'drawtext=fontfile=' +
  fonts +
  (bold ? 'Bold' : 'Regular') +
  ".ttc:text='" +
  content +
  "':fontsize=" +
  size +
  ':fontcolor=0x' +
  color +
  ':x=' +
  (right ? 'w-43-tw' : '44') +
  ':y=' +
  y +
  ":enable='gte(t," +
  Math.max(0, time - t0).toFixed(3) +
  ')*lt(t,' +
  (until - t0).toFixed(3) +
  ")'"
const segs = [
  [
    t0,
    Math.min(speechEnd, added[0]),
    '합성 음성  /  독서 모임',
    '독서 모임에서 매번 다른 사람과 짝을 지어 이야기하고 싶어.',
  ],
  [
    Math.min(speechEnd, added[0]),
    final,
    '인식 중  /  자동 입력',
    added[0] < speechEnd
      ? '말하는 중에 서윤을 등록했습니다.'
      : '음성 인식 중에 첫 이름을 등록합니다.',
  ],
  [
    final,
    rounds[0],
    '자동 입력  /  참가자 4명',
    '첫 이름은 그대로 남았습니다. 세 명을 더 등록합니다.',
  ],
  [rounds[0], rounds[1], '1회차  /  두 쌍', '네 명이 두 명씩 짝을 지었습니다.'],
  [rounds[1], rounds[2], '2회차  /  다른 두 쌍', '다음 조합을 누르면 모두 새로운 상대를 만납니다.'],
  [
    rounds[2],
    stop + 0.2,
    '3회차  /  총 여섯 쌍',
    '모든 사람이 한 번씩 만났습니다. 같은 짝은 없습니다.',
  ],
].filter(([a, b]) => b > a)
const vf = [
  'pad=1080:1450:0:0:color=0x101F3B',
  'drawbox=x=0:y=' + top + ':w=iw:h=3:color=0x5474FF:t=fill',
  line('실제 속도  1×', top + 26, 22, 'C5D1EF', t0, stop + 1, true, true),
]
for (const [s, e, a, b] of segs)
  vf.push(line(a, top + 24, 23, '86EFD4', s, e, true), line(b, top + 66, 29, 'FFFFFF', s, e, true))
const fps = 25
const ff = spawn(
  'ffmpeg',
  [
    '-n',
    '-v',
    'error',
    '-f',
    'image2pipe',
    '-framerate',
    String(fps),
    '-vcodec',
    'mjpeg',
    '-i',
    '-',
    '-i',
    wav,
    '-vf',
    vf.join(','),
    '-af',
    'adelay=' + Math.round(delay * 1000) + ':all=1,volume=6dB,apad',
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-t',
    String(finish),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-threads',
    '3',
    '-crf',
    '16',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-c:a',
    'aac',
    '-ar',
    '48000',
    '-b:a',
    '96k',
    target,
  ],
  { stdio: ['pipe', 'ignore', 'inherit'] }
)
const exit = once(ff, 'exit')
let i = 0,
  id = -1,
  bytes
for (let n = 0; n < Math.ceil(fps * finish); n++) {
  while (i < frames.length - 1 && frames[i + 1][0] <= t0 + n / fps) i++
  if (id !== frames[i][1]) {
    id = frames[i][1]
    assert.ok(Number.isSafeInteger(id) && id >= 0 && id < frames.length)
    bytes = readFileSync(join(dir, id + '.jpg'))
  }
  if (!ff.stdin.write(bytes)) await once(ff.stdin, 'drain')
}
ff.stdin.end()
const [code] = await exit
assert.equal(code, 0)
console.log({
  duration: finish,
  startDelay: delay,
  stopOffset: info.end - speechEnd,
  firstEntry: added[0] - speechEnd,
  kept: info.pairs.length,
})
