import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  AudioLines,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react'
import decisions from './data/decisions.json'
import { names, fmt, tone, initialComparison } from './intent'
import { road, paint, positions, signalPositions } from './Scene'
import './decisionReplay.css'

const steps = [0, 1.35, 2.31, 3.66, 5.45, 7.1, 8.96, 11]
const duration = steps.at(-1)
const speeds = [1, 1.5, 2, 0.5, 0.75]
const lerp = (a, b, progress) => a + (b - a) * progress
function fade(t, start, end) {
  const x = Math.max(0, Math.min(1, (t - start) / (end - start)))
  return x * x * (3 - 2 * x)
}
function reveal(opacity, rise = 10) {
  return { opacity, transform: `translateY(${rise * (1 - opacity)}px)` }
}
function action(delta) {
  if (!delta) return '保持'
  return (delta < 0 ? '缩短 ' : '延长 ') + Math.abs(delta) + ' 秒'
}
function percent(value) {
  return (value * 100).toFixed(value < 0.001 ? 3 : 2) + '%'
}
function winner(options, field) {
  return options.reduce((a, b) => (a[field] > b[field] ? a : b))
}

// Keep the observed state still while comparing counterfactuals. Only the applied
// signal plan has a recorded trajectory, sampled every half second.
function Junction({ clip, paths, point, delta, t }) {
  const canvas = useRef(null)
  const [size, setSize] = useState(null)
  const frames = useMemo(() => clip.frames.map(([s, dots]) => [s, positions(dots)]), [clip])
  const focus = (point.t - clip.start) * 2
  const cursor = focus * fade(t, 0.3, 1.65) + 21 * fade(t, 8.49, duration)
  const shift = fade(t, 8.04, 8.9)
  useLayoutEffect(() => {
    const el = canvas.current
    const resize = () => {
      const ratio = Math.min(3, window.devicePixelRatio || 1)
      const bg = document.createElement('canvas')
      bg.width = el.width = Math.round(el.clientWidth * ratio)
      bg.height = el.height = Math.round(el.clientHeight * ratio)
      const scale = Math.max(el.width / 161, el.height / 131)
      const ctx = bg.getContext('2d')
      ctx.translate(el.width / 2, el.height / 2)
      ctx.scale(scale, -scale)
      road(ctx, paths)
      setSize({ bg, scale })
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    return () => observer.disconnect()
  }, [paths])
  useLayoutEffect(() => {
    if (size) paint(canvas.current.getContext('2d'), frames, cursor, size.bg, size.scale)
  }, [frames, cursor, size])

  const scan = fade(t, 0.62, 1.96)
  return (
    <div className="dr-map">
      <canvas ref={canvas} aria-label="已执行配时的 SUMO 轨迹" />
      <i className="dr-scan" style={{ opacity: 1 - scan, transform: 'scale(' + scan + ')' }} />
      <div className="dr-place">
        <MapPin size={16} />
        公常路 × 光侨路
        <time>T + {(clip.start + Math.floor(cursor) / 2).toFixed(1)} s</time>
      </div>
      {size &&
        [point.arm, point.other].map((arm, i) => {
          const [x, y] = signalPositions[arm]
          const seconds = i ? point.nextGreen : point.green
          const change = i ? -delta : delta
          const left = x < 0 ? 22 : 78
          const top = y > 0 ? 24 : 76
          return (
            <div
              key={arm}
              className={'dr-arm ' + (i ? 'dr-next' : '')}
              style={{ opacity: fade(t, 0.75 + 0.1 * i, 1.25 + 0.1 * i) }}
            >
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <line
                  x1={left}
                  y1={top}
                  x2={50 + (100 * x * size.scale) / size.bg.width}
                  y2={50 - (100 * y * size.scale) / size.bg.height}
                  stroke="currentColor"
                  strokeWidth=".25"
                />
              </svg>
              <b style={{ left: left + '%', top: top + '%' }}>
                {names[arm]}进口　{seconds + (shift >= 0.5 ? change : 0)} s
                {change !== 0 && (
                  <small style={{ opacity: shift, [top < 50 ? 'top' : 'bottom']: '115%' }}>
                    {change > 0 ? '+' : ''}
                    {change} 秒
                  </small>
                )}
              </b>
            </div>
          )
        })}
      <div className="dr-legend">
        SUMO 轨迹 <span>车辆</span>
        <span>行人</span>
      </div>
    </div>
  )
}

function Trial({ value, baseline }) {
  return (
    <span className={tone(value)}>
      {baseline ? '基准' : (value > 0 ? '+' : '') + value + ' 秒'}
    </span>
  )
}

// The pulse follows the same cubic curve as its branch, also when scrubbing backwards.
function Branch({ index, count, draw, elapsed, highlight, changed, scoring }) {
  const y = ((index + 0.5) * 100) / count
  const u = draw < 1 ? draw : (elapsed * 0.82) % 1
  const x = 3 * (1 - u) ** 2 * u * 0.55 + 3 * (1 - u) * u * u * 0.3 + u ** 3
  const top = lerp(50, y, u * u * (3 - 2 * u))
  const color = highlight && changed ? '#159b7d' : '#878ce3'
  return (
    <div
      className="dr-branch"
      aria-hidden="true"
      style={{ color, opacity: draw * (highlight ? 1 : 1 - 0.65 * scoring) }}
    >
      <svg
        viewBox="0 0 60 100"
        preserveAspectRatio="none"
        style={{ clipPath: 'inset(0 ' + (1 - draw) * 100 + '% 0 0)' }}
      >
        <path d={`M0 50 C33 50 18 ${y} 60 ${y}`} stroke="currentColor" />
      </svg>
      <i style={{ left: x * 100 + '%', top: top + '%' }} />
    </div>
  )
}

function Options({ point, t, preference, selected }) {
  const { options, probes, green, arm } = point
  const scoring = fade(t, 4.27, 4.72)
  const hide = fade(t, 7.45, 7.89)
  const base = winner(options, 'base')
  const groups = probes.map((side) =>
    options.filter((o) => (side === 'S' ? o.delta < 0 : o.delta > 0)),
  )
  const order = [options.find((o) => !o.delta), ...groups.flat()]
  return (
    <div className="dr-chart" style={{ opacity: fade(t, 0.72, 1.04) * (1 - hide) }}>
      <div className="dr-columns">
        <span>{names[arm]}进口绿灯</span>
        {scoring < 0.5 ? (
          <>
            <span>行人等待</span>
            <span>车辆等待</span>
          </>
        ) : (
          <span>模型选择概率</span>
        )}
      </div>
      <div className="dr-rows">
        {order.map((option, i) => {
          const { delta } = option
          const prob = lerp(option.base, option.probability, preference)
          const delay =
            i === 0
              ? 0.94
              : i <= groups[0].length
                ? 1.66 + 0.18 * (i - 1)
                : 2.42 + 0.18 * (i - 1 - groups[0].length)
          const open = fade(t, delay, delay + 0.38)
          const draw = fade(t, delay - 0.3, delay + 0.12)
          const highlight =
            scoring > 0.5 && (preference > 0.5 ? option === selected : option === base)
          return (
            <React.Fragment key={delta}>
              <Branch
                index={i}
                count={order.length}
                draw={draw}
                elapsed={t - delay}
                highlight={highlight}
                changed={preference > 0.5}
                scoring={scoring}
              />
              <div
                className="dr-option"
                data-highlight={highlight ? (preference > 0.5 ? 'picked' : 'base') : undefined}
                style={{
                  opacity: open * (option === selected ? 1 : 1 - 0.87 * fade(t, 7.29, 7.66)),
                  transform: `translate(${(open - 1) * 14}px, ${option === selected ? -23 * hide : 0}px)`,
                }}
              >
                <b>
                  {green + delta} 秒 <small>{action(delta)}</small>
                </b>
                {scoring < 0.5 ? (
                  <div
                    className="dr-waits"
                    style={{ opacity: fade(t, delay + 0.1, delay + 0.48) * (1 - 2 * scoring) }}
                  >
                    <Trial value={option.walk} baseline={!delta} />
                    <Trial value={option.car} baseline={!delta} />
                  </div>
                ) : (
                  <div className="dr-scores" style={{ opacity: 2 * scoring - 1 }}>
                    <div>
                      <i style={{ width: 100 * prob * fade(t, 4.5, 5.24) + '%' }} />
                    </div>
                    <strong>{percent(prob)}</strong>
                  </div>
                )}
              </div>
            </React.Fragment>
          )
        })}
      </div>
    </div>
  )
}

function Outcome({ point, selected, result, comparison, t }) {
  const { green, nextGreen, arm, other } = point
  const shift = fade(t, 8.13, 8.93)
  const { delta } = selected
  const split = (green + delta * shift) / (green + nextGreen)
  return (
    <div className="dr-outcome" style={reveal(fade(t, 7.72, 8.15))}>
      <div className="dr-choice">
        <CheckCircle2 size={18} />
        已选中「{action(delta)}」 · 选择概率 {percent(selected.probability)}
      </div>
      <div className="dr-timing">
        {[green, nextGreen].map((seconds, i) => (
          <div key={i}>
            {seconds}
            <small>秒</small>
            <ArrowRight size={18} />
            <strong style={reveal(shift)}>
              {seconds + (i ? -delta : delta)}
              <small>秒</small>
            </strong>
          </div>
        ))}
      </div>
      <div className="dr-split">
        <i style={{ width: split * 100 + '%' }} />
      </div>
      <div className="dr-phases">
        <span>{names[arm]}进口 · 本阶段</span>
        <span>{names[other]}进口 · 下一阶段</span>
      </div>
      <div style={reveal(fade(t, 9, 9.54))}>
        <div className="dr-summary">
          {['walk', 'car'].map((field, i) => (
            <div key={field}>
              <small>{i ? '车辆平均等待' : '主横道段均等待'}</small>
              {fmt(comparison[field])} →{' '}
              <strong className={tone(result[field] - comparison[field])}>
                {fmt(result[field])} 秒
              </strong>
            </div>
          ))}
        </div>
        <div className="dr-note">
          整场对比{comparison.label || '路口原始配时'} · {result.decisions} 次决策，{result.trials}{' '}
          次试算
        </div>
      </div>
    </div>
  )
}

function chapter(point, result, t, selected, balanced) {
  const { arm, other, options, horizon, probes } = point
  const base = winner(options, 'base')
  const probe = probes[t < 2.38 ? 0 : 1]
  if (t < 1.55)
    return [
      '路况观测',
      '读取路口信号',
      `当前${names[arm]}进口放行，下一阶段轮到${names[other]}进口。`,
    ]
  if (t < 4.38)
    return [
      'SUMO 试算 · ' + (t >= 3.28 ? '与原时长对比' : probe === 'S' ? 'S 缩短绿灯' : 'L 延长绿灯'),
      '对比 ' + options.length + ' 种绿灯时长',
      `向后试算 ${horizon} 秒，负数表示累计等待减少。`,
    ]
  if (t < 5.89 || (balanced && t < 7.56))
    return [
      '14B 决策 · 未加入偏好',
      'AI 自主配时倾向' + action(base.delta),
      '条形长度代表模型选择概率。',
    ]
  if (t < 7.56)
    return [
      '14B 决策 · ' + result.label,
      '模型改选' + action(selected.delta),
      '路况与试算结果相同，加入偏好后选择发生变化。',
    ]
  return [
    '配时执行 · 第 ' + point.t + ' 秒的决策',
    selected.delta
      ? `把 ${Math.abs(selected.delta)} 秒绿灯给${names[selected.delta < 0 ? other : arm]}进口`
      : '本轮保持原定时长',
    '',
  ]
}

export default function DecisionReplay({ turn, data, suspended, onFinish }) {
  const { id, question, result } = turn
  const point = decisions[id]
  const balanced = id === 'balanced'
  const selected = winner(point.options, 'probability')
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const t = reduced ? steps.findLast((s) => s <= time) : time
  const preference = balanced ? 0 : fade(t, 5.93, 6.77)
  const [mode, title, note] = chapter(point, result, t, selected, balanced)
  const [lead, ...rest] = question.split('，')
  const comparison = {
    original: data.original,
    balanced: data.cases.balanced,
    last: turn.previous,
  }[initialComparison(turn, data)]

  useEffect(() => {
    if (!playing || suspended) return
    let last = performance.now(),
      frame
    function tick(now) {
      const elapsed = Math.max(0, Math.min(100, now - last)) / 1000
      last = now
      setTime((prev) => Math.min(duration, prev + elapsed * speed))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, speed, suspended])
  useEffect(() => {
    if (playing && time >= duration) onFinish()
  }, [time, playing, onFinish])
  function seek(target) {
    setPlaying(false)
    setTime(target)
  }
  function replay() {
    setTime(0)
    setPlaying(true)
  }
  return (
    <section className="report dr" aria-label="仿真决策回放">
      <div className="query">
        <span>
          <mark
            style={{
              backgroundColor: `rgba(177,171,251,${balanced ? 0 : 0.68 * fade(t, 5.62, 6.08) * (1 - fade(t, 7.45, 8.2))})`,
            }}
          >
            {lead}
          </mark>
          {rest.length ? '，' + rest.join('，') : ''}
        </span>
      </div>
      <div className="dr-body" style={reveal(fade(t, 0.39, 0.88), 18)}>
        <Junction
          clip={result.clip}
          paths={data.paths}
          point={point}
          delta={selected.delta}
          t={t}
        />
        <div className="dr-content">
          <div className="dr-kicker">
            <AudioLines size={17} />
            仿真回放　·　{mode}
          </div>
          <h2 key={title} aria-live="polite">
            {title}
          </h2>
          {t < 7.89 && <Options point={point} t={t} preference={preference} selected={selected} />}
          {t >= 7.72 && (
            <Outcome
              point={point}
              selected={selected}
              result={result}
              comparison={comparison}
              t={t}
            />
          )}
          <div className="dr-note">{note}</div>
        </div>
      </div>
      <div className="dr-controls" role="group" aria-label="决策回放控制">
        <button
          className="dr-play"
          aria-label={playing ? '暂停' : '播放'}
          onClick={() => (time >= duration ? replay() : setPlaying(!playing))}
        >
          {playing ? <Pause size={17} /> : <Play size={17} />}
        </button>
        <button
          aria-label="上一步"
          disabled={!time}
          onClick={() => seek(steps.findLast((s) => s < time - 0.02) ?? 0)}
        >
          <ChevronLeft size={19} />
        </button>
        <button
          aria-label="下一步"
          disabled={time >= duration}
          onClick={() => seek(steps.find((s) => s > time + 0.02) ?? duration)}
        >
          <ChevronRight size={19} />
        </button>
        <input
          type="range"
          aria-label="决策回放进度"
          value={time}
          max={duration}
          step=".01"
          onChange={(e) => seek(+e.target.value)}
        />
        <time>
          {time.toFixed(1)} / {duration} s
        </time>
        <button
          className="dr-speed"
          title="调整回放速度"
          onClick={() => setSpeed(speeds[(speeds.indexOf(speed) + 1) % speeds.length])}
        >
          {speed}×
        </button>
        <button aria-label="重播" onClick={replay}>
          <RotateCcw size={17} />
        </button>
        <button className="dr-skip" onClick={onFinish}>
          查看结果
          <ArrowRight size={15} />
        </button>
      </div>
    </section>
  )
}
