import '../styles/room-effects.css';

const ns = 'http://www.w3.org/2000/svg';
const layer = document.createElementNS(ns, 'svg');
layer.id = 'room-effects';
layer.setAttribute('aria-hidden', 'true');
document.querySelector('#scene')!.after(layer);

// Geometry is measured on the 350 × 350 and 500 × 281 room proofs.
export function resetEffects(front: boolean) {
  layer.setAttribute('viewBox', front ? '0 0 500 281' : '0 0 350 350');
  layer.setAttribute('preserveAspectRatio', 'none');
  layer.innerHTML = `<defs>
 <radialGradient id="warm-light"><stop stop-color="#fff4a4" stop-opacity=".9"/><stop offset="1" stop-color="#ff9828" stop-opacity="0"/></radialGradient>
 <linearGradient id="bath-blue" x2="0" y2="1"><stop stop-color="#579ba6"/><stop offset="1" stop-color="#bce7dc"/></linearGradient>
 <linearGradient id="silk" x2=".8" y2=".6"><stop stop-color="#ff7652"/><stop offset=".48" stop-color="#cb3029"/><stop offset="1" stop-color="#781815"/></linearGradient>
 </defs>`;
}
const repeat = (n: number, draw: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => draw(i)).join('');
const at = (x: number, y: number, content: string, scale = 1) =>
  `<g transform="translate(${x} ${y}) scale(${scale})">${content}</g>`;
const glow = (x: number, y: number, r: number) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#warm-light)"/>`;
const steam = (count: number) =>
  repeat(count, (i) =>
    at(
      (i - (count - 1) / 2) * 6,
      0,
      `<path d="M0 0q-4 -7 0 -13t0 -13" class="vapor" style="animation-delay:-${i * 0.4}s"/>`,
    ),
  );
const bubbles = (n: number) =>
  repeat(n, (i) =>
    at(
      ((i * 17) % 29) - 14,
      -((i * 5) % 13),
      `<circle class="bubble" r="${1.4 + (i % 4)}" stroke="#fff" stroke-width=".5" fill="#c4f6ff66" style="animation-delay:-${i * 0.43}s"/>`,
    ),
  );
