import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { checkObjectives } from './check-objectives.js'
import { checkDevice } from './check-device.js'
import { checkOrder } from './check-order.js'
import { checkRace } from './check-race.js'

function pack(get) {
  const units = [
    ['../../public/expr.js', 'binary,checked,expression,isName,limit,numeric'],
    ['../../public/program.js', 'isProgram,createMachine,programLimit'],
    ['../../public/program-view.js', 'programView'],
    ['../../program-model.js', 'programStream'],
    ['relation.js', 'Relation,programFor'],
    ['objectives.js', 'compareOptions'],
    ['designer.js', 'generate'],
    ['device.js', 'modelTurn,deviceStatus,openDevice,prepareAsset'],
    ['race.js', 'liveDesk'],
    ['hybrid-page.js', ''],
  ]
  const code = units
    .map(([name, names]) => {
      const body = get(name)
        .replace(/^import [^\n]+\n/gm, '')
        .replace(/^export /gm, '')
        .trim()
      if (/^(?:import|export)\b|<\/script/i.test(body))
        throw new Error('Check module source ' + name)
      const block = '{' + names + '}'
      return (
        (names ? 'const ' + block + '=' : '') + '(()=>{\n' + body + '\nreturn ' + block + '\n})();'
      )
    })
    .join('\n')
  const tag = '<script type="module" src="./hybrid-page.js"></script>'
  const html = get('hybrid.html')
    .trimEnd()
    .replace(
      '<!doctype html>',
      () => '<!doctype html>\n<!--\n' + get('../../LICENSE').trim() + '\n-->'
    )
  if (!html.includes(tag)) throw new Error('Missing entry point')
  return html.replace(tag, () => '<script type="module">\n' + code + '\n</script>') + '\n'
}

// Single-member, uncompressed ZIP for a deterministic download. All
// integers in the local header and central directory are little-endian.
function archive(html) {
  const encoder = new TextEncoder()
  const name = encoder.encode('Daero-Hybrid.html')
  const data = encoder.encode(html)
  let crc = 0xffffffff
  for (const byte of data) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  const result = new Uint8Array(30 + 46 + 22 + 2 * name.length + data.length)
  const view = new DataView(result.buffer)
  let p = 0
  function small(n) {
    view.setUint16(p, n, true)
    p += 2
  }
  function large(n) {
    view.setUint32(p, n, true)
    p += 4
  }
  function copy(bytes) {
    result.set(bytes, p)
    p += bytes.length
  }
  function standard() {
    for (const n of [20, 0, 0, 0, 33]) small(n)
    for (const n of [~crc, data.length, data.length]) large(n)
    small(name.length)
    small(0)
  }
  large(0x04034b50)
  standard()
  copy(name)
  copy(data)
  const offset = p
  large(0x02014b50)
  small(20)
  standard()
  for (let i = 0; i < 7; i++) small(0)
  copy(name)
  const length = p - offset
  large(0x06054b50)
  for (const n of [0, 0, 1, 1]) small(n)
  large(length)
  large(offset)
  small(0)
  if (p !== result.length) throw new Error('Unexpected ZIP length')
  return result
}

const root = new URL('.', import.meta.url)
const output = new URL('../../dist/Daero-Hybrid.html', root)
const download = new URL('../../demo/Daero-Hybrid.zip', root)
await checkDevice()
await checkRace()
if (checkObjectives().reports !== 672) throw new Error('Incomplete preference sweep')
if (checkOrder() !== 400) throw new Error('Incomplete ranking sweep')
const html = pack((name) => readFileSync(new URL(name, root), 'utf8'))
const zip = archive(html)
if (process.argv.includes('--check')) {
  if (!readFileSync(download).equals(zip)) throw new Error('Rebuild ZIP')
  if (html !== readFileSync(output, 'utf8')) throw new Error('Rebuild Daero-Hybrid.html')
} else {
  mkdirSync(new URL('.', output), { recursive: true })
  writeFileSync(output, html)
  mkdirSync(new URL('.', download), { recursive: true })
  writeFileSync(download, zip)
}
console.log('Verified device fixtures, race conditions and standalone build')
