import '../styles/contact.css';

const dialog = document.createElement('dialog');
dialog.id = 'contact';
dialog.setAttribute('aria-labelledby', 'contact-title');
dialog.innerHTML = `<button class="close" type="button">×</button>
<h2 id="contact-title"></h2><p></p>
<form>
<label for="letter"></label><textarea required id="letter" name="message" rows="6" maxlength="3000"></textarea>
<label for="reply"></label><input type="email" id="reply" name="email" autocomplete="email" maxlength="254"/>
<input type="text" name="website" hidden autocomplete="off"/>
<button type="submit"></button></form><div role="status"></div>`;
const form = dialog.querySelector('form')!;
const submit = form.querySelector('button')!;
const close = dialog.querySelector('button')!;
const status = dialog.querySelector('div')!;
let state: 'idle' | 'sending' | 'success' | 'failed' | 'wait' = 'idle';
let en = false;

export function localizeEmail(english: boolean) {
  en = english;
  close.ariaLabel = en ? 'Close' : '关闭';
  dialog.querySelector('h2')!.textContent = en
    ? 'Write to Ethan'
    : '给 Ethan 写封信';
  dialog.querySelector('p')!.textContent = en
    ? 'No login needed. This goes to my inbox, not the public guestbook.'
    : '无需登录。信件直接发到我的邮箱，不会显示在留言簿。';
  dialog.querySelector('[for=letter]')!.textContent = en ? 'Message' : '正文';
  dialog.querySelector('[for=reply]')!.textContent = en
    ? 'Your email (optional, for a reply)'
    : '回邮地址（选填，方便我回复）';
  submit.textContent = en ? 'Send email' : '发送邮件';
  submit.disabled = state === 'sending';
  form.hidden = state === 'success';
  status.textContent = {
    idle: '',
    sending: en ? 'Sending…' : '正在发送…',
    success: en ? 'Sent. Thank you for writing!' : '已发送，谢谢你的来信！',
    failed: en
      ? 'Could not confirm sending. Your text is still here. Please try later.'
      : '未能确认发送成功，内容已保留，请稍后再试。',
    wait: en
      ? 'Please wait a minute before sending again.'
      : '发送过于频繁，请一分钟后再试。',
  }[state];
}
close.onclick = () => dialog.close();
export function writeEmail(english: boolean) {
  if (state === 'success') state = 'idle';
  if (!dialog.isConnected) document.body.append(dialog);
  localizeEmail(english);
  dialog.showModal();
  if (!submit.disabled) form.querySelector('textarea')!.focus();
}
form.onsubmit = async (event) => {
  event.preventDefault();
  if (state === 'sending') return;
  const message = form.querySelector('textarea')!;
  if (!message.value.trim()) {
    message.value = '';
    message.reportValidity();
    return;
  }
  const data = Object.fromEntries(new FormData(form));
  state = 'sending';
  form.inert = true;
  localizeEmail(en);
  try {
    const response = await fetch(
      document.body.dataset.api!.replace(/\/$/, '') + '/contact',
      {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(20000),
      },
    );
    if (response.status === 429) state = 'wait';
    else if (response.ok && (await response.json()).sent === true) {
      form.reset();
      state = 'success';
    } else state = 'failed';
  } catch {
    state = 'failed';
  } finally {
    form.inert = false;
    localizeEmail(en);
  }
};
