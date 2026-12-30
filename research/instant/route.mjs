import { predict } from '../copygraph/browser.mjs'
import { build } from '../compact/compiler.mjs'
// Keep the fast path narrow. Reject if the VM disagrees with the explicit operation.
export function local(text) {
  const m = text.match(
    /^([가-힣]{1,12})에\s*(\d{1,6})[을를]?\s*(더해|곱해|빼)\s*(?:줘|주세요)?[.!]?$/u
  )
  if (!m) return
  const [, field, num, op] = m
  try {
    const { src } = predict(text)
    const vm = build(src).machine
    for (const x of [0, 13, -2]) {
      if (!vm.set(field, x)) return
      const expected =
        op === '곱해' ? x * Number(num) : op === '더해' ? x + Number(num) : x - Number(num)
      if (vm.view.find((v) => v.kind === 'show')?.value !== expected) return
    }
    return src
  } catch {
    return
  }
}
