// Post-hoc challenger. Use explicit noun + 별(로) to prefer an available
// keyed interpretation. Do not introduce new candidates or change any scores.
export function preferKey(text, ordered) {
  const cue = /(?:^|\s)(?!(?:건|회|기록|개|구|분|차|식)별)[가-힣]+별(?:로)?(?=[\s,.:?!]|$)/u
  if (!cue.test(text)) return ordered
  return [...ordered].sort(
    (a, b) => Number(b.bindings.partition === 'key') - Number(a.bindings.partition === 'key')
  )
}
