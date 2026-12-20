import { followLanguage, preferredLanguage } from './language';
import { coverRatio, cropStyle } from '../lib/essay-cover';
import { setupFeed } from './feed';
import { activeRecord, timelinePositions } from '../lib/timeline';
import destinations from '../data/travel-destinations.json';
import type { createJournalEditor } from './journal-editor';
type Entry = {
  id: string;
  kind: 'moments' | 'posts';
  body: string;
  title?: string;
  description?: string;
  date: string;
  category?: string;
  place?: string;
  destination?: string;
  cover?: string;
  coverOpacity?: number;
  coverShape?: string;
  coverX?: number;
  coverY?: number;
  coverZoom?: number;
  tags?: string[];
  images: string[];
  video?: string;
  layout?: string;
  aspect?: string;
  travelDate?: string;
};
type Todo = {
  id: string;
  title: string;
  status: string;
  description?: string;
  completedAt?: string;
  link?: string;
};
type Site = { name: string; intro: string; about: string; todos: Todo[] };
type Photo = { url: string; path?: string; data?: string; mime?: string };
const data = JSON.parse(document.querySelector('#blog-data')!.textContent!) as {
  site: Site;
  search: string;
};
type Hit = { title: string; text: string; type: string; href: string };
let searchIndex: Promise<Hit[]> | undefined;
const destinationCodesByName = new Map<string, string>([
  ...Object.entries(destinations.countries)
    .filter(([code]) => code !== 'CN')
    .map(
      ([code, name]) =>
        [name.trim().toLocaleLowerCase(), code] as [string, string],
    ),
  ...Object.entries(destinations.provinces).map(
    ([code, province]) =>
      [province.name.trim().toLocaleLowerCase(), code] as [string, string],
  ),
]);
function destinationCode(value: string) {
  const trimmed = value.trim();
  if (
    Object.hasOwn(destinations.countries, trimmed) ||
    Object.hasOwn(destinations.provinces, trimmed)
  )
    return trimmed;
  const normalized = trimmed.toLocaleLowerCase();
  return (
    (normalized in destinations.countries ||
    normalized in destinations.provinces
      ? normalized
      : destinationCodesByName.get(normalized)) || ''
  );
}
function destinationLabel(code: string) {
  return (
    (destinations.provinces as Record<string, { name: string }>)[code]?.name ||
    (destinations.countries as Record<string, string>)[code] ||
    ''
  );
}
const zh: Record<string, string> = {
  emptyPost: '暂无内容',
  viewPhoto: '查看图片',
  prevPhoto: '上一张',
  nextPhoto: '下一张',
  loadingPhoto: '正在加载图片…',
  failedPhoto: '图片加载失败，请重新打开或翻页重试。',
  brandName: 'Ethanverse',
  earthTitle: '把故事留在地球上',
  earthDesktop: '拖动旋转 · 滚轮放大 · 点光点发现回忆',
  earthMobile: '拖动旋转 · 双指放大 · 点光点发现回忆',
  earthLoading: '正在加载地球影像…',
  earthError: '地球暂时没能加载出来，下面的游记列表照样可以看。',
  earthSlow: '地球影像加载有点慢，稍等一下，或者先看下面的游记。',
  earthWorldLoading: '正在加载世界，请稍候……',
  earthLoadFailed: '世界没能加载出来，请重试。',
  earthRetry: '重新加载',
  geoSearchPlaceholder: '探索世界',
  geoSearchButton: '搜索地点',
  earthOpenStory: '打开游记 →',
  earthClose: '×',
  travelHint: '左右滑动，按日期浏览游记',
  navigation: '导航栏',
  searchMenu: '搜索',
  switchLanguage: 'English',
  aboutOwner: '关于号主',
  journalStart: '开始记录……',
  saveDraftShort: '存草稿',
  savePrivate: '保存',
  headingFormat: '标题',
  quoteFormat: '引用',
  listFormat: '列表',
  permissions: '权限',
  visibility: '谁可以查看',
  publicVisibility: '公开',
  privateVisibility: '仅自己可见',
  privateRecords: '仅自己可见的内容',
  privateSaved: '已保存，仅自己可见。',
  visibilityHint:
    '仅自己可见的内容需要登录后查看。已公开过的内容仍可能存在于 GitHub 历史或他人保存的副本中。',
  videoLabel: '视频 · 最多 1 个，10 MB 以内',
  addVideo: '添加 / 替换视频',
  videoHint: '支持 MP4、WebM。手机拍摄的 MOV 请先转换为 MP4。',
  removeVideo: '移除视频',
  invalidVideo: '请选择 10 MB 以内的 MP4 或 WebM 视频。MOV 请先转换为 MP4。',
  mediaLimit: '本次上传内容过大，请减少图片或压缩视频后重试。',
  home: '首页',
  moments: '随手记',
  life: '人生随笔',
  research: '科研笔记',
  researchIntro: '记录问题、方法和每一次尝试。',
  room: '私人收藏',
  roomHint: '每张照片占一页。保存并发布后，访客就能看到更新。',
  shelfNotes: '写作与编辑科研笔记 · 每篇公开笔记自动上架一本书',
  roomEdit: '添加或编辑',
  room_guestbook: '玄关留言簿', room_review: '管理留言', room_dining: '餐厅 · 美食与生活', room_kitchen: '厨房 · 食谱与咖啡',
  room_desk: '桌上相册', room_books: '书架', room_music: '音乐', room_film: '影视', room_cabinet: '陈列柜',
  travel: '漫步世间',
  previewSite: '访客视图',
  studio: '返回创作中心',
  login: 'GitHub 登录',
  manage: '创作与管理',
  skip: '跳至正文',
  masthead: 'A PERSONAL JOURNAL OF LIFE & DISCOVERY',
  heroEyebrow: 'WORDS WITHIN. WORLDS BEYOND.',
  tagline: '记录生活，探索世界。',
  lifeList: '人生的 25 件想做的事',
  completed: '已完成',
  todoEmpty: '有些愿望，还没写下。',
  todoEmptyHint: '不必一次填满，慢慢找到自己想做的 25 件事。',
  colophon: '把愿望留在这里，把日子过在路上。',
  footer: '以文字记录生活，以好奇心探索世界。',
  momentsIntro: '日子里的小片刻，不必成篇，也值得记下。',
  lifeIntro: '把生活读慢一点，把自己看清一点。',
  travelIntro: '走到哪里，就把故事留在哪里。',
  writeMoment: '写一条随手记',
  writeArticle: '写一篇文章',
  writeTravel: '写一篇游记',
  time: '时间',
  jumpTime: '拖动切换年月',
  edit: '编辑',
  modifyArticle: '修改',
  deleteArticle: '删除',
  remove: '移入回收站',
  emptyMoments: '第一条记录，还在路上。',
  emptyArticles: '文字，慢慢写。',
  emptyArticlesHint: '这里还没有文章，等下一次提笔。',
  searchTitle: '寻找一段文字',
  keyword: '关键词',
  searchPlaceholder: '搜索文字、地名或标签',
  aboutEmpty: '关于这里的故事，留待慢慢写下。',
  editIntro: '编辑网站介绍',
  manageTodos: '管理人生清单',
  drafts: '私人草稿',
  content: '文章管理',
  trash: '回收站',
  logout: '退出登录',
  title: '标题',
  category: '分类',
  summary: '摘要（可选）',
  tagsLabel: '标签（用逗号分隔）',
  body: '这一刻，想说什么？',
  bodyOptional: '这一刻，想说什么？（可选）',
  bodyPlaceholder: '从这里开始写……',
  place: '地名（可选）',
  travelDestination: '国家 / 省份（搜索选择）',
  travelDestinationPlaceholder: '搜索国家或省份',
  invalidTravelDestination: '请从搜索建议中选择国家或省份。',
  date: '记录时间',
  travelDate: '旅行日期（可选）',
  photos: '配图 · 最多 9 张',
  addPhotos: '添加照片',
  layout: '图片组合',
  autoGrid: '自动网格',
  fourGrid: '1:1:1:1 · 四张等大',
  featureGrid: '2:1:1 · 一大两小',
  aspect: '单张显示比例',
  original: '原比例',
  saveDraft: '保存私人草稿',
  preview: '预览',
  publish: '公开发布',
  publicNote: '发布的文字和照片将公开；私人草稿仅自己可见。',
  todoLimit: '最多 25 件，不必急着填满。',
  addTodo: '添加一件想做的事',
  save: '保存',
  siteName: '网站名称',
  intro: '首页介绍',
  aboutText: '关于内容',
  done: '已完成',
  doing: '进行中',
  wish: '想做',
  related: '查看相关记录',
  travelCount: ' 篇游记',
  noteCount: ' 条随手记',
  travelNotes: '游记',
  relatedMoments: '相关随手记',
  notFound: '这一页，还没有故事。',
  backHome: '回到首页',
  signingIn: '正在完成 GitHub 登录…',
  close: '关闭',
  failed: '未能完成',
  unconfigured: '写作服务尚未连接',
  unconfiguredText:
    '页面已经准备好。GitHub 登录和私人草稿需要先完成写作服务的部署与账号授权。现阶段可以通过已有后台管理公开内容。',
  cms: '打开现有后台',
  publishing: '正在发布',
  publishWait: '内容已保存，正在等待网站更新。可以关闭此弹窗，稍后继续查看。',
  success: '发布成功',
  view: '查看内容',
  retry: '重试',
  cancel: '取消',
  unsaved: '放弃当前未保存的修改？',
  emptyInput: '请写一点文字，或添加照片或视频。',
  fourError: '四张等大布局需要恰好 4 张照片。',
  featureError: '一大两小布局需要恰好 3 张照片。',
  needTitle: '请填写文章标题。',
  deleteConfirm: '将这条记录移入回收站？你可以稍后恢复。',
  restore: '恢复',
  emptyList: '这里暂时没有内容。',
  saving: '正在保存',
  draftSaved: '私人草稿已保存',
  draftHint: '草稿不会进入公开仓库，可在另一台设备登录后继续编辑。',
  checking: '检查发布状态',
  deployFailed: '部署未完成',
  deployFailedHint: '内容仍已保留。请查看部署诊断，或稍后重新检查。',
  moveUp: '前移',
  moveDown: '后移',
  delete: '删除',
  limitPhotos: '最多添加 9 张照片。',
  invalidPhoto: '仅支持 JPG、PNG、WebP、GIF 图片，每张不超过 8 MB。',
  stateConflict: '内容已在其他设备更新，请重新打开后再编辑。',
  signedOut: '已退出登录',
  loginFailed: '登录未完成，请重试。',
  nameRequired: '请填写名称。',
  insertGallery: '在正文插入当前图组',
  insertPhotoHere: '插入光标处',
  photoSize: '正文尺寸',
  journalPhotoTip: '拖动图片左侧的 ⋮⋮ 调整位置，拖动右下角圆点调整大小。',
};
const en: Record<string, string> = {
  emptyPost: 'No content yet',
  viewPhoto: 'View photo',
  prevPhoto: 'Previous photo',
  nextPhoto: 'Next photo',
  loadingPhoto: 'Loading photo…',
  failedPhoto: 'Photo unavailable. Reopen or turn the page to retry.',
  brandName: 'Ethanverse',
  earthTitle: 'Stories Around the World',
  earthDesktop: 'Drag to rotate · Scroll to zoom · Click a glowing point',
  earthMobile: 'Drag to rotate · Pinch to zoom · Tap a glowing point',
  earthLoading: 'Loading the globe…',
  earthError: 'The globe is unavailable. Browse the travel stories below.',
  earthSlow: 'The globe is still loading. You can browse the stories below.',
  earthWorldLoading: 'Loading the world, please wait...',
  earthLoadFailed: 'The world could not load. Please try again.',
  earthRetry: 'Try again',
  geoSearchPlaceholder: 'Explore the world',
  geoSearchButton: 'Search places',
  earthOpenStory: 'Read the story →',
  earthClose: '×',
  travelHint: 'Swipe left or right to browse travel stories by date',
  navigation: 'Navigation',
  searchMenu: 'Search',
  switchLanguage: '简体中文',
  aboutOwner: 'About the author',
  journalStart: 'Start writing…',
  saveDraftShort: 'Save draft',
  savePrivate: 'Save',
  headingFormat: 'Heading',
  quoteFormat: 'Quote',
  listFormat: 'List',
  permissions: 'Permissions',
  visibility: 'Who can view',
  publicVisibility: 'Public',
  privateVisibility: 'Only me',
  privateRecords: 'Private records',
  privateSaved: 'Saved. Only you can view this.',
  visibilityHint:
    'Private records require your sign-in. Previously public content may remain in GitHub history or copies saved by others.',
  videoLabel: 'Video · one file, up to 10 MB',
  addVideo: 'Add / replace video',
  videoHint: 'MP4 and WebM supported. Convert MOV videos to MP4 first.',
  removeVideo: 'Remove video',
  invalidVideo:
    'Choose an MP4 or WebM video up to 10 MB. Convert MOV to MP4 first.',
  mediaLimit: 'This upload is too large. Reduce photos or compress the video.',
  home: 'Home',
  moments: 'Moments',
  life: 'Life & Essays',
  research: 'Research Notes',
  researchIntro: 'Questions, methods, and every attempt along the way.',
  room: 'My Room',
  roomHint: 'One photo per page. Published changes are visible to visitors.',
  shelfNotes: 'Manage research notes · Each published note becomes a book',
  roomEdit: 'Add or edit',
  room_guestbook: 'Guestbook', room_review: 'Manage messages', room_dining: 'Dining · Meals & memories', room_kitchen: 'Kitchen · Recipes & coffee',
  room_desk: 'Photo album', room_books: 'Bookshelf', room_music: 'Music', room_film: 'Film & video', room_cabinet: 'Keepsakes',
  travel: 'Places & Passages',
  previewSite: 'Public view',
  studio: 'Return to studio',
  login: 'Sign in with GitHub',
  manage: 'Write & Manage',
  skip: 'Skip to content',
  tagline: 'Stories, moments, and ideas by Ethan.',
  lifeList: '25 things I want to do in life',
  completed: 'completed',
  todoEmpty: 'Some wishes are yet to be written.',
  todoEmptyHint:
    'There is no rush to fill this list. Let it grow, one wish at a time.',
  colophon: 'Keep the wishes here. Live the days out there.',
  footer: 'A little life, a little writing, a world beyond.',
  momentsIntro: 'Small moments worth keeping, without a whole essay.',
  lifeIntro: 'Read life a little slower. See yourself a little clearer.',
  travelIntro: 'Wherever I go, a story stays.',
  writeMoment: 'Write a moment',
  writeArticle: 'Write an article',
  writeTravel: 'Write a travel story',
  time: 'TIME',
  jumpTime: 'Drag to jump to a month',
  edit: 'Edit',
  modifyArticle: 'Edit',
  deleteArticle: 'Delete',
  remove: 'Move to trash',
  emptyMoments: 'The first moment is still on its way.',
  emptyArticles: 'Words will come, in their own time.',
  emptyArticlesHint: 'No articles here yet. Waiting for the next page.',
  searchTitle: 'Find a thought',
  keyword: 'Keyword',
  searchPlaceholder: 'Search words, places or tags',
  aboutEmpty: 'The story of this place is yet to be written.',
  editIntro: 'Edit site introduction',
  manageTodos: 'Manage life list',
  drafts: 'Private drafts',
  content: 'Manage articles',
  trash: 'Trash',
  logout: 'Sign out',
  title: 'Title',
  category: 'Category',
  summary: 'Summary (optional)',
  tagsLabel: 'Tags (comma-separated)',
  body: 'What would you like to keep?',
  bodyOptional: 'What would you like to keep? (optional)',
  bodyPlaceholder: 'Start writing here…',
  place: 'Place (optional)',
  travelDestination: 'Country / province (search)',
  travelDestinationPlaceholder: 'Search a country or province',
  invalidTravelDestination:
    'Choose a country or province from the suggestions.',
  date: 'Date and time',
  travelDate: 'Travel dates (optional)',
  photos: 'Photos · up to 9',
  addPhotos: 'Add photos',
  layout: 'Photo layout',
  autoGrid: 'Automatic grid',
  fourGrid: '1:1:1:1 · Four equal',
  featureGrid: '2:1:1 · One large, two small',
  aspect: 'Photo aspect ratio',
  original: 'Original',
  saveDraft: 'Save private draft',
  preview: 'Preview',
  publish: 'Publish publicly',
  publicNote:
    'Published words and photos are public. Private drafts are visible only to you.',
  todoLimit: 'Up to 25 wishes. No need to fill them all today.',
  addTodo: 'Add a wish',
  save: 'Save',
  siteName: 'Site name',
  intro: 'Home introduction',
  aboutText: 'About text',
  done: 'Done',
  doing: 'In progress',
  wish: 'A wish',
  related: 'View related story',
  travelCount: ' stories',
  noteCount: ' moments',
  travelNotes: 'Travel stories',
  relatedMoments: 'Related moments',
  notFound: 'No story on this page yet.',
  backHome: 'Back home',
  signingIn: 'Completing GitHub sign-in…',
  close: 'Close',
  failed: 'Something did not work',
  unconfigured: 'Writing service not connected',
  unconfiguredText:
    'The website is ready. GitHub sign-in and private drafts require the writing service and account authorization to be set up first. You can manage public content in the existing dashboard meanwhile.',
  cms: 'Open existing dashboard',
  publishing: 'Publishing',
  publishWait:
    'Saved. Waiting for the website to update. You can close this dialog and check again later.',
  success: 'Published',
  view: 'View content',
  retry: 'Retry',
  cancel: 'Cancel',
  unsaved: 'Discard your unsaved changes?',
  emptyInput: 'Write something or add a photo or video.',
  fourError: 'Four equal layout needs exactly 4 photos.',
  featureError: 'Featured layout needs exactly 3 photos.',
  needTitle: 'Please enter an article title.',
  deleteConfirm: 'Move this record to trash? You can restore it later.',
  restore: 'Restore',
  emptyList: 'Nothing here yet.',
  saving: 'Saving',
  draftSaved: 'Private draft saved',
  draftHint:
    'This draft is not in the public repository. Sign in on another device to continue.',
  checking: 'Check publishing status',
  deployFailed: 'Deployment did not finish',
  deployFailedHint:
    'Your content is still saved. Check the deployment or try again later.',
  moveUp: 'Earlier',
  moveDown: 'Later',
  delete: 'Remove',
  limitPhotos: 'You can add up to 9 photos.',
  invalidPhoto: 'Use JPG, PNG, WebP or GIF files, up to 8 MB each.',
  stateConflict:
    'This content changed on another device. Please reopen it before editing.',
  signedOut: 'Signed out',
  loginFailed: 'Sign-in did not complete. Please try again.',
  nameRequired: 'Please enter a name.',
  insertGallery: 'Insert this photo group into the article',
  insertPhotoHere: 'Insert at cursor',
  photoSize: 'Article size',
  journalPhotoTip:
    'Drag ⋮⋮ beside a photo to move it; drag the bottom-right dot to resize it.',
};
let language = preferredLanguage();
// Editorial translations for published headlines, excerpts and place names.
// New entries continue through the site's translation service.
const englishCopy = new Map([
  ['东京', 'Tokyo'], ['亚庇', 'Kota Kinabalu'], ['日本', 'Japan'],
  ['新加坡', 'Singapore'], ['马来西亚', 'Malaysia'], ['山东省', 'Shandong'], ['山东', 'Shandong'],
  ['高考完的暑假的游玩', 'Summer Travels After the College Entrance Exam'],
  ['独立站的第一篇随记', 'My First Note on This Site'],
  ['研学老师-体验一百种兼职（1/100）', 'Field Trip Instructor — Trying 100 Part-Time Jobs (1/100)'],
  ['我觉得人生就是应该勇敢去闯，像飞鸟一样逐水草而居。', 'I think we should venture out boldly, like birds making a home wherever they find water and grass.'],
  ['那时候的我不会想到这回是我2026年一段最特殊的经历。', 'I had no idea then that this would be one of my most memorable experiences of 2026.'],
]);
const originalContent = new Map<Text, string>();
const translatedContent = new Map<Text, string>();
let translationRun = 0;
async function translateContent() {
  const run = ++translationRun;
  if (language === 'zh') {
    for (const [node, value] of originalContent) node.textContent = value;
    return;
  }
  const nodes: Text[] = [];
  document
    .querySelectorAll(
      '.post-row h2 a, .post-row p, .reading h1, .reading .prose, .moment-text, .place-label, .edition:not([data-copy]) .copy, .travel-slide-info strong, .travel-slide-info > span, .place-card h2, .travel-earth-chips a, #about .plain-text, .intro-text',
    )
    .forEach((root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        if (node.parentElement?.closest('[data-i18n]')) continue;
        const value = node.textContent || '';
        if (!value.trim() || !/[\u3400-\u9fff]/u.test(value)) continue;
        if (translatedContent.has(node as Text)) {
          node.textContent = translatedContent.get(node as Text)!;
          continue;
        }
        if (originalContent.has(node as Text)) {
          nodes.push(node as Text);
          continue;
        }
        originalContent.set(node as Text, value);
        const english = englishCopy.get(value.trim());
        if (english) {
          translatedContent.set(node as Text, english);
          node.textContent = english;
        } else nodes.push(node as Text);
      }
    });
  const apiUrl = document.body.dataset.api;
  if (!apiUrl) return;
  for (let i = 0; i < nodes.length; i += 12) {
    if (run !== translationRun) return;
    const batch = nodes.slice(i, i + 12);
    try {
      const response = await fetch(`${apiUrl}/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          texts: batch.map((node) => originalContent.get(node)),
        }),
      });
      if (!response.ok) throw new Error('Translation unavailable');
      const result = (await response.json()) as { texts: string[] };
      if (run !== translationRun || language !== 'en') return;
      batch.forEach((node, index) => {
        translatedContent.set(node, result.texts[index]);
        node.textContent = result.texts[index];
      });
    } catch {
      // Keep the original text when translation is unavailable.
    }
  }
}
const t = (key: string) =>
  (language === 'en' ? en[key] : zh[key]) || zh[key] || key;
const $ = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
const originalPageTitle = document.title;
function translate() {
  void translateContent();
  document.title = originalPageTitle;
  document.documentElement.lang = language === 'en' ? 'en' : 'zh-CN';
  document.documentElement.dataset.lang = language;
  document
    .querySelectorAll<HTMLElement>('[data-i18n]')
    .forEach((el) => (el.textContent = t(el.dataset.i18n!)));
  document
    .querySelectorAll<HTMLInputElement>('[data-placeholder]')
    .forEach((el) => {
      const text = t(el.dataset.placeholder!);
      el.placeholder = text;
      // Keep an existing aria-label in the same single language as the
      // placeholder (e.g. the geo search input), never a zh/en mix.
      if (el.hasAttribute('aria-label')) el.setAttribute('aria-label', text);
    });
  document
    .querySelectorAll<HTMLElement>('[data-aria-label]')
    .forEach((el) =>
      el.setAttribute('aria-label', t(el.dataset.ariaLabel!)),
    );
  // Dynamically created UI (e.g. the geo search overlay input) can read
  // document.documentElement.dataset.lang at creation time and listen
  // for this event to re-apply its own single-language copy on toggle.
  window.dispatchEvent(
    new CustomEvent('app:languagechange', { detail: { language } }),
  );
  const count = document.querySelector<HTMLElement>('[data-earth-count]');
  if (count) count.textContent = language === 'en'
    ? `Places visited: ${count.dataset.earthCount}`
    : `只点亮去过的地方 · 已点亮 ${count.dataset.earthCount} 处`;
  $('#language').dataset.active = language;
  $('#language').setAttribute(
    'aria-label',
    language === 'en' ? 'Switch to Chinese' : '切换到英语',
  );
  document.querySelectorAll<HTMLTimeElement>('time[datetime]').forEach((el) => {
    const value = new Date(el.dateTime);
    if (!Number.isNaN(value.valueOf()))
      el.textContent = new Intl.DateTimeFormat(
        language === 'en' ? 'en-GB' : 'zh-CN',
        {
          timeZone: 'Asia/Shanghai',
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          ...(el.closest('.moment')
            ? { hour: '2-digit', minute: '2-digit' }
            : {}),
        },
      ).format(value);
  });
  updateThemeLabel();
  renderSearch();
}
$('#language').onclick = () => {
  language = language === 'en' ? 'zh' : 'en';
  try { localStorage.setItem('language', language); } catch {}
  translate();
};
followLanguage((next) => {
  if (next === language) return;
  language = next;
  translate();
});
function updateThemeLabel() {
  const dark = document.documentElement.dataset.theme === 'dark';
  const label =
    language === 'en'
      ? dark
        ? 'Dark mode · switch to light'
        : 'Light mode · switch to dark'
      : dark
        ? '深色模式 · 切换到浅色'
        : '浅色模式 · 切换到深色';
  $('#theme').setAttribute('aria-label', label);
  $('#theme').setAttribute('title', label);
}
$('#theme').onclick = () => {
  const theme =
    document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  updateThemeLabel();
  try {
    localStorage.setItem('theme', theme);
  } catch {}
};
let dirty = false;
let authorized = false;
let photos: Photo[] = [];
let travelCover: Photo | null = null;
let travelStep = 1;
let visualEditor: ReturnType<typeof createJournalEditor> | null = null;
let visualEditorGeneration = 0;
let journalUsedPhotos = new Set<number>();
let video: Photo | null = null;
let managedSite = structuredClone(data.site);
let siteSha = '';
let activeDraft = '';
const apiRoot = document.body.dataset.api?.replace(/\/$/, '') || '';
const base = document.body.dataset.base!.replace(/\/$/, '');
const publicUrl = (path: string) => `${base}/${path.replace(/^\//, '')}`;
const studio = document.body.dataset.studio === 'true';
const counterpart = document.body.dataset.counterpart!;
const studioRoot = publicUrl('studio/');
function contentUrl(href: string) {
  const target = new URL(href, location.origin);
  if (studio && target.origin === location.origin && target.pathname.startsWith(base + '/')) {
    const path = target.pathname.slice(base.length + 1);
    if (!path || /^(moments|category|posts|places|travel)\//.test(path))
      target.pathname = studioRoot + path;
  }
  return target.href;
}
function leaveStudio() {
  sessionStorage.removeItem('writingSession');
  setOwner(false);
  if (studio) location.replace(counterpart + location.hash);
}
const dialog = (id: string) => $<HTMLDialogElement>(`#${id}`);
function open(id: string) {
  const d = dialog(id);
  if (!d.open) d.showModal();
}
function close(d: HTMLDialogElement) {
  if (d.id === 'composer' && dirty && !confirm(t('unsaved'))) return;
  d.close();
}
document.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLElement>(
    '[data-open],[data-close],[data-compose],[data-edit],[data-trash],[data-permission]',
  );
  if (!button) return;
  if (button.hasAttribute('data-close')) {
    close(button.closest('dialog')!);
    return;
  }
  if (button.dataset.open) {
    if (
      ['settings', 'todos-editor'].includes(button.dataset.open) &&
      !authorized
    ) {
      login();
      return;
    }
    if (button.dataset.open === 'todos-editor')
      loadSite()
        .then(() => {
          renderTodoEditor();
          open('todos-editor');
        })
        .catch(errorFeedback);
    else if (button.dataset.open === 'settings')
      loadSite()
        .then(() => {
          const form = $<HTMLFormElement>('#settings-form');
          for (const name of ['name', 'intro', 'about'])
            (form.elements.namedItem(name) as HTMLInputElement).value =
              managedSite[name as 'name' | 'intro' | 'about'];
          open('settings');
        })
        .catch(errorFeedback);
    else open(button.dataset.open);
    return;
  }
  if (button.dataset.compose) {
    compose(
      button.dataset.compose as Entry['kind'],
      undefined,
      button.dataset.category ?? (document.body.dataset.section === 'research' ? 'research' : undefined),
    );
    return;
  }
  if (button.dataset.permission)
    showPermissions(
      button.dataset.kind as Entry['kind'],
      button.dataset.permission,
    );
  if (button.dataset.edit)
    editEntry(button.dataset.kind as Entry['kind'], button.dataset.edit);
  if (button.dataset.trash)
    trashEntry(button.dataset.kind!, button.dataset.trash);
});
document.querySelectorAll<HTMLDialogElement>('dialog').forEach((d) => {
  d.addEventListener('click', (e) => {
    if (e.target === d) {
      const r = d.getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        close(d);
    }
  });
  if (d.id === 'composer')
    d.addEventListener('cancel', (e) => {
      if (dirty && !confirm(t('unsaved'))) e.preventDefault();
    });
});
const feedback = (
  title: string,
  message: string,
  actions: { label: string; run: () => void }[] = [],
  progress = false,
) => {
  $('#feedback-title').textContent = title;
  $('#feedback-text').textContent = message;
  $('#feedback-progress').hidden = !progress;
  const area = $('#feedback-actions');
  area.replaceChildren();
  for (const a of actions) {
    const b = document.createElement('button');
    b.className = 'button secondary';
    b.textContent = a.label;
    b.onclick = a.run;
    area.append(b);
  }
  open('feedback');
};
function errorFeedback(error: unknown) {
  feedback(t('failed'), error instanceof Error ? error.message : String(error));
}
function token() {
  return sessionStorage.getItem('writingSession') || '';
}
async function api(path: string, options: RequestInit = {}) {
  if (!apiRoot) throw new Error(t('unconfiguredText'));
  const response = await fetch(`${apiRoot}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token()}`,
      ...options.headers,
    },
  });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401) {
      leaveStudio();
    }
    throw new Error(result.error || `${response.status}`);
  }
  return result;
}
function setOwner(value: boolean) {
  authorized = value;
  document.documentElement.classList.toggle('is-owner', value);
  const actions = document.querySelector('.home-account .account-actions');
  if (actions) (value ? $('.tools-left') : actions).append($('#auth'));
  if (['life', 'travel'].includes(document.body.dataset.section || '')) {
    document.body.classList.toggle('section-cover', value);
    if (value) {
      for (const el of document.querySelectorAll<HTMLElement>('[data-owner-src]')) {
        el.setAttribute(el.tagName === 'SOURCE' ? 'srcset' : 'src', el.dataset.ownerSrc!);
        delete el.dataset.ownerSrc;
      }
    }
  }
  if (!value) {
    document.querySelector('#private-feed')?.replaceChildren();
    document.querySelector('#private-body')?.replaceChildren();
    document.querySelector('#private-actions')?.replaceChildren();
    document.querySelector<HTMLDialogElement>('#private-viewer')?.close();
    document.querySelector('#managed-list')?.replaceChildren();
    if (field('visibility').value === 'private') {
      form.reset();
      resetPhotos();
      dialog('composer').close();
    }
  }
  document
    .querySelectorAll<HTMLElement>('.owner-only')
    .forEach((e) => (e.hidden = !value));
  const label = $('#auth span');
  label.dataset.i18n = value ? 'manage' : !studio && token() ? 'studio' : 'login';
  label.textContent = t(label.dataset.i18n);
  // Let guest-only surfaces (e.g. the travel globe) follow auth state
  // without reaching into the editor: owner sees the original page,
  // guests see the globe, logout brings it back.
  document.documentElement.dataset.owner = value ? 'true' : 'false';
  dispatchEvent(
    new CustomEvent('ethanverse:owner-change', {
      detail: { authorized: value },
    }),
  );
}
async function login() {
  if (!studio && token()) {
    location.assign(counterpart + location.hash);
    return;
  }
  if (authorized) {
    open('manage');
    return;
  }
  if (!apiRoot) {
    feedback(t('unconfigured'), t('unconfiguredText'), [
      {
        label: t('cms'),
        run: () =>
          window.open(
            'https://app.pagescms.org/github/coserbally/quiet-notes/main',
            '_blank',
            'noopener,noreferrer',
          ),
      },
    ]);
    return;
  }
  try {
    const health = await fetch(`${apiRoot}/health`, {
      signal: AbortSignal.timeout(15000),
    }).then((r) => r.json());
    if (!health.configured) {
      feedback(
        t('unconfigured'),
        language === 'en'
          ? 'Complete the one-time GitHub App connection before signing in.'
          : '先完成一次 GitHub 应用连接，以后即可直接用你的 GitHub 账号登录。',
        [
          {
            label: language === 'en' ? 'Connect GitHub' : '连接 GitHub',
            run: () => location.assign(`${apiRoot}/setup`),
          },
        ],
      );
      return;
    }
  } catch {
    feedback(
      t('failed'),
      language === 'en'
        ? 'The writing service could not be reached. Check your network and try again.'
        : '暂时无法连接写作服务，请检查网络后重试。',
    );
    return;
  }
  const nonce = crypto.randomUUID();
  sessionStorage.setItem('authNonce', nonce);
  location.href = `${apiRoot}/auth/start?redirect=${encodeURIComponent(new URL(publicUrl('auth/callback/'), location.origin).href)}&nonce=${encodeURIComponent(nonce)}`;
}
$('#auth').onclick = login;
async function initAuth() {
  if (location.pathname.endsWith('/auth/callback/')) {
    const hash = new URLSearchParams(location.hash.slice(1));
    const session = hash.get('session');
    const nonce = hash.get('nonce');
    const expected = sessionStorage.getItem('authNonce');
    history.replaceState(null, '', location.pathname);
    if (!session || !expected || nonce !== expected) {
      $('#auth-result').textContent = t('loginFailed');
      return;
    }
    sessionStorage.setItem('writingSession', session);
    sessionStorage.removeItem('authNonce');
    location.replace(studioRoot);
    return;
  }
  if (!studio) {
    // Public pages stay in preview mode even when this tab has a session.
    setOwner(false);
    if (document.body.dataset.section === 'research')
      location.replace(token() ? counterpart : publicUrl('room/'));
    return;
  }
  if (!apiRoot || !token()) {
    leaveStudio();
    return;
  }
  try {
    const session = await api('/session', { signal: AbortSignal.timeout(15000) });
    if (session.owner !== true) {
      leaveStudio();
      return;
    }
  } catch {
    leaveStudio();
    return;
  }
  setOwner(true);
  refreshPrivateFeed().catch(errorFeedback);
  const pending = sessionStorage.getItem('publishJob');
  if (pending) monitor(pending);
}
$('#logout').onclick = async () => {
  try {
    await api('/logout', { method: 'POST' });
  } catch {}
  dialog('manage').close();
  leaveStudio();
};
let searchRun = 0;
async function renderSearch() {
  const run = ++searchRun;
  const query = $<HTMLInputElement>('#search-query')
    .value.trim()
    .toLocaleLowerCase();
  const terms = query.split(/\s+/).filter(Boolean);
  let index: Hit[] = [];
  if (terms.length) {
    try {
      searchIndex ??= fetch(data.search).then(response => {
        if (!response.ok) throw new Error('Search unavailable');
        return response.json();
      });
      index = await searchIndex!;
    } catch {
      searchIndex = undefined;
      if (run === searchRun) {
        $('#search-results').replaceChildren();
        $('#search-status').textContent = t('failed');
      }
      return;
    }
    if (run !== searchRun) return;
  }
  const hits = terms.length
    ? index.filter((p) =>
        terms.every((term) =>
          `${p.title} ${p.text}`.toLocaleLowerCase().includes(term),
        ),
      )
    : [];
  $('#search-status').textContent = query
    ? language === 'en'
      ? `${hits.length} result(s)`
      : `找到 ${hits.length} 条内容`
    : '';
  $('#search-results').replaceChildren();
  for (const hit of hits) {
    const a = document.createElement('a');
    a.href = contentUrl(hit.href);
    a.className = 'search-hit';
    const meta = document.createElement('small');
    meta.textContent = t(hit.type === 'moments' ? 'moments' : 'content');
    const title = document.createElement('span');
    title.textContent = hit.title;
    a.append(meta, title);
    a.onclick = () => dialog('search').close();
    $('#search-results').append(a);
  }
}
$('#search-query').addEventListener('input', renderSearch);
const jumpToRecord = setupFeed(() => {
  document.querySelectorAll<HTMLElement>('.owner-only').forEach(e => e.hidden = !authorized);
  translate();
});
const slider = document.querySelector<HTMLInputElement>('#timeline-slider');
const points = JSON.parse(slider?.dataset.targets || '[]') as {
  id: string;
  month: string;
  date: string;
}[];
const monthLinks = [
  ...document.querySelectorAll<HTMLAnchorElement>('[data-month]'),
];
let dragging = false;
let selectedRecord = 0;
function alignTimeline() {
  const rail = document.querySelector<HTMLElement>('.timeline-inner');
  if (!rail || !monthLinks.length || !points.length) return;
  const bounds = rail.getBoundingClientRect();
  const active = monthLinks.findIndex(
    (link) => link.dataset.month === points[selectedRecord]?.month,
  );
  if (active < 0 || !bounds.height) return;
  const dateCenter = (id: string) => {
    const record = document.getElementById(id);
    const date = record?.querySelector('time') || record;
    const rect = date?.getBoundingClientRect();
    return rect ? rect.top + rect.height / 2 - bounds.top : 0;
  };
  const desired = monthLinks.map((link) =>
    dateCenter(
      points.find((point) => point.month === link.dataset.month)?.id || '',
    ),
  );
  const large = innerWidth <= 760 ? 72 : 84;
  const positions = timelinePositions(
    desired,
    active,
    dateCenter(points[selectedRecord].id),
    bounds.height,
    large,
  );
  monthLinks.forEach((link, index) => {
    link.style.top = `${positions[index]}px`;
    const half = (index === active ? large : 44) / 2;
    link.hidden =
      positions[index] < half || positions[index] > bounds.height - half;
  });
  rail.style.setProperty('--dot-y', `${positions[active]}px`);
}

