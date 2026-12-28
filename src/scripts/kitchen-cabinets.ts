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
export function mountCabinets(
  camera: HTMLElement,
  scene: HTMLImageElement,
  spots: HTMLElement,
  en: boolean,
) {
  const group = document.createElement('div');
  group.className = 'kitchen-joinery';
  group.style.setProperty('--art', 'url("' + scene.src + '")');
  camera.append(group);
  panels.forEach(([x, y, r, b, axis, key], index) => {
    const w = r - x,
      h = b - y,
      pull = axis === 'pull';
    const box = document.createElement('div');
    box.className = 'k-module ' + axis;
    Object.assign(box.style, {
      left: x / 7.2 + '%',
      top: y / 4.05 + '%',
      width: w / 7.2 + '%',
      height: h / 4.05 + '%',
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
    face.style.backgroundSize = 72000 / w + '% ' + 40500 / h + '%';
    face.style.backgroundPosition =
      (x / (720 - w)) * 100 + '% ' + (y / (405 - h)) * 100 + '%';
    const inside = document.createElement('span');
    inside.className = 'k-inside';
    const shelves = pull ? 1 : 2;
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
    const use = box.querySelector<HTMLButtonElement>('.k-use');
    if (pull)
      face.style.setProperty('--out', Math.min(90, (28 / h) * 100) + '%');
    control.onclick = () => {
      const open = box.classList.toggle('open');
      control.ariaPressed = String(open);
      if (use) use.hidden = !open;
    };
  });
}
