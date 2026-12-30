// Explicit span in a supplied plan. No attempt to find its role in free text.
export function quantity(span) {
  if (typeof span !== 'string' || span.length > 64) throw Error('Invalid quantity')
  const s = span.trim().replace(/\s+/g, '')
  if (s === '이틀') return 2
  const m = s.match(
    /^((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(천|만|억)?(?:원|명|건|땀|개|일|시간|리터)?$/
  )
  if (!m) throw Error('Unsupported quantity: ' + span)
  const n = Number(m[1].replaceAll(',', '')) * ({ 천: 1000, 만: 10000, 억: 1e8 }[m[2]] ?? 1)
  if (!Number.isFinite(n) || n > 1e12) throw Error('Quantity out of range')
  return n
}