function stream(x: number, y: number, h: number) {
  return at(
    x,
    y,
    `<path d="M0 0v${h}" stroke="#9fdef5" stroke-width="2.4" opacity=".8"/>
 <path class="jet" d="M0 0v${h}" stroke="white" stroke-width=".9" stroke-dasharray="3 5"/>
 <ellipse class="ripple" cy="${h}" rx="6" ry="2" fill="none" stroke="white" stroke-width=".7"/>`,
  );
}
function bath(front: boolean) {
  const rim = front
    ? 'M52 168 Q52 161 68 161 H216 Q232 161 232 168 Q232 177 215 177 H68 Q52 177 52 168Z'
    : 'M82 188 Q81 184 92 178 L154 143 Q167 136 181 143 L192 150 Q202 157 190 163 L119 204 Q105 212 93 204 Q82 198 82 188Z';
  const x = front ? 159 : 137,
    y = front ? 169 : 171;
  return `<defs><clipPath id="tub-rim"><path d="${rim}"/></clipPath></defs>
 <g clip-path="url(#tub-rim)">
 <g class="water-level">
 <path d="${rim}" fill="url(#bath-blue)" fill-opacity=".88" stroke="#eefeff" stroke-width="1.5"/>
 ${repeat(10, (i) => at(x + ((i % 5) - 2) * (front ? 25 : 15), y + ((i % 3) - 1) * 4 + (front ? 0 : (2 - (i % 5)) * 8), `<path d="M-5 0q5 2 10 0" fill="none" stroke="white" opacity=".56" stroke-width=".7"/>`))}
 <ellipse class="ripple" cx="${x}" cy="${y}" rx="13" ry="4" fill="none" stroke="#fff" stroke-width=".6"/>
 </g></g>${stream(x, front ? 133 : 146, front ? 36 : 25)}${at(x, y, bubbles(6), 0.52)}`;
}
function umbrella(front: boolean) {
  // Keep the ferrule seated in the stand and spring the canopy up along its shaft.
  return at(
    front ? 464 : 280,
    front ? 149 : 189,
    `<g class="pop-up">
 <path d="M0 1V-53" stroke="#553328" stroke-width="2.4"/><path d="M-.5 1V-53" stroke="#f9c185" stroke-width=".65"/>
 <g class="canopy">
 <path d="M-37 -28Q-32 -53 0 -55Q31 -53 37 -28Q27 -33 21 -25Q9 -30 0 -23Q-12 -30 -21 -25Q-28 -33 -37 -28" fill="url(#silk)" stroke="#7e1f17" stroke-width=".6"/>
 <path d="M0 -55Q-17 -48 -21 -25Q-12 -30 0 -23Z" fill="#ed4b34"/>
 <path d="M0 -55Q17 -48 21 -25Q28 -33 37 -28Q31 -52 0 -55" fill="#9f241d"/>
 <path d="M-21 -25Q-17 -48 0 -55V-23M0 -55Q18 -48 21 -25" fill="none" stroke="#ffc18a" stroke-opacity=".7" stroke-width=".65"/>
 <circle cy="-55" r="1.7" fill="#6a4634"/></g></g>`,
    front ? 0.84 : 1,
  );
}
function rain(room: string, front: boolean) {
  const windows: Record<string, string[]> = {
    living: ['M76 118L137 83V132L76 167Z', 'M35 50H154V143H35Z'],
    dining: ['M208 77L267 111V160L208 126Z', 'M308 52H425V136H308Z'],
    kitchen: ['M205 88L260 120V168L205 136Z', 'M267 46H392V131H267Z'],
  };
  const shape = windows[room][+front];
  const start = front
    ? room === 'living'
      ? 35
      : room === 'dining'
        ? 308
        : 267
    : room === 'living'
      ? 74
      : 205;
  return `<defs><clipPath id="window-frame"><path d="${shape}"/></clipPath></defs><g clip-path="url(#window-frame)">
 <path d="${shape}" fill="#385271" opacity=".59"/>
 ${repeat(48, (i) => `<path class="rain" d="M${start + ((i * 37) % (front ? 136 : 85))} 20l-28 175" stroke="#effcff" stroke-width=".75" opacity=".7" stroke-dasharray="${5 + (i % 9)} ${58 - (i % 9)}" stroke-dashoffset="${(i * 19) % 63}" style="animation-delay:-${i * 0.081}s"/>`)}
 </g>`;
}
const art: Record<string, string[]> = {
  dining: [
    'M66 140L85 129V140L66 151ZM86 110L100 102V131L86 139ZM101 108L115 100V126L101 134ZM116 105L131 97V124L116 133ZM132 96L156 83V99L132 113Z',
    'M53 86H82V57H105V64H130V73H154V68H199V96H154V128H131V119H106V111H83V114H53Z',
  ],
  study: [
    'M89 110L117 95V117L89 133ZM129 73L157 57V79L129 95ZM175 58L199 64V84L175 78Z',
    'M91 46H153V83H91ZM182 23H239V57H182ZM284 25H322V54H284Z',
  ],
};
function artwork(room: string, front: boolean) {
  return `<path d="${art[room][+front]}" fill="#9ddcda" opacity=".82" class="color-cycle"/>`;
}
function seat(key: string, front: boolean) {
  const index = ['seatOne', 'seatTwo', 'seatThree', 'seatFour'].indexOf(key);
  const [x, y] = front
    ? [
        [219, 175],
        [271, 175],
        [217, 164],
        [273, 164],
      ][index]
    : [
        [143, 185],
        [169, 205],
        [168, 170],
        [204, 188],
      ][index];
  return at(
    x,
    y,
    `<g class="place-setting"><ellipse rx="11" ry="5" cy="1" fill="#38211766"/><ellipse rx="10" ry="4" fill="#fff6e4"/><ellipse rx="7" ry="2.6" stroke="#bd985a" stroke-width=".65" fill="#eadac4"/><path d="M-12 -4v8m24 -8v8" stroke="#ffdd93" stroke-width="1.2"/></g>`,
    front ? 1.25 : 1,
  );
}

