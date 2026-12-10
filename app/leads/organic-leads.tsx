'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { EditorialAccess } from '../publicacoes/access';
import './leads.css';

const stages = [
  'A verificar',
  'Lead recebido',
  'Encaminhado ao corretor',
  'Em atendimento',
  'Sem retorno do cliente',
  'Visita agendada',
  'Visita realizada',
  'Em negociação',
  'Venda realizada',
  'Venda perdida',
  'Sem atendimento',
];

const channels = [
  { value: 'digital_contact', label: 'Lead digital' },
  { value: 'plantao_visit', label: 'Visita ao plantão' },
] as const;

type LeadChannel = (typeof channels)[number]['value'];

type Lead = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  development: string;
  source: string;
  status: string;
  broker: string | null;
  captured_at: string | null;
  notes: string | null;
  sale_value: number | null;
  created_at: string;
  lead_channel: LeadChannel;
  nave_uuid: string | null;
  funnel_stage: string | null;
  discard_reason: string | null;
  attendance_count: number | null;
  appointment_count: number | null;
  first_contact_at: string | null;
};

type Draft = {
  id: string;
  name: string;
  phone: string;
  email: string;
  development: string;
  lead_channel: LeadChannel;
  status: string;
  broker: string;
  captured_at: string;
  notes: string;
  sale_value: string;
  nave_uuid: string;
  funnel_stage: string;
  discard_reason: string;
  attendance_count: string;
  appointment_count: string;
  first_contact_at: string;
};

const blank: Draft = {
  id: '',
  name: '',
  phone: '',
  email: '',
  development: '',
  lead_channel: 'digital_contact',
  status: 'A verificar',
  broker: '',
  captured_at: '',
  notes: '',
  sale_value: '',
  nave_uuid: '',
  funnel_stage: '',
  discard_reason: '',
  attendance_count: '',
  appointment_count: '',
  first_contact_at: '',
};

const brl = (value: number) =>
  value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const fmt = (value: string | null) =>
  value
    ? new Date(value).toLocaleDateString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
      })
    : 'Não informada';

const dateInput = (value: string | null) =>
  value
    ? new Date(value).toLocaleDateString('en-CA', {
        timeZone: 'America/Sao_Paulo',
      })
    : '';

const channelLabel = (value: LeadChannel) =>
  value === 'plantao_visit' ? 'Visita ao plantão' : 'Lead digital';

const asNumber = (value: string) =>
  value.trim() === '' ? null : Number(value);

export default function OrganicLeads() {
  return (
    <EditorialAccess allowGuest persistent leadsMode>
      {(role) => <LeadsContent key={role} role={role} />}
    </EditorialAccess>
  );
}

