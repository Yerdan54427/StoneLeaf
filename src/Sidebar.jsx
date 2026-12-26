import React, { useEffect, useRef, useState } from 'react'
import { PanelLeft, Pin, Search, SquarePen, X } from 'lucide-react'
import './sidebar.css'

const demoLimit = 20

function Profile({ answerCount }) {
  const picker = useRef(null)
  const [photo, setPhoto] = useState('')
  const remaining = Math.max(0, demoLimit - answerCount)
  const quota = `演示额度剩余 ${remaining} / ${demoLimit} 次`

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo)
  }, [photo])

  return (
    <div className="side-profile">
      <input
        hidden
        ref={picker}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => {
          const file = event.target.files[0]
          if (file) setPhoto(URL.createObjectURL(file))
          event.target.value = ''
        }}
      />
      <button
        className="profile-avatar"
        aria-label={`Yerdan，${quota}，更换头像`}
        data-hint={`${quota} · 点击更换头像`}
        onClick={() => picker.current.click()}
      >
        <svg className="quota-ring" viewBox="0 0 40 40" aria-hidden="true">
          {Array.from({ length: demoLimit }, (_, i) => (
            <path
              key={i}
              d="M 19 1.55 Q 20 1.5 21 1.55"
              transform={`rotate(${(i + 0.5) * 360 / demoLimit} 20 20)`}
              opacity={i < remaining ? 1 : 0.2}
            />
          ))}
        </svg>
        {photo ? <img src={photo} alt="" onError={() => setPhoto('')} /> : <span>Y</span>}
      </button>
      <div className="profile-details">
        <strong>Yerdan</strong>
        <span>{quota}</span>
      </div>
    </div>
  )
}

function SideAction({ icon: Icon, label, active, onClick, className = '', ...props }) {
  return (
    <button
      className={'side-action ' + className}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      data-hint={label}
      onClick={onClick}
      {...props}
    >
      <Icon />
      <span className="side-label">{label}</span>
    </button>
  )
}

function RecentChats({ history, onSelect, onPin }) {
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const searchButton = useRef(null)
  const matches = history
    .filter((turn) => turn.question.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
  function exitSearch() {
    setSearching(false)
    setQuery('')
    requestAnimationFrame(() => searchButton.current?.focus())
  }
  return (
    <section aria-label="最近对话" className="recent">
      {searching ? (
        <div className="search-box">
          <Search />
          <input
            aria-label="搜索对话"
            placeholder="搜索对话"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
                e.stopPropagation()
                exitSearch()
              }
            }}
          />
          <button className="side-icon" aria-label="退出搜索" onClick={exitSearch}>
            <X />
          </button>
        </div>
      ) : (
        <div className="recent-title">
          最近对话
          <button
            ref={searchButton}
            className="side-icon"
            aria-label="搜索对话"
            title="搜索对话"
            onClick={() => setSearching(true)}
          >
            <Search />
          </button>
        </div>
      )}
      <div className="chat-list">
        {!matches.length && <p>{query.trim() ? '没有找到相关对话' : '本次访问还没有对话'}</p>}
        {matches.map((turn) => (
          <div className="chat-item" key={turn.serial}>
            <button className="chat-title" title={turn.question} onClick={() => onSelect(turn)}>
              {turn.question}
            </button>
            <button
              className="side-icon pin"
              aria-pressed={turn.pinned}
              aria-label={(turn.pinned ? '取消固定' : '固定') + '对话 ' + turn.question}
              title={turn.pinned ? '取消固定' : '固定对话'}
              onClick={() => onPin(turn.serial)}
            >
              <Pin />
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}

export default function Sidebar({
  expanded,
  isNewChat,
  mobile,
  setExpanded,
  onNewChat,
  history,
  answerCount,
  onSelect,
  onPin,
}) {
  const openButton = useRef(null)
  const closeButton = useRef(null)
  const drawer = mobile && expanded

  useEffect(() => {
    if (expanded) closeButton.current?.focus({ preventScroll: true })
    function escape(e) {
      if (e.key === 'Escape' && !e.isComposing && expanded && !document.querySelector('dialog[open]')) {
        dismiss()
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [expanded, mobile, setExpanded])

  function dismiss() {
    setExpanded(false)
    requestAnimationFrame(() => openButton.current?.focus({ preventScroll: true }))
  }
  function choose(action) {
    if (mobile) setExpanded(false)
    action()
  }
  const openLabel = mobile ? '打开侧边栏' : '展开侧边栏'
  return (
    <>
      {mobile && <div className="drawer-shade" aria-hidden="true" onClick={dismiss} />}
      <aside
        id="sidebar"
        className="sidebar"
        aria-label="侧边栏"
        role={drawer ? 'dialog' : undefined}
        aria-modal={drawer || undefined}
      >
        <div className="side-head">
          <button
            className="side-icon side-open"
            ref={openButton}
            aria-label={openLabel}
            data-hint={openLabel}
            aria-expanded={false}
            aria-controls="side-content"
            inert={expanded}
            onClick={() => setExpanded(true)}
          >
            <PanelLeft />
          </button>
          <a
            className="brand"
            href="#home"
            aria-label="StoneLeaf 首页"
            inert={!expanded}
            onClick={() => {
              if (drawer) setExpanded(false)
              onNewChat()
            }}
          >
            <img width="25" height="25" src="./mark.svg" alt="" />
            <span className="brand-name">StoneLeaf</span>
          </a>
          <button
            className="side-icon side-close"
            ref={closeButton}
            aria-label="收起侧边栏"
            aria-expanded={true}
            aria-controls="side-content"
            inert={!expanded}
            onClick={dismiss}
          >
            {mobile ? <X /> : <PanelLeft />}
          </button>
        </div>
        <nav id="side-content" aria-label="主导航" inert={mobile && !expanded}>
          <SideAction
            label="新对话"
            icon={SquarePen}
            active={isNewChat}
            onClick={() => choose(onNewChat)}
          />
          <div className="history-area">
            <div className="history-window" inert={!expanded}>
              <RecentChats
                history={history}
                onPin={onPin}
                onSelect={(turn) => choose(() => onSelect(turn))}
              />
            </div>
          </div>
          <Profile answerCount={answerCount} />
        </nav>
      </aside>
    </>
  )
}
