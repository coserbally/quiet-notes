import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../src/index.ts';
import { signature, seal, fields, unseal } from '../src/wechat.ts';
import { monthDays, dayOf } from '../../src/lib/archive.ts';
function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(
    readFileSync(
      new URL('../migrations/0001_archive.sql', import.meta.url),
      'utf8',
    ),
  );
  db.exec(
    readFileSync(
      new URL('../migrations/0002_asset_index.sql', import.meta.url),
      'utf8',
    ),
  );
  const gallery = new URL(
    '../migrations/0003_capsules.sql',
    import.meta.url,
  );
  db.exec(readFileSync(gallery, 'utf8'));
  const ARCHIVE = {
    prepare(s: string) {
      const st = db.prepare(s);
      let args: any[] = [];
      return {
        bind(...a: any[]) {
          args = a;
          return this;
        },
        first: async () => st.get(...args) || null,
        all: async () => ({ results: st.all(...args) }),
        run: async () => ({ meta: st.run(...args) }),
      };
    },
    batch: (statements: any[]) => Promise.all(statements.map((s) => s.run())),
  };
  const owner = 'a'.repeat(64),
    viewer = 'v-' + 'b'.repeat(64);
  const values = new Map([
    ['session:' + owner, JSON.stringify({ expires: Date.now() + 90000 })],
  ]);
  const media = new Map();
  const env = {
    ARCHIVE,
    SITE_URL: 'https://site.example',
    STORAGE: {
      get: async (k: string) => values.get(k),
      put: async (k: string, v: string) => values.set(k, v),
      delete: async (k: string) => values.delete(k),
    },
    VAULT: {
      put: async (k: string, b: Uint8Array, opts: object) =>
        media.set(k, { body: b, ...opts }),
      get: async (k: string) => media.get(k),
      delete: async (k: string) => media.delete(k),
    },
    WX_TOKEN: 'test',
    WX_APPID: 'wx-test',
    WX_AES_KEY: btoa('s'.repeat(32)).slice(0, 43),
    WX_SECRET: 'secret',
  };
  const call = (path: string, token = '', data?: unknown) =>
    worker.fetch(
      new Request('https://api.example/' + path, {
        method: data ? 'POST' : 'GET',
        headers: token ? { authorization: 'Bearer ' + token } : {},
        body: data ? JSON.stringify(data) : undefined,
      }),
      env as any,
    );
  const get = async (path: string, token = '') => {
    const res = await call('archive/' + path, token);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
    return (await res.json()) as any;
  };
  const post = async (path: string, data: object, auth = owner) =>
    call('archive/' + path, auth, data);
  const setup = () => {
    db.exec(
      "INSERT INTO grants VALUES('github','123'); INSERT INTO viewers VALUES('" +
        viewer.slice(2) +
        "','123',unixepoch()+500);",
    );
    for (const [i, v] of ['public', 'invited', 'private'].entries()) {
      const day = '2024-02-' + (27 + i);
      db.prepare(
        'INSERT INTO notes(id,day,date,visibility,version,body,media,comments) VALUES(?,?,?,?,?,?,?,1)',
      ).run(
        v,
        day,
        day + 'T12:00:00Z',
        v,
        'v',
        v,
        JSON.stringify([{ key: v, type: 'image/jpeg' }]),
      );
      media.set(v, {
        body: v,
        size: v.length,
        arrayBuffer: async () => new TextEncoder().encode(v).buffer,
      });
    }
  };
  return { env, get, post, call, db, owner, viewer, values, setup, media };
}
test('Shanghai midnight, leap years and Gregorian exceptions', () => {
  assert.equal(dayOf('2024-02-28T16:00:00Z'), '2024-02-29');
  assert.deepEqual(
    [2000, 2024, 2025, 2100].map((y) => monthDays(y, 2)),
    [29, 29, 28, 28],
  );
});
test('one audience predicate covers counts, search, dates, photos, random recall, direct IDs and thumbnail reads', async () => {
  const { setup, get, call, owner, viewer, post } = fixture();
  setup();
  for (const [auth, n] of [
    ['', 1],
    [viewer, 2],
    [owner, 3],
  ] as const) {
    const days = await get('days?year=2024', auth);
    assert.equal(days.length, n);
    assert.equal(days[0].photos, 1);
    assert.equal((await get('list?type=image', auth)).length, n);
    assert.equal((await get('list?q=private', auth)).length, Number(n === 3));
    assert.equal(
      (await get('list?anniversary=02-29', auth)).length,
      Number(n === 3),
    );
    assert.equal(
      (await get('start?id=private', auth)).target,
      n === 3 ? '2024-02-29' : undefined,
    );
    assert.equal((await get('start', auth)).latest, days[0].day);
    assert.ok(days.every((d: any) => typeof d.day === 'string'));
    assert.ok((await get('random', auth)).day <= days[0].day);
    assert.equal(
      (await call('archive/media?key=private', auth)).status,
      n === 3 ? 200 : 404,
    );
    assert.equal(
      (await call('archive/media?key=invited', auth)).status,
      n >= 2 ? 200 : 404,
    );
  }
  assert.equal((await call('session', viewer)).status, 401);
  assert.equal(
    (await post('access', { kind: 'github', uid: '9', remove: false }, viewer))
      .status,
    403,
  );
  assert.equal(
    (await post('access', { kind: 'github', uid: '123', remove: true })).status,
    200,
  );
  assert.equal((await call('archive/list', viewer)).status, 401);
});
test('moderation, rate limit and access changes revoke comment and media reads', async () => {
  const { setup, get, call, post, db } = fixture();
  setup();
  const message = { id: 'public', message: '<script>1</script>' };
  assert.equal((await post('comment', message, '')).status, 200);
  assert.deepEqual(await get('comments?id=public'), []);
  const id = db.prepare('SELECT id FROM responses').get()!.id;
  await post('moderate', { id, remove: false });
  assert.equal((await get('comments?id=public')).length, 1);
  await post('moderate', { id, remove: true });
  assert.equal((await get('comments?id=public')).length, 0);
  for (let i = 0; i < 2; i++) await post('comment', message, '');
  assert.equal((await post('comment', message, '')).status, 429);
  assert.equal(
    (
      await post('batch', {
        records: [{ id: 'public', version: 'v' }],
        action: 'private',
      })
    ).status,
    200,
  );
  assert.equal((await call('archive/comments?id=public')).status, 404);
  assert.equal((await call('archive/media?key=public')).status, 404);
  assert.equal(
    (
      await post('batch', {
        records: [{ id: 'public', version: 'v' }],
        action: 'public',
      })
    ).status,
    409,
  );
});
test('archive copies become private essay drafts without publishing or removing originals', async () => {
  const { setup, post, values, get, owner } = fixture();
  setup();
  assert.equal(
    (
      await post('batch', {
        records: [
          { id: 'private', version: 'v' },
          { id: 'public', version: 'v' },
        ],
        action: 'draft',
      })
    ).status,
    200,
  );
  const draft = JSON.parse(
    [...values.entries()].find(([k]) => k.startsWith('draft:'))![1],
  );
  assert.equal(draft.photos.length, 2);
  assert.equal(draft.visibility, 'private');
  assert.equal(draft.record.category, 'life');
  assert.match(draft.record.body, /private/);
  assert.equal((await get('list', owner)).length, 3);
});
test('WeChat encrypted callbacks verify signature and OpenID, deduplicate, store real bytes privately and require a separate confirmation', async () => {
  const { env, post, get, owner, db, media } = fixture();
  const t = String(Math.floor(Date.now() / 1000)),
    nonce = '234',
    sender = 'open-id',
    base =
      'https://api.example/archive/wechat?timestamp=' + t + '&nonce=' + nonce;
  const check = await worker.fetch(
    new Request(
      base +
        '&signature=' +
        (await signature(t, nonce, env.WX_TOKEN)) +
        '&echostr=ok',
    ),
    env as any,
  );
  assert.equal(await check.text(), 'ok');
  async function message(id: number, body: string, type = 'text', bad = false) {
    const encrypted = seal(
      '<xml><ToUserName>test</ToUserName><FromUserName>' +
        sender +
        '</FromUserName><CreateTime>' +
        t +
        '</CreateTime><MsgType>' +
        type +
        '</MsgType><Content><![CDATA[' +
        body +
        ']]></Content><MediaId>media</MediaId><MsgId>' +
        id +
        '</MsgId></xml>',
      env.WX_APPID,
      env.WX_AES_KEY,
    );
    const sign = bad
      ? 'invalid'
      : await signature(t, nonce, env.WX_TOKEN, encrypted);
    const res = await worker.fetch(
      new Request(base + '&encrypt_type=aes&msg_signature=' + sign, {
        method: 'POST',
        body: '<xml><Encrypt>' + encrypted + '</Encrypt></xml>',
      }),
      env as any,
    );
    const xml = await res.text();
    return xml.startsWith('<xml>')
      ? fields(unseal(fields(xml).Encrypt, env.WX_APPID, env.WX_AES_KEY))
          .Content
      : xml;
  }
  assert.equal(await message(1, 'secret'), 'success');
  assert.equal(await message(99, '#我的ID'), sender);
  await post('access', { kind: 'wechat', uid: sender, remove: false });
  assert.equal(await message(1, 'secret', 'text', true), 'Forbidden');
  assert.equal((await get('list', owner)).length, 0);
  assert.match(await message(1, '#日记 hello'), /仅自己/);
  assert.equal(await message(1, '#日记 hello'), 'success');
  assert.equal((await get('list', owner)).length, 1);
  assert.equal((await get('list', owner))[0].category, '日记');
  const fetch0 = globalThis.fetch;
  globalThis.fetch = async (url: any) =>
    String(url).includes('stable_token')
      ? Response.json({ access_token: 'mock', expires_in: 7200 })
      : new Response(
          Uint8Array.from(
            atob(
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
            ),
            (c) => c.charCodeAt(0),
          ),
        );
  try {
    assert.match(await message(2, '', 'image'), /仅自己/);
  } finally {
    globalThis.fetch = fetch0;
  }
  assert.equal(media.size, 1);
  assert.equal((await get('list')).length, 0);
  assert.match(await message(3, '#公开'), /确认/);
  assert.equal((await get('list')).length, 0);
  assert.match(await message(4, '#确认公开'), /已公开/);
  assert.equal((await get('list')).length, 1);
  assert.match(await message(5, '#私人'), /更新/);
  assert.equal((await get('list')).length, 0);
  await message(6, '#撤回');
  assert.equal((await get('list', owner)).length, 2);
  await message(7, '#确认撤回');
  assert.equal((await get('list', owner)).length, 1);
  assert.equal(
    db.prepare('SELECT count(*) n FROM notes WHERE deleted=1').get()!.n,
    1,
  );
});
test('guest OAuth has its own client, requires an invitation and never creates a writer session', async () => {
  const { env, db, values, call } = fixture();
  Object.assign(env, {
    VIEWER_CLIENT_ID: 'reader-client',
    VIEWER_CLIENT_SECRET: 'reader-secret',
    API_URL: 'https://api.example',
  });
  const orig = globalThis.fetch;
  let uid = 987;
  globalThis.fetch = async (input: any, init: any) => {
    if (String(input).endsWith('access_token')) {
      const v = JSON.parse(init.body);
      assert.equal(v.client_id, 'reader-client');
      assert.equal(v.client_secret, 'reader-secret');
      return Response.json({ access_token: 'test' });
    }
    assert.ok(String(input).endsWith('/user'));
    return Response.json({ id: uid });
  };
  async function login() {
    const start = await call(
      'auth/start?viewer=1&nonce=' +
        crypto.randomUUID() +
        '&redirect=' +
        encodeURIComponent(env.SITE_URL + '/auth/callback/'),
    );
    const u = new URL(start.headers.get('location')!);
    assert.equal(u.searchParams.get('client_id'), 'reader-client');
    assert.ok(
      !u.searchParams.has('repository_id') && !u.searchParams.has('scope'),
    );
    return call('auth/callback?code=stub&state=' + u.searchParams.get('state'));
  }
  try {
    assert.equal((await login()).status, 403);
    db.exec("INSERT INTO grants VALUES('github','987')");
    const result = await login();
    assert.equal(result.status, 302);
    const token = new URLSearchParams(
      new URL(result.headers.get('location')!).hash.slice(1),
    ).get('viewer')!;
    assert.ok(token.startsWith('v-'));
    assert.equal((await call('archive/list', token)).status, 200);
    assert.equal((await call('private', token)).status, 401);
    assert.equal(
      [...values.keys()].filter((k) => k.startsWith('session:')).length,
      1,
    );
    assert.equal((await call('archive/signout', token, {})).status, 200);
    assert.equal((await call('archive/list', token)).status, 401);
  } finally {
    globalThis.fetch = orig;
  }
});
test('strict XML parsing refuses DTDs, repeated senders and an incorrect AppID', () => {
  assert.throws(() => fields('<!DOCTYPE xml><xml><Message>no</Message></xml>'));
  assert.throws(() =>
    fields(
      '<xml><FromUserName>A</FromUserName><FromUserName>B</FromUserName></xml>',
    ),
  );
  const key = btoa('k'.repeat(32)).slice(0, 43);
  assert.throws(() =>
    unseal(seal('<xml/>', 'account-A', key), 'account-B', key),
  );
});
test('private searches by text, media and date cannot expand the guest scope', async () => {
  const { setup, post, viewer, owner } = fixture();
  setup();
  for (const [user, total] of [
    ['', 0],
    [viewer, 1],
    [owner, 2],
  ] as const) {
    const r = await post(
      'find',
      { type: 'image', from: '2024-02-28', to: '2024-02-29' },
      user,
    );
    assert.equal(((await r.json()) as unknown[]).length, total);
  }
  const query = await post('find', { q: "%' OR 1=1 --" }, '');
  assert.deepEqual(await query.json(), []);
});

