import { historicalStorySummary, HISTORICAL_STORIES } from "../app/publicacoes/story-history";

// Busca os dados do Instagram da Vitta na API da Meta.
// Roda só no servidor: o token nunca chega ao navegador de quem abre o painel.

const VERSAO_API = "v27.0";
const BASE = `https://graph.facebook.com/${VERSAO_API}`;
const FUSO = "-03:00"; // horário de Brasília
const MAX_DIAS = 90;
const DIA_MS = 86_400_000;

export const METRICAS = ["views", "reach", "accounts_engaged", "total_interactions"] as const;
export type Metrica = (typeof METRICAS)[number];
export type Metricas = Record<Metrica, number>;

export type Perfil = {
  username: string;
  name?: string;
  followers_count?: number;
  media_count?: number;
};

export type Dia = { data: string } & Metricas;

export type Post = {
  id: string;
  legenda: string;
  tipo: string;
  data: string;
  link: string;
  imagem?: string;
  curtidas: number;
  comentarios: number;
  visualizacoes: number | null;
  alcance: number | null;
  interacoes: number | null;
  collab?: boolean;
};

export type Periodo = { de: string; ate: string; dias: number };

export type Crescimento = { ganhos: number; perdas: number; liquido: number };
export type FaixaCrescimento = { de: string; ate: string; valor: Crescimento | null };
export type Painel = {
  crescimento: { atual: Crescimento | null; anterior: Crescimento | null; serie: FaixaCrescimento[] };
  periodo: Periodo;
  anterior: Periodo;
  perfil: Perfil;
  totais: Metricas;
  totaisAnteriores: Metricas;
  totaisAproximados: boolean;
  serie: Dia[];
  posts: Post[];
  postsNoPeriodo: number;
  collabsNoPeriodo: number;
  collabsConsultaCompleta: boolean;
  postsConsultaCompleta: boolean;
  postsComInteracoes: number;
  stories: StorySummary;
};

export class ErroInstagram extends Error {}

// ---------- datas ----------

function hojeEmSaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

function somarDias(data: string, dias: number): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / DIA_MS) + 1;
}

function inicioDoDia(data: string): number {
  return Math.floor(Date.parse(`${data}T00:00:00${FUSO}`) / 1000);
}

const DATA_VALIDA = /^\d{4}-\d{2}-\d{2}$/;

// Lê o período pedido na URL (?dias=7 ou ?de=2026-10-01&ate=2026-10-31).
export function lerPeriodo(params: Record<string, string | string[] | undefined>): Periodo {
  const hoje = hojeEmSaoPaulo();
  const limiteAntigo = somarDias(hoje, -730); // a Meta guarda cerca de 2 anos de métricas
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

  let de = um(params.de);
  let ate = um(params.ate);

  if (de && ate && DATA_VALIDA.test(de) && DATA_VALIDA.test(ate)) {
    if (de > ate) [de, ate] = [ate, de];
    if (ate > hoje) ate = hoje;
    if (de < limiteAntigo) de = limiteAntigo;
    if (diasEntre(de, ate) > MAX_DIAS) de = somarDias(ate, -(MAX_DIAS - 1));
    return { de, ate, dias: diasEntre(de, ate) };
  }

  const pedido = Number(um(params.dias));
  const dias = [7, 30, 90].includes(pedido) ? pedido : 30;
  return { de: somarDias(hoje, -(dias - 1)), ate: hoje, dias };
}

function periodoAnterior(p: Periodo): Periodo {
  const ate = somarDias(p.de, -1);
  return { de: somarDias(ate, -(p.dias - 1)), ate, dias: p.dias };
}

// ---------- chamadas à API ----------

function credenciais() {
  const token = (process.env.VERCEL_ENV === "preview" ? process.env.INSTAGRAM_PREVIEW_ACCESS_TOKEN : process.env.INSTAGRAM_ACCESS_TOKEN)?.trim();
  const conta = process.env.INSTAGRAM_ACCOUNT_ID?.trim();
  if (!token || !conta) {
    throw new ErroInstagram(
      "As variáveis INSTAGRAM_ACCESS_TOKEN e INSTAGRAM_ACCOUNT_ID não estão configuradas na Vercel."
    );
  }
  return { token, conta };
}

