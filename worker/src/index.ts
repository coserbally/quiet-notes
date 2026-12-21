import {archive,sql,type ArchiveEnv} from './archive.ts';
import type { SendEmail } from './email';
import { z } from 'astro/zod';
interface KV {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number },
  ): Promise<void>;
  delete(key: string): Promise<void>;
  list(options: { prefix: string; cursor?: string; limit?: number }): Promise<{ keys: { name: string }[]; cursor?: string; list_complete?: boolean }>;
}
interface Env extends ArchiveEnv {
  CONTACT_EMAIL: SendEmail;
  AI: { run(model: string, input: { text: string; source_lang: string; target_lang: string }): Promise<{ translated_text?: string }> };
  STORAGE: KV;
  VIEWER_CLIENT_ID?:string;
  VIEWER_CLIENT_SECRET?:string;
  GITHUB_CLIENT_ID: string;
  GITHUB_CLIENT_SECRET: string;
  OWNER_ID: string;
  REPO: string;
  SITE_URL: string;
  API_URL: string;
}
interface Session {
  token: string;
  expires: number;
}
const str = (max: number) => z.string().max(max);
const path = z.string().regex(/^\/uploads\/[a-zA-Z0-9._-]+$/);
const recordSchema = z.object({
  body: str(50000).default(''),
  title: str(160).default(''),
  description: str(300).default(''),
  date: z.string().datetime({ offset: true }),
  category: z.enum(['life', 'research', 'travel']).default('life'),
  place: str(100).default(''),
  destination: str(20).default(''),
  cover: z.union([path, z.literal('')]).default(''),
  coverShape: z.enum(['auto', 'wide', 'square', 'portrait']).default('auto'),
  coverX: z.coerce.number().min(0).max(100).default(50),
  coverY: z.coerce.number().min(0).max(100).default(50),
  coverZoom: z.coerce.number().min(100).max(300).default(100),
  coverOpacity: z.coerce.number().min(0).max(60).default(26),
  travelDate: str(100).default(''),
  tags: z.array(str(60)).max(30).default([]),
  layout: z.enum(['auto', 'four', 'feature']).default('auto'),
  aspect: z
    .enum(['original', 'square', 'landscape', 'portrait'])
    .default('square'),
  images: z.array(path.nullable()).max(9).default([]),
  video: z.union([path.regex(/\.(mp4|webm)$/), z.literal('')]).default(''),
});
const siteSchema = z.object({
  name: str(40).min(1),
  intro: str(1000),
  about: str(10000),
  todos: z
    .array(
      z.object({
        id: str(100).min(1),
        title: str(160).min(1),
        status: z.enum(['wish', 'doing', 'done']),
        description: str(2000).optional(),
        completedAt: str(30).optional(),
        link: z
          .string()
          .max(1000)
          .refine(
            (s) => !s || /^https?:\/\//.test(s),
            'Only HTTP links are allowed',
          )
          .optional(),
      }),
    )
    .max(25),
});
const uploadSchema = z.object({
  index: z.number().int().min(0).max(8),
  mime: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  data: z.string().max(12 * 1024 * 1024),
});
const videoUploadSchema = z.object({
  mime: z.enum(['video/mp4', 'video/webm']),
  data: z.string().max(14 * 1024 * 1024),
});
const payloadSchema = z.object({
  kind: z.enum(['moments', 'posts']),
  id: str(200).default(''),
  expectedSha: z
    .string()
    .regex(/^([a-f0-9]{40})?$/)
    .default(''),
  record: recordSchema,
  uploads: z.array(uploadSchema).max(9).default([]),
  videoUpload: videoUploadSchema.optional(),
  coverUpload: uploadSchema.omit({ index: true }).optional(),
});
type RecordData = z.infer<typeof recordSchema>;
class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
const random = () =>
  crypto.randomUUID().replaceAll('-', '') +
  crypto.randomUUID().replaceAll('-', '');
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
const decode = (s: string) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)),
  );