function selectPoint(index: number, scroll = false) {
  const point = points[index];
  if (!point) return;
  selectedRecord = index;
  monthLinks.forEach((link) => {
    const active = link.dataset.month === point.month;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'date');
    else link.removeAttribute('aria-current');
  });
  if (slider) {
    slider.value = String(index);
    slider.setAttribute(
      'aria-valuetext',
      new Date(point.date).toLocaleString(
        language === 'en' ? 'en-GB' : 'zh-CN',
        { timeZone: 'Asia/Shanghai' },
      ),
    );
  }
  const out = document.querySelector('#timeline-output');
  if (out) out.textContent = point.month;
  if (scroll) jumpToRecord?.(point.id);
  if (scroll)
    document
      .getElementById(point.id)
      ?.scrollIntoView({ behavior: 'auto', block: 'start' });
  alignTimeline();
}
slider?.addEventListener('input', () => {
  dragging = true;
  selectPoint(Math.min(points.length - 1, Number(slider.value)), true);
});
slider?.addEventListener('change', () => {
  selectPoint(Math.min(points.length - 1, Number(slider.value)), true);
  dragging = false;
});
monthLinks.forEach((l) =>
  l.addEventListener('click', () => {
    const i = points.findIndex((p) => p.month === l.dataset.month);
    if (i >= 0) selectPoint(i);
  }),
);
if (points.length) {
  selectPoint(0);
  const records = document.getElementsByClassName('moment');
  let scrollFrame = 0;
  const syncTimeline = () => {
    scrollFrame = 0;
    if (dragging) return;
    const line = Math.min(100, innerHeight * 0.16);
    const tops = Array.from(records,
      (record) =>
        (record.querySelector('time') || record).getBoundingClientRect().top,
    );
    const current = records[activeRecord(tops, line)];
    if (current) {
      const index = points.findIndex((point) => point.id === current.id);
      if (index >= 0 && index !== selectedRecord) return selectPoint(index);
    }
    alignTimeline();
  };
  const scheduleTimeline = () => {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(syncTimeline);
  };
  addEventListener('scroll', scheduleTimeline, { passive: true });
  addEventListener('resize', scheduleTimeline);
  const sizeObserver = new ResizeObserver(scheduleTimeline);
  document
    .querySelectorAll('.moments-feed, .timeline-inner')
    .forEach((element) => sizeObserver.observe(element));
  document
    .querySelectorAll('.moments-feed img')
    .forEach((image) => image.addEventListener('load', scheduleTimeline));
  scheduleTimeline();
} else monthLinks[0]?.classList.add('active');
let photoGroup: HTMLAnchorElement[] = [];
let photoIndex = 0;
let photoRequest = 0;
let photoTrigger: HTMLAnchorElement | undefined;
dialog('photo-viewer').addEventListener('close', () => {
  if (dialog('photo-viewer').open) return;
  photoRequest++;
  $('.photo-stage').replaceChildren();
  photoTrigger?.focus({ preventScroll: true });
  photoTrigger = undefined;
});
function showPhoto() {
  const a = photoGroup[photoIndex];
  if (!a) return;
  const request = ++photoRequest;
  const stage = $('.photo-stage');
  stage.textContent = t('loadingPhoto');
  const image = new Image();
  image.alt = a.querySelector('img')?.alt || t('viewPhoto') + ' ' + (photoIndex + 1);
  image.className = 'photo-full';
  image.src = a.href;
  image.decode().then(
    () => {
      if (request === photoRequest) stage.replaceChildren(image);
    },
    () => {
      if (request === photoRequest) stage.textContent = t('failedPhoto');
    },
  );
  $('#photo-count').textContent = `${photoIndex + 1} / ${photoGroup.length}`;
  $<HTMLButtonElement>('#photo-prev').disabled = photoGroup.length < 2;
  $<HTMLButtonElement>('#photo-next').disabled = photoGroup.length < 2;
}
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>('[data-photo]');
  if (!a) return;
  e.preventDefault();
  photoGroup = [...a.parentElement!.querySelectorAll<HTMLAnchorElement>('[data-photo]')];
  photoTrigger = a;
  photoIndex = photoGroup.indexOf(a);
  showPhoto();
  open('photo-viewer');
});
$('#photo-prev').onclick = () => {
  photoIndex = (photoIndex - 1 + photoGroup.length) % photoGroup.length;
  showPhoto();
};
$('#photo-next').onclick = () => {
  photoIndex = (photoIndex + 1) % photoGroup.length;
  showPhoto();
};
dialog('photo-viewer').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') $('#photo-prev').click();
  if (e.key === 'ArrowRight') $('#photo-next').click();
});
const form = $<HTMLFormElement>('#compose-form');
const field = (name: string) =>
  form.elements.namedItem(name) as HTMLInputElement;
