import { readCopy, saveCopy } from '../lib/room-copy';
type Entry = {
  id: string;
  kind: string;
  image: string;
  name: string;
  note: string;
  link: string;
};
type Photo = { url: string; mime?: string; data?: string };
export async function manageRoom(
  api: (path: string, options?: RequestInit) => Promise<any>,
  compress: (file: File) => Promise<Photo>,
  en: boolean,
  published: (job: string) => void,
  category?: string,
  selectedId?: string,
) {
  const { items, sha }: { items: Entry[]; sha: string } = await api('/room');
  if (document.querySelector('#room-edit')) return;
  const t = (zh: string, english: string) => (en ? english : zh);
  const d = document.createElement('dialog');
  d.id = 'room-edit';
  d.className = 'panel';
  const choices = {
    dining: t('餐厅 · 美食与生活', 'Dining · Meals & memories'),
    kitchen: t('厨房 · 食谱与咖啡', 'Kitchen · Recipes & coffee'),
    books: t('书籍与论文', 'Books & papers'),
    music: t('音乐', 'Music'),
    film: t('影视', 'Film & video'),
    desk: t('桌上相册 · 每张照片一页', 'Photo album · One photo per page'),
    cabinet: t('纪念品与照片', 'Keepsakes & photos'),
  };
  const dedicated = category === 'dining' || category === 'kitchen';
  const sections = Object.entries(choices).filter(([key]) => !dedicated || key === category);
  d.innerHTML = `<header style="display:flex;justify-content:space-between"><h2>${dedicated ? choices[category] : t('私人收藏', 'My Room')}</h2><button aria-label="${t('关闭', 'Close')}">×</button></header>
 <p>${t('保存后，收藏将在网站上公开展示。', 'Saved items will be publicly visible.')}</p>
 <form>
 <label>${t('类别', 'Category')}<select name="kind">${sections
   .map(([k, v]) => '<option value="' + k + '">' + v + '</option>')
   .join('')}</select></label>
 <label>${t('收藏名称', 'Name')}<input name="name" maxlength="180" required pattern=".*\\S.*"></label>
 <label>${t('图片', 'Picture')}<input type="file" accept="image/jpeg,image/webp,image/png,image/gif"></label>
 <img hidden alt="" style="max-height:100px;max-width:100%"/>
 <button type="button" hidden>${t('移除图片', 'Remove image')}</button>
 <label hidden id="film-upload">${t('上传视频（MP4 / WebM，最大 10 MB）或填写视频直链', 'Upload MP4 / WebM up to 10 MB or enter a direct video URL')}<input type="file" accept="video/mp4,video/webm"></label>
 <label>${t('链接（选填）', 'Link (optional)')}<input name="link" maxlength="2048" placeholder="https://…" pattern="https?://.+|/uploads/[a-zA-Z0-9_\\-]+\\.(mp4|webm)|posts/[a-zA-Z0-9_\\-]+/"></label>
 <label>${t('简介或感想（选填）', 'Notes (optional)')}<textarea name="note" maxlength="6000" rows="3"></textarea></label>
 <label>English title<input name="nameEn" maxlength="180"></label>
 <label>English caption / notes<textarea name="noteEn" rows="3" maxlength="6000"></textarea></label>
 <button class="primary" type="submit">${t('保存并发布', 'Save and publish')}</button>
 <button type="reset">${t('新建', 'New item')}</button></form>
 <p role="status"></p><section></section>`;
  document.body.append(d);
  const form = d.querySelector('form')!,
    input = form.querySelector<HTMLInputElement>('[type=file]')!,
    img = d.querySelector('img')!,
    remove = form.querySelector<HTMLButtonElement>('button')!,
    status = d.querySelector<HTMLElement>('[role=status]')!;
  const field = (key: string) =>
    form.elements.namedItem(key) as HTMLInputElement;
  const film = form.querySelector<HTMLElement>('#film-upload')!;
  const clip = film.querySelector('input')!;
  function syncFilm() {
    film.hidden = !['film', 'dining', 'kitchen'].includes(field('kind').value);
    if (film.hidden) clip.value = '';
    field('link').required = field('kind').value === 'film' && !clip.files?.length;
  }
  field('kind').onchange = clip.onchange = syncFilm;
  let current: Entry | undefined,
    image = '',
    preview = '',
    busy = false;
  function picture(path: string, file?: File) {
    if (preview) URL.revokeObjectURL(preview);
    image = path;
    preview = file ? URL.createObjectURL(file) : '';
    img.hidden = remove.hidden = !(path || preview);
    if (!img.hidden)
      img.src = preview || import.meta.env.BASE_URL.replace(/\/$/, '') + path;
    else img.removeAttribute('src');
  }
  d.querySelector('button')!.onclick = () => d.close();
  d.onclose = () => {
    picture('');
    d.remove();
  };
  d.oncancel = (e) => {
    if (busy) e.preventDefault();
  };
  form.onreset = () => {
    current = undefined;
    queueMicrotask(syncFilm);
    picture('');
    status.textContent = '';
  };
  input.onchange = () => picture(image, input.files?.[0]);
  remove.onclick = () => {
    input.value = '';
    picture('');
  };
  async function save(next: Entry[], entry?: Entry) {
    if (busy) return;
    busy = true;
    form.inert = true;
    d.querySelector('section')!.inert = true;
    d.querySelector('button')!.disabled = true;
    try {
      status.textContent = t('正在保存…', 'Saving…');
      const file = entry && input.files?.[0];
      const photo = file ? await compress(file) : null;
      if (photo) URL.revokeObjectURL(photo.url);
      const movie = entry && !film.hidden && clip.files?.[0];
      let videoUpload;
      if (movie && entry) {
        if (!movie.size || movie.size > 10 * 1024 * 1024)
          throw new Error(
            t('视频大小需在 10 MB 以内', 'Video must be up to 10 MB'),
          );
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',')[1]);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(movie);
        });
        videoUpload = { id: entry.id, mime: movie.type, data };
      }
      // A legacy Worker must fail visibly instead of dropping the video field.
      const result = await api(videoUpload ? '/room/video' : '/room', {
        method: 'POST',
        body: JSON.stringify({
          expectedSha: sha,
          items: next,
          videoUpload,
          upload:
            photo && entry
              ? { id: entry.id, mime: photo.mime, data: photo.data }
              : undefined,
        }),
      });
      d.close();
      published(result.job);
    } catch (error) {
      status.textContent = String(error);
      status.scrollIntoView({ block: 'nearest' });
    } finally {
      busy = false;
      form.inert = false;
      d.querySelector('section')!.inert = false;
      d.querySelector('button')!.disabled = false;
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    if (field('kind').value === 'desk' && !image && !input.files?.length) {
      status.textContent = t('请为相册选择照片。', 'Choose a photo for this page.');
      input.focus();
      return;
    }
    const note = saveCopy(field('note').value, field('nameEn').value.trim(), field('noteEn').value);
    if (note.length > 6000) {
      status.textContent = t('双语说明过长，请缩短。', 'Please shorten the bilingual notes.');
      status.scrollIntoView();
      return;
    }
    const entry = {
      id: current?.id || crypto.randomUUID(),
      kind: field('kind').value,
      name: field('name').value.trim(),
      link: field('link').value.trim(),
      note,
      image,
    };
    save(
      current
        ? items.map((i) => (i === current ? entry : i))
        : [...items, entry],
      entry,
    );
  };
  for (const [kind, label] of sections) {
    const list = items.filter((i) => i.kind === kind);
    if (!list.length) continue;
    const title = document.createElement('h3');
    title.textContent = label;
    title.style.marginTop = '24px';
    d.querySelector('section')!.append(title);
    list.forEach((item, index) => {
      const row = document.createElement('div');
      row.style.cssText =
        'display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid #8884';
      function button(text: string, run: () => void) {
        const b = document.createElement('button');
        b.textContent = text;
        b.onclick = run;
        row.append(b);
        return b;
      }
      const copy = readCopy(item);
      const edit = button((en && copy.nameEn) || item.name, () => {
        current = item;
        input.value = '';
        picture(item.image);
        for (const key of ['kind', 'name', 'link'] as const)
          field(key).value = item[key];
        field('note').value = copy.note;
        field('nameEn').value = copy.nameEn;
        field('noteEn').value = copy.noteEn;
        clip.value = '';
        syncFilm();
        status.textContent = t('正在编辑 ', 'Editing ') + item.name;
        field('name').focus();
        d.scrollTop = 0;
      });
      if (selectedId === item.id) queueMicrotask(() => edit.click());
      edit.style.cssText = 'flex:1;text-align:left;overflow-wrap:anywhere';
      for (const step of [-1, 1]) {
        const neighbor = list[index + step];
        const b = button(step < 0 ? '↑' : '↓', () =>
          save(
            items.map((i) =>
              i === item ? neighbor : i === neighbor ? item : i,
            ),
          ),
        );
        b.disabled = !neighbor;
        b.ariaLabel = step < 0 ? t('上移', 'Move up') : t('下移', 'Move down');
      }
      button(t('删除', 'Delete'), () => {
        if (confirm(t('确认删除收藏 ', 'Delete this item? ') + item.name))
          save(items.filter((i) => i !== item));
      });
      d.querySelector('section')!.append(row);
    });
  }
  if (category) {
    field('kind').value = category;
    form.querySelector<HTMLOptionElement>('option:checked')!.defaultSelected = true;
    syncFilm();
  }
  d.showModal();
}
