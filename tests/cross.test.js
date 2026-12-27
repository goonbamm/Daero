import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compileOutline } from '../public/index.js'
import { crossed } from '../research/purpose/cross-check.js'
import { draw } from '../research/purpose/crossed.js'
test('a different draw spans all cells without reusing a name set', () => {
  const sample = draw('public fixture, separate from the frozen study')
  assert.equal(new Set(sample.map((g) => [g.op, g.reducer, g.high].join())).size, 40)
  assert.equal(new Set(sample.map((g) => g.operands.join())).size, 40)
  assert.equal(sample.filter((g) => g.daily).length, 20)
  assert.equal(sample.filter((g) => g.keys.length === 2).length, 20)
  for (const limit of ['이상', '이하', '미만', '초과'])
    assert.equal(sample.filter((g) => g.limit === limit).length, 10)
})
test('the crossed gate rejects plausible but incorrect solutions', () => {
  const g = {
    id: 'demo',
    keys: ['기준축'],
    operands: ['전체량', '제외량', '집단수'],
    op: 'perUnit',
    reducer: '평균',
    limit: '미만',
    threshold: 9,
    high: false,
    daily: true,
  }
  const base =
    '기준축 날짜@ 전체량# 제외량# 집단수# | require 집단수>0 | let 결과=(전체량-제외량)/집단수 | unique 기준축 날짜 | by 기준축 | mean 결과 | lt 결과 기준=9 | asc 결과'
  const check = (s) => crossed(g, compileOutline(s, '예제'), new Set())
  assert.ok(check(base).novel)
  for (const [before, after] of [
    ['mean', 'sum'],
    ['lt ', 'le '],
    ['=9', '=8'],
    ['asc', 'desc'],
    ['(전체량-제외량)', '전체량-제외량'],
    ['unique 기준축 날짜', 'unique 날짜'],
    [' | unique 기준축 날짜', ''],
  ]) {
    assert.ok(check(base.replace(before, after)).error, before)
  }
})
