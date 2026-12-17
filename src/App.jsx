import { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";
import "./operations.css";
import "./operations-hub.css";
import "./commercial.css";
import "./today-commercial.css";
import "./growth.css";
import "./theme-mugo.css";
import {
  listProposals as getProposals,
  createProposal,
  updateProposal,
} from "./services/data/proposalsRepository";
import { Sidebar } from "./components/Sidebar";
import { Dashboard } from "./components/Dashboard";
import { ProposalForm } from "./components/ProposalForm";
import { ProposalTable } from "./components/ProposalTable";
import { Menu, Sparkles } from "lucide-react";
import { ContractsPage } from "./components/ContractsPage";
import { FeedbackMessage } from "./components/FeedbackMessage";
import { PageSkeleton } from "./components/PageSkeleton";
import { ServicesCatalogPage } from "./components/ServicesCatalogPage";
import { ClientsPage } from "./components/ClientsPage";
import { FinancePage } from "./components/FinancePage";
import { ImportDocumentPage } from "./components/ImportDocumentPage";
import { SupabaseDiagnosticPage } from "./components/SupabaseDiagnosticPage";
import { OrganizationSettingsPage } from "./components/OrganizationSettingsPage";
import { CommercialPerformancePage } from "./components/CommercialPerformancePage";
import { SupabaseContractsPage } from "./components/SupabaseContractsPage";
import { dataProvider } from "./lib/supabase/client";
import { listContracts } from "./services/data/contractsRepository";
import { MugoAssistantPanel } from "./components/MugoAssistantPanel";
import { MugoIntelligencePage } from "./components/MugoIntelligencePage";
import { listClients } from "./services/data/clientsRepository";
import { listInstallments } from "./services/data/financeRepository";
import { listIntelligenceRecords } from "./services/data/intelligenceRepository";
import { CommercialTrashPage } from "./components/CommercialTrashPage";
import { CommercialIntegrityPage } from "./components/CommercialIntegrityPage";
import { TeamPage } from "./components/TeamPage";
import { CRM_DATA_CHANGED } from "./lib/dataInvalidation";
import { listTeamMembers } from "./services/data/teamRepository";
import { SystemAuditPage } from "./components/SystemAuditPage";
import { FinancialReconciliationPage } from "./components/FinancialReconciliationPage";
import { CrmHealthPage } from "./components/CrmHealthPage";
import { BackupPage } from "./components/BackupPage";
import { RestorePage } from "./components/RestorePage";
import { initializeMonitoring } from "./lib/observability";
import { generatePulseAlerts } from "./services/pulse/pulseEngine";
import {
  listPulseAlerts,
  syncPulseAlerts as rawSyncPulseAlerts,
} from "./services/data/pulseRepository";
import { PulseAlertsPage } from "./components/PulseAlertsPage";
import { PulseBell } from "./components/PulseBell";
import { useAuth } from "./contexts/AuthContext";
import { WhatsAppPage } from "./components/WhatsAppPage";
import { NotFoundPage } from "./components/NotFoundPage";
import { IntegrationsPage } from "./components/IntegrationsPage";
import { SectionTabs } from "./components/SectionTabs";
import { AdvancedToolsPage } from "./components/AdvancedToolsPage";
import { ProspectingPage } from "./components/ProspectingPage";
import { EmailCampaignsPage } from "./components/EmailCampaignsPage";
import { AiKnowledgePage } from "./components/AiKnowledgePage";
import { VersionBadge } from "./components/VersionBadge";
import { GlobalSearch } from "./components/GlobalSearch";
import { OperationsHubPage } from "./components/OperationsHubPage";
import { FinancialCalendarPage } from "./components/FinancialCalendarPage";
import { CommercialPage } from "./components/CommercialPage";
import { pageFromPath, pathForPage } from "./config/appRoutes";
import {
  AccountsPayablePage,
  CashFlowPage,
  ClientContractReviewPage,
  FinancialReportsPage,
  RecurringAccountsPage,
} from "./components/FinanceV2Pages";
import { FinancialPageLayout } from "./components/FinancialPageLayout";
import { FinancialSettingsPage } from "./components/FinancialSettingsPage";
import { FinancialImportPage } from "./components/FinancialImportPage";
import { ClientDuplicatesPage } from "./components/ClientDuplicatesPage";
import { FinancialSanitationPage } from "./components/FinancialSanitationPage";
import {
  AccountingExportPage,
  FinancialMasterDataPage,
} from "./components/FinancialProductionPages";
import {FinancialClosingPage,FinancialDebtsPage,FinancialOverviewPage,FreelanceCashPage} from "./components/FinancialHubPages";
import { ReservesPage } from "./components/ReservesPage";
import { FinancialXRayPage } from "./components/FinancialXRayPage";
import { ACCOUNTANT_PAGES } from "./config/navigationGroups";

const initialFormState = {
  client_id: "",
  client_name: "",
  company: "",
  phone: "",
  email: "",
  main_service: "",
  extra_services: "",
  setup_value: "",
  monthly_value: "",
  proposal_sent_date: "",
  responsible_id: "",
  proposal_status: "",
  contract_signed: false,
  contract_term: "Sem contrato",
  contract_start_date: "",
  contract_end_date: "",
  proposal_file_url: "",
  contract_file_url: "",
  canva_link: "",
  notes: "",
};

const pageFromLocation = () => pageFromPath();

const WHATSAPP_DOMAIN_SECTIONS = {
  contacts: "contacts",
  inbox: "inbox",
  automations: "automations",
  templates: "templates",
  campaigns: "campaigns",
  whatsapp: "channel",
  collections: "collections",
};

function buildDateValue(value) {
  return value ? value.toString().slice(0, 10) : "";
}

export default function App() {
  const { profile, canWrite, canOperate, canAccessFinance, isAdmin } = useAuth();
  const [activePage, setActivePage] = useState(pageFromLocation);
  const [proposals, setProposals] = useState([]);
  const [supabaseContracts, setSupabaseContracts] = useState([]);
  const [clients, setClients] = useState([]);
  const [installments, setInstallments] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [commercialEvents, setCommercialEvents] = useState([]);
  const [documentAnalyses, setDocumentAnalyses] = useState([]);
  const [intelligenceError, setIntelligenceError] = useState("");
  const [form, setForm] = useState(initialFormState);
  const [editId, setEditId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [importedEntity, setImportedEntity] = useState(null);
  const [teamMembers, setTeamMembers] = useState([]);
  const [pulseAlerts, setPulseAlerts] = useState([]);
  const loadPromise = useRef(null);
  const proposalSubmitRef = useRef(false);
  const pulseSyncUnavailable = useRef(
    sessionStorage.getItem("mugo:pulse-sync-unavailable") === "1",
  );
  const whatsappDomainSection = WHATSAPP_DOMAIN_SECTIONS[activePage];

  useEffect(() => {
    loadProposals();
  }, []);
  useEffect(() => initializeMonitoring(), []);
  useEffect(() => {
    const restore = () => setActivePage(pageFromLocation());
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    const navigate = (event) => handleNavigate(event.detail);
    window.addEventListener("mugo:navigate", navigate);
    return () => window.removeEventListener("mugo:navigate", navigate);
  });
  useEffect(() => {
    const refresh = () => loadProposals();
    window.addEventListener(CRM_DATA_CHANGED, refresh);
    return () => window.removeEventListener(CRM_DATA_CHANGED, refresh);
  }, []);

  function loadProposals() {
    if (loadPromise.current) return loadPromise.current;
    const task = (async () => {
      setLoading(true);
      setErrorMessage("");
      setIntelligenceError("");

      try {
        const [data, contractRows] =
          dataProvider === "supabase"
            ? await Promise.all([getProposals(), listContracts()])
            : [await getProposals(), []];
        setProposals(data);
        if (dataProvider === "supabase") {
          setSupabaseContracts(contractRows);
          try {
            const [clientRows, installmentRows, intelligenceRecords, members] =
              await Promise.all([
                listClients(),
                canAccessFinance ? listInstallments() : Promise.resolve([]),
                listIntelligenceRecords(),
                listTeamMembers({ activeOnly: true }),
              ]);
            setClients(clientRows);
            setInstallments(installmentRows);
            setDocuments(intelligenceRecords.documents);
            setCommercialEvents(intelligenceRecords.events);
            setDocumentAnalyses(intelligenceRecords.documentAnalyses);
            setTeamMembers(members);
          } catch (error) {
            if (import.meta.env.DEV)
              console.error("[CRM] Partial analytics load failed", {
                message: error?.message,
                code: error?.code,
                details: error?.details,
                hint: error?.hint,
              });
            setIntelligenceError(
              "Parte dos dados analíticos não pôde ser carregada. Os resultados exibidos consideram somente os registros disponíveis.",
            );
          }
        }
      } catch (error) {
        if (import.meta.env.DEV)
          console.error("[CRM] Initial load failed", {
            message: error?.message,
            code: error?.code,
            details: error?.details,
            hint: error?.hint,
          });
        setErrorMessage(
          [
            error?.message,
            error?.code && `Código: ${error.code}`,
            error?.details && `Detalhes: ${error.details}`,
            error?.hint && `Orientação: ${error.hint}`,
          ]
            .filter(Boolean)
            .join(" · ") || "Não foi possível carregar as propostas.",
        );
      } finally {
        setLoading(false);
        setHasLoaded(true);
      }
    })();
    loadPromise.current = task;
    return task.finally(() => {
      loadPromise.current = null;
    });
  }

  function resetForm() {
    setForm(initialFormState);
    setEditId(null);
    setMessage("");
    setErrorMessage("");
  }

  function handleNavigate(page) {
    if (
      activePage === "nova" &&
      page !== "nova" &&
      formDirty &&
      !window.confirm(
        "Você tem alterações não salvas. Deseja sair mesmo assim?",
      )
    )
      return;
    if (activePage === "nova" && page !== "nova") {
      resetForm();
      setFormDirty(false);
    }
    if (page === "intelligence") page = "operations-today";
    setActivePage(page);
    const path = pathForPage(page);
    if (path && window.location.pathname !== path)
      window.history.pushState({ page }, "", path);
    if (page === "dashboard" || page.startsWith("intelligence-"))
      loadProposals();
    setMessage("");
    setErrorMessage("");
  }

  // Contador só enxerga o financeiro da Mugô: qualquer outra página volta para a Visão geral.
  useEffect(() => {
    if (profile?.role !== "accountant" || ACCOUNTANT_PAGES.includes(activePage)) return;
    setActivePage("finance-summary");
    const path = pathForPage("finance-summary");
    if (path) window.history.replaceState({ page: "finance-summary" }, "", path);
  }, [profile?.role, activePage]);

  async function handleDocumentImported(imported) {
    setImportedEntity(imported);
    await loadProposals();
    setActivePage(
      imported.documentType === "proposal"
        ? "proposals"
        : imported.documentType === "other"
          ? "clients"
          : "contracts",
    );
  }

  function handleChange(event) {
    const { name, value } = event.target;

    if (name === "contract_signed") {
      setForm((current) => ({ ...current, [name]: value === "true" }));
      return;
    }

    setForm((current) => ({ ...current, [name]: value }));
  }

  function validateForm() {
    if (dataProvider === "supabase" && !form.client_id)
      return "Selecione um cliente existente.";
    if (dataProvider !== "supabase" && !form.client_name.trim())
      return "Nome do cliente é obrigatório.";
    if (!form.main_service.trim()) return "Serviço principal é obrigatório.";
    if (!form.proposal_status) return "Status da proposta é obrigatório.";
    if (!form.responsible_id) return "Responsável é obrigatório.";
    if (!form.setup_value && !form.monthly_value)
      return "Valor de implantação ou valor mensal obrigatórios.";
    return "";
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (proposalSubmitRef.current) return;
    setErrorMessage("");
    setMessage("");

    const validationError = validateForm();
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    proposalSubmitRef.current = true;
    setLoading(true);

    try {
      const record = {
        ...form,
        setup_value: form.setup_value || null,
        monthly_value: form.monthly_value || null,
        proposal_sent_date: form.proposal_sent_date || null,
        contract_start_date: form.contract_start_date || null,
        contract_end_date: form.contract_end_date || null,
      };

      if (editId) {
        const res = await updateProposal(editId, record);
        if (res && res.success) {
          setMessage("Proposta atualizada com sucesso.");
          await loadProposals();
        } else {
          throw new Error("Falha ao atualizar");
        }
      } else {
        const res = await createProposal(record);
        if (res && res.success) {
          setMessage("Proposta criada com sucesso.");
          await loadProposals();
        } else {
          throw new Error("Falha ao criar");
        }
      }

      resetForm();
      setFormDirty(false);
      setActivePage("proposals");
    } catch (error) {
      console.error(error);
      setErrorMessage(
        [
          error?.message,
          error?.code && `Código: ${error.code}`,
          error?.details && `Detalhes: ${error.details}`,
          error?.hint && `Orientação: ${error.hint}`,
        ]
          .filter(Boolean)
          .join(" · ") ||
          "Erro ao salvar proposta. Verifique os dados e tente novamente.",
      );
    } finally {
      proposalSubmitRef.current = false;
      setLoading(false);
    }
  }

  function handleEdit(proposal) {
    setForm({
      client_id: proposal.clientId || proposal.client_id || "",
      client_name: proposal.clientName || proposal.client_name || "",
      company: proposal.companyName || proposal.company || "",
      phone: proposal.clientDetails?.phone || proposal.phone || "",
      email: proposal.clientDetails?.email || proposal.email || "",
      main_service: proposal.mainService || proposal.main_service || "",
      extra_services: proposal.extra_services || "",
      setup_value: proposal.setupValue ?? proposal.setup_value ?? "",
      monthly_value: proposal.monthlyValue ?? proposal.monthly_value ?? "",
      proposal_sent_date: buildDateValue(
        proposal.sentAt || proposal.proposal_sent_date,
      ),
      responsible_id: proposal.responsibleId || "",
      proposal_status: proposal.status || proposal.proposal_status || "",
      contract_signed:
        proposal.hasContract ?? proposal.contract_signed ?? false,
      contract_term: proposal.contractTermMonths
        ? `${proposal.contractTermMonths} meses`
        : proposal.contract_term || "Sem contrato",
      contract_start_date: buildDateValue(proposal.contract_start_date),
      contract_end_date: buildDateValue(proposal.contract_end_date),
      proposal_file_url: proposal.proposal_file_url || "",
      contract_file_url: proposal.contract_file_url || "",
      canva_link: proposal.canva_link || "",
      notes: proposal.notes || "",
    });
    setEditId(proposal.id);
    setMessage("");
    setErrorMessage("");
    setActivePage("nova");
  }

  async function handleQuickUpdate(id, field, value) {
    setLoading(true);
    setErrorMessage("");

    try {
      const res = await updateProposal(id, { [field]: value });
      if (res && res.success) {
        await loadProposals();
      } else {
        throw new Error("Falha ao atualizar");
      }
    } catch (error) {
      console.error(error);
      setErrorMessage("Erro ao atualizar o registro.");
    } finally {
      setLoading(false);
    }
  }

  const intelligenceData = useMemo(
    () => ({
      proposals,
      contracts:
        dataProvider === "supabase"
          ? supabaseContracts
          : proposals.map((proposal) => ({
              ...proposal,
              status: proposal.contract_signed
                ? "active"
                : proposal.proposal_status,
              signed: Boolean(proposal.contract_signed),
              start_date: proposal.contract_start_date,
              end_date: proposal.contract_end_date,
              contract_services: proposal.main_service
                ? [{ service_name: proposal.main_service }]
                : [],
              clients: {
                company_name: proposal.company || proposal.client_name,
              },
            })),
      clients,
      installments,
      documents,
      documentAnalyses,
      events: commercialEvents,
      teamMembers,
      alerts: pulseAlerts,
    }),
    [
      proposals,
      supabaseContracts,
      clients,
      installments,
      documents,
      documentAnalyses,
      commercialEvents,
      teamMembers,
      pulseAlerts,
    ],
  );

  useEffect(() => {
    if (!hasLoaded || dataProvider !== "supabase") return undefined;
    let mounted = true;
    const canSynchronize = ["admin", "manager"].includes(profile?.role);
    const monitor = async () => {
      const syncPulseAlerts = pulseSyncUnavailable.current
          ? async () => {}
          : rawSyncPulseAlerts,
        generated = generatePulseAlerts({
          proposals,
          contracts: supabaseContracts,
          clients,
          installments,
          documents,
          events: commercialEvents,
          teamMembers,
        });
      try {
        if (canSynchronize) await syncPulseAlerts(generated);
        const persisted = await listPulseAlerts({ status: "all" });
        if (mounted) setPulseAlerts(persisted);
      } catch (error) {
        const missingRpc =
          error?.code === "PGRST202" ||
          error?.status === 404 ||
          /sync_pulse_alerts|schema cache/i.test(
            `${error?.message || ""} ${error?.details || ""}`,
          );
        if (missingRpc) {
          pulseSyncUnavailable.current = true;
          sessionStorage.setItem("mugo:pulse-sync-unavailable", "1");
        }
        if (mounted && canSynchronize)
          setPulseAlerts(
            generated.map((alert) => ({
              ...alert,
              id: alert.fingerprint,
              status: "open",
              detected_at: new Date().toISOString(),
            })),
          );
      }
    };
    monitor();
    const timer = canSynchronize ? setInterval(monitor, 300000) : null;
    return () => {
      mounted = false;
      if (timer) clearInterval(timer);
    };
  }, [
    hasLoaded,
    proposals,
    supabaseContracts,
    clients,
    installments,
    documents,
    commercialEvents,
    teamMembers,
    profile?.role,
  ]);

  async function refreshPulse() {
    try {
      setPulseAlerts(await listPulseAlerts({ status: "all" }));
    } catch {
      return;
    }
  }

  return (
    <div
      className={`app-shell${sidebarCollapsed ? " sidebar-collapsed" : ""}${whatsappDomainSection ? " whatsapp-shell" : ""}`}
    >
      <Sidebar
        activePage={activePage}
        onNavigate={handleNavigate}
        open={sidebarOpen}
        collapsed={sidebarCollapsed}
        onClose={() => setSidebarOpen(false)}
        onToggleCollapse={() => setSidebarCollapsed((current) => !current)}
      />
      <main
        className={`main-content${whatsappDomainSection ? " whatsapp-main" : ""}`}
      >
        {import.meta.env.VITE_WHATSAPP_DEMO_MODE === "true" && (
          <div className="demo-mode-banner" role="status">
            Modo demonstração: envios e automações estão desativados.
          </div>
        )}
        <PulseBell
          alerts={pulseAlerts}
          onOpen={() => handleNavigate("intelligence-attention")}
        />
        <div className="mobile-topbar">
          <button
            type="button"
            className="icon-button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Abrir menu"
          >
            <Menu size={20} />
          </button>
          <strong>Mugô CRM</strong>
          <span aria-hidden="true" />
        </div>
        <div className="content-container">
          {(!whatsappDomainSection || ["contacts","collections"].includes(activePage)) && <SectionTabs page={activePage} onNavigate={handleNavigate} force={Boolean(whatsappDomainSection)} />}
          {!whatsappDomainSection && (
            <GlobalSearch
              clients={clients}
              proposals={proposals}
              contracts={supabaseContracts}
              installments={installments}
              onOpen={(page) => handleNavigate(page)}
            />
          )}
          {loading && !hasLoaded ? (
            <PageSkeleton
              type={
                activePage === "nova"
                  ? "form"
                  : activePage === "proposals"
                    ? "proposals"
                    : "dashboard"
              }
            />
          ) : (
            <>
              {errorMessage &&
                activePage !== "nova" &&
                !activePage.startsWith("intelligence-") && (
                  <FeedbackMessage type="error">{errorMessage}</FeedbackMessage>
                )}
              {activePage === "dashboard" && (
                <>
                  <Dashboard
                    proposals={proposals.map((proposal) => ({
                      ...proposal,
                      proposal_status:
                        proposal.status === "won" ? "Fechada" : proposal.status,
                      contract_signed: Boolean(proposal.linkedContract?.signed),
                      contract_start_date:
                        proposal.linkedContract?.start_date || null,
                      contract_end_date:
                        proposal.linkedContract?.end_date || null,
                      contract_term: proposal.contractTermMonths
                        ? `${proposal.contractTermMonths} meses`
                        : "",
                      contract_file_url: proposal.linkedContract?.id || null,
                      setup_value: proposal.setupValue,
                      monthly_value: proposal.monthlyValue,
                      responsible_id: proposal.responsibleId,
                      main_service: proposal.mainService,
                    }))}
                    contracts={intelligenceData.contracts}
                    installments={installments}
                    clients={clients}
                    alerts={pulseAlerts}
                  />
                </>
              )}
              {activePage === "nova" && (
                <ProposalForm
                  form={form}
                  clients={clients}
                  structuredClients={dataProvider === "supabase"}
                  teamMembers={teamMembers}
                  onChange={handleChange}
                  onSubmit={handleSubmit}
                  loading={loading}
                  errors={errorMessage}
                  message={message}
                  editMode={Boolean(editId)}
                  onDirtyChange={setFormDirty}
                  onCancel={() => handleNavigate("proposals")}
                />
              )}
              {activePage === "proposals" && (
                <ProposalTable
                  key={importedEntity?.proposalId || "proposals"}
                  proposals={proposals}
                  onEdit={handleEdit}
                  onQuickUpdate={handleQuickUpdate}
                  loading={loading}
                  onNew={() => handleNavigate("nova")}
                  initialSelectedId={importedEntity?.proposalId}
                  onChanged={loadProposals}
                />
              )}
              {activePage === "contracts" && dataProvider === "legacy" && (
                <ContractsPage proposals={proposals} onEdit={handleEdit} />
              )}
              {activePage === "contracts" && dataProvider === "supabase" && (
                <SupabaseContractsPage />
              )}
              {activePage === "services" && <ServicesCatalogPage />}
              {activePage === "clients" && <ClientsPage />}
              {activePage === "commercial" && <CommercialPage onNavigate={handleNavigate} />}
              {activePage === "team" && (isAdmin?<TeamPage />:<FeedbackMessage type="error">A gestão de usuários é restrita a administradores.</FeedbackMessage>)}
              {activePage === "finance" && (
                <FinancialPageLayout
                  active={activePage}
                  onNavigate={handleNavigate}
                >
                  <FinancePage />
                </FinancialPageLayout>
              )}
              {activePage === "finance-summary" && (
                <FinancialPageLayout
                  active={activePage}
                  onNavigate={handleNavigate}
                >
                  <FinancialOverviewPage onNavigate={handleNavigate} />
                </FinancialPageLayout>
              )}
              {activePage === "accounts-payable" && (
                <FinancialPageLayout
                  active={activePage}
                  onNavigate={handleNavigate}
                >
                  <AccountsPayablePage />
                </FinancialPageLayout>
              )}
              {["finance-today","finance-week","finance-month"].includes(activePage) && (
                <FinancialPageLayout active={activePage} onNavigate={handleNavigate}>
                  <FinancialCalendarPage view={activePage.replace('finance-','')} />
                </FinancialPageLayout>
              )}
              {activePage === "financial-debts" && <FinancialPageLayout active={activePage} onNavigate={handleNavigate}><FinancialDebtsPage/></FinancialPageLayout>}
              {activePage === "freelance-cash" && <FinancialPageLayout active={activePage} onNavigate={handleNavigate}><FreelanceCashPage/></FinancialPageLayout>}
              {activePage === "finance-xray" && (isAdmin ? <FinancialPageLayout active={activePage} onNavigate={handleNavigate}><FinancialXRayPage/></FinancialPageLayout> : <FeedbackMessage type="error">O Raio-X financeiro é restrito a administradores.</FeedbackMessage>)}
              {activePage === "financial-goals" && <FinancialPageLayout active={activePage} onNavigate={handleNavigate}><ReservesPage/></FinancialPageLayout>}
              {activePage === "monthly-closing" && <FinancialPageLayout active={activePage} onNavigate={handleNavigate}><FinancialClosingPage/></FinancialPageLayout>}
              {activePage === "recurring-accounts" && (
                <FinancialPageLayout
                  active={activePage}
                  onNavigate={handleNavigate}
                >
                  <RecurringAccountsPage onNavigate={handleNavigate} />
                </FinancialPageLayout>
              )}
              {activePage === "cash-flow" && (
                <FinancialPageLayout
                  active={activePage}
                  onNavigate={handleNavigate}
                >
                  <CashFlowPage />
                </FinancialPageLayout>
              )}
              {whatsappDomainSection && (
                <WhatsAppPage
                  section={whatsappDomainSection}
                  page={activePage}
                  clients={clients}
                  contracts={intelligenceData.contracts}
                  installments={installments}
                  proposals={proposals}
                  onNavigate={handleNavigate}
                  onAskAI={() => setAssistantOpen(true)}
                  canWrite={canWrite}
                  isAdmin={isAdmin}
                />
              )}
              {activePage === "financial-reconciliation" && (
                <FinancialPageLayout
                  active={activePage}
                  onNavigate={handleNavigate}
                >
                  <FinancialReconciliationPage />
                </FinancialPageLayout>
              )}
              {activePage === "financial-reports" && (
                <FinancialPageLayout
                  active={activePage}
                  onNavigate={handleNavigate}
                >
                  <FinancialReportsPage />
                </FinancialPageLayout>
              )}
              {activePage === "accounting-export" && (
                <FinancialPageLayout
                  active={activePage}
                  onNavigate={handleNavigate}
                >
                  <AccountingExportPage />
                </FinancialPageLayout>
              )}
              {activePage === "client-contract-review" && (
                <ClientContractReviewPage />
              )}
              {activePage === "documents" && (
                <ImportDocumentPage onImported={handleDocumentImported} />
              )}
              {activePage === "diagnostic" && <SupabaseDiagnosticPage />}
              {activePage === "organization-settings" && (isAdmin?<OrganizationSettingsPage onNavigate={handleNavigate} />:<FeedbackMessage type="error">As configurações são restritas a administradores.</FeedbackMessage>)}
              {activePage === "integrations" && (isAdmin?<IntegrationsPage onNavigate={handleNavigate} />:<FeedbackMessage type="error">As integrações são restritas a administradores.</FeedbackMessage>)}
              {[
                "expense-categories",
                "cost-centers",
                "financial-accounts",
              ].includes(activePage) && (
                <FinancialSettingsPage section={activePage} />
              )}
              {activePage === "financial-import" && <FinancialImportPage />}
              {["softwares", "providers", "bank-accounts", "cards"].includes(
                activePage,
              ) && (
                <FinancialMasterDataPage
                  section={activePage}
                  onNavigate={handleNavigate}
                />
              )}
              {activePage === "client-duplicates" && <ClientDuplicatesPage />}
              {activePage === "financial-sanitation" && <FinancialSanitationPage />}
              {activePage === "commercial-trash" && <CommercialTrashPage />}
              {activePage === "commercial-integrity" && (
                <CommercialIntegrityPage />
              )}
              {activePage === "system-audit" && <SystemAuditPage />}
              {activePage === "crm-health" && <CrmHealthPage />}
              {activePage === "backup" && <BackupPage />}
              {activePage === "restore" && <RestorePage />}
              {activePage === "not-found" && <NotFoundPage />}
              {activePage === "advanced" && (isAdmin?<AdvancedToolsPage onNavigate={handleNavigate} />:<FeedbackMessage type="error">Ferramentas avançadas são restritas a administradores.</FeedbackMessage>)}
              {activePage === "ai-knowledge" && <AiKnowledgePage />}
              {activePage === "prospecting" && <ProspectingPage onNavigate={handleNavigate} />}
              {activePage === "email-campaigns" && <EmailCampaignsPage />}
              {activePage === "intelligence-attention" && (
                <PulseAlertsPage
                  alerts={pulseAlerts}
                  teamMembers={teamMembers}
                  onChanged={refreshPulse}
                  onNavigate={handleNavigate}
                />
              )}
              {activePage === "pulse-alerts" && (
                <PulseAlertsPage
                  alerts={pulseAlerts}
                  teamMembers={teamMembers}
                  onChanged={refreshPulse}
                  onNavigate={handleNavigate}
                />
              )}
              {["operations-today","operations-week","operations-calendar","operations-backlog","operations-history"].includes(activePage) && (canOperate?<OperationsHubPage view={({"operations-today":"today","operations-week":"week","operations-calendar":"month","operations-backlog":"backlog","operations-history":"history"})[activePage]} teamMembers={teamMembers} onNavigate={handleNavigate}/>:<FeedbackMessage type="error">Seu perfil não possui acesso à operação.</FeedbackMessage>)}
              {activePage === "performance" && <CommercialPerformancePage />}
              {activePage === "responsibilities" && <TeamPage />}
              {activePage.startsWith("intelligence-") &&
                !["intelligence-attention"].includes(
                  activePage,
                ) && (
                  <MugoIntelligencePage
                    data={intelligenceData}
                    loading={loading}
                    error={errorMessage || intelligenceError}
                    section={activePage.replace("intelligence-", "")}
                    onAskAI={() => setAssistantOpen(true)}
                  />
                )}
            </>
          )}
        </div>
        {!whatsappDomainSection && (
          <button
            type="button"
            className="assistant-trigger"
            onClick={() => setAssistantOpen(true)}
          >
            <Sparkles size={16} />
            Pergunte à Mugô
          </button>
        )}
        <MugoAssistantPanel
          open={assistantOpen}
          onClose={() => setAssistantOpen(false)}
          data={intelligenceData}
          activePage={activePage}
        />
        <VersionBadge />
      </main>
    </div>
  );
}
