import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { cyclePrompt, interpret, scope } from '../src/intent.js'

const scene = JSON.parse(readFileSync(new URL('../src/data/classroom.json', import.meta.url)))
const { balanced, people, north, south } = scene.cases

test('both arrows cycle through the empty input and all 11 demo prompts', () => {
  const goals = ['', ...Object.values(scene.cases).map((item) => item.goal)]
  assert.equal(new Set(goals).size, 12)
  assert.equal(cyclePrompt(goals, '', 'ArrowDown'), balanced.goal)
  assert.equal(cyclePrompt(goals, '', 'ArrowUp'), scene.cases.ns.goal)
  for (let i = 0; i < goals.length; i++) {
    const next = goals[(i + 1) % goals.length]
    assert.equal(cyclePrompt(goals, goals[i], 'ArrowDown'), next)
    assert.equal(cyclePrompt(goals, next, 'ArrowUp'), goals[i])
  }
  assert.equal(cyclePrompt(goals, '自定义问题', 'ArrowDown'), undefined)
  assert.equal(cyclePrompt(goals, people.goal, 'ArrowLeft'), undefined)
})

test('all 11 original instructions map to their own verified simulation', () => {
  assert.equal(Object.keys(scene.cases).length, 11)
  for (const [id, item] of Object.entries(scene.cases)) {
    assert.equal(interpret(item.goal).key, id, item.goal)
    assert.equal(item.clip.frames.length, 72)
    assert.equal(
      Object.values(item.arms).reduce((n, arm) => n + arm.n, 0),
      scene.vehicles,
    )
  }
})

test('follow-ups retain the current result, including an unseen live result', () => {
  assert.equal(interpret('放学了，先让小朋友过街，车也别等太久').key, 'people')
  assert.equal(interpret('再强一点', 'people').key, 'island')
  assert.equal(interpret('适当放缓', 'traffic').key, 'cars')
  assert.deepEqual(interpret('为什么这么调的？', 'custom'), {
    key: 'custom',
    view: 'detail',
    reuse: true,
  })
  assert.equal(interpret('车辆会受影响吗？', 'people').reuse, true)
  assert.equal(interpret('恢复默认配时', 'north').key, 'balanced')
  assert.equal(interpret('恢复 AI 自主配时', 'north').key, 'balanced')
})

test('the first decision transfers two seconds and the observed clips switch accordingly', () => {
  const f = people.first
  assert.deepEqual(
    [f.t, f.arm, f.other, f.green, f.nextGreen, f.before, f.after],
    [381, 'S', 'N', 26, 32, 0, -2],
  )
  assert.equal(people.clip.start, balanced.clip.start)
  const green = (s) => s.clip.frames.findIndex(([a]) => a === 'NG') / 2
  assert.equal(green(balanced) - green(people), 2)
  assert.equal((balanced.walk - people.walk).toFixed(2), '2.14')
  assert.equal((people.car - balanced.car).toFixed(2), '0.25')
})

test('direction means inbound origin and does not imply automatic improvement', () => {
  assert.equal(scope[interpret('北面车流量偏大，请优先北边的车').key], 'N')
  assert.equal(scope[interpret('南边有点堵').key], 'S')
  assert.equal(scope[interpret('照顾南北双向').key], 'NS')
  assert.ok(north.arms.N.wait < balanced.arms.N.wait)
  assert.ok(south.arms.S.wait < balanced.arms.S.wait)
  assert.ok(scene.cases.west.arms.W.wait > balanced.arms.W.wait)
})

test('unsupported inputs cannot silently substitute a positive result', () => {
  for (const q of ['取消黄灯', '所有方向全部绿灯', '早晚高峰对比', '周五怎么办']) {
    assert.ok(interpret(q).blocked)
  }
  for (const q of ['不要优先行人', '往北开的车', '天气如何', '']) assert.ok(interpret(q).error)
})