function draw(
  key: string,
  room: string,
  f: boolean,
  x: number,
  y: number,
): string {
  const here = (html: string, scale = 1) => at(x, y, html, scale);
  switch (key) {
    case 'umbrella':
      return umbrella(f);
    case 'water':
      return bath(f);
    case 'window':
      return rain(room, f);
    case 'seatOne':
    case 'seatTwo':
    case 'seatThree':
    case 'seatFour':
      return seat(key, f);
    case 'painting':
      return artwork(room, f);
    case 'hooks':
      return at(
        f ? 263 : 184,
        f ? 115 : 121,
        `<g class="keys" stroke="#9d6725" stroke-width=".8">
 <circle r="4.4" fill="none" stroke="#ebc078" stroke-width="1.6"/><path d="M-1 4L-5 18L-1 19L0 16L-2 15L2 5ZM1 4L5 18L10 17L9 14L7 14L4 3Z" fill="#edbc5e"/></g>`,
      );
    case 'radiator':
      return here(glow(0, 0, 44) + at(0, -20, steam(5), 1.15));
    case 'bench':
    case 'rest':
      return here(
        `<g class="doze"><path d="M0 -30a9 9 0 1 0 10 11A12 12 0 1 1 0 -30" fill="#ffda87"/>${repeat(3, (i) => at(11 + i * 6, -20 - i * 7, '<path d="M0 0h5l-5 5h5" fill="none" stroke="#ffedc5" stroke-width="1.3"/>', 0.8 + i * 0.2))}</g>`,
      );
    case 'mat':
      return here(
        repeat(4, (i) =>
          at(
            (i - 1.5) * 11,
            ((i % 2) - 0.5) * 6,
            `<g class="step-mark" style="animation-delay:${i * 0.19}s" fill="#50281980"><ellipse rx="2.4" ry="2"/><ellipse cx="6" rx="3.1" ry="2.3"/></g>`,
          ),
        ),
        f ? 1.6 : 1,
      );
    case 'candles':
      return (
        f
          ? [
              [292, 213],
              [305, 218],
            ]
          : [
              [189, 211],
              [196, 214],
            ]
      )
        .map(([cx, cy]) =>
          at(
            cx,
            cy,
            `<g class="flicker">${glow(0, -4, 26)}<path d="M0 0Q-5 -1 0 -9Q5 0 0 0" fill="#fffede" stroke="#ffc457" stroke-width=".7"/></g>`,
          ),
        )
        .join('');
    case 'pendant':
      return here(
        `<g class="flicker">${glow(-12, 7, 40)}${glow(12, 7, 40)}</g>`,
      );
    case 'nightLamp':
      return here(glow(0, 0, 35));
    case 'coffee':
      return at(f ? 452 : 268, f ? 146 : 202, steam(3), 0.82);
    case 'cups':
      return here(steam(3), 0.65);
    case 'towel':
    case 'bathTowel':
      return here(glow(0, 0, 22) + steam(3), 0.75);
    case 'pot':
      return here(
        at(0, -6, steam(4)) +
          `<ellipse class="lid" cy="-6" rx="9" ry="3" fill="#a48661" stroke="#f3dbab" stroke-width=".6"/><circle class="lid" cy="-8" r="1.5" fill="#463824"/>`,
        f ? 1.55 : 1,
      );
    case 'stove':
      return here(
        glow(0, 0, 20) +
          '<ellipse rx="10" ry="5" fill="none" stroke="#ff6c28" stroke-width="1.4" class="flicker"/>',
      );
    case 'toaster':
      return here(
        `<g class="toast"><path d="M-7 -9v-10c-9 -11 23 -11 14 0v10Z" fill="#f8cf83" stroke="#ab5e28" stroke-width="2"/><path d="M-4 -15l7 -6" stroke="#e8af56" stroke-width="2"/></g>`,
        f ? 1.45 : 1,
      );
    case 'sink':
      return f ? stream(299, 132, 29) : stream(201, 154, 16);
    case 'basin':
      return f ? stream(291, 136, 13) : stream(214, 139, 17);
    case 'cupboard':
      return here(
        glow(-15, 0, 26) +
          glow(15, 0, 26) +
          `<path d="M-15 -5V4M-21 -6H-9Q-9 1 -15 1Q-21 1 -21 -6ZM-19 5h8M8 -3h15v8H8Z" stroke="#fff3d6" fill="none" stroke-width="1.2"/>`,
      );
    case 'sideCupboard':
      return here(
        `<g class="toast"><path d="M-8 -18H6V-8Q0 -4 -8 -8Z" fill="#fff2d7"/><path d="M6 -16Q14 -16 6 -10" stroke="#fff2d7" stroke-width="2" fill="none"/>${at(0, -18, steam(2), 0.55)}</g>`,
      );
    case 'drawers':
      return here(
        `<g class="place-setting" stroke="#fff0c2" stroke-linecap="round" stroke-width="1.5" fill="none"><path d="M-6 -12v7q3 4 6 0v-7M-3 -12v23M8 -2v13"/><ellipse cx="8" cy="-7" rx="3" ry="5" fill="#c9aa6b"/></g>`,
      );
    case 'mirror':
    case 'screen':
      return here(
        `<rect class="mist" x="-20" y="-30" width="40" height="60" rx="8" fill="#efffff" opacity=".68"/><path d="M0 9C-33 -13 -2 -18 0 -6C6 -18 29 -11 0 9" stroke="#fff" stroke-width="2" fill="none"/>`,
        key === 'screen' ? (f ? 1.45 : 0.72) : f ? 1.15 : 0.61,
      );
    case 'reflection':
      return here(
        `<path class="glint" d="M0 -16L2 -2L10 0L2 2L0 16L-2 2L-10 0L-2 -2Z" fill="#fffada"/>`,
      );
    case 'shower':
    case 'handShower': {
      const hand = key === 'handShower';
      const [sx, sy, h] = hand
        ? f
          ? [120, 106, 61]
          : [113, 133, 52]
        : f
          ? [424, 71, 144]
          : [271, 122, 104];
      return at(
        sx,
        sy,
        repeat(
          9,
          (i) =>
            `<path class="jet" d="M${(i - 4) * 0.75} 0l${(i - 4) * 3} ${h}" stroke="#e3feff" stroke-width=".72" stroke-dasharray="5 3" stroke-dashoffset="${(i * 5) % 8}" opacity=".82" style="animation-delay:-${i * 0.031}s"/>`,
        ) + at(0, h, bubbles(6), 0.57),
      );
    }
    case 'soap':
      return here(bubbles(13));
    case 'duck':
      return here(
        `<g class="duckling"><ellipse rx="7" ry="4" fill="#f6aa20"/><circle cx="2" cy="-4" r="4.5" fill="#ffda40"/><path d="M6 -4l5 2L5 -1Z" fill="#eb7320"/><circle cx="3" cy="-5" r=".85"/></g>${bubbles(5)}`,
      );
    case 'drain':
      return here(
        `<ellipse class="ripple" rx="17" ry="6" fill="none" stroke="#ecffff" stroke-width="2" style="animation-direction:reverse"/>`,
      );
    case 'printer':
      return at(
        f ? 132 : 110,
        f ? 159 : 180,
        `<g class="paper"><rect x="-14" width="28" height="21" fill="ivory"/><rect x="-12" y="2" width="24" height="15" fill="#9ac5cf"/><circle cx="5" cy="6" r="3" fill="#ffd678"/><path d="M-12 16l8 -9 6 5 5 -2 5 6Z" fill="#557874"/></g>`,
        f ? 1.4 : 0.77,
      );
    case 'toy':
      return here(
        `<g class="doze"><path d="M-8 -27h27q4 0 4 5v9h-16l-5 4v-4h-10Z" fill="#fff3d6"/><path d="M6 -16C-7 -24 5 -27 6 -22C9 -27 18 -24 6 -16" fill="#bc4230"/></g>`,
      );
    case 'keyboard':
      return at(
        f ? 191 : 148,
        f ? 112 : 131,
        `<g transform="skewY(${f ? 0 : -12})"><rect width="40" height="21" fill="#13272c"/><text x="3" y="13" fill="#afffea" font-size="8" font-family="monospace">&gt; hi!</text><rect class="cursor" x="29" y="6" width="3" height="8" fill="#a7e8db"/></g>`,
        f ? 1.72 : 0.92,
      );
    default:
      throw new Error('Unknown room effect: ' + key);
  }
}

