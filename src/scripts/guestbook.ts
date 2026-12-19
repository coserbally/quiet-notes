type Entry = { id: string; name: string; message: string; created: string };
type Api = (
  path: string,
  options?: RequestInit,
) => Promise<{ entries: Entry[]; cursor?: string }>;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function messageRow(entry: Entry, en: boolean) {
  const row = element('section');
  row.append(
    element('strong', entry.name || (en ? 'Guest' : '访客')),
    element('small', ' · ' + new Date(entry.created).toLocaleDateString()),
    element('p', entry.message),
  );
  return row;
}

function list(
  root: HTMLElement,
  api: Api,
  en: boolean,
  mode: 'read' | 'public' | 'pending',
  published?: Entry,
) {
  const pending = mode === 'pending';
  const rows = element('div'),
    status = element('p'),
    more = element('button', en ? 'More' : '更多留言');
  more.hidden = true;
  status.textContent = en ? 'Loading…' : '读取中…';
  // The write response is authoritative even before the KV list catches up.
  if (published) rows.append(messageRow(published, en));
  root.append(rows, status, more);
  const error = en ? 'Unable to load. Try again.' : '暂时无法读取，请重试。';
  async function load(cursor = '') {
    more.disabled = true;
    try {
      const page = await api(
        '/guestbook' +
          (pending ? '/manage' : '') +
          (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''),
      );
      if (mode === 'read' && !root.closest('dialog[open]')) return;
      for (const entry of page.entries) {
        if (entry.id === published?.id) continue;
        const row = messageRow(entry, en);
        if (mode !== 'read') {
          for (const action of pending ? ['approve', 'reject'] : ['remove']) {
            const btn = element(
              'button',
              en
                ? action
                : action === 'approve'
                  ? '公开'
                  : action === 'reject'
                    ? '拒绝'
                    : '移除',
            );
            btn.className = 'button';
            btn.onclick = async () => {
              if (
                action !== 'approve' &&
                !confirm(en ? 'Delete this message?' : '确认删除这条留言？')
              )
                return;
              row.inert = true;
              try {
                await api('/guestbook/manage', {
                  method: 'POST',
                  body: JSON.stringify({ id: entry.id, action }),
                });
                row.remove();
                status.textContent = en ? 'Saved' : '已处理';
              } catch {
                row.inert = false;
                status.textContent = en ? 'Save failed' : '操作失败，请重试';
              }
            };
            row.append(btn);
          }
        }
        rows.append(row);
      }
      // Append every public page as it arrives. Keep moderation paginated.
      if (mode === 'read' && page.cursor) {
        more.hidden = true;
        return await load(page.cursor);
      }
      status.textContent = rows.childElementCount
        ? ''
        : en
          ? 'No messages yet'
          : '暂无留言';
      more.hidden = !page.cursor;
      more.textContent = en ? 'More' : '更多留言';
      more.onclick = () => load(page.cursor);
    } catch {
      status.textContent = error;
      more.textContent = en ? 'Retry' : '重试';
      more.hidden = false;
      more.onclick = () => load(cursor);
    } finally {
      more.disabled = false;
    }
  }
  void load();
}

export function review(root: HTMLElement, api: Api, en: boolean) {
  const toggle = element('button'),
    body = element('div');
  toggle.className = 'button';
  root.replaceChildren(toggle, body);
  function show(pending: boolean) {
    toggle.textContent = pending
      ? en
        ? 'Published'
        : '查看已公开留言'
      : en
        ? 'Legacy pending messages'
        : '查看历史待审核留言';
    toggle.onclick = () => show(!pending);
    const current = element('div');
    body.replaceChildren(current);
    list(current, api, en, pending ? 'pending' : 'public');
  }
  show(false);
}

export function guestbook(en: boolean, mode: 'read' | 'write') {
  const dialog = document.querySelector<HTMLDialogElement>('#guestbook')!;
  const api = async (path: string, options?: RequestInit) => {
    const response = await fetch(
      document.body.dataset.api!.replace(/\/$/, '') + path,
      options,
    );
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  };
  const close = element('button', '×'),
    title = element('h2', en ? 'Guestbook' : '留言簿');
  close.className = 'close';
  close.ariaLabel = en ? 'Close' : '关闭';
  close.onclick = () => dialog.close();
  title.id = 'guest-title';
  dialog.replaceChildren(close, title);
  function read(published?: Entry) {
    const entries = element('div');
    title.textContent = en ? 'Guestbook' : '留言簿';
    dialog.replaceChildren(close, title, entries);
    if (!dialog.open) dialog.showModal();
    else close.focus();
    dialog.scrollTop = 0;
    list(entries, api, en, 'read', published);
  }
  if (mode === 'read') return read();
  title.textContent = en ? 'Write a message' : '写留言';
  const form = element('form'),
    name = element('input'),
    message = element('textarea'),
    signature = element('details'),
    hint = element(
      'p',
      en
        ? 'Anonymous by default. Published immediately.'
        : '默认匿名，提交后立即公开。',
    ),
    send = element('button', en ? 'Leave a message' : '留下这句话'),
    status = element('p');
  name.maxLength = 36;
  name.ariaLabel = name.placeholder = en ? 'Name (optional)' : '昵称（可选）';
  signature.append(element('summary', en ? 'Add a name' : '添加署名'), name);
  hint.id = 'guest-hint';
  message.setAttribute('aria-describedby', hint.id);
  message.maxLength = 500;
  message.required = true;
  message.ariaLabel = message.placeholder = en
    ? 'What would you like to say?'
    : '想留下什么话？';
  send.disabled = true;
  message.oninput = () => {
    send.disabled = !message.value.trim();
    status.textContent = '';
  };
  status.ariaLive = 'polite';
  form.append(message, signature, hint, send, status);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (send.disabled || !message.value.trim()) return;
    message.readOnly = name.readOnly = true;
    send.disabled = true;
    try {
      const { entry } = await api('/guestbook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          publish: true,
          name: signature.open ? name.value.trim() : '',
          message: message.value.trim(),
        }),
      });
      if (form.isConnected && dialog.open) read(entry);
    } catch (err) {
      status.textContent =
        err instanceof Error && err.message === '429'
          ? en
            ? 'Try again in a minute'
            : '请一分钟后再试。'
          : en
            ? 'Unable to send. Please retry.'
            : '提交失败，请稍后重试。';
    } finally {
      message.readOnly = name.readOnly = false;
      send.disabled = !message.value.trim();
    }
  };
  message.autofocus = true;
  dialog.append(form);
  dialog.showModal();
}
