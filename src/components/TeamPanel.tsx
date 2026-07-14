// Dev-mode side panel — one per team. Shows the same "player" state tabs
// as the old RightPanel (Team / per-robot / GK) plus an Overlays tab.
// Left panel is bound to Blue (ours), right panel to Red (enemy).
import { useState, useRef, useEffect } from 'react'
import type { SimState, OverlaySettings } from '../simulation/types'
import TeamTab       from './TeamTab'
import StateTab      from './StateTab'
import GoalkeeperTab from './GoalkeeperTab'
import OverlayPanel  from './OverlayPanel'

type Tab = 'team' | 'gk' | 'overlays' | number

interface Props {
  simState:      SimState
  team:          'ours' | 'enemy'
  side:          'left' | 'right'
  accent:        string
  label:         string
  setOverlay:    <K extends keyof OverlaySettings>(key: K, value: boolean) => void
  setBallStatic: (v: boolean) => void
  onFocusChange?: (robot: number | null) => void
}

const PLAYER_COLORS = ['#3b82f6', '#14b8a6', '#a78bfa', '#f59e0b', '#ec4899']

const MIN_WIDTH     = 180
const MAX_WIDTH     = 560
const DEFAULT_WIDTH = 288

export default function TeamPanel({
  simState, team, side, accent, label, setOverlay, setBallStatic, onFocusChange,
}: Props) {
  const [collapsed, setCollapsed] = useState(false)
  const [tab,       setTab]       = useState<Tab>('team')
  const [width,     setWidth]     = useState(DEFAULT_WIDTH)

  const isResizing = useRef(false)
  const dragStartX = useRef(0)
  const dragStartW = useRef(DEFAULT_WIDTH)

  const robots = team === 'enemy' ? simState.enemyRobots : simState.robots

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!isResizing.current) return
      const raw = e.clientX - dragStartX.current
      // Left panel grows when dragging right; right panel grows when dragging left.
      const delta = side === 'left' ? raw : -raw
      setWidth(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, dragStartW.current + delta)))
    }
    const onUp = () => { isResizing.current = false }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup',   onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup',   onUp)
    }
  }, [side])

  const onHandleDown = (e: React.MouseEvent) => {
    isResizing.current = true
    dragStartX.current = e.clientX
    dragStartW.current = width
    e.preventDefault()
  }

  function changeTab(t: Tab) {
    setTab(t)
    if (!onFocusChange) return
    if (t === 'team' || t === 'overlays') onFocusChange(null)
    else if (t === 'gk')                  onFocusChange(robots.findIndex(r => r.role === 'goalkeeper'))
    else                                  onFocusChange(t)
  }

  const borderSide = side === 'left' ? 'border-r' : 'border-l'

  if (collapsed) {
    return (
      <div className={`w-9 flex-shrink-0 flex flex-col items-center bg-[#0d0d0d] ${borderSide} border-[#1e1e1e]`}>
        <button
          onClick={() => setCollapsed(false)}
          className="w-full py-2 flex justify-center text-[#6b7280] hover:text-[#94a3b8] hover:bg-[#161616] transition-colors text-sm"
          title="Expand"
        >
          {side === 'left' ? '▶' : '◀'}
        </button>
        <div className="flex-1 flex items-center justify-center">
          <span className="text-[10px] uppercase tracking-widest whitespace-nowrap select-none"
            style={{ color: accent, writingMode: 'vertical-rl' }}>
            {label}
          </span>
        </div>
      </div>
    )
  }

  const fieldPlayerIndices = robots
    .map((r, i) => ({ r, i }))
    .filter(x => x.r.role !== 'goalkeeper')
    .map(x => x.i)

  const tabs: { id: Tab; label: string; color?: string }[] = [
    { id: 'team', label: 'Team' },
    ...fieldPlayerIndices.map((idx, rank) => ({ id: idx as Tab, label: `P${rank + 1}`, color: PLAYER_COLORS[rank] })),
    { id: 'gk',       label: 'GK',  color: '#f97316' },
    { id: 'overlays', label: '⧉',   color: '#94a3b8' },
  ]

  const contentZoom  = Math.max(0.8, Math.min(1.5, width / DEFAULT_WIDTH))
  const contentStyle = { zoom: contentZoom, height: `calc(100% / ${contentZoom})` } as React.CSSProperties

  const CollapseBtn = (
    <button
      onClick={() => setCollapsed(true)}
      className="px-3 text-[#64748b] hover:text-[#94a3b8] hover:bg-[#161616] transition-colors text-xs"
      title="Collapse"
    >
      {side === 'left' ? '◀' : '▶'}
    </button>
  )

  return (
    <div
      style={{ width }}
      className={`flex-shrink-0 flex flex-col bg-[#0d0d0d] ${borderSide} border-[#1e1e1e] relative`}
    >
      {/* Resize handle */}
      <div
        onMouseDown={onHandleDown}
        className={`absolute top-0 ${side === 'left' ? 'right-0' : 'left-0'} h-full w-2 cursor-col-resize z-10 group`}
        title="Drag to resize"
      >
        <div className={`absolute inset-y-0 ${side === 'left' ? 'right-0' : 'left-0'} w-px bg-[#1e1e1e] group-hover:bg-[#3b82f6] group-active:bg-[#3b82f6] transition-colors`} />
      </div>

      {/* Team header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[#1e1e1e] flex-shrink-0">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: accent }} />
        <span className="text-xs font-bold uppercase tracking-widest" style={{ color: accent }}>{label}</span>
      </div>

      {/* Tab bar */}
      <div className="flex items-stretch border-b border-[#1e1e1e] flex-shrink-0">
        {side === 'right' && CollapseBtn}
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => changeTab(t.id)}
            className={`flex-1 py-2 text-xs font-mono transition-colors ${
              tab === t.id ? 'bg-[#111] border-b-2' : 'text-[#6b7280] hover:text-[#94a3b8]'
            }`}
            style={tab === t.id
              ? { color: t.color ?? '#e2e8f0', borderColor: t.color ?? '#3b82f6' }
              : { color: t.color ? t.color + '99' : undefined }}
          >
            {t.label}
          </button>
        ))}
        {side === 'left' && CollapseBtn}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-hidden" style={contentStyle}>
        {tab === 'team'          && <TeamTab       simState={simState} team={team} />}
        {tab === 'gk'            && <GoalkeeperTab simState={simState} team={team} />}
        {tab === 'overlays'      && <OverlayPanel  simState={simState} overlays={team === 'enemy' ? simState.enemyOverlays : simState.overlays} setOverlay={setOverlay} setBallStatic={setBallStatic} />}
        {typeof tab === 'number' && <StateTab      simState={simState} robotIndex={tab} team={team} />}
      </div>
    </div>
  )
}
