import { CompactTabs } from './SectionTabs'

export function FinancialPageLayout({ children, active, onNavigate }) {
  const tabs = [
    ["finance-summary", "Visão Geral"],
    ["finance-month", "Calendário"],
    ["finance", "Receitas"],
    ["accounts-payable", "Despesas"],
    ["collections", "Cobranças"],
    ["financial-debts", "Dívidas"],
    ["freelance-cash", "Caixa Freela"],
    ["financial-goals", "Metas & Reservas"],
    ["monthly-closing", "Fechamento mensal"],
    ["accounting-export", "Exportar para contador"],
  ];
  return (
    <div className="financial-layout">
      <CompactTabs links={tabs.map(([id, label]) => ({ id, label }))}
        primary={["finance-summary", "finance", "accounts-payable"]}
        active={active} label="Financeiro" onNavigate={onNavigate} />
      {children}
    </div>
  );
}
