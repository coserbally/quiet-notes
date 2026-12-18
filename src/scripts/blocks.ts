import '../styles/blocks.css';

export function openDrawer(en: boolean) {
  const drawer = document.createElement('dialog');
  drawer.id = 'desk-drawer';
  drawer.setAttribute('aria-label', en ? 'Desk drawer' : '书桌抽屉');
  drawer.innerHTML = `
  <button class="close" aria-label="${en ? 'Close' : '关闭'}">×</button>
  <button id="handheld">
  <svg viewBox="-55 -37 110 74" aria-hidden="true">
<ellipse cy="28" rx="51" ry="6" fill="#271207" opacity=".58"/>
<rect x="-48" y="-26" width="96" height="56" rx="12" fill="#85482e"/>
<rect x="-48" y="-28" width="96" height="54" rx="12" fill="#efbc76" stroke="#613724" stroke-width="2"/>
<rect x="-24" y="-23" width="48" height="44" rx="6" fill="#312827"/>
<rect x="-19" y="-18" width="38" height="34" rx="2" fill="#46716b"/>
<path d="M-17 13V5H-8V-4H0V13ZM2 13V5H17V13Z" fill="#ffcb68"/>
<path d="M-43 0h16m-8 -8v16" stroke="#42332b" stroke-width="6"/>
<circle cx="32" cy="5" r="5" fill="#a33325"/><circle cx="40" cy="-6" r="5" fill="#a33325"/>
</svg>
  <span>${en ? 'Play Starfall' : '游戏机 · 星屑方块'}</span>
  </button>
  <div aria-hidden="true"></div>`;
  document.body.append(drawer);
  drawer.querySelector<HTMLButtonElement>('.close')!.onclick = () =>
    drawer.close();
  drawer.querySelector<HTMLButtonElement>('#handheld')!.onclick = () =>
    playBlocks(en);
  drawer.onkeydown = (e) => e.stopPropagation();
  drawer.onclose = () => drawer.remove();
  drawer.showModal();
}

