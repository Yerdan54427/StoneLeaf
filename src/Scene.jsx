import React, { useEffect, useRef, useState } from 'react'
import { Pause, Play, Maximize2, X } from 'lucide-react'
import { names } from './intent'

const signalColor = { G: '#52ecc1', g: '#52ecc1', y: '#ffce72', r: '#ff887d' }
const signalName = { G: '绿灯', g: '绿灯', y: '黄灯', r: '全红' }
export const signalPositions = { E: [21, 11], W: [-18, -8], S: [8, -21], N: [-6.5, 27] }
const sides = { E: [0, 17], W: [0, 15], N: [11, 0], S: [13, 0] }

export function road(ctx, paths) {
  ctx.fillStyle = '#19233d'
  ctx.fillRect(-200, -130, 400, 260)
  ctx.fillStyle = '#263451'
  for (let i = -105; i < 110; i += 6) for (let j = -78; j < 78; j += 6) ctx.fillRect(i, j, 0.25, 0.25)
  ctx.fillStyle = '#303f5e'
  ctx.fillRect(-18, -22, 39, 49)
  function stroke(pts, color, width, dash = []) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.setLineDash(dash)
    ctx.beginPath()
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.stroke()
  }
  for (const [kind, width, pts] of paths) {
    if (kind === 'cross') continue
    stroke(pts, kind === 'walk' ? '#53617a' : '#354564', width + 0.04)
  }
  for (const [kind, width, pts] of paths) {
    if (kind === 'cross') stroke(pts, '#9caeca', width, [0.5, 0.66])
    if (kind === 'road' && pts.length === 2) {
      const [x, y] = pts[0],
        [x1, y1] = pts[1]
      const horizontal = Math.abs(x - x1) > Math.abs(y - y1)
      const u = horizontal ? 0 : width / 2,
        v = horizontal ? width / 2 : 0
      stroke(
        [
          [x + u, y + v],
          [x1 + u, y1 + v],
        ],
        '#75829a',
        0.16,
        [2.1, 1.9],
      )
    }
  }
  ctx.setLineDash([])
}

export function positions(dots) {
  const map = new Map()
  for (let i = 0; i < dots.length; i += 5) map.set(dots[i], dots.slice(i + 1, i + 5))
  return map
}

