import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { z } from 'astro/zod';
import { wechat } from './wechat.ts';
import type { Note, Asset } from '../../src/lib/archive.ts';
export interface ArchiveEnv {
  ARCHIVE?: D1Database;
  VAULT?: R2Bucket;
  STORAGE: {
    put(k: string, v: string, opts?: { expirationTtl?: number }): Promise<void>;
    get(k: string): Promise<string | null>;
  };
  WX_TOKEN?: string;
  WX_APPID?: string;
  WX_SECRET?: string;
  WX_AES_KEY?: string;
}
export type Ready = ArchiveEnv & { ARCHIVE: D1Database; VAULT: R2Bucket };
export type Row = Omit<Note, 'media' | 'comments'> & {
  media: string;
  mood?: string;
  opens_on?: string | null;
  comments: number;
  day: string;
  sender?: string;
};
const id = z.string().regex(/^[\w-]{1,120}$/);
const short = z.string().trim().max(300).default('');
const visibility = z.enum(['public', 'private', 'invited']);
const record = z.object({
  id: id.optional(),
  version: id.optional(),
  body: z.string().max(50000),
  date: z.string().datetime(),
  place: short,
  category: short,
  tags: short,
  mood: short.optional(),
  opensOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  link: z
    .string()
    .max(2048)
    .refine((s) => !s || (/^https?:\/\//i.test(s) && URL.canParse(s))),
  visibility,
  comments: z.boolean(),
  keep: z.array(id).max(12),
});
const bad = (status = 400) =>
  Response.json({ error: 'Unavailable' }, { status });
const ok = (data: unknown = { ok: true }) => Response.json(data);
export const uuid = () => crypto.randomUUID();
export const localDay = (date: string) =>
  new Date(Date.parse(date) + 28800000).toISOString().slice(0, 10);
const now = () => Math.floor(Date.now() / 1000);
export function clean(r: Row, owner: boolean) {
  const { id, date, body, place, category, tags, link, visibility, media } = r;
  return {
    id,
    date,
    body,
    place,
    category,
    tags,
    ...(r.mood ? { mood: r.mood } : {}),
    ...(r.opens_on ? { opensOn: r.opens_on } : {}),
    link,
    visibility,
    media: JSON.parse(media) as Asset[],
    comments: visibility === 'public' && !!r.comments,
    ...(owner ? { version: r.version, source: r.source } : {}),
  };
}
export function sql(db: D1Database, query: string, ...args: unknown[]) {
  const statement = db.prepare(query);
  return args.length ? statement.bind(...args) : statement;
}
export async function rate(
  db: D1Database,
  key: string,
  max: number,
  seconds = 60,
) {
  const t = now(),
    until = t + seconds;
  const row = await sql(
    db,
    'INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN until<=? THEN 1 ELSE hits+1 END,until=CASE WHEN until<=? THEN ? ELSE until END RETURNING hits',
    key,
    until,
    t,
    t,
    until,
  ).first<{ hits: number }>();
  if (Math.random() < 0.01)
    await sql(db, 'DELETE FROM limits WHERE until<=?', t).run();
  return !!row && row.hits <= max;
}
export async function bounded(res: Response | Request, max: number) {
  if (!res.body || Number(res.headers.get('content-length')) > max)
    throw Error('Invalid body');
  const reader = res.body.getReader(),
    parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw Error('Too large');
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const p of parts) {
    bytes.set(p, offset);
    offset += p.length;
  }
  return bytes;
}
export function mime(data: Uint8Array) {
  const s = String.fromCharCode(...data.slice(0, 16));
  if (s.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (s.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (s.startsWith('GIF8')) return 'image/gif';
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'image/webp';
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WAVE') return 'audio/wav';
  if (s.startsWith('#!AMR')) return 'audio/amr';
  if (s.startsWith('ID3') || (data[0] === 255 && (data[1] & 224) === 224))
    return 'audio/mpeg';
  if (s.slice(4, 8) === 'ftyp')
    return s.slice(8, 11) === 'M4A' ? 'audio/mp4' : 'video/mp4';
  if (s.startsWith('\x1a\x45\xdf\xa3')) return 'video/webm';
  throw Error('Unsupported media');
}
export async function storeFile(env: Ready, bytes: Uint8Array) {
  const type = mime(bytes),
    key = uuid();
  await env.VAULT.put(key, bytes, { httpMetadata: { contentType: type } });
  return { key, type };
}
export async function draft(env: Ready, rows: Row[], draftId: string = uuid()) {
  const photos: { mime: string; data: string }[] = [];
  let used = 0,
    videoUpload: { mime: string; data: string } | undefined;
  const parts: string[] = [];
  for (const r of rows) {
    let omitted = false;
    for (const asset of JSON.parse(r.media) as Asset[]) {
      const image = asset.type.startsWith('image/');
      if (
        (image && photos.length >= 9) ||
        (!image && (!asset.type.startsWith('video/') || videoUpload))
      ) {
        omitted = true;
        continue;
      }
      const file = await env.VAULT.get(asset.key);
      if (
        !file ||
        file.size > 8 * 1024 * 1024 ||
        used + file.size > 12 * 1024 * 1024
      ) {
        omitted = true;
        continue;
      }
      used += file.size;
      const raw = new Uint8Array(await file.arrayBuffer());
      let binary = '';
      for (let i = 0; i < raw.length; i += 16384)
        binary += String.fromCharCode(...raw.subarray(i, i + 16384));
      const upload = { mime: asset.type, data: btoa(binary) };
      if (image) photos.push(upload);
      else videoUpload = upload;
    }
    parts.push(
      [
        r.day,
        r.body,
        r.link,
        r.place,
        omitted ? '[部分附件保留在原始档案 ' + r.id + ']' : '',
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }
  const body = parts.join('\n\n');
  if (!rows.length || body.length > 50000) throw Error('Invalid selection');
  await env.STORAGE.put(
    'draft:' + draftId,
    JSON.stringify({
      kind: 'posts',
      idOriginal: '',
      expectedSha: '',
      visibility: 'private',
      privateVersion: '',
      photos,
      videoUpload,
      updated: Date.now(),
      record: {
        title: rows[0].day,
        category: 'life',
        date: new Date().toISOString(),
        body,
        images: [],
        tags: [],
        place: '',
        layout: 'auto',
        aspect: 'square',
      },
    }),
  );
}
// Only the owner can trigger opening. The transaction moves due capsules
// into notes and lets the existing asset triggers index their media.
async function openDue(db: D1Database, today: string) {
  if (
    !(await sql(
      db,
      'SELECT 1 FROM archive_capsules WHERE opens_on<=? LIMIT 1',
      today,
    ).first())
  )
    return;
  await db.batch([
    sql(
      db,
      `INSERT INTO notes(id,opens_on,date,day,body,place,link,category,tags,mood,media,version,visibility)
             SELECT id,opens_on,date,day,body,place,link,category,tags,mood,media,version,'private'
             FROM archive_capsules WHERE opens_on<=?`,
      today,
    ),
    sql(db, 'DELETE FROM archive_capsules WHERE opens_on<=?', today),
  ]);
}

async function save(request: Request, env: Ready, seal: boolean) {
  const len = Number(request.headers.get('content-length'));
  if (!Number.isSafeInteger(len) || len <= 0 || len > 24 * 1024 * 1024)
    return bad(413);
  const form = await request.formData();
  const r = record.parse(JSON.parse(String(form.get('record'))));
  if (seal) {
    if (
      !r.opensOn ||
      r.opensOn <= localDay(new Date().toISOString()) ||
      r.id ||
      r.version ||
      r.keep.length ||
      r.visibility !== 'private' ||
      !Number.isFinite(Date.parse(r.opensOn)) ||
      new Date(r.opensOn).toISOString().slice(0, 10) !== r.opensOn
    )
      return bad();
  } else if (r.opensOn !== undefined) return bad();
  const db = env.ARCHIVE,
    previous = r.id
      ? await sql(
          db,
          'SELECT * FROM notes WHERE id=? AND deleted=0',
          r.id,
        ).first<Row>()
      : null;
  if (r.id && (!previous || previous.version !== r.version)) return bad(409);
  const media: Asset[] = (
    previous ? (JSON.parse(previous.media) as Asset[]) : []
  ).filter((m) => r.keep.includes(m.key));
  const files = form.getAll('asset'),
    thumbs = form.getAll('thumb');
  if (
    files.length + media.length > 12 ||
    !(files.length + media.length || r.body.trim() || r.link || r.place)
  )
    return bad();
  const created: string[] = [];
  try {
    for (const f of files) {
      if (typeof f === 'string' || !f.size || f.size > 20 * 1024 * 1024)
        throw Error();
      const asset: Asset = await storeFile(
        env,
        new Uint8Array(await f.arrayBuffer()),
      );
      created.push(asset.key);
      if (asset.type.startsWith('image/')) {
        const thumb = thumbs.shift();
        if (thumb && typeof thumb !== 'string' && thumb.size < 2000000) {
          const bytes = new Uint8Array(await thumb.arrayBuffer());
          if (!mime(bytes).startsWith('image/')) throw Error();
          asset.thumb = (await storeFile(env, bytes)).key;
          created.push(asset.thumb);
        }
      }
      media.push(asset);
    }
    const values: (string | number)[] = [
      r.date,
      localDay(r.date),
      r.body,
      r.place,
      r.link,
      r.category,
      r.tags,
      r.mood ?? previous?.mood ?? '',
      JSON.stringify(media),
    ];
    if (seal) {
      const id = uuid();
      await sql(
        db,
        'INSERT INTO archive_capsules(id,opens_on,date,day,body,place,link,category,tags,mood,media,version) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        id,
        r.opensOn,
        ...values,
        uuid(),
      ).run();
      return ok({ id, opensOn: r.opensOn });
    }
    values.push(
      r.visibility,
      Number(r.comments && r.visibility === 'public'),
      uuid(),
    );
    const result = await (
      previous
        ? sql(
            db,
            'UPDATE notes SET date=?,day=?,body=?,place=?,link=?,category=?,tags=?,mood=?,media=?,visibility=?,comments=?,version=? WHERE id=? AND version=? AND deleted=0 RETURNING *',
            ...values,
            r.id,
            r.version,
          )
        : sql(
            db,
            'INSERT INTO notes(date,day,body,place,link,category,tags,mood,media,visibility,comments,version,id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *',
            ...values,
            uuid(),
          )
    ).first<Row>();
    if (!result) throw Error();
    return ok(clean(result, true));
  } catch {
    if (created.length) await env.VAULT.delete(created);
    return bad(409);
  }
}
export async function archive(
  req: Request,
  bindings: ArchiveEnv,
  check: () => Promise<unknown>,
) {
  if (!bindings.ARCHIVE || !bindings.VAULT) return bad(503);
  const env = bindings as Ready,
    db = env.ARCHIVE,
    url = new URL(req.url),
    p = url.searchParams,
    path = url.pathname.slice('/archive/'.length);
  const ip = req.headers.get('CF-Connecting-IP') || 'local';
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(ip + ':' + Math.floor(now() / 86400)),
  );
  const fingerprint = Array.from(new Uint8Array(digest)).join('.');
  if (path === 'wechat') {
    if (!(await rate(db, 'wx-ip:' + fingerprint, 300))) return bad(429);
    return wechat(req, env);
  }
  const auth = req.headers.get('Authorization') || '',
    viewer = auth.match(/^Bearer v-([a-f0-9]{64})$/)?.[1];
  let owner = false;
  if (viewer) {
    if (path === 'signout' && req.method === 'POST') {
      await sql(db, 'DELETE FROM viewers WHERE token=?', viewer).run();
      return ok();
    }
    if (
      !(await sql(
        db,
        "SELECT 1 FROM viewers JOIN grants USING(uid) WHERE kind='github' AND token=? AND expires>unixepoch()",
        viewer,
      ).first())
    )
      return bad(401);
  } else if (auth) {
    await check();
    owner = true;
  }
  if (!owner && !(await rate(db, 'api:' + fingerprint, 180))) return bad(429);
  const scope =
    'deleted=0' +
    (owner
      ? ''
      : viewer
        ? " AND visibility IN ('public','invited')"
        : " AND visibility='public'");
  const today = localDay(new Date().toISOString());
  const find = (extra: string, ...args: unknown[]) =>
    sql(db, 'SELECT * FROM notes WHERE ' + scope + ' AND ' + extra, ...args);
  const get = (id: string) => find('id=?', id).first<Row>();
  const query = (k: string) => p.get(k) || '';
  if (path === 'find' && req.method === 'POST') {
    const filters = z
      .record(z.string(), z.string().max(500))
      .parse(JSON.parse(new TextDecoder().decode(await bounded(req, 4096))));
    for (const [k, v] of Object.entries(filters)) p.set(k, v);
  }
  if (req.method === 'GET' || (path === 'find' && req.method === 'POST')) {
    if (owner && path !== 'media') await openDue(db, today);
    if (path === 'capsules') {
      if (!owner) return ok([]);
      return ok(
        (
          await sql(
            db,
            'SELECT id,opens_on AS opensOn FROM archive_capsules ORDER BY opens_on,id',
          ).all()
        ).results,
      );
    }
    if (path === 'timeline') {
      const offset = z.coerce
        .number()
        .int()
        .nonnegative()
        .parse(query('offset') || 0);
      const size = 500;
      const { results } = await sql(
        db,
        `SELECT id,day,
          (SELECT value FROM json_each(notes.media)
           WHERE json_extract(value,'$.type') LIKE 'image/%' LIMIT 1) AS photo
         FROM notes WHERE ${scope}
         ORDER BY date DESC,id DESC LIMIT ? OFFSET ?`,
        size + 1,
        offset,
      ).all<{ id: string; day: string; photo: string | null }>();
      return ok({
        items: results.slice(0, size).map(({ id, day, photo }) => ({
          id,
          day,
          ...(photo ? { photo: JSON.parse(photo) as Asset } : {}),
        })),
        more: results.length > size,
      });
    }
    if (path === 'frames') {
      const ids = z.array(id).min(1).max(30).parse(query('ids').split(','));
      const rows = await find(
        'id IN (SELECT value FROM json_each(?))',
        JSON.stringify(ids),
      ).all<Row>();
      const byId = new Map(
        rows.results.map((row) => [row.id, clean(row, owner)]),
      );
      return ok([...new Set(ids)].map((key) => byId.get(key)).filter(Boolean));
    }
    if (path === 'start') {
      const latest = await sql(
        db,
        'SELECT max(day) AS day FROM notes WHERE ' + scope,
      ).first<{ day: string }>();
      let target =
        query('id') === 'oldest'
          ? (await find('1 ORDER BY date LIMIT 1').first<Row>())?.day
          : (await get(query('id')))?.day;
      if (/^month-\d{4}-\d\d$/.test(query('id')))
        target = (
          await find(
            'substr(day,1,7)=? ORDER BY day DESC LIMIT 1',
            query('id').slice(6),
          ).first<Row>()
        )?.day;
      return ok({ latest: latest?.day, target });
    }
    if (path === 'days') {
      const yr = z
        .string()
        .regex(/^\d{4}$/)
        .parse(query('year'));
      return ok(
        (
          await sql(
            db,
            "SELECT day,count(*) AS count,sum((SELECT count(*) FROM json_each(notes.media) WHERE json_extract(value,'$.type') LIKE 'image/%')) AS photos FROM notes WHERE " +
              scope +
              ' AND day BETWEEN ? AND ? GROUP BY day ORDER BY day DESC',
            yr + '-01-01',
            yr + '-12-31',
          ).all()
        ).results,
      );
    }
    if (path === 'random' || path === 'neighbor') {
      const expr =
        path === 'random'
          ? 'day<? ORDER BY random()'
          : query('dir') === '-1'
            ? 'day<? ORDER BY day DESC'
            : 'day>? ORDER BY day ASC';
      const r = await find(
        expr + ' LIMIT 1',
        path === 'random' ? today : query('day'),
      ).first<Row>();
      return ok(r ? { id: r.id, day: r.day } : path === 'random' ? null : {});
    }
    if (path === 'list' || path === 'find') {
      const filters = ['1=1'],
        args: string[] = [];
      for (const [k, condition] of Object.entries({
        day: 'day=?',
        from: 'day>=?',
        to: 'day<=?',
        category: 'category=?',
        q: "instr(lower(body||' '||place||' '||tags||' '||category||' '||mood||' '||link),lower(?))>0",
      }))
        if (query(k)) {
          filters.push(condition);
          args.push(query(k));
        }
      if (owner && query('source')) {
        filters.push('source=?');
        args.push(query('source'));
      }
      if (query('anniversary')) {
        filters.push('substr(day,6)=? AND day<?');
        args.push(query('anniversary'), today);
      }
      const type = query('type');
      if (type) {
        if (['image', 'audio', 'video'].includes(type)) {
          filters.push(
            "EXISTS(SELECT 1 FROM json_each(notes.media) WHERE json_extract(value,'$.type') LIKE ?)",
          );
          args.push(type + '/%');
        } else
          filters.push(
            type === 'place'
              ? "place<>''"
              : type === 'link'
                ? "link<>''"
                : "body<>''",
          );
      }
      const limit = z.coerce
        .number()
        .int()
        .min(1)
        .max(30)
        .parse(query('limit') || 30);
      const offset = z.coerce
        .number()
        .int()
        .nonnegative()
        .parse(query('offset') || 0);
      const rows = await find(
        filters.join(' AND ') + ' ORDER BY date DESC,id DESC LIMIT ? OFFSET ?',
        ...args,
        limit,
        offset,
      ).all<Row>();
      return ok(rows.results.map((r) => clean(r, owner)));
    }
    if (path === 'media') {
      const k = id.parse(query('key'));
      const r = await find(
        'id IN (SELECT entry FROM archive_assets WHERE key=?) LIMIT 1',
        k,
      ).first<Row>();
      if (!r) return bad(404);
      const data = await env.VAULT.get(k);
      if (!data) return bad(404);
      return new Response(data.body as unknown as ReadableStream, {
        headers: {
          'Content-Type':
            data.httpMetadata?.contentType || 'application/octet-stream',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'Content-Disposition': 'attachment',
        },
      });
    }
    if (path === 'comments') {
      const article = await get(query('id'));
      if (!article?.comments || article.visibility !== 'public')
        return bad(404);
      return ok(
        (
          await sql(
            db,
            'SELECT message FROM responses WHERE entry=? AND approved=1 ORDER BY created DESC LIMIT 100',
            query('id'),
          ).all()
        ).results,
      );
    }
    if (owner && path === 'manage')
      return ok({
        users: (await sql(db, 'SELECT kind,uid FROM grants').all()).results,
        messages: (
          await sql(
            db,
            'SELECT * FROM responses ORDER BY approved,created DESC LIMIT 100 OFFSET ?',
            z.coerce
              .number()
              .int()
              .nonnegative()
              .parse(query('offset') || 0),
          ).all()
        ).results,
      });
    return bad(404);
  }
  if (req.method !== 'POST') return bad(405);
  if (owner && (path === 'save' || path === 'seal'))
    return save(req, env, path === 'seal');
  if (!owner && path !== 'comment') return bad(403);
  const data = JSON.parse(new TextDecoder().decode(await bounded(req, 20000)));
  if (path === 'comment') {
    const v = z
      .object({ id, message: z.string().trim().min(1).max(500) })
      .parse(data);
    if (!(await rate(db, 'comment:' + fingerprint, 3, 300))) return bad(429);
    const result = await sql(
      db,
      "INSERT INTO responses(id,entry,message) SELECT ?,id,? FROM notes WHERE id=? AND deleted=0 AND comments=1 AND visibility='public'",
      uuid(),
      v.message,
      v.id,
    ).run();
    return result.meta.changes ? ok() : bad(404);
  }
  if (path === 'moderate') {
    const v = z.object({ id, remove: z.boolean() }).parse(data);
    await sql(
      db,
      v.remove
        ? 'DELETE FROM responses WHERE id=?'
        : 'UPDATE responses SET approved=1 WHERE id=?',
      v.id,
    ).run();
    return ok();
  }
  if (path === 'access') {
    const v = z
      .object({
        kind: z.enum(['github', 'wechat']),
        uid: z.string().regex(/^[\w-]{1,80}$/),
        remove: z.boolean(),
      })
      .parse(data);
    if (v.kind === 'github' && !/^\d+$/.test(v.uid)) return bad();
    if (v.remove)
      await db.batch([
        sql(db, 'DELETE FROM grants WHERE kind=? AND uid=?', v.kind, v.uid),
        sql(db, 'DELETE FROM viewers WHERE uid=?', v.uid),
        sql(db, 'DELETE FROM confirmations WHERE sender=?', v.uid),
      ]);
    else
      await sql(
        db,
        'INSERT OR IGNORE INTO grants(kind,uid) VALUES(?,?)',
        v.kind,
        v.uid,
      ).run();
    return ok();
  }
  if (path === 'batch') {
    const v = z
      .object({
        records: z
          .array(z.object({ id, version: id }))
          .min(1)
          .max(40),
        action: z.enum(['public', 'private', 'invited', 'delete', 'draft']),
      })
      .parse(data);
    const rows = (
      await sql(
        db,
        "SELECT * FROM notes WHERE deleted=0 AND (id,version) IN (SELECT json_extract(value,'$.id'),json_extract(value,'$.version') FROM json_each(?)) ORDER BY date",
        JSON.stringify(v.records),
      ).all<Row>()
    ).results;
    if (rows.length !== v.records.length) return bad(409);
    if (v.action === 'draft') {
      await draft(env, rows);
      return ok();
    }
    const result = await sql(
      db,
      "UPDATE notes SET visibility=?,deleted=?,comments=0,version=lower(hex(randomblob(16))) WHERE deleted=0 AND (id,version) IN (SELECT json_extract(value,'$.id'),json_extract(value,'$.version') FROM json_each(?)) AND (SELECT count(*) FROM notes n JOIN json_each(?) j ON n.id=json_extract(j.value,'$.id') AND n.version=json_extract(j.value,'$.version') WHERE n.deleted=0)=?",
      v.action === 'delete' ? 'private' : v.action,
      Number(v.action === 'delete'),
      JSON.stringify(v.records),
      JSON.stringify(v.records),
      rows.length,
    ).run();
    return result.meta.changes === rows.length ? ok() : bad(409);
  }
  return bad(404);
}
