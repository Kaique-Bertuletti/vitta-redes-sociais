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
      return reply({ error: 'Dados muito extensos.' }, 413);
    }
    raw = JSON.parse(text);
  } catch {
    return reply({ error: 'Dados inválidos.' }, 400);
  }

  if (!isRecord(raw)) return reply({ error: 'Dados inválidos.' }, 400);

  const x = raw;
  const read = (key: string, max: number) => optionalString(x[key], max);

  const name = read('name', 200);
  const rawPhone = read('phone', 40);
  const email = read('email', 254);
  const development = read('development', 200);
  const status = read('status', 80);
  const broker = read('broker', 200);
  const notes = read('notes', 4000);
  const capturedAt = read('captured_at', 40);
  const source = read('source', 100) ?? 'Instagram orgânico';
  const leadChannel = read('lead_channel', 40) ?? 'digital_contact';
  const naveUuid = read('nave_uuid', 120);
  const funnelStage = read('funnel_stage', 120);
  const discardReason = read('discard_reason', 500);
  const firstContactAt = read('first_contact_at', 40);

  if (
    name === undefined ||
    !name ||
    rawPhone === undefined ||
    email === undefined ||
    development === undefined ||
    !development ||
    status === undefined ||
    !status ||
    !stages.includes(status) ||
    broker === undefined ||
    notes === undefined ||
    capturedAt === undefined ||
    source === undefined ||
    leadChannel === undefined ||
    !channels.includes(leadChannel) ||
    naveUuid === undefined ||
    funnelStage === undefined ||
    discardReason === undefined ||
    firstContactAt === undefined
  ) {
    return reply({ error: 'Confira os campos obrigatórios e os formatos.' }, 400);
  }

  if (leadChannel === 'digital_contact' && !rawPhone) {
    return reply(
      { error: 'Informe o telefone para leads de contato digital.' },
      400,
    );
  }

  const phone = normalizePhone(rawPhone);
  if (rawPhone && !phone) {
    return reply({ error: 'Telefone inválido.' }, 400);
  }

  if (
    email &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return reply({ error: 'E-mail inválido.' }, 400);
  }

  if (capturedAt && !validDate(capturedAt)) {
    return reply({ error: 'Data de entrada inválida.' }, 400);
  }

  if (
    firstContactAt &&
    !/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(firstContactAt)
  ) {
    return reply({ error: 'Data do primeiro contato inválida.' }, 400);
  }

  const count = (key: string): number | null | undefined => {
    const value = x[key];
    if (value === undefined) return null;
    if (value === null || value === '') return null;
    if (
      typeof value !== 'number' ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > 100000
    ) {
      return undefined;
    }
    return value;
  };