function localDate(iso?: string) {
  const d = iso ? new Date(iso) : new Date();
  return new Date(d.valueOf() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
function resetPhotos() {
  photos.forEach((p) => {
    if (p.url.startsWith('blob:')) URL.revokeObjectURL(p.url);
  });
  photos = [];
  if (travelCover?.url.startsWith('blob:')) URL.revokeObjectURL(travelCover.url);
  travelCover = null;
  clearEssayCover();
  if (video?.url.startsWith('blob:')) URL.revokeObjectURL(video.url);
  video = null;
}
function compose(
  kind: Entry['kind'],
  entry?: Entry,
  category?: string,
  sha = '',
) {
  if (!authorized) {
    login();
    return;
  }
  if (dirty && !confirm(t('unsaved'))) return;
  form.reset();
  resetPhotos();
  activeDraft = '';
  field('kind').value = kind;
  field('visibility').value = 'public';
  field('visibility').disabled = !!entry?.id;
  field('privateVersion').value = '';
  field('id').value = entry?.id || '';
  field('sha').value = sha;
  field('date').value = localDate(entry?.date);
  $<HTMLInputElement>('[name="destination-search"]').value = destinationLabel(
    entry?.destination || '',
  );
  field('destination').value = entry?.destination || '';
  const existing = entry?.cover ? { path: entry.cover, url: publicUrl(entry.cover) } : null;
  if (entry?.category === 'life') essayCover = existing;
  else travelCover = existing;
  for (const key of ['coverShape','coverX','coverY','coverZoom'] as const)
    if (entry?.[key] != null) field(key).value = String(entry[key]);
  field('coverOpacity').value = String(entry?.coverOpacity ?? 26);
  for (const k of [
    'body',
    'title',
    'description',
    'category',
    'place',
    'destination',
    'travelDate',
    'layout',
    'aspect',
  ]) {
    if (entry && (entry as any)[k] != null) field(k).value = (entry as any)[k];
  }
  field('tags').value = entry?.tags?.join(', ') || '';
  if (category) field('category').value = category;
  travelStep = category === 'travel' || entry?.category === 'travel' ? 1 : 3;
  document
    .querySelectorAll<HTMLElement>('.article-fields')
    .forEach((el) => (el.hidden = kind !== 'posts'));
  field('title').required = kind === 'posts';
  const bodyLabel = $('#body-label');
  bodyLabel.dataset.i18n = kind === 'posts' ? 'bodyOptional' : 'body';
  bodyLabel.textContent = t(bodyLabel.dataset.i18n);
  $('#compose-title').textContent = t(
    kind === 'posts' ? 'writeArticle' : 'writeMoment',
  );
  photos = (entry?.images || []).map((path) => ({
    path,
    url: publicUrl(path),
  }));
  renderPhotos();
  video = entry?.video
    ? { path: entry.video, url: publicUrl(entry.video) }
    : null;
  renderVideo();
  dirty = false;
  configureJournal(true);
  renderPhotos();
  open('composer');
  refreshVisualEditor();
  if (dialog('composer').classList.contains('journal-mode'))
    requestAnimationFrame(() => {
      growJournalBody();
      field('title').focus();
    });
}
form.addEventListener('input', () => (dirty = true));
$<HTMLInputElement>('[name="destination-search"]').addEventListener(
  'input',
  (event) => {
    const input = event.currentTarget as HTMLInputElement;
    const code = destinationCode(input.value);
    field('destination').value = code;
    input.setCustomValidity(
      input.value.trim() && !code ? t('invalidTravelDestination') : '',
    );
  },
);
function journalDate() {
  const value = new Date(field('date').value);
  $('#journal-date').textContent = Number.isNaN(value.valueOf())
    ? ''
    : new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'zh-CN', {
        month: 'long',
        day: 'numeric',
        weekday: 'short',
      }).format(value);
}
function growJournalBody() {
  if (!dialog('composer').classList.contains('journal-mode')) return;
  const body = field('body') as unknown as HTMLTextAreaElement;
  body.style.height = 'auto';
  body.style.height = `${Math.max(420, body.scrollHeight)}px`;
}
const travelChoices = [
  ...Object.entries(destinations.countries).map(([code, name]) => ({ code, name, flag: code })),
  ...Object.entries(destinations.provinces).map(([code, province]) => ({ code, name: province.name, flag: province.glyph })),
];
function renderTravelCountries() {
  const list = $('#travel-country-options');
  const filter = $<HTMLInputElement>('#travel-country-filter').value.trim().toLocaleLowerCase();
  list.replaceChildren();
  for (const choice of travelChoices.filter(({ code, name }) => `${name} ${code}`.toLocaleLowerCase().includes(filter))) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'travel-country-choice';
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', String(field('destination').value === choice.code));
    button.innerHTML = `<span aria-hidden="true"></span><span></span>`;
    if (/^[A-Z]{2}$/.test(choice.code)) {
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.src = ['JP', 'SG', 'MY'].includes(choice.code)
        ? `${import.meta.env.BASE_URL.replace(/\/$/, '')}/flags/${choice.code.toLowerCase()}.svg`
        : `https://flagcdn.com/${choice.code.toLowerCase()}.svg`;
      img.alt = '';
      button.children[0].append(img);
    } else button.children[0].textContent = choice.flag;
    button.children[1].textContent = choice.name;
    button.title = `${choice.name} · 双击确定`;
    button.addEventListener('dblclick', () => selectTravelCountry(choice.code));
    button.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); selectTravelCountry(choice.code); }
    });
    list.append(button);
  }
  $('#travel-country-selected').textContent = field('destination').value
    ? `已选择：${destinationLabel(field('destination').value)}` : '尚未选择';
}
function selectTravelCountry(code: string) {
  field('destination').value = code;
  $<HTMLInputElement>('[name="destination-search"]').value = destinationLabel(code);
  dirty = true;
  renderTravelCountries();
}
const essayPanel = $<HTMLDetailsElement>('#essay-cover');
const previewCover = $<HTMLImageElement>('#essay-preview');
const library = $('#essay-images');
const isEssay = () => field('kind').value === 'posts' && field('category').value === 'life';
let essayCover: Photo | null = null;
let coverPending = false;
let coverRevision = 0;
function hideLibrary(){
  library.hidden=true;
  $('#essay-library').setAttribute('aria-expanded','false');
}
function clearEssayCover(){
  coverRevision++;
  coverPending=false;
  if (essayCover?.url.startsWith('blob:')) URL.revokeObjectURL(essayCover.url);
  essayCover=null;
  previewCover.removeAttribute('src');
  essayPanel.open=false;
  hideLibrary();
}
function restoreCover(upload: Photo){
  const restored = {...upload,url:`data:${upload.mime};base64,${upload.data}`};
  if(isEssay()){
    essayCover=restored;
    showEssayCover();
  }else{
    travelCover=restored;
    renderTravelCover();
  }
}
function frameCover(){
  const ratio=coverRatio(field('coverShape').value,previewCover.naturalWidth,previewCover.naturalHeight);
  previewCover.parentElement!.style.aspectRatio=String(ratio);
  previewCover.style.cssText=cropStyle(Number(field('coverX').value),Number(field('coverY').value),Number(field('coverZoom').value));
}
function showEssayCover(){
  $('#essay-state').textContent=coverPending?'处理中…':essayCover?'已选择 · 调整或替换':language === 'en' ? 'Default landscape' : '默认使用随笔风景图';
  $('#essay-crop').hidden=!essayCover;
  $('#essay-remove').hidden=!essayCover;
  if(essayCover && previewCover.getAttribute('src')!==essayCover.url)previewCover.src=essayCover.url;
  frameCover();
}
function chooseEssayCover(next:Photo|null){
  clearEssayCover();
  essayPanel.open=true;
  essayCover=next;
  field('coverX').value=field('coverY').value='50';
  field('coverZoom').value='100';
  field('coverShape').value='auto';
  dirty=true;
  showEssayCover();
}
previewCover.onload=frameCover;
$('#essay-crop').addEventListener('input',frameCover);
$('#essay-remove').onclick=()=>chooseEssayCover(null);
$<HTMLInputElement>('#essay-file').onchange=async event=>{
  const input=event.currentTarget as HTMLInputElement;
  const file=input.files?.[0];
  if(!file)return;
  input.value='';
  const revision=++coverRevision;
  coverPending=true;
  showEssayCover();
  try{
    const next=await photoFromFile(file);
    if(revision!==coverRevision){URL.revokeObjectURL(next.url);return;}
    chooseEssayCover(next);
  }catch(error){
    if(revision===coverRevision){coverPending=false;showEssayCover();errorFeedback(error);}
  }
};
$('#essay-library').onclick=async()=>{
  if(!library.hidden){hideLibrary();return;}
  library.hidden=false;
  $('#essay-library').setAttribute('aria-expanded','true');
  if(library.childElementCount)return;
  library.textContent='正在加载…';
  try{
    const response=await fetch(publicUrl('cover-library.json'));
    if(!response.ok)throw new Error('无法加载图库');
    const entries:{path:string;thumb:string;preview:string}[]=await response.json();
    library.replaceChildren();
    for(const {path,thumb,preview} of entries){
      const button=document.createElement('button');
      button.type='button';
      const image=new Image();
      image.alt='选择图库照片 '+(library.childElementCount+1);
      image.loading='lazy';
      image.src=thumb;
      button.append(image);
      button.onclick=()=>chooseEssayCover({path,url:preview});
      library.append(button);
    }
    if(!entries.length)library.textContent='图库暂无照片，请上传封面。';
  }catch(error){hideLibrary();errorFeedback(error);}
};
function renderTravelCover() {
  const preview = $('#travel-cover-preview');
  preview.replaceChildren();
  if (travelCover) {
    const image = document.createElement('img');
    image.src = travelCover.url;
    image.alt = '游记背景预览';
    preview.append(image);
  } else preview.textContent = '无背景照片';
  preview.style.setProperty('--cover-preview-opacity', String(Number(field('coverOpacity').value) / 100));
  $('#travel-cover-opacity-value').textContent = `${field('coverOpacity').value}%`;
}
function showTravelStep() {
  const composer = dialog('composer');
  composer.dataset.travelStep = String(travelStep);
  if (travelStep === 2) $<HTMLInputElement>('#travel-wizard-date').value = field('date').value;
  $('#travel-wizard').querySelectorAll<HTMLElement>('[data-step-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.stepPanel !== String(travelStep);
  });
  $('[data-travel-progress]').textContent = `步骤 ${travelStep} / 3`;
  $<HTMLButtonElement>('#travel-step-back').hidden = travelStep === 1;
  $<HTMLButtonElement>('#travel-step-next').hidden = travelStep === 3;
  if (travelStep === 3) requestAnimationFrame(() => field('title').focus());
}
$<HTMLInputElement>('#travel-country-filter').addEventListener('input', renderTravelCountries);
$('#travel-step-back').addEventListener('click', () => { travelStep--; showTravelStep(); });
$('#travel-step-next').addEventListener('click', () => {
  if (travelStep === 1 && !field('destination').value) {
    feedback(t('failed'), '请双击选择国家或省份。');
    return;
  }
  if (travelStep === 2 && !$<HTMLInputElement>('#travel-wizard-date').value) {
    $<HTMLInputElement>('#travel-wizard-date').reportValidity();
    return;
  }
  travelStep = Math.min(3, travelStep + 1);
  showTravelStep();
});
$<HTMLInputElement>('#travel-wizard-date').addEventListener('input', (event) => {
  field('date').value = (event.currentTarget as HTMLInputElement).value;
  dirty = true;
});
$<HTMLInputElement>('#travel-cover-input').addEventListener('change', async (event) => {
  const input = event.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const next = await photoFromFile(file);
    if (travelCover?.url.startsWith('blob:')) URL.revokeObjectURL(travelCover.url);
    travelCover = next;
    dirty = true;
    renderTravelCover();
  } catch (error) { errorFeedback(error); }
  input.value = '';
});
$('#travel-cover-none').addEventListener('click', () => {
  if (travelCover?.url.startsWith('blob:')) URL.revokeObjectURL(travelCover.url);
  travelCover = null;
  dirty = true;
  renderTravelCover();
});
field('coverOpacity').addEventListener('input', () => { dirty = true; renderTravelCover(); });
function configureJournal(reset = false) {
  const journal =
    field('kind').value === 'posts' &&
    ['life', 'research', 'travel'].includes(field('category').value);
  const travel = field('kind').value === 'posts' && field('category').value === 'travel';
  const composer = dialog('composer');
  composer
    .querySelectorAll<HTMLElement>('.travel-destination-setting')
    .forEach((el) => {
      el.hidden = true;
    });
  $<HTMLInputElement>('[name="destination-search"]').required = false;
  essayPanel.hidden = !isEssay();
  if (isEssay()) showEssayCover();
  composer.classList.toggle('journal-mode', journal);
  composer.classList.toggle('travel-wizard-mode', travel);
  $('#travel-wizard').hidden = !travel;
  $<HTMLInputElement>('#travel-wizard-date').disabled = !travel;
  if (travel) {
    if (reset) travelStep = 1;
    renderTravelCountries();
    renderTravelCover();
    showTravelStep();
  }
  if (!reset) renderPhotos();
  if (!reset) refreshVisualEditor();
  if (reset) {
    composer.classList.remove('journal-settings-open');
    $('#journal-format').hidden = true;
    $('#journal-stickers').hidden = true;
    $('#journal-format-toggle').setAttribute('aria-expanded', 'false');
    $('#journal-sticker-toggle').setAttribute('aria-expanded', 'false');
    $('#journal-settings-toggle').setAttribute('aria-expanded', 'false');
  }
  field('body').dataset.placeholder = journal
    ? 'journalStart'
    : 'bodyPlaceholder';
  field('body').placeholder = t(journal ? 'journalStart' : 'bodyPlaceholder');
  if (!journal) field('body').style.removeProperty('height');
  const label =
    field('visibility').value === 'private' ? 'savePrivate' : 'publish';
  $('#journal-publish').dataset.i18n = label;
  $('#journal-publish').textContent = t(label);
  journalDate();
  requestAnimationFrame(growJournalBody);
}
async function refreshVisualEditor() {
  const generation = ++visualEditorGeneration;
  visualEditor?.destroy();
  visualEditor = null;
  const host = $('#journal-visual-editor');
  host.replaceChildren();
  const journal = dialog('composer').classList.contains('journal-mode');
  host.hidden = !journal;
  if (!journal) return;
  journalUsedPhotos = new Set(photos.map((_, index) => index));
  const { createJournalEditor } = await import('./journal-editor');
  if (generation !== visualEditorGeneration || host.hidden) return;
  visualEditor = createJournalEditor(
    host,
    field('body').value,
    () => photos,
    (markdown, used) => {
      journalUsedPhotos = used;
      field('body').value = markdown;
      field('body').dispatchEvent(new Event('input', { bubbles: true }));
    },
  );
}
$('#journal-save').onclick = () => $('#save-draft').click();
$('#journal-preview').onclick = () => $('#preview-button').click();
$('#journal-publish').onclick = () => form.requestSubmit();
$('#journal-format-toggle').onclick = () => {
  const bar = $('#journal-format');
  bar.hidden = !bar.hidden;
  $('#journal-format-toggle').setAttribute(
    'aria-expanded',
    String(!bar.hidden),
  );
};
$('#journal-sticker-toggle').onclick = () => {
  const panel = $('#journal-stickers');
  panel.hidden = !panel.hidden;
  $('#journal-sticker-toggle').setAttribute(
    'aria-expanded',
    String(!panel.hidden),
  );
};
document
  .querySelectorAll<HTMLButtonElement>('[data-sticker]')
  .forEach((button) => {
    button.onmousedown = (event) => event.preventDefault();
    button.onclick = () => {
      if (visualEditor) {
        visualEditor.insertText(button.dataset.sticker || '');
        return;
      }
      const body = field('body') as unknown as HTMLTextAreaElement;
      const start = body.selectionStart;
      body.setRangeText(
        button.dataset.sticker || '',
        start,
        body.selectionEnd,
        'end',
      );
      body.dispatchEvent(new Event('input', { bubbles: true }));
      body.focus();
      growJournalBody();
    };
  });