test('gallery index and direct frame reads enforce the current audience, including thumbnails', async () => {
  const { setup, get, call, db, owner, viewer } = fixture();
  setup();
  const photo = { key: 'original', type: 'image/jpeg', thumb: 'thumb' };
  db.prepare("UPDATE notes SET media=? WHERE id='public'").run(
    JSON.stringify([
      { key: 'recording', type: 'audio/wav' },
      photo,
      { key: 'other', type: 'image/png' },
    ]),
  );
  for (const [auth, visible] of [
    ['', ['public']],
    [viewer, ['invited', 'public']],
    [owner, ['private', 'invited', 'public']],
  ] as const) {
    const { items, more } = await get('timeline', auth);
    assert.deepEqual(
      items.map((i: any) => i.id),
      visible,
    );
    assert.equal(more, false);
    assert.deepEqual(items.at(-1), { id: 'public', day: '2024-02-27', photo });
    const frames = await get(
      'frames?ids=public,invited,public,private,missing',
      auth,
    );
    assert.deepEqual(
      frames.map((n: any) => n.id),
      [...visible].reverse(),
    );
    assert.equal('version' in frames[0], auth === owner);
  }
  db.exec("UPDATE notes SET deleted=1 WHERE id='public'");
  assert.deepEqual(await get('frames?ids=public', owner), []);
  assert.deepEqual((await get('timeline')).items, []);
  assert.equal(
    (await call('archive/frames?ids=' + Array(31).fill('a').join(','))).status,
    400,
  );
  assert.equal((await call('archive/timeline?offset=-1')).status, 400);
});

