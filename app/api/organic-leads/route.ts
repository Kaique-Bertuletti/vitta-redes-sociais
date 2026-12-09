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

type Input = Record<string, unknown>;

function isInput(value: unknown): value is Input {
  return typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value);
}

function readString(
  input: Input,
  key: string,
  max: number
): string | null | undefined {
  const value = input[key];

  if (
    value === undefined ||
    value === null ||
    value === ''
  ) return null;

  if (
    typeof value !== 'string' ||
    value.length > max
  ) return undefined;

  return value.trim() || null;
}

function normalizePhone(value: string | null): string | null {
  if (!value) return null;

  const digits = value.replace(/\D/g, '');

  if (digits.length < 8 || digits.length > 15) {
    return null;
  }

  if (value.trim().startsWith('+')) {
    return `+${digits}`;
  }

  if (digits.length === 10 || digits.length === 11) {
    return `+55${digits}`;
  }

  return `+${digits}`;
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  return Number.isFinite(
    Date.parse(`${value}T12:00:00-03:00`)
  );
}

function readCount(
  input: Input,
  key: string
): number | null | undefined {

  const value = input[key];

  if (
    value === undefined ||
    value === null ||
    value === ''
  ) return null;

  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 100000
  ) {
    return undefined;
  }

  return value;
}

export async function GET(req: Request) {

  const user = await identity(req);

  if (
    !user ||
    !['admin', 'marketing', 'diretoria'].includes(user.role)
  ) {
    return reply({
      error: 'Acesso restrito à equipe autorizada.'
    }, 403);
  }

  if (
    new URL(req.url).searchParams.get('public') === '1'
  ) {

    try {

      const rows = await sb(
        '/rest/v1/organic_leads?select=development,lead_channel,status,sale_value,attendance_count,appointment_count&order=created_at.desc&limit=1000'
      );

      const groups = new Map<string, {
        development: string;
        lead_channel: string;
        status: string;
        count: number;
        vgv: number;
      }>();

      for (const row of rows) {

        const development = String(
          row.development || 'Não informado'
        );

        const lead_channel =
          row.lead_channel === 'plantao_visit'
            ? 'plantao_visit'
            : 'digital_contact';

        const status = stages.includes(row.status)
          ? row.status
          : 'A verificar';

        const key = JSON.stringify([
          development,
          lead_channel,
          status
        ]);

        const group = groups.get(key) || {
          development,
          lead_channel,
          status,
          count: 0,
          vgv: 0
        };

        group.count++;

        if (status === 'Venda realizada') {
          group.vgv += Number(row.sale_value || 0);
        }

        groups.set(key, group);
      }

      // Projeção resumida, sem dados pessoais.
      // Disponível somente para usuários autenticados.

      const publicRows = rows.map(
        (row: Record<string, unknown>, index: number) => ({

          id: `public-${index + 1}`,
          name: `Lead ${index + 1}`,

          phone: null,
          email: null,
          broker: null,
          nave_uuid: null,
          notes: null,
          captured_at: null,
          created_at: '',
          first_contact_at: null,
          source: '',
          funnel_stage: null,
          discard_reason: null,
          sale_value: null,

          development: String(
            row.development || 'Não informado'
          ),

          lead_channel:
            row.lead_channel === 'plantao_visit'
              ? 'plantao_visit'
              : 'digital_contact',

          status:
            typeof row.status === 'string' &&
            stages.includes(row.status)
              ? row.status
              : 'A verificar',

          attendance_count:
            typeof row.attendance_count === 'number'
              ? row.attendance_count
              : null,

          appointment_count:
            typeof row.appointment_count === 'number'
              ? row.appointment_count
              : null,

        })
      );

      return reply({
        groups: Array.from(groups.values()),
        rows: publicRows
      });

    } catch {

      return reply({
        error: 'Não foi possível consultar os indicadores.'
      }, 503);

    }
  }

  try {

    const rows = await sb(
      `/rest/v1/organic_leads?select=${fields}&order=created_at.desc&limit=1000`
    );

    return reply({ rows });

  } catch {

    return reply({
      error: 'Não foi possível consultar os leads.'
    }, 503);

  }
}

