import * as T from 'three';

export function environment(
  scene: T.Scene,
  home: HTMLButtonElement,
  camera: T.PerspectiveCamera,
) {
  const ambient = { value: 1 };
  function asteroid(detail: number) {
    const rock = new T.IcosahedronGeometry(1, detail);
    const vertices = rock.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i),
        y = vertices.getY(i),
        z = vertices.getZ(i);
      const r =
        1 +
        0.16 * Math.sin(4 * x + y) * Math.cos(5 * z) +
        0.09 * Math.cos(8 * y - 4 * z) +
        0.036 * Math.sin(16 * x + Math.cos(11 * y)) * Math.cos(13 * z + 8 * y);
      vertices.setXYZ(i, x * r, y * r, z * r);
    }
    rock.computeVertexNormals();
    return rock;
  }
  const material = new T.ShaderMaterial({
    uniforms: { ambient },
    vertexShader: `
      varying vec3 p;
      varying float diffuse;
      void main(){
        p=position;
        mat3 m=mat3(instanceMatrix);
        vec3 n=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
        diffuse=max(0.,dot(n,normalize(vec3(-.84,.57,.38))));
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float ambient;
      varying vec3 p;
      varying float diffuse;
      void main(){
        float grain=fract(sin(dot(floor(p*53.),vec3(17.3,75.6,42.1)))*43758.5);
        vec3 basalt=vec3(.51,.48,.45)*(.65+.35*grain+.09*sin(p.y*32.+sin(9.*p.x)));
        gl_FragColor=vec4(ambient*(vec3(.035,.044,.065)+basalt*diffuse),1.);
      }`,
  });
  const debris = new T.InstancedMesh(asteroid(3), material, 54);
  debris.frustumCulled = false;
  debris.instanceMatrix.setUsage(T.DynamicDrawUsage);
  // A separate, more detailed rock stays aligned with the native return button.
  const marker = new T.InstancedMesh(asteroid(16), material.clone(), 1);
  marker.frustumCulled = false;
  marker.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(marker);
  let markerRadius = 0,
    hover = 0;
  const dummy = new T.Object3D();
  // Small families of fragments, with a few isolated larger rocks.
  const fragments = Array.from({ length: debris.count }, (_, i) => {
    const [x, y, size] = [
      [-0.425, -0.245, 0.024],
      [0.405, 0.055, 0.015],
      [-0.305, 0.345, 0.01],
      [0.235, -0.38, 0.018],
      [-0.075, -0.09, 0.007],
      [0.095, 0.31, 0.006],
    ][i % 6];
    const spread = i < 6 ? 0 : Math.random() - 0.5;
    return {
      x: x + spread * 0.28,
      y: y + spread * 0.135 + (i < 6 ? 0 : (Math.random() - 0.5) * 0.09),
      radius: i < 6 ? size : 0.0015 + Math.random() ** 3 * 0.005,
      depth: 0.23 + Math.random() * 0.64,
      phase: Math.random() * Math.PI * 2,
    };
  });
  const field = new T.BufferGeometry();
  const stars = new T.Points(
    field,
    new T.PointsMaterial({
      size: 1.45,
      sizeAttenuation: false,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      blending: T.AdditiveBlending,
    }),
  );
  const coords = new T.BufferAttribute(new Float32Array(460 * 3), 3);
  const colors = coords.clone();
  field.setAttribute('position', coords);
  field.setAttribute('color', colors);
  const seeds = Array.from({ length: coords.count }, (_, i) => {
    const v = 0.12 + 0.67 * Math.random() ** 4;
    colors.setXYZ(i, v * 0.78, v * 0.87, v);
    return {
      x: Math.random() - 0.5,
      y: Math.random() - 0.5,
      z: 1.3 + Math.random() * 2,
    };
  });
  const streak = new T.Mesh(
    new T.PlaneGeometry(),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { strength: { value: 0 } },
      vertexShader: `varying vec2 st;
    void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 st;
    uniform float strength;
    void main(){
      float y=abs(st.y-.5);
      float head=exp(-length(vec2((st.x-.94)*14.,y))*13.);
      float tail=pow(st.x,2.)*exp(-y*21.)*(1.-smoothstep(.935,.95,st.x));
      gl_FragColor=vec4(vec3(.72,.86,1.),strength*(head+tail));
    }`,
    }),
  );
  scene.add(debris, stars, streak);
  let width = 0,
    height = 0,
    distance = 0,
    next = 4,
    origin = 0.28,
    altitude = 0.36,
    angle = -2.65;
  function resize(w: number, h: number, d: number) {
    width = w;
    height = h;
    distance = d;
    const box = home.getBoundingClientRect();
    markerRadius = box.width * 0.35;
    marker.position.set(
      box.left + box.width / 2 - w / 2,
      h / 2 - box.top - box.height / 2,
      0,
    );
    seeds.forEach(({ x, y, z }, i) =>
      coords.setXYZ(i, x * w * 1.18 * z, y * h * 1.18 * z, (1 - z) * d),
    );
    coords.needsUpdate = true;
    field.computeBoundingSphere();
  }
  function update(time: number, dt: number, focused: boolean) {
    ambient.value +=
      ((focused ? 0.32 : 1) - ambient.value) * (1 - Math.exp(-3 * dt));
    stars.material.opacity = 0.56 * ambient.value;
    stars.rotation.z = time * 0.00045;
    const unit = Math.min(width, height);
    fragments.forEach(({ x, y, radius, depth, phase }, i) => {
      const a = (time * 0.005) / (depth + 0.5);
      const u = x * Math.cos(a) - y * Math.sin(a),
        v = x * Math.sin(a) + y * Math.cos(a);
      dummy.position.set(
        width * u * (1 + depth),
        height * v * (1 + depth),
        -distance * depth,
      );
      dummy.rotation.set(phase + time * 0.041, time * 0.063 + phase * 3, phase);
      dummy.scale
        .set(1.25, 0.74 + 0.16 * Math.cos(phase), 0.87)
        .multiplyScalar(unit * radius * (1 + depth));
      dummy.updateMatrix();
      debris.setMatrixAt(i, dummy.matrix);
    });
    debris.instanceMatrix.needsUpdate = true;
    hover +=
      (Number(home.matches(':hover,:focus-visible')) - hover) *
      (1 - Math.exp(-7 * dt));
    marker.position.z = camera.position.z - distance;
    marker.material.uniforms.ambient.value = 1.72 + 0.48 * hover;
    dummy.position.set(0, 0, 0);
    dummy.rotation.set(0.35 + time * 0.05, 0.8 + time * 0.09, 0.5);
    dummy.scale
      .set(1.08, 0.81, 0.96)
      .multiplyScalar(markerRadius * (1 + 0.14 * hover));
    dummy.updateMatrix();
    marker.setMatrixAt(0, dummy.matrix);
    marker.instanceMatrix.needsUpdate = true;
    const t = (time - next) / 1.25;
    streak.visible = t >= 0 && t < 1;
    if (streak.visible) {
      const length = unit * 0.48 * t;
      streak.position.set(
        2 * (width * origin + length * Math.cos(angle)),
        2 * (height * altitude + length * Math.sin(angle)),
        -distance,
      );
      streak.rotation.z = angle;
      streak.scale.set(unit * 0.4, 24, 1);
      streak.material.uniforms.strength.value =
        ambient.value * Math.sin(Math.PI * t) * 0.85;
    } else if (t >= 1) {
      next = time + 14 + Math.random() * 22;
      const side = Math.random() < 0.5 ? 1 : -1;
      origin = side * (0.12 + Math.random() * 0.27);
      altitude = 0.18 + 0.25 * Math.random();
      const slope = 0.32 + Math.random() * 0.52;
      angle = side > 0 ? slope - Math.PI : -slope;
    }
  }
  function dispose() {
    marker.dispose();
    debris.dispose();
    for (const mesh of [marker, debris, stars, streak]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
  return { resize, update, dispose };
}
