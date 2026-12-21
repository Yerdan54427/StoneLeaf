import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { gsap } from 'gsap'
import {
  ArrowRight,
  ChartNoAxesCombined,
  Lightbulb,
  Mic,
  Paperclip,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import './style.css'
import Sidebar from './Sidebar'

const prompts = [
  '晚高峰时，哪个方向的车流量更大？',
  '如何调整配时，让行人有更充足的过街时间？',
  '这个路口早晚高峰的车流量有什么区别？',
]
const periods = [
  { time: '早高峰', range: '07:30 – 08:30', east: 860, north: 620, people: 320 },
  { time: '平峰', range: '13:00 – 14:00', east: 410, north: 390, people: 175 },
  { time: '晚高峰', range: '17:30 – 18:30', east: 750, north: 980, people: 460 },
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

function demoReply(value) {
  if (/早晚|早.*和晚/.test(value))
    return '示例中，早高峰东西向比南北向多 240 辆，晚高峰则是南北向多 230 辆。'
  if (/绿灯|配时|行人|过街/.test(value))
    return '示例中，两种方案的周期均为 90 秒。对比方案把南北向绿灯从 42 秒调到 47 秒，东西向从 40 秒调到 35 秒。要判断行人能否从中受益，还要核对过街方向和行人放行时段。'
  if (/车流|流量|高峰|平峰/.test(value)) {
    const d = periods.find((d) => value.includes(d.time)) || periods[2]
    return (
      '示例中，' +
      d.time +
      '（' +
      d.range +
      '）东西向通过 ' +
      d.east +
      ' 辆车，南北向通过 ' +
      d.north +
      ' 辆车。' +
      (d.east > d.north ? '东西向' : '南北向') +
      '多 ' +
      Math.abs(d.north - d.east) +
      ' 辆。'
    )
  }
  return '目前可以预览路口流量与配时方案。试试提问“晚高峰时，哪个方向的车流量更大？”'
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
  const input = useRef(null),
    upload = useRef(null),
    voice = useRef(null)
  useEffect(() => {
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
  function navigate(destination) {
    setStatus('')
    if (destination === 'new') {
      voice.current?.abort()
      setFile('')
      compose('')
    } else if (destination === 'about') {
      setModal('项目介绍')
    } else if (destination === 'overview') {
      compose(prompts[2])
    } else if (destination === 'timing') {
      compose(prompts[1])
    }
  }
  function openChat(turn) {
    setCurrent(turn)
    setModal('示例对话')
  }
  function togglePin(id) {
    setHistory((previous) =>
      previous.map((turn) => (turn.id === id ? { ...turn, pinned: !turn.pinned } : turn)),
    )
  }
  function send() {
    if (!text.trim()) {
      setStatus('请先输入一个路口问题')
      input.current.focus()
      return
    }
    voice.current?.stop()
    const turn = { id: nextId.current++, pinned: false, question: text.trim(), answer: demoReply(text) }
    setHistory((prev) => [turn, ...prev])
    openChat(turn)
    setText('')
    setFile('')
    setStatus('')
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
  return (
    <div className={light ? 'app light' : 'app'} data-expanded={expanded}>
      <Sidebar
        expanded={expanded}
        mobile={mobile}
        setExpanded={setExpanded}
        onNavigate={navigate}
        history={history}
        onSelect={openChat}
        onPin={togglePin}
        light={light}
        onTheme={() => setLight((value) => !value)}
      />
      <main inert={mobile && expanded}>
        <section className="hero" id="home">
          <div className="stage">
            <h1>
              <span className="line">更智能的信号配时</span>
              <span className="line">
                从一次<em>对话</em>开始
              </span>
            </h1>
            <form
              className="composer"
              onSubmit={(e) => {
                e.preventDefault()
                send()
              }}
            >
              <textarea
                aria-label="路口问题"
                ref={input}
                rows="2"
                value={text}
                onChange={(e) => {
                  setText(e.target.value)
                  setStatus('')
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== 229
                  ) {
                    e.preventDefault()
                    send()
                  }
                }}
                placeholder="说说你想解决的路口问题…"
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
                  onClick={() => setModal('示例问题')}
                >
                  <Lightbulb />
                </button>
                <button type="button" className="shortcut" onClick={() => compose(prompts[0])}>
                  <ChartNoAxesCombined />
                  分析流量
                </button>
                <button type="button" className="shortcut" onClick={() => compose(prompts[1])}>
                  <SlidersHorizontal />
                  优化配时
                </button>
                <button
                  type="button"
                  className="mic"
                  aria-label={listening ? '停止录音' : '语音输入'}
                  aria-pressed={listening}
                  title="语音输入"
                  onClick={dictate}
                >
                  <Mic />
                </button>
                <button className="send" aria-label="发送问题" title="发送问题">
                  <ArrowRight />
                </button>
              </div>
            </form>
            {(listening || status) && (
              <p className="notice" role="status">
                {listening ? '正在聆听…' : status}
              </p>
            )}
          </div>
          <p className="intro">
            <b>路口信号配时助手</b>
            <br />
            结合人流与车流数据，比较不同的信号配时方案。
          </p>
        </section>
      </main>
      {modal && (
        <Dialog title={modal} close={() => setModal('')}>
          {modal === '项目介绍' && (
            <>
              <p>
                StoneLeaf
                是交通工程导论课程项目，探索如何用对话分析路口的人流和车流，比较不同的信号配时方案。
              </p>
              <p>当前为前端演示，数据和回答均为示例。尚未连接实际路口数据和 Agent。</p>
            </>
          )}
          {modal === '示例问题' &&
            prompts.map((q) => (
              <button className="choice" key={q} onClick={() => compose(q)}>
                {q}
                <ArrowRight />
              </button>
            ))}
          {modal === '示例对话' && (
            <>
              <p className="question">{current.question}</p>
              <strong>StoneLeaf</strong>
              <p>{current.answer}</p>
              <small>预设回答 · 尚未接入 Agent，未读取附件</small>
              <button className="choice" onClick={() => compose(current.question)}>
                修改问题
                <ArrowRight />
              </button>
            </>
          )}
        </Dialog>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')).render(<App />)
