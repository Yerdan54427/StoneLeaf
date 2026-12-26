import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { initialComparison } from '../src/intent.js'

const read = (name) =>
  JSON.parse(readFileSync(new URL('../src/data/' + name + '.json', import.meta.url)))
const data = read('classroom')
const decisions = read('decisions')

test('each offline animation matches its recorded decision and trajectory', () => {
  assert.deepEqual(Object.keys(decisions).sort(), Object.keys(data.cases).sort())
  for (const [id, result] of Object.entries(data.cases)) {
    const point = decisions[id]
    assert.equal(point.t, result.clip.start + 5)
    assert.equal(point.options[0].delta, 0)
    assert.equal(point.options[0].car, 0)
    assert.equal(point.options[0].walk, 0)
    for (const key of ['base', 'probability']) {
      const sum = point.options.reduce((acc, option) => acc + option[key], 0)
      assert.ok(Math.abs(sum - 1) < 0.00001)
      const best = point.options.reduce((a, b) => (a[key] > b[key] ? a : b))
      assert.equal(best.delta, result.first?.[key === 'base' ? 'before' : 'after'] ?? 0)
    }
    if (id === 'balanced') {
      assert.ok(point.options.every((o) => o.base === o.probability))
      continue
    }
    for (const key of ['t', 'arm', 'other', 'green', 'nextGreen', 'horizon']) {
      assert.equal(point[key], result.first[key])
    }
    assert.equal(point.options.length, result.first.options)
    assert.deepEqual(point.probes, result.first.calls.slice(0, -1))
  }
})

test('opening animation and resulting report default to the same comparison', () => {
  const { balanced, people, cars } = data.cases
  assert.equal(initialComparison({ id: 'balanced', result: balanced }, data), 'original')
  assert.equal(initialComparison({ id: 'people', result: people }, data), 'balanced')
  assert.equal(initialComparison({ id: 'people', result: people, previous: cars }, data), 'last')
})