$('#journal-settings-toggle').onclick = () => {
  const expanded = dialog('composer').classList.toggle('journal-settings-open');
  $('#journal-settings-toggle').setAttribute('aria-expanded', String(expanded));
};
document
  .querySelectorAll<HTMLElement>('[data-journal-trigger]')
  .forEach((button) => {
    button.onclick = () => {
      imageInsertionPoint = (field('body') as unknown as HTMLTextAreaElement)
        .selectionStart;
      $('#' + button.dataset.journalTrigger).click();
    };
  });
document
  .querySelectorAll<HTMLElement>('[data-journal-format]')
  .forEach((button) => {
    button.onmousedown = (event) => event.preventDefault();
    button.onclick = () => {
      if (visualEditor) {
        visualEditor.format(button.dataset.journalFormat || '');
        return;
      }
      const body = field('body') as unknown as HTMLTextAreaElement;
      const begin = body.selectionStart,
        end = body.selectionEnd,
        selected = body.value.slice(begin, end);
      const pairs: Record<string, [string, string]> = {
        heading: ['## ', ''],
        bold: ['**', '**'],
        italic: ['*', '*'],
        quote: ['> ', ''],
        list: ['- ', ''],
      };
      const [before, after] = pairs[button.dataset.journalFormat!] || ['', ''];
      const prefix =
        ['heading', 'quote', 'list'].includes(button.dataset.journalFormat!) &&
        begin > 0 &&
        body.value[begin - 1] !== '\n'
          ? '\n'
          : '';
      body.setRangeText(prefix + before + selected + after, begin, end, 'end');
      body.focus();
      body.setSelectionRange(
        begin + prefix.length + before.length,
        begin + prefix.length + before.length + selected.length,
      );
      dirty = true;
      growJournalBody();
    };
  });