test('timeline pages use a stable ID tie-breaker and do not count hidden records', async () => {
  const { db, get } = fixture();
  const add = db.prepare(
    "INSERT INTO notes(id,day,date,visibility,version) VALUES(?,'2024-02-29','2024-02-29T12:00:00Z',?,'v')",
  );
  for (let i = 0; i < 502; i++)
    add.run(
      'note' + String(i).padStart(3, '0'),
      i === 500 ? 'private' : 'public',
    );
  const first = await get('timeline'),
    last = await get('timeline?offset=500');
  assert.equal(first.more, true);
  assert.equal(first.items.length, 500);
  assert.deepEqual(first.items[0], { id: 'note501', day: '2024-02-29' });
  assert.equal(first.items[499].id, 'note001');
  assert.deepEqual(last, {
    more: false,
    items: [{ id: 'note000', day: '2024-02-29' }],
  });
});

async function submitEntry(
  env: ReturnType<typeof fixture>['env'],
  token: string,
  path: string,
  fields: Record<string, unknown>,
  media = false,
) {
  const form = new FormData();
  form.append(
    'record',
    JSON.stringify({
      date: '2024-02-29T14:00:00.000Z',
      body: 'sealed words',
      mood: 'curious',
      visibility: 'private',
      comments: false,
      keep: [],
      link: '',
      ...fields,
    }),
  );
  if (media) {
    form.append(
      'asset',
      new Blob([Uint8Array.from([255, 216, 255, 224])]),
      'photo.jpg',
    );
    form.append(
      'thumb',
      new Blob([Uint8Array.from([255, 216, 255, 225])]),
      'thumb.jpg',
    );
    form.append('asset', new Blob(['0000ftypisom']), 'video.mp4');
  }
  const req = new Request('https://api.example/archive/' + path, {
    method: 'POST',
    headers: token ? { authorization: 'Bearer ' + token } : {},
    body: form,
  });
  req.headers.set(
    'Content-Length',
    String((await req.clone().arrayBuffer()).byteLength),
  );
  return worker.fetch(req, env as any);
}

