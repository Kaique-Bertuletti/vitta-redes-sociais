import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { carregarPainel, lerPeriodo, ErroInstagram, type Metricas, type Painel } from "../../lib/instagram";
import { RefreshMetrics } from "../refresh-metrics";
import { GraficoDiario } from "../grafico";

export const maxDuration = 60;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const numero = new Intl.NumberFormat("pt-BR");
const porcento = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });

function dataLonga(d: string) {
  return new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${d}T12:00:00Z`)
  );
}

function dataPost(iso: string) {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }).format(
    new Date(iso)
  );
}

function variacao(atual: number, anterior: number) {
  if (!anterior) return null;
  return (atual - anterior) / anterior;
}

function Delta({ valor, texto }: { valor: number | null; texto: string }) {
  if (valor === null) return <div className="delta">Sem dados do período anterior</div>;
  const classe = valor > 0 ? "pos" : valor < 0 ? "neg" : "";
  const sinal = valor > 0 ? "+" : "";
  return (
    <div className={`delta ${classe}`}>
      {valor > 0 ? "↑ " : valor < 0 ? "↓ " : ""}{sinal}
      {porcento.format(valor)} {texto}
    </div>
  );
}

function Kpi(props: { rotulo: string; valor: string; delta?: ReactNode; dica?: string }) {
  return (
    <div className="kpi" title={props.dica}>
      <div className="rotulo">{props.rotulo}</div>
      <div className="valor">{props.valor}</div>
      {props.delta}
    </div>
  );
}

function Periodos({ painel, ativo }: { painel: Pick<Painel, "periodo">; ativo: string }) {
  const hoje = painel.periodo.ate;
  return (
    <nav className="periodos" aria-label="Escolher período">
      <div className="atalhos">
        {[7, 30, 90].map((d) => (
          <a key={d} href={`?dias=${d}`} className="atalho" aria-current={ativo === String(d) ? "page" : undefined}>
            {d} dias
          </a>
        ))}
      </div>
      <form className="intervalo" method="get">
        <label>
          De
          <input type="date" name="de" defaultValue={painel.periodo.de} max={hoje} required />
        </label>
        <label>
          Até
          <input type="date" name="ate" defaultValue={painel.periodo.ate} max={hoje} required />
        </label>
        <button type="submit" aria-current={ativo === "personalizado" ? "page" : undefined}>
          Ver período
        </button>
      </form>
    </nav>
  );
}

function Cabecalho({ usuario, seguidores }: { usuario?: string; seguidores?: number }) {
  const agora = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  return (
    <header className="gb-header">
      <div className="wrap">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="gb-logo gb-logo--claro" src="/marca-fundo-claro.png" alt="Grupo Bild — Bild e Vitta" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="gb-logo gb-logo--escuro" src="/marca-fundo-escuro.png" alt="Grupo Bild — Bild e Vitta" />
        <div className="meta">
          {usuario && (
            <a href={`https://www.instagram.com/${usuario}/`} target="_blank" rel="noreferrer">
              @{usuario}
            </a>
          )}
          {seguidores !== undefined && <span>{numero.format(seguidores)} seguidores</span>}
          <span>Consultado em {agora}</span><RefreshMetrics/>
        </div>
      </div>
    </header>
  );
}

function taxa(m: Metricas) {
  return m.reach ? m.accounts_engaged / m.reach : 0;
}

