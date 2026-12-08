import { CompactTabs } from './SectionTabs'
import { useAuth } from '../contexts/AuthContext'
import { ACCOUNTANT_PAGES } from '../config/navigationGroups'

const TABS = [
  ["finance-xray", "Raio-X e previsão"],
  ["finance-summary", "Visão Geral"],
  ["finance", "Receitas"],
  ["accounts-payable", "Despesas"],
  ["financial-goals", "Reservas"],
  ["finance-month", "Calendário"],
  ["collections", "Cobranças"],
  ["financial-debts", "Dívidas"],
  ["freelance-cash", "Caixa Freela"],
  ["monthly-closing", "Fechamento mensal"],
  ["accounting-export", "Exportar para contador"],
];

export function FinancialPageLayout({ children, active, onNavigate }) {
  const { isAccountant, isAdmin } = useAuth()
  const visible = isAdmin ? TABS : TABS.filter(([id]) => id !== 'finance-xray')
  const tabs = isAccountant ? visible.filter(([id]) => ACCOUNTANT_PAGES.includes(id)) : visible
  return (
    <div className="financial-layout">
      {isAccountant && <p className="accountant-banner">Acesso de contador: só leitura, só o financeiro da Mugô.</p>}
      <CompactTabs links={tabs.map(([id, label]) => ({ id, label }))}
        primary={isAccountant ? ["finance-summary", "finance", "accounts-payable", "accounting-export"] : [...(isAdmin ? ["finance-xray"] : []), "finance-summary", "finance", "accounts-payable", "financial-goals"]}
        active={active} label="Financeiro" onNavigate={onNavigate} />
      {children}
    </div>
  );
}
