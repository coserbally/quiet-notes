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
// Left edge x, top and bottom at that edge, right edge x. Signed slopes
// follow the two walls of the square isometric artwork.
type IsoPanel = [...Panel, number, string?];
const iso: Record<string, IsoPanel[]> = {
  entry: [[109, 305, 175, 328, 'pull', 'bench', -0.58]],
  living: [
    [246, 216, 289, 249, 'left', 'leftStorage', 0.56],
    [291, 256, 335, 274, 'pull', 'console', 0.56],
    [337, 267, 382, 300, 'right', 'storage', 0.56],
  ],
  study: [
    [88, 172, 109, 286, 'left', 'studyMirror', -0.57],
    [111, 315, 144, 332, 'pull', 'drawer', -0.55],
    [111, 334, 144, 351, 'pull', undefined, -0.55],
    ...[279, 293, 307, 321].map((y, i): IsoPanel => [
      149,
      y,
      200,
      y + 12,
      'pull',
      i === 0 ? 'shelves' : undefined,
      -0.56,
    ]),
  ],
  bedroom: [
    [89, 171, 171, 339, 'left', 'cabinet', -0.578],
    [
      176,
      121,
      256,
      289,
      'right',
      'wardrobe',
      -0.578,
      'polygon(0 0,100% 0,100% 82%,70% 74%,70% 100%,0 100%)',
    ],
    [233, 225, 259, 240, 'pull', 'leftDrawer', 0.55],
    [
      233,
      242,
      252,
      256,
      'pull',
      undefined,
      0.55,
      'polygon(0 0,100% 0,18% 100%,0 100%)',
    ],
    [358, 294, 390, 310, 'pull', 'rightDrawer', 0.56],
    [358, 312, 390, 328, 'pull', undefined, 0.56],
  ],
  kitchen: [
    [113, 167, 147, 221, 'left', undefined, -0.57],
    [149, 146, 180, 200, 'right', 'cupboard', -0.57],
    [182, 127, 210, 181, 'left', undefined, -0.57],
    [212, 110, 239, 164, 'right', undefined, -0.57],
    [358, 157, 395, 215, 'right', 'sideCupboard', 0.56],
    [
      127,
      310,
      156,
      356,
      'left',
      undefined,
      -0.57,
      'polygon(0 0,75% 50%,100% 50%,100% 100%,0 100%)',
    ],
    [164, 311, 188, 335, 'right', undefined, -0.57],
    [190, 267, 233, 288, 'pull', undefined, -0.57],
    [236, 241, 295, 255, 'pull', undefined, 0.57],
    [190, 290, 233, 318, 'pull', undefined, -0.57],
    [236, 257, 295, 293, 'pull', 'drawers', 0.57],
    [297, 276, 329, 290, 'pull', undefined, 0.57],
    [297, 292, 329, 306, 'pull', undefined, 0.57],
    [297, 308, 329, 327, 'pull', undefined, 0.57],
    [331, 296, 368, 349, 'right', 'coffeeDrawer', 0.57],
  ],
};
export function mountCabinets(
  camera: HTMLElement,
  scene: HTMLImageElement,
  spots: HTMLElement,
  en: boolean,
  room: string,
  front: boolean,
) {
  const kitchen = room === 'kitchen';
  const layout: (Panel | IsoPanel)[] = !front
    ? iso[room]
    : kitchen
      ? panels
      : furniture[room];
  if (!layout) return;
  const width = !front ? 480 : kitchen ? 720 : 540,
    height = !front ? 480 : kitchen ? 405 : 304;
  const group = document.createElement('div');
  group.className = 'kitchen-joinery';
  group.style.setProperty('--art', 'url("' + scene.src + '")');
  if (!kitchen) group.classList.add('furniture', room);
  if (!front) group.classList.add('iso-joinery');
  camera.append(group);
  layout.forEach(([x, y, r, b, axis, key, slope = 0, mask], index) => {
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
    if (!front) {
      box.style.transform = 'matrix(1,' + slope + ',0,1,0,0)';
      if (mask) box.style.clipPath = mask;
      // Undo the wall shear inside the clipped door so its texture matches
      // the original pixels. The outer face is free to swing or slide.
      face.style.background = 'none';
      const texture = document.createElement('span');
      texture.className = 'k-grain';
      texture.style.transform =
        'matrix(1,' +
        -slope +
        ',0,1,0,0) translate(' +
        -x / 4.8 +
        '%,' +
        -y / 4.8 +
        '%)';
      face.append(texture);
      if (pull) {
        const distance = Math.min(10, h * 0.56);
        face.style.setProperty(
          '--dx',
          (-Math.sign(slope) * distance) / 4.8 + 'cqw',
        );
        face.style.setProperty('--dy', (distance * 1.13) / 4.8 + 'cqw');
      }
    }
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
