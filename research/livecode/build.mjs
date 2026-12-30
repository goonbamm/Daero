import fs from 'node:fs'
const read = (f) => fs.readFileSync(f, 'utf8')
const model = process.argv[2] || 'verified.js'
fs.writeFileSync(
  'table.html',
  read('shell.html')
    .replace('/*MODEL*/', () => read(model))
    .replace('/*APP*/', () => read('app.js') + '\n' + read('settings.js'))
)
