import { outlineProgram } from './outline-model.js'
import { equationProgram } from './equation-model.js'
import { missingCapability } from './public/capabilities.js'
import { isName } from './public/expr.js'

// The optional model writes field uses. Bind them while reading the line
// so a user never receives a half-specified column or unresolved action.
// This adapter cannot read any user state and has no built-in app names.
const annotations = new Map([
  ['by', ''],
  ['text', ''],
  ['all', ''],
  ['num', '#'],
  ['sum', '#'],
  ['mean', '#'],
  ['min', '#'],
  ['max', '#'],
  ['date', '@'],
  ['time', '~'],
  ['earliest', '@'],
  ['latest', '@'],
])
const labels = /^[a-zA-Z가-힣][a-zA-Z가-힣_]*(?: [a-zA-Z가-힣][a-zA-Z가-힣_]*){0,2}$/

export function bindFields(answer) {
  if (typeof answer !== 'string' || answer.length > 1024 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(answer))
    return null
  const inputs = new Map()
  const groups = []
  const steps = []
  let ordered, done, last
  let plain = 0,
    metrics = 0
  for (const part of answer.trim().split(/\s*\|\s*/)) {
    if (!part || done) return null
    if (part === 'done') {
      if (!plain || groups.length || metrics) return null
      done = true
      continue
    }
    if (ordered) return null
    if (part === 'asc' || part === 'desc') {
      if (!last || (metrics && !groups.length)) return null
      ordered = part
      continue
    }
    if (part === 'count') {
      if (!groups.length || metrics || plain) return null
      addMetric('count')
      last = 'count'
      continue
    }
    const split = part.indexOf(' ')
    if (split === -1) return null
    const role = part.slice(0, split)
    const label = part.slice(split + 1)
    if (!annotations.has(role) || !labels.test(label)) return null
    const name = label.replaceAll(' ', '_')
    if (!isName(name) || name.includes('__') || name.endsWith('_')) return null
    const suffix = annotations.get(role)
    const repeated = inputs.has(name)
    if (repeated && inputs.get(name) !== suffix) return null
    inputs.set(name, suffix)
    if (inputs.size > 12) return null
    if (role === 'by') {
      if (metrics || plain || repeated || groups.length >= 2) return null
      groups.push(name)
    } else if (['num', 'text', 'date', 'time'].includes(role)) {
      if (groups.length || metrics || repeated) return null
      plain++
      if (suffix) last = name
    } else {
      if (plain || (role === 'all' && !groups.length) || (metrics && groups.length)) return null
      const op = (role === 'all' ? 'cover' : role) + ' ' + name
      if (groups.includes(name) || steps.includes(op)) return null
      addMetric(op)
      last = name
    }
  }
  if (!inputs.size || (groups.length && !metrics)) return null
  const fields = [...inputs].map(([k, t]) => k + t).join(' ')
  if (groups.length) steps.unshift('by ' + groups.join(' '))
  if (ordered) steps.push(ordered + ' ' + last)
  if (done) steps.push('done')
  return [fields, ...steps].join(' | ')

  function addMetric(op) {
    metrics++
    steps.push(op)
  }
}

export function implicitProgram(text, answer) {
  if (
    typeof text !== 'string' ||
    !text.trim() ||
    text.length > 2000 ||
    missingCapability(text) ||
    typeof answer !== 'string' ||
    answer.length > 1024
  )
    return null
  const line = answer.trim()
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(line)) return null
  if (line.startsWith('=')) return equationProgram(text, line.slice(1), { editable: true })
  const outline = bindFields(line)
  return outline ? outlineProgram(text, outline) : null
}