form.addEventListener('input', (event) => {
  const name = (event.target as HTMLInputElement).name;
  if (name === 'body') growJournalBody();
  if (name === 'date') journalDate();
});
field('category').addEventListener('change', () => {
  travelStep = field('category').value === 'travel' ? 1 : 3;
  configureJournal();
});
field('visibility').addEventListener('change', () => configureJournal());

async function editEntry(kind: Entry['kind'], id: string) {
  try {
    const result = await api(
      `/content?kind=${kind}&id=${encodeURIComponent(id)}`,
    );
    compose(kind, { ...result.record, id, kind }, undefined, result.sha);
  } catch (e) {
    errorFeedback(e);
  }
}
const inlinePhotoWidths = [25, 50, 75, 100] as const;
let imageInsertionPoint = 0;
function photoReference(photo: Photo, index: number) {
  return photo.path || `upload:${index}`;
}
function inlineGalleryBlocks(body: string) {
  return [...body.matchAll(/```gallery\s*\n([\s\S]*?)\n```/g)].flatMap(
    (match) => {
      try {
        const group = JSON.parse(match[1]);
        return Array.isArray(group.images)
          ? [{ match, group: group as { images: string[]; width?: number } }]
          : [];
      } catch {
        return [];
      }
    },
  );
}
function inlinePhotoWidth(reference: string) {
  const block = inlineGalleryBlocks(field('body').value).find(
    ({ group }) => group.images.length === 1 && group.images[0] === reference,
  );
  return inlinePhotoWidths.includes(block?.group.width as any)
    ? block!.group.width!
    : 100;
}
function insertPhoto(photo: Photo, index: number, at = imageInsertionPoint) {
  const body = field('body') as unknown as HTMLTextAreaElement;
  const reference = photoReference(photo, index);
  const existing = inlineGalleryBlocks(body.value).find(({ group }) =>
    group.images.includes(reference),
  );
  const width =
    existing?.group.images.length === 1 ? inlinePhotoWidth(reference) : 100;
  if (existing) {
    const length = body.value.length;
    removeInlinePhoto(reference, -1);
    if (existing.match.index! < at) at -= length - body.value.length;
  }
  const snippet = `\n\n\`\`\`gallery\n${JSON.stringify({ images: [reference], width })}\n\`\`\`\n\n`;
  body.setRangeText(snippet, at, at, 'end');
  imageInsertionPoint = at + snippet.length;
  body.dispatchEvent(new Event('input', { bubbles: true }));
  body.focus();
}
function resizeInlinePhoto(reference: string, width: number) {
  const body = field('body') as unknown as HTMLTextAreaElement;
  const block = inlineGalleryBlocks(body.value).find(
    ({ group }) => group.images.length === 1 && group.images[0] === reference,
  );
  if (!block) {
    feedback(t('failed'), t('insertPhotoHere'));
    return;
  }
  block.group.width = width;
  const start = block.match.index!;
  body.setRangeText(
    `\`\`\`gallery\n${JSON.stringify(block.group)}\n\`\`\``,
    start,
    start + block.match[0].length,
    'preserve',
  );
  body.dispatchEvent(new Event('input', { bubbles: true }));
}
function removeInlinePhoto(reference: string, removedIndex: number) {
  const body = field('body') as unknown as HTMLTextAreaElement;
  let value = body.value;
  for (const { match, group } of inlineGalleryBlocks(value).reverse()) {
    if (!group.images.includes(reference)) continue;
    if (group.images.length === 1) {
      value =
        value.slice(0, match.index) +
        value.slice(match.index! + match[0].length);
    } else {
      group.images = group.images.filter((src) => src !== reference);
      value =
        value.slice(0, match.index) +
        `\`\`\`gallery\n${JSON.stringify(group)}\n\`\`\`` +
        value.slice(match.index! + match[0].length);
    }
  }
  value = value.replace(/upload:(\d+)/g, (full, index) =>
    Number(index) > removedIndex ? `upload:${Number(index) - 1}` : full,
  );
  body.value = value;
  body.dispatchEvent(new Event('input', { bubbles: true }));
}
function renderPhotos() {
  const area = $('#photo-editor');
  area.replaceChildren();
  photos.forEach((p, i) => {
    const item = document.createElement('div');
    const img = document.createElement('img');
    img.src = p.url;
    img.alt = `${i + 1}`;
    const tools = document.createElement('div');
    tools.className = 'photo-tools';
    if (dialog('composer').classList.contains('journal-mode')) {
      const reference = photoReference(p, i);
      const insert = document.createElement('button');
      insert.type = 'button';
      insert.textContent = t('insertPhotoHere');
      insert.onmousedown = (event) => event.preventDefault();
      insert.onclick = () => {
        const body = field('body') as unknown as HTMLTextAreaElement;
        insertPhoto(p, i, body.selectionStart);
        renderPhotos();
      };
      const size = document.createElement('select');
      size.setAttribute('aria-label', t('photoSize'));
      for (const width of inlinePhotoWidths) {
        const option = document.createElement('option');
        option.value = String(width);
        option.textContent = `${width}%`;
        size.append(option);
      }
      size.value = String(inlinePhotoWidth(reference));
      size.onchange = () => {
        if (
          !inlineGalleryBlocks(field('body').value).some(({ group }) =>
            group.images.includes(reference),
          )
        ) {
          const body = field('body') as unknown as HTMLTextAreaElement;
          insertPhoto(p, i, body.selectionStart);
        }
        resizeInlinePhoto(reference, Number(size.value));
        dirty = true;
      };
      tools.append(insert, size);
    }
    for (const [key, run] of [
      [
        'moveUp',
        () => {
          if (i > 0) [photos[i - 1], photos[i]] = [photos[i], photos[i - 1]];
        },
      ],
      [
        'moveDown',
        () => {
          if (i < photos.length - 1)
            [photos[i], photos[i + 1]] = [photos[i + 1], photos[i]];
        },
      ],
      [
        'delete',
        () => {
          photos.splice(i, 1);
          removeInlinePhoto(photoReference(p, i), i);
          if (p.url.startsWith('blob:')) URL.revokeObjectURL(p.url);
        },
      ],
    ] as const) {
      if (
        dialog('composer').classList.contains('journal-mode') &&
        (key === 'moveUp' || key === 'moveDown')
      )
        continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = t(key);
      b.disabled =
        (key === 'moveUp' && i === 0) ||
        (key === 'moveDown' && i === photos.length - 1);
      b.onclick = () => {
        run();
        dirty = true;
        renderPhotos();
      };
      tools.append(b);
    }
    item.append(img, tools);
    area.append(item);
  });
}
function renderVideo() {
  const area = $('#video-editor');
  area.replaceChildren();
  if (!video) return;
  const player = document.createElement('video');
  player.src = video.url;
  player.controls = true;
  player.playsInline = true;
  player.preload = 'none';
  player.className = 'entry-video';
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'text-button';
  remove.dataset.i18n = 'removeVideo';
  remove.textContent = t('removeVideo');
  remove.onclick = () => {
    if (video?.url.startsWith('blob:')) URL.revokeObjectURL(video.url);
    video = null;
    dirty = true;
    renderVideo();
  };
  area.append(player, remove);
}
$('#video-input').onchange = async (event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const mime =
      file.type ||
      (file.name.toLowerCase().endsWith('.mp4')
        ? 'video/mp4'
        : file.name.toLowerCase().endsWith('.webm')
          ? 'video/webm'
          : '');
    if (
      !['video/mp4', 'video/webm'].includes(mime) ||
      !file.size ||
      file.size > 10 * 1024 * 1024
    )
      throw new Error(t('invalidVideo'));
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(new Error(t('invalidVideo')));
      reader.readAsDataURL(file);
    });
    if (video?.url.startsWith('blob:')) URL.revokeObjectURL(video.url);
    video = { url: URL.createObjectURL(file), data, mime };
    dirty = true;
    renderVideo();
  } catch (error) {
    errorFeedback(error);
  }
  input.value = '';
};
async function photoFromFile(file: File): Promise<Photo> {
  if (
    !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(
      file.type,
    ) ||
    file.size > 8 * 1024 * 1024
  )
    throw new Error(t('invalidPhoto'));
  let blob: Blob = file;
  let mime = file.type;
  if (file.type !== 'image/gif') {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas
      .getContext('2d')!
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Image conversion failed'))),
        'image/webp',
        0.86,
      ),
    );
    bitmap.close();
    mime = blob.type;
  }
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let raw = '';
  for (let i = 0; i < buffer.length; i += 32768)
    raw += String.fromCharCode(...buffer.subarray(i, i + 32768));
  return { url: URL.createObjectURL(blob), data: btoa(raw), mime };
}
$<HTMLInputElement>('#photo-input').addEventListener('click', () => {
  imageInsertionPoint = (field('body') as unknown as HTMLTextAreaElement)
    .selectionStart;
});
$<HTMLInputElement>('#photo-input').onchange = async (e) => {
  const input = e.target as HTMLInputElement;
  const files = [...(input.files || [])];
  const firstIndex = photos.length;
  const insertionPoint = imageInsertionPoint;
  if (photos.length + files.length > 9) {
    feedback(t('failed'), t('limitPhotos'));
    input.value = '';
    return;
  }
  try {
    for (const f of files) photos.push(await photoFromFile(f));
    if (visualEditor) {
      for (let index = firstIndex; index < photos.length; index++)
        visualEditor.insertPhoto(photos[index]);
    } else if (dialog('composer').classList.contains('journal-mode')) {
      let at = insertionPoint;
      for (let index = firstIndex; index < photos.length; index++) {
        insertPhoto(photos[index], index, at);
        at = imageInsertionPoint;
      }
    }
    dirty = true;
    renderPhotos();
  } catch (e) {
    errorFeedback(e);
  }
  input.value = '';
};
function readRecord() {
  const cover = isEssay() ? essayCover : travelCover;
  const selected = photos
    .map((_, index) => index)
    .filter((index) => !visualEditor || journalUsedPhotos.has(index));
  const body = visualEditor
    ? field('body').value.replace(/upload:(\d+)/g, (full, value) => {
        const index = selected.indexOf(Number(value));
        return index >= 0 ? `upload:${index}` : full;
      })
    : field('body').value;
  return {
    kind: field('kind').value,
    visibility: field('visibility').value,
    privateVersion: field('privateVersion').value,
    id: field('id').value,
    expectedSha: field('sha').value,
    record: {
      body,
      video: video?.path || '',
      title: field('title').value.trim(),
      description: field('description').value.trim(),
      category: field('category').value,
      place: field('place').value.trim(),
      destination: destinationCode(field('destination').value),
      cover: cover?.path || '',
      ...(isEssay() ? {
        coverShape:field('coverShape').value,
        coverX:Number(field('coverX').value),
        coverY:Number(field('coverY').value),
        coverZoom:Number(field('coverZoom').value),
      } : {}),
      coverOpacity: Number(field('coverOpacity').value),
      date: new Date(field('date').value).toISOString(),
      travelDate: field('travelDate').value.trim(),
      tags: field('tags')
        .value.split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean),
      layout: field('layout').value,
      aspect: field('aspect').value,
      images: selected.map((index) => photos[index].path || null),
    },
    videoUpload: video?.data
      ? { data: video.data, mime: video.mime }
      : undefined,
    coverUpload: cover?.data
      ? { data: cover.data, mime: cover.mime }
      : undefined,
    uploads: selected
      .map((oldIndex, index) => {
        const p = photos[oldIndex];
        return p.data ? { index, data: p.data, mime: p.mime } : null;
      })
      .filter(Boolean),
  };
}
function validate() {
  if (JSON.stringify(readRecord()).length > 19 * 1024 * 1024)
    throw new Error(t('mediaLimit'));
  if (field('kind').value === 'posts' && !field('title').value.trim())
    throw new Error(t('needTitle'));
  if (field('kind').value === 'posts' && field('category').value === 'travel' && !field('destination').value)
    throw new Error('请选择国家或省份。');
  if (
    field('kind').value === 'moments' &&
    !field('body').value.trim() &&
    !photos.length &&
    !video
  )
    throw new Error(t('emptyInput'));
  if (field('layout').value === 'four' && photos.length !== 4)
    throw new Error(t('fourError'));
  if (field('layout').value === 'feature' && photos.length !== 3)
    throw new Error(t('featureError'));
}
function renderInlineGalleries(
  area: HTMLElement,
  photoUrls: string[],
  paths: (string | null)[],
) {
  const inline = new Set<number>();
  area.querySelectorAll('pre > code.language-gallery').forEach((code) => {
    try {
      const group = JSON.parse(code.textContent || '');
      if (
        !Array.isArray(group.images) ||
        !group.images.length ||
        group.images.length > 9
      )
        return;
      const indexes = group.images.map((reference: string) =>
        /^upload:\d+$/.test(reference)
          ? Number(reference.slice(7))
          : paths.indexOf(reference),
      );
      if (indexes.some((index: number) => index < 0 || !photoUrls[index]))
        return;
      const gallery = document.createElement('div');
      const width = inlinePhotoWidths.includes(group.width) ? group.width : 100;
      gallery.className = `gallery gallery-${['auto', 'four', 'feature'].includes(group.layout) ? group.layout : 'auto'} aspect-${['square', 'landscape', 'portrait', 'original'].includes(group.aspect) ? group.aspect : 'original'}${indexes.length === 1 ? ` gallery-single inline-photo-width-${width}` : ''}`;
      if (
        indexes.length === 1 &&
        Number.isInteger(group.size) &&
        group.size >= 80 &&
        group.size <= 900
      )
        gallery.style.setProperty('--inline-photo-size', `${group.size}px`);
      indexes.forEach((index: number) => {
        inline.add(index);
        const link = document.createElement('a');
        const image = document.createElement('img');
        image.src = photoUrls[index];
        image.alt = '';
        link.append(image);
        gallery.append(link);
      });
      code.parentElement?.replaceWith(gallery);
    } catch {
      /* Keep malformed gallery markup readable. */
    }
  });
  return inline;
}
async function renderMarkdown(source: string) {
  const [{ marked }, { default: purifier }] = await Promise.all([
    import('marked'), import('dompurify'),
  ]);
  return purifier.sanitize(marked.parse(source, { async: false }));
}
$('#preview-button').onclick = async () => {
  try {
    validate();
    const area = $('#preview-body');
    area.replaceChildren();
    if (field('kind').value === 'posts') {
      const h = document.createElement('h2');
      h.textContent = field('title').value;
      area.append(h);
    }
    const text = document.createElement('div');
    text.className = 'preview-text';
    text.innerHTML = await renderMarkdown(field('body').value);
    const inline = renderInlineGalleries(
      text,
      photos.map((p) => p.url),
      photos.map((p) => p.path || null),
    );
    area.append(text);
    const gallery = document.createElement('div');
    gallery.className = `gallery gallery-${field('layout').value} aspect-${field('aspect').value}${photos.length === 1 ? ' gallery-single' : ''}`;
    photos.forEach((p, index) => {
      if (inline.has(index) || (visualEditor && !journalUsedPhotos.has(index)))
        return;
      const a = document.createElement('a');
      const img = document.createElement('img');
      img.src = p.url;
      img.alt = '';
      a.append(img);
      gallery.append(a);
    });
    if (gallery.childElementCount) area.append(gallery);
    if (video) {
      const player = document.createElement('video');
      player.src = video.url;
      player.controls = true;
      player.playsInline = true;
      player.preload = 'none';
      player.className = 'entry-video';
      area.append(player);
    }
    open('preview');
  } catch (e) {
    errorFeedback(e);
  }
};
form.onsubmit = async (e) => {
  e.preventDefault();
  try {
    validate();
    if (isEssay() && field('visibility').value === 'public' && coverPending) {
      essayPanel.open = true;
      essayPanel.scrollIntoView({ block: 'center' });
      throw new Error('封面正在处理，请稍候。');
    }
    const payload = readRecord();
    feedback(t('publishing'), t('publishWait'), [], true);
    const isPrivate = field('visibility').value === 'private';
    // Keep the guest magazine illustrated without adding a step to text publishing.
    if (!isPrivate && isEssay() && !payload.record.cover && !payload.coverUpload)
      payload.record.cover = '/uploads/default-life.jpg';
    const result = await api(isPrivate ? '/private' : '/content', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    dirty = false;
    dialog('composer').close();
    if (activeDraft)
      await api(`/drafts/${activeDraft}`, { method: 'DELETE' }).catch(() => {});
    if (isPrivate) {
      await refreshPrivateFeed();
      feedback(t('success'), t('privateSaved'));
      return;
    }
    sessionStorage.setItem('publishJob', result.job);
    monitor(result.job);
  } catch (e) {
    errorFeedback(e);
  }
};
$('#save-draft').onclick = async () => {
  try {
    if (isEssay() && coverPending) throw new Error('封面正在处理，请稍候。');
    const payload = readRecord();
    if (JSON.stringify(payload).length > 19 * 1024 * 1024)
      throw new Error(t('mediaLimit'));
    feedback(t('saving'), '', [], true);
    const result = await api('/drafts', {
      method: 'POST',
      body: JSON.stringify({ ...payload, draftId: activeDraft || undefined }),
    });
    activeDraft = result.id;
    dirty = false;
    feedback(t('draftSaved'), t('draftHint'));
  } catch (e) {
    errorFeedback(e);
  }
};
let polling = 0;
async function monitor(id: string) {
  clearTimeout(polling);
  try {
    const job = await api(`/jobs/${encodeURIComponent(id)}`);
    if (job.status === 'success') {
      // The worker confirms the published build before notifying other tabs.
      try { localStorage.setItem(publicUrl('published'), String(Date.now())); } catch {}
      sessionStorage.removeItem('publishJob');
      if (studio && document.querySelector('.collection')) {
        dialog('feedback').addEventListener('close', () => location.reload(), { once: true });
      }
      feedback(t('success'), '', [
        {
          label: t('view'),
          run: () => location.assign(contentUrl(job.url || publicUrl(''))),
        },
      ]);
      return;
    }
    if (job.status === 'failure') {
      sessionStorage.removeItem('publishJob');
      feedback(t('deployFailed'), t('deployFailedHint'), [
        { label: t('retry'), run: () => monitor(id) },
        {
          label: t('view'),
          run: () =>
            window.open(job.diagnostics, '_blank', 'noopener,noreferrer'),
        },
      ]);
      return;
    }
    if (dialog('feedback').open)
      feedback(
        t('publishing'),
        t('publishWait'),
        [{ label: t('close'), run: () => dialog('feedback').close() }],
        true,
      );
    polling = window.setTimeout(() => monitor(id), 12000);
  } catch (e) {
    feedback(t('failed'), e instanceof Error ? e.message : String(e), [
      { label: t('retry'), run: () => monitor(id) },
    ]);
  }
}
async function trashEntry(kind: string, id: string) {
  if (!authorized || !confirm(t('deleteConfirm'))) return;
  try {
    feedback(t('saving'), '', [], true);
    const entry = await api(
      `/content?kind=${kind}&id=${encodeURIComponent(id)}`,
    );
    const result = await api('/trash', {
      method: 'POST',
      body: JSON.stringify({ kind, id, expectedSha: entry.sha }),
    });
    sessionStorage.setItem('publishJob', result.job);
    monitor(result.job);
  } catch (e) {
    errorFeedback(e);
  }
}
async function loadSite() {
  const result = await api('/site');
  managedSite = result.record;
  siteSha = result.sha;
}
async function saveSite(next: Site) {
  feedback(t('saving'), '', [], true);
  const result = await api('/site', {
    method: 'POST',
    body: JSON.stringify({ record: next, expectedSha: siteSha }),
  });
  sessionStorage.setItem('publishJob', result.job);
  managedSite = next;
  dialog('todos-editor').close();
  dialog('settings').close();
  monitor(result.job);
}
$('#settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target as HTMLFormElement;
  const values = new FormData(f);
  try {
    await saveSite({
      ...managedSite,
      name: String(values.get('name')).trim(),
      intro: String(values.get('intro')),
      about: String(values.get('about')),
    });
  } catch (e) {
    errorFeedback(e);
  }
});
function renderTodoEditor() {
  const area = $('#todo-editor-list');
  area.replaceChildren();
  managedSite.todos.forEach((todo, i) => {
    const row = document.createElement('div');
    row.className = 'todo-editor-row';
    const textField = (
      key: 'title' | 'description' | 'completedAt' | 'link',
      label: string,
    ) => {
      const l = document.createElement('label');
      l.textContent = label;
      const input = document.createElement('input');
      input.value = todo[key] || '';
      if (key === 'completedAt') input.type = 'date';
      input.oninput = () => (todo[key] = input.value);
      l.append(input);
      row.append(l);
    };
    textField('title', `${String(i + 1).padStart(2, '0')} · ${t('title')}`);
    const select = document.createElement('select');
    for (const value of ['wish', 'doing', 'done']) {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = t(value);
      o.selected = todo.status === value;
      select.append(o);
    }
    select.onchange = () => (todo.status = select.value);
    row.append(select);
    textField('description', t('summary'));
    textField(
      'completedAt',
      language === 'en' ? 'Completion date' : '完成日期',
    );
    textField('link', t('related'));
    const tools = document.createElement('div');
    tools.className = 'row-tools';
    for (const [label, run] of [
      [
        'moveUp',
        () => {
          if (i > 0)
            [managedSite.todos[i - 1], managedSite.todos[i]] = [
              managedSite.todos[i],
              managedSite.todos[i - 1],
            ];
        },
      ],
      [
        'moveDown',
        () => {
          if (i < managedSite.todos.length - 1)
            [managedSite.todos[i], managedSite.todos[i + 1]] = [
              managedSite.todos[i + 1],
              managedSite.todos[i],
            ];
        },
      ],
      ['delete', () => managedSite.todos.splice(i, 1)],
    ] as const) {
      const b = document.createElement('button');
      b.className = 'text-button';
      b.textContent = t(label);
      b.onclick = () => {
        run();
        renderTodoEditor();
      };
      tools.append(b);
    }
    row.append(tools);
    area.append(row);
  });
  $<HTMLButtonElement>('#add-todo').disabled = managedSite.todos.length >= 25;
}
$('#add-todo').onclick = () => {
  if (managedSite.todos.length < 25) {
    managedSite.todos.push({
      id: crypto.randomUUID(),
      title: '',
      status: 'wish',
    });
    renderTodoEditor();
  }
};
$('#save-todos').onclick = () => {
  if (managedSite.todos.some((x) => !x.title.trim())) {
    feedback(t('failed'), t('nameRequired'));
    return;
  }
  saveSite(managedSite).catch(errorFeedback);
};
async function managedList(type: 'drafts' | 'content' | 'trash') {
  try {
    const result = await api(`/${type}`);
    const area = $('#managed-list');
    area.replaceChildren();
    if (!result.items.length) {
      area.textContent = t('emptyList');
      return;
    }
    for (const item of result.items) {
      const row = document.createElement('div');
      row.className = 'managed-row';
      const title = document.createElement('span');
      title.textContent =
        item.title ||
        item.record?.title ||
        item.record?.body?.slice(0, 50) ||
        item.id;
      const action = document.createElement('button');
      action.className = 'text-button';
      action.textContent = t(type === 'trash' ? 'restore' : 'edit');
      action.onclick = async () => {
        try {
          if (type === 'drafts') {
            const draft = await api(`/drafts/${item.id}`);
            compose(
              draft.kind,
              {
                ...draft.record,
                images: [],
                kind: draft.kind,
                id: draft.idOriginal || '',
              },
              undefined,
              draft.expectedSha || '',
            );
            photos = draft.photos.map((p: Photo) => ({
              ...p,
              url: p.path
                ? publicUrl(p.path)
                : `data:${p.mime};base64,${p.data}`,
            }));
            if (draft.coverUpload) restoreCover(draft.coverUpload);
            renderPhotos();
            refreshVisualEditor();
            if (draft.videoUpload)
              video = {
                data: draft.videoUpload.data,
                mime: draft.videoUpload.mime,
                url: `data:${draft.videoUpload.mime};base64,${draft.videoUpload.data}`,
              };
            renderVideo();
            field('visibility').value = draft.visibility || 'public';
            field('privateVersion').value = draft.privateVersion || '';
            configureJournal();
            activeDraft = item.id;
          } else if (type === 'content') await editEntry('posts', item.id);
          else {
            const job = await api(`/trash/${item.id}/restore`, {
              method: 'POST',
            });
            if (job.private) {
              await refreshPrivateFeed();
              feedback(t('success'), t('privateSaved'));
            } else monitor(job.job);
          }
        } catch (e) {
          errorFeedback(e);
        }
      };
      row.append(title, action);
      area.append(row);
    }
  } catch (e) {
    errorFeedback(e);
  }
}
$('#drafts-button').onclick = () => managedList('drafts');
$('#content-button').onclick = () => managedList('content');
$('#trash-button').onclick = () => managedList('trash');
window.addEventListener('beforeunload', (e) => {
  if (dirty) {
    e.preventDefault();
  }
});
translate();
initAuth().catch(errorFeedback);
if (!studio && !location.pathname.endsWith('/auth/callback/')) {
  window.addEventListener('storage', (event) => {
    if (event.key === publicUrl('published') && event.newValue) location.reload();
  });
}
// A restored history entry can outlive the GitHub session of this tab.
window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  setOwner(false);
  initAuth().catch(errorFeedback);
});

