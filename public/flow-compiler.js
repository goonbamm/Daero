// Structured, serializable expressions and ordered event writes. The closed
// VM checks scopes, function arity, field types, references and resource caps.
import { isProgram } from './program.js'
import { isName } from './expr.js'

const infix = new Set('+ - / * % ** == != < > <= >= && ||'.split(' '))
const declarations = new Set('text num paragraph time date state check choice let'.split(' '))
function requireShape(test) {
  if (!test) throw new SyntaxError('Invalid flow')
}
function label(value) {
  requireShape(
    typeof value === 'string' &&
      value.length <= 48 &&
      value.trim() &&
      !/[="\r\n\u2028\u2029]/u.test(value) &&
      !/\sif(?:\s|$)/.test(value)
  )
  return value
}
function name(value) {
  requireShape(typeof value === 'string' && isName(value))
  return value
}

export function compileFlow(graph) {
  try {
    let left = 4096
    function expr(x, depth = 0) {
      requireShape(--left >= 0 && depth < 48)
      if (typeof x === 'string') {
        requireShape(x.length <= 512)
        if (x.startsWith('$')) {
          const key = x.slice(1)
          requireShape(/^[\p{L}_][\p{L}\p{N}_]*$/u.test(key))
          return key
        }
        return JSON.stringify(x)
      }
      if (typeof x === 'boolean' || Number.isFinite(x)) return String(x)
      requireShape(Array.isArray(x) && x.length <= 257 && typeof x[0] === 'string')
      const op = x[0]
      const args = x.slice(1).map((y) => expr(y, depth + 1))
      const [a, b, c] = args
      if (op === 'array') return '[' + args.join(',') + ']'
      if (op === 'if' && args.length === 3) return '(' + a + '?' + b + ':' + c + ')'
      if (op === 'at' && args.length === 2) return a + '[' + b + ']'
      if ((op === '!' || op === '-') && args.length === 1) return '(' + op + a + ')'
      if (infix.has(op) && args.length === 2) return '(' + a + op + b + ')'
      requireShape(/^[a-zA-Z]+$/.test(op))
      return op + '(' + args.join(',') + ')'
    }
    function writes(actions) {
      requireShape(Array.isArray(actions) && actions.length > 0 && actions.length <= 16)
      return (
        ' => ' +
        actions
          .map((pair) => {
            requireShape(Array.isArray(pair) && pair.length === 2)
            return name(pair[0]) + ' = ' + expr(pair[1])
          })
          .join('; ')
      )
    }
    requireShape(Array.isArray(graph.nodes) && graph.nodes.length < 80)
    const lines = ['app ' + label(graph.title)]
    for (const node of graph.nodes) {
      requireShape(Array.isArray(node) && node.length >= 3 && node.length <= 4)
      const [kind, key, x, y] = node
      if (kind === 'alert' && node.length === 3) lines.push('alert ' + expr(key) + ' => ' + expr(x))
      else if (kind === 'button' && node.length === 4)
        lines.push('button ' + label(key) + (x === true ? '' : ' if ' + expr(x)) + writes(y))
      else if (kind === 'list')
        lines.push('list ' + label(key) + ' = ' + expr(x) + (node.length === 4 ? writes(y) : ''))
      else if (kind === 'table' && node.length === 4 && Array.isArray(x) && x.length <= 12)
        lines.push('table ' + label(key) + ' = ' + JSON.stringify(x.map(label)) + ',' + expr(y))
      else if (kind === 'show' && node.length === 3)
        lines.push('show ' + label(key) + ' = ' + expr(x))
      else {
        requireShape(declarations.has(kind) && node.length === 3)
        lines.push(kind + ' ' + name(key) + ' = ' + expr(x))
      }
    }
    const source = lines.join('\n')
    return isProgram(source) ? source : null
  } catch {
    return null
  }
}
