import '../styles/kitchen-cabinets.css';

// Front elevation, measured on the 720 × 405 reference. Keep the gaps in
// the original artwork and leave the breakfast bar leg in the foreground.
type Panel = [
  number,
  number,
  number,
  number,
  'left' | 'right' | 'pull',
  string?,
];
const panels: Panel[] = [
  [70, 40, 131, 145, 'left'],
  [133, 40, 188, 145, 'right', 'cupboard'],
  [190, 40, 243, 145, 'left'],
  [245, 40, 296, 145, 'right'],
  [610, 41, 680, 145, 'right', 'sideCupboard'],
  [83, 254, 123, 346, 'left'],
  [124, 254, 170, 346, 'right'],
  [172, 254, 332, 280, 'pull'],
  [333, 254, 498, 280, 'pull'],
  [172, 284, 332, 346, 'pull'],
  [333, 284, 498, 346, 'pull', 'drawers'],
  [500, 254, 602, 277, 'pull'],
  [500, 281, 602, 307, 'pull'],
  [500, 312, 602, 346, 'pull'],
  [604, 254, 692, 346, 'right', 'coffeeDrawer'],
];
// Measurements on the 540 × 304 elevations, in the same coordinate system as the scene.
const furniture: Record<string, Panel[]> = {
  entry: [[24, 203, 129, 227, 'pull', 'bench']],
  living: [
    [246, 182, 331, 227, 'left', 'leftStorage'],
    [333, 202, 429, 227, 'pull', 'console'],
    [430, 182, 517, 227, 'right', 'storage'],
  ],
  study: [
    [39, 50, 69, 182, 'left', 'studyMirror'],
    [31, 217, 82, 239, 'pull', 'drawer'],
    [31, 241, 82, 262, 'pull'],
    [95, 190, 187, 205, 'pull', 'shelves'],
    [95, 207, 187, 222, 'pull'],
    [95, 224, 187, 239, 'pull'],
    [95, 241, 187, 258, 'pull'],
  ],
  bedroom: [
    [17, 28, 131, 245, 'left', 'cabinet'],
    [136, 28, 237, 245, 'right', 'wardrobe'],
    [248, 190, 297, 214, 'pull', 'leftDrawer'],
    [248, 215, 297, 240, 'pull'],
    [464, 190, 522, 214, 'pull', 'rightDrawer'],
    [464, 215, 522, 240, 'pull'],
  ],
};
function contents(room: string, index: number, inside: HTMLElement) {
  const wardrobe = room === 'bedroom' && index < 2;
  const type = wardrobe
    ? 'linen'
    : room === 'entry'
      ? 'shoes'
      : room === 'study' && index === 0
        ? 'library'
        : room === 'living' && index !== 1
          ? 'albums'
          : 'papers';
  inside.classList.add('stock', type);
  const count = { linen: 4, shoes: 4, library: 3, albums: 6, papers: 3 }[type];
  for (let i = 0; i < count; i++) {
    const item = document.createElement('span');
    item.style.setProperty(
      '--cloth',
      ['#b08a6c', '#667369', '#baaa91', '#8c5541', '#635347', '#546371'][
        (i + index) % 6
      ],
    );
    inside.append(item);
  }
}
export function mountCabinets(
  camera: HTMLElement,
  scene: HTMLImageElement,
  spots: HTMLElement,
  en: boolean,
  room: string,
) {
  const kitchen = room === 'kitchen';
  const layout = kitchen ? panels : furniture[room];
  if (!layout) return;
  const width = kitchen ? 720 : 540,
    height = kitchen ? 405 : 304;
  const group = document.createElement('div');
  group.className = 'kitchen-joinery';
  group.style.setProperty('--art', 'url("' + scene.src + '")');
  if (!kitchen) group.classList.add('furniture', room);
  camera.append(group);
  layout.forEach(([x, y, r, b, axis, key], index) => {
    const w = r - x,
      h = b - y,
      pull = axis === 'pull';
    const box = document.createElement('div');
    box.className = 'k-module ' + axis;
    Object.assign(box.style, {
      left: (x * 100) / width + '%',
      top: (y * 100) / height + '%',
      width: (w * 100) / width + '%',
      height: (h * 100) / height + '%',
    });
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'k-control';
    control.ariaLabel =
      (en ? (pull ? 'Drawer ' : 'Cabinet door ') : pull ? '抽屉 ' : '柜门 ') +
      (index + 1);
    control.ariaPressed = 'false';
    const face = document.createElement('span');
    face.className = 'k-face';
    face.style.backgroundSize =
      (width * 100) / w + '% ' + (height * 100) / h + '%';
    face.style.backgroundPosition =
      (x / (width - w)) * 100 + '% ' + (y / (height - h)) * 100 + '%';
    const inside = document.createElement('span');
    inside.className = 'k-inside';
    if (!kitchen) contents(room, index, inside);
    const shelves = !kitchen ? 0 : pull ? 1 : 2;
    for (let j = 0; j < shelves; j++) {
      const row = document.createElement('span');
      row.className = 'k-row';
      for (let k = 0; k < (pull ? 5 : 2); k++) {
        const piece = document.createElement('i');
        piece.className = pull
          ? 'utensil'
          : ['bowl', 'jar', 'cup'][(index + j + k) % 3];
        row.append(piece);
      }
      inside.append(row);
    }
    control.append(inside, face);
    box.append(control);
    group.append(box);
    // Preserve the existing object actions on the exposed shelf.
    const action = key
      ? spots.querySelector<HTMLButtonElement>('#' + key)
      : null;
    if (action) {
      action.style.display = 'none';
      const use = document.createElement('button');
      use.type = 'button';
      use.className = 'k-use';
      use.hidden = true;
      use.ariaLabel = action.ariaLabel;
      use.title = action.ariaLabel || '';
      use.onclick = () => action.click();
      box.append(use);
    }
    if (pull)
      face.style.setProperty(
        '--out',
        kitchen ? Math.min(90, (28 / h) * 100) + '%' : '62%',
      );
    if (room === 'bedroom' && index === 0) {
      const oldest = spots.querySelector<HTMLButtonElement>('#oldest')!;
      oldest.style.display = 'none';
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'k-use first-memory';
      link.hidden = true;
      link.ariaLabel = oldest.ariaLabel;
      link.title = oldest.ariaLabel || '';
      link.onclick = () => oldest.click();
      box.append(link);
    }
    control.onclick = () => {
      const open = box.classList.toggle('open');
      control.ariaPressed = String(open);
      box
        .querySelectorAll<HTMLButtonElement>('.k-use')
        .forEach((button) => (button.hidden = !open));
      if (!kitchen && open && pull) {
        for (const other of group.querySelectorAll<HTMLElement>('.pull.open')) {
          if (other !== box && other.style.left === box.style.left)
            other.querySelector<HTMLButtonElement>('.k-control')!.click();
        }
      }
    };
  });
}
