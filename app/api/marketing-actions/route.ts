import {
  config,
  identity,
  reply,
  sameOrigin,
  sb
} from '../_shared/security';

export const dynamic = 'force-dynamic';

const table = '/rest/v1/marketing_actions';

const canEdit = (role?: string) =>
  role === 'admin' || role === 'marketing';

const validId = (id: string) =>
  /^[a-zA-Z0-9-]{1,100}$/.test(id);

const fields =
  'id,name,date,period,category,emp,note,owner,link,status,photo_path,photo_public,updated_at';

type Action = Record<string, unknown> & {
  id: string;
  photo_path?: string;
  photo_public?: boolean;
};

function view(row: Action, role?: string) {

  const {
    photo_path,
    photo_public,
    owner,
    link,
    ...rest
  } = row;

  return {
    ...rest,
    owner: role ? owner : '',
    link: role ? link : '',
    photo_public: !!photo_public,
    photo: !!photo_path && (!!role || !!photo_public)
  };
}

export async function GET(req: Request) {

  try {

    const user = await identity(req);

    if (
      !user ||
      !['admin', 'marketing', 'diretoria'].includes(user.role)
    ) {
      return reply({
        error: 'Acesso não autorizado.'
      }, 401);
    }

    const rows = await sb(
      table +
      '?select=' +
      fields +
      '&order=date.desc,created_at.desc'
    );

    return reply({
      rows: rows.map(
        (r: Action) => view(r, user.role)
      ),
      role: user.role,
      canEdit: canEdit(user.role)
    });

  } catch {

    return reply({
      error: 'Não foi possível consultar as ações.'
    }, 503);

  }
}

