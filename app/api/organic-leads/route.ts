import { identity, reply, sameOrigin, sb } from '../_shared/security';

export const dynamic = 'force-dynamic';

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

const channels = ['digital_contact', 'plantao_visit'];

const fields = [
  'id',
  'name',
  'phone',
  'email',
  'development',
  'source',
  'status',
  'broker',
  'captured_at',
  'notes',
  'sale_value',
  'created_at',
  'lead_channel',
  'nave_uuid',
  'funnel_stage',
  'discard_reason',
  'attendance_count',
  'appointment_count',
  'first_contact_at',
].join(',');

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const optionalString = (
  value: unknown,
  max: number,
): string | null | undefined => {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > max) return undefined;
  return value.trim() || null;
};

const validDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(`${value}T12:00:00-03:00`));

const normalizePhone = (phone: string | null) => {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  if (phone.trim().startsWith('+')) return `+${digits}`;
  return digits.length === 10 || digits.length === 11
    ? `+55${digits}`
    : `+${digits}`;
};

export async function GET(req: Request) {
  const user = await identity(req);
  if (!user || !['admin', 'marketing'].includes(user.role)) {
    return reply({ error: 'Acesso restrito à equipe autorizada.' }, 403);
  }

  try {
    const rows = await sb(
      `/rest/v1/organic_leads?select=${fields}&order=created_at.desc&limit=1000`,
    );
    return reply({ rows });
  } catch {
    return reply({ error: 'Não foi possível consultar os leads.' }, 503);
  }
}

async function save(req: Request, edit: boolean) {
  if (!sameOrigin(req)) return reply({ error: 'Origem inválida.' }, 403);

  const user = await identity(req);
  if (!user || !['admin', 'marketing'].includes(user.role)) {
    return reply({ error: 'Sem permissão.' }, 403);
  }

  let raw: unknown;
  try {
    const text = await req.text();
    if (text.length > 20000) {
