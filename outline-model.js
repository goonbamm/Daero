import { compileOutline } from './public/outline.js'
import { quantities, titleOf } from './public/ground.js'
import { missingCapability } from './public/capabilities.js'

// The model sees only a request. No test IDs, accepted task list or target
// operations. Accept a complete line atomically, never a partial reduction.
// This is a presence check, not a verification of units or mathematical intent.
export function outlineProgram(text, answer) {
  if (
    typeof text !== 'string' ||
    !text.trim() ||
    text.length > 2000 ||
    missingCapability(text) ||
    typeof answer !== 'string' ||
    answer.length > 2049
  )
    return null
  const outline = answer.trim()
  if (
    !outline ||
    outline === '?' ||
    outline === 'UNSUPPORTED' ||
    /[\r\n"'\u2028\u2029]/.test(outline) ||
    /(?:^|\|)\s*note\s/.test(outline)
  )
    return null
  try {
    const values = quantities(text).map((f) => f.value)
    const literals = [
      ...outline.matchAll(/(?<![\p{L}\p{N}_.])(?:\d+(?:\.\d+)?)(?![\p{L}\p{N}_.])/gu),
    ].map((m) => Number(m[0]))
    if (values.some((n) => !literals.includes(n))) return null
    for (const [, v] of outline.matchAll(
      /(?:#|(?:^|\|)\s*(?:remain|le|ge|lt|gt)\s+[^|=]*=)(-?\d+(?:\.\d+)?)/g
    )) {
      if (Number(v) !== 0 && !values.includes(Number(v))) return null
    }
    const source = compileOutline(outline, titleOf(text))
    return source ? { type: 'program', source } : null
  } catch {
    return null
  }
}