export function paintEffect(
  button: HTMLButtonElement,
  room: string,
  front: boolean,
  active: boolean,
) {
  const key = button.dataset.action!;
  layer.querySelector(`[data-leaving="${key}"]`)?.remove();
  const old = layer.querySelector<SVGGElement>(`[data-effect="${key}"]`);
  if (!active) {
    if (old && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      old.removeAttribute('data-effect');
      old.dataset.leaving = key;
      const surface = old.querySelector('.water-level');
      // Lower only the water, keeping the stream off and the rim fixed.
      if (surface) {
        for (const node of old.querySelectorAll(':scope > g:not([clip-path])'))
          node.remove();
      }
      const exit = (surface ?? old).animate(
        [
          { opacity: 1 },
          { opacity: 0, transform: surface ? 'translateY(22px)' : 'none' },
        ],
        { duration: surface ? 900 : 280, easing: 'ease-in' },
      );
      exit.onfinish = () => old.remove();
    } else old?.remove();
    return;
  }
  if (old) return;
  const group = document.createElementNS(ns, 'g');
  group.dataset.effect = key;
  const x = parseFloat(button.style.left) * (front ? 5 : 3.5);
  const y = parseFloat(button.style.top) * (front ? 2.81 : 3.5);
  group.innerHTML = draw(key, room, front, x, y);
  // The raised canopy extends beyond the original folded umbrella.
  if (key === 'umbrella') {
    group.querySelector<SVGGElement>('.canopy')!.onclick = () => button.click();
  }
  layer.append(group);
}