export async function POST(req: Request) {

  if (!sameOrigin(req)) {
    return reply({
      error: 'Origem não autorizada.'
    }, 403);
  }

  const user = await identity(req);

  if (!canEdit(user?.role)) {
    return reply({
      error: 'Acesso não autorizado.'
    }, 403);
  }

  const length = Number(
    req.headers.get('content-length') || 0
  );

  if (length > 3400000) {
    return reply({
      error: 'Arquivo muito grande.'
    }, 413);
  }

  try {

    const form = await req.formData();

    const raw = form.get('record');

    if (
      typeof raw !== 'string' ||
      raw.length > 20000
    ) {
      return reply({
        error: 'Cadastro inválido.'
      }, 400);
    }

    const input = JSON.parse(raw);

    if (!input || typeof input !== 'object') {
      return reply({
        error: 'Cadastro inválido.'
      }, 400);
    }

    const existing =
      typeof input.id === 'string' &&
      input.id.length > 0;

    const id = existing
      ? input.id
      : crypto.randomUUID();

    if (!validId(id)) {
      return reply({
        error: 'Identificador inválido.'
      }, 400);
    }

    const oldRows = existing
      ? await sb(
          table +
          '?id=eq.' +
          encodeURIComponent(id) +
          '&select=' +
          fields
        )
      : [];

    const old = oldRows[0];

    if (existing && !old) {
      return reply({
        error: 'Ação não encontrada.'
      }, 404);
    }

    if (
      existing &&
      input.updated_at !== old.updated_at
    ) {
      return reply({
        error: 'Registro alterado por outro usuário. Atualize a página antes de editar.'
      }, 409);
    }

    const clean = (key: string, max: number) =>
      typeof input[key] === 'string'
        ? input[key].trim().slice(0, max)
        : '';

    const data: Record<string, unknown> = {

      name: clean('name', 240),

      date: clean('date', 10),

      period: clean('period', 120),

      category: clean('category', 120),

      emp: clean('emp', 120),

      note: clean('note', 8000),

      owner: clean('owner', 120),

      link: clean('link', 1000),

      status: clean('status', 30),

      photo_public: input.photo_public === true,

      updated_at: new Date().toISOString()

    };

    if (
      !data.name ||
      ![
        'Realizado',
        'Em andamento',
        'Planejado'
      ].includes(String(data.status))
    ) {
      return reply({
        error: 'Informe nome e status válidos.'
      }, 400);
    }

    const date = String(data.date);

    if (
      date &&
      !/^\d{4}-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/.test(date)
    ) {
      return reply({
        error: 'Use AAAA-MM ou AAAA-MM-DD.'
      }, 400);
    }

    if (data.link) {

      try {

        if (
          new URL(String(data.link)).protocol !== 'https:'
        ) {
          throw Error();
        }

      } catch {

        return reply({
          error: 'Informe um link HTTPS válido.'
        }, 400);

      }
    }

    const file = form.get('photo');

    let newPath = '';

    if (file instanceof File && file.size) {

      if (
        file.size > 3145728 ||
        ![
          'image/jpeg',
          'image/png',
          'image/webp'
        ].includes(file.type)
      ) {
        return reply({
          error: 'Use JPG, PNG ou WebP de até 3 MB.'
        }, 400);
      }

      const bytes = new Uint8Array(
        await file.arrayBuffer()
      );

      const signature =
        file.type === 'image/jpeg'
          ? bytes[0] === 255 &&
            bytes[1] === 216 &&
            bytes[2] === 255
          : file.type === 'image/png'
            ? [137,80,78,71,13,10,26,10].every(
                (v, i) => bytes[i] === v
              )
            : String.fromCharCode(
                ...bytes.slice(0, 4)
              ) === 'RIFF' &&
              String.fromCharCode(
                ...bytes.slice(8, 12)
              ) === 'WEBP';

      if (!signature) {
        return reply({
          error: 'Arquivo de imagem inválido.'
        }, 400);
      }

      const ext =
        file.type === 'image/jpeg'
          ? 'jpg'
          : file.type === 'image/png'
            ? 'png'
            : 'webp';

      newPath =
        id +
        '/' +
        crypto.randomUUID() +
        '.' +
        ext;

      const { url, key } = config();

      const upload = await fetch(

        url +
        '/storage/v1/object/marketing-actions/' +
        newPath,

        {
          method: 'POST',

          headers: {
            apikey: key,
            'Content-Type': file.type,
            'x-upsert': 'false'
          },

          body: bytes,

          signal: AbortSignal.timeout(15000)

        }
      );

      if (!upload.ok) {
        throw Error('upload');
      }

      data.photo_path = newPath;

    } else if (!old?.photo_path) {

      data.photo_public = false;

    }

    if (
      input.remove_photo === true &&
      !newPath
    ) {

      data.photo_path = null;

      data.photo_public = false;

    }

    async function cleanup(path: string) {

      if (
        !/^[a-zA-Z0-9-]+\/[a-zA-Z0-9-]+\.(jpg|png|webp)$/.test(path)
      ) {
        return;
      }

      const { url, key } = config();

      await fetch(

        url +
        '/storage/v1/object/marketing-actions/' +
        path,

        {
          method: 'DELETE',

          headers: {
            apikey: key
          },

          signal: AbortSignal.timeout(5000)

        }

      ).catch(() => {});

    }

    let saved;

    try {

      saved = await sb(

        table +

        (
          existing
            ? '?id=eq.' +
              encodeURIComponent(id) +
              '&updated_at=eq.' +
              encodeURIComponent(old.updated_at)
            : ''
        ),

        {
          method: existing ? 'PATCH' : 'POST',

          headers: {
            Prefer: 'return=representation'
          },

          body: JSON.stringify(
            existing
              ? data
              : { id, ...data }
          )
        }

      );

      if (!saved?.length) {

        if (newPath) {
          await cleanup(newPath);
        }

        return reply({
          error: 'Registro alterado. Atualize a página.'
        }, 409);

      }

    } catch (e) {

      if (newPath) {
        await cleanup(newPath);
      }

      throw e;

    }

    if (
      old?.photo_path &&
      (
        newPath ||
        input.remove_photo === true
      )
    ) {

      await cleanup(old.photo_path);

    }

    return reply({
      row: view(saved[0], user?.role)
    });

  } catch {

    return reply({
      error: 'Não foi possível salvar a ação. Verifique os dados e tente novamente.'
    }, 500);

  }
}