$('#insert-gallery').onclick = () => {
  try {
    validate();
    if (!photos.length) throw new Error(t('limitPhotos'));
    const textarea = field('body') as unknown as HTMLTextAreaElement;
    const group = {
      layout: field('layout').value,
      aspect: field('aspect').value,
      images: photos.map((p, index) => p.path || `upload:${index}`),
    };
    const snippet = '\n\n```gallery\n' + JSON.stringify(group) + '\n```\n\n';
    textarea.setRangeText(
      snippet,
      textarea.selectionStart,
      textarea.selectionEnd,
      'end',
    );
    textarea.focus();
    dirty = true;
  } catch (e) {
    errorFeedback(e);
  }
};

type PrivateItem = {
  id: string;
  kind: Entry['kind'];
  title: string;
  date: string;
  version: string;
};
let permissionTarget: {
  kind: Entry['kind'];
  id: string;
  private: boolean;
  version?: string;
} | null = null;
function privateActions(item: PrivateItem) {
  const area = document.createElement('div');
  area.className = 'moment-actions';
  for (const [label, action] of [
    ['edit', () => editPrivate(item.kind, item.id)],
    [
      'permissions',
      () => showPermissions(item.kind, item.id, true, item.version),
    ],
    ['deleteArticle', () => deletePrivate(item)],
  ] as [string, () => void][]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'text-button';
    button.dataset.i18n = label;
    button.textContent = t(label);
    button.onclick = action;
    area.append(button);
  }
  return area;
}
async function loadPrivateList(area: HTMLElement, momentsOnly = false) {
  const result = await api('/private');
  area.replaceChildren();
  const items = (result.items as PrivateItem[]).filter(
    (item) => !momentsOnly || item.kind === 'moments',
  );
  if (!items.length) {
    if (!momentsOnly) area.textContent = t('emptyList');
    return;
  }
  const heading = document.createElement('h3');
  heading.dataset.i18n = 'privateRecords';
  heading.textContent = t('privateRecords');
  area.append(heading);
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'private-row';
    const title = document.createElement('button');
    title.type = 'button';
    title.className = 'text-button private-row-title';
    title.textContent = item.title;
    title.onclick = () => viewPrivate(item);
    row.append(title, privateActions(item));
    area.append(row);
  }
}
async function refreshPrivateFeed() {
  const area = document.querySelector<HTMLElement>('#private-feed');
  if (area && authorized) await loadPrivateList(area, true);
}
async function privateData(kind: Entry['kind'], id: string) {
  return api(`/private/item?kind=${kind}&id=${encodeURIComponent(id)}`);
}
async function editPrivate(kind: Entry['kind'], id: string) {
  try {
    const item = await privateData(kind, id);
    compose(kind, { ...item.record, images: [], id, kind });
    if (item.coverUpload) restoreCover(item.coverUpload);
    field('visibility').value = 'private';
    field('visibility').disabled = true;
    field('privateVersion').value = item.version;
    configureJournal();
    photos = item.record.images.map((path: string | null, index: number) => {
      const upload = item.uploads.find(
        (p: { index: number }) => p.index === index,
      );
      return upload
        ? { ...upload, url: `data:${upload.mime};base64,${upload.data}` }
        : { path, url: publicUrl(path!) };
    });
    if (item.videoUpload)
      video = {
        ...item.videoUpload,
        url: `data:${item.videoUpload.mime};base64,${item.videoUpload.data}`,
      };
    renderPhotos();
    renderVideo();
    refreshVisualEditor();
    dialog('private-viewer').close();
  } catch (error) {
    errorFeedback(error);
  }
}
async function viewPrivate(item: PrivateItem) {
  try {
    const value = await privateData(item.kind, item.id),
      area = $('#private-body');
    area.replaceChildren();
    const heading = document.createElement('h2');
    heading.textContent = value.record.title || t('privateVisibility');
    area.append(heading);
    const photoUrls = value.record.images.map(
      (path: string | null, index: number) => {
        const upload = value.uploads.find(
          (p: { index: number }) => p.index === index,
        );
        return upload
          ? `data:${upload.mime};base64,${upload.data}`
          : publicUrl(path!);
      },
    );
    const prose = document.createElement('div');
    prose.className = 'prose';
    prose.innerHTML = await renderMarkdown(value.record.body);
    const inline = renderInlineGalleries(prose, photoUrls, value.record.images);
    area.append(prose);
    const gallery = document.createElement('div');
    gallery.className = `gallery gallery-${value.record.layout} aspect-${value.record.aspect}${photoUrls.length === 1 ? ' gallery-single' : ''}`;
    photoUrls.forEach((src: string, index: number) => {
      if (inline.has(index)) return;
      const image = document.createElement('img');
      image.src = src;
      image.alt = '';
      gallery.append(image);
    });
    if (gallery.childElementCount) area.append(gallery);
    if (value.videoUpload || value.record.video) {
      const player = document.createElement('video');
      player.controls = true;
      player.playsInline = true;
      player.className = 'entry-video';
      player.src = value.videoUpload
        ? `data:${value.videoUpload.mime};base64,${value.videoUpload.data}`
        : publicUrl(value.record.video);
      area.append(player);
    }
    $('#private-actions').replaceChildren(
      privateActions({ ...item, version: value.version }),
    );
    open('private-viewer');
  } catch (error) {
    errorFeedback(error);
  }
}
async function deletePrivate(item: PrivateItem) {
  if (!confirm(t('deleteConfirm'))) return;
  try {
    await api('/private/trash', { method: 'POST', body: JSON.stringify(item) });
    dialog('private-viewer').close();
    await refreshPrivateFeed();
    await loadPrivateList($('#managed-list'));
    feedback(t('success'), '');
  } catch (error) {
    errorFeedback(error);
  }
}
function showPermissions(
  kind: Entry['kind'],
  id: string,
  isPrivate = false,
  version?: string,
) {
  if (!authorized) return;
  permissionTarget = { kind, id, private: isPrivate, version };
  $<HTMLSelectElement>('#visibility-choice').value = isPrivate
    ? 'private'
    : 'public';
  open('permissions');
}
$('#permission-form').onsubmit = async (event) => {
  event.preventDefault();
  if (!permissionTarget) return;
  const visibility = $<HTMLSelectElement>('#visibility-choice').value;
  if ((visibility === 'private') === permissionTarget.private) {
    dialog('permissions').close();
    return;
  }
  try {
    const target = permissionTarget;
    const entry = target.private
      ? null
      : await api(
          `/content?kind=${target.kind}&id=${encodeURIComponent(target.id)}`,
        );
    const result = await api('/visibility', {
      method: 'POST',
      body: JSON.stringify({
        kind: target.kind,
        id: target.id,
        visibility,
        version: target.version,
        expectedSha: entry?.sha || '',
      }),
    });
    dialog('permissions').close();
    dialog('private-viewer').close();
    await refreshPrivateFeed();
    sessionStorage.setItem('publishJob', result.job);
    monitor(result.job);
  } catch (error) {
    errorFeedback(error);
  }
};
$('#private-button').onclick = () =>
  loadPrivateList($('#managed-list')).catch(errorFeedback);

$('#room-manager').onclick = () => editCollection();
document.querySelectorAll<HTMLButtonElement>('[data-collection]').forEach(button => {
  button.onclick = () => editCollection(button.dataset.collection, button.dataset.entry);
});
async function editCollection(kind?: string, id?: string) {
  if (!authorized) return;
  try {
    const { manageRoom } = await import('./room-manager');
    await manageRoom(api, photoFromFile, language === 'en', (job) => {
      sessionStorage.setItem('publishJob', job);
      dialog('manage').close();
      monitor(job);
    }, kind, id);
  } catch (error) { errorFeedback(error); }
};

document.querySelector('#guest-review')?.addEventListener('click', async () => {
  if (!authorized) return;
  const { review } = await import('./guestbook');
  review(document.querySelector<HTMLElement>('#guest-inbox')!, api, language === 'en');
});