export function paint(ctx, frames, cursor, background, scale) {
  ctx.resetTransform()
  ctx.drawImage(background, 0, 0)
  ctx.translate(ctx.canvas.width / 2, ctx.canvas.height / 2)
  ctx.scale(scale, -scale)
  const idx = Math.floor(cursor),
    k = cursor - idx
  const [signal, items] = frames[idx],
    next = frames[Math.min(idx + 1, frames.length - 1)][1]
  for (const [arm, [x, y]] of Object.entries(signalPositions)) {
    const [w, h] = sides[arm],
      color = arm === signal[0] ? signalColor[signal[1]] : '#ff857b'
    ctx.save()
    ctx.shadowColor = ctx.strokeStyle = color
    ctx.shadowBlur = scale * 1.55
    ctx.lineCap = 'round'
    ctx.lineWidth = 0.82
    ctx.beginPath()
    ctx.moveTo(x - w / 2, y - h / 2)
    ctx.lineTo(x + w / 2, y + h / 2)
    ctx.stroke()
    ctx.restore()
  }
  for (const [id, a] of items) {
    const b = next.get(id) || a,
      kind = a[3]
    ctx.save()
    ctx.translate((a[0] + k * (b[0] - a[0])) / 10, (a[1] + k * (b[1] - a[1])) / 10)
    if (!kind) {
      ctx.fillStyle = '#ffcb70'
      ctx.strokeStyle = '#5d451f'
      ctx.lineWidth = 0.28
      ctx.beginPath()
      ctx.arc(0, 0, 1, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    } else {
      ctx.rotate((-(a[2] + k * (((b[2] - a[2] + 540) % 360) - 180)) * Math.PI) / 180)
      const length = kind === 2 ? 7.5 : 4.6
      ctx.fillStyle = ['#b3c6fb', '#e6ecff', '#8faff7', '#d7e1fa'][id % 4]
      ctx.beginPath()
      ctx.roundRect(-1, -length, 2, length, 0.55)
      ctx.fill()
      ctx.fillStyle = '#536fa9'
      ctx.fillRect(-0.8, -2.75, 1.6, 1.45)
      ctx.fillStyle = '#ff9b8d'
      ctx.fillRect(-0.87, 0.12 - length, 0.45, 0.26)
      ctx.fillRect(0.44, 0.12 - length, 0.45, 0.26)
    }
    ctx.restore()
  }
}

export default function Scene({ clip, paths }) {
  const canvas = useRef(null)
  const clock = useRef(0)
  const player = useRef(null)
  const [tick, setTick] = useState(0)
  const [playing, setPlaying] = useState(!matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [large, setLarge] = useState(false)
  const [speed, setSpeed] = useState(2)
  useEffect(() => {
    const el = canvas.current,
      ctx = el.getContext('2d')
    const frames = clip.frames.map(([s, a]) => [s, positions(a)])
    const background = document.createElement('canvas')
    let scale,
      raf,
      prev = 0
    function draw() {
      paint(ctx, frames, clock.current, background, scale)
      setTick(Math.floor(clock.current))
    }
    function resize() {
      const px = Math.max(1, Math.min(devicePixelRatio, 2))
      el.width = background.width = Math.round(el.clientWidth * px)
      el.height = background.height = Math.round(el.clientHeight * px)
      scale = Math.max(0.1, el.width / 178, el.height / 134)
      const c = background.getContext('2d')
      c.translate(el.width / 2, el.height / 2)
      c.scale(scale, -scale)
      road(c, paths)
      draw()
    }
    function animate(time) {
      if (prev)
        clock.current = (clock.current + (Math.min(100, time - prev) * speed) / 500) % frames.length
      prev = time
      draw()
      raf = requestAnimationFrame(animate)
    }
    player.current = draw
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    if (playing) raf = requestAnimationFrame(animate)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [clip, paths, playing, speed])
  useEffect(() => {
    function close(e) {
      if (e.key === 'Escape') setLarge(false)
    }
    if (large) window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [large])
  const [phase] = clip.frames[tick]
  return (
    <div className={'scene' + (large ? ' big' : '')}>
      <div className="viewport">
        <canvas ref={canvas} aria-label="SUMO 人车轨迹回放，画面上方为北侧" />
        <div className="map-badges">
          <span>
            <i style={{ background: signalColor[phase[1]] }} />
            {phase[1] !== 'r' && names[phase[0]] + '进口'}
            {signalName[phase[1]]}
          </span>
          <button title={large ? '收起回放' : '放大回放'} onClick={() => setLarge(!large)}>
            {large ? <X size={16} /> : <Maximize2 size={15} />}
          </button>
        </div>
        <div className="compass" aria-hidden>
          ↑ 北
        </div>
        <div className="legend">
          <i />
          车辆
          <i />
          行人
        </div>
      </div>
      <div className="transport">
        <button onClick={() => setPlaying(!playing)} title={playing ? '暂停' : '播放'}>
          {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
        </button>
        <span>{(clip.start + tick / 2).toFixed(1)} s</span>
        <input
          type="range"
          min="0"
          max={clip.frames.length - 1}
          step="1"
          value={tick}
          aria-label="选择仿真时刻"
          aria-valuetext={String(clip.start + tick / 2) + ' 秒'}
          onChange={(e) => {
            setPlaying(false)
            clock.current = Number(e.target.value)
            player.current()
          }}
        />
        <button onClick={() => setSpeed(speed === 4 ? 1 : speed * 2)} title="切换倍速">
          {speed}×
        </button>
      </div>
    </div>
  )
}
