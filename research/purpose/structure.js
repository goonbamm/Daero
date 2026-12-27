// Compare generated programs after discarding interface vocabulary.
// This is a syntactic diagnostic, not a proof of semantic novelty.
// In particular equivalent formulas need not have the same structure.
export function shape(source) {
  if (!source) return null
  const vars = new Map()
  const token =
    /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[\p{L}_][\p{L}\p{N}_]*|(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?|[^\s]/gu
  function clean(text) {
    return [...text.matchAll(token)]
      .map(([s], i, tokens) => {
        if (/^["']/.test(s)) return '""'
        if (/^[\d.]/.test(s)) {
          // Keep small literal column positions, discard initial values and units.
          if (i > 0 && tokens[i - 1][0] === '[' && tokens[i + 1]?.[0] === ']' && Number(s) < 12)
            return s
          return '#'
        }
        return vars.get(s) ?? s
      })
      .join(' ')
  }
  const statements = []
  for (const line of source.trim().split('\n').slice(1)) {
    const statement = line.trim()
    const kind = statement.split(/\s+/)[0]
    if (!kind || kind === 'section') continue
    const body = statement.slice(kind.length).trimStart()
    if (/^(?:state|text|date|time|num|slider|choice|check|let)$/.test(kind)) {
      const name = body.match(/^[^\s=]+/u)?.[0]
      if (!name) return null
      vars.set(name, 'v' + vars.size)
      statements.push(kind + ' ' + clean(body))
    } else if (kind === 'alert') statements.push(kind + ' ' + clean(body))
    else if (kind === 'button') {
      const ix = body.search(/\sif\s|=>/)
      if (ix < 0) return null
      statements.push(kind + ' ' + clean(body.slice(ix)))
    } else {
      const ix = body.indexOf('=')
      if (ix < 0) return null
      statements.push(kind + ' ' + clean(body.slice(ix)))
    }
  }
  return statements.join('\n')
}

export function structures(references, run, results) {
  const known = new Set(references.map(shape).filter(Boolean))
  const distinct = new Set()
  const novel = new Set()
  const unseen = []
  for (const [i, row] of results.rows.entries()) {
    if (row.lag == null) continue
    const key = shape(run.logs[i].source)
    if (!key) throw Error('Missing terminal source for ' + row.id)
    distinct.add(key)
    if (!known.has(key)) {
      novel.add(key)
      unseen.push(row.id)
    }
  }
  return { known: known.size, distinct: distinct.size, novel: novel.size, unseen }
}
