import fs from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'
// Only for the two reviewed local files.
function load(file) {
  return vm.runInNewContext(fs.readFileSync(file, 'utf8') + ';consume')
}
let ref = load('reference.js'),
  fn = load('verified.js')
let count = 0
for (let day = 0; day < 7; day++)
  for (let expiry = -1; expiry < 8; expiry++)
    for (let qty of [0, 1, 2, 5, 8])
      for (let extra of [0, 1, 3])
        for (let want = 0; want <= 13; want++) {
          let stock = {
            a: { expiry, qty, extra, pack: 4, price: 3100 },
            b: { expiry: 4, qty: 42, extra: 0, pack: 20, price: 400 },
            c: { expiry: -1, qty: 22, extra: 0, pack: 1, price: 200 },
          }
          let need = { a: want, b: 5 }
          let before = structuredClone(stock)
          let result = fn(stock, need, day)
          assert.deepEqual(stock, before)
          assert.deepEqual(structuredClone(result), structuredClone(ref(stock, need, day)))
          count++
        }
console.log(count, 'stock checks passed')
