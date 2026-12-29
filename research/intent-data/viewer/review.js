// Import only human decisions and plain-text notes for the exact sample version.
export function validateReview(raw, blank) {
  const incoming = JSON.parse(raw)
  if (
    incoming?.version !== blank.version ||
    !Array.isArray(incoming.rows) ||
    incoming.rows.length !== blank.rows.length
  )
    throw Error('다른 표본 파일입니다.')
  return {
    version: blank.version,
    rows: incoming.rows.map(({ id, note, judgement }, i) => {
      if (
        id !== blank.rows[i].id ||
        typeof note !== 'string' ||
        note.length > 2000 ||
        ![null, 'pass', 'revise', 'hold'].includes(judgement)
      )
        throw Error('잘못된 검수 항목입니다.')
      return { id, judgement, note }
    }),
  }
}
