import { environment } from './space-environment';
import * as T from 'three';
import life from '../assets/orbit/life.webp';
import thoughts from '../assets/orbit/thoughts.webp';
import room from '../assets/orbit/room.webp';
import journey from '../assets/orbit/journey.webp';
import sky from '../assets/orbit/sky.webp';

const worlds = [
  // Left to right, in the same order as the navigation links.
  {
    key: 'moments',
    map: life,
    size: 0.073,
    spinSeconds: 126,
  },
  {
    key: 'life',
    map: thoughts,
    size: 0.067,
    spinSeconds: 158,
  },
  {
    key: 'room',
    map: room,
    size: 0.07,
    spinSeconds: 143,
  },
  {
    key: 'travel',
    map: journey,
    size: 0.068,
    spinSeconds: 110,
  },
];

function surface(map: T.Texture, ringed: boolean, amber: boolean) {
  return new T.ShaderMaterial({
    uniforms: {
      atlas: { value: map },
      amber: { value: amber },
      lightness: { value: 1 },
      ringed: { value: ringed },
    },
    vertexShader: `
 varying vec3 n,eye;
 varying vec2 st;
 void main(){
   vec4 p=modelViewMatrix*vec4(position,1.);
   eye=-p.xyz; n=normalMatrix*normal; st=uv;
   gl_Position=projectionMatrix*p;
 }`,
    fragmentShader: `
 varying vec3 n,eye;
 varying vec2 st;
 uniform sampler2D atlas;
 uniform float lightness;
 uniform bool ringed, amber;
 void main(){
   vec3 N=normalize(n), L=normalize(vec3(-.84,.57,.38));
   float day=dot(N,L);
   vec3 albedo=texture2D(atlas,st).rgb;
   if(amber) albedo=mix(vec3(.14,.065,.044),vec3(1.,.74,.48),pow(albedo.b,.85));
   float light=pow(max(day,0.),.62);
   if(ringed){
     vec3 axis=normalize(vec3(-.34,.89,.30));
     float t=-dot(N,axis)/dot(L,axis);
     float r=length(N+t*L);
     if(t>0.)light*=1.-.58*smoothstep(1.23,1.34,r)*(1.-smoothstep(1.87,2.,r));
   }
   float rim=pow(1.-max(dot(N,normalize(eye)),0.),3.);
   vec3 color=albedo*(.046+1.14*light)+vec3(.005,.012,.031);
   color+=rim*(.08+.54*smoothstep(-.38,.55,day))*mix(albedo,vec3(.76,.88,1.),.46);
   gl_FragColor=vec4(color*lightness,1.);
 }`,
  });
}

function rings() {
  const mesh = new T.Mesh(
    new T.RingGeometry(1.23, 2, 160),
    new T.ShaderMaterial({
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      uniforms: { lightness: { value: 1 } },
      vertexShader: `varying vec3 p;
 void main(){p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 p;
 uniform float lightness;
 void main(){
 float r=length(p);
 float bands=.64+.11*sin(89.*r)+.09*sin(314.*r)+.07*sin(43.*r);
 float alpha=bands*smoothstep(1.23,1.47,r)*(1.-smoothstep(1.93,2.,r));
 alpha*=mix(.12,1.,smoothstep(.013,.021,abs(r-1.73)));
 if(r>1.74)alpha*=.62;
 vec3 l=normalize(vec3(-.58,-.10,.81));
 float t=max(0.,-dot(p,l));
 float shadow=.2+.8*smoothstep(.95,1.04,length(p+t*l));
 gl_FragColor=vec4(vec3(1.,.84,.62)*lightness*shadow,alpha);
 }`,
    }),
  );
  mesh.quaternion.setFromUnitVectors(
    new T.Vector3(0, 0, 1),
    new T.Vector3(-0.34, 0.89, 0.3).normalize(),
  );
  return mesh;
}

