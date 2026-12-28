// Decorative vector artwork for a progress view. No document IDs, network
// resources, user strings or VM expressions pass into the drawing.
export function landscape(cycling) {
  function node(tag, attrs, parent) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
    if (parent) parent.append(el)
    return el
  }
  const art = node('svg', {
    class: 'pg-landscape',
    viewBox: '0 0 640 188',
    'aria-hidden': 'true',
    focusable: 'false',
    preserveAspectRatio: 'xMaxYMax meet',
  })
  const path = (d, fill, parent = art) => node('path', { d, fill }, parent)
  const stroke = (d, color, size = 1, parent = art) =>
    node(
      'path',
      {
        d,
        fill: 'none',
        stroke: color,
        'stroke-width': size,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      },
      parent
    )
  const dot = (cx, cy, r, fill, parent = art) => node('circle', { cx, cy, r, fill }, parent)
  const dark = '#162e5d'
  const white = '#fff'
  const group = (transform) => node('g', { transform }, art)
  // Distant coast, afternoon sun and water.
  dot(452, 70, 45, '#ffcc7c')
  path(
    'M80 68h176q-8-6-26-6-7-10-25-7-13-22-41-7-15-2-23 8-20-1-25 7zM332 40h84l-20-4q-9-9-21-3-11-3-17 3zm151 16h137l-24-5q-7-9-23-6-12-19-35-6-16-2-21 9z',
    white
  )
  path(
    'M0 100Q65 96 112 91L181 81 218 84 276 67 329 89 367 80 388 81 400 77 414 83 444 94 506 75 543 83 578 66 640 74V154H0Z',
    '#c5dbff'
  )
  path(
    'M7 107 98 92 145 94 195 80 217 82 269 98Q305 109 349 103L381 96 412 104 450 108 513 91 541 80 592 73 640 52V145H0Z',
    '#9abff6'
  )
  path(
    'M0 115 70 105 114 99 146 101 211 111Q293 113 317 122L407 125Q480 114 542 91L586 91 640 81V149H0Z',
    '#729fe3'
  )
  path('M0 117H511L391 158H0Z', '#b8dafa')
  path('M7 119h316l-92 2H55Zm192 5h123l-33 1zm86 4h90l-49 1zm14 6h64l-82 2zm72-14h69l-25 2z', white)
  stroke('M267 46q4-1 6 3 1-4 6-5m11 11q4-1 6 3 1-4 6-5m-3-20q5 0 8 4 2-5 8-6', '#5b79b8', 1.65)
  // Three layers of headland. The road points towards the rider.
  path('M0 122q75-11 134 1 57 18 116 18 125-1 176-18 143-24 214-53v118H0Z', '#577fda')
  const pine = (x, y, h, fill) => {
    const tree = group('translate(' + x + ' ' + y + ') scale(' + h / 100 + ')')
    path('M-2 0v-17l-18 2 11-23-7 1 11-22-6 1 11-42 11 42-6-1 11 22-7-1 11 23-18-2V0Z', fill, tree)
  }
  for (const [x, y, h] of [
    [172, 148, 31],
    [191, 149, 46],
    [206, 150, 30],
    [225, 155, 32],
    [295, 159, 24],
    [465, 135, 41],
    [491, 137, 53],
    [518, 138, 44],
    [534, 143, 66],
    [590, 126, 72],
    [608, 118, 62],
    [637, 124, 92],
  ])
    pine(x, y, h, '#3c65be')
  path('M0 134q63-9 121 4 54 9 116 7 67 1 143-6 97-11 148-22L640 98v90H0z', '#315abe')
  path('M0 166Q111 126 275 163L640 116v72H0Z', '#254c9b')
  path('M0 182 640 117v33L0 186Z', '#a6c0ea')
  path('M0 180 640 117v4L0 182ZM253 168l136-13-27 4zm161-15 147-14-15 4zm161-16 65-7v3z', white)
  for (const [x, y, h] of [
    [119, 161, 53],
    [141, 155, 66],
    [154, 156, 39],
    [539, 133, 55],
    [566, 130, 83],
    [604, 125, 102],
    [629, 125, 59],
  ])
    pine(x, y, h, '#244d98')
  // A road bicycle and rider, or a summit marker for other progress apps.
  if (cycling) {
    const rider = group('translate(381 114) rotate(-5.8) scale(1.06)')
    const ink = '#112345'
    for (const cx of [-35, 38]) {
      node('circle', { cx, cy: 0, r: 24.5, fill: 'none', stroke: ink, 'stroke-width': 3.4 }, rider)
      node(
        'circle',
        { cx, cy: 0, r: 22.25, fill: 'none', stroke: white, 'stroke-width': 0.9 },
        rider
      )
      for (let a = 0; a < 6; a++)
        node(
          'path',
          {
            d: 'M' + cx + ' -22v44',
            transform: 'rotate(' + a * 30 + ' ' + cx + ' 0)',
            stroke: '#425e93',
            'stroke-width': 0.55,
          },
          rider
        )
      dot(cx, 0, 2, ink, rider)
    }
    stroke('M-12-40 7-19 20-1', ink, 8, rider)
    stroke('M19-1l9 2', ink, 4, rider)
    stroke('M-34 0-3 4-15-34 24-34 27-25-3 4M-15-34-35 0M20-42 38 0', '#fff9de', 3.1, rider)
    stroke('M-14-32-18-45m-8 0h14m33 6v-5h12q8 3 3 10h-4', ink, 2.9, rider)
    stroke('M-35 0-5-1M-35 0l31 9', ink, 1, rider)
    dot(-3, 4, 6, ink, rider)
    stroke('M-3 4l-7 10', ink, 2.3, rider)
    path('M-4-70 13-72Q23-66 22-56L3-48-9-34-23-39Q-28-53-4-70Z', '#ff7139', rider)
    path('M-22-45q9-3 17-16l4 9-11 14-11-2Z', '#d83c24', rider)
    stroke('M-19-53 1-70', '#ffba5b', 2, rider)
    path('M-23-43-10-40 8-28 1-17-22-30Q-29-35-23-43Z', ink, rider)
    stroke('M4-23-10 9', '#ec8056', 6.6, rider)
    stroke('M-6 0-10 10', white, 6.8, rider)
    path('M-13 7-7 9 1 14 0 16-15 13Z', ink, rider)
    stroke('M13-62 21-48 34-43', '#f29162', 5.5, rider)
    stroke('M12-63l7 11', '#ff7438', 10, rider)
    stroke('M31-44l4 1', ink, 5, rider)
    path('M11-70 17-77 30-79 28-69 30-66 26-65 24-60 16-64Z', '#f3996e', rider)
    path('M12-65q-11-11 2-19l12 1 6 9-12 2-3 6Z', ink, rider)
    path('M5-74q-1-15 16-14 9 1 12 11l-14 1-5 5Z', '#f7fcff', rider)
    stroke('M12-82l7 1m-1-4 6 1', dark, 1.5, rider)
    stroke('M23-71h7', ink, 2.5, rider)
  } else {
    stroke('M407 142V54', dark, 3)
    path('M409 54q13-9 29 0 16 7 36-1l-13 15 11 13q-14 9-34 0-14-8-29 1Z', '#ff723d')
  }
  path('M0 188v-32l62-3 48 3q42-4 94 7l63 6q93 6 181-2l192-31v52Z', dark)
  for (const [x, y, h] of [
    [579, 171, 76],
    [609, 174, 97],
    [634, 158, 59],
  ])
    pine(x, y, h, dark)
  stroke(
    'M528 172l5-14m-3 15 10-8m-13 9-5-11m-226 18-4-6m10 5 4-8m180 3 4-9m-3 9 8-7',
    '#6388c4',
    1.5
  )
  return art
}
