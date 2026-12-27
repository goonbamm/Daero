import test from 'node:test'
import assert from 'node:assert/strict'
import { compileOutline } from '../public/index.js'
import { extraCheck } from '../research/purpose/extra-check.js'

const cases = [
  ['품종 높이# | by 품종 | max 높이', 'max 높이', 'mean 높이'],
  ['분재 날짜@', '날짜@', '가격#'],
  ['장소 | by 장소 | count | desc count', 'desc', 'asc'],
  ['엽서# 잉크# | require 엽서>0 | show 소모량=잉크/엽서', '잉크/엽서', '잉크*엽서'],
  [
    'Width# Length# Tile# | require Tile>0 | show N=floor(Width/Tile)*floor(Length/Tile)',
    'floor(Width/Tile)*floor(Length/Tile)',
    'floor(Length*Width/(Tile*Tile))',
  ],
  ['Feeder Bird | by Bird | cover Feeder', 'cover Feeder', 'count'],
  ['Roll | done', ' | done', ''],
  ['Area# Scale# | show New=Area*Scale*Scale', 'Scale*Scale', 'Scale'],
]

test('additional outcome checks accept reference programs and reject eight near misses', () => {
  for (const [i, [s, a, b]] of cases.entries()) {
    const id = 'x0' + (i + 1)
    const yes = compileOutline(s)
    const no = compileOutline(s.replace(a, b))
    assert.ok(yes && no, id)
    assert.equal(extraCheck(id, yes), null, id)
    assert.ok(extraCheck(id, no), id)
  }
})