test('sealed capsules stay outside every audience, attachment and writer path until the Beijing opening day', async () => {
  const { setup, env, post, call, get, db, owner, viewer, media } = fixture();
  setup();
  const opensOn = '2999-03-01';
  const res = await submitEntry(env, owner, 'seal', { opensOn }, true);
  assert.equal(res.status, 200);
  const capsule = (await res.json()) as { id: string; opensOn: string };
  const { id } = capsule;
  assert.deepEqual(capsule, { id, opensOn });
  assert.deepEqual(await get('capsules', owner), [capsule]);
  assert.deepEqual(await get('capsules', viewer), []);
  assert.deepEqual(await get('capsules'), []);
  assert.equal(
    db.prepare('SELECT id FROM notes WHERE id=?').get(id),
    undefined,
  );
  assert.equal(
    db.prepare('SELECT key FROM archive_assets WHERE entry=?').get(id),
    undefined,
  );
  const { version } = db
    .prepare('SELECT version FROM archive_capsules WHERE id=?')
    .get(id)!;
  const keys = [...media.keys()].slice(-3);
  for (const auth of ['', viewer, owner]) {
    assert.deepEqual(await get('frames?ids=' + id, auth), []);
    assert.deepEqual(await get('list?q=sealed', auth), []);
    assert.equal(
      (await get('timeline', auth)).items.some((x: any) => x.id === id),
      false,
    );
    assert.equal((await get('start?id=' + id, auth)).target, undefined);
    for (const key of keys)
      assert.equal((await call('archive/media?key=' + key, auth)).status, 404);
  }
  assert.equal(
    (await submitEntry(env, owner, 'save', { id, version })).status,
    409,
  );
  for (const action of ['public', 'delete', 'draft'])
    assert.equal(
      (await post('batch', { action, records: [{ id, version }] })).status,
      409,
    );
  const today = dayOf(new Date());
  db.prepare('UPDATE archive_capsules SET opens_on=? WHERE id=?').run(
    today,
    id,
  );
  const [unsealed] = await get('frames?ids=' + id, owner);
  assert.equal(unsealed.opensOn, today);
  assert.equal(unsealed.visibility, 'private');
  assert.equal(unsealed.mood, 'curious');
  assert.equal(unsealed.body, 'sealed words');
  assert.equal(unsealed.media.length, 2);
  assert.deepEqual(await get('capsules', owner), []);
  assert.deepEqual(await get('frames?ids=' + id), []);
  assert.equal((await get('list?q=curious', owner)).length, 1);
  for (const key of keys) {
    assert.equal((await call('archive/media?key=' + key, owner)).status, 200);
    assert.equal((await call('archive/media?key=' + key, viewer)).status, 404);
  }
});

