import {
  config,
  identity,
  reply,
  sb
} from '../../_shared/security';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {

  try {

    const user = await identity(req);

    if (
      !user ||
      !['admin', 'marketing', 'diretoria'].includes(user.role)
    ) {
      return reply({
        error: 'Acesso restrito.'
      }, 403);
    }

    const id =
      new URL(req.url).searchParams.get('id') || '';

    if (!/^[a-zA-Z0-9-]{1,100}$/.test(id)) {

      return reply({
        error: 'Identificador inválido.'
      }, 400);

    }

    const rows = await sb(

      '/rest/v1/marketing_actions?id=eq.' +
      encodeURIComponent(id) +
      '&select=photo_path,photo_public'

    );

    const row = rows[0];

    if (!row?.photo_path) {

      return reply({
        error: 'Fotografia não encontrada.'
      }, 404);

    }

    const path = String(row.photo_path);

    if (
      !path.startsWith(id + '/') ||
      !/^[a-zA-Z0-9-]+\/[a-zA-Z0-9-]+\.(jpg|png|webp)$/.test(path)
    ) {

      return reply({
        error: 'Fotografia inválida.'
      }, 404);

    }

    const { url, key } = config();

    const r = await fetch(

      url +
      '/storage/v1/object/authenticated/marketing-actions/' +
      path,

      {
        headers: {
          apikey: key
        },

        cache: 'no-store',

        signal: AbortSignal.timeout(10000)

      }

    );

    if (!r.ok) {

      return reply({
        error: 'Fotografia indisponível.'
      }, 404);

    }

    const mime = path.endsWith('.jpg')
      ? 'image/jpeg'
      : path.endsWith('.png')
        ? 'image/png'
        : 'image/webp';

    return new Response(r.body, {

      headers: {

        'Content-Type': mime,

        'Cache-Control': 'private, no-store',

        'X-Content-Type-Options': 'nosniff',

        'Content-Security-Policy': "default-src 'none'"

      }

    });

  } catch {

    return reply({
      error: 'Fotografia indisponível.'
    }, 503);

  }

}

