import { cbc } from '@noble/ciphers/aes.js';
import { SaxesParser } from 'saxes';
import {
  bounded,
  draft,
  localDay,
  rate,
  sql,
  storeFile,
  uuid,
  type Ready,
  type Row,
} from './archive.ts';
const enc = new TextEncoder(),
  dec = new TextDecoder('utf-8', { fatal: true });
const epoch = () => Math.floor(Date.now() / 1000);
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export async function signature(...values: string[]) {
  const digest = await crypto.subtle.digest(
    'SHA-1',
    enc.encode(values.sort().join('')),
  );
  return Array.from(new Uint8Array(digest), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('');
}
function equal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function cipher(key: string) {
  const k = bytes(key + '=');
  if (k.length !== 32) throw Error();
  return cbc(k, k.slice(0, 16), { disablePadding: true });
}
export function seal(xml: string, app: string, key: string) {
  const msg = enc.encode(xml),
    suffix = enc.encode(app),
    n = 20 + msg.length + suffix.length,
    pad = 32 - (n % 32);
  const data = new Uint8Array(n + pad);
  crypto.getRandomValues(data.subarray(0, 16));
  new DataView(data.buffer).setUint32(16, msg.length);
  data.set(msg, 20);
  data.set(suffix, 20 + msg.length);
  data.fill(pad, n);
  return btoa(String.fromCharCode(...cipher(key).encrypt(data)));
}
export function unseal(payload: string, app: string, key: string) {
  const data = cipher(key).decrypt(bytes(payload)),
    pad = data.at(-1)!;
  if (
    data.length % 32 ||
    !pad ||
    pad > 32 ||
    !data.slice(-pad).every((x) => x === pad)
  )
    throw Error();
  const end = 20 + new DataView(data.buffer, data.byteOffset).getUint32(16);
  if (end >= data.length - pad || dec.decode(data.slice(end, -pad)) !== app)
    throw Error();
  return dec.decode(data.slice(20, end));
}
export function fields(xml: string) {
  const result: Record<string, string> = Object.create(null),
    parser = new SaxesParser();
  let name = '',
    depth = 0;
  parser.on('doctype', () => {
    throw Error();
  });
  parser.on('opentag', (tag) => {
    if (
      (++depth === 1 && tag.name !== 'xml') ||
      depth > 2 ||
      Object.keys(tag.attributes).length
    )
      throw Error();
    if (depth === 2) {
      name = tag.name;
      if (name in result) throw Error();
      result[name] = '';
    }
  });
  parser.on('closetag', () => {
    depth--;
    name = '';
  });
  const add = (s: string) => {
    if (name) result[name] += s;
  };
  parser.on('text', add);
  parser.on('cdata', add);
  parser.write(xml).close();
  return result;
}
async function fetchMedia(env: Ready, media: string, kind: string) {
  if (!env.WX_SECRET || !media || media.length > 512) throw Error();
  const signal = AbortSignal.timeout(3200);
  let token = await env.STORAGE.get('archive:wx:token:' + env.WX_APPID);
  if (!token) {
    const res = await fetch('https://api.weixin.qq.com/cgi-bin/stable_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'client_credential',
        appid: env.WX_APPID,
        secret: env.WX_SECRET,
      }),
      redirect: 'error',
      signal,
    });
    const result = JSON.parse(dec.decode(await bounded(res, 8192)));
    if (!result.access_token || !(result.expires_in > 180)) throw Error();
    token = String(result.access_token);
    await env.STORAGE.put('archive:wx:token:' + env.WX_APPID, token, {
      expirationTtl: Math.floor(result.expires_in - 120),
    });
  }
  const url = new URL('https://api.weixin.qq.com/cgi-bin/media/get');
  url.searchParams.set('access_token', token);
  url.searchParams.set('media_id', media);
  let res = await fetch(url, { redirect: 'error', signal });
  if (res.headers.get('Content-Type')?.includes('json')) {
    const info = JSON.parse(dec.decode(await bounded(res, 8192)));
    if (!kind.includes('video') || !info.video_url) throw Error();
    const src = new URL(info.video_url);
    if (
      src.protocol !== 'https:' ||
      !/(^|\.)(weixin\.qq\.com|qpic\.cn|weixinbridge\.com|wxapp\.tc\.qq\.com)$/.test(
        src.hostname,
      ) ||
      src.port ||
      src.username ||
      src.password
    )
      throw Error();
    res = await fetch(src, { redirect: 'error', signal });
  }
  if (!res.ok) throw Error();
  const file = await storeFile(env, await bounded(res, 20 * 1024 * 1024));
  if (
    !file.type.startsWith(
      (kind === 'voice' ? 'audio' : kind === 'image' ? 'image' : 'video') + '/',
    )
  ) {
    await env.VAULT.delete(file.key);
    throw Error();
  }
  return file;
}
async function handle(env: Ready, m: Record<string, string>) {
  const db = env.ARCHIVE,
    sender = m.FromUserName,
    type = m.MsgType,
    body = type === 'text' ? m.Content?.trim() || '' : '',
    date = new Date(Number(m.CreateTime) * 1000).toISOString();
  const day = localDay(date),
    today = localDay(new Date().toISOString());
  const previous = () =>
    sql(
      db,
      'SELECT * FROM notes WHERE sender=? AND deleted=0 ORDER BY created DESC,rowid DESC LIMIT 1',
      sender,
    ).first<Row>();
  if (body === '今日记录') {
    const list = (
      await sql(
        db,
        'SELECT body,place,link FROM notes WHERE sender=? AND deleted=0 AND day=? ORDER BY date DESC LIMIT 10',
        sender,
        today,
      ).all<Row>()
    ).results;
    return list.length
      ? '今天的微信记录（最近十条）\n' +
          list
            .map((v) =>
              (v.body || v.place || v.link || '媒体记录').slice(0, 36),
            )
            .join('\n')
      : '今天还没有微信记录。';
  }
  if (body === '随机回忆') {
    const n = await sql(
      db,
      'SELECT * FROM notes WHERE sender=? AND deleted=0 AND day<? ORDER BY random() LIMIT 1',
      sender,
      today,
    ).first<Row>();
    return n
      ? n.day + ' ' + (n.body || n.place || n.link || '媒体记录').slice(0, 160)
      : '还没有往日的微信记录。';
  }
  if (/^#确认(公开|撤回)$/.test(body)) {
    const c = await sql(
      db,
      'DELETE FROM confirmations WHERE sender=? AND action=? AND expires>unixepoch() RETURNING target,version',
      sender,
      body.slice(3),
    ).first<{ target: string; version: string }>();
    if (!c) return '确认已失效，请重新发送指令。';
    const del = body.endsWith('撤回');
    const result = await sql(
      db,
      'UPDATE notes SET visibility=?,deleted=?,comments=0,version=? WHERE sender=? AND id=? AND version=? AND deleted=0',
      del ? 'private' : 'public',
      Number(del),
      uuid(),
      sender,
      c.target,
      c.version,
    ).run();
    return !result.meta.changes
      ? '记录已改变，操作取消。'
      : del
        ? '已撤回。'
        : '已公开。';
  }
  if (/^#(公开|私人|撤回|随笔|日记|灵感|旅行)$/.test(body)) {
    const r = await previous();
    if (!r) return '没有可以操作的上一条记录。';
    const command = body.slice(1);
    if (['公开', '撤回'].includes(command)) {
      await sql(
        db,
        'INSERT OR REPLACE INTO confirmations VALUES(?,?,?,?,unixepoch()+120)',
        sender,
        command,
        r.id,
        r.version,
      ).run();
      return (
        '上一条微信记录 ' +
        r.day +
        ' ' +
        (r.body || r.place || r.link || '媒体记录').slice(0, 35) +
        '。两分钟内发送 #确认' +
        command +
        ' 继续。'
      );
    }
    if (command === '随笔') {
      await draft(env, [r]);
      return '已复制到人生随笔私人草稿。';
    }
    const result = await sql(
      db,
      command === '私人'
        ? "UPDATE notes SET visibility='private',comments=0,version=? WHERE id=? AND version=?"
        : 'UPDATE notes SET category=?,version=? WHERE id=? AND version=?',
      ...(command === '私人'
        ? [uuid(), r.id, r.version]
        : [command, uuid(), r.id, r.version]),
    ).run();
    return result.meta.changes ? '已更新上一条微信记录。' : '记录已改变。';
  }
  const match = body.match(/^#(日记|灵感|旅行)\s+([\s\S]+)/);
  let text = match ? match[2] : body,
    link = '',
    place = '';
  const assets = [];
  if (type === 'text') {
    if (!text || text.length > 10000) return '请发送有效文字。';
    if (/^#(公开|私人|随笔|撤回|确认)/.test(text))
      return '请单独发送指令，作用于上一条微信记录。';
  } else if (['image', 'voice', 'video', 'shortvideo'].includes(type)) {
    assets.push(await fetchMedia(env, m.MediaId, type));
    // Preserve optional official recognition as editable text. No third-party transcription.
    text = (m.Recognition || '').slice(0, 5000);
  } else if (type === 'link') {
    if (
      !/^https?:\/\//i.test(m.Url) ||
      !URL.canParse(m.Url) ||
      m.Url.length > 2048
    )
      return '链接格式不支持。';
    link = m.Url;
    text = [m.Title, m.Description].filter(Boolean).join('\n').slice(0, 5000);
  } else if (type === 'location') {
    if (!(Math.abs(+m.Location_X) <= 90 && Math.abs(+m.Location_Y) <= 180))
      return '位置格式不支持。';
    place =
      (m.Label || '').slice(0, 200) +
      ' (' +
      Number(m.Location_X) +
      ', ' +
      Number(m.Location_Y) +
      ')';
  } else return '暂不支持该消息类型。';
  await sql(
    db,
    "INSERT INTO notes(id,date,day,body,place,link,category,media,version,source,sender) VALUES(?,?,?,?,?,?,?,?,?,'wechat',?)",
    uuid(),
    date,
    day,
    text,
    place,
    link,
    match?.[1] || '',
    JSON.stringify(assets),
    uuid(),
    sender,
  ).run();
  return '已保存至时光档案，仅自己可见。';
}
export async function wechat(req: Request, env: Ready) {
  const { WX_TOKEN: token, WX_APPID: app, WX_AES_KEY: key, ARCHIVE: db } = env;
  const deny = () => new Response('Forbidden', { status: 403 });
  if (!token || !app || !key) return deny();
  const params = new URL(req.url).searchParams,
    t = params.get('timestamp') || '',
    nonce = params.get('nonce') || '';
  if (
    !/^\d{10}$/.test(t) ||
    Math.abs(epoch() - Number(t)) > 300 ||
    !/^[-\w]{1,80}$/.test(nonce)
  )
    return deny();
  if (req.method === 'GET') {
    if (!equal(await signature(token, t, nonce), params.get('signature') || ''))
      return deny();
    return new Response(params.get('echostr') || '', {
      headers: { 'Content-Type': 'text/plain' },
    });
  }
  if (req.method !== 'POST' || params.get('encrypt_type') !== 'aes')
    return deny();
  let m: Record<string, string>;
  try {
    const encrypted = fields(dec.decode(await bounded(req, 65536))).Encrypt;
    if (
      !encrypted ||
      !equal(
        await signature(token, t, nonce, encrypted),
        params.get('msg_signature') || '',
      )
    )
      return deny();
    m = fields(unseal(encrypted, app, key));
  } catch {
    return deny();
  }
  const sender = m.FromUserName;
  if (
    !/^[\w-]{1,80}$/.test(sender || '') ||
    !/^[-\w]{1,80}$/.test(m.ToUserName || '') ||
    !/^\d{1,24}$/.test(m.MsgId || '') ||
    !/^\d{10}$/.test(m.CreateTime || '') ||
    Math.abs(+m.CreateTime - epoch()) > 600
  )
    return new Response('success');
  const identify = m.MsgType === 'text' && m.Content?.trim() === '#我的ID';
  if (
    !identify &&
    !(await sql(
      db,
      "SELECT 1 FROM grants WHERE kind='wechat' AND uid=?",
      sender,
    ).first())
  )
    return new Response('success');
  if (!identify && !(await rate(db, 'wechat:' + sender, 45)))
    return new Response('success');
  const receipt = app + ':' + m.MsgId;
  if (!identify) {
    const claim = await sql(
      db,
      'INSERT OR IGNORE INTO receipts(id) VALUES(?)',
      receipt,
    ).run();
    if (!claim.meta.changes) return new Response('success');
    if (Math.random() < 0.01)
      await sql(
        db,
        'DELETE FROM receipts WHERE created<unixepoch()-86400',
      ).run();
  }
  let reply: string;
  try {
    reply = identify ? sender : await handle(env, m);
  } catch {
    reply = '未确认保存，请在网站核对后重试。';
  }
  const escaped = reply.replaceAll(']]>', ']]]]><![CDATA[>');
  const time = String(epoch());
  const payload = seal(
    '<xml><ToUserName>' +
      sender +
      '</ToUserName><FromUserName>' +
      m.ToUserName +
      '</FromUserName><CreateTime>' +
      time +
      '</CreateTime><MsgType>text</MsgType><Content><![CDATA[' +
      escaped +
      ']]></Content></xml>',
    app,
    key,
  );
  const sig = await signature(token, time, nonce, payload);
  return new Response(
    '<xml><Encrypt>' +
      payload +
      '</Encrypt><MsgSignature>' +
      sig +
      '</MsgSignature><TimeStamp>' +
      time +
      '</TimeStamp><Nonce>' +
      nonce +
      '</Nonce></xml>',
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  );
}
