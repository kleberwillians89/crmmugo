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
      {more.length > 0 && (
        <select aria-label={`Mais opções de ${label}`} value={selected?.id || ''}
          className="compact-tabs-more"
          onChange={(event) => event.target.value && onNavigate(event.target.value)}>
          <option value="" disabled>Mais opções</option>
          {more.map((link) => <option key={link.id} value={link.id}>{link.label}</option>)}
        </select>
      )}
    </nav>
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
