import { liveDesk } from './race.js'
import { createMachine } from '../../public/program.js'

function check(value, why) {
  if (!value) throw new Error(why)
}
function blocked() {
  let complete
  const wait = new Promise((resolve) => {
    complete = resolve
  })
  return { wait, complete }
}
const honey = '양봉장별로 벌통과 수확량을 기록하고 싶어'
const medicine = '우리 강아지가 약을 먹었는지 가족끼리 자꾸 헷갈려.'
const unusual = '조별 점수에 매번 가산점과 감점을 반영하고 싶어'
const spec = {
  type: 'program',
  source:
    'app Adjustment\nnum Points = 3\nstate Total = 0\nbutton Award => Total+=Points\nshow Score = Total',
}
export async function checkRace() {
  let tick = 0
  const make = (device) => {
    const next = blocked(),
      ready = blocked()
    const desk = liveDesk({
      device,
      mount: (program, touch) => ({ machine: createMachine(program.source), touch }),
      refresh(state) {
        if (['complete', 'unsupported'].includes(state.phase)) next.complete()
        if (state.phase === 'prepared') ready.complete()
      },
      timing: { clock: () => ++tick, delay: 0, deadline: 1000 },
    })
    return { desk, next: next.wait, ready: ready.wait }
  }
  const { desk } = make(null)
  desk.enter(honey)
  const first = desk.snapshot().shown
  check(!first.confirmed && first.route === 'local', 'Provisional fast path')
  desk.enter(honey, true)
  check(first.confirmed && desk.snapshot().shown === first, 'Reuse exact transcript')
  desk.enter(medicine)
  check(desk.snapshot().shown !== first, 'Preview new shape')
  desk.cancel()
  check(desk.snapshot().shown === first, 'Cancel restores previous confirmed app')
  const { machine, touch } = first.display
  touch()
  machine.set('양봉장', '동쪽')
  machine.set('벌통', 'B')
  machine.set('수확량', 125)
  machine.press('추가')
  desk.enter(medicine)
  check(desk.snapshot().shown === first && !desk.snapshot().offer, 'No unconfirmed swap')
  desk.enter(medicine, true)
  check(
    desk.snapshot().shown === first && desk.snapshot().offer.confirmed,
    'Confirm new request separately'
  )
  desk.take()
  check(desk.snapshot().shown.spoken === medicine, 'Explicit swap')
  desk.back()
  check(
    desk.snapshot().shown === first && machine.view.at(-1).value[0][2] === 125,
    'Live instance remains intact'
  )
  desk.enter(unusual, true)
  check(
    desk.snapshot().stopReason === 'local' && desk.snapshot().shown === first,
    'Unsupported does not discard edits'
  )
  desk.close()

  let calls = 0,
    closed = 0
  const device = {
    async *generate() {
      calls++
      yield spec
    },
    close() {
      closed++
    },
  }
  const race = make(device)
  race.desk.enter(honey, true)
  const fast = race.desk.snapshot().shown
  check(fast.route === 'local' && fast.confirmed, 'Fast result before async generation')
  await race.next
  check(
    race.desk.snapshot().shown === fast && race.desk.snapshot().offer.route === 'device',
    'Keep the local design until an explicit action'
  )
  race.desk.take()
  check(race.desk.snapshot().shown.route === 'device', 'Explicit model switch')
  race.desk.close()
  check(closed === 1 && calls === 1, 'Release model')
  const ai = make(device)
  ai.desk.enter(unusual)
  await ai.ready
  const early = ai.desk.snapshot().shown
  check(early?.route === 'device' && !early.confirmed, 'Display a working provisional program')
  early.display.touch()
  early.display.machine.press('Award')
  ai.desk.enter(unusual, true)
  await ai.next
  check(
    ai.desk.snapshot().shown === early && early.confirmed && calls === 2,
    'No duplicate inference or remount on final transcript'
  )
  check(early.display.machine.view.at(-1).value === 3, 'Keep changes during speculation')
  ai.desk.close()

  const prefix = blocked(),
    release = blocked()
  const stream = make({
    close() {},
    async *generate() {
      yield spec
      prefix.complete()
      await release.wait
      yield { ...spec, source: spec.source + '\nshow Bonus = Total*2' }
    },
  })
  stream.desk.enter(unusual, true)
  await prefix.wait
  const draft = stream.desk.snapshot().shown
  draft.display.touch()
  draft.display.machine.press('Award')
  release.complete()
  await stream.next
  check(
    stream.desk.snapshot().shown === draft && !draft.confirmed && draft.dirty,
    'Incomplete edited copy remains a draft'
  )
  check(
    stream.desk.snapshot().offer.confirmed &&
      stream.desk.snapshot().offer.spec.source.endsWith('*2'),
    'Complete replacement available'
  )
  stream.desk.take()
  stream.desk.back()
  check(
    stream.desk.snapshot().shown === draft && draft.display.machine.view.at(-1).value === 3,
    'Edited draft survives switch'
  )
  stream.desk.close()

  const bad = make({
    close() {},
    async *generate() {
      yield spec
      throw new Error('truncated')
    },
  })
  bad.desk.enter(unusual, true)
  await bad.next
  check(
    !bad.desk.snapshot().shown && bad.desk.snapshot().stopReason === 'device',
    'Invalid tail retracts an untouched draft'
  )
  bad.desk.close()
  const stale = blocked(),
    cancelled = blocked(),
    started = blocked()
  const delayed = make({
    close() {},
    async *generate() {
      started.complete()
      await stale.wait
      yield spec
      cancelled.complete()
    },
  })
  delayed.desk.enter(unusual, true)
  await started.wait
  delayed.desk.switchDevice(null)
  delayed.desk.enter(honey, true)
  stale.complete()
  await Promise.resolve()
  await Promise.resolve()
  check(
    delayed.desk.snapshot().shown.route === 'local' && !delayed.desk.snapshot().offer,
    'Ignore late result after shutdown'
  )
  delayed.desk.close()
}
