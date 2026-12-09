
export const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store'
    }
  });

export function config() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();

  const env = process.env.VERCEL_ENV;

  if (
    !['preview', 'production'].includes(env ?? '') ||
    !url ||
    !key
  ) {
    throw Error('Configuração Supabase indisponível');
  }

  return { url, key };
}

export async function sb(
  path: string,
  init: RequestInit = {}
) {
  const { url, key } = config();

  const r = await fetch(url + path, {
    ...init,
    cache: 'no-store',
    headers: {
      apikey: key,
      'Content-Type': 'application/json',
      ...init.headers
    },
    signal: AbortSignal.timeout(10000)
  });

  if (!r.ok) {
    throw Error('Supabase indisponível: ' + r.status);
  }

  const body = await r.text();

  return body ? JSON.parse(body) : null;
}

export async function identity(req: Request) {
  try {
    const jwt = req.headers
      .get('cookie')
      ?.match(/(?:^|;\s*)vitta_editorial=([^;]+)/)?.[1];

    if (!jwt) return null;

    const u = await sb('/auth/v1/user', {
      headers: {
        Authorization: 'Bearer ' + jwt
      }
    });

    const p = await sb(
      '/rest/v1/user_profiles?id=eq.' +
      encodeURIComponent(u.id) +
      '&select=role'
    );

    return ['admin', 'marketing', 'diretoria'].includes(
      p[0]?.role
    )
      ? {
          id: u.id,
          role: p[0].role as string
        }
      : null;

  } catch {
    return null;
  }
}

export const sameOrigin = (req: Request) =>
  req.headers.get('origin') === new URL(req.url).origin;
