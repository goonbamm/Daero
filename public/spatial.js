// A spatial action is a selection predicate and a scalar update. Every
// predicate uses the same index, row and column variables as handwritten
// programs. Never discard a suffix just because it mentions a grid.
const shape =
  /^(?:(?:make|create|build) (?:a )?)?(\d+)\s*(?:행|[x×*]|곱하기|줄|by)\s*(\d+)\s*(?:열|칸)?\s*(?:짜리\s*)?(?:격자|그리드|칸|배열|좌석|자리|픽셀|grid|tiles?|cells?)(?:에서|를|을|에|로|의|으로|으로 된)?\s*/i

function update(text) {
  const ko = text.match(
    /^(.*?)(?:(\d+)\s*씩\s*(더|늘|올|증가|빼|내|줄|감소)(?:해|어|려|리|려줘|시켜)?|반전|토글|뒤집|선택\s*해제|켜고\s*끄|켜|꺼|칠해|지워|체크)(?:하고|해|하|시키|시켜|되|되게|어|기|줘|주세요)?$/
  )
  if (ko) {
    const op = ko[2]
      ? 'it ' + (/빼|내|줄|감소/.test(ko[3]) ? '-' : '+') + ' ' + Number(ko[2])
      : /해제|꺼|지워/.test(text)
        ? '0'
        : /켜고/.test(text)
          ? '1 - it'
          : /켜|칠해|체크/.test(text)
            ? '1'
            : '1 - it'
    return { target: ko[1], op, number: !!ko[2] }
  }
  const en = text.match(
    /^(?:(toggle|flip|clear|mark)|(?:add|increase by|subtract|reduce by) (\d+) (?:to |from )?)(.*)$/i
  )
  if (en) {
    const op = en[2]
      ? 'it ' + (/^(subtract|reduce)/i.test(text) ? '-' : '+') + ' ' + Number(en[2])
      : /clear/i.test(en[1])
        ? '0'
        : /mark/i.test(en[1])
          ? '1'
          : '1 - it'
    return { target: en[3], op, number: !!en[2] }
  }
}

function selection(text, cols) {
  const dr = 'abs(floor(i / ' + cols + ') - row)'
  const dc = 'abs(i % ' + cols + ' - col)'
  const groups = []
  // Scalar click without a region. The action can use set() directly.
  if (!text.trim()) return []
  const pieces = text.trim().split(/\s*(?:와|과|하고|및|,|\band\b)\s*/i)
  for (const raw of pieces) {
    const s = raw
      .trim()
      .replace(/\s*(?:을|를|이|가|도|에|만)$/, '')
      .replace(/^(?:(?:the|its|all|each|my|a) )+/i, '')
      .trim()
    if (
      /^(?:(?:누른|고른|선택한|해당|그|각|지금)\s*)?(?:칸|셀|픽셀|자리|좌석)$|^(?:(?:clicked|selected|current) )?(?:cells?|tiles?)$/i.test(
        s
      )
    ) {
      groups.push('floor(i / ' + cols + ') == row && i % ' + cols + ' == col')
    } else if (
      /^(?:해당\s*|같은\s*|그\s*)?(?:행|가로줄|가로\s*줄)(?:\s*전체)?$|^(?:whole |same )?row$/i.test(
        s
      )
    ) {
      groups.push('floor(i / ' + cols + ') == row')
    } else if (
      /^(?:해당\s*|같은\s*|그\s*)?(?:열|세로줄|세로\s*줄)(?:\s*전체)?$|^(?:whole |same )?column$/i.test(
        s
      )
    ) {
      groups.push('i % ' + cols + ' == col')
    } else if (
      /^(?:상하좌우|십자|이웃|위아래좌우)(?:\s*(?:네|4)?\s*칸)?$|^(?:four |4 |orthogonal |adjacent )?(?:neighbou?rs|adjacent cells)$/i.test(
        s
      )
    ) {
      groups.push(dr + ' + ' + dc + ' <= 1')
    } else if (/^(?:양쪽\s*|같은\s*|모든\s*)?대각선(?:\s*전체)?$|^(?:both )?diagonals?$/i.test(s)) {
      groups.push(dr + ' == ' + dc)
    } else if (/^(?:전체|모든 칸|모두|전부|everything|entire grid)$/i.test(s)) {
      groups.push('true')
    } else {
      const radius =
        s.match(/^(?:반경|거리)\s*(\d+)\s*칸(?:\s*이내)?$/) ?? s.match(/^within (\d+) steps?$/i)
      if (!radius || Number(radius[1]) > 30) return null
      groups.push(dr + ' + ' + dc + ' <= ' + Number(radius[1]))
    }
  }
  if (groups.length === 1 && groups[0].includes(' && ')) return []
  return groups
}

export function spatial(source, title) {
  const size = source.match(shape)
  if (!size) return null
  const rows = Number(size[1]),
    cols = Number(size[2]),
    n = rows * cols
  if (rows < 1 || cols < 1 || rows > 16 || cols > 16) return null
  const ko = /[가-힣]/.test(size[0])
  const local = (a, b) => (ko ? a : b)
  const tail = source
    .slice(size[0].length)
    .replace(/^(?:(?:을|를)?\s*(?:만들고|만들어|만들어줘|만들어 줘))?\s*[,.;:。]?\s*/, '')
    .replace(
      /^(?:각\s*|아무\s*|한\s*)?(?:칸|셀|좌석|자리|격자)(?:을|를|마다)?\s*(?:누르면|눌렀을 때|클릭하면|누를 때마다)\s*/,
      ''
    )
    .replace(
      /^(?:on click|(?:when (?:I |you )?)?(?:click|press)(?:ing)? (?:a |any |each )?(?:cell|tile))[,;:. ]+/i,
      ''
    )
    .replace(/\s+(?:on click|when clicked)$/i, '')
    .replace(/(반전|증가|감소|토글)(?:하|되)고\s+/, '$1;')
  const [first, ...extra] = tail.split(/\s*(?:[.;。]|그리고)\s*/).filter(Boolean)
  if (!first) return null
  const a = update(first)
  if (!a) return null
  const selectors = selection(a.target, cols)
  if (!selectors) return null
  const transition = selectors.length
    ? 'map(cells, (' + selectors.join(' || ') + ') ? ' + a.op + ' : it)'
    : 'set(cells, i, ' + a.op + ')'
  const name = a.number ? local('합계', 'Total') : local('선택', 'Selected')
  const lines = [
    'app ' + (title || rows + ' × ' + cols + local(' 격자', ' grid')),
    'state cells = repeat(0, ' + n + ')',
    'grid ' + local('칸', 'Cells') + ' = ' + cols + ', cells => cells = ' + transition,
    'let ' + name + ' = sum(cells)',
    'show ' + name + ' = ' + name,
  ]
  if (!a.number) lines.push('meter ' + local('비율', 'Ratio') + ' = ' + name + ' / ' + n)
  return {
    source: lines.join('\n'),
    rest: extra
      .map((clause) =>
        /^\d+\s*(?:개|점|칸)?\s*(?:이상|이하|초과|미만|이면)/.test(clause)
          ? name + ' ' + clause
          : clause
      )
      .join(';'),
  }
}