function playBlocks(en: boolean) {
  const t = (cn: string, english: string) => (en ? english : cn);
  const dialog = document.createElement('dialog');
  dialog.id = 'blocks';
  dialog.setAttribute('aria-labelledby', 'blocks-title');
  dialog.innerHTML = `<div><strong id="blocks-title">${t('星屑方块', 'Starfall')}</strong><span></span><button aria-label="${t('关闭', 'Close')}">×</button></div>
<canvas width="270" height="450"></canvas>
<div><button>←</button><button>→</button><button>${t('旋转', 'Turn')}</button><button>↓</button><button>${t('落底', 'Drop')}</button></div>
<div><small>${t('填满一行消除，收集 ★ 加分', 'Fill rows to collect ★ for bonus points')}<br>${t('↑ 旋转 · 空格落底 · P 暂停', '↑ Turn · Space Drop · P Pause')}</small><button></button></div>`;
  document.body.append(dialog);
  const ctx = dialog.querySelector('canvas')!.getContext('2d')!;
  const score = dialog.querySelector('span')!;
  const buttons = dialog.querySelectorAll('button');
  const toggle = buttons[6];
  const colors = [
    '',
    '#ffa665',
    '#85dbca',
    '#ff8582',
    '#bfa5ff',
    '#ffda77',
    '#84beef',
  ];
  const shapes = [
    [
      [0, 0],
      [1, 0],
    ],
    [
      [0, 0],
      [0, 1],
      [1, 1],
    ],
    [
      [0, 0],
      [1, 0],
      [2, 0],
    ],
    [
      [0, 0],
      [1, 0],
      [2, 0],
      [1, 1],
      [1, 2],
    ],
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
    ],
    [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
  ];
  const empty = (): number[] => Array(9).fill(0);
  let board = Array.from({ length: 15 }, empty);
  let piece: number[][] = [],
    x = 0,
    y = 0,
    color = 0,
    points = 0,
    lines = 0,
    paused = false,
    over = false;
  let timer: number;
  function fits(a: number, b: number, cells = piece) {
    return cells.every(([i, j]) => board[b + j]?.[a + i] === 0);
  }
  function spawn() {
    color = 1 + Math.floor(Math.random() * shapes.length);
    piece = shapes[color - 1];
    x = 3;
    y = 0;
    over = !fits(x, y);
  }
  function step() {
    if (fits(x, y + 1)) {
      y++;
      return;
    }
    piece.forEach(
      ([i, j], n) => (board[y + j][x + i] = n === 0 ? -color : color),
    );
    board = board.filter((row) => {
      if (row.includes(0)) return true;
      points += 100 + row.filter((v) => v < 0).length * 25;
      lines++;
      return false;
    });
    while (board.length < 15) board.unshift(empty());
    spawn();
  }
  function square(i: number, j: number, v: number) {
    ctx.fillStyle = v ? colors[Math.abs(v)] : '#23373e';
    ctx.fillRect(i * 30 + 1, j * 30 + 1, 28, 28);
    if (v < 0) {
      ctx.fillStyle = '#44313a';
      ctx.fillText('★', i * 30 + 15, j * 30 + 16);
    }
  }
  function draw() {
    score.textContent = points + t(' 分', ' pts');
    toggle.textContent = over
      ? t('再来', 'Retry')
      : paused
        ? t('继续', 'Play')
        : t('暂停', 'Pause');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '19px sans-serif';
    ctx.fillStyle = '#15272d';
    ctx.fillRect(0, 0, 270, 450);
    board.forEach((row, j) => row.forEach((v, i) => square(i, j, v)));
    if (!over) {
      let end = y;
      while (fits(x, end + 1)) end++;
      ctx.globalAlpha = 0.25;
      piece.forEach(([i, j]) => square(x + i, end + j, color));
      ctx.globalAlpha = 1;
      piece.forEach(([i, j], n) => square(x + i, y + j, n ? color : -color));
    }
    if (paused || over) {
      ctx.fillStyle = '#102029df';
      ctx.fillRect(0, 190, 270, 70);
      ctx.fillStyle = '#ffe2a0';
      ctx.fillText(
        over ? t('游戏结束', 'Game over') : t('已暂停', 'Paused'),
        135,
        225,
      );
    }
  }
  function schedule() {
    clearTimeout(timer);
    if (!paused && !over)
      timer = window.setTimeout(
        () => {
          step();
          draw();
          schedule();
        },
        Math.max(180, 850 - lines * 22),
      );
  }
  function act(key: string) {
    if (key === 'p') {
      if (over) {
        board = Array.from({ length: 15 }, empty);
        lines = points = 0;
        spawn();
      } else paused = !paused;
      schedule();
    } else if (over || paused) return;
    else if (key === 'ArrowLeft' && fits(x - 1, y)) x--;
    else if (key === 'ArrowRight' && fits(x + 1, y)) x++;
    else if (key === 'ArrowUp') {
      const max = Math.max(...piece.map((p) => p[1]));
      const rotated = piece.map(([i, j]) => [max - j, i]);
      for (const offset of [0, -1, 1, -2, 2])
        if (fits(x + offset, y, rotated)) {
          piece = rotated;
          x += offset;
          break;
        }
    } else if (key === 'ArrowDown' || key === ' ') {
      if (key === ' ') while (fits(x, y + 1)) y++;
      step();
      schedule();
    }
    draw();
  }
  const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'p'];
  buttons[0].onclick = () => dialog.close();
  keys.forEach((key, i) => (buttons[i + 1].onclick = () => act(key)));
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    if (keys.includes(e.key)) {
      e.preventDefault();
      if (!e.repeat || ['ArrowLeft', 'ArrowRight', 'ArrowDown'].includes(e.key))
        act(e.key);
    }
  };
  function hide() {
    if (document.hidden && !over && !paused) act('p');
  }
  document.addEventListener('visibilitychange', hide);
  dialog.onclose = () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', hide);
    dialog.remove();
  };
  dialog.showModal();
  toggle.focus();
  spawn();
  draw();
  schedule();
}
