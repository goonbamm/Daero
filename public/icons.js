const icons = {
  undo: 'M9 5 3 11l6 6M4 11h10a6 6 0 0 1 6 6v2',
  graph: 'M3 4v16h18M7 14l4-5 3 3 6-7M16 5h4v4',
  rows: 'M3 4h18v16H3zM3 9h18M3 14.5h18M10 9v11',
  target: 'M20.7 9.8A9 9 0 1 1 14.2 3.3M16.9 11.5a5 5 0 1 1-4.4-4.4M12 12l9-9M17 3v4h4',
  check: 'm4 12 5 5 11-11',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5M12 8h.01',
  remove: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  edit: 'm15 5 4 4M4 20l5-1L21 7l-4-4L5 15Z',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  program: 'M3 5h18v14H3zM3 9h18M9 9v10M12 14h6M15 11v6',
  wave: 'M3 10v4M7 6v12M12 3v18M17 6v12M21 10v4',
  back: 'M20 12H4M11 5l-7 7 7 7',
  calculator:
    'M5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19V5Q3 3 5 3ZM7 8h10M7 13h1M12 13h1M17 13v4M7 17h1M12 17h1',
  lab: 'M9 3h6M10 3v6l-6 10q-1 2 1 2h14q2 0 1-2L14 9V3M8 14h8',
  download: 'M12 3v12M7 10l5 5 5-5M4 15v5h16v-5',
  history: 'M3 4v5h5M3 9a9.2 9.2 0 1 1 .6 7 M12 7v5l3 2',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  mic: 'M9 5a3 3 0 1 1 6 0v7a3 3 0 0 1-6 0ZM5 10v2a7 7 0 0 0 14 0v-2M12 19v3',
  arrow: 'M12 20V4M5 11l7-7 7 7',
  timer: 'M20.4 14a8.4 8.4 0 1 1-16.8 0 8.4 8.4 0 0 1 16.8 0M10 2h4M12 10v4l3 1M18 7l2-2',
  checklist: 'M20 12v6q0 3-3 3H6q-3 0-3-3V7q0-3 3-3h9M8 11l4 4L21 5',
  split: 'M7 3v18M17 3v18M4 8h16M4 16h16',
  tracker: 'M3 4h18v16H3zM3 10h18M10 10v10',
  counter: 'M20 14a8 8 0 1 1-16 0Q4 10 12 2q8 8 8 12M8 14q0 3 3 4',
  notes: 'M4 5q0-2 2-2h12q2 0 2 2v10l-6 6H6q-2 0-2-2ZM14 21v-6h6M8 8h8M8 12h4',
  monitor: 'M4 4h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M12 18v3M8 21h8',
  bolt: 'M14 2 4.5 14h7l-1.5 8L20 10h-7Z',
  code: 'M7 6l-6 6 6 6M17 6l6 6-6 6M14 4l-4 16',
  expand: 'M3 9V4h5M16 4h5v5M21 15v5h-5M8 20H3v-5',
  shrink: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  spark: 'M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6M16 5h6',
  x: 'M6 6l12 12M18 6 6 18',
  reset: 'M3 4v6h6M3.5 9a9 9 0 1 1 0 6',
  play: 'M6 4Q6 2 8 3L21 11Q22 12 21 13L8 21Q6 22 6 20Z',
  pause: 'M6 4h4v16H6ZM14 4h4v16h-4Z',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  coffee: 'M3 8h14v6q0 5-5 5H8q-5 0-5-5ZM17 9h2a3 3 0 0 1 0 6h-2M6 2v2M10 2v2M14 2v2',
  focus: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  coins: 'M16 9a7 7 0 1 1-14 0 7 7 0 1 1 14 0M21 9A7 7 0 0 1 10 21M9 6v6M7 7h4M7 11h4',
  enter: 'M20 5v10H4M9 10l-5 5 5 5',
}

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', icons[name])
  if (['play', 'pause'].includes(name)) path.setAttribute('fill', 'currentColor')
  svg.append(path)
  return svg
}