async function save(req: Request, edit: boolean) {

  if (!sameOrigin(req)) {

    return reply({
      error: 'Origem inválida.'
    }, 403);

  }

  const user = await identity(req);

  if (
    !user ||
    !['admin', 'marketing'].includes(user.role)
  ) {

    return reply({
      error: 'Sem permissão.'
    }, 403);

  }

  let raw: unknown;

  try {

    const text = await req.text();

    if (text.length > 20000) {

      return reply({
        error: 'Dados muito extensos.'
      }, 413);

    }

    raw = JSON.parse(text);

  } catch {

    return reply({
      error: 'Dados inválidos.'
    }, 400);

  }

  if (!isInput(raw)) {

    return reply({
      error: 'Dados inválidos.'
    }, 400);

  }

  const input = raw;

  const name = readString(input, 'name', 200);
  const phoneInput = readString(input, 'phone', 40);
  const email = readString(input, 'email', 254);
  const development = readString(input, 'development', 200);
  const status = readString(input, 'status', 80);
  const broker = readString(input, 'broker', 200);
  const notes = readString(input, 'notes', 4000);
  const capturedAt = readString(input, 'captured_at', 40);

  const source =
    readString(input, 'source', 100) ||
    'Instagram orgânico';

  const leadChannel =
    readString(input, 'lead_channel', 40) ||
    'digital_contact';

  const naveUuid = readString(input, 'nave_uuid', 120);
  const funnelStage = readString(input, 'funnel_stage', 120);
  const discardReason = readString(input, 'discard_reason', 500);
  const firstContactAt = readString(input, 'first_contact_at', 40);

  if (
    name === undefined || !name ||
    phoneInput === undefined ||
    email === undefined ||
    development === undefined || !development ||
    status === undefined || !status ||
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

    return reply({
      error: 'Confira os campos obrigatórios e os formatos.'
    }, 400);

  }

  if (
    leadChannel === 'digital_contact' &&
    !phoneInput
  ) {

    return reply({
      error: 'Informe o telefone para leads digitais.'
    }, 400);

  }

  const phone = normalizePhone(phoneInput);

  if (phoneInput && !phone) {

    return reply({
      error: 'Telefone inválido.'
    }, 400);

  }

  if (
    email &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {

    return reply({
      error: 'E-mail inválido.'
    }, 400);

  }

  if (capturedAt && !validDate(capturedAt)) {

    return reply({
      error: 'Data de entrada inválida.'
    }, 400);

  }

  if (
    firstContactAt &&
    !/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(firstContactAt)
  ) {

    return reply({
      error: 'Data do primeiro contato inválida.'
    }, 400);

  }

  const attendanceCount = readCount(
    input,
    'attendance_count'
  );

  const appointmentCount = readCount(
    input,
    'appointment_count'
  );

  if (
    attendanceCount === undefined ||
    appointmentCount === undefined
  ) {

    return reply({
      error: 'Quantidade de atendimentos/agendamentos inválida.'
    }, 400);

  }

  const saleValue =
    input.sale_value === null ||
    input.sale_value === ''
      ? null
      : typeof input.sale_value === 'number'
        ? input.sale_value
        : Number.NaN;

  if (
    saleValue !== null &&
    (
      !Number.isFinite(saleValue) ||
      saleValue < 0 ||
      saleValue > 999999999999
    )
  ) {

    return reply({
      error: 'Valor de venda inválido.'
    }, 400);

  }

  const id = readString(input, 'id', 36);

  if (
    edit &&
    (
      !id ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    )
  ) {

    return reply({
      error: 'Identificador inválido.'
    }, 400);

  }

  const body = {

    name,

    phone,

    email: email || null,

    development,

    status,

    broker: broker || null,

    notes: notes || null,

    captured_at: capturedAt
      ? `${capturedAt}T12:00:00-03:00`
      : null,

    sale_value:
      status === 'Venda realizada'
        ? saleValue
        : null,

    source,

    lead_channel: leadChannel,

    nave_uuid: naveUuid || null,

    funnel_stage: funnelStage || null,

    discard_reason: discardReason || null,

    attendance_count: attendanceCount,

    appointment_count: appointmentCount,

    first_contact_at: firstContactAt || null,

  };

  try {

    const path = edit
      ? `/rest/v1/organic_leads?id=eq.${id}`
      : '/rest/v1/organic_leads';

    const rows = await sb(path, {

      method: edit ? 'PATCH' : 'POST',

      headers: {
        Prefer: 'return=representation'
      },

      body: JSON.stringify(body),

    });

    if (rows?.length) {

      return reply({
        ok: true,
        row: rows[0]
      });

    }

    return reply({
      error: 'Registro não encontrado.'
    }, 404);

  } catch (error) {

    const message =
      error instanceof Error
        ? error.message
        : '';

    if (message.endsWith('409')) {

      return reply({
        error: 'Já existe um lead com esse telefone e empreendimento, ou esse registro do NAVE já foi importado.'
      }, 409);

    }

    return reply({
      error: 'Não foi possível salvar o lead.'
    }, 503);

  }
}

export async function POST(req: Request) {
  return save(req, false);
}

export async function PATCH(req: Request) {
  return save(req, true);
}
