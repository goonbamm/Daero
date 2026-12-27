// Development-only stress test. The same 162 known goals are transformed
// mechanically. Never add these observations to a prospective speech score.
import { pathToFileURL } from 'node:url'
import { plan } from '../../public/index.js'
import { check, development } from './diagnose.js'
import { examples } from './paraphrases.js'

export function wording(request) {
  const plain = request.replace(/[,.?!。]/g, '')
  return {
    original: request,
    noPunctuation: plain,
    hesitation: '음 저기 ' + request,
    request: plain + ' 좀 도와줄래',
    framing: '나 말이야, ' + plain + ' 있잖아',
    joined: plain.replaceAll(' ', ''),
    pauseEveryWord: plain.split(' ').join(', '),
  }
}

export function stress(planner = plan) {
  const rows = []
  for (const [set, goals] of [
    ['initial', development()],
    ['alternate', examples()],
  ]) {
    for (const goal of goals) {
      const results = {}
      for (const [name, request] of Object.entries(wording(goal.request))) {
        const program = planner(request)?.[0]?.source
        results[name] = !!check(goal, program).passed
      }
      rows.push({ id: set + '/' + goal.id, results })
    }
  }
  return rows
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const rows = stress()
  console.log('Known typed prompts, automatic operations, no audio or timing')
  console.log('| Transformation | Passed | Previously passing prompts now missed |')
  console.log('| --- | ---: | --- |')
  for (const name of Object.keys(rows[0].results)) {
    const passed = rows.filter((r) => r.results[name]).length
    const lost = rows.filter((r) => r.results.original && !r.results[name])
    console.log(
      '| ' +
        name +
        ' | ' +
        passed +
        '/' +
        rows.length +
        ' | ' +
        (lost.map((r) => r.id).join(', ') || '—') +
        ' |'
    )
  }
}
