import { identity, reply, sameOrigin, sb } from '../_shared/security';

export const dynamic = 'force-dynamic';

const TABLE = '/rest/v1/scheduled_publications';
const ACCOUNT_ID = '17841467740344440';
const ACCOUNT_USERNAME = 'vittaemsaopaulo';
const FORMATS = ['feed', 'reels', 'carousel', 'stories'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  const user = await identity(req);

  if (!user) {
    return reply({ error: 'Acesso não autorizado.' }, 403);
  }

  try {
    const rows = await sb(
      `${TABLE}?account_id=eq.${ACCOUNT_ID}&select=*&order=created_at.desc&limit=500`
    );

    return reply({ rows });
  } catch {
    return reply(
      { error: 'Não foi possível consultar os agendamentos.' },
      503
    );
  }
}

async function save(req: Request, edit: boolean) {
  if (!sameOrigin(req)) {
    return reply({ error: 'Origem inválida.' }, 403);
  }

  const user = await identity(req);

  if (!user || !['admin', 'marketing'].includes(user.role)) {
    return reply({ error: 'Sem permissão.' }, 403);
  }

  let input;

  try {
    const raw = await req.text();

    if (raw.length > 20000) {
      return reply({ error: 'Dados muito extensos.' }, 413);
    }

    input = JSON.parse(raw);

    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return reply({ error: 'Dados inválidos.' }, 400);
    }
  } catch {
    return reply({ error: 'Dados inválidos.' }, 400);
  }

  if (edit && (typeof input.id !== 'string' || !UUID.test(input.id))) {
    return reply({ error: 'Identificador inválido.' }, 400);
  }

  const target = edit
    ? `${TABLE}?id=eq.${input.id}&account_id=eq.${ACCOUNT_ID}&status=eq.draft`
    : TABLE;

  try {
    if (edit && input.action === 'cancel') {
      const rows = await sb(target, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          status: 'cancelled',
          updated_at: new Date().toISOString()
        })
      });

      if (!rows?.length) {
        return reply({ error: 'Rascunho indisponível.' }, 409);
      }

      return reply({ ok: true, row: rows[0] });
    }

    const title = typeof input.title === 'string'
      ? input.title.trim()
      : '';

    const caption = typeof input.caption === 'string'
      ? input.caption
      : '';

    if (!title || title.length > 200) {
      return reply({ error: 'Informe um título válido.' }, 400);
    }

    if (!FORMATS.includes(input.format)) {
      return reply({ error: 'Formato inválido.' }, 400);
    }

    if (caption.length > 2200) {
      return reply({ error: 'Legenda muito extensa.' }, 400);
    }

    let scheduledAt: string | null = null;

    if (input.scheduled_at) {
      if (
        typeof input.scheduled_at !== 'string' ||
        !/(Z|[+-]\d{2}:\d{2})$/.test(input.scheduled_at)
      ) {
        return reply({ error: 'Informe a data com fuso horário.' }, 400);
      }

      const date = new Date(input.scheduled_at);

      if (!Number.isFinite(date.getTime())) {
        return reply({ error: 'Data inválida.' }, 400);
      }

      scheduledAt = date.toISOString();
    }

    const body = {
      account_id: ACCOUNT_ID,
      account_username: ACCOUNT_USERNAME,
      title,
      format: input.format,
      caption,
      scheduled_at: scheduledAt,
      status: 'draft',
      updated_at: new Date().toISOString(),
      ...(!edit ? { created_by: user.id } : {})
    };

    const rows = await sb(target, {
      method: edit ? 'PATCH' : 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(body)
    });

    if (!rows?.length) {
      return reply({ error: 'Rascunho indisponível.' }, 409);
    }

    return reply({ ok: true, row: rows[0] });
  } catch {
    return reply(
      { error: 'Não foi possível salvar a publicação.' },
      503
    );
  }
}

export async function POST(req: Request) {
  return save(req, false);
}

export async function PATCH(req: Request) {
  return save(req, true);
}
