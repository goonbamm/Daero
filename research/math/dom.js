// The final DOM is still the live calculator. Try the same fixed probes
// without supplying expected answers or changing the terminal timing.
export function edits() {
  const fields = [...document.querySelectorAll('#fields input')]
  const values = fields.map((f) => f.valueAsNumber)
  const read = () => document.getElementById('answer').textContent
  const tests = []
  if (document.getElementById('generated').hidden || !fields.length) return tests
  function send(inputs) {
    for (const [i, f] of fields.entries()) {
      f.value = String(inputs[i])
      f.dispatchEvent(new Event('input', { bubbles: true }))
    }
    tests.push({ inputs, shown: read() })
  }
  for (let i = 0; i < fields.length; i++)
    for (const step of [1, 23 + i]) send(values.map((v, k) => (k === i ? v + step : v)))
  send(values.map((v, k) => v + 7 * (k + 1)))
  send(values.map((_, k) => [17, 5, 29, 11, 37, 2][k]))
  return tests
}
