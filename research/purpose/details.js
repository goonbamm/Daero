const flat = (v) => (Array.isArray(v) ? v.join(' · ') : v)

function operation([op, i, v], prior) {
  if (op === 'set') return prior.fields[i][0] + '에 ' + v + ' 입력'
  if (op === 'press') return prior.actions[i][0] + ' 누름'
  const g = prior.groups[i]
  return g.name + ' · ' + flat(g.rows[v]) + ' 선택'
}

export function details(log, row, typed) {
  const end = log.duration != null ? Math.min(log.duration, log.ended) : 0
  const trace = log.passed ? log.probes?.at(-1)?.trace : null
  const terminal = log.terminal
  return {
    lag: row.lag,
    typed,
    review: row.rejected,
    error: row.error,
    source: log.source,
    duration: log.duration,
    finalLag: log.final == null ? null : Math.round((log.final - end) * 10) / 10,
    lost: log.lost,
    events: (log.events ?? []).map(([at, s]) => [Math.round((at - end) * 10) / 10, s]),
    steps: trace?.slice(1).map(([command], i) => operation(command, i ? trace[i][1] : trace[0])),
    readings: !terminal
      ? []
      : [
          ...terminal.outputs.map(([k, v]) => k + ' · ' + v),
          ...terminal.groups.flatMap((g) => g.rows.map((row) => g.name + ' · ' + flat(row))),
          ...terminal.alerts,
        ],
  }
}