export default function Page({ searchParams }: Props) {
  return (
    <Suspense fallback={<Carregando />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

function Carregando() {
  return (
    <div className="painel-vitta">
      <header className="gb-header">
        <div className="wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="gb-logo gb-logo--claro" src="/marca-fundo-claro.png" alt="Grupo Bild — Bild e Vitta" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="gb-logo gb-logo--escuro" src="/marca-fundo-escuro.png" alt="Grupo Bild — Bild e Vitta" />
        </div>
      </header>
      <main className="wrap">
        <section className="hero">
          <span className="gb-faixa" aria-hidden="true" />
          <div>
            <h1>Instagram da Vitta</h1>
            <p>Buscando os dados na Meta…</p>
          </div>
        </section>
      </main>
    </div>
  );
}

async function Conteudo({ searchParams }: Props) {
  await connection(); // sempre busca dados novos a cada visita
  const params = await searchParams;
  const periodo = lerPeriodo(params);
  const ativo = params.de && params.ate ? "personalizado" : String(periodo.dias);

  let painel: Painel;
  try {
    painel = await carregarPainel(periodo);
  } catch (e) {
    const motivo = e instanceof ErroInstagram ? e.message : "Erro inesperado ao montar o painel.";
    return (
      <div className="painel-vitta">
        <Cabecalho />
        <main className="wrap">
          <section className="hero">
            <span className="gb-faixa" aria-hidden="true" />
            <div>
              <h1>Instagram da Vitta</h1>
            </div>
          </section>
          <Periodos painel={{ periodo }} ativo={ativo} />
          <section className="painel aviso" role="alert">
            <h2>Os dados do Instagram não carregaram</h2>
            <p>A Meta respondeu: {motivo}</p>
            <p>
              Confira se o token em Vercel → Settings → Environment Variables é o mais recente e, depois de trocá-lo,
              faça um Redeploy.
            </p>
          </section>
        </main>
      </div>
    );
  }

  const { totais, totaisAnteriores: ant, perfil, serie, posts } = painel;
  const comparacao = `vs. ${painel.periodo.dias} dias anteriores`;
  const aprox = painel.totaisAproximados ? "≈ " : "";
  const dicaAprox = painel.totaisAproximados
    ? "Para períodos acima de 30 dias, a Meta soma blocos de 30 dias; a mesma pessoa pode ser contada mais de uma vez."
    : undefined;
  const taxaAtual = taxa(totais);
  const taxaAnterior = taxa(ant);

  return (
    <div className="painel-vitta">
      <Cabecalho usuario={perfil.username} seguidores={perfil.followers_count} />

      <main className="wrap">
        <section className="hero">
          <span className="gb-faixa" aria-hidden="true" />
          <div>
            <h1>Instagram da Vitta</h1>
            <p>
              {dataLonga(painel.periodo.de)} a {dataLonga(painel.periodo.ate)} · {painel.periodo.dias}{" "}
              {painel.periodo.dias === 1 ? "dia" : "dias"}
            </p>
          </div>
        </section>

        <Periodos painel={painel} ativo={ativo} />

        <section className="kpis" aria-label="Resumo do período">
          <Kpi
            rotulo="Visualizações"
            valor={numero.format(totais.views)}
            delta={<Delta valor={variacao(totais.views, ant.views)} texto={comparacao} />}
            dica="Quantas vezes os posts, reels e stories foram exibidos."
          />
          <Kpi
            rotulo="Contas alcançadas"
            valor={aprox + numero.format(totais.reach)}
            delta={<Delta valor={variacao(totais.reach, ant.reach)} texto={comparacao} />}
            dica={dicaAprox ?? "Pessoas diferentes que viram o conteúdo ao menos uma vez."}
          />
          <Kpi
            rotulo="Interações"
            valor={numero.format(totais.total_interactions)}
            delta={<Delta valor={variacao(totais.total_interactions, ant.total_interactions)} texto={comparacao} />}
            dica="Curtidas, comentários, salvamentos, compartilhamentos e respostas."
          />
          <Kpi
            rotulo="Contas engajadas"
            valor={aprox + numero.format(totais.accounts_engaged)}
            delta={<Delta valor={variacao(totais.accounts_engaged, ant.accounts_engaged)} texto={comparacao} />}
            dica={dicaAprox ?? "Pessoas diferentes que interagiram com o conteúdo."}
          />
          <Kpi
            rotulo="Taxa de engajamento"
            valor={porcento.format(taxaAtual)}
            delta={
              <div className={`delta ${taxaAtual > taxaAnterior ? "pos" : taxaAtual < taxaAnterior ? "neg" : ""}`}>
                {taxaAnterior ? `${porcento.format(taxaAnterior)} no período anterior` : "Sem dados do período anterior"}
              </div>
            }
            dica="Contas engajadas divididas pelas contas alcançadas."
          />
        </section>

        <section className="painel">
          <h2>Conteúdos publicados no período</h2>
          <div className="kpis">
            <Kpi rotulo="Feed e Reels identificados" valor={numero.format(painel.postsNoPeriodo)} />
            <Kpi rotulo="Collabs recebidas identificadas" valor={numero.format(painel.collabsNoPeriodo)} />
            <Kpi rotulo="Stories coletados" valor={painel.stories.coletados === null ? "—" : numero.format(painel.stories.coletados)} />
            <Kpi rotulo="Stories históricos adicionais" valor={painel.stories.historicos === null || (painel.stories.parcial || !painel.collabsConsultaCompleta || !painel.postsConsultaCompleta) ? "—" : numero.format(painel.stories.historicos)} />
            <Kpi rotulo={(painel.stories.parcial || !painel.collabsConsultaCompleta || !painel.postsConsultaCompleta) ? "Conteúdos identificados (parcial)" : "Total de conteúdos identificados"} valor={painel.stories.coletados === null || painel.stories.historicos === null ? "—" : numero.format(painel.postsNoPeriodo + painel.stories.coletados + painel.stories.historicos)} />
          </div>
          <p className="nota">Feed e Reels identificados pela consulta própria e pela consulta de Collabs recebidas, sem duplicação. {!painel.collabsConsultaCompleta || !painel.postsConsultaCompleta ? "Consulta de publicações parcial; pode haver conteúdos ausentes." : ""} Os Insights gerais da conta não são somados aos resultados de Collabs. Stories: coleta automática e levantamento manual de 74 publicações entre 01/11 e 26/11/2026, incluindo Black November, sem dupla contagem.</p>
          {painel.stories.parcial && <p className="nota">O intervalo selecionado cobre apenas parte do levantamento manual. Selecione todo o período de 01/11 a 26/11 para contabilizá-lo; não há datas individuais disponíveis.</p>}
          {painel.stories.coletados === null && <p className="nota" role="alert">Contagem de Stories indisponível. O total consolidado não foi estimado.</p>}
        </section>

        <section className="painel growth-panel">
          <h2>Crescimento de seguidores</h2>
          <p className="nota">Dados da Meta · mesmo período selecionado acima. Traço indica dados indisponíveis.</p>
          <div className="metric-grid growth-grid">
            {([['Seguidores ganhos', 'ganhos'], ['Seguidores perdidos', 'perdas'], ['Crescimento líquido', 'liquido']] as const).map(([rotulo, chave]) => {
              const atual = painel.crescimento.atual?.[chave];
              const anterior = painel.crescimento.anterior?.[chave];
              const delta = atual !== undefined && anterior !== undefined ? atual - anterior : null;
              const tone = chave === 'ganhos' ? 'gain' : chave === 'perdas' || (atual ?? 0) < 0 ? 'loss' : 'neutral';
              const trend = delta === null || delta === 0 ? '' : (chave === 'perdas' ? delta < 0 : delta > 0) ? 'gain' : 'loss';
              const percent = delta !== null && anterior !== undefined && anterior > 0 ? delta / anterior : null;
              return <div className={`hub-card metric-card ${tone}`} key={chave}><span>{rotulo}</span><strong>{atual === undefined ? '—' : (atual > 0 ? chave === 'perdas' ? '−' : '+' : '') + numero.format(atual)}</strong><p className="metric-previous">{anterior === undefined ? 'Período anterior indisponível' : `Anterior: ${numero.format(anterior)}`}</p>{delta !== null && <p className={`metric-trend ${trend}`}>{delta > 0 ? '↑ +' : delta < 0 ? '↓ ' : ''}{numero.format(delta)}{percent !== null ? ` (${percent > 0 ? '+' : ''}${porcento.format(percent)})` : ''} vs. anterior</p>}</div>;
            })}
          </div>
          <h3>Evolução de seguidores por {painel.periodo.dias <= 7 ? 'dia' : 'blocos de até 7 dias'}</h3>
          <p className="nota">Intervalos sem resposta completa não são estimados.</p>
          <div className="growth-legend"><span><i className="gain-dot"/> Ganhos</span><span><i className="loss-dot"/> Perdas</span></div><div className="growth-chart">{painel.crescimento.serie.map(f => {
            const max = Math.max(1, ...painel.crescimento.serie.map(x => Math.max(x.valor?.ganhos ?? 0, x.valor?.perdas ?? 0)));
            return <div key={f.de} className="growth-row"><span>{f.de.slice(8)}/{f.de.slice(5,7)} – {f.ate.slice(8)}/{f.ate.slice(5,7)}</span>{f.valor ? <div><div className="growth-track"><span style={{width: `${100*f.valor.ganhos/max}%`,background:'var(--metric-gain)'}}/><b>{numero.format(f.valor.ganhos)}</b></div><div className="growth-track"><span style={{width: `${100*f.valor.perdas/max}%`,background:'var(--metric-loss)'}}/><b>{numero.format(f.valor.perdas)}</b></div></div> : <span>Indisponível</span>}</div>;
          })}</div>
        </section>

        <section className="painel">
          <h2>Visualizações e alcance por dia</h2>
          <GraficoDiario
            dias={serie}
            barras={{ chave: "views", rotulo: "Visualizações" }}
            linha={{ chave: "reach", rotulo: "Contas alcançadas" }}
          />
        </section>

        <section className="painel">
          <h2>Interações por dia</h2>
          <GraficoDiario
            dias={serie}
            barras={{ chave: "total_interactions", rotulo: "Interações" }}
            linha={{ chave: "accounts_engaged", rotulo: "Contas engajadas" }}
          />
        </section>

        <section className="painel">
          <h2>Top 10 · Publicações com maior engajamento</h2>
          {posts.length === 0 ? (
            <p className="vazio">Nenhuma publicação com total de interações disponível neste período.</p>
          ) : (
            <>
              <p className="nota">
                {`${posts.length} de ${painel.postsComInteracoes} publicações com total de interações disponível (${painel.postsNoPeriodo} identificadas). Ordenadas pelo engajamento acumulado dos posts publicados no período. Collabs com dados incompletos não entram no ranking.`}
              </p>
              <ol className="posts">
                {posts.map((post, i) => (
                  <li key={post.id} className="post">
                    <a href={post.link} target="_blank" rel="noreferrer" className="post-imagem">
                      {post.imagem ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={post.imagem} alt={post.legenda.slice(0, 80) || `${post.tipo} de ${dataPost(post.data)}`} loading="lazy" />
                      ) : (
                        <span className="sem-imagem">{post.tipo}</span>
                      )}
                    </a>
                    <div className="post-corpo">
                      <div className="post-meta">
                        <span className="post-tipo">#{i+1} · {post.tipo}{post.collab ? " · Collab" : ""}</span>
                        <span>{dataPost(post.data)}</span>
                      </div>
                      <p className="post-legenda">{post.legenda || "Sem legenda"}</p>
                      <dl className="post-numeros">
                        <div>
                          <dt>Visualizações</dt>
                          <dd>{post.visualizacoes === null ? "—" : numero.format(post.visualizacoes)}</dd>
                        </div>
                        <div>
                          <dt>Alcance</dt>
                          <dd>{post.alcance === null ? "—" : numero.format(post.alcance)}</dd>
                        </div>
                        <div>
                          <dt>Interações</dt>
                          <dd>{post.interacoes === null ? "—" : numero.format(post.interacoes)}</dd>
                        </div>
                      </dl>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      </main>

      <footer className="gb-footer">
        <div className="wrap">
          <span>Fonte: API do Instagram (Meta) · Grupo Bild, uso interno</span>
          <span>Consulta periódica enquanto o painel está aberto</span>
        </div>
      </footer>
    </div>
  );
}
