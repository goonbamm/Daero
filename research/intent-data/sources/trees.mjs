// Small helpers for authoring answers. No parsing or model logic here.
export const c = (x) => ['const', x]
export const append = (tree) => ['append', tree]
export const update = (tree) => ['upsert', tree]
export const table = (value, rows = '$', key = 0) => ['table', rows, key, value]
export const list = (rows, key = 0) => ['list', rows, key]
export const show = (expr) => ['show', expr]
export const per = (op, value, rows = '$', key = 0) => table(value, [op, rows, key, value], key)
export const sum = (value, rows = '$') => ['sum', rows, value]
export const where = (predicate, rows = '$') => ['where', rows, predicate]
export const delta = (end, start) => ['sub', ['day', end], ['day', start]]
export const plus = (a, b) => ['add', a, b]
export const minus = (a, b) => ['sub', a, b]
export const times = (a, b) => ['mul', a, b]
export const over = (a, b) => ['div', a, b]
export const choose = (when, yes, no) => ['if', when, yes, no]
export const grouped = (op, value, rows = '$', key = 0) => [op, rows, key, value]
export const both = (exprs, fn) => exprs.map(fn)
