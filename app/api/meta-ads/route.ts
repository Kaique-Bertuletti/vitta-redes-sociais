import { identity } from '../_shared/security';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const base = 'https://graph.facebook.com/v27.0/';

class MetaError extends Error {
  constructor(
    public code: number | null,
    public http: number
  ) {
    super('Meta API indisponível');
  }
}

type Item = Record<string, unknown>;

async function pages(
  path: string,
  params: Record<string, string>,
  token: string
) {
  const rows: Item[] = [];
  let after: string | undefined;

  for (let i = 0; i < 100; i++) {
    const url = new URL(base + path);

    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }

    if (after) {
      url.searchParams.set('after', after);
    }

    const r = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(12000)
    });

    const j = await r.json();

    if (!r.ok || j.error) {
      throw new MetaError(
        j.error?.code ?? null,
        r.status
      );
    }

    if (!Array.isArray(j.data)) {
      throw Error('invalid response');
    }

    rows.push(...j.data);

    if (!j.paging?.next) return rows;

    const next = j.paging?.cursors?.after;

    if (typeof next !== 'string' || next === after) {
      throw Error('invalid pagination');
    }

    after = next;
  }

  throw Error('pagination limit');
}

const num = (v: unknown) =>
  typeof v === 'number' ||
  typeof v === 'string' && v.trim() !== ''
    ? Number.isFinite(Number(v))
      ? Number(v)
      : null
    : null;

const date = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s;

export async function GET(req: Request) {

  const reply = (data: unknown, status = 200) =>
    Response.json(data, {
      status,
      headers: {
        'Cache-Control': 'private, no-store'
      }
    });

  if (!await identity(req)) {
    return reply({
      error: 'Acesso não autorizado.'
    }, 401);
  }

  const token =
    process.env.META_ADS_ACCESS_TOKEN?.trim();

  const account =
    process.env.META_AD_ACCOUNT_ID?.trim();

  if (!token || !account || !/^act_\d+$/.test(account)) {
    return reply({
      error: 'Credenciais da Meta Ads não configuradas.'
    }, 503);
  }

  const q = new URL(req.url).searchParams;
  const creativeCampaign = q.get('creativeCampaign');

  if (creativeCampaign !== null) {

    if (!/^\d{1,30}$/.test(creativeCampaign)) {
      return reply({
        error: 'Campanha inválida.'
      }, 400);
    }

    try {

      const url = new URL(base + creativeCampaign);
      url.searchParams.set('fields', 'account_id');

      const r = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(12000)
      });

      const j = await r.json();

      if (!r.ok || j.error) {
        throw new MetaError(
          j.error?.code ?? null,
          r.status
        );
      }

      if (
        String(j.account_id).replace(/^act_/, '') !==
        account.slice(4)
      ) {
        return reply({
          error: 'Campanha fora da conta configurada.'
        }, 403);
      }

      const ads = await pages(
        creativeCampaign + '/ads',
        {
          fields:
            'id,name,creative{id,name,thumbnail_url,instagram_permalink_url,effective_instagram_media_id}',
          limit: '50'
        },
        token
      );

      const safe = (
        value: unknown,
        instagram = false
      ) => {

        if (typeof value !== 'string') return null;

        try {

          const u = new URL(value);

          if (
            u.protocol !== 'https:' ||
            u.username ||
            u.password
          ) return null;

          const h = u.hostname.toLowerCase();

          if (
            instagram
              ? !(h === 'instagram.com' ||
                  h === 'www.instagram.com')
              : ![
                  'fbcdn.net',
                  'cdninstagram.com',
                  'facebook.com'
                ].some(
                  d => h === d || h.endsWith('.' + d)
                )
          ) return null;

          return u.href;

        } catch {
          return null;
        }
      };

      return reply({
        creatives: ads.map(a => {

          const c = (a.creative ?? {}) as Item;

          return {
            adId: String(a.id),
            name: String(
              a.name ?? c.name ?? 'Anúncio'
            ),
            thumbnail: safe(c.thumbnail_url),
            permalink: safe(
              c.instagram_permalink_url,
              true
            )
          };
        })
      });

    } catch (e) {

      return reply({
        error: e instanceof MetaError
          ? `Criativos indisponíveis (código ${e.code ?? 'indisponível'}).`
          : 'Não foi possível consultar os criativos.'
      }, 502);
    }
  }

  const ids = [
    ...new Set(
      (q.get('ids') || '')
        .split(',')
        .filter(Boolean)
    )
  ];

  if (
    ids.length > 100 ||
    ids.some(x => !/^\d{1,30}$/.test(x))
  ) {
    return reply({
      error: 'Seleção inválida.'
    }, 400);
  }

  const preset = q.get('period') || 'last_30d';
  const since = q.get('since') || '';
  const until = q.get('until') || '';

  if (
    ![
      'last_7d',
      'last_30d',
      'last_90d',
      'maximum',
      'custom'
    ].includes(preset) ||
    preset === 'custom' &&
    (!date(since) || !date(until) || since > until)
  ) {
    return reply({
      error: 'Período inválido.'
    }, 400);
  }

  try {

    const catalog = await pages(
      account + '/campaigns',
      {
        fields:
          'id,name,status,effective_status,objective',
        limit: '100'
      },
      token
    );

    const allowed = new Set(
      catalog.map(x => String(x.id))
    );

    if (ids.some(x => !allowed.has(x))) {
      return reply({
        error:
          'Há campanhas selecionadas fora da conta ou indisponíveis. Revise a seleção.'
      }, 400);
    }

    const selected = ids.length
      ? await pages(
          account + '/insights',
          {
            level: 'campaign',
            fields:
              'campaign_id,campaign_name,spend,reach,impressions,instagram_profile_follow,instagram_profile_visits,date_start,date_stop',
            ...(preset === 'custom'
              ? {
                  time_range: JSON.stringify({
                    since,
                    until
                  })
                }
              : {
                  date_preset: preset
                }),
            filtering: JSON.stringify([
              {
                field: 'campaign.id',
                operator: 'IN',
                value: ids
              }
            ]),
            limit: '100'
          },
          token
        )
      : [];

    return reply({

      catalog: catalog.map(x => ({
        id: String(x.id),
        name: String(x.name),
        status: String(
          x.effective_status ?? x.status
        ),
        objective: String(x.objective ?? '')
      })),

      rows: selected
        .filter(x =>
          ids.includes(String(x.campaign_id))
        )
        .map(x => ({
          id: String(x.campaign_id),
          spend: num(x.spend),
          followers: num(x.instagram_profile_follow),
          visits: num(x.instagram_profile_visits),
          reach: num(x.reach),
          impressions: num(x.impressions),
          start: x.date_start,
          stop: x.date_stop
        })),

      updatedAt: new Date().toISOString(),
      currency: 'BRL'
    });

  } catch (e) {

    return reply({
      error: e instanceof MetaError
        ? `Meta recusou a consulta (HTTP ${e.http}, código ${e.code ?? 'indisponível'}).`
        : 'Não foi possível consultar a Meta. Tente novamente.'
    }, 502);
  }
}