export async function start(
  root: HTMLElement,
  signal: AbortSignal,
  fail: () => void,
) {
  const canvas = root.querySelector('canvas')!;
  const loader = new T.TextureLoader();
  const maps = worlds.map((w) => loader.loadAsync(w.map.src));
  signal.addEventListener(
    'abort',
    () =>
      maps.forEach((m) =>
        m.then(
          (t) => t.dispose(),
          () => {},
        ),
      ),
    { once: true },
  );
  const textures = await Promise.all(maps);
  if (signal.aborted) return;
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(40, 1, 1, 30000);
  const surroundings = environment(
    scene,
    root.querySelector<HTMLAnchorElement>('.universe-home')!,
    camera,
  );
  const sphere = new T.SphereGeometry(1, 64, 40);
  const options = { signal };
  let vertical = false,
    width = 0,
    height = 0,
    distance = 0,
    frame = 0;
  const bodies = worlds.map((w, i) => {
    const group = new T.Group();
    const planet = new T.Mesh(sphere, surface(textures[i], i === 3, w.key === 'room'));
    // Apply the axial tilt after spinning around the local north pole.
    planet.rotation.order = 'ZYX';
    planet.rotation.z = [-0.29, 0.44, -0.56, 0.36][i];
    const ring = i === 3 ? rings() : null;
    group.add(planet);
    if (ring) group.add(ring);
    scene.add(group);
    const link = root.querySelector<HTMLAnchorElement>(
      '[data-i18n="' + w.key + '"]',
    )!;
    link.setAttribute('aria-label', link.textContent!.trim());
    return {
      w,
      group,
      planet,
      ring,
      anchor: new T.Vector3(),
      link,
      approach: 0,
      x: 0,
      y: 0,
      r: 0,
    };
  });
  function resize() {
    width = root.clientWidth;
    height = root.clientHeight;
    vertical = getComputedStyle(root).getPropertyValue('--vertical-orbit').trim() === '1';
    distance = Math.max(width, height) * 1.52;
    camera.fov = (2 * Math.atan(height / (2 * distance)) * 180) / Math.PI;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, 1.65, Math.sqrt(2400000 / (width * height))),
    );
    renderer.setSize(width, height, false);
    surroundings.resize(width, height, distance);
    if (vertical) {
      const span = Math.min(height, width * 2.5);
      bodies.forEach((b, i) => {
        b.anchor.set(0, (0.375 - i * 0.25) * height + (height > width ? height * 0.02 : 0), 0);
        b.group.scale.setScalar(b.w.size * span);
      });
      return;
    }
    // Extra space on the right keeps the outer edge of Journey's ring in view.
    const span = Math.min(width, height * 2.35);
    bodies.forEach((b, i) => {
      b.anchor.set((i * 0.235 - 0.38) * span, 0, 0);
      b.group.scale.setScalar(b.w.size * span);
    });
  }
  resize();
  window.addEventListener('resize', resize, options);
  canvas.addEventListener('webglcontextlost', fail, options);
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame);
      sphere.dispose();
      surroundings.dispose();
      for (const b of bodies) {
        b.planet.material.dispose();
        b.ring?.geometry.dispose();
        b.ring?.material.dispose();
        b.link.removeAttribute('style');
        b.link.removeAttribute('aria-label');
      }
      renderer.dispose();
      canvas.width = canvas.height = 1;
      root.style.removeProperty('background-image');
    },
    { once: true },
  );

  type Body = (typeof bodies)[number];
  let selected: Body | null = null,
    destination: Body | null = null,
    touch = false;
  let mx = 0,
    my = 0,
    px = 0,
    py = 0;
  function select(next: Body | null) {
    if (destination || next === selected) return;
    selected?.link.classList.remove('near');
    selected = next;
    next?.link.classList.add('near');
  }
  root.addEventListener(
    'pointerdown',
    (e) => {
      touch = e.pointerType !== 'mouse';
      if (touch && !(e.target as Element).closest('a')) select(null);
    },
    options,
  );
  root.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return;
      touch = false;
      mx = e.clientX / width - 0.5;
      my = e.clientY / height - 0.5;
      // Keep the projected disc captured while the camera settles.
      if (
        selected &&
        Math.hypot(e.clientX - selected.x, e.clientY - selected.y) <
          selected.r + 12
      )
        return;
      select(bodies.find((b) => b.link.contains(e.target as Node)) ?? null);
    },
    options,
  );
  root.addEventListener(
    'pointerleave',
    () => {
      if (!touch) select(null);
    },
    options,
  );
  for (const b of bodies) {
    b.link.addEventListener(
      'focus',
      () => {
        if (b.link.matches(':focus-visible') && !touch) select(b);
      },
      options,
    );
    b.link.addEventListener(
      'blur',
      () => {
        if (!touch) select(null);
      },
      options,
    );
    b.link.addEventListener(
      'click',
      (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (destination) return;
        if (!vertical && touch && selected !== b && e.detail) {
          select(b);
          return;
        }
        select(b);
        destination = b;
        root.querySelector('output')!.textContent =
          (document.documentElement.lang === 'en' ? 'Opening ' : '正在前往') +
          b.link.textContent + '…';
        root.classList.add('departing');
      },
      // Cancel before the shared navigation handler marks a first tap as a page load.
      { ...options, capture: true },
    );
  }
  root.style.backgroundImage = 'url("' + sky.src + '")';
  root.classList.remove('still');
  root.classList.add('flying');
  let last = performance.now(),
    elapsed = 0,
    travel = 0;
  const project = new T.Vector3();
  function render(now: number) {
    frame = requestAnimationFrame(render);
    if (document.hidden || now - last < 1000 / 65) return;
    const dt = Math.min(0.07, (now - last) / 1000);
    last = now;
    elapsed += dt;
    px += (mx - px) * (1 - Math.exp(-3 * dt));
    py += (my - py) * (1 - Math.exp(-3 * dt));
    const unit = Math.min(width, height);
    root.style.backgroundPosition = 50 + px * 2 + '% ' + (50 + py * 2) + '%';
    const intro = Math.pow(Math.max(0, 1 - elapsed / 1.85), 3);
    camera.position.set(0, 0, distance * (1 + 0.55 * intro));
    for (const b of bodies) {
      const active = b === selected;
      b.approach += ((active ? 1 : 0) - b.approach) * (1 - Math.exp(-3.6 * dt));
      b.planet.rotation.y += (dt * Math.PI * 2) / b.w.spinSeconds;
      // Move along the eye ray, shifting inward only for edge clearance.
      const focusRadius = Math.min(
        unit * 0.22,
        width * (b.ring ? 0.112 : 0.144),
      );
      const nearDepth = b.group.scale.x / focusRadius;
      const limit = width * 0.48 - focusRadius * (b.ring ? 1.98 : 1.04);
      const x = T.MathUtils.clamp(
        (b.anchor.x * distance) / camera.position.z,
        -limit,
        limit,
      );
      project.set(x * nearDepth, 0, camera.position.z - nearDepth * distance);
      b.group.position.copy(b.anchor).lerp(project, b.approach);
      const light = selected && !active ? 0.43 : 1;
      const u = b.planet.material.uniforms.lightness;
      u.value += (light - u.value) * (1 - Math.exp(-4 * dt));
      if (b.ring) b.ring.material.uniforms.lightness.value = u.value;
    }
    if (destination) {
      travel = Math.min(1, travel + dt / 1.45);
      const target = destination.group.position;
      const end =
        1 -
        (destination.group.scale.x * 1.02) / camera.position.distanceTo(target);
      camera.position.x +=
        (target.x - camera.position.x) * T.MathUtils.smoothstep(travel, 0, 1);
      camera.position.y +=
        (target.y - camera.position.y) * T.MathUtils.smoothstep(travel, 0, 1);
      camera.position.z += (target.z - camera.position.z) * end * travel ** 2;
      root.style.setProperty(
        '--black',
        String(Math.max(0, (travel - 0.72) / 0.28)),
      );
      if (travel === 1) {
        cancelAnimationFrame(frame);
        location.assign(destination.link.href);
        return;
      }
    }
    camera.updateMatrixWorld();
    for (const b of bodies) {
      if (b.group.position.z >= camera.position.z) {
        b.link.style.visibility = 'hidden';
        continue;
      }
      project.copy(b.group.position).project(camera);
      b.x = ((project.x + 1) * width) / 2;
      b.y = ((1 - project.y) * height) / 2;
      b.r = Math.max(
        23,
        (b.group.scale.x * distance) / (camera.position.z - b.group.position.z),
      );
      const diameter = 2 * b.r;
      const layer =
        selected === b ? 99999 : Math.round(3 * distance + b.group.position.z);
      b.link.style.cssText = `width:${diameter}px;height:${diameter}px;transform:translate3d(${b.x - b.r}px,${b.y - b.r}px,0);z-index:${layer}`;
    }
    surroundings.update(elapsed, dt, !!selected);
    renderer.render(scene, camera);
  }
  frame = requestAnimationFrame(render);
}
