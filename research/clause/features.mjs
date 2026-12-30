export function features(text) {
  const normalized = text
    .normalize('NFC')
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/(\d+(?:\.\d+)?)만(?=원|\s|$)/g, (_, n) => String(+n * 10000))
  const numbers = normalized.match(/\d+(?:\.\d+)?/g) || []
  const clauses = normalized
    .split(
      /(?<!\d)\.(?!\d)|[!?。,\n]+|(?<=하고|해서|하면|이고|거나|는데|빼고|누고|나면|으면|지만|주고|넘어야|까지는)\s+/u
    )
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 32)
  if (!clauses.length) clauses.push(' ')
  const tokens = clauses.map((c) => {
    let a = c.replace(/\d+(\.\d+)?/g, '#').replace(/\s/g, '')
    const out = []
    for (let i = 0; i < a.length; i++) {
      let h = 0
      for (let j = i; j < Math.min(a.length, i + 3); j++) {
        h = (h * 131 + a.charCodeAt(j)) >>> 0
        out.push(1 + (h % 4095))
      }
    }
    return out.length ? out : [1]
  })
  return { clauses, numbers, tokens }
}