test('sealing requires a new private record, valid future date and writer session', async () => {
  const { env, owner, db, setup, viewer } = fixture();
  setup();
  const opensOn = '2999-03-01';
  for (const token of ['', viewer])
    assert.equal(
      (await submitEntry(env, token, 'seal', { opensOn })).status,
      403,
    );
  for (const fields of [
    {},
    { opensOn: dayOf(new Date()) },
    { opensOn: '2999-02-29' },
    { opensOn, visibility: 'public' },
    { opensOn, id: 'private', version: 'v' },
    { opensOn, keep: ['public'] },
  ]) {
    assert.equal((await submitEntry(env, owner, 'seal', fields)).status, 400);
  }
  assert.equal(
    (await submitEntry(env, owner, 'save', { opensOn })).status,
    400,
  );
  assert.equal(
    db.prepare('SELECT COUNT(*) n FROM archive_capsules').get()!.n,
    0,
  );
  const created = await submitEntry(env, owner, 'save', { mood: 'bright' });
  assert.equal(created.status, 200);
  const { id, version } = (await created.json()) as {
    id: string;
    version: string;
  };
  const edited = await submitEntry(env, owner, 'save', {
    id,
    version,
    mood: 'quiet',
  });
  assert.equal(edited.status, 200);
  assert.equal(((await edited.json()) as { mood: string }).mood, 'quiet');
});
