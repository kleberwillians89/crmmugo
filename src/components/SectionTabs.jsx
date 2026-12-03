import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { NAVIGATION_GROUPS, areaForPage, visibleGroups } from '../config/navigationGroups'

// Áreas cujas páginas já desenham as próprias abas.
const SELF_TABBED = new Set(['conversations', 'finance'])

const DAILY_PAGES = {
  today: ['operations-today', 'operations-week'],
  commercial: ['commercial', 'clients', 'contracts'],
  finance: ['finance-summary', 'finance', 'accounts-payable', 'financial-goals'],
  settings: ['team', 'integrations'],
}

export function CompactTabs({ links, primary, active, label, onNavigate, className = '' }) {
  const main = links.filter((link) => primary.includes(link.id))
  const more = links.filter((link) => !primary.includes(link.id))
  const selected = more.find((link) => link.id === active)
  return (
    <nav className={`section-tabs ${className}`} aria-label={label}>
      {main.map((link) => (
        <button key={link.id} type="button" className={active === link.id ? 'active' : ''}
          aria-current={active === link.id ? 'page' : undefined}
          onClick={() => active !== link.id && onNavigate(link.id)}>
          {link.label}
        </button>
      ))}
      {more.length > 0 && <MoreMenu items={more} active={active} label={label} selected={selected} onNavigate={onNavigate} />}
    </nav>
  )
}

// "Mais opções": menu próprio (antes era um <select> do navegador, que destoava do resto).
function MoreMenu({ items, active, label, selected, onNavigate }) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState(null)
  const ref = useRef(null)
  const trigger = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const close = (event) => { if (!ref.current?.contains(event.target)) setOpen(false) }
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
    const dismiss = () => setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', dismiss)
    window.addEventListener('scroll', dismiss, true)
    return () => {
      document.removeEventListener('mousedown', close); document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', dismiss); window.removeEventListener('scroll', dismiss, true)
    }
  }, [open])
  // As abas rolam na horizontal (overflow), então o menu fica fixo na tela para não ser cortado.
  const toggle = () => {
    const rect = trigger.current?.getBoundingClientRect()
    if (rect) setPosition({ top: rect.bottom + 6, left: Math.max(8, Math.min(rect.left, window.innerWidth - 248)) })
    setOpen((value) => !value)
  }
  return (
    <div className="tabs-more" ref={ref}>
      <button ref={trigger} type="button" className={`tabs-more-trigger${selected ? ' active' : ''}`} aria-haspopup="menu" aria-expanded={open}
        aria-label={`Mais opções de ${label}`} onClick={toggle}>
        {selected ? selected.label : 'Mais'} <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="tabs-more-menu" role="menu" style={position ? { top: position.top, left: position.left } : undefined}>
          {items.map((link) => (
            <button key={link.id} type="button" role="menuitem" className={active === link.id ? 'active' : ''}
              onClick={() => { setOpen(false); if (active !== link.id) onNavigate(link.id) }}>
              {link.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function SectionTabs({ page, onNavigate, force = false }) {
  const { isLegacy, profile, loading } = useAuth()
  const area = areaForPage(page)
  if (!area || (!force && SELF_TABBED.has(area))) return null
  const group = visibleGroups({ role: profile?.role, isLegacy, loading }).find((item) => item.id === area)
  if (!group || group.links.length < 2) return null
  return <CompactTabs links={group.links} primary={DAILY_PAGES[area] || [group.links[0].id]}
    active={page} label={group.label} onNavigate={onNavigate} className="area-tabs" />
}

export { NAVIGATION_GROUPS }
