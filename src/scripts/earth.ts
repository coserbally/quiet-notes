import * as T from 'three';
const space = document.querySelector<HTMLElement>('.space[data-src]');
if (space)
  new IntersectionObserver(([entry], observer) => {
    if (entry.isIntersecting) {
      observer.disconnect();
      start(space);
    }
  }).observe(space);
function start(root: HTMLElement) {
  const canvas = root.querySelector('canvas')!;
  const rows = [
    ...root.parentElement!.querySelectorAll<HTMLButtonElement>('[data-point]'),
  ];
  const lights = [...root.querySelectorAll<HTMLButtonElement>('.light')];
  const controls = root.querySelectorAll<HTMLButtonElement>('.controls button');
  const coords = rows.map((b) => b.dataset.point!.split(',').map(Number));
  const rad = Math.PI / 180;
  const vectors = coords.map(
    ([x, y]) =>
      new T.Vector3(
        Math.cos(y * rad) * Math.cos(x * rad),
        Math.sin(y * rad),
        -Math.cos(y * rad) * Math.sin(x * rad),
      ),
  );
  if (!canvas.getContext('webgl2')) {
    canvas.style.background = 'url(' + root.dataset.src + ') center/100% 100%';
    root.querySelector<HTMLElement>('.controls')!.hidden = true;
    coords.forEach(([x, y], i) => {
      lights[i].hidden = false;
      lights[i].style.left = (x + 180) / 3.6 + '%';
      lights[i].style.top = (90 - y) / 1.8 + '%';
      rows[i].onclick = lights[i].onclick = () => select(i);
    });
    return;
  }
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.z = 3;
  const material = new T.MeshPhongMaterial({
    color: 0x19528b,
    shininess: 8,
    specular: 0x101c28,
  });
  const earth = new T.Mesh(new T.SphereGeometry(1, 128, 96), material);
  const sun = new T.DirectionalLight(0xfffaff, 2.35);
  sun.position.set(-2, 3, 4);
  scene.add(earth, sun, new T.AmbientLight(0xbadfff, 1.5));
  let lon = 116,
    lat = 22,
    zoom = 0.86,
    frame = 0;
  function draw() {
    earth.rotation.set(lat * rad, (-90 - lon) * rad, 0, 'XYZ');
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    vectors.forEach((v, i) => {
      const p = v.clone().applyQuaternion(earth.quaternion);
      const b = lights[i];
      b.hidden = p.z < 0;
      b.style.left = (1 + p.x * zoom) * 50 + '%';
      b.style.top = (1 - p.y * zoom) * 50 + '%';
    });
  }
  new ResizeObserver(() => {
    if (root.clientWidth) {
      renderer.setSize(root.clientWidth, root.clientWidth, false);
      draw();
    }
  }).observe(root);
  new T.TextureLoader().load(root.dataset.src!, (texture) => {
    texture.colorSpace = T.SRGBColorSpace;
    material.map = texture;
    material.color.set(0xffffff);
    material.needsUpdate = true;
    draw();
  });
  function select(i: number) {
    rows.forEach((b, j) => {
      b.setAttribute('aria-pressed', String(i === j));
      lights[j].classList.toggle('active', i === j);
    });
  }
  function fly(x: number, y: number, z: number) {
    cancelAnimationFrame(frame);
    const start = performance.now(),
      a = lon,
      b = lat,
      c = zoom,
      delta = T.MathUtils.euclideanModulo(x - a + 180, 360) - 180;
    const move = (now: number) => {
      const t = matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 1
        : T.MathUtils.smoothstep(now - start, 0, 850);
      lon = a + delta * t;
      lat = b + (y - b) * t;
      zoom = c + (z - c) * t;
      draw();
      if (t < 1) frame = requestAnimationFrame(move);
    };
    frame = requestAnimationFrame(move);
  }
  coords.forEach(
    ([x, y], i) =>
      (rows[i].onclick = lights[i].onclick =
        () => {
          select(i);
          fly(x, y, 1.56);
        }),
  );
  function scale(f: number) {
    cancelAnimationFrame(frame);
    zoom = T.MathUtils.clamp(zoom * f, 0.68, 3.5);
    draw();
  }
  controls[0].onclick = () => scale(1.3);
  controls[1].onclick = () => scale(1 / 1.3);
  controls[2].onclick = () => {
    select(-1);
    fly(116, 22, 0.86);
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    scale(Math.exp(-e.deltaY * 0.0015));
  };
  const fingers = new Map<number, T.Vector2>();
  canvas.onpointerdown = (e) => {
    cancelAnimationFrame(frame);
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, new T.Vector2(e.clientX, e.clientY));
  };
  canvas.onlostpointercapture = (e) => fingers.delete(e.pointerId);
  canvas.onpointermove = (e) => {
    const prev = fingers.get(e.pointerId);
    if (!prev) return;
    const other = [...fingers.values()].find((v) => v !== prev),
      next = new T.Vector2(e.clientX, e.clientY);
    if (other)
      scale(next.distanceTo(other) / Math.max(1, prev.distanceTo(other)));
    else {
      const factor = 128 / (root.clientWidth * zoom);
      lon -= (next.x - prev.x) * factor;
      lat = T.MathUtils.clamp(lat + (next.y - prev.y) * factor, -90, 90);
      draw();
    }
    fingers.set(e.pointerId, next);
  };
}