function key(kind: string, id: string) {
  if (
    !['posts', 'moments'].includes(kind) ||
    !id ||
    id.includes('..') ||
    id.includes('/') ||
    id.includes('\\')
  )
    throw new HttpError(400, 'Invalid content ID');
  return `src/content/${kind}/${id}.md`;
}
async function github(
  env: Env,
  token: string,
  route: string,
  method = 'GET',
  body?: unknown,
): Promise<any> {
  const r = await fetch(`https://api.github.com${route}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Between-Lines-Journal',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 404) return null;
  if (!r.ok)
    throw new HttpError(
      r.status === 409 || r.status === 422 ? 409 : r.status === 401 ? 401 : 502,
      r.status === 409 || r.status === 422
        ? 'Content changed on another device. Reopen it before editing.'
        : `GitHub request failed (${r.status}). Check app installation and permissions.`,
    );
  return r.status === 204 ? {} : r.json();
}
const repoPath = (env: Env) => `/repos/${env.REPO}`;
async function getFile(env: Env, token: string, path: string) {
  return github(
    env,
    token,
    `${repoPath(env)}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=main`,
  );
}
async function commit(
  env: Env,
  session: Session,
  files: { path: string; content?: string; sha?: string | null }[],
  message: string,
  expectedRoomSha?: string,
) {
  const ref = await github(
    env,
    session.token,
    `${repoPath(env)}/git/ref/heads/main`,
  );
  if (!ref)
    throw new HttpError(409, 'The repository main branch does not exist.');
  if (expectedRoomSha) {
    const snapshot = await github(env, session.token, repoPath(env)+'/contents/src/data/room.json?ref='+ref.object.sha);
    await checkExpected(snapshot, expectedRoomSha);
  }
  const parent = await github(
    env,
    session.token,
    `${repoPath(env)}/git/commits/${ref.object.sha}`,
  );
  const tree = await github(
    env,
    session.token,
    `${repoPath(env)}/git/trees`,
    'POST',
    {
      base_tree: parent.tree.sha,
      tree: files.map((f) => ({
        path: f.path,
        mode: '100644',
        type: 'blob',
        ...(f.content !== undefined ? { content: f.content } : { sha: f.sha }),
      })),
    },
  );
  const created = await github(
    env,
    session.token,
    `${repoPath(env)}/git/commits`,
    'POST',
    {
      message,
      tree: tree.sha,
      parents: [ref.object.sha],
      author: {
        name: 'Ethanverse',
        email: '267226459+coserbally@users.noreply.github.com',
      },
    },
  );
  await github(
    env,
    session.token,
    `${repoPath(env)}/git/refs/heads/main`,
    'PATCH',
    { sha: created.sha, force: false },
  );
  return created.sha as string;
}
async function newJob(env: Env, sha: string, url: string) {
  const id = random();
  await env.STORAGE.put(
    `job:${id}`,
    JSON.stringify({ sha, url, created: Date.now() }),
    { expirationTtl: 86400 },
  );
  return { job: id };
}
function fm(data: Record<string, unknown>, body: string) {
  return `---\n${Object.entries(data)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join('\n')}\n---\n\n${body}\n`;
}
// Read only fields we write, while supporting existing YAML dates and simple arrays.
async function parseMarkdown(content: string) {
  const { default: YAML } = await import('yaml');
  const match = content.match(
    /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n)?([\s\S]*)$/,
  );
  if (!match) throw new HttpError(422, 'Invalid Markdown front matter');
  const meta = YAML.parse(match[1]);
  return {
    ...meta,
    body: match[2].replace(/^\n/, '').replace(/\n$/, ''),
    date: new Date(meta.date).toISOString(),
    images: meta.images || [],
    tags: meta.tags || [],
  };
}
async function requireSession(request: Request, env: Env) {
  const bearer = request.headers
    .get('Authorization')
    ?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!bearer) throw new HttpError(401, 'Please sign in with GitHub.');
  const value = await env.STORAGE.get(`session:${bearer}`);
  if (!value)
    throw new HttpError(401, 'Your session expired. Please sign in again.');
  const session = JSON.parse(value) as Session;
  if (session.expires < Date.now())
    throw new HttpError(401, 'Your session expired. Please sign in again.');
  return { session, bearer };
}
function validateImage(upload: z.infer<typeof uploadSchema>) {
  let bytes: string;
  try {
    bytes = atob(upload.data);
  } catch {
    throw new HttpError(400, 'Invalid image encoding');
  }
  if (bytes.length > 8 * 1024 * 1024)
    throw new HttpError(413, 'Each image must be under 8 MB');
  const isPng = bytes.startsWith('\x89PNG\r\n\x1a\n'),
    isJpg = bytes.startsWith('\xff\xd8\xff'),
    isGif = bytes.startsWith('GIF87a') || bytes.startsWith('GIF89a'),
    isWebp = bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP';
  if (!(
    (upload.mime === 'image/png' && isPng) ||
    (upload.mime === 'image/jpeg' && isJpg) ||
    (upload.mime === 'image/gif' && isGif) ||
    (upload.mime === 'image/webp' && isWebp)
  ))
    throw new HttpError(400, 'Image type does not match its contents');
}
function validateVideo(upload: z.infer<typeof videoUploadSchema>) {
  let bytes: string;
  try {
    bytes = atob(upload.data);
  } catch {
    throw new HttpError(400, 'Invalid video encoding');
  }
  if (!bytes.length || bytes.length > 10 * 1024 * 1024)
    throw new HttpError(413, 'Each video must be between 1 byte and 10 MB');
  const mp4 =
    bytes.length >= 24 &&
    bytes.slice(4, 8) === 'ftyp' &&
    /^(isom|iso[2-9]|mp4[12]|avc1|M4V |dash)$/.test(bytes.slice(8, 12));
  const webm =
    bytes.startsWith('\x1a\x45\xdf\xa3') &&
    bytes.slice(0, 4096).includes('webm');
  if (!(
    (upload.mime === 'video/mp4' && mp4) ||
    (upload.mime === 'video/webm' && webm)
  ))
    throw new HttpError(
      400,
      'Use a valid MP4 or WebM video. Convert MOV files to MP4 first.',
    );
}
async function bodyJson(request: Request) {
  if (Number(request.headers.get('Content-Length')) > 20 * 1024 * 1024)
    throw new HttpError(413, 'Upload too large');
  const text = await request.text();
  if (text.length > 20 * 1024 * 1024)
    throw new HttpError(413, 'Upload too large');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }
}
async function checkExpected(file: any, expected: string) {
  if ((file?.sha || '') !== expected)
    throw new HttpError(
      409,
      'Content changed on another device. Reopen it before editing.',
    );
}
async function guestPage(storage: KV, state: 'public' | 'pending', url: URL) {
  const prefix = 'guest:' + state + ':';
  const cursor = url.searchParams.get('cursor') || undefined;
  const page = await storage.list({prefix, cursor, limit: 25});
  const entries = await Promise.all(page.keys.map(async ({name}) => {
    if (!name.startsWith(prefix)) return null;
    const raw = await storage.get(name);
    return raw ? {id: name.slice(prefix.length), ...JSON.parse(raw)} : null;
  }));
  return json({ entries: entries.filter(Boolean), cursor: page.list_complete ? null : page.cursor || null });
}

async function routes(request: Request, env: Env): Promise<Response> {
  const u = new URL(request.url);
  const route = u.pathname;
  if(route.startsWith('/archive/')) return archive(request,env,()=>requireSession(request,env))
  const needsConfig = ['/setup', '/setup/callback', '/health', '/auth/start', '/auth/callback'].includes(route);
  const privateConfig = needsConfig ? await env.STORAGE.get('config:github') : null;
  if (privateConfig) {
    const config = JSON.parse(privateConfig);
    env = {
      ...env,
      GITHUB_CLIENT_ID: config.clientId,
      GITHUB_CLIENT_SECRET: config.clientSecret,
    };
  }
  if (route === '/translate' && request.method === 'POST') {
    if (!request.headers.get('Origin')) throw new HttpError(403, 'Origin required');
    const input = z.object({ texts: z.array(z.string().min(1).max(3000)).min(1).max(12) }).parse(await bodyJson(request));
    if (input.texts.join('').length > 12000) throw new HttpError(413, 'Translation request too large');
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const day = new Date().toISOString().slice(0, 10);
    const unique = [...new Set(input.texts)];
    const keys = await Promise.all(unique.map(async text => {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return `translation:en:v1:${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')}`;
    }));
    const values = await Promise.all(keys.map(key => env.STORAGE.get(key)));
    const misses = values.filter(value => value === null).length;
    if (misses) {
      const quotaKey = `translation-quota:${day}:${ip}`;
      const count = Number(await env.STORAGE.get(quotaKey) || 0);
      if (count + misses > 120) throw new HttpError(429, 'Translation limit reached');
      await env.STORAGE.put(quotaKey, String(count + misses), { expirationTtl: 86400 });
    }
    const translated = await Promise.all(unique.map(async (text, i) => {
      if (values[i] !== null) return values[i]!;
      const answer = await env.AI.run('@cf/meta/m2m100-1.2b', { text, source_lang: 'zh', target_lang: 'en' });
      if (!answer.translated_text) throw new HttpError(502, 'Translation failed');
      await env.STORAGE.put(keys[i], answer.translated_text, { expirationTtl: 2592000 });
      return answer.translated_text;
    }));
    return json({ texts: input.texts.map(text => translated[unique.indexOf(text)]) });
  }
  if (route === '/setup') {
    if (privateConfig)
      return new Response(
        'GitHub App is already configured. Return to the journal and sign in.',
        { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
      );
    const state = random();
    await env.STORAGE.put(`setup:${state}`, 'pending', { expirationTtl: 600 });
    const manifest = {
      name: 'Between Lines Journal - coserbally',
      url: env.SITE_URL,
      redirect_url: `${env.API_URL}/setup/callback`,
      callback_urls: [`${env.API_URL}/auth/callback`],
      public: false,
      hook_attributes: { active: false, url: `${env.API_URL}/unused-webhook` },
      default_permissions: {
        contents: 'write',
        actions: 'read',
        metadata: 'read',
      },
      default_events: [],
    };
    const value = JSON.stringify(manifest)
      .replaceAll('&', '&amp;')
      .replaceAll('"', '&quot;')
      .replaceAll('<', '&lt;');
    return new Response(
      `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>连接 GitHub · Ethanverse</title><style>body{font:16px/1.8 system-ui;max-width:620px;margin:12vh auto;padding:25px;color:#202a2e;background:#f7f7f4}h1{font:32px system-ui;font-weight:600}button,a{display:inline-block;background:#315c68;color:#fff;padding:12px 25px;border:0;border-radius:4px;font:inherit}small{color:#697579}</style><h1>为你的博客连接 GitHub</h1><p>创建由你拥有的私人 GitHub App。安装时仅选择 quiet-notes 仓库。</p><p>权限：读写博客文件、读取自动部署状态。不需要访问邮箱、其他仓库或账号设置。</p><form action="https://github.com/settings/apps/new?state=${state}" method="post"><input type="hidden" name="manifest" value="${value}"><button>前往 GitHub 检查并创建</button></form><p><small>密钥仅保存在 Cloudflare 私有存储，不返回到浏览器或公开源码。</small></p></html>`,
      {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy':
            "default-src 'none'; style-src 'unsafe-inline'; form-action https://github.com; base-uri 'none'; frame-ancestors 'none'",
        },
      },
    );
  }
  if (route === '/setup/callback') {
    if (privateConfig)
      throw new HttpError(409, 'GitHub App is already configured.');
    const state = u.searchParams.get('state') || '';
    const code = u.searchParams.get('code') || '';
    if (
      !/^[a-f0-9]{64}$/.test(state) ||
      !(await env.STORAGE.get(`setup:${state}`)) ||
      !code
    )
      throw new HttpError(400, 'Setup expired. Start again.');
    await env.STORAGE.delete(`setup:${state}`);
    const response = await fetch(
      `https://api.github.com/app-manifests/${encodeURIComponent(code)}/conversions`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Between-Lines-Journal',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      },
    );
    if (!response.ok)
      throw new HttpError(400, 'Could not register the GitHub App.');
    const app = (await response.json()) as {
      owner: { id: number };
      client_id: string;
      client_secret: string;
      slug: string;
    };
    if (String(app.owner?.id) !== env.OWNER_ID)
      throw new HttpError(
        403,
        'Only the journal owner can configure this app.',
      );
    if (
      !app.client_id ||
      !app.client_secret ||
      !/^[a-zA-Z0-9-]+$/.test(app.slug)
    )
      throw new HttpError(400, 'Invalid app response.');
    await env.STORAGE.put(
      'config:github',
      JSON.stringify({
        clientId: app.client_id,
        clientSecret: app.client_secret,
        slug: app.slug,
      }),
    );
    return Response.redirect(
      `https://github.com/apps/${app.slug}/installations/new`,
      302,
    );
  }
  if (route === '/health')
    return json({
      ok: true,
      configured: !!(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
      owner: !!env.OWNER_ID,
    });
  if (route === '/auth/start') {
    const viewer=u.searchParams.get('viewer')==='1'
    if(viewer&&(!env.VIEWER_CLIENT_ID||!env.VIEWER_CLIENT_SECRET||!env.ARCHIVE))throw new HttpError(503,'Guest login is not configured.')
    if (!viewer&&(!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET))
      throw new HttpError(503, 'GitHub App is not configured yet.');
    const redirect = u.searchParams.get('redirect') || '';
    const nonce = u.searchParams.get('nonce') || '';
    if (
      redirect !== `${env.SITE_URL.replace(/\/$/, '')}/auth/callback/` ||
      !/^[-a-f0-9]{36}$/.test(nonce)
    )
      throw new HttpError(400, 'Invalid login return URL');
    const state = random();
    await env.STORAGE.put(
      `oauth:${state}`,
      JSON.stringify({ redirect, nonce, viewer }),
      { expirationTtl: 600 },
    );
    const auth = new URL('https://github.com/login/oauth/authorize');
    auth.searchParams.set('client_id', viewer?env.VIEWER_CLIENT_ID!:env.GITHUB_CLIENT_ID);
    auth.searchParams.set('redirect_uri', `${env.API_URL}/auth/callback`);
    auth.searchParams.set('state', state);
    if(!viewer) auth.searchParams.set('repository_id', '1488728500');
    return Response.redirect(auth.href, 302);
  }
  if (route === '/auth/callback') {
    const state = u.searchParams.get('state') || '';
    if (!/^[a-f0-9]{64}$/.test(state))
      throw new HttpError(400, 'Invalid login state');
    const stored = await env.STORAGE.get(`oauth:${state}`);
    if (!stored) throw new HttpError(400, 'Login expired. Please start again.');
    await env.STORAGE.delete(`oauth:${state}`);
    const flow = JSON.parse(stored);
    const code = u.searchParams.get('code');
    if (!code) throw new HttpError(400, 'GitHub sign-in was cancelled.');
    const response = await fetch(
      'https://github.com/login/oauth/access_token',
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: flow.viewer?env.VIEWER_CLIENT_ID:env.GITHUB_CLIENT_ID,
          client_secret: flow.viewer?env.VIEWER_CLIENT_SECRET:env.GITHUB_CLIENT_SECRET,
          code,
          redirect_uri: `${env.API_URL}/auth/callback`,
        }),
      },
    );
    const auth = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!auth.access_token) throw new HttpError(401, 'GitHub sign-in failed.');
    const user = await github(env, auth.access_token, '/user');
    if(flow.viewer){
      const uid=String(user?.id)
      if(!env.ARCHIVE||!await sql(env.ARCHIVE,"SELECT 1 FROM grants WHERE kind='github' AND uid=?",uid).first())throw new HttpError(403,'Invitation required.')
      const viewer=random()
      await env.ARCHIVE.batch([sql(env.ARCHIVE,'DELETE FROM viewers WHERE expires<=unixepoch()'),sql(env.ARCHIVE,'INSERT INTO viewers VALUES(?,?,unixepoch()+7200)',viewer,uid)])
      return Response.redirect(flow.redirect+'#viewer=v-'+viewer+'&nonce='+flow.nonce,302)
    }
    if (String(user?.id) !== env.OWNER_ID)
      throw new HttpError(
        403,
        'This journal can only be managed by its owner.',
      );
    const repo = await github(env, auth.access_token, repoPath(env));
    if (!repo?.permissions?.push)
      throw new HttpError(
        403,
        'Install the GitHub App on the journal repository first.',
      );
    const session = random();
    const expiresIn = Math.min(auth.expires_in || 28800, 28800);
    await env.STORAGE.put(
      `session:${session}`,
      JSON.stringify({
        token: auth.access_token,
        expires: Date.now() + expiresIn * 1000,
      }),
      { expirationTtl: expiresIn },
    );
    return Response.redirect(
      `${flow.redirect}#session=${session}&nonce=${flow.nonce}`,
      302,
    );
  }
  if (route === '/contact' && request.method === 'POST') {
    if (!request.headers.get('Origin') || request.headers.get('Content-Type')?.split(';')[0] !== 'application/json')
      throw new HttpError(403, 'Origin and JSON required');
    if (Number(request.headers.get('Content-Length')) > 16384)
      throw new HttpError(413, 'Message too long');
    const { message, email } = z.object({
      message: z.string().trim().min(1).max(3000),
      email: z.union([z.literal(''), z.string().max(254).email().regex(/^[^\r\n]+$/)]).optional(),
      website: z.literal('').optional(),
    }).strict().parse(await bodyJson(request));
    const quota = 'contact-rate:' + (request.headers.get('CF-Connecting-IP') || 'unknown');
    if (await env.STORAGE.get(quota)) throw new HttpError(429, 'Please wait');
    await env.STORAGE.put(quota, '1', { expirationTtl: 60 });
    try {
      await env.CONTACT_EMAIL.send({
        from: 'contact@1705021.xyz',
        to: 'zepry123@163.com',
        subject: 'Ethanverse · 访客来信',
        ...(email ? { replyTo: email } : {}),
        text: '访客填写的回邮地址（未经验证）: ' + (email || '未填写') + '\n\n' + message,
      });
    } catch {
      throw new HttpError(503, 'Email unavailable');
    }
    return json({ sent: true });
  }
  if (route === '/guestbook' && request.method === 'GET')
    return guestPage(env.STORAGE, 'public', u);
  if (route === '/guestbook' && request.method === 'POST') {
    if (!request.headers.has('Origin') || !request.headers.get('Content-Type')?.startsWith('application/json'))
      throw new HttpError(403, 'Origin and JSON required');
    if (Number(request.headers.get('Content-Length')) > 8192) throw new HttpError(413, 'Message too long');
    const entry = z.object({
      name: z.string().trim().max(36),
      message: z.string().trim().min(1).max(500),
      website: z.literal('').optional(),
      publish: z.literal(true).optional(),
    }).strict().parse(await bodyJson(request));
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const quota = 'guest-rate:' + ip;
    if (await env.STORAGE.get(quota)) throw new HttpError(429, 'Too many messages');
    await env.STORAGE.put(quota, '1', { expirationTtl: 60 });
    // Reverse timestamps keep newest entries first across paginated KV lists.
    const id = (9999999999999 - Date.now()) + '-' + crypto.randomUUID();
    const record = { name: entry.name, message: entry.message, created: new Date().toISOString() };
    // Older pages still promise review before publication.
    const prefix = entry.publish ? 'guest:public:' : 'guest:pending:';
    await env.STORAGE.put(prefix + id, JSON.stringify(record));
    return entry.publish ? json({ entry: { id, ...record } }, 201) : json({ pending: true }, 202);
  }
  const { session, bearer } = await requireSession(request, env);
  if (route === '/guestbook/manage' && request.method === 'GET')
    return guestPage(env.STORAGE, 'pending', u);
  if (route === '/guestbook/manage' && request.method === 'POST') {
    const {id, action} = z.object({
      id: z.string().regex(/^\d{13}-[a-f0-9-]{36}$/),
      action: z.enum(['approve', 'reject', 'remove']),
    }).parse(await bodyJson(request));
    const pending = 'guest:pending:' + id;
    const published = 'guest:public:' + id;
    if (action === 'approve') {
      const raw = await env.STORAGE.get(pending);
      if (!raw) throw new HttpError(404, 'Message not found');
      await env.STORAGE.put(published, raw);
    }
    await env.STORAGE.delete(action === 'remove' ? published : pending);
    return json({ok:true});
  }
  if (route === '/session') return json({ owner: true });
  if (route === '/logout' && request.method === 'POST') {
    await env.STORAGE.delete(`session:${bearer}`);
    return json({ ok: true });
  }
  // Private records live only in authenticated KV, including new media uploads.
  if (route === '/private' && request.method === 'GET') {
    const list = await env.STORAGE.list({ prefix: env.ARCHIVE?'private:posts:':'private:' });
    const items = [];
    for (const item of list.keys) {
      const raw = await env.STORAGE.get(item.name);
      if (raw) {
        const d = JSON.parse(raw);
        items.push({
          id: d.id,
          kind: d.kind,
          title:
            d.record.title ||
            d.record.body.slice(0, 60) ||
            d.record.place ||
            'Private record',
          date: d.record.date,
          version: d.version,
        });
      }
    }
    return json({ items: items.sort((a, b) => b.date.localeCompare(a.date)) });
  }
  if (route === '/private' && request.method === 'POST') {
    const raw = await bodyJson(request);
    if(env.ARCHIVE&&raw.kind==='moments')throw new HttpError(409,'Use Time Archive.');
    const input = payloadSchema.parse(raw);
    const id =
      input.id ||
      `${new Date().toISOString().slice(0, 10)}-${crypto.randomUUID().slice(0, 12)}`;
    key(input.kind, id);
    const storageKey = `private:${input.kind}:${id}`;
    const previous = await env.STORAGE.get(storageKey);
    if (
      (previous ? JSON.parse(previous).version : '') !==
      (raw.privateVersion || '')
    )
      throw new HttpError(
        409,
        'Private record changed. Reopen it before editing.',
      );
    if (input.kind === 'posts' && !input.record.title.trim())
      throw new HttpError(400, 'An article needs a title.');
    if (
      input.kind === 'moments' &&
      !input.record.body.trim() &&
      !input.record.images.length &&
      !input.record.video &&
      !input.videoUpload
    )
      throw new HttpError(400, 'Write something or add media.');
    for (const upload of input.uploads) validateImage(upload);
    if (input.coverUpload) validateImage({ ...input.coverUpload, index: 0 });
    const indexes = input.uploads.map((x) => x.index);
    if (
      new Set(indexes).size !== indexes.length ||
      input.uploads.some(
        (x) =>
          x.index >= input.record.images.length ||
          input.record.images[x.index] !== null,
      ) ||
      input.record.images.some((p, i) => p === null && !indexes.includes(i))
    )
      throw new HttpError(400, 'Invalid photo uploads');
    if (input.videoUpload) validateVideo(input.videoUpload);
    if (
      (input.record.layout === 'four' && input.record.images.length !== 4) ||
      (input.record.layout === 'feature' && input.record.images.length !== 3)
    )
      throw new HttpError(400, 'Photo count does not match selected layout.');
    const item = {
      ...input,
      id,
      expectedSha: '',
      version: crypto.randomUUID(),
      updated: Date.now(),
    };
    await env.STORAGE.put(storageKey, JSON.stringify(item));
    return json({ ok: true, id, version: item.version, private: true });
  }
  if (route === '/private/item' && request.method === 'GET') {
    const kind = u.searchParams.get('kind') || '',
      id = u.searchParams.get('id') || '';
    key(kind, id);
    const raw = await env.STORAGE.get(`private:${kind}:${id}`);
    if (!raw) throw new HttpError(404, 'Private record not found');
    return json(JSON.parse(raw));
  }
  if (route === '/private/trash' && request.method === 'POST') {
    const raw = await bodyJson(request);
    if(env.ARCHIVE&&raw.kind==='moments')throw new HttpError(409,'Use Time Archive.');
    key(raw.kind, raw.id);
    const storageKey = `private:${raw.kind}:${raw.id}`,
      item = await env.STORAGE.get(storageKey);
    if (!item) throw new HttpError(404, 'Private record not found');
    if (JSON.parse(item).version !== raw.version)
      throw new HttpError(409, 'Private record changed. Reopen it.');
    await env.STORAGE.put(
      `trash:${crypto.randomUUID()}`,
      JSON.stringify({
        privateItem: JSON.parse(item),
        title:
          JSON.parse(item).record.title ||
          JSON.parse(item).record.body.slice(0, 50) ||
          raw.id,
      }),
    );
    await env.STORAGE.delete(storageKey);
    return json({ private: true, ok: true });
  }
  if (route === '/visibility' && request.method === 'POST') {
    const raw = await bodyJson(request);
    if(env.ARCHIVE&&raw.kind==='moments')throw new HttpError(409,'Use Time Archive.');
    key(raw.kind, raw.id);
    const storageKey = `private:${raw.kind}:${raw.id}`;
    if (raw.visibility === 'private') {
      const target = key(raw.kind, raw.id),
        file = await getFile(env, session.token, target);
      if (!file) throw new HttpError(404, 'Record not found');
      await checkExpected(file, raw.expectedSha);
      if (await env.STORAGE.get(storageKey))
        throw new HttpError(
          409,
          'A private record with this ID already exists',
        );
      const record = recordSchema.parse(
        await parseMarkdown(decode(file.content)),
      );
      const item = {
        kind: raw.kind,
        id: raw.id,
        expectedSha: '',
        record,
        uploads: [],
        version: crypto.randomUUID(),
        updated: Date.now(),
      };
      await env.STORAGE.put(storageKey, JSON.stringify(item));
      let sha;
      try {
        sha = await commit(
          env,
          session,
          [{ path: target, sha: null }],
          'Make record private',
        );
      } catch (error) {
        await env.STORAGE.delete(storageKey);
        throw error;
      }
      return json(await newJob(env, sha, env.SITE_URL));
    }
    if (raw.visibility === 'public') {
      const stored = await env.STORAGE.get(storageKey);
      if (!stored) throw new HttpError(404, 'Private record not found');
      const item = JSON.parse(stored);
      if (item.version !== raw.version)
        throw new HttpError(409, 'Private record changed. Reopen it.');
      const response = await routes(
        new Request(new URL('/content', request.url), {
          method: 'POST',
          headers: request.headers,
          body: JSON.stringify(item),
        }),
        env,
      );
      if (response.ok) await env.STORAGE.delete(storageKey);
      return response;
    }
    throw new HttpError(400, 'Invalid visibility');
  }

  if (route === '/room' || (route === '/room/video' && request.method === 'POST')) {
    const path = 'src/data/room.json';
    const file = await getFile(env, session.token, path);
    if (!file) throw new HttpError(404, 'Collection not found');
    const previous: {id:string;image:string}[] = JSON.parse(decode(file.content));
    if (request.method === 'GET') return json({items:previous, sha:file.sha});
    if (request.method === 'POST') {
      const input = z.object({
        expectedSha:z.string(),
        items:z.array(z.object({
          id:z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
          kind:z.enum(['books','music','film','desk','cabinet','dining','kitchen']),
          name:z.string().trim().min(1).max(180),
          image:z.string().regex(/^$|^\/uploads\/[\w-]+\.(?:jpg|png|webp|gif)$/),
          link:z.string().trim().max(2048).refine(s=>!s || /^\/uploads\/[\w-]+\.(mp4|webm)$/.test(s) || /^posts\/[\w-]+\/$/.test(s) || (/^https?:\/\//i.test(s)&&URL.canParse(s))),
          note:z.string().max(6000)
        })).max(2000),
        videoUpload:videoUploadSchema.extend({id:z.string()}).optional(),
        upload:uploadSchema.omit({index:true}).extend({id:z.string()}).optional()
      }).parse(await bodyJson(request));
      await checkExpected(file,input.expectedSha);
      const {items,upload}=input;
      const existing=new Map(previous.map(i=>[i.id,i.image]));
      if(new Set(items.map(i=>i.id)).size!==items.length || items.some(i=>i.image && existing.get(i.id)!==i.image))
        throw new HttpError(400,'Invalid collection entry');
      const files: {path:string;sha?:string;content?:string}[]=[];
      const video=input.videoUpload;
      if(video){
        const target=items.find(i=>i.id===video.id && ['film','dining','kitchen'].includes(i.kind));
        if(!target)throw new HttpError(400,'Missing video target');
        validateVideo(video);
        target.link='/uploads/'+crypto.randomUUID()+(video.mime==='video/mp4'?'.mp4':'.webm');
        const blob=await github(env,session.token,repoPath(env)+'/git/blobs','POST',{encoding:'base64',content:video.data});
        files.push({path:'public'+target.link,sha:blob.sha});
      }
      if(items.some(i=>i.kind==='film' && (!i.link || i.link.startsWith('posts/'))))
        throw new HttpError(400,'Video file or direct URL required');
      if(upload){
        const target=items.find(i=>i.id===upload.id);
        if(!target)throw new HttpError(400,'Missing upload target');
        validateImage({...upload,index:0});
        const ext=upload.mime==='image/jpeg'?'jpg':upload.mime.split('/')[1];
        target.image='/uploads/'+crypto.randomUUID()+'.'+ext;
        const blob=await github(env,session.token,repoPath(env)+'/git/blobs','POST',{encoding:'base64',content:upload.data});
        files.push({path:'public'+target.image,sha:blob.sha});
      }
      const content=JSON.stringify(items,null,2)+'\n';
      if(new TextEncoder().encode(content).length>950000)throw new HttpError(413,'Collection exceeds GitHub Contents limit');
      files.push({path,content});
      const sha=await commit(env,session,files,'Update My Room',file.sha);
      return json(await newJob(env,sha,env.SITE_URL+'/room/'));
    }
  }

  if (route === '/site') {
    const file = await getFile(env, session.token, 'src/data/site.json');
    if (!file) throw new HttpError(404, 'Site configuration not found');
    if (request.method === 'GET')
      return json({ record: JSON.parse(decode(file.content)), sha: file.sha });
    if (request.method === 'POST') {
      const input = await bodyJson(request);
      await checkExpected(file, input.expectedSha);
      const data = siteSchema.parse(input.record);
      const sha = await commit(
        env,
        session,
        [
          {
            path: 'src/data/site.json',
            content: JSON.stringify(data, null, 2) + '\n',
          },
        ],
        'Update journal settings',
      );
      return json(await newJob(env, sha, env.SITE_URL));
    }
  }
  if (route === '/content' && request.method === 'GET') {
    const kind = u.searchParams.get('kind'),
      id = u.searchParams.get('id');
    if (kind && id) {
      const file = await getFile(env, session.token, key(kind, id));
      if (!file) throw new HttpError(404, 'Record not found');
      return json({
        record: await parseMarkdown(decode(file.content)),
        sha: file.sha,
      });
    }
    const items = await github(
      env,
      session.token,
      `${repoPath(env)}/contents/src/content/posts?ref=main`,
    );
    return json({
      items: (Array.isArray(items) ? items : [])
        .filter((f: any) => f.name.endsWith('.md'))
        .map((f: any) => ({
          id: f.name.slice(0, -3),
          title: f.name.slice(0, -3),
        })),
    });
  }
  if (route === '/content' && request.method === 'POST') {
    const input = payloadSchema.parse(await bodyJson(request));
    if(env.ARCHIVE&&input.kind==='moments')throw new HttpError(409,'Use Time Archive.');
    const { record, uploads, kind } = input;
    const id =
      input.id ||
      `${new Date().toISOString().slice(0, 10)}-${crypto.randomUUID().slice(0, 12)}`;
    const target = key(kind, id);
    if (kind === 'posts' && record.category === 'life' && !input.coverUpload) {
      if (!/\.(webp|png|jpe?g|gif|avif)$/i.test(record.cover))
        throw new HttpError(400, '请选择人生随笔的展示封面。');
      const cover = await getFile(env, session.token, 'public' + record.cover);
      if (!cover || cover.type !== 'file') throw new HttpError(400, '封面图片不存在，请重新选择。');
    }
    const old = await getFile(env, session.token, target);
    await checkExpected(old, input.expectedSha);
    if (
      kind === 'moments' &&
      !record.body.trim() &&
      !record.images.length &&
      !record.video &&
      !input.videoUpload
    )
      throw new HttpError(400, 'Write something or add a photo or video.');
    if (kind === 'posts' && !record.title.trim())
      throw new HttpError(400, 'An article needs a title.');
    if (
      (record.layout === 'four' && record.images.length !== 4) ||
      (record.layout === 'feature' && record.images.length !== 3)
    )
      throw new HttpError(400, 'Photo count does not match selected layout.');
    const files: { path: string; content?: string; sha?: string | null }[] = [];
    const seen = new Set<number>();
    for (const upload of uploads) {
      if (
        seen.has(upload.index) ||
        upload.index >= record.images.length ||
        record.images[upload.index] !== null
      )
        throw new HttpError(400, 'Invalid upload index');
      seen.add(upload.index);
      validateImage(upload);
      const ext = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/gif': 'gif',
      }[upload.mime];
      const path = `/uploads/${crypto.randomUUID()}.${ext}`;
      const blob = await github(
        env,
        session.token,
        `${repoPath(env)}/git/blobs`,
        'POST',
        { content: upload.data, encoding: 'base64' },
      );
      files.push({ path: `public${path}`, sha: blob.sha });
      record.images[upload.index] = path;
    }
    if (record.images.some((i) => i === null))
      throw new HttpError(400, 'Missing photo upload');
    if (input.videoUpload) {
      validateVideo(input.videoUpload);
      const videoPath = `/uploads/${crypto.randomUUID()}.${input.videoUpload.mime === 'video/mp4' ? 'mp4' : 'webm'}`;
      const blob = await github(
        env,
        session.token,
        `${repoPath(env)}/git/blobs`,
        'POST',
        { content: input.videoUpload.data, encoding: 'base64' },
      );
      files.push({ path: `public${videoPath}`, sha: blob.sha });
      record.video = videoPath;
    }
    if (input.coverUpload) {
      validateImage({ ...input.coverUpload, index: 0 });
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[input.coverUpload.mime];
      const coverPath = `/uploads/${crypto.randomUUID()}.${ext}`;
      const blob = await github(env, session.token, `${repoPath(env)}/git/blobs`, 'POST', { content: input.coverUpload.data, encoding: 'base64' });
      files.push({ path: `public${coverPath}`, sha: blob.sha });
      record.cover = coverPath;
    }
    const meta =
      kind === 'moments'
        ? {
            date: record.date,
            published: true,
            images: record.images,
            video: record.video,
            layout: record.layout,
            aspect: record.aspect,
            place: record.place,
          }
        : {
            title: record.title,
            description:
              record.description ||
              record.body.replace(/[#*`\[\]]/g, '').slice(0, 120),
            date: record.date,
            category: record.category,
            draft: false,
            tags: record.tags,
            place: record.place,
            destination: record.destination,
            cover: record.cover,
            coverOpacity: record.coverOpacity,
            ...(record.category === 'life' ? {
              coverShape: record.coverShape,
              coverX: record.coverX,
              coverY: record.coverY,
              coverZoom: record.coverZoom,
            } : {}),
            travelDate: record.travelDate,
            images: record.images,
            video: record.video,
            layout: record.layout,
          };
    const body = record.body.replace(/upload:(\d+)/g, (_, index) => {
      const image = record.images[Number(index)];
      if (!image)
        throw new HttpError(
          400,
          'An inline photo was removed. Update its gallery before publishing.',
        );
      return image;
    });
    files.push({ path: target, content: fm(meta, body) });
    const sha = await commit(
      env,
      session,
      files,
      `${old ? 'Update' : 'Publish'} ${kind === 'moments' ? 'moment' : 'article'}`,
    );
    return json(
      await newJob(
        env,
        sha,
        `${env.SITE_URL.replace(/\/$/, '')}/${kind === 'moments' ? `moments/#${id}` : `posts/${encodeURIComponent(id)}/`}`,
      ),
    );
  }
  if (route === '/drafts' && request.method === 'POST') {
    const raw = await bodyJson(request);
    const input = payloadSchema.parse(raw);
    const id = /^[a-f0-9-]{36}$/.test(raw.draftId)
      ? raw.draftId
      : crypto.randomUUID();
    const { id: original, uploads: discardedUploads, ...rest } = input;
    if (input.videoUpload) validateVideo(input.videoUpload);
    if (input.coverUpload) validateImage({ ...input.coverUpload, index: 0 });
    const photos = input.record.images.map((path, index) => {
      const upload = input.uploads.find((x) => x.index === index);
      if (upload) {
        validateImage(upload);
        return { data: upload.data, mime: upload.mime };
      }
      return { path };
    });
    await env.STORAGE.put(
      `draft:${id}`,
      JSON.stringify({
        ...rest,
        idOriginal: original,
        visibility: raw.visibility === 'private' ? 'private' : 'public',
        privateVersion:
          typeof raw.privateVersion === 'string' &&
          /^[a-f0-9-]{36}$/.test(raw.privateVersion)
            ? raw.privateVersion
            : '',
        photos,
        updated: Date.now(),
      }),
    );
    return json({ id });
  }
  if (route === '/drafts' && request.method === 'GET') {
    const list = await env.STORAGE.list({ prefix: 'draft:' });
    const items = [];
    for (const k of list.keys) {
      const raw = await env.STORAGE.get(k.name);
      if (raw) {
        const d = JSON.parse(raw);
        items.push({
          id: k.name.slice(6),
          title:
            d.record.title || d.record.body.slice(0, 50) || 'Untitled draft',
          updated: d.updated,
        });
      }
    }
    return json({ items });
  }
  if (route.startsWith('/drafts/')) {
    const id = route.slice(8);
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new HttpError(400, 'Invalid draft');
    if (request.method === 'DELETE') {
      await env.STORAGE.delete(`draft:${id}`);
      return json({ ok: true });
    }
    const draft = await env.STORAGE.get(`draft:${id}`);
    if (!draft) throw new HttpError(404, 'Draft not found');
    return json(JSON.parse(draft));
  }
  if (route === '/trash' && request.method === 'POST') {
    const input = await bodyJson(request);
    if(env.ARCHIVE&&input.kind==='moments')throw new HttpError(409,'Use Time Archive.');
    const target = key(input.kind, input.id);
    const file = await getFile(env, session.token, target);
    if (!file) throw new HttpError(404, 'Record not found');
    await checkExpected(file, input.expectedSha);
    const id = crypto.randomUUID();
    await env.STORAGE.put(
      `trash:${id}`,
      JSON.stringify({
        path: target,
        content: decode(file.content),
        title: input.id,
        date: Date.now(),
      }),
    );
    const sha = await commit(
      env,
      session,
      [{ path: target, sha: null }],
      'Move record to trash',
    );
    return json(await newJob(env, sha, env.SITE_URL));
  }
  if (route === '/trash' && request.method === 'GET') {
    const list = await env.STORAGE.list({ prefix: 'trash:' });
    const items = [];
    for (const k of list.keys) {
      const raw = await env.STORAGE.get(k.name);
      if (raw) {
        const d = JSON.parse(raw);
        items.push({ id: k.name.slice(6), title: d.title });
      }
    }
    return json({ items });
  }
  if (
    /^\/trash\/[a-f0-9-]{36}\/restore$/.test(route) &&
    request.method === 'POST'
  ) {
    const id = route.split('/')[2];
    const raw = await env.STORAGE.get(`trash:${id}`);
    if (!raw) throw new HttpError(404, 'Record not found');
    const item = JSON.parse(raw);
    if(env.ARCHIVE&&(item.privateItem?.kind==='moments'||item.path?.startsWith('src/content/moments/')))throw new HttpError(409,'Restore legacy entries through the archive import.')
    if (item.privateItem) {
      const d = item.privateItem;
      const storageKey = `private:${d.kind}:${d.id}`;
      if (await env.STORAGE.get(storageKey))
        throw new HttpError(409, 'This private record already exists');
      await env.STORAGE.put(
        storageKey,
        JSON.stringify({ ...d, version: crypto.randomUUID() }),
      );
      await env.STORAGE.delete(`trash:${id}`);
      return json({ private: true, ok: true });
    }
    const exists = await getFile(env, session.token, item.path);
    if (exists)
      throw new HttpError(409, 'A record with this name already exists.');
    const sha = await commit(
      env,
      session,
      [{ path: item.path, content: item.content }],
      'Restore record from trash',
    );
    await env.STORAGE.delete(`trash:${id}`);
    return json(await newJob(env, sha, env.SITE_URL));
  }
  if (route.startsWith('/jobs/') && request.method === 'GET') {
    const id = route.slice(6);
    if (!/^[a-f0-9]{64}$/.test(id)) throw new HttpError(400, 'Invalid job');
    const raw = await env.STORAGE.get(`job:${id}`);
    if (!raw) throw new HttpError(404, 'Publishing job expired.');
    const job = JSON.parse(raw);
    const runs = await github(
      env,
      session.token,
      `${repoPath(env)}/actions/runs?head_sha=${job.sha}&event=push&per_page=10`,
    );
    const relevant =
      runs?.workflow_runs?.filter(
        (r: any) => r.name === 'Deploy blog to GitHub Pages',
      ) || [];
    let status = 'pending';
    try {
      const live = await fetch(
        `${env.SITE_URL.replace(/\/$/, '')}/build.json?t=${Date.now()}`,
        { headers: { 'Cache-Control': 'no-cache' } },
      );
      if (live.ok) {
        const marker = (await live.json()) as { commit: string };
        if (marker.commit === job.sha) status = 'success';
        else if (/^[a-f0-9]{40}$/.test(marker.commit)) {
          const compare = await github(
            env,
            session.token,
            `${repoPath(env)}/compare/${job.sha}...${marker.commit}`,
          );
          if (compare?.status === 'ahead') status = 'success';
        }
      }
    } catch {}
    if (
      (status !== 'success' &&
        relevant.some((r: any) => r.conclusion === 'failure')) ||
      (status !== 'success' && Date.now() - job.created > 30 * 60 * 1000)
    )
      status = 'failure';
    return json({
      status,
      url: job.url,
      diagnostics: `https://github.com/${env.REPO}/actions`,
    });
  }
  throw new HttpError(404, 'Not found');
}
export default {
  async fetch(request: Request, env: Env) {
    const origin = request.headers.get('Origin');
    const allowed = new URL(env.SITE_URL).origin;
    let response: Response;
    try {
      if (origin && origin !== allowed)
        throw new HttpError(403, 'Origin is not allowed');
      if (request.method === 'OPTIONS')
        response = new Response(null, { status: 204 });
      else response = await routes(request, env);
    } catch (error) {
      if (error instanceof z.ZodError)
        response = json(
          {
            error: 'Invalid input',
            fields: error.issues.map((i) => i.path.join('.')),
          },
          400,
        );
      else if (error instanceof HttpError)
        response = json({ error: error.message }, error.status);
      else
        response = json(
          {
            error:
              'The writing service could not complete this request. Please try again.',
          },
          500,
        );
    }
    const headers = new Headers(response.headers);
    headers.set('Access-Control-Allow-Origin', allowed);
    headers.set('Vary', 'Origin');
    if (request.method === 'OPTIONS' && response.ok)
      headers.set('Access-Control-Max-Age', '600');
    headers.set('Cache-Control', 'no-store');
    headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'no-referrer');
    return new Response(response.body, { status: response.status, headers });
  },
};
export { recordSchema, siteSchema, validateImage, validateVideo, key };