type RespostaErro = { error?: { message?: string } };

async function chamar<T>(caminho: string, params: Record<string, string>, revalidar: number): Promise<T> {
  const { token } = credenciais();
  const url = new URL(`${BASE}/${caminho}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  // O token vai no cabeçalho, nunca na URL.
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    next: { revalidate: revalidar },
    signal: AbortSignal.timeout(8000),
  });
  const json = (await res.json()) as T & RespostaErro;
  if (!res.ok || json.error) {
    throw new ErroInstagram(`A API da Meta respondeu com erro ${res.status}.`);
  }
  return json;
}

type RespostaInsights = { data: { name: string; total_value?: { value: number } }[] };

function vazio(): Metricas {
  return { views: 0, reach: 0, accounts_engaged: 0, total_interactions: 0 };
}

async function metricasEntre(desde: number, ate: number, revalidar: number): Promise<Metricas> {
  const { conta } = credenciais();
  const agora = Math.floor(Date.now() / 1000);
  const json = await chamar<RespostaInsights>(
    `${conta}/insights`,
    {
      metric: METRICAS.join(","),
      metric_type: "total_value",
      period: "day",
      since: String(desde),
      until: String(Math.min(ate, agora)),
    },
    revalidar
  );
  const m = vazio();
  for (const item of json.data) {
    if ((METRICAS as readonly string[]).includes(item.name)) {
      m[item.name as Metrica] = item.total_value?.value ?? 0;
    }
  }
  return m;
}

// Roda as tarefas em paralelo, poucas por vez, para não estourar o limite da Meta.
async function emLotes<T, R>(itens: T[], tamanho: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const saida: R[] = new Array(itens.length);
  let proximo = 0;
  async function trabalhador() {
    while (proximo < itens.length) {
      const i = proximo++;
      saida[i] = await fn(itens[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(tamanho, itens.length) }, trabalhador));
  return saida;
}

function cacheDoDia(data: string, hoje: string): number {
  if (data === hoje) return 900; // hoje: 15 min
  if (diasEntre(data, hoje) <= 3) return 3600; // dias recentes ainda são ajustados pela Meta
  return 21_600; // dias antigos: 6 h
}

async function serieDiaria(p: Periodo): Promise<Dia[]> {
  const hoje = hojeEmSaoPaulo();
  const datas = Array.from({ length: p.dias }, (_, i) => somarDias(p.de, i));
  return emLotes(datas, 6, async (data) => ({
    data,
    ...(await metricasEntre(inicioDoDia(data), inicioDoDia(somarDias(data, 1)), cacheDoDia(data, hoje))),
  }));
}

// A Meta aceita no máximo 30 dias por consulta; períodos maiores são somados em blocos.
async function totaisDoPeriodo(p: Periodo): Promise<{ totais: Metricas; aproximado: boolean }> {
  const blocos: [string, string][] = [];
  for (let inicio = p.de; inicio <= p.ate; inicio = somarDias(inicio, 30)) {
    const fim = somarDias(inicio, 29) < p.ate ? somarDias(inicio, 29) : p.ate;
    blocos.push([inicio, fim]);
  }
  const partes = await Promise.all(
    blocos.map(([a, b]) => metricasEntre(inicioDoDia(a), inicioDoDia(somarDias(b, 1)), 3600))
  );
  const totais = vazio();
  for (const parte of partes) for (const k of METRICAS) totais[k] += parte[k];
  return { totais, aproximado: blocos.length > 1 };
}

async function perfil(): Promise<Perfil> {
  const { conta } = credenciais();
  return chamar<Perfil>(conta, { fields: "username,name,followers_count,media_count" }, 3600);
}

type MidiaBruta = {
  id: string;
  caption?: string;
  media_type: string;
  media_product_type?: string;
  timestamp: string;
  permalink: string;
  thumbnail_url?: string;
  media_url?: string;
  like_count?: number;
  comments_count?: number;
  total_views_count?: number;
  shares_count?: number;
  saved_count?: number;
  username?: string;
};

type InsightsDaMidia = { data: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] };

async function metricasDoPost(id: string): Promise<Pick<Post, "visualizacoes" | "alcance" | "interacoes">> {
  const valor = (json: InsightsDaMidia, nome: string) => {
    const item = json.data.find((d) => d.name === nome);
    return item?.total_value?.value ?? item?.values?.[0]?.value ?? null;
  };
  for (const lista of ["views,reach,total_interactions", "views,reach"]) {
    try {
      const json = await chamar<InsightsDaMidia>(`${id}/insights`, { metric: lista }, 3600);
      return {
        visualizacoes: valor(json, "views"),
        alcance: valor(json, "reach"),
        interacoes: valor(json, "total_interactions"),
      };
    } catch {
      // alguns formatos não aceitam todas as métricas; tenta a lista menor
    }
  }
  return { visualizacoes: null, alcance: null, interacoes: null };
}

function nomeDoTipo(m: MidiaBruta): string {
  if (m.media_product_type === "REELS") return "Reels";
  if (m.media_type === "CAROUSEL_ALBUM") return "Carrossel";
  if (m.media_type === "VIDEO") return "Vídeo";
  return "Foto";
}

async function postsDoPeriodo(p: Periodo): Promise<{ posts: Post[]; total: number; collabs: number; collabsComplete: boolean; ownComplete: boolean; rankedCount: number }> {
  const { conta } = credenciais();
  const desde = inicioDoDia(p.de) * 1000;
  const ate = inicioDoDia(somarDias(p.ate, 1)) * 1000;
  const encontrados: MidiaBruta[] = [];
  let cursor: string | undefined;
  let ownComplete = false;

  for (let pagina = 0; pagina < 6; pagina++) {
    const params: Record<string, string> = {
      fields:
        "id,caption,media_type,media_product_type,timestamp,permalink,thumbnail_url,media_url,like_count,comments_count",
      limit: "50",
    };
    if (cursor) params.after = cursor;
    const json = await chamar<{ data: MidiaBruta[]; paging?: { cursors?: { after?: string }; next?: string } }>(
      `${conta}/media`,
      params,
      900
    );
    for (const m of json.data) {
      const t = Date.parse(m.timestamp);
      if (t >= desde && t < ate) encontrados.push(m);
    }
    const maisAntigo = json.data.at(-1);
    if (!json.paging?.next || !maisAntigo || Date.parse(maisAntigo.timestamp) < desde) { ownComplete = true; break; }
    cursor = json.paging.cursors?.after;
  }

  // Reutiliza a consulta de colaboração já empregada pelo calendário.
  // Os resultados de uma publicação compartilhada não são exclusivos da Vitta.
  const code = (m: MidiaBruta) => m.permalink?.match(/^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel|tv)\/([\w-]+)\/?(?:\?.*)?$/)?.[1];
  const unique = new Map<string, MidiaBruta>();
  for (const m of encontrados) unique.set(code(m) || m.id, m);
  const shared = new Map<string, MidiaBruta>();
  let collabsComplete = false;
  try {
    let after: string | undefined;
    const visited = new Set<string>();
    for (let page = 0; page < 6; page++) {
      const params: Record<string, string> = {fields:'id,caption,media_type,media_product_type,timestamp,permalink,thumbnail_url,media_url,username,like_count,comments_count,total_views_count,shares_count,saved_count',limit:'50'};
      if (after) params.after = after;
      type Page = {data: MidiaBruta[]; paging?: {next?: string; cursors?: {after?: string}}};
      let result: Page;
      try { result = await chamar<Page>(`${conta}/collaborative_media`, params, 900); }
      catch { params.fields = 'id,caption,media_type,media_product_type,timestamp,permalink,thumbnail_url,media_url,username'; result = await chamar<Page>(`${conta}/collaborative_media`, params, 900); }
      for (const m of result.data) {
        const t = Date.parse(m.timestamp); const key = code(m);
        if (key && t >= desde && t < ate && m.username?.toLowerCase() !== 'vittaemsaopaulo' && ['FEED','REELS'].includes(m.media_product_type || '')) shared.set(key, m);
      }
      if (!result.paging?.next) { collabsComplete = true; break; }
      after = result.paging.cursors?.after;
      if (!after || visited.has(after)) break;
      visited.add(after);
    }
  } catch { /* mantém os resultados próprios e sinaliza consulta parcial */ }
  for (const [key,m] of shared) if (!unique.has(key) && ![...unique.values()].some(x => x.id === m.id)) unique.set(key,m);
  const all = [...unique.entries()];
  const valid = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const posts = await emLotes(all, 8, async ([key,m]): Promise<Post> => {
    const collab = shared.has(key) || [...shared.values()].some(x => x.id === m.id);
    const own = encontrados.some(x => x.id === m.id);
    const cm = shared.get(key) || m;
    const parts = [cm.like_count,cm.comments_count,cm.shares_count,cm.saved_count];
    const sharedTotal = parts.every(valid) ? (parts as number[]).reduce((a,b)=>a+b,0) : null;
    const metrics = own ? await metricasDoPost(m.id) : {visualizacoes:valid(cm.total_views_count)?cm.total_views_count:null,alcance:null,interacoes:sharedTotal};
    return {id:m.id,legenda:(m.caption ?? '').replace(/\s+/g,' ').trim(),tipo:nomeDoTipo(m),data:m.timestamp,link:m.permalink,imagem:m.thumbnail_url ?? m.media_url,curtidas:m.like_count ?? 0,comentarios:m.comments_count ?? 0,...metrics,collab};
  });
  const ranked = posts.filter(m=>valid(m.interacoes)).sort((a,b)=>(b.interacoes ?? 0)-(a.interacoes ?? 0)||b.data.localeCompare(a.data));
  return {posts:ranked.slice(0,10),total:all.length,collabs:posts.filter(p=>p.collab).length,collabsComplete,ownComplete,rankedCount:ranked.length};
}

// Cada consulta usa um intervalo sem sobreposicao. Ausencia de categoria nao vira zero.
async function seguidoresEntre(de: string, ate: string): Promise<Crescimento | null> {
  try {
    const { conta } = credenciais();
    const desde = inicioDoDia(de);
    const fim = Math.min(inicioDoDia(somarDias(ate, 1)), Math.floor(Date.now()/1000));
    if (fim <= desde) return null;
    type Linha = { dimension_values?: string[]; value?: number };
    const json = await chamar<{ data?: { name: string; total_value?: { breakdowns?: { dimension_keys?: string[]; results?: Linha[] }[] } }[] }>(`${conta}/insights`, {
      metric: "follows_and_unfollows", metric_type: "total_value", period: "day", breakdown: "follow_type",
      since: String(desde), until: String(fim),
    }, ate === hojeEmSaoPaulo() ? 900 : 3600);
    const linhas = json.data?.find(x => x.name === "follows_and_unfollows")?.total_value?.breakdowns?.find(x => x.dimension_keys?.[0] === "follow_type")?.results;
    const ganhos = linhas?.find(x => x.dimension_values?.[0] === "FOLLOWER")?.value;
    const perdas = linhas?.find(x => x.dimension_values?.[0] === "NON_FOLLOWER")?.value;
    if (typeof ganhos !== "number" || typeof perdas !== "number" || !Number.isFinite(ganhos) || !Number.isFinite(perdas) || ganhos < 0 || perdas < 0) return null;
    return { ganhos, perdas, liquido: ganhos - perdas };
  } catch { return null; }
}
function faixas(p: Periodo, tamanho: number): {de:string;ate:string}[] {
  const saida = [];
  for (let de = p.de; de <= p.ate; de = somarDias(de, tamanho)) {
    const fim = somarDias(de, tamanho - 1);
    saida.push({ de, ate: fim < p.ate ? fim : p.ate });
  }
  return saida;
}
async function crescimentoPeriodo(p: Periodo): Promise<Crescimento | null> {
  const partes = await emLotes(faixas(p, 30), 3, x => seguidoresEntre(x.de, x.ate));
  if (!partes.length || partes.some(x => x === null)) return null;
  return partes.reduce<Crescimento>((a, x) => ({ ganhos: a.ganhos + x!.ganhos, perdas: a.perdas + x!.perdas, liquido: a.liquido + x!.liquido }), { ganhos: 0, perdas: 0, liquido: 0 });
}
async function crescimentoPainel(p: Periodo, anterior: Periodo) {
  const [atual, passado, serie] = await Promise.all([
    crescimentoPeriodo(p), crescimentoPeriodo(anterior),
    emLotes(faixas(p, p.dias <= 7 ? 1 : 7), 3, async x => ({...x, valor: await seguidoresEntre(x.de, x.ate)})),
  ]);
  return { atual, anterior: passado, serie };
}

type StorySummary = { coletados: number | null; historicos: number | null; parcial: boolean };

// Consulta exclusivamente identificadores e datas, no servidor. Nenhum token chega ao cliente.
export async function storiesDoPeriodo(p: Periodo): Promise<StorySummary> {
  const parcial = p.de <= HISTORICAL_STORIES.to && p.ate >= HISTORICAL_STORIES.from &&
    !(p.de <= HISTORICAL_STORIES.from && p.ate >= HISTORICAL_STORIES.to);
  try {
    const url = process.env.SUPABASE_URL?.trim();
    const key = process.env.SUPABASE_SECRET_KEY?.trim();
    if (!url || !key || process.env.VERCEL_ENV !== "preview") throw new Error("Indisponível");
    const rows = new Map<string, { id: string; date: string; format: string }>();
    const endpoint = new URL("/rest/v1/instagram_stories", url);
    endpoint.searchParams.set("select", "id,published_at");
    endpoint.searchParams.set("published_at", `gte.${p.de}T00:00:00-03:00`);
    endpoint.searchParams.append("published_at", `lt.${somarDias(p.ate, 1)}T00:00:00-03:00`);
    endpoint.searchParams.set("order", "id.asc");
    endpoint.searchParams.set("limit", "500");
    for (let page = 0; page < 100; page++) {
      const response = await fetch(endpoint, { headers: { apikey: key }, cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error("Stories indisponíveis");
      const batch: { id: string; published_at: string }[] = await response.json();
      if (!Array.isArray(batch)) throw new Error("Resposta inválida");
      for (const r of batch) {
        if (typeof r.id !== "string" || !Number.isFinite(Date.parse(r.published_at))) throw new Error("Registro inválido");
        const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(r.published_at));
        rows.set(r.id, { id: r.id, date, format: "Stories" });
      }
      if (!batch.length) {
        const history = historicalStorySummary(p.de, p.ate, true, [...rows.values()]);
        return { coletados: rows.size, historicos: history.addition, parcial };
      }
      const last = batch[batch.length - 1].id;
      if (endpoint.searchParams.get("id") === `gt.${last}`) throw new Error("Paginação incompleta");
      endpoint.searchParams.set("id", `gt.${last}`);
    }
    throw new Error("Paginação incompleta");
  } catch {
    return { coletados: null, historicos: null, parcial };
  }
}

export async function carregarPainel(p: Periodo): Promise<Painel> {
  const anterior = periodoAnterior(p);
  const [dadosPerfil, serie, atual, passado, posts, crescimento, stories] = await Promise.all([
    perfil(),
    serieDiaria(p),
    totaisDoPeriodo(p),
    totaisDoPeriodo(anterior),
    postsDoPeriodo(p),
    crescimentoPainel(p, anterior),
    storiesDoPeriodo(p),
  ]);
  return {
    periodo: p,
    crescimento,
    anterior,
    perfil: dadosPerfil,
    totais: atual.totais,
    totaisAnteriores: passado.totais,
    totaisAproximados: atual.aproximado,
    serie,
    posts: posts.posts,
    postsNoPeriodo: posts.total,
    collabsNoPeriodo: posts.collabs,
    collabsConsultaCompleta: posts.collabsComplete,
    postsConsultaCompleta: posts.ownComplete,
    postsComInteracoes: posts.rankedCount,
    stories,
  };
}
