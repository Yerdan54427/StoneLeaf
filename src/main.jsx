import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { gsap } from 'gsap'
import {
  ArrowRight,
  ArrowLeft,
  Play,
  MapPin,
  LoaderCircle,
  ChevronDown,
  RotateCcw,
  ChartNoAxesCombined,
  Lightbulb,
  Mic,
  Paperclip,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import './style.css'
import Sidebar from './Sidebar'

import data from './data/classroom.json'
import { interpret } from './intent'
import Report from './Report'
import './demo.css'

const prompts = [
  '晚高峰行人等得太久了，先让人走，车也别堵太久。',
  '北边来的车排得有点长，能先让它们走吗？',
  '怎样让行人尽量一次过完马路？',
  '哪个方向的车流量更大？',
]
const tour = [
  [
    '默认配时下，大家要等多久？',
    'summary',
    'original',
    '先看自主配时',
    '同样的 2,184 辆车、359 名行人，与调查原配时做对照。',
  ],
  [
    '行人优先一点，车也别等太久。',
    'summary',
    'balanced',
    '说出你的偏好',
    '主横道每段再少等 2.14 秒，车辆平均多等 0.25 秒。',
  ],
  [
    '刚才具体怎么调的？',
    'detail',
    'balanced',
    '核对第一次改灯',
    '第 381 秒，南进口绿灯缩短 2 秒，下一阶段北进口延长 2 秒。',
  ],
  [
    '北边过来的车排队很长，优先让它们走。',
    'arms',
    'balanced',
    '换一个方向',
    '北进口车均等待比默认少 0.34 秒，其他进口的变化也能同时看到。',
  ],
  [
    '恢复默认配时',
    'summary',
    'original',
    '回到默认方案',
    '所有样本均来自 SUMO 仿真。你可以退出演示，输入自己的问题。',
  ],
]
const smallScreen = matchMedia('(max-width: 960px)')

function Dialog({ title, close, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-labelledby="dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <article>
        <div className="section-top">
          <h2 id="dialog-title">{title}</h2>
          <button aria-label="关闭" onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </article>
    </dialog>
  )
}

function App() {
  const [text, setText] = useState('')
  const [file, setFile] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [mobile, setMobile] = useState(smallScreen.matches)
  const nextId = useRef(0)
  const [light, setLight] = useState(false)
  const [modal, setModal] = useState('')
  const [history, setHistory] = useState([])
  const [current, setCurrent] = useState(null)
  const [listening, setListening] = useState(false)
  const [status, setStatus] = useState('')
  const [liveReady, setLiveReady] = useState(false)
  const [live, setLive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tourStep, setTourStep] = useState(-1)
  const [auto, setAuto] = useState(false)
  const jobLock = useRef(false)
  const results = useRef(null)
  const input = useRef(null),
    upload = useRef(null),
    voice = useRef(null)
  useEffect(() => {
    if (location.protocol !== 'file:') {
      fetch('/api/status')
        .then((r) =>
          r.ok && r.headers.get('Content-Type')?.includes('application/json') ? r.json() : {},
        )
        .then((info) => setLiveReady(info.live === true))
        .catch(() => setLiveReady(false))
    }
    const context = gsap.matchMedia()
    context.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from('.composer, .intro', {
        y: 18,
        opacity: 0,
        stagger: 0.085,
        duration: 0.72,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      })
    })
    const changeScreen = () => {
      setMobile(smallScreen.matches)
      setExpanded(false)
    }
    smallScreen.addEventListener('change', changeScreen)
    return () => {
      context.revert()
      smallScreen.removeEventListener('change', changeScreen)
      voice.current?.abort()
    }
  }, [])
  function compose(value) {
    setModal('')
    setText(value)
    setStatus('')
    requestAnimationFrame(() => {
      input.current.focus()
      input.current.setSelectionRange(value.length, value.length)
    })
  }
  useEffect(() => {
    if (current) results.current?.scrollTo(0, 0)
  }, [current])
  useEffect(() => {
    if (tourStep < 0 || tourStep === tour.length - 1 || !auto) return
    const timer = setTimeout(() => {
      stepTo(tourStep + 1)
    }, 10000)
    return () => clearTimeout(timer)
  }, [tourStep, auto])

  function endTour() {
    setTourStep(-1)
    setAuto(false)
  }
  function stepTo(i) {
    const [question, view, mode] = tour[i]
    const id = ['balanced', 'people', 'people', 'north', 'balanced'][i]
    setModal('')
    setStatus('')
    setText('')
    setTourStep(i)
    if (i === tour.length - 1) setAuto(false)
    setCurrent({ id, active: id, result: data.cases[id], question, view, mode, serial: 'tour-' + i })
  }
  function navigate(destination) {
    if (busy) return
    setStatus('')
    if (destination === 'new') {
      endTour()
      setCurrent(null)
      voice.current?.abort()
      setFile('')
      compose('')
    } else if (destination === 'about') setModal('项目介绍')
    else if (destination === 'overview') send('晚高峰哪个方向的来车最多？')
    else if (destination === 'timing') setModal('配时方案')
  }
  function openChat(turn) {
    if (busy) return
    endTour()
    setStatus('')
    setText('')
    setFile('')
    setCurrent(turn)
  }
  function togglePin(id) {
    setHistory((previous) =>
      previous.map((turn) => (turn.serial === id ? { ...turn, pinned: !turn.pinned } : turn)),
    )
  }
  async function run(text) {
    const response = await fetch('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-StoneLeaf': '1' },
      body: JSON.stringify({ text }),
    })
    let answer = await response.json()
    if (!response.ok) throw new Error(answer.error || '无法开始试算，请检查服务器。')
    const started = Date.now()
    while (answer.state === 'running') {
      if (Date.now() - started > 1920000) throw new Error('试算等待超时，可切回回放模式。')
      await new Promise((resolve) => setTimeout(resolve, 2200))
      const reply = await fetch('/api/jobs/' + answer.id, { signal: AbortSignal.timeout(12000) })
      if (!reply.ok) throw new Error('无法读取本次试算，请检查服务器。')
      answer = await reply.json()
    }
    if (answer.state !== 'done') throw new Error(answer.error || '试算没有返回结果。')
    return answer.result
  }
  async function send(value = text) {
    if (jobLock.current) return
    const question = value.trim()
    const choice = interpret(question, current?.active)
    const wantsLive = live && !isTour && !choice.reuse && choice.key !== 'balanced' && !choice.blocked
    setModal('')
    if (!question || (choice.error && !wantsLive)) {
      setStatus(choice.error || '请先输入一个路口问题')
      input.current?.focus()
      return
    }
    endTour()
    voice.current?.abort()
    const id = choice.key || 'custom'
    const reuse = choice.reuse && !!current
    const liveResult = reuse ? current.live : wantsLive
    setStatus('')
    try {
      jobLock.current = true
      if (wantsLive) setBusy(true)
      const result = reuse
        ? current.result
        : wantsLive
          ? await run(choice.relative ? data.cases[id].goal : question)
          : data.cases[id]
      const serial = nextId.current++
      const turn = {
        id,
        active: id,
        serial,
        pinned: false,
        question,
        result,
        view: choice.view,
        live: liveResult,
        previous: reuse ? current.previous : current?.result,
      }
      setHistory((prev) => [turn, ...prev])
      setCurrent(turn)
      setText('')
      setFile('')
    } catch (err) {
      setStatus(err instanceof TypeError ? '无法连接试算服务，可切回离线回放。' : err.message)
    } finally {
      jobLock.current = false
      setBusy(false)
    }
  }
  function dictate() {
    if (listening) {
      voice.current?.stop()
      return
    }
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Speech) {
      setStatus('当前浏览器不支持语音输入，请用键盘输入')
      return
    }
    const rec = new Speech()
    voice.current = rec
    rec.lang = 'zh-CN'
    rec.onresult = (e) => {
      setText((prev) => prev + e.results[0][0].transcript)
      setStatus('')
    }
    rec.onerror = (e) => {
      if (e.error !== 'aborted') setStatus('语音输入不可用，请检查麦克风权限或使用键盘')
    }
    rec.onend = () => {
      setListening(false)
      voice.current = null
    }
    try {
      rec.start()
      setListening(true)
      setStatus('')
    } catch {
      setStatus('语音输入暂不可用')
    }
  }
  const composer = (
    <>
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          send()
        }}
      >
        <textarea
          maxLength={128}
          disabled={busy}
          aria-label="路口问题"
          ref={input}
          rows="2"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setStatus('')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault()
              send()
            }
          }}
          placeholder={current ? '继续追问，或换一个配时目标…' : '说说你想解决的路口问题…'}
        />
        <input
          hidden
          type="file"
          ref={upload}
          accept=".csv,.xlsx,.json"
          onChange={(e) => {
            if (e.target.files.length) {
              setFile(e.target.files[0].name)
              setStatus('')
            }
            e.target.value = ''
          }}
        />
        {file && (
          <button type="button" className="file" onClick={() => setFile('')} title="移除附件">
            <span>{file} · 仅预览文件名，不上传</span>
            <X size={14} />
          </button>
        )}
        <div className="tools">
          <button
            type="button"
            title="添加数据文件"
            aria-label="添加数据文件"
            onClick={() => upload.current.click()}
          >
            <Paperclip />
          </button>
          <button
            type="button"
            title="示例问题"
            aria-label="示例问题"
            onClick={() => setModal('试试这样问')}
          >
            <Lightbulb />
          </button>
          <button type="button" className="shortcut" onClick={() => send(prompts[3])}>
            <ChartNoAxesCombined />
            分析流量
          </button>
          <button type="button" className="shortcut" onClick={() => setModal('配时方案')}>
            <SlidersHorizontal />
            优化配时
          </button>
          <button
            type="button"
            className="mic"
            aria-label={listening ? '停止录音' : '语音输入'}
            aria-pressed={listening}
            title="语音输入"
            disabled={busy}
            onClick={dictate}
          >
            <Mic />
          </button>
          <button disabled={busy} className="send" aria-label="发送问题" title="发送问题">
            <ArrowRight />
          </button>
        </div>
      </form>
      {(busy || listening || status) && (
        <p className="notice" role="status">
          {busy ? (
            <>
              <LoaderCircle className="spin" size={15} />
              14B 正在调用 SUMO 试算，通常需要几分钟。请保留此页面。
            </>
          ) : listening ? (
            '正在聆听…'
          ) : (
            status
          )}
        </p>
      )}
    </>
  )
  const isTour = tourStep >= 0
  return (
    <div className={light ? 'app light' : 'app'} data-expanded={expanded}>
      <Sidebar
        expanded={expanded}
        mobile={mobile}
        setExpanded={setExpanded}
        onNavigate={navigate}
        history={history}
        active={current ? 'timing' : 'new'}
        onSelect={openChat}
        onPin={togglePin}
        light={light}
        onTheme={() => setLight((value) => !value)}
      />
      <main inert={mobile && expanded} id="home">
        <section className={'hero' + (current ? ' has-report' : '')}>
          <header className="top">
            <button className="site" onClick={() => setModal('数据口径')}>
              <MapPin size={17} />
              <b>公常路 × 光侨路</b>
              <span>周三晚高峰</span>
            </button>
            <div className="top-tools">
              <button className="switch" disabled={busy || isTour} onClick={() => setModal('运行模式')}>
                <i className={!isTour && live ? 'online' : ''} />
                {live && !isTour ? '14B 在线试算' : '14B 仿真回放'}
                <ChevronDown size={14} />
              </button>
              <button
                className="tour-start"
                disabled={busy}
                onClick={() => {
                  if (isTour) endTour()
                  else {
                    stepTo(0)
                    setAuto(true)
                  }
                }}
              >
                {isTour ? <X size={15} /> : <Play size={13} fill="currentColor" />}
                {isTour ? '退出演示' : '开始演示'}
              </button>
            </div>
          </header>
          {!current ? (
            <>
              <div className="stage">
                <h1>
                  <span className="line">更智能的信号配时</span>
                  <span className="line">
                    从一次<em>对话</em>开始
                  </span>
                </h1>
                {composer}
                {!busy && !status && !listening && (
                  <div className="quickstart">
                    <button onClick={() => send(prompts[0])}>
                      先让行人过街
                      <ArrowRight size={15} />
                    </button>
                    <button onClick={() => send(prompts[1])}>
                      疏通北侧来车
                      <ArrowRight size={15} />
                    </button>
                    <button onClick={() => send('看看默认配时')}>
                      查看默认配时
                      <ArrowRight size={15} />
                    </button>
                  </div>
                )}
              </div>
              <p className="intro">
                <b>StoneLeaf　路口信号配时助手</b>
                <br />
                {live
                  ? '你的配时目标将提交给 14B，在 SUMO 中重新试算。'
                  : '11 组 14B 配时回放 · 同一批人车，比较不同选择。'}
              </p>
            </>
          ) : (
            <>
              <div className="scroll-body" ref={results}>
                <div className="report-wrap">
                  <Report
                    key={current.serial}
                    turn={current}
                    data={data}
                    onAsk={send}
                    onInfo={() => setModal('数据口径')}
                  />
                </div>
              </div>
              {isTour ? (
                <div className="tour">
                  <div className="step-count">
                    0{tourStep + 1} <span>/ 05</span>
                  </div>
                  <div className="guide">
                    <b>{tour[tourStep][3]}</b>
                    <p>{tour[tourStep][4]}</p>
                  </div>
                  <div className="tour-nav">
                    <button
                      disabled={!tourStep}
                      aria-label="上一步"
                      onClick={() => {
                        setAuto(false)
                        stepTo(tourStep - 1)
                      }}
                    >
                      <ArrowLeft size={17} />
                    </button>
                    <button
                      onClick={() => {
                        if (tourStep === tour.length - 1) {
                          stepTo(0)
                          setAuto(true)
                        } else setAuto(!auto)
                      }}
                    >
                      {tourStep === tour.length - 1 ? (
                        <>
                          <RotateCcw size={14} />
                          重播
                        </>
                      ) : auto ? (
                        '暂停'
                      ) : (
                        '继续'
                      )}
                    </button>
                    <button
                      aria-label="下一步"
                      onClick={() => {
                        setAuto(false)
                        if (tourStep === tour.length - 1) endTour()
                        else stepTo(tourStep + 1)
                      }}
                    >
                      <ArrowRight size={17} />
                    </button>
                  </div>
                  {auto && tourStep < tour.length - 1 && <i className="step-progress" key={tourStep} />}
                </div>
              ) : (
                <div className="dock">{composer}</div>
              )}
            </>
          )}
        </section>
      </main>
      {modal && (
        <Dialog title={modal} close={() => setModal('')}>
          {modal === '项目介绍' && (
            <>
              <p>
                StoneLeaf 是交通工程导论课程项目。我们用公常路与光侨路交叉口的人车调查数据构建 SUMO
                路口，让后训练的 Qwen2.5-14B 决定是否试算和如何调整放行时间。
              </p>
              <p>
                默认模型使用两份 LoRA。Harness 负责可行动作、信号约束和 SUMO
                试算。预测头仅用于离线研究。
              </p>
              <button className="choice" onClick={() => setModal('数据口径')}>
                查看数据和对照口径
                <ArrowRight />
              </button>
              <a
                className="choice"
                href="https://github.com/C6788/StoneLeaf/releases/tag/v0.2.0-sumo14b"
                target="_blank"
                rel="noreferrer"
              >
                演示、模型与训练材料
                <ArrowRight />
              </a>
            </>
          )}
          {modal === '数据口径' && (
            <>
              <p>
                公常路 × 光侨路，周三晚高峰。按调查数据扰动生成同一批 2,184 辆车和 359 名行人，场景种子
                128001。所有等待值均为 SUMO 仿真结果。
              </p>
              <p>
                主横道按 145
                个步行段统计，包含岛上停等。车辆按全部车辆统计，方向表示从哪一侧进入。画面取自实际仿真轨迹，图标大小便于辨认。
              </p>
              <p>
                “调查原配时”沿用调查时序。“14B
                默认”由模型自主控制。偏好组与默认组对比，指标按未取整的全程数据相减。优先请求可能增加等待。
              </p>
              <small>
                三日另做 18 场测试。与调查原配时相比，车均等待下降 3.72%，主横道段均等待下降
                11.97%。相对规则控制仅 2 场两项都改善，模型组有 3 次碰撞告警。
              </small>
            </>
          )}
          {modal === '运行模式' && (
            <>
              <button
                className="choice"
                onClick={() => {
                  setLive(false)
                  setModal('')
                  setStatus('')
                }}
              >
                仿真回放 · 立即查看
                <ArrowRight />
              </button>
              <p>
                在本机按关键词匹配 11 组已经由 14B
                执行的仿真。每次都显示实际送给模型的原句。追问可沿用上一轮方案。
              </p>
              {liveReady ? (
                <button
                  className="choice"
                  onClick={() => {
                    setLive(true)
                    setModal('')
                    setStatus('')
                  }}
                >
                  14B 在线试算 · 提交新目标
                  <ArrowRight />
                </button>
              ) : (
                <strong>在线试算服务未连接</strong>
              )}
              <p>
                {liveReady
                  ? '新的配时目标会提交给本机连接的 GPU 服务。查看数据、恢复默认和引导演示直接读取已有结果。'
                  : '要重新计算自定义目标，请在 GPU 服务器使用随包的 serve.py 启动，并通过本地端口打开网页。'}
              </p>
            </>
          )}
          {modal === '配时方案' && (
            <>
              <p>
                {live ? '选择一条指令提交试算。' : '选择一组已完成的仿真，或在输入框说出你的偏好。'}
              </p>
              <div className="preset-list">
                {Object.entries(data.cases).map(([id, item]) => (
                  <button key={id} title={item.goal} onClick={() => send(item.goal)}>
                    {item.label}
                    <ArrowRight size={15} />
                  </button>
                ))}
              </div>
            </>
          )}
          {modal === '试试这样问' &&
            prompts.map((q) => (
              <button className="choice" key={q} onClick={() => compose(q)}>
                {q}
                <ArrowRight />
              </button>
            ))}
        </Dialog>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')).render(<App />)
