import React, { useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ChartNoAxesColumn,
  CircleHelp,
  Footprints,
  CarFront,
  Timer,
  Play,
} from 'lucide-react'
import Scene from './Scene'
import { names, scope, fmt, tone, change, initialComparison } from './intent'

function Metrics({ result, baseline }) {
  return (
    <div className="metrics">
      {[
        ['walk', '主横道段均等待', Footprints],
        ['car', '车辆平均等待', CarFront],
        ['island', '段均岛上停等', Timer],
      ].map(([k, label, Icon]) => {
        const d = result[k] - baseline[k]
        return (
          <div className="measure" key={k}>
            <label>
              <Icon size={15} />
              {label}
            </label>
            <strong>
              {fmt(result[k])}
              <small>秒</small>
            </strong>
            <div className={'difference ' + tone(d)}>{change(d)}</div>
            <small>对照 {fmt(baseline[k])} 秒</small>
          </div>
        )
      })}
    </div>
  )
}

function Arms({ result, baseline, id }) {
  const max = Math.max(...Object.values(result.arms).map((a) => a.n))
  return (
    <div className="arms">
      <div className="arm-line arm-head">
        <span>来车方向</span>
        <span>车辆数</span>
        <span>车均等待</span>
        <span>变化</span>
      </div>
      {Object.entries(result.arms).map(([k, a]) => {
        const d = a.wait - baseline.arms[k].wait
        return (
          <div key={k} className={'arm-line' + (scope[id]?.includes(k) ? ' selected' : '')}>
            <b>{names[k]}进口</b>
            <div className="volume">
              <span>
                <i style={{ width: (a.n / max) * 100 + '%' }} />
              </span>
              {a.n} 辆
            </div>
            <span>{fmt(a.wait)} 秒</span>
            <span className={tone(d)}>
              {Math.abs(d) < 0.005 ? '持平' : (d > 0 ? '+' : '') + fmt(d) + ' 秒'}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function Light({ arm, before, after }) {
  return (
    <div className="light-row">
      <span>{names[arm]}进口</span>
      <span className="green-bar">
        <i style={{ width: Math.min(100, (after / 56) * 100) + '%' }} />
      </span>
      <b>{before} s</b>
      <ArrowRight size={14} />
      <strong>{after} s</strong>
    </div>
  )
}

function Decision({ result }) {
  const f = result.first
  if (!f)
    return (
      <div className="decision">
        <h3>{result.affected ? '与 AI 自主配时一致' : 'AI 自主配时'}</h3>
        <p>
          本场有 {result.decisions} 个决策点。模型调整了 {result.motor} 次车辆配时，增加了{' '}
          {result.walks} 次行人放行。本段展示第 381 秒附近的路口。
        </p>
      </div>
    )
  return (
    <div className="decision">
      <h3>
        首次改灯 <span>第 {f.t} 秒 · 相对 AI 自主配时</span>
      </h3>
      {f.other ? (
        <>
          <Light arm={f.arm} before={f.green + f.before} after={f.green + f.after} />
          <Light arm={f.other} before={f.nextGreen - f.before} after={f.nextGreen - f.after} />
        </>
      ) : (
        <p>
          安全岛额外放行从 {f.before} 秒调到 {f.after} 秒。
        </p>
      )}
      <p>
        当时有 {f.queue} 辆车排队。模型查看后续 {f.horizon} 秒的试算，从 {f.options}{' '}
        个合法动作中选定这次调整。
      </p>
    </div>
  )
}

function Explanation({ result }) {
  const f = result.first
  return (
    <div className="explanation">
      <div>
        <b>01　读取路口</b>
        <p>
          {f
            ? '第 ' + f.t + ' 秒，观测到 ' + f.queue + ' 辆排队车辆。'
            : '读取当前相位、车队、行人位置和等待情况。'}
          决策只使用当时的观测。
        </p>
      </div>
      <div>
        <b>02　请求试算</b>
        <p>
          {f && f.calls.length > 1
            ? f.calls
                .slice(0, -1)
                .map((k) => ({ S: '试算缩短', L: '试算延长', P: '试算过街' })[k] || k)
                .join(' → ') + '。'
            : '14B 选择是否调用工具。'}
          保留黄灯、全红及过街约束，全程共试算 {result.trials} 个候选。
        </p>
      </div>
      <div>
        <b>03　提交动作</b>
        <p>
          共 {result.decisions} 次决策，{result.calls} 条指令。
          {result.affected ? '其中 ' + result.affected + ' 次选择参考了偏好。' : '未附加用户偏好。'}
          指标反映全程变化。
        </p>
      </div>
    </div>
  )
}

function describe(result, baseline, id, tab) {
  if (tab === 'arms') {
    const items = Object.entries(result.arms)
    if (scope[id])
      return (
        [...scope[id]]
          .map((k) => names[k] + '进口的车平均' + change(result.arms[k].wait - baseline.arms[k].wait))
          .join('，') + '。'
      )
    const [a, n] = items.sort((a, b) => b[1].n - a[1].n)[0]
    const [b, w] = items.sort((a, b) => b[1].wait - a[1].wait)[0]
    return (
      names[a] +
      '进口来车最多，共 ' +
      n.n +
      ' 辆。' +
      names[b] +
      '进口等得最久，平均 ' +
      fmt(w.wait) +
      ' 秒。'
    )
  }
  if (tab === 'detail') return '先看排队和行人位置，再试算可选配时，最后由 14B 提交合法动作。'
  const d = result.stops - baseline.stops
  return (
    '主横道每段' +
    change(result.walk - baseline.walk) +
    '，车辆平均' +
    change(result.car - baseline.car) +
    '。岛上二次停等' +
    (d === 0 ? '次数持平。' : (d < 0 ? '减少 ' : '增加 ') + Math.abs(d) + ' 段。')
  )
}

export default function Report({ turn, data, onAsk, onInfo, onReplay }) {
  const { result, previous, id, active, live, question } = turn
  const [tab, setTab] = useState(turn.view || (scope[id] ? 'arms' : 'summary'))
  const [mode, setMode] = useState(initialComparison(turn, data))
  const comparisons = { original: '路口原始配时', balanced: data.cases.balanced.label }
  if (previous && previous !== data.cases.balanced && previous !== result) comparisons.last = '上一轮'
  const baseline = { original: data.original, balanced: data.cases.balanced, last: previous }[mode]
  const next =
    active === 'people'
      ? ['再强一点', '北边来车先走', '车辆会受影响吗？']
      : ['让行人少等一点', '哪边的车最多？', '具体怎么调的？']
  return (
    <section className="report" aria-label="配时结果">
      <div className="query">
        <span>{question}</span>
      </div>
      <div className="answer-title">
        <div>
          <h2>{result.label}</h2>
          {onReplay ? (
            <button className="mode-pill" onClick={onReplay} title="重播决策过程">
              <Play size={12} fill="currentColor" /> 14B 仿真回放
            </button>
          ) : (
            <span className="mode-pill">{live ? '14B 新试算' : '14B 仿真回放'}</span>
          )}
        </div>
        <button className="method" onClick={onInfo}>
          <CircleHelp size={15} />
          数据口径
        </button>
      </div>
      <p className="response" aria-live="polite">
        {describe(result, baseline, id, tab)}
      </p>
      <div className="evidence">
        <div className="replay">
          <Scene clip={result.clip} paths={data.paths} />
          <div className="map-caption">
            <span>SUMO · 36 秒轨迹</span>
            <span>按仿真时钟回放</span>
          </div>
        </div>
        <div className="readout">
          <div className="view-line">
            <div className="tabs" role="group" aria-label="查看分析">
              {Object.entries({ summary: '人车等待', arms: '四个进口', detail: '决策过程' }).map(
                ([k, label]) => (
                  <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>
                    {label}
                  </button>
                ),
              )}
            </div>
            <label className="compare">
              对比
              <select aria-label="对照方案" value={mode} onChange={(e) => setMode(e.target.value)}>
                {Object.entries(comparisons).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {tab === 'arms' ? (
            <Arms result={result} baseline={baseline} id={id} />
          ) : tab === 'detail' ? (
            <Explanation result={result} />
          ) : (
            <Metrics result={result} baseline={baseline} />
          )}
          <Decision result={result} />
        </div>
      </div>
      <div className="footnote">
        <span>
          <ChartNoAxesColumn size={14} /> {data.vehicles.toLocaleString('zh-CN')} 辆车 · {data.people}{' '}
          人 · {data.legs} 个主横道步行段
        </span>
        <span>
          碰撞 {result.collision} 次 · 行人卡滞 {result.jam} 次
        </span>
      </div>
      <p className="source-note">
        {live ? '本次提交' : '匹配的回放原句'}「{result.goal}」
      </p>
      <div className="follow">
        {next.map((q) => (
          <button key={q} onClick={() => onAsk(q)}>
            {q}
            <ArrowUpRight size={14} />
          </button>
        ))}
        {id !== 'balanced' && <button onClick={() => onAsk(data.cases.balanced.goal)}>{data.cases.balanced.goal}</button>}
      </div>
    </section>
  )
}
