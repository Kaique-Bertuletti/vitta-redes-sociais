"use client";
import PaidCampaigns from "./paid-campaigns";
import MarketingActions from "./marketing-actions";
import { useEffect, useState, type FormEvent } from "react";

const E = ["Albóre Portal do Morumbi", "Auge Morumbi", "Auge Panamby", "Átrio São Paulo", "Lift Estação Freguesia", "Vitta Vila Prudente", "Zona Sul"];
const S = ["A verificar", "Lead recebido", "Encaminhado ao corretor", "Em atendimento", "Sem retorno do cliente", "Visita agendada", "Visita realizada", "Em negociação", "Venda realizada", "Venda perdida", "Sem atendimento"];
const B = ["Corretor A", "Corretor B", "Corretor C"];
type Kind = "leads" | "pubs" | "campaigns" | "actions";
type Row = Record<string, string> & { id: string };
type DB = Record<Kind, Row[]>;
type LeadChannel = "digital_contact" | "plantao_visit";
const leadFields: Array<[string, string, (string[] | string)?]> = [
  ["name", "Nome do cliente"],
  ["phone", "Telefone (opcional para visita ao plantão)"],
  ["email", "E-mail"],
  ["development", "Empreendimento", E],
  ["lead_channel", "Categoria de entrada", ["digital_contact", "plantao_visit"]],
  ["captured_at", "Data de entrada", "date"],
  ["status", "Etapa comercial", S],
  ["broker", "Corretor responsável"],
  ["funnel_stage", "Etapa registrada no NAVE"],
  ["attendance_count", "Quantidade de atendimentos", "number"],
  ["appointment_count", "Quantidade de agendamentos", "number"],
  ["first_contact_at", "Data do primeiro contato", "date"],
  ["discard_reason", "Motivo de perda"],
  ["sale_value", "Valor da venda", "number"],
  ["notes", "Observações"]
];
const fields: Record<Exclude<Kind, "leads">, Array<[string, string, (string[] | string)?]>> = {
  pubs: [["name", "Título"], ["emp", "Empreendimento", E], ["date", "Data", "date"], ["format", "Formato", ["Reels", "Stories", "Carrossel", "Feed"]], ["status", "Status", ["Planejado", "Em produção", "Aguardando aprovação", "Aprovado", "Publicado"]], ["owner", "Responsável"], ["link", "Link da publicação"]],
  campaigns: [["name", "Campanha"], ["emp", "Empreendimento", E], ["date", "Data", "date"], ["platform", "Plataforma", ["Meta Ads", "Google Ads", "Outros"]], ["budget", "Orçamento", "number"], ["spent", "Investido", "number"], ["results", "Leads pagos", "number"]],
  actions: [["name", "Ação"], ["category", "Categoria"], ["emp", "Empreendimento", ["", ...E]], ["date", "Data", "date"], ["owner", "Responsável"], ["note", "Descrição"], ["link", "Evidência / link"]]
};
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const addedActions: Row[] = [
  { id: "action-2026-confraternizacao", name: "Produção de vídeo institucional de fim de ano para a confraternização", emp: "", date: "", owner: "", category: "Institucional", note: "", link: "" },
  { id: "action-2026-painel-led", name: "Atualização do vídeo do painel de LED da Zona Sul", emp: "Zona Sul", date: "", owner: "", category: "Comunicação visual", note: "", link: "" },
  { id: "action-2026-obras-youtube", name: "Produção de vídeos de evolução de obras em formato horizontal para o YouTube", emp: "", date: "", owner: "", category: "Produção audiovisual", note: "", link: "" },
  { id: "action-2026-estudio-adolfo", name: "Gravação de vídeos com os corretores no Estúdio da Adolfo", emp: "", date: "", owner: "", category: "Produção de conteúdo", note: "", link: "" }
];
const seed = (): DB => {
  const date = today();
  return {
    leads: [],
    pubs: [{ id: "P1", name: "Evolução de obras", emp: E[1], date, format: "Reels", status: "Planejado" }],
    campaigns: [{ id: "C1", name: "Campanha demonstrativa", emp: E[2], date, platform: "Meta Ads", budget: "2000", spent: "1200", results: "20" }],
    actions: [{ id: "A1", name: "Produção audiovisual", emp: E[1], date, owner: "Marketing", note: "Exemplo de ação realizada" }]
  };
};
const fmt = (n: unknown) => typeof n === "number" ? n.toLocaleString("pt-BR") : "—";
const money = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const channelLabel = (v: string) => v === "plantao_visit" ? "Visita ao plantão" : "Lead digital";
type Live = { crescimento?: { atual?: { ganhos: number; perdas: number; liquido: number } | null }; perfil?: { followers_count?: number; username?: string }; totais?: Record<string, number>; postsNoPeriodo?: number; periodo?: { de: string; ate: string }; erro?: string };
type ApiLead = {
  id: string; name: string; phone: string | null; email: string | null; development: string;
  source: string; status: string; broker: string | null; captured_at: string | null; notes: string | null;
  sale_value: number | null; created_at: string; lead_channel: LeadChannel; nave_uuid: string | null;
  funnel_stage: string | null; discard_reason: string | null; attendance_count: number | null;
  appointment_count: number | null; first_contact_at: string | null;
};
const fromApi = (x: ApiLead): Row => ({
  id: x.id, name: x.name, phone: x.phone || "", email: x.email || "", development: x.development,
  emp: x.development, source: x.source, origin: x.source, lead_channel: x.lead_channel || "digital_contact",
  status: x.status, broker: x.broker || "", captured_at: x.captured_at?.slice(0, 10) || "",
  date: x.captured_at?.slice(0, 10) || x.created_at.slice(0, 10), notes: x.notes || "", note: x.notes || "",
  sale_value: x.sale_value == null ? "" : String(x.sale_value), nave_uuid: x.nave_uuid || "",
  funnel_stage: x.funnel_stage || "", discard_reason: x.discard_reason || "", reason: x.discard_reason || "",
  attendance_count: x.attendance_count == null ? "" : String(x.attendance_count),
  appointment_count: x.appointment_count == null ? "" : String(x.appointment_count),
  first_contact_at: x.first_contact_at?.slice(0, 10) || ""
});
export default function Hub(props: { mode: "overview" | Kind | "pipeline" }) {
  return props.mode === "actions" ? <MarketingActions /> : <LegacyHub {...props} />;
}
function LegacyHub({ mode }: { mode: "overview" | Kind | "pipeline" }) {
  const [db, setDb] = useState<DB | null>(null), [leads, setLeads] = useState<Row[]>([]), [leadsLoading, setLeadsLoading] = useState(false), [leadsError, setLeadsError] = useState("");
  const [emp, setEmp] = useState(""), [month, setMonth] = useState(""), [query, setQuery] = useState(""), [status, setStatus] = useState("");
  const [channel, setChannel] = useState(""), [modal, setModal] = useState<{ kind: Kind; row: Row } | null>(null);
  const [live, setLive] = useState<Live | null>(null), [message, setMessage] = useState(""), [updated, setUpdated] = useState("");
  const [refresh, setRefresh] = useState(0), [loading, setLoading] = useState(false), [saving, setSaving] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("vitta-hub-v2-demo") || "null");
      const base = saved || seed();
      const previousActions: Row[] = Array.isArray(base.actions) ? base.actions : seed().actions;
      const actions = [...previousActions, ...addedActions.filter(action => !previousActions.some(row => row.id === action.id || String(row.name || "").trim().toLowerCase() === action.name.toLowerCase()))];
      setDb({ ...seed(), ...base, actions, leads: [] });
    } catch { const initial = seed(); setDb({ ...initial, actions: [...initial.actions, ...addedActions] }); }
    setMonth(mode === "actions" ? "" : today().slice(0, 7));
  }, []);
  useEffect(() => {
    if (!["overview", "leads", "pipeline"].includes(mode)) return;
    let active = true;
    async function loadLeads() {
      setLeadsLoading(true); setLeadsError("");
      try {
        const response = await fetch("/api/organic-leads", { cache: "no-store" });
        const json = await response.json();
        if (!response.ok) throw new Error(json.error || "Não foi possível consultar os leads.");
        if (active) setLeads(Array.isArray(json.rows) ? json.rows.map(fromApi) : []);
      } catch (error) {
        if (active) setLeadsError(error instanceof Error ? error.message : "Falha ao consultar os leads.");
      } finally { if (active) setLeadsLoading(false); }
    }
    loadLeads();
    return () => { active = false; };
  }, [mode, refresh]);
  useEffect(() => {
    if (mode !== "overview") return;
    let active = true; let busy = false; const controller = new AbortController();
    async function load() {
      if (busy) return; busy = true; setLoading(true);
      try {
        const response = await fetch("/api/instagram?dias=30", { cache: "no-store", signal: controller.signal });
        const json = await response.json();
        if (!response.ok) throw new Error("Dados da Meta indisponíveis");
        if (active) { setLive(json); setUpdated(new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })); setMessage(""); }
      } catch { if (active) setMessage("Não foi possível atualizar a Meta. Dados anteriores, se houver, mantidos."); }
      finally { busy = false; if (active) setLoading(false); }
    }
    load(); const timer = setInterval(() => { if (document.visibilityState === "visible") load(); }, 900000);
    return () => { active = false; controller.abort(); clearInterval(timer); };
  }, [mode, refresh]);
  if (!db) return <main className="hub-main">Carregando…</main>;
  const localFiltered = (k: Exclude<Kind, "leads">) => db[k].filter(r => (!emp || r.emp === emp) && (!month || r.date.startsWith(month)));
  const p = localFiltered("pubs"), c = localFiltered("campaigns"), a = localFiltered("actions");
  const l = leads.filter(r => (!emp || r.development === emp) && (!month || r.date.startsWith(month)));
  const digital = l.filter(r => r.lead_channel !== "plantao_visit"), visits = l.filter(r => r.lead_channel === "plantao_visit");
  const sold = l.filter(r => r.status === "Venda realizada").length;
  const sum = (key: string) => c.reduce((total, row) => total + Number(row[key] || 0), 0);
  const cards = (items: [string, string | number][]) => <div className="hub-grid">{items.map(([title, value]) => <div className="hub-card" key={title}>{title}<strong>{value}</strong></div>)}</div>;
  const open = (kind: Kind, row?: Row) => setModal({ kind, row: row || { id: "", date: today(), captured_at: today(), emp: emp || E[0], development: emp || E[0], lead_channel: "digital_contact" } });
  const persist = (next: DB) => { setDb(next); localStorage.setItem("vitta-hub-v2-demo", JSON.stringify(next)); };
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!modal || !db) return;
    const { kind, row } = modal;
    const values = Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>;
    setSaving(true);
    try {
      if (kind === "leads") {
        const payload = {
          id: row.id || undefined, name: values.name, phone: values.phone || null, email: values.email || null,
          development: values.development, lead_channel: values.lead_channel || "digital_contact",
          captured_at: values.captured_at || null, status: values.status, broker: values.broker || null,
          funnel_stage: values.funnel_stage || null, attendance_count: values.attendance_count === "" ? null : Number(values.attendance_count),
          appointment_count: values.appointment_count === "" ? null : Number(values.appointment_count),
          first_contact_at: values.first_contact_at || null, discard_reason: values.discard_reason || null,
          sale_value: values.sale_value === "" ? null : Number(values.sale_value), notes: values.notes || null,
          source: "Instagram orgânico", nave_uuid: values.nave_uuid || null
        };
        const response = await fetch("/api/organic-leads", {
          method: row.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
        });
        const json = await response.json();
        if (!response.ok) throw new Error(json.error || "Não foi possível salvar o lead.");
        setModal(null); setRefresh(v => v + 1);
      } else {
        const record: Row = { ...row, ...values, id: row.id || crypto.randomUUID() };
        persist({ ...db, [kind]: row.id ? db[kind].map(x => x.id === row.id ? record : x) : [...db[kind], record] });
        setModal(null);
      }
    } catch (error) {
      alert(error instanceof Error ? error.message : "Erro ao salvar.");
    } finally { setSaving(false); }
  }
  const table = (kind: Exclude<Kind, "leads">, rows: Row[], keys: string[]) => <div className="hub-table"><table><thead><tr>{keys.map(key => <th key={key}>{fields[kind].find(field => field[0] === key)?.[1] || key}</th>)}<th>Ações</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}>{keys.map(key => <td key={key}>{row[key] || "—"}</td>)}<td><button className="secondary" onClick={() => open(kind, row)}>Editar</button></td></tr>)}</tbody></table>{!rows.length && <p>Sem registros neste período.</p>}</div>;
  const titles = { overview: "Visão geral", pubs: "Calendário editorial", leads: "Leads orgânicos", pipeline: "Pós-atendimento comercial", campaigns: "Campanhas e investimentos", actions: "Ações realizadas" };
  const monthValue = month || today().slice(0, 7), [year, monthNumber] = monthValue.split("-").map(Number), offset = new Date(year, monthNumber - 1, 1).getDay(), days = new Date(year, monthNumber, 0).getDate();
  const leadRows = l.filter(row => (!status || row.status === status) && (!channel || row.lead_channel === channel) && [row.name, row.development, row.broker, row.phone].join(" ").toLowerCase().includes(query.toLowerCase()));
  return <main className="hub-main">
    <header><h1>{titles[mode]}</h1>Marketing e performance · Vitta São Paulo</header>
    <div className="hub-note">Leads orgânicos: dados consultados no banco de dados. Os demais controles operacionais demonstrativos permanecem salvos neste navegador.</div>
    <div className="hub-tools">
      <select aria-label="Empreendimento" value={emp} onChange={event => setEmp(event.target.value)}><option value="">Todos os empreendimentos</option>{E.map(value => <option key={value}>{value}</option>)}</select>
      <input aria-label="Mês" type="month" value={month} onChange={event => setMonth(event.target.value)} />
    </div>
    {mode === "overview" && <>
      <section className="hub-panel"><h2>Instagram · dados da Meta</h2><p>Conta geral · últimos 30 dias, independente dos filtros operacionais.</p>{message && <p role="alert">{message}</p>}
        <div className="metric-toolbar"><span aria-live="polite">{updated ? `Última consulta: ${updated}` : "Aguardando consulta"} · atualização a cada 15 min</span><button type="button" className="metric-refresh" disabled={loading} onClick={() => setRefresh(value => value + 1)}>{loading ? "Atualizando…" : "↻ Atualizar agora"}</button></div>
        <h3 className="metric-heading">Crescimento da audiência</h3><div className="metric-grid">{([["Seguidores atuais", live?.perfil?.followers_count, "neutral"], ["Seguidores ganhos", live?.crescimento?.atual?.ganhos, "gain"], ["Seguidores perdidos", live?.crescimento?.atual?.perdas, "loss"], ["Crescimento líquido", live?.crescimento?.atual?.liquido, "net"]] as const).map(([label, value, kind]) => <div className={`hub-card metric-card ${kind}`} key={label}><span>{label}</span><strong>{fmt(value)}</strong></div>)}</div>
        <h3 className="metric-heading">Desempenho dos conteúdos</h3><div className="metric-grid">{([["Visualizações", live?.totais?.views], ["Alcance", live?.totais?.reach], ["Interações", live?.totais?.total_interactions], ["Contas engajadas", live?.totais?.accounts_engaged]] as const).map(([label, value]) => <div className="hub-card metric-card" key={label}><span>{label}</span><strong>{fmt(value)}</strong></div>)}</div><a href="/instagram">Ver gráficos e publicações do Instagram →</a></section>
      <PaidCampaigns compact />
      <h2>Leads orgânicos · Instagram</h2>{cards([["Leads digitais", digital.length], ["Visitas ao plantão", visits.length], ["Total consolidado", l.length], ["Vendas realizadas", sold]])}
      <section className="hub-panel"><h2>Resultados por categoria</h2><p>Contagem de registros no período e empreendimento selecionados.</p><div className="metric-grid"><div className="hub-card metric-card"><span>Conversão geral em vendas</span><strong>{l.length ? `${(sold / l.length * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "—"}</strong></div><div className="hub-card metric-card"><span>Vendas originadas digitalmente</span><strong>{digital.filter(row => row.status === "Venda realizada").length}</strong></div><div className="hub-card metric-card"><span>Vendas após visita ao plantão</span><strong>{visits.filter(row => row.status === "Venda realizada").length}</strong></div></div></section>
    </>}
    {mode === "pubs" && <section className="hub-panel"><button onClick={() => open("pubs")}>+ Nova publicação</button><div className="hub-calendar" style={{ marginTop: 15 }}>{["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map(value => <b key={value}>{value}</b>)}{Array.from({ length: offset }, (_, index) => <div key={`blank${index}`} />)}{Array.from({ length: days }, (_, index) => <div className="hub-day" key={index}>{index + 1}{p.filter(row => row.date === `${monthValue}-${String(index + 1).padStart(2, "0")}`).map(row => <button key={row.id} onClick={() => open("pubs", row)}>{row.name}</button>)}</div>)}</div>{table("pubs", p, ["date", "name", "emp", "format", "status"])}</section>}
    {mode === "leads" && <>
      {cards([["Leads digitais", digital.length], ["Visitas ao plantão", visits.length], ["Total consolidado", l.length], ["Vendas realizadas", sold]])}
      <section className="hub-panel"><h2>Origem das oportunidades</h2><p>As categorias são independentes e somadas no total consolidado. A visita ao plantão identifica clientes que chegaram presencialmente após impacto do Instagram orgânico.</p>
        <div className="hub-tools"><button onClick={() => open("leads")}>+ Novo registro</button><input placeholder="Buscar nome, empreendimento, telefone ou corretor" value={query} onChange={event => setQuery(event.target.value)} /><select value={channel} onChange={event => setChannel(event.target.value)}><option value="">Todas as categorias</option><option value="digital_contact">Leads digitais</option><option value="plantao_visit">Visitas ao plantão</option></select><select value={status} onChange={event => setStatus(event.target.value)}><option value="">Todas as etapas</option>{S.map(value => <option key={value}>{value}</option>)}</select><button className="secondary" onClick={() => setRefresh(value => value + 1)} disabled={leadsLoading}>{leadsLoading ? "Atualizando…" : "Atualizar dados"}</button></div>
        {leadsError && <p role="alert" className="paid-alert">{leadsError}</p>}
        {leadsLoading && <p>Consultando Supabase…</p>}
        <div className="hub-table"><table><thead><tr>{["Cliente", "Categoria", "Empreendimento", "Etapa", "Corretor", "Data"].map(value => <th key={value}>{value}</th>)}<th>Ações</th></tr></thead><tbody>{leadRows.map(row => <tr key={row.id}><td>{row.name}<br/><small>{row.phone || "Telefone não informado"}</small></td><td>{channelLabel(row.lead_channel)}</td><td>{row.development}</td><td>{row.status}</td><td>{row.broker || "—"}</td><td>{row.date || "—"}</td><td><button className="secondary" onClick={() => open("leads", row)}>Editar</button></td></tr>)}</tbody></table>{!leadsLoading && !leadRows.length && <p>Não há registros para os filtros selecionados.</p>}</div>
      </section>
    </>}
    {mode === "pipeline" && <>
      <section className="hub-panel"><h2>Funil comercial</h2><div className="hub-grid">{S.map(stage => <div className="hub-card" key={stage}>{stage}<strong>{l.filter(row => row.status === stage).length}</strong></div>)}</div><p>Leads digitais: {digital.length} · Visitas ao plantão: {visits.length} · Total: {l.length}</p></section>
      <section className="hub-panel"><h2>Resultados por corretor</h2>{Array.from(new Set(l.map(row => row.broker).filter(Boolean))).map(broker => <p key={broker}>{broker} · {l.filter(row => row.broker === broker).length} oportunidades · {l.filter(row => row.broker === broker && row.status === "Venda realizada").length} vendas</p>)}{!l.some(row => row.broker) && <p>Os corretores serão exibidos quando os atendimentos forem atribuídos.</p>}</section>
    </>}
    {mode === "campaigns" && <><PaidCampaigns /><h2>Controle manual demonstrativo (separado da Meta)</h2>{cards([["Orçamento", money(sum("budget"))], ["Investido", money(sum("spent"))], ["Saldo", money(sum("budget") - sum("spent"))], ["Custo por lead pago", sum("results") ? money(sum("spent") / sum("results")) : "—"]])}<section className="hub-panel"><button onClick={() => open("campaigns")}>+ Nova campanha</button>{table("campaigns", c, ["name", "emp", "platform", "budget", "spent", "results"])}</section></>}
    {mode === "actions" && <section className="hub-panel"><button onClick={() => open("actions")}>+ Nova ação</button>{a.map(row => <div className="hub-card" key={row.id}><small>{row.date || "Data não informada"} · {row.emp || "Empreendimento não informado"}</small><h3>{row.name}</h3>{row.category && <p>{row.category}</p>}<p>{row.note}</p><p>{row.owner}</p><button className="secondary" onClick={() => open("actions", row)}>Editar</button></div>)}</section>}
    {modal && <div className="hub-modal"><form onSubmit={save}><h2>{modal.row.id ? "Editar" : "Novo"} {modal.kind === "leads" ? "lead orgânico" : "registro demonstrativo"}</h2>
      {(modal.kind === "leads" ? leadFields : fields[modal.kind as Exclude<Kind, "leads">]).map(([key, label, type]) => <label key={key}>{label}
        {Array.isArray(type) ? <select name={key} defaultValue={modal.row[key] ?? (key === "lead_channel" ? "digital_contact" : type[0])}>{type.map(value => <option key={value} value={value}>{key === "lead_channel" ? channelLabel(value) : value || "Selecione"}</option>)}</select>
          : <input name={key} type={type || "text"} min={type === "number" ? 0 : undefined} step={type === "number" ? "any" : undefined} defaultValue={modal.row[key] || ""} required={modal.kind === "leads" ? ["name", "development", "status"].includes(key) : (modal.kind === "actions" ? key === "name" : ["name", "date", "budget", "spent", "results"].includes(key))} />}
      </label>)}
      {modal.kind === "leads" && <p className="hub-note">Para visitas ao plantão, o telefone é opcional. Para leads digitais, a API exige telefone.</p>}
      {modal.row.history && <pre style={{ whiteSpace: "pre-wrap" }}>{modal.row.history}</pre>}
      <div className="hub-tools"><button disabled={saving}>{saving ? "Salvando…" : "Salvar"}</button><button type="button" className="secondary" onClick={() => setModal(null)}>Cancelar</button></div>
    </form></div>}
  </main>;
}