function LeadsContent({ role }: { role: string }) {
  const [rows, setRows] = useState<Lead[]>([]);
  const [groups, setGroups] = useState<{development:string;lead_channel:LeadChannel;status:string;count:number;vgv:number}[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [detailed, setDetailed] = useState(false);
  const [brokerFilter, setBrokerFilter] = useState('');
  const [project, setProject] = useState('');
  const [status, setStatus] = useState('');
  const [channel, setChannel] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const allowed = ['admin', 'marketing', 'diretoria'].includes(role);
  const canEdit = ['admin', 'marketing'].includes(role);
  const guest = !allowed;
  const masked = guest && !detailed;

  async function load() {
    setLoading(true);
    setError('');
    try {
      if (!guest) { const session = await fetch('/api/editorial-login',{method:'PUT',cache:'no-store'}); if (!session.ok) throw new Error('Sessão indisponível.'); }
      const response = await fetch(guest ? '/api/organic-leads?public=1' : '/api/organic-leads', { cache: 'no-store' });
      const json = await response.json();
      if (!response.ok || !Array.isArray(json.rows) || (guest && json.detailed !== true && !Array.isArray(json.groups))) {
        throw new Error(json.error || 'Falha na consulta dos leads.');
      }
      setDetailed(guest && json.detailed === true);
      setRows(json.rows); setGroups(guest && json.detailed !== true ? json.groups : []);
    } catch (cause) {
      setDetailed(false);
      setRows([]);
      setGroups([]);
      setError(
        cause instanceof Error ? cause.message : 'Falha na consulta dos leads.',
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [role]);

  const projects = useMemo(
    () => Array.from(new Set((masked ? groups : rows).map((row) => row.development))).sort(),
    [rows, groups, masked],
  );

  const brokerName = (row: Lead) => row.broker?.trim() || 'Sem corretor atribuído';
  const brokers = Array.from(new Set(rows.map(brokerName))).sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const filtered = rows.filter(
    (row) =>
      (!project || row.development === project) &&
      (!status || row.status === status) &&
      (!channel || row.lead_channel === channel) &&
      (masked || !brokerFilter || brokerName(row) === brokerFilter) &&
      (!query ||
        (masked ? row.development.toLowerCase().includes(query.toLowerCase()) : [
          row.name,
          row.phone || '',
          row.email || '',
          row.development,
          row.broker || '',
          row.nave_uuid || '',
        ].some((value) => value.toLowerCase().includes(query.toLowerCase())))),
  );

  const metricRows = masked ? groups.filter(g => (!project || g.development === project) && (!status || g.status === status) && (!channel || g.lead_channel === channel) && (!query || g.development.toLowerCase().includes(query.toLowerCase()))) : filtered.map(r=>({development:r.development,lead_channel:r.lead_channel,status:r.status,count:1,vgv:Number(r.sale_value || 0)}));
  const count = (items: typeof metricRows) => items.reduce((n,r)=>n+r.count,0);
  const digital = metricRows.filter(r=>r.lead_channel !== 'plantao_visit');
  const visits = metricRows.filter(r=>r.lead_channel === 'plantao_visit');
  const sold = metricRows.filter(r=>r.status === 'Venda realizada');
  const digitalSales = digital.filter(r=>r.status === 'Venda realizada');
  const visitSales = visits.filter(r=>r.status === 'Venda realizada');
  const confirmedLosses = metricRows.filter(r=>r.status === 'Venda perdida');
  const total = count(metricRows);
  const confirmedConversion = total ? `${((count(sold)/total)*100).toFixed(1).replace('.', ',')}%` : '—';
  const confirmedVgv = sold.reduce((n,r)=>n+r.vgv,0);

  function edit(row: Lead) {
    setNotice('');
    setDraft({
      id: row.id,
      name: row.name,
      phone: row.phone || '',
      email: row.email || '',
      development: row.development,
      lead_channel: row.lead_channel || 'digital_contact',
      status: row.status,
      broker: row.broker || '',
      captured_at: dateInput(row.captured_at),
      notes: row.notes || '',
      sale_value: row.sale_value == null ? '' : String(row.sale_value),
      nave_uuid: row.nave_uuid || '',
      funnel_stage: row.funnel_stage || '',
      discard_reason: row.discard_reason || '',
      attendance_count:
        row.attendance_count == null ? '' : String(row.attendance_count),
      appointment_count:
        row.appointment_count == null ? '' : String(row.appointment_count),
      first_contact_at: dateInput(row.first_contact_at),
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy || !canEdit) return;

    if (draft.lead_channel === 'digital_contact' && !draft.phone.trim()) {
      setNotice('Informe o telefone para leads digitais.');
      return;
    }

    setBusy(true);
    setNotice('');
    try {
      const session = await fetch('/api/editorial-login',{method:'PUT',cache:'no-store'}); if (!session.ok) throw new Error('Sessão indisponível.');
      const payload = {
        ...draft,
        phone: draft.phone.trim() || null,
        email: draft.email.trim() || null,
        broker: draft.broker.trim() || null,
        captured_at: draft.captured_at || null,
        first_contact_at: draft.first_contact_at || null,
        sale_value: asNumber(draft.sale_value),
        attendance_count: asNumber(draft.attendance_count),
        appointment_count: asNumber(draft.appointment_count),
        nave_uuid: draft.nave_uuid.trim() || null,
        funnel_stage: draft.funnel_stage.trim() || null,
        discard_reason: draft.discard_reason.trim() || null,
        notes: draft.notes.trim() || null,
        source: 'Instagram orgânico',
      };

      const response = await fetch('/api/organic-leads', {
        method: draft.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Falha ao salvar lead.');

      setDraft(null);
      await load();
      setNotice('Registro salvo no Supabase.');
    } catch (cause) {
      setNotice(
        cause instanceof Error ? cause.message : 'Falha ao salvar o registro.',
      );
    } finally {
      setBusy(false);
    }
  }

  const field = (
    key: keyof Draft,
    label: string,
    required = false,
    type = 'text',
  ) => (
    <label key={key}>
      {label}
      <input
        type={type}
        required={required}
        min={type === 'number' ? 0 : undefined}
        step={type === 'number' ? 'any' : undefined}
        value={draft?.[key] || ''}
        onChange={(event) =>
          setDraft((current) =>
            current ? { ...current, [key]: event.target.value } : current,
          )
        }
      />
    </label>
  );

  const metricCards: Array<[string, string | number]> = [
    ['Leads digitais', count(digital)],
    ['Visitas ao plantão', count(visits)],
    ['Total consolidado', total],
    ['Vendas confirmadas', count(sold)],
    ['Perdas confirmadas', count(confirmedLosses)],
    ['Conversão confirmada / total', confirmedConversion],
    ['VGV confirmado', brl(confirmedVgv)],
  ];

  return (
    <main className="hub-main leads-real">
      <header>
        <h1>Leads orgânicos</h1>
        Instagram · Acompanhamento comercial · Vitta São Paulo
      </header>

      <div className="hub-note">
        Base compartilhada no Supabase. Leads digitais e visitas presenciais
        são contabilizados separadamente. Resultados desconhecidos não são
        considerados perdas.
      </div>

      <section className="hub-panel">
        <div className="hub-tools">
          {canEdit && <button
            onClick={() => {
              setNotice('');
              setDraft({ ...blank });
            }}
          >
            + Cadastrar lead
          </button>}
          <button
            className="secondary"
            onClick={() => void load()}
            disabled={loading}
          >
            {loading ? 'Atualizando…' : 'Atualizar'}
          </button>
          <input
            aria-label="Buscar lead"
            placeholder={masked ? "Buscar empreendimento" : "Buscar nome, telefone, e-mail ou corretor"}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <select
            aria-label="Empreendimento"
            value={project}
            onChange={(event) => setProject(event.target.value)}
          >
            <option value="">Todos os empreendimentos</option>
            {projects.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
          <select
            aria-label="Categoria de entrada"
            value={channel}
            onChange={(event) => setChannel(event.target.value)}
          >
            <option value="">Todas as categorias</option>
            {channels.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          {!masked && <select aria-label="Corretor responsável" value={brokerFilter} onChange={e=>setBrokerFilter(e.target.value)}>
            <option value="">Todos os corretores</option>
            {brokers.map(b=><option key={b} value={b}>{b}</option>)}
          </select>}
          <select
            aria-label="Status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">Todas as etapas</option>
            {stages.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <p>Carregando dados reais do Supabase…</p>
        ) : error ? (
          <p role="alert">
            {error} {!guest && "Entre novamente se a sessão expirou."}
          </p>
        ) : (
          <>
            <div className="hub-grid leads-kpis">
              {metricCards.map(([label, value]) => (
                <div className="hub-card" key={label}>
                  {label}
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <p className="leads-muted">
              A conversão representa vendas confirmadas divididas pelo total
              filtrado. O VGV soma apenas valores de venda informados.
            </p>
          </>
        )}
      </section>

      {!loading && !error && (
        <>
          <section className="hub-panel">
            <h2>Desempenho por categoria</h2>
            <div className="hub-grid">
              {channels.map((item) => {
                const categoryRows =
                  item.value === 'plantao_visit' ? visits : digital;
                const categorySold =
                  item.value === 'plantao_visit' ? visitSales : digitalSales;
                const conversion = count(categoryRows)
                  ? `${((count(categorySold) / count(categoryRows)) * 100)
                      .toFixed(1)
                      .replace('.', ',')}%`
                  : '—';
                return (
                  <div className="hub-card" key={item.value}>
                    <b>{item.label}</b>
                    <strong>{count(categoryRows)} oportunidades</strong>
                    <span>{count(categorySold)} vendas · conversão {conversion}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="hub-panel">
            <h2>Leads por interesse</h2>
            {projects
              .filter((value) => !project || value === project)
              .map((value) => {
                const projectCount = count(metricRows.filter(row => row.development === value));
                return (
                  <div key={value}>
                    <div className="leads-between">
                      <span>{value}</span>
                      <b>{projectCount}</b>
                    </div>
                    <div className="hub-bar">
                      <span
                        style={{
                          width: `${
                            total ? (projectCount / total) * 100 : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
          </section>

          <section className="hub-panel">
            <h2>Funil comercial</h2>
            <div className="hub-grid leads-kpis">
              {stages.map((stage) => (
                <div className="hub-card" key={stage}>
                  {stage}
                  <strong>
                    {count(metricRows.filter((row) => row.status === stage))}
                  </strong>
                </div>
              ))}
            </div>
          </section>

          {!masked && <section className="hub-panel">
            <h2>Desempenho por corretor</h2>
            <p className="leads-muted">Resultados dos leads filtrados, agrupados pelo corretor registrado. Conversão = vendas confirmadas / leads.</p>
            <div className="hub-table"><table><thead><tr><th>Corretor</th><th>Leads</th><th>Vendas</th><th>Conversão</th><th>VGV confirmado</th></tr></thead><tbody>
              {Array.from(new Set(filtered.map(brokerName))).sort((a,b)=>a.localeCompare(b,'pt-BR')).map(b=>{
                const assigned=filtered.filter(r=>brokerName(r)===b);
                const sales=assigned.filter(r=>r.status==='Venda realizada');
                return <tr key={b}><td>{b}</td><td>{assigned.length}</td><td>{sales.length}</td><td>{(sales.length/assigned.length*100).toFixed(1).replace('.',',')}%</td><td>{brl(sales.reduce((n,r)=>n+Number(r.sale_value||0),0))}</td></tr>;
              })}
            </tbody></table></div>
          </section>}
          <section className="hub-panel">
            <h2>Acompanhamento individual</h2>
            {masked && <p className="leads-muted">Identificação e contatos reservados à equipe autorizada.</p>}
            {guest && detailed && <p className="leads-muted">Consulta interna do Preview protegido. Entre para gerenciar os registros.</p>}
            <div className="hub-table">
              <table>
                <thead>
                  <tr>
                    {[
                      'Lead',
                      'Categoria',
                      'Telefone',
                      'E-mail',
                      'Interesse',
                      'Cadastro',
                      'Captação',
                      'Corretor',
                      'Etapa',
                      'Atendimentos',
                      'Agendamentos',
                      'VGV',
                      'Ação',
                    ].map((title) => (
                      <th key={title}>{title}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => (
                    <tr key={row.id}>
                      <td>
                        {row.name}
                        {row.nave_uuid && (
                          <>
                            <br />
                            <small>NAVE: {row.nave_uuid}</small>
                          </>
                        )}
                      </td>
                      <td>{channelLabel(row.lead_channel)}</td>
                      <td>{masked ? 'Reservado' : row.phone || 'Não informado'}</td>
                      <td>{masked ? 'Reservado' : row.email || 'Não informado'}</td>
                      <td>{row.development}</td>
                      <td>{masked ? 'Reservado' : fmt(row.created_at)}</td>
                      <td>{masked ? 'Reservado' : fmt(row.captured_at)}</td>
                      <td>{masked ? 'Reservado' : brokerName(row)}</td>
                      <td>
                        <span
                          className={`leads-status ${
                            row.status === 'Venda realizada'
                              ? 'sold'
                              : row.status === 'Venda perdida'
                                ? 'lost'
                                : ''
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td>{row.attendance_count ?? '—'}</td>
                      <td>{row.appointment_count ?? '—'}</td>
                      <td>{masked ? 'Reservado' : row.status === 'Venda realizada' && row.sale_value != null ? brl(Number(row.sale_value)) : '—'}</td>
                      <td>
                        {guest ? <span>Consulta</span> : <button
                          className="secondary"
                          onClick={() => edit(row)}
                        >
                          {canEdit ? "Ver / editar" : "Ver"}
                        </button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!filtered.length && <p>Nenhum lead encontrado.</p>}
            </div>
          </section>
        </>
      )}

      {notice && !draft && <p role="status">{notice}</p>}

      {draft && (
        <div
          className="hub-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Dados do lead"
        >
          <form onSubmit={save}>
            <h2>{draft.id ? 'Acompanhamento do lead' : 'Cadastrar lead'}</h2>
            <p>Origem: Instagram orgânico</p>

            <label>
              Categoria de entrada
              <select
                value={draft.lead_channel}
                onChange={(event) =>
                  setDraft((current) =>
                    current
                      ? {
                          ...current,
                          lead_channel: event.target.value as LeadChannel,
                        }
                      : current,
                  )
                }
              >
                {channels.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>

            {field('name', 'Nome do cliente', true)}
            {field(
              'phone',
              draft.lead_channel === 'digital_contact'
                ? 'Telefone (obrigatório)'
                : 'Telefone (opcional)',
              draft.lead_channel === 'digital_contact',
              'tel',
            )}
            {field('email', 'E-mail', false, 'email')}
            {field('development', 'Empreendimento ou região', true)}
            {field('captured_at', 'Data de entrada', false, 'date')}
            {field('broker', 'Corretor responsável')}

            <label>
              Status do atendimento
              <select
                value={draft.status}
                onChange={(event) =>
                  setDraft((current) =>
                    current ? { ...current, status: event.target.value } : current,
                  )
                }
              >
                {stages.map((stage) => (
                  <option key={stage}>{stage}</option>
                ))}
              </select>
            </label>

            {field('funnel_stage', 'Etapa original no NAVE')}
            {field('nave_uuid', 'Identificador do registro no NAVE')}
            {field('attendance_count', 'Quantidade de atendimentos', false, 'number')}
            {field('appointment_count', 'Quantidade de agendamentos', false, 'number')}
            {field('first_contact_at', 'Data do primeiro contato', false, 'date')}
            {field('discard_reason', 'Motivo da perda')}

            {draft.status === 'Venda realizada' &&
              field('sale_value', 'Valor da venda (R$)', false, 'number')}

            <label>
              Observações
              <textarea
                rows={4}
                maxLength={4000}
                value={draft.notes}
                onChange={(event) =>
                  setDraft((current) =>
                    current ? { ...current, notes: event.target.value } : current,
                  )
                }
              />
            </label>

            <p className="hub-note">
              Visitas ao plantão podem ser cadastradas sem telefone. Leads
              digitais exigem telefone. Registros importados do NAVE devem
              preservar o identificador original para evitar duplicidades.
            </p>

            {notice && <p role="alert">{notice}</p>}

            <div className="hub-tools">
              {canEdit && <button disabled={busy}>
                {busy ? 'Salvando…' : 'Salvar'}
              </button>}
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setDraft(null)}
              >
                Fechar
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
