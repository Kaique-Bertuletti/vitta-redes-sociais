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
