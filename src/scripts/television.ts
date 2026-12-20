type Film = { name: string; src: string; cover?: string };
export function television(
  scene: HTMLElement,
  say: (cn: string, en: string) => string,
) {
  const tv = document.querySelector<HTMLElement>('#tv')!;
  const shade = document.querySelector<HTMLElement>('#tv-shade')!;
  const get = <T extends HTMLElement>(selector: string) =>
    tv.querySelector<T>(selector)!;
  const video = get<HTMLVideoElement>('video'),
    osd = get('.osd'),
    status = get('.status'),
    panel = get('.panel'),
    latch = get('button.latch'),
    snow = get<HTMLCanvasElement>('canvas');
  const [channel, volume] = tv.querySelectorAll<HTMLElement>('.dial');
  const [menu, play, back, power] =
    tv.querySelectorAll<HTMLButtonElement>('.keys button');
  const sliders = [...tv.querySelectorAll('input')];
  const films: Film[] = [
    {
      src: tv.dataset.intro!,
      name: say('开场动画', 'Opening film'),
      cover: video.dataset.poster,
    },
    ...JSON.parse(tv.dataset.films!),
  ];
  let near = false,
    on = false,
    index = 0,
    cursor = 0,
    steps = 0,
    level = 0.65,
    muted = false,
    blocked = false,
    wanted = true;
  const main = scene.closest('main')!,
    roomMenu = document.querySelector<HTMLElement>('#room-menu')!;
  // Match the atlas during the room's entrance, parallax and camera transitions.
  function position() {
    const r = scene.getBoundingClientRect(),
      front = main.classList.contains('front-view');
    const height = panel.hidden ? 720 : 934;
    const scale = Math.min(
      (innerWidth * 0.96) / 1000,
      (innerHeight * 0.93) / height,
      1.32,
    );
    // In room view only the glass is visible. Project it onto the painted TV.
    tv.classList.toggle('angled', !near);
    if (near) {
      tv.style.transform = `translate(${(innerWidth - 1000 * scale) / 2}px,${(innerHeight - height * scale) / 2}px) scale(${scale})`;
      return;
    }
    const sx = (r.width * (front ? 0.242 : 0.138)) / 667;
    const sy = (r.height * (front ? 0.239 : 0.099)) / 424;
    const skew = front ? 0 : sx * 0.574;
    const x = r.left + r.width * (front ? 0.583 : 0.617);
    const y = r.top + r.height * (front ? 0.294 : 0.344);
    tv.style.transform = `matrix(${sx},${skew},0,${sy},${x - 55 * sx},${y - 117 * sy - 55 * skew})`;
  }
  let frame = 0,
    until = 0;
  function track() {
    until = performance.now() + 1750;
    function update() {
      position();
      frame =
        !near && performance.now() < until ? requestAnimationFrame(update) : 0;
    }
    if (!frame) update();
  }
  scene.parentElement!.addEventListener('transitionrun', (e) => {
    if (e.target === scene || e.target === scene.parentElement) track();
  });
  main.querySelector('#pan')!.addEventListener('scroll', position);
  let settle = 0;
  function focus(closeUp: boolean) {
    if (near === closeUp) return;
    near = closeUp;
    // The distant TV is scenery. Only deliberate close-up viewing has sound.
    video.muted = !near || muted || blocked;
    main.inert = roomMenu.inert = near;
    tv.inert = !near;
    shade.hidden = false;
    tv.classList.add('moving');
    void shade.offsetWidth;
    shade.classList.toggle('near', near);
    tv.classList.toggle('near', near);
    position();
    mix();
    clearTimeout(settle);
    if (near) channel.focus({ preventScroll: true });
    else {
      hideMenu();
      tray(false);
      main.querySelector<HTMLElement>('#film')?.focus({ preventScroll: true });
      settle = window.setTimeout(() => {
        tv.classList.remove('moving');
        shade.hidden = true;
      }, 900);
    }
  }
  tv.inert = true;
  shade.onclick = () => focus(false);
  document.addEventListener('keydown', (e) => {
    if (!near) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      focus(false);
    } else if (!(e.target instanceof HTMLInputElement)) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        turn(e.key === 'ArrowRight' ? 1 : -1);
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
        adjust(e.key === 'ArrowUp' ? 0.05 : -0.05);
    }
  });
  // Keep a single video element. Only channel changes assign a new source.
  let audio: AudioContext | undefined,
    filter: BiquadFilterNode | undefined,
    gain: GainNode | undefined,
    fade = 0;
  function mix() {
    const target = level * (near ? 1 : 0.24);
    if (gain && filter && audio) {
      gain.gain.setTargetAtTime(target, audio.currentTime, 0.19);
      filter.frequency.setTargetAtTime(
        near ? 19000 : 3200,
        audio.currentTime,
        0.18,
      );
      return;
    }
    cancelAnimationFrame(fade);
    const start = performance.now(),
      from = video.volume;
    function step() {
      const f = Math.min(1, (performance.now() - start) / 680);
      video.volume = from + (target - from) * f;
      if (f < 1) fade = requestAnimationFrame(step);
    }
    step();
  }
  function unlock() {
    if (tv.hidden) return;
    if (!audio && window.AudioContext) {
      audio = new AudioContext();
      // External streams without CORS must stay on native media output.
      if (
        films.every(
          (f) => new URL(f.src, location.href).origin === location.origin,
        )
      ) {
        filter = audio.createBiquadFilter();
        gain = audio.createGain();
        gain.gain.value = video.volume;
        filter.frequency.value = near ? 19000 : 3200;
        audio
          .createMediaElementSource(video)
          .connect(filter)
          .connect(gain)
          .connect(audio.destination);
        cancelAnimationFrame(fade);
        video.volume = 1;
        mix();
      }
    }
    if (audio?.state === 'suspended') void audio.resume();
    if (blocked && on && wanted) {
      blocked = false;
      start();
    }
  }
  for (const name of ['pointerdown', 'touchend', 'keydown', 'click'])
    document.addEventListener(name, unlock, true);
  function tick() {
    if (!audio || audio.state !== 'running') return;
    const osc = audio.createOscillator(),
      env = audio.createGain(),
      t = audio.currentTime;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(870, t);
    osc.frequency.exponentialRampToValueAtTime(115, t + 0.032);
    env.gain.setValueAtTime(0.065, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    osc.connect(env).connect(audio.destination);
    osc.start();
    osc.stop(t + 0.05);
  }
  tv.addEventListener('click', (e) => {
    if ((e.target as Element).closest('button:not(.dial)')) tick();
  });
  let notice = 0;
  function show(text: string, sticky = false) {
    clearTimeout(notice);
    status.textContent = text;
    status.hidden = false;
    if (!sticky) notice = window.setTimeout(() => (status.hidden = true), 1450);
  }
  async function start() {
    if (tv.hidden || !on || !wanted || document.hidden) return;
    video.muted = !near || muted || blocked;
    try {
      await video.play();
    } catch (e) {
      if (
        !(e instanceof DOMException) ||
        e.name !== 'NotAllowedError' ||
        tv.hidden ||
        !wanted ||
        !on
      )
        return;
      blocked = true;
      video.muted = true;
      try {
        await video.play();
      } catch {
        show('▶ PLAY', true);
      }
    }
  }
  video.onpause = () => {
    if (
      on &&
      wanted &&
      !tv.hidden &&
      !document.hidden &&
      !muted &&
      video.muted === false &&
      !video.error
    )
      blocked = true;
  };
  video.onerror = () => {
    if (on) show(say('无信号', 'NO SIGNAL'), true);
  };
  video.onplaying = () => {
    if (status.textContent === '▶ PLAY') status.hidden = true;
  };
  function tray(open: boolean) {
    panel.hidden = !open;
    position();
    latch.setAttribute('aria-expanded', String(open));
  }
  function hideMenu() {
    osd.hidden = true;
    osd.replaceChildren();
  }
  function switchPower() {
    on = !on;
    tv.classList.toggle('on', on);
    power.setAttribute('aria-pressed', String(on));
    hideMenu();
    tray(false);
    status.hidden = true;
    wanted = on;
    if (on) start();
    else video.pause();
  }
  power.onclick = switchPower;
  const number = (n: number) => String(n + 1).padStart(2, '0');
  function draw() {
    status.hidden = true;
    osd.hidden = false;
    const page = Math.floor(cursor / 4) * 4;
    osd.textContent =
      say('影像收藏', 'CHANNELS') +
      '　' +
      number(cursor) +
      ' / ' +
      films.length;
    films.slice(page, page + 4).forEach((film, i) => {
      const n = i + page,
        row = document.createElement('button'),
        title = document.createElement('span');
      row.setAttribute('aria-current', String(cursor === n));
      row.textContent = number(n);
      if (film.cover) {
        const image = new Image();
        image.alt = '';
        image.src = film.cover;
        row.append(image);
      } else {
        const icon = document.createElement('b');
        icon.textContent = '▶';
        row.append(icon);
      }
      title.textContent = (n === index ? '► ' : '') + film.name;
      row.append(title);
      row.onclick = () => tune(n);
      osd.append(row);
    });
  }
  menu.onclick = () => {
    if (!on) return;
    tray(false);
    if (!osd.hidden) return hideMenu();
    cursor = index;
    draw();
  };
  latch.onclick = () => {
    if (on) {
      hideMenu();
      tray(!!panel.hidden);
    }
  };
  back.onclick = () => {
    hideMenu();
    tray(false);
    status.hidden = true;
  };
  let noiseTimer = 0;
  function staticBurst() {
    const ctx = snow.getContext('2d')!,
      pixels = ctx.createImageData(snow.width, snow.height);
    for (let p = 0; p < pixels.data.length; p += 4) {
      pixels.data[p] =
        pixels.data[p + 1] =
        pixels.data[p + 2] =
          Math.random() * 255;
      pixels.data[p + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    snow.hidden = false;
    clearTimeout(noiseTimer);
    noiseTimer = window.setTimeout(() => (snow.hidden = true), 190);
  }
  function tune(n: number) {
    if (!osd.hidden && cursor !== n) {
      steps += n - cursor;
      channel.style.setProperty('--angle', steps * 30 + 'deg');
    }
    hideMenu();
    staticBurst();
    if (n !== index || video.error) {
      index = n;
      video.removeAttribute('poster');
      video.src = films[n].src;
      video.playbackRate = +sliders[0].value / 100;
    }
    wanted = true;
    start();
    show('CH ' + number(n) + '　' + films[n].name);
  }
  function turn(direction: number) {
    if (!on) return;
    tick();
    steps += direction;
    channel.style.setProperty('--angle', steps * 30 + 'deg');
    const next =
      ((osd.hidden ? index : cursor) + direction + films.length) % films.length;
    if (osd.hidden) tune(next);
    else {
      cursor = next;
      draw();
    }
  }
  function adjust(delta: number) {
    if (!on) return;
    tick();
    level = Math.max(0, Math.min(1, level + delta));
    muted = false;
    video.muted = false;
    volume.style.setProperty('--angle', level * 270 - 135 + 'deg');
    mix();
    show('VOL ' + Math.round(level * 100));
  }
  play.onclick = () => {
    if (!on) return;
    if (!osd.hidden) return tune(cursor);
    if (video.error) return tune(index);
    wanted = video.paused;
    if (wanted) start();
    else video.pause();
    show(wanted ? '▶ PLAY' : 'Ⅱ PAUSE');
  };
  function dial(
    el: HTMLElement,
    rotate: (step: number) => void,
    press: () => void,
  ) {
    let origin = 0,
      drag = false,
      last = -Infinity;
    el.onpointerdown = (e) => {
      if (e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      origin = e.clientX - e.clientY;
      drag = false;
    };
    el.onpointermove = (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      const pos = e.clientX - e.clientY,
        step = Math.trunc((pos - origin) / (el === channel ? 22 : 9));
      if (!step) return;
      drag = true;
      origin = pos;
      rotate(el === channel ? Math.sign(step) : step);
    };
    el.onclick = (e) => {
      if (!drag || !e.detail) press();
      drag = false;
    };
    el.onwheel = (e) => {
      e.preventDefault();
      if (e.timeStamp - last < 100) return;
      last = e.timeStamp;
      rotate(e.deltaY > 0 ? -1 : 1);
    };
  }
  dial(channel, turn, () => turn(1));
  dial(
    volume,
    (d) => adjust(d * 0.05),
    () => {
      if (on) {
        tick();
        muted = !muted;
        video.muted = muted;
        show(muted ? 'MUTE' : 'VOL ' + Math.round(level * 100));
      }
    },
  );
  const time = (n: number) =>
    Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0');
  video.ontimeupdate = () => {
    if (video.duration)
      sliders[1].value = String((video.currentTime / video.duration) * 1000);
  };
  function picture() {
    const [speed, , light, contrast, color] = sliders.map((s) => +s.value);
    video.defaultPlaybackRate = video.playbackRate = speed / 100;
    video.style.filter = `brightness(${light}%) contrast(${contrast}%) saturate(${color}%)`;
  }
  sliders.forEach(
    (s, i) =>
      (s.oninput = () => {
        if (i === 1) {
          if (Number.isFinite(video.duration)) {
            video.currentTime = (video.duration * +s.value) / 1000;
            show(time(video.currentTime) + ' / ' + time(video.duration));
          }
        } else {
          picture();
          show(
            i === 0
              ? +s.value / 100 + '×'
              : s.parentElement!.textContent + ' ' + s.value + '%',
          );
        }
      }),
  );
  get('.panel button').onclick = () => {
    sliders.forEach((s, i) => {
      if (i !== 1) s.value = '100';
    });
    picture();
    level = 0.65;
    adjust(0);
    show('RESET');
  };
  function enter() {
    video.poster = films[0].cover!;
    video.src = films[0].src;
    index = steps = 0;
    channel.style.setProperty('--angle', '0deg');
    video.volume = gain ? 1 : level * 0.24;
    volume.style.setProperty('--angle', level * 270 - 135 + 'deg');
    on = false;
    muted = false;
    blocked = false;
    switchPower();
  }
  window.addEventListener('pagehide', () => {
    wanted = false;
    video.pause();
    void audio?.suspend();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      focus(false);
      void audio?.resume();
      if (!tv.hidden) enter();
      else video.removeAttribute('src');
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) video.pause();
    else start();
  });
  tv.hidden = true;
  function setVisible(visible: boolean) {
    if (tv.hidden === !visible) return;
    if (!visible && near) focus(false);
    tv.hidden = !visible;
    if (visible && !video.hasAttribute('src')) enter();
    else if (visible) void start();
    else video.pause();
  }
  return { near: () => near, approach: () => focus(true), track, setVisible };
}
