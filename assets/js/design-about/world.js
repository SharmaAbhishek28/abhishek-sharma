/* Abhishek's About page in 3D (phase 2 of experimental-assets/plans/abhishek-about.md).
   itomdev.com's mechanics in the Design loop's own lines: a giant sketchbook on a table is the door; open it and the
   corridor drawn on its first page is the world. The gesture walks the camera (GSAP's Observer, through
   ScrollTrigger.observe), never the scrollbar. Doors are the page's sections: the first click faces a door, the second
   opens it and its real HTML text slides in. The corridor ends in double doors under the footer's line, which open
   back onto its start.

   Everything is a line with a little boil (the wobble steps eight times a second, as hand-drawn film does). The logo
   and the tool stickers are the files in assets/img, never redrawn. The whole page underneath is plain HTML, so with
   no WebGL, a phone, reduced motion or "Read it as a page", the plain page is what you get. */

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';
const root = document.documentElement;

const fallBack = (err) => {
  if (err) console.warn('[about] showing the plain page:', err);
  root.classList.remove('ba-3d', 'ba-in', 'ba-panel');
  document.querySelector('.ba-load')?.remove();
};

if (root.classList.contains('ba-3d')) {
  start().catch(fallBack);
} else if (root.classList.contains('ba-can3d')) {
  // the reader chose the plain page: offer the sketchbook back
  const cover = document.querySelector('.ba-cover');
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'ba-back3d'; b.textContent = 'Open the 3D sketchbook';
  b.addEventListener('click', () => { sessionStorage.removeItem('ba-plain'); location.reload(); });
  cover?.appendChild(b);
}

async function start() {
  const gsap = window.gsap, ST = window.ScrollTrigger;
  if (!gsap || !ST) throw new Error('GSAP missing');
  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) throw new Error('no WebGL');

  const T = await import(THREE_URL);
  await Promise.all([document.fonts.load('250 120px Canela'), document.fonts.load('400 60px Outfit'), document.fonts.load('500 60px Outfit')]).catch(() => {});

  const INK = new T.Color('#1F1F1F'), BLUE = new T.Color('#0080FF');
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);

  /* ------------------------------------------------------------------ the stage */
  const stage = document.createElement('div');
  stage.className = 'ba-stage';
  stage.setAttribute('aria-hidden', 'true');
  document.body.prepend(stage);
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  stage.appendChild(renderer.domElement);
  const camera = new T.PerspectiveCamera(35, 1, 0.05, 120);
  const resize = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
  resize(); addEventListener('resize', resize);

  /* ------------------------------------------------------------------ materials */
  const mats = [];
  const LINE_V = `
    attribute float aT; attribute float aSeed;
    uniform float uTime; uniform float uWob;
    varying float vT; varying float vD;
    void main() {
      vec3 p = position;
      p += uWob * vec3(sin(uTime * 13.0 + aSeed * 41.0 + position.y * 9.0),
                       sin(uTime * 11.0 + aSeed * 17.0 + position.z * 9.0),
                       sin(uTime * 7.0 + aSeed * 29.0 + position.x * 9.0));
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vD = -mv.z; vT = aT;
      gl_Position = projectionMatrix * mv;
    }`;
  const LINE_F = `
    uniform float uDraw, uMix, uOpacity, uNear, uFar; uniform vec3 uA, uB;
    varying float vT; varying float vD;
    void main() {
      if (vT > uDraw) discard;
      float f = 1.0 - smoothstep(uNear, uFar, vD);
      gl_FragColor = vec4(mix(uA, uB, uMix), uOpacity * f);
    }`;
  const lineMat = ({ opacity = 1, far = 60, draw = 0, color = INK, wob = 0.008 } = {}) => {
    const m = new T.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uWob: { value: wob }, uDraw: { value: draw }, uA: { value: color.clone() }, uB: { value: BLUE.clone() }, uMix: { value: 0 }, uOpacity: { value: opacity }, uNear: { value: far * 0.45 }, uFar: { value: far } },
      vertexShader: LINE_V, fragmentShader: LINE_F, transparent: true, depthWrite: false,
    });
    mats.push(m); return m;
  };
  // a plane whose texture is only an alpha mask, coloured by the same ink-to-blue mix as the lines
  const tintMat = (tex, { far = 60 } = {}) => new T.ShaderMaterial({
    uniforms: { map: { value: tex }, uA: { value: INK.clone() }, uB: { value: BLUE.clone() }, uMix: { value: 0 }, uOpacity: { value: 0 }, uNear: { value: far * 0.45 }, uFar: { value: far } },
    vertexShader: 'varying vec2 vUv; varying float vD; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D map; uniform vec3 uA, uB; uniform float uMix, uOpacity, uNear, uFar; varying vec2 vUv; varying float vD; void main(){ vec4 t = texture2D(map, vUv); float f = 1.0 - smoothstep(uNear, uFar, vD); gl_FragColor = vec4(mix(uA, uB, uMix), t.a * uOpacity * f); }',
    transparent: true, depthWrite: false, side: T.DoubleSide,
  });

  /* ------------------------------------------------------------------ drawing in lines */
  class Sketch {
    constructor() { this.polys = []; }
    poly(pts, closed = false) {
      if (closed) pts = [...pts, pts[0]];
      const out = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], n = Math.ceil(a.distanceTo(b) / 1.5);
        for (let k = 1; k <= n; k++) out.push(a.clone().lerp(b, k / n));
      }
      this.polys.push(out); return this;
    }
    line(a, b) { return this.poly([a, b]); }
    // every stroke twice, the second a little off, so it reads as drawn rather than plotted
    build(mat, { passes = 2, jit = 0.025 } = {}) {
      const pos = [], ts = [], seeds = [];
      for (let pass = 0; pass < passes; pass++) {
        const segs = []; let total = 0;
        for (const pl of this.polys) {
          const s = Math.random();
          const pts = pl.map((p) => pass ? p.clone().add(V(rand(-jit, jit), rand(-jit, jit), rand(-jit, jit))) : p);
          for (let i = 0; i < pts.length - 1; i++) { const len = pts[i].distanceTo(pts[i + 1]); segs.push([pts[i], pts[i + 1], s, len]); total += len; }
        }
        let acc = 0;
        for (const [a, b, s, len] of segs) {
          pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
          ts.push(acc / total, (acc + len) / total); acc += len;
          seeds.push(s, s);
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('aT', new T.Float32BufferAttribute(ts, 1));
      g.setAttribute('aSeed', new T.Float32BufferAttribute(seeds, 1));
      return new T.LineSegments(g, mat);
    }
    // points spread evenly along the strokes, for the dots to gather on
    samples(n) {
      const segs = []; let total = 0;
      for (const pl of this.polys) for (let i = 0; i < pl.length - 1; i++) { const l = pl[i].distanceTo(pl[i + 1]); segs.push([pl[i], pl[i + 1], l]); total += l; }
      const out = [];
      for (let k = 0; k < n; k++) {
        let d = (k + Math.random() * 0.5) / n * total, j = 0;
        while (j < segs.length - 1 && d > segs[j][2]) { d -= segs[j][2]; j++; }
        const [a, b, l] = segs[j];
        out.push(a.clone().lerp(b, l ? Math.min(1, d / l) : 0));
      }
      return out;
    }
  }
  const circle = (c, r, plane = 'xz', n = 40, a0 = 0, a1 = TAU) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * i / n, u = Math.cos(a) * r, v = Math.sin(a) * r;
      pts.push(plane === 'xz' ? V(c.x + u, c.y, c.z + v) : plane === 'xy' ? V(c.x + u, c.y + v, c.z) : V(c.x, c.y + v, c.z + u));
    }
    return pts;
  };
  const box = (sk, w, h, d, c = V(0, 0, 0)) => {
    const x0 = c.x - w / 2, x1 = c.x + w / 2, y0 = c.y - h / 2, y1 = c.y + h / 2, z0 = c.z - d / 2, z1 = c.z + d / 2;
    sk.poly([V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1)], true);
    sk.poly([V(x0, y1, z0), V(x1, y1, z0), V(x1, y1, z1), V(x0, y1, z1)], true);
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) sk.line(V(x, y0, z), V(x, y1, z));
    return sk;
  };

  /* ------------------------------------------------------------------ text and pictures */
  const textTex = (text, font, { pad = 24 } = {}) => {
    const c = document.createElement('canvas'), x = c.getContext('2d');
    const px = +font.match(/(\d+)px/)[1];
    x.font = font; const w = x.measureText(text).width;
    c.width = Math.ceil(w + pad * 2); c.height = Math.ceil(px * 1.35 + pad * 2);
    x.font = font; x.fillStyle = '#000'; x.textBaseline = 'middle'; x.fillText(text, pad, c.height / 2);
    const t = new T.CanvasTexture(c); t.anisotropy = 8;
    return { tex: t, aspect: c.width / c.height };
  };
  const imgTex = (src, size = 512) => new Promise((ok) => {
    const im = new Image(); im.width = size; im.height = size;
    im.onload = () => { const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d').drawImage(im, 0, 0, size, size); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; ok(t); };
    im.onerror = () => ok(null);
    im.src = src;
  });
  const plane = (mat, w, h) => new T.Mesh(new T.PlaneGeometry(w, h), mat);
  const label = (text, font, h, opts) => { const { tex, aspect } = textTex(text, font); const m = tintMat(tex, opts); const mesh = plane(m, h * aspect, h); return { mesh, mat: m, w: h * aspect }; };

  /* ------------------------------------------------------------------ the dots (How I work's, in 3D) */
  class Dust {
    constructor(scene, n, area) {
      this.n = n; this.area = area;
      this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) this.respawn(i, true);
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(this.p, 3));
      this.mat = new T.ShaderMaterial({
        uniforms: { uColor: { value: BLUE.clone() }, uOpacity: { value: 0 }, uSize: { value: 2.4 * renderer.getPixelRatio() } },
        vertexShader: 'uniform float uSize; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp(uSize * 9.0 / -mv.z, 1.0, uSize * 1.15); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform vec3 uColor; uniform float uOpacity; void main(){ if (length(gl_PointCoord - 0.5) > 0.5) discard; gl_FragColor = vec4(uColor, uOpacity); }',
        transparent: true, depthWrite: false,
      });
      this.points = new T.Points(g, this.mat); this.points.frustumCulled = false;
      scene.add(this.points);
    }
    respawn(i, any) {
      const a = this.area(), j = i * 3;
      this.p[j] = rand(a.x0, a.x1); this.p[j + 1] = rand(a.y0, a.y1); this.p[j + 2] = any ? rand(a.z0, a.z1) : (Math.random() < 0.5 ? a.z0 : a.z1);
      this.v[j] = this.v[j + 1] = this.v[j + 2] = 0;
    }
    update(targets) {
      const a = this.area(), k = targets ? Math.min(this.n, 460) : 0;
      for (let i = 0; i < this.n; i++) {
        const j = i * 3;
        if (i < k) {
          const t = targets[i % targets.length];
          this.v[j] += (t.x - this.p[j]) * 0.02; this.v[j + 1] += (t.y - this.p[j + 1]) * 0.02; this.v[j + 2] += (t.z - this.p[j + 2]) * 0.02;
          this.v[j] *= 0.86; this.v[j + 1] *= 0.86; this.v[j + 2] *= 0.86;
        } else {
          this.v[j] += rand(-0.0015, 0.0015); this.v[j + 1] += rand(-0.0015, 0.0015); this.v[j + 2] += rand(-0.0015, 0.0015);
          this.v[j] *= 0.985; this.v[j + 1] *= 0.985; this.v[j + 2] *= 0.985;
        }
        this.p[j] += this.v[j]; this.p[j + 1] += this.v[j + 1]; this.p[j + 2] += this.v[j + 2];
        if (i >= k && (this.p[j] < a.x0 - 1 || this.p[j] > a.x1 + 1 || this.p[j + 1] < a.y0 - 1 || this.p[j + 1] > a.y1 + 1 || this.p[j + 2] < a.z0 - 1 || this.p[j + 2] > a.z1 + 1)) this.respawn(i, false);
      }
      this.points.geometry.attributes.position.needsUpdate = true;
    }
  }

  /* ================================================================== the front: a sketchbook on a table */
  const front = new T.Scene();
  const hits = { front: [], corridor: [], room: [] };   // things the pointer can find: { mesh, mats, samples, onHover, onClick, tip }
  const W = 6.4, TH = 0.62, D = 8.6, CT = 0.07;

  // the table: its front edge, a back edge fading out, the grain
  const tableSk = new Sketch();
  tableSk.poly([V(-16, 0, 7.4), V(16, 0, 7.4)]).poly([V(-16, -0.7, 7.4), V(16, -0.7, 7.4)]).poly([V(-16, 0, -9), V(16, 0, -9)]);
  for (let i = 0; i < 9; i++) {
    const z = -7.5 + i * 1.7 + rand(-0.3, 0.3), pts = [];
    for (let x = -16; x <= 16; x += 0.8) pts.push(V(x, 0, z + Math.sin(x * 0.35 + i) * 0.18));
    tableSk.poly(pts);
  }
  const tableMat = lineMat({ opacity: 0.22, far: 40 });
  front.add(tableSk.build(tableMat, { passes: 1 }));

  const book = new T.Group(); front.add(book);
  // the block of pages
  const bodySk = new Sketch();
  box(bodySk, W, TH - CT, D, V(0, (TH - CT) / 2, 0));
  for (let y = 0.08; y < TH - CT - 0.04; y += 0.065) {
    bodySk.line(V(W / 2, y, -D / 2 + 0.08), V(W / 2, y, D / 2 - 0.08));
    bodySk.line(V(-W / 2 + 0.25, y, D / 2), V(W / 2 - 0.05, y, D / 2));
  }
  for (let y = 0.12; y < TH - CT; y += 0.16) bodySk.line(V(-W / 2, y, -D / 2), V(-W / 2, y, D / 2));
  const bodyMat = lineMat({ far: 40 });
  book.add(bodySk.build(bodyMat));

  // the elastic band round the book
  const bandSk = new Sketch(), bx = W / 2 - 0.75;
  bandSk.poly([V(bx, 0.02, -D / 2 - 0.01), V(bx, TH + 0.01, -D / 2 - 0.01), V(bx, TH + 0.01, D / 2 + 0.01), V(bx, 0.02, D / 2 + 0.01)]);
  bandSk.poly([V(bx + 0.06, 0.02, -D / 2 - 0.01), V(bx + 0.06, TH + 0.01, -D / 2 - 0.01), V(bx + 0.06, TH + 0.01, D / 2 + 0.01), V(bx + 0.06, 0.02, D / 2 + 0.01)]);
  const bandMat = lineMat({ far: 40 });
  book.add(bandSk.build(bandMat, { passes: 1 }));

  // the first page: ruled, with the corridor sketched on it in one-point perspective
  const pageY = TH - CT + 0.004;
  const ruleSk = new Sketch();
  for (let z = -D / 2 + 0.7; z < D / 2 - 0.3; z += 0.34) ruleSk.line(V(-W / 2 + 0.3, pageY, z), V(W / 2 - 0.2, pageY, z));
  ruleSk.line(V(-W / 2 + 0.9, pageY, -D / 2 + 0.1), V(-W / 2 + 0.9, pageY, D / 2 - 0.1));
  const ruleMat = lineMat({ opacity: 0.0, far: 40, draw: 1, color: new T.Color('#9CC9FF'), wob: 0 });
  book.add(ruleSk.build(ruleMat, { passes: 1 }));
  const pageSk = new Sketch();
  const o = [-2.3, -3.1, 2.3, 3.2], ii = [-0.55, -0.75, 0.55, 0.35];
  pageSk.poly([V(o[0], pageY, o[1]), V(o[2], pageY, o[1]), V(o[2], pageY, o[3]), V(o[0], pageY, o[3])], true);
  pageSk.poly([V(ii[0], pageY, ii[1]), V(ii[2], pageY, ii[1]), V(ii[2], pageY, ii[3]), V(ii[0], pageY, ii[3])], true);
  for (const [a, b] of [[[o[0], o[1]], [ii[0], ii[1]]], [[o[2], o[1]], [ii[2], ii[1]]], [[o[2], o[3]], [ii[2], ii[3]]], [[o[0], o[3]], [ii[0], ii[3]]]]) pageSk.line(V(a[0], pageY, a[1]), V(b[0], pageY, b[1]));
  for (const t of [0.25, 0.55]) { // two doors on each side wall, drawn as trapezoids
    for (const s of [-1, 1]) {
      const xo = s < 0 ? o[0] : o[2], xi = s < 0 ? ii[0] : ii[2];
      const x0 = xo + (xi - xo) * t, x1 = xo + (xi - xo) * (t + 0.14);
      const z0a = o[1] + (ii[1] - o[1]) * t, z1a = o[3] + (ii[3] - o[3]) * t, z0b = o[1] + (ii[1] - o[1]) * (t + 0.14), z1b = o[3] + (ii[3] - o[3]) * (t + 0.14);
      pageSk.poly([V(x0, pageY, z1a - (z1a - z0a) * 0.05), V(x0, pageY, z1a - (z1a - z0a) * 0.6), V(x1, pageY, z1b - (z1b - z0b) * 0.6), V(x1, pageY, z1b - (z1b - z0b) * 0.05)]);
    }
  }
  const pageMat = lineMat({ far: 40 });
  book.add(pageSk.build(pageMat));

  // the cover, hinged at the spine
  const hinge = new T.Group(); hinge.position.set(-W / 2, TH - CT, 0); book.add(hinge);
  const coverSk = new Sketch();
  box(coverSk, W, CT, D, V(W / 2, CT / 2, 0));
  coverSk.poly([V(0.25, CT + 0.003, -D / 2 + 0.25), V(W - 0.25, CT + 0.003, -D / 2 + 0.25), V(W - 0.25, CT + 0.003, D / 2 - 0.25), V(0.25, CT + 0.003, D / 2 - 0.25)], true);
  const coverMat = lineMat({ far: 40 });
  hinge.add(coverSk.build(coverMat));
  // his name on the cover, inside the dark selection frame from his Framer site
  const nameL = label('abhishek sharma', '250 140px Canela', 0.78, { far: 40 });
  nameL.mesh.rotation.x = -Math.PI / 2; nameL.mesh.position.set(W / 2, CT + 0.006, -0.9);
  hinge.add(nameL.mesh);
  const fw = nameL.w / 2 * 0.86, fz = -0.9, fh = 0.36, frameSk = new Sketch(), fy = CT + 0.006;
  frameSk.poly([V(W / 2 - fw, fy, fz - fh), V(W / 2 + fw, fy, fz - fh), V(W / 2 + fw, fy, fz + fh), V(W / 2 - fw, fy, fz + fh)], true);
  for (const [x, z] of [[W / 2 - fw, fz - fh], [W / 2 + fw, fz - fh], [W / 2 + fw, fz + fh], [W / 2 - fw, fz + fh]]) {
    const q = 0.07; frameSk.poly([V(x - q, fy, z - q), V(x + q, fy, z - q), V(x + q, fy, z + q), V(x - q, fy, z + q)], true);
  }
  const frameMat = lineMat({ far: 40 });
  hinge.add(frameSk.build(frameMat, { passes: 1 }));
  // his tool stickers
  const stickers = [];
  const stickerSpots = [['framer', 1.3, 1.6, 0.3], ['figma', 2.6, 2.4, -0.25], ['notion', 3.9, 1.5, 0.18], ['claude', 5.0, 2.7, -0.4], ['wordpress', 4.6, 0.7, 0.5]];
  await Promise.all(stickerSpots.map(async ([n, x, z, r]) => {
    const t = await imgTex('/abhishek-sharma/assets/img/design/icons/' + n + '.svg', 256); if (!t) return;
    const m = new T.MeshBasicMaterial({ map: t, transparent: true, opacity: 0, depthWrite: false });
    const s = plane(m, 0.85, 0.85); s.rotation.set(-Math.PI / 2, 0, r); s.position.set(x, CT + 0.01, z);
    hinge.add(s); stickers.push(m);
  }));

  // the logo, sitting on the cover: the file itself, never redrawn
  const logoTex = null; // no human-in-loop logo in the standalone portfolio
  const logoMat = logoTex ? tintMat(logoTex, { far: 40 }) : null;
  const logo = new T.Group(); logo.position.set(1.7, TH + 1.0, -2.7); book.add(logo);
  if (logoMat) { const lm = plane(logoMat, 2.0, 2.0); lm.rotation.x = -0.3; logo.add(lm); }

  // the six things he loves, as props round the book
  const loves = [...document.querySelectorAll('.ba-loves li')].map((li) => ({ name: li.childNodes[0].textContent.trim(), quip: li.querySelector('.quip')?.textContent.trim() || '' }));
  const props = [];
  const addProp = (i, sk, pos, rotY, hitSize) => {
    const g = new T.Group(); g.position.copy(pos); g.rotation.y = rotY; front.add(g);
    const m = lineMat({ far: 40 }); g.add(sk.build(m));
    const hit = new T.Mesh(new T.BoxGeometry(...hitSize), new T.MeshBasicMaterial()); hit.visible = false; hit.position.y = hitSize[1] / 2; g.add(hit);
    g.updateMatrixWorld(true);
    const samples = sk.samples(460).map((p) => p.applyMatrix4(g.matrixWorld));
    const item = { mesh: hit, group: g, mats: [m], samples, tip: loves[i], wiggle: true };
    hits.front.push(item); props.push(item); return item;
  };
  { // coding: a sticky note with braces
    const s = new Sketch(), y = 0.01;
    s.poly([V(-1, y, -1), V(1, y, -1), V(1, y, 0.55), V(0.55, y, 1), V(-1, y, 1)], true);
    s.poly([V(1, y, 0.55), V(0.66, 0.08, 0.66), V(0.55, y, 1)]);
    s.poly([V(-0.3, y, -0.6), V(-0.48, y, -0.52), V(-0.48, y, -0.12), V(-0.62, y, 0), V(-0.48, y, 0.12), V(-0.48, y, 0.52), V(-0.3, y, 0.6)]);
    s.poly([V(0.3, y, -0.6), V(0.48, y, -0.52), V(0.48, y, -0.12), V(0.62, y, 0), V(0.48, y, 0.12), V(0.48, y, 0.52), V(0.3, y, 0.6)]);
    s.line(V(-0.18, y, -0.25), V(0.2, y, -0.25)).line(V(-0.1, y, 0), V(0.14, y, 0)).line(V(-0.18, y, 0.25), V(0.08, y, 0.25));
    addProp(0, s, V(-7.0, 0, 2.3), 0.25, [2.2, 0.4, 2.2]);
  }
  { // designing: a pencil
    const s = new Sketch(), r = 0.17, hex = (x) => [0, 1, 2, 3, 4, 5].map((k) => V(x, Math.cos(k * Math.PI / 3) * r, Math.sin(k * Math.PI / 3) * r));
    for (const x of [-2, -1.72, -1.5, 1.3]) s.poly(hex(x), true);
    const a = hex(-2), b = hex(1.3);
    for (let k = 0; k < 6; k++) { s.line(a[k], b[k]); s.line(b[k], V(2.0, 0, 0)); }
    s.poly(circle(V(1.86, 0, 0), 0.035, 'yz', 10), true);
    const p = addProp(1, s, V(5.4, 0.17, 3.0), -0.55, [4.4, 0.5, 0.6]); p.group.children[1].position.y = 0;
  }
  { // leading a team: a megaphone on its side
    const s = new Sketch();
    const small = circle(V(-0.9, 0, 0), 0.28, 'yz', 32), big = circle(V(0.9, 0, 0), 0.75, 'yz', 32);
    s.poly(small).poly(big);
    for (let k = 0; k < 32; k += 4) s.line(small[k], big[k]);
    const m0 = circle(V(-1.3, 0, 0), 0.17, 'yz', 20), m1 = circle(V(-0.9, 0, 0), 0.17, 'yz', 20);
    s.poly(m0); for (let k = 0; k < 20; k += 5) s.line(m0[k], m1[k]);
    s.poly([V(-0.45, 0.35, 0), V(-0.45, 0.9, 0), V(-0.05, 0.9, 0), V(-0.05, 0.5, 0)]);
    const p = addProp(2, s, V(-8.3, 0.75, -3.3), 0.55, [2.6, 1.6, 1.6]); p.group.children[1].position.y = 0;
  }
  { // organising events: a ticket stub
    const s = new Sketch(), y = 0.01, notch = (x, dir) => circle(V(x, y, 0), 0.2, 'xz', 12, -Math.PI / 2, Math.PI / 2).map((p) => V(x - (p.x - x) * dir, y, p.z));
    s.poly([V(-1.4, y, -0.65), V(1.4, y, -0.65), V(1.4, y, -0.2), ...notch(1.4, 1), V(1.4, y, 0.2), V(1.4, y, 0.65), V(-1.4, y, 0.65), V(-1.4, y, 0.2), ...notch(-1.4, -1).reverse(), V(-1.4, y, -0.2)], true);
    for (let z = -0.6; z < 0.6; z += 0.12) s.line(V(0.75, y, z), V(0.75, y, z + 0.06));
    s.line(V(-1.1, y, -0.3), V(0.4, y, -0.3)).line(V(-1.1, y, 0), V(0.1, y, 0)).line(V(-1.1, y, 0.3), V(0.3, y, 0.3));
    addProp(3, s, V(6.5, 0, -2.4), -0.3, [3, 0.4, 1.5]);
  }
  { // branding: a rubber stamp
    const s = new Sketch();
    box(s, 1.4, 0.32, 0.9, V(0, 0.16, 0));
    const n0 = circle(V(0, 0.32, 0), 0.17, 'xz', 20), n1 = circle(V(0, 0.95, 0), 0.17, 'xz', 20);
    s.poly(n0).poly(n1); for (let k = 0; k < 20; k += 5) s.line(n0[k], n1[k]);
    s.poly(circle(V(0, 1.25, 0), 0.36, 'xz', 32)).poly(circle(V(0, 1.25, 0), 0.36, 'xy', 32)).poly(circle(V(0, 1.25, 0), 0.36, 'yz', 32));
    addProp(4, s, V(7.3, 0, 0.7), -0.35, [1.6, 1.7, 1.1]);
  }
  // making an experience better: the figure in the loop, on the cover (only with the logo)
  if (logoMat) {
    const hit = new T.Mesh(new T.BoxGeometry(1.9, 1.9, 0.4), new T.MeshBasicMaterial()); hit.visible = false; logo.add(hit);
    logo.updateMatrixWorld(true);
    const samples = []; // the dots trace the loop: a ring through the logo's middle
    for (let i = 0; i < 460; i++) { const a = i / 460 * TAU; samples.push(V(Math.cos(a) * 0.82, Math.sin(a) * 0.82, 0).applyMatrix4(logo.matrixWorld)); }
    const item = { mesh: hit, group: logo, mats: logoMat ? [logoMat] : [], samples, tip: loves[5], wiggle: true };
    hits.front.push(item); props.push(item);
  }

  // Abhishek, waving: a boy drawn in lines beside the book (his own figure, not the logo's, which stays on the cover)
  const boy = new T.Group(); boy.position.set(-4.7, 0, 2.2); boy.rotation.set(-0.22, 0.4, 0, 'YXZ'); boy.scale.setScalar(1.15); front.add(boy);
  const bs = new Sketch(), hy = 2.7;
  bs.poly(circle(V(0, hy, 0), 0.32, 'xy', 30));
  { const hair = []; for (let i = 0; i <= 16; i++) { const a = 0.12 * Math.PI + i / 16 * 0.76 * Math.PI, r = 0.33 + (i % 2 ? 0.07 : 0); hair.push(V(Math.cos(a) * r, hy + Math.sin(a) * r, 0)); } bs.poly(hair); }
  bs.line(V(-0.11, hy + 0.05, 0), V(-0.11, hy - 0.03, 0)).line(V(0.11, hy + 0.05, 0), V(0.11, hy - 0.03, 0));
  bs.poly(circle(V(0, hy - 0.06, 0), 0.13, 'xy', 10, Math.PI * 1.15, Math.PI * 1.85));
  bs.line(V(0, hy - 0.32, 0), V(0, 2.24, 0));
  bs.poly([V(-0.44, 2.22, 0), V(0.44, 2.22, 0), V(0.38, 1.3, 0), V(-0.38, 1.3, 0)], true);
  bs.poly([V(-0.12, 2.22, 0), V(0, 2.06, 0), V(0.12, 2.22, 0)]);
  bs.poly([V(-0.2, 1.3, 0), V(-0.26, 0.08, 0), V(-0.52, 0.04, 0)]).poly([V(0.2, 1.3, 0), V(0.26, 0.08, 0), V(0.52, 0.04, 0)]);
  bs.poly([V(-0.44, 2.18, 0), V(-0.62, 1.72, 0), V(-0.56, 1.3, 0)]);
  bs.line(V(0.44, 2.18, 0), V(0.88, 2.5, 0));
  const boyMat = lineMat({ far: 40 }); boy.add(bs.build(boyMat));
  const fore = new T.Group(); fore.position.set(0.88, 2.5, 0); boy.add(fore);
  const fsk = new Sketch(); fsk.line(V(0, 0, 0), V(0.12, 0.5, 0)).poly(circle(V(0.14, 0.62, 0), 0.1, 'xy', 14));
  for (const a of [-0.55, 0, 0.55]) fsk.line(V(0.14 + Math.sin(a) * 0.1, 0.62 + Math.cos(a) * 0.1, 0), V(0.14 + Math.sin(a) * 0.2, 0.62 + Math.cos(a) * 0.2, 0));
  fore.add(fsk.build(boyMat));
  const boyHit = new T.Mesh(new T.BoxGeometry(1.8, 3.3, 0.5), new T.MeshBasicMaterial()); boyHit.visible = false; boyHit.position.y = 1.65; boy.add(boyHit);
  boy.updateMatrixWorld(true);
  let waveAt = 2.2;
  const boyItem = {
    mesh: boyHit, mats: [boyMat], samples: [...bs.samples(380), ...fsk.samples(80).map((p) => p.add(fore.position))].map((p) => p.applyMatrix4(boy.matrixWorld)),
    tip: { name: 'Abhishek', quip: document.querySelector('.ba-hi')?.textContent.trim() || '' },
    onHover: (on) => { if (on) waveAt = clock?.getElapsedTime() ?? 0; },
    onClick: () => { waveAt = clock.getElapsedTime(); award('wave'); },
  };
  hits.front.push(boyItem);

  // the cover is the door
  const coverHit = new T.Mesh(new T.BoxGeometry(W, TH, D), new T.MeshBasicMaterial()); coverHit.visible = false; coverHit.position.y = TH / 2; book.add(coverHit);
  book.updateMatrixWorld(true);
  const coverSamples = coverSk.samples(460).map((p) => p.applyMatrix4(hinge.matrixWorld));
  const coverItem = {
    mesh: coverHit, mats: [coverMat, frameMat, nameL.mat, bodyMat], samples: coverSamples,
    tip: { name: 'The sketchbook', quip: 'Click to open it.' },
    onHover: (on) => gsap.to(hinge.rotation, { z: on ? 0.09 : 0, x: on ? -0.035 : 0, duration: 0.6, ease: 'power3.out', overwrite: 'auto' }),
    onClick: () => openBook(),
  };
  hits.front.push(coverItem);

  const frontDust = new Dust(front, 620, () => ({ x0: -10, x1: 10, y0: 0.3, y1: 4.5, z0: -7, z1: 7 }));

  /* ================================================================== the corridor, drawn on the page */
  const corridor = new T.Scene();
  const doorSecs = [...document.querySelectorAll('.ba-door')];
  const N = doorSecs.length, SP = 10;
  const doorZ = (k) => -8 - SP * k; // left and right in turn; each door has a photo frame on the wall opposite
  const CW = 3, CH = 4.2, Z0 = 6, END = doorZ(N - 1) - 12;
  const doorSide = (k) => (k % 2 === 0 ? -1 : 1);
  const walkTo = (z) => 4 - z;      // the walk value that puts the camera at z
  const WALK_MAX = walkTo(END + 3);

  const hallSk = new Sketch(), hallLight = new Sketch();
  for (const s of [-1, 1]) {
    hallSk.line(V(s * CW, 0, Z0), V(s * CW, 0, END)).line(V(s * CW, CH, Z0), V(s * CW, CH, END));
    hallLight.line(V(s * CW, 0.28, Z0), V(s * CW, 0.28, END));
    for (let z = Z0 - 2; z > END; z -= 4) {
      if (doorSecs.some((_, k) => Math.abs(z - doorZ(k)) < 1.7)) continue;
      if ([0.5, END + 5].some((fz) => Math.abs(z - fz) < 1.6)) continue;
      hallLight.line(V(s * CW, 0, z), V(s * CW, CH, z));
    }
  }
  for (let x = -CW + 0.6; x < CW; x += 0.6) hallLight.line(V(x, 0, Z0), V(x, 0, END));
  for (let z = -2; z > END + 2; z -= 8) { // lamps
    hallSk.line(V(0, CH, z), V(0, CH - 0.45, z));
    const a = circle(V(0, CH - 0.45, z), 0.36, 'xz', 28), b = circle(V(0, CH - 0.22, z), 0.08, 'xz', 12);
    hallSk.poly(a); for (let k = 0; k < 28; k += 7) hallSk.line(a[k], b[Math.round(k / 28 * 12)]);
  }
  const hallMat = lineMat({ far: 34 }), hallLightMat = lineMat({ far: 30, opacity: 0.3 });
  corridor.add(hallSk.build(hallMat), hallLight.build(hallLightMat, { passes: 1 }));

  // the doors
  const doors = doorSecs.map((sec, k) => {
    const side = doorSide(k), z = doorZ(k), x = side * CW, wd = 1.8, ht = 3;
    const frame = new Sketch();
    frame.poly([V(x, 0, z + wd / 2), V(x, ht, z + wd / 2), V(x, ht, z - wd / 2), V(x, 0, z - wd / 2)]);
    frame.poly([V(x, 0, z + wd / 2 + 0.14), V(x, ht + 0.14, z + wd / 2 + 0.14), V(x, ht + 0.14, z - wd / 2 - 0.14), V(x, 0, z - wd / 2 - 0.14)]);
    const fMat = lineMat({ far: 34 });
    corridor.add(frame.build(fMat));
    // the leaf, hinged at its near edge
    const leaf = new T.Group(); leaf.position.set(x, 0, z + wd / 2); corridor.add(leaf);
    const ls = new Sketch(), lx = -side * 0.01;
    ls.poly([V(lx, 0.02, -0.04), V(lx, ht - 0.03, -0.04), V(lx, ht - 0.03, -wd + 0.04), V(lx, 0.02, -wd + 0.04)], true);
    ls.poly([V(lx, 1.75, -0.3), V(lx, 2.7, -0.3), V(lx, 2.7, -wd + 0.3), V(lx, 1.75, -wd + 0.3)], true);
    ls.poly([V(lx, 0.3, -0.3), V(lx, 1.35, -0.3), V(lx, 1.35, -wd + 0.3), V(lx, 0.3, -wd + 0.3)], true);
    ls.poly(circle(V(lx - side * 0.02, 1.5, -wd + 0.2), 0.07, 'yz', 14));
    const lMat = lineMat({ far: 34 });
    leaf.add(ls.build(lMat));
    // its name, over the door
    const rot = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    const kn = sec.querySelector('.ba-door-n'), when = kn?.querySelector('span')?.textContent.trim() || '';
    const kind = kn ? kn.firstChild.textContent.trim() : '';
    const num = label([kind, when].filter(Boolean).join(', '), '500 64px Outfit', 0.2, { far: 34 });
    num.mesh.rotation.y = rot; num.mesh.position.set(x - side * 0.01, ht + 0.42, z); corridor.add(num.mesh);
    const ttl = label(sec.querySelector('h2').textContent.trim(), '250 140px Canela', 0.46, { far: 34 });
    ttl.mesh.rotation.y = rot; ttl.mesh.position.set(x - side * 0.01, ht + 0.78, z); corridor.add(ttl.mesh);
    // arrows that point at it once it is faced
    const ar = new Sketch(), ax = x - side * 0.02;
    for (const s of [-1, 1]) {
      const zc = z + s * (wd / 2 + 0.55);
      ar.poly([V(ax, 1.75, zc + s * 0.2), V(ax, 1.5, zc - s * 0.05), V(ax, 1.25, zc + s * 0.2)]);
      ar.poly([V(ax, 1.5, zc - s * 0.05), V(ax, 1.5, zc + s * 0.55)]);
    }
    const arMat = lineMat({ far: 34, color: BLUE, draw: 0 });
    corridor.add(ar.build(arMat));
    const hit = new T.Mesh(new T.BoxGeometry(0.3, ht, wd), new T.MeshBasicMaterial()); hit.visible = false; hit.position.set(x, ht / 2, z); corridor.add(hit);
    const item = {
      k, side, z, leaf, arMat, mesh: hit, kind: kind.toLowerCase(), mats: [fMat, lMat, num.mat, ttl.mat], samples: frame.samples(460),
      tip: { name: sec.querySelector('h2').textContent.trim(), quip: when },
      onClick: () => clickDoor(k), sec,
    };
    hits.corridor.push(item);
    return item;
  });

  // photo frames: each door's first photo hangs on the wall opposite; the pictures load as you walk up to them
  // the whole photo, as it was taken: never cropped or zoomed; the frame takes the photo's shape
  const photoTex = (src) => new Promise((ok) => {
    const im = new Image();
    im.onload = () => { const t = new T.Texture(im); t.anisotropy = 8; t.needsUpdate = true; ok(t); };
    im.onerror = () => ok(null); im.src = src;
  });
  const photoMat = () => new T.ShaderMaterial({
    uniforms: { map: { value: null }, uOpacity: { value: 0 }, uNear: { value: 15 }, uFar: { value: 34 } },
    vertexShader: 'varying vec2 vUv; varying float vD; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D map; uniform float uOpacity, uNear, uFar; varying vec2 vUv; varying float vD; void main(){ vec4 t = texture2D(map, vUv); float f = 1.0 - smoothstep(uNear, uFar, vD); gl_FragColor = vec4(t.rgb, uOpacity * f); }',
    transparent: true, depthWrite: false, side: T.DoubleSide,
  });
  // Claude's lines, for Abhishek's review: the frames with no photo yet, and the two pairs at the ends
  const jokes = ['image coming soon. ish.', 'alt="a great photo"', 'still exporting. 99%.', 'Rectangle 47', 'photo_final_v3.webp', 'insert photo here'];
  const frameMats = [], photos = [];
  let jk = 0;
  const wallFrame = (side, z, w, y0, y1) => {
    const x = side * CW - side * 0.005, s = new Sketch();
    s.poly([V(x, y0, z - w), V(x, y1, z - w), V(x, y1, z + w), V(x, y0, z + w)], true);
    s.poly([V(x, y0 + 0.1, z - w + 0.1), V(x, y1 - 0.1, z - w + 0.1), V(x, y1 - 0.1, z + w - 0.1), V(x, y0 + 0.1, z + w - 0.1)], true);
    const m = lineMat({ far: 34 }); corridor.add(s.build(m, { passes: 1 })); frameMats.push(m);
    return { m, s };
  };
  const wallText = (side, z, y, text, font, h) => {
    const t = label(text, font, h, { far: 34 });
    t.mesh.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2; t.mesh.position.set(side * CW - side * 0.012, y, z); corridor.add(t.mesh);
    frameMats.push(t.mat); return t;
  };
  doors.forEach((d) => {
    const side = -d.side, z = d.z, img = d.sec.querySelector('.ba-photos img');
    if (!img) { wallFrame(side, z, 1.2, 1.35, 2.75); wallText(side, z, 2.05, jokes[jk++ % jokes.length], '400 56px Outfit', 0.24); return; }
    const a = (+img.getAttribute('width') || 4) / (+img.getAttribute('height') || 3);
    let pw = 2.3, ph = pw / a; if (ph > 1.8) { ph = 1.8; pw = ph * a; }
    const w = pw / 2 + 0.1, h = ph + 0.2, y0 = 2.0 - h / 2, { m, s } = wallFrame(side, z, w, y0, y0 + h);
    const pm = photoMat(), mesh = plane(pm, pw, ph);
    mesh.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2; mesh.position.set(side * CW - side * 0.01, y0 + h / 2, z); corridor.add(mesh);
    const count = d.sec.querySelectorAll('.ba-photos img').length;
    photos.push({ z, mat: pm, src: img.getAttribute('src'), state: 0 });
    hits.corridor.push({ mesh, mats: [m], samples: s.samples(460), tip: { name: d.tip.name, quip: count + (count === 1 ? ' photo' : ' photos') + ' inside' }, onClick: () => goDoor(d.k) });
  });
  const loadPhotos = (cz) => photos.forEach((p) => {
    if (p.state || Math.abs(cz - p.z) > 30) return;
    p.state = 1;
    photoTex(p.src).then((t) => { if (!t) return; p.mat.uniforms.map.value = t; gsap.to(p.mat.uniforms.uOpacity, { value: 1, duration: 0.8 }); });
  });
  for (const [side, z, text] of [[-1, END + 5, 'ship it. then fix it.'], [1, END + 5, 'Untitled-1 (Copy) (3)']]) {
    wallFrame(side, z, 1.2, 1.35, 2.75); wallText(side, z, 2.05, text, '400 56px Outfit', 0.24);
  }
  // loose photos on the walls by the entrance, not tied to a door; the quips are Claude's, for Abhishek's review
  const wallPhotos = [
    [-1, 0.5, '/abhishek-sharma/assets/img/design/about/wall-1.webp', 750, 1000, 'Abhishek with Ansh Mehra at a design event', 'With Ansh Mehra', 'Stood still for once.'],
    [1, 0.5, '/abhishek-sharma/assets/img/design/about/wall-2.webp', 750, 1000, 'Abhishek, arms crossed, in front of the DesCon backdrop', 'DesCon', 'Arms crossed. Very designer.'],
  ];
  for (const [side, z, src, iw, ih, alt, name, quip] of wallPhotos) {
    const a = iw / ih; let pw = 2.3, ph = pw / a; if (ph > 1.8) { ph = 1.8; pw = ph * a; }
    const w = pw / 2 + 0.1, h = ph + 0.2, y0 = 2.0 - h / 2, { m, s } = wallFrame(side, z, w, y0, y0 + h);
    const pm = photoMat(), mesh = plane(pm, pw, ph);
    mesh.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2; mesh.position.set(side * CW - side * 0.01, y0 + h / 2, z); corridor.add(mesh);
    photos.push({ z, mat: pm, src, state: 0 });
    const im = new Image(); im.src = src; im.alt = alt;
    hits.corridor.push({ mesh, mats: [m], samples: s.samples(460), tip: { name, quip }, onClick: () => openPhoto(im) });
  }
  // the rooms: behind every door, a small room drawn in lines with one thing in it for what the door holds.
  // Lines hide nothing, so a room only shows while its door is open.
  const thing = (kind) => {
    const k = kind.split(',')[0].trim(), o = new Sketch();
    const table = () => { box(o, 1.6, 0.05, 0.9, V(0, 0.8, 0)); for (const [x, z] of [[-0.7, -0.35], [0.7, -0.35], [0.7, 0.35], [-0.7, 0.35]]) o.line(V(x, 0, z), V(x, 0.78, z)); };
    const bubble = (cx, cy, w, h, tail) => { o.poly([V(cx - w, cy - h, 0), V(cx + w, cy - h, 0), V(cx + w, cy + h, 0), V(cx - w, cy + h, 0)], true); o.poly([V(cx + tail * w * 0.4, cy - h, 0), V(cx + tail * w * 0.7, cy - h - 0.25, 0), V(cx + tail * w * 0.1, cy - h, 0)]); };
    if (k === 'college') { // a mortarboard on a stack of books
      for (let i = 0; i < 3; i++) box(o, 1.3 - i * 0.12, 0.2, 0.9 - i * 0.06, V(i * 0.04, 0.1 + i * 0.2, 0));
      o.poly([V(0, 0.95, -0.7), V(0.7, 0.95, 0), V(0, 0.95, 0.7), V(-0.7, 0.95, 0)], true);
      o.poly(circle(V(0, 0.62, 0), 0.32, 'xz', 20)); o.line(V(0, 0.95, 0), V(0.45, 0.95, 0.25)).line(V(0.45, 0.95, 0.25), V(0.45, 0.55, 0.25));
    } else if (k === 'society') { // a flag
      o.line(V(-0.5, 0, 0), V(-0.5, 2.6, 0)); o.poly(circle(V(-0.5, 0.02, 0), 0.3, 'xz', 16));
      const top = [], bot = []; for (let i = 0; i <= 8; i++) { const x = -0.5 + i * 0.15, w = Math.sin(i * 0.8) * 0.08; top.push(V(x, 2.55 + w, w)); bot.push(V(x, 1.75 + w, w)); }
      o.poly(top).poly(bot).line(top[8], bot[8]);
    } else if (k === 'hackathon') { // a laptop on a table, with a clock
      table(); box(o, 1.0, 0.04, 0.65, V(0, 0.85, 0.05)); o.poly([V(-0.5, 0.87, -0.27), V(-0.5, 1.5, -0.4), V(0.5, 1.5, -0.4), V(0.5, 0.87, -0.27)]);
      o.poly(circle(V(0, 2.3, -1.4), 0.35, 'xy', 28)); o.line(V(0, 2.3, -1.4), V(0, 2.55, -1.4)).line(V(0, 2.3, -1.4), V(0.18, 2.3, -1.4));
    } else if (k === 'bootcamp') { // a tent
      o.poly([V(-1, 0, 0.7), V(0, 1.5, 0.7), V(1, 0, 0.7)]).poly([V(-1, 0, -0.7), V(0, 1.5, -0.7), V(1, 0, -0.7)]).line(V(0, 1.5, 0.7), V(0, 1.5, -0.7));
      o.line(V(-1, 0, 0.7), V(-1, 0, -0.7)).line(V(1, 0, 0.7), V(1, 0, -0.7)).poly([V(-0.3, 0, 0.7), V(0, 0.8, 0.7), V(0.3, 0, 0.7)]);
    } else if (k === 'trip') { // a map pin over a folded map
      o.poly([V(-1, 0.01, -0.6), V(-0.35, 0.01, -0.5), V(0.3, 0.01, -0.6), V(1, 0.01, -0.5), V(1, 0.01, 0.6), V(0.3, 0.01, 0.5), V(-0.35, 0.01, 0.6), V(-1, 0.01, 0.5)], true);
      o.line(V(-0.35, 0.01, -0.5), V(-0.35, 0.01, 0.6)).line(V(0.3, 0.01, -0.6), V(0.3, 0.01, 0.5));
      const pin = circle(V(0, 1.55, 0), 0.38, 'xy', 24, -0.25 * Math.PI, 1.25 * Math.PI); o.poly([V(0, 0.4, 0), ...pin, V(0, 0.4, 0)]); o.poly(circle(V(0, 1.55, 0), 0.13, 'xy', 14));
    } else if (k === 'a call') { // a phone, propped up, talking
      table(); o.poly([V(-0.25, 0.83, 0), V(0.25, 0.83, 0), V(0.25, 1.75, -0.15), V(-0.25, 1.75, -0.15)], true); o.line(V(-0.08, 0.95, -0.02), V(0.08, 0.95, -0.02));
      bubble(0.75, 2.2, 0.4, 0.22, -1);
    } else if (k === 'workshop') { // a VR headset on a stand
      o.line(V(0, 0, 0), V(0, 1.2, 0)); o.poly(circle(V(0, 0.01, 0), 0.35, 'xz', 16));
      box(o, 1.0, 0.45, 0.45, V(0, 1.45, 0)); o.poly(circle(V(-0.22, 1.45, 0.23), 0.13, 'xy', 14)).poly(circle(V(0.22, 1.45, 0.23), 0.13, 'xy', 14));
      o.poly(circle(V(0, 1.5, -0.35), 0.55, 'xz', 24, Math.PI, TAU));
    } else if (k === 'meetup') { // two people talking
      bubble(-0.5, 2.0, 0.35, 0.2, 1); bubble(0.5, 2.5, 0.35, 0.2, -1);
      for (const x of [-0.6, 0.6]) { o.poly(circle(V(x, 1.35, 0), 0.18, 'xy', 18)); o.line(V(x, 1.17, 0), V(x, 0.6, 0)).line(V(x, 0.6, 0), V(x - 0.15, 0, 0)).line(V(x, 0.6, 0), V(x + 0.15, 0, 0)).line(V(x - 0.25, 0.95, 0), V(x + 0.25, 0.95, 0)); }
    } else if (k === 'event') { // a microphone on a stand under a spotlight
      o.poly(circle(V(0, 0.01, 0), 0.35, 'xz', 16)); o.line(V(0, 0, 0), V(0, 1.45, 0)).line(V(0, 1.45, 0), V(0.25, 1.7, 0));
      o.poly(circle(V(0.3, 1.82, 0), 0.12, 'xy', 14)); o.poly(circle(V(0, 0.01, 0), 1.0, 'xz', 32));
      o.line(V(0, CH - 0.05, 0), V(-0.9, 0.01, 0)).line(V(0, CH - 0.05, 0), V(0.9, 0.01, 0));
    } else { // work: a desk with a screen
      table(); o.poly([V(-0.6, 1.05, -0.25), V(0.6, 1.05, -0.25), V(0.6, 1.8, -0.25), V(-0.6, 1.8, -0.25)], true); o.line(V(0, 0.83, -0.25), V(0, 1.05, -0.25));
      o.poly([V(-0.4, 0.84, 0.1), V(0.4, 0.84, 0.1), V(0.4, 0.84, 0.3), V(-0.4, 0.84, 0.3)], true);
      o.poly([V(-0.4, 1.2, -0.24), V(-0.1, 1.5, -0.24), V(0.1, 1.35, -0.24), V(0.4, 1.65, -0.24)]);
    }
    return o;
  };
  const wrap = (x, text, maxW) => {
    const words = text.split(/\s+/), lines = []; let line = '';
    for (const w of words) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
    if (line) lines.push(line); return lines;
  };
  // the section's real text, in order, as blocks to set on paper
  const blocksOf = (sec) => {
    const out = [];
    sec.querySelectorAll('.ba-door-n, h2, h3, p, li, blockquote, .ba-facts > div').forEach((el) => {
      if (el.closest('.ba-photos, .wk-dotmark')) return;
      const isFact = el.matches('.ba-facts > div');
      if (el.tagName !== 'BLOCKQUOTE' && el.parentElement.closest('blockquote')) return;
      if (!isFact && el.parentElement.closest('.ba-facts')) return;
      if (el.matches('.ba-door-n')) out.push({ t: 'kick', a: el.firstChild.textContent.trim().toUpperCase(), b: el.querySelector('span')?.textContent.trim() || '' });
      else if (el.tagName === 'H2') out.push({ t: 'title', a: el.textContent.trim() });
      else if (el.tagName === 'H3') out.push({ t: 'sub', a: el.textContent.trim() });
      else if (el.tagName === 'BLOCKQUOTE') out.push({ t: 'quote', a: el.querySelector('p')?.textContent.trim() || '', b: el.querySelector('cite')?.textContent.trim() || '' });
      else if (el.matches('.ba-facts > div')) out.push({ t: 'fact', a: el.querySelector('dt').textContent.trim(), b: el.querySelector('dd').textContent.trim() });
      else if (el.tagName === 'LI') out.push({ t: 'li', a: el.textContent.trim(), n: el.parentElement.tagName === 'OL' ? [...el.parentElement.children].indexOf(el) + 1 : 0 });
      else if (el.tagName === 'P' && el.textContent.trim()) out.push({ t: 'p', a: el.textContent.trim(), mute: el.matches('.ba-team, .ba-see, .ba-when, .ba-story-end') });
    });
    return out;
  };

  /* ================================================================== a door's journey: fly through its story */
  // Opening a door takes you out of the corridor into deep paper sky. Scrolling flies you forward along a drawn thread,
  // and the door's story comes towards you as paper cards: its title, each part of the story, the quote, the facts and
  // the photos in their own shape. Each card pops in as you near it and drifts past. The words are the section's real
  // HTML text, set on paper; the HTML stays in the page for search, screen readers and "Read it as text".
  const sky = new T.Scene();
  const paperSky = new T.Mesh(new T.SphereGeometry(90, 48, 32), new T.ShaderMaterial({
    uniforms: {},
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // crumpled paper, made here: soft folds from layered noise, ridged into creases, kept very light
    fragmentShader: `varying vec3 vP;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main(){ vec3 p = normalize(vP) * 3.0; float v = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { v += a * (1.0 - abs(n(p) * 2.0 - 1.0)); p *= 2.07; a *= 0.5; }
        float g = 0.958 + v * 0.05; gl_FragColor = vec4(vec3(g * 0.998, g * 0.996, g * 0.99), 1.0); }`,
    side: T.BackSide, depthWrite: false,
  }));
  paperSky.renderOrder = -10; sky.add(paperSky);
  // soft daylight, only for the paper plane
  sky.add(new T.HemisphereLight(0xffffff, 0xd9d4ca, 1.7));
  { const sun = new T.DirectionalLight(0xffffff, 1.3); sun.position.set(2.5, 5, 3); sky.add(sun); }

  // clouds: paper cut-outs with a pencil edge and soft shading underneath, made on canvas (four shapes, shared)
  const cloudTexes = [0, 1, 2, 3].map((v) => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d');
    const n = 4 + v, bumps = [];
    for (let i = 0; i < n; i++) { const r = rand(46, 92) * (i === 0 || i === n - 1 ? 0.7 : 1); bumps.push([70 + (372 * i) / (n - 1), 196 - r * rand(0.45, 0.85), r]); }
    const base = () => { x.beginPath(); x.ellipse(256, 200, 200, 34, 0, 0, TAU); };
    const all = (fn) => { bumps.forEach(([bx, by, r]) => { x.beginPath(); x.arc(bx, by, r, 0, TAU); fn(); }); base(); fn(); };
    x.strokeStyle = '#6f6b62'; x.lineWidth = 5; x.lineJoin = 'round'; all(() => x.stroke());
    x.fillStyle = '#fbfaf6'; all(() => x.fill());
    x.globalCompositeOperation = 'source-atop';
    const g = x.createLinearGradient(0, 40, 0, 236); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.55, 'rgba(150,144,132,0.10)'); g.addColorStop(1, 'rgba(120,114,102,0.34)');
    x.fillStyle = g; x.fillRect(0, 0, 512, 256);
    x.strokeStyle = 'rgba(110,105,95,0.28)'; x.lineWidth = 1.6;
    for (let i = 0; i < 26; i++) { const hx = rand(90, 420), hy = rand(196, 226); x.beginPath(); x.moveTo(hx, hy); x.lineTo(hx + 16, hy - 10); x.stroke(); }
    bumps.forEach(([bx, by, r]) => { x.strokeStyle = 'rgba(110,105,95,0.22)'; x.lineWidth = 2; x.beginPath(); x.arc(bx + r * 0.15, by + r * 0.2, r * 0.55, Math.PI * 0.15, Math.PI * 0.75); x.stroke(); });
    const t = new T.CanvasTexture(c); t.anisotropy = 8; t.userData.keep = true; return t;
  });
  const cloudMat = (tex, near = 18, far = 34) => new T.ShaderMaterial({
    uniforms: { map: { value: tex }, uOpacity: { value: 1 }, uNear: { value: near }, uFar: { value: far } },
    vertexShader: 'varying vec2 vUv; varying float vD; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D map; uniform float uOpacity, uNear, uFar; varying vec2 vUv; varying float vD; void main(){ vec4 t = texture2D(map, vUv); float f = 1.0 - smoothstep(uNear, uFar, vD); gl_FragColor = vec4(t.rgb, t.a * uOpacity * f); }',
    transparent: true, depthWrite: false,
  });

  // the paper plane you fly with: folded from one sheet, lit by the sky, edges in pencil
  const plane3 = new T.Group(); plane3.scale.setScalar(0.62); sky.add(plane3);
  const planeMesh = (() => {
    const nose = [0, 0.03, -1.05], lt = [-0.9, 0.14, 0.5], rt = [0.9, 0.14, 0.5], ct = [0, 0.0, 0.5], kb = [0, -0.24, 0.5], lf = [-0.16, 0.02, 0.5], rf = [0.16, 0.02, 0.5];
    const tri = [nose, lt, lf, nose, lf, ct, nose, ct, rf, nose, rf, rt, nose, ct, kb, nose, kb, ct].flat();
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(tri, 3)); g.computeVertexNormals();
    const m = new T.Mesh(g, new T.MeshLambertMaterial({ color: 0xf3f1eb, side: T.DoubleSide, flatShading: true }));
    m.add(new T.LineSegments(new T.EdgesGeometry(g, 1), new T.LineBasicMaterial({ color: 0x77736a })));
    plane3.add(m); return m;
  })();
  const pf = { x: 0, roll: 0 };
  // Claude's line, for Abhishek's review
  const planeItem = { mesh: planeMesh, mats: [], tip: { name: 'The paper plane', quip: 'Folded in one try. The fifth one.' }, onClick: () => { gsap.fromTo(pf, { roll: 0 }, { roll: TAU, duration: 1.1, ease: 'power2.inOut' }); snd.whoosh?.(); } };
  const skyDust = new Dust(sky, 360, () => ({ x0: -6, x1: 6, y0: -3, y1: 3.5, z0: camera.position.z - 26, z1: camera.position.z + 1 }));

  // paper for the cards: grain and a few fibres, made once
  const grain = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    const im = x.createImageData(256, 256);
    for (let i = 0; i < im.data.length; i += 4) { const v = 236 + Math.random() * 19; im.data[i] = v; im.data[i + 1] = v - 1; im.data[i + 2] = v - 4; im.data[i + 3] = 255; }
    x.putImageData(im, 0, 0); x.strokeStyle = 'rgba(120,110,90,0.08)';
    for (let i = 0; i < 40; i++) { x.beginPath(); const px = Math.random() * 256, py = Math.random() * 256; x.moveTo(px, py); x.quadraticCurveTo(px + rand(-20, 20), py + rand(-20, 20), px + rand(-30, 30), py + rand(-30, 30)); x.stroke(); }
    return c;
  })();
  // a soft shadow under each card, so it sits off the paper sky
  const shadowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    x.filter = 'blur(20px)'; x.fillStyle = 'rgba(40,34,20,0.55)'; x.fillRect(48, 52, 160, 156);
    const t = new T.CanvasTexture(c); t.userData.keep = true; return t;
  })();
  const shadowMat = () => new T.ShaderMaterial({
    uniforms: { map: { value: shadowTex }, uOpacity: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform sampler2D map; uniform float uOpacity; varying vec2 vUv; void main(){ vec4 t = texture2D(map, vUv); gl_FragColor = vec4(t.rgb, t.a * uOpacity); }',
    transparent: true, depthWrite: false,
  });

  const SERIF = 'Canela, Georgia, serif', SANS = 'Outfit, system-ui, sans-serif';
  const CPX = 1000, CM = 72;
  // set a card's blocks on a canvas; called once to measure, once to draw
  const setCard = (x, blocks, draw) => {
    let y = CM;
    const lines = (text, font, lh, color, indent = 0, after = 0) => {
      x.font = font; for (const l of wrap(x, text, CPX - CM * 2 - indent)) { if (draw) { x.fillStyle = color; x.fillText(l, CM + indent, y + lh * 0.78); } y += lh; }
      y += after;
    };
    for (const bl of blocks) {
      if (bl.t === 'kick') {
        x.font = '500 24px ' + SANS; x.letterSpacing = '4px'; const w = x.measureText(bl.a).width;
        if (draw) { x.fillStyle = '#1F1F1F'; x.fillText(bl.a, CM, y + 24); x.fillRect(CM + w + 20, y + 15, 64, 1.5); x.letterSpacing = '0px'; x.font = '400 26px ' + SANS; x.fillStyle = '#6B6B6B'; x.fillText(bl.b, CM + w + 104, y + 24); }
        x.letterSpacing = '0px'; y += 64;
      } else if (bl.t === 'title') lines(bl.a, '250 104px ' + SERIF, 106, '#1F1F1F', 0, 8);
      else if (bl.t === 'sub') lines(bl.a, '250 56px ' + SERIF, 64, '#1F1F1F', 0, 20);
      else if (bl.t === 'p') lines(bl.a, (bl.mute ? '300 30px ' : '300 36px ') + SANS, bl.mute ? 46 : 56, bl.mute ? '#6B6B6B' : '#2B2B2B', 0, 26);
      else if (bl.t === 'li') {
        if (draw) {
          x.fillStyle = '#1F1F1F'; x.strokeStyle = '#1F1F1F'; x.lineWidth = 1.5;
          if (bl.n) { x.beginPath(); x.arc(CM + 15, y + 27, 15, 0, TAU); x.stroke(); x.font = '400 17px ' + SANS; x.textAlign = 'center'; x.fillText(String(bl.n), CM + 15, y + 33); x.textAlign = 'left'; }
          else x.fillRect(CM, y + 27, 20, 1.5);
        }
        lines(bl.a, '300 34px ' + SANS, 52, '#2B2B2B', 52, 14);
      } else if (bl.t === 'quote') {
        const y0 = y; lines(bl.a, '250 50px ' + SERIF, 62, '#1F1F1F', 36, 10); lines(bl.b, '400 24px ' + SANS, 34, '#6B6B6B', 36, 0);
        if (draw) { x.fillStyle = '#0080FF'; x.fillRect(CM, y0, 2.5, y - y0); }
      } else if (bl.t === 'fact') {
        if (draw) { x.fillStyle = '#1F1F1F'; x.fillRect(CM, y, CPX - CM * 2, 1.5); }
        y += 20; lines(bl.a, '250 58px ' + SERIF, 64, '#1F1F1F', 0, 0); lines(bl.b, '300 28px ' + SANS, 40, '#6B6B6B', 0, 28);
      } else if (bl.t === 'btn') { // a sign at the end of the journey
        lines(bl.a, '500 24px ' + SANS, 36, '#6B6B6B', 0, 6); lines(bl.b, '250 64px ' + SERIF, 72, bl.blue ? '#0080FF' : '#1F1F1F', 0, 0);
      }
    }
    return y - 26 + CM;
  };
  const paperCanvas = (wpx, hpx) => {
    const c = document.createElement('canvas'); c.width = wpx; c.height = hpx; const x = c.getContext('2d');
    x.fillStyle = x.createPattern(grain, 'repeat'); x.fillRect(0, 0, wpx, hpx);
    const g = x.createRadialGradient(wpx / 2, hpx / 2, Math.min(wpx, hpx) * 0.3, wpx / 2, hpx / 2, Math.max(wpx, hpx) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(90,80,60,0.07)'); x.fillStyle = g; x.fillRect(0, 0, wpx, hpx);
    x.textBaseline = 'alphabetic'; return { c, x };
  };
  const cardTex = (blocks) => {
    const m = document.createElement('canvas').getContext('2d'), h = Math.ceil(setCard(m, blocks, false));
    const { c, x } = paperCanvas(CPX, h); setCard(x, blocks, true);
    const t = new T.CanvasTexture(c); t.anisotropy = 8;
    return { t, a: CPX / h };
  };
  // the section's blocks, gathered into cards
  const cardsOf = (sec) => {
    const bl = blocksOf(sec), title = [], cards = []; let cur = null;
    const flush = () => { if (cur && cur.length) cards.push(cur); cur = null; };
    for (const b of bl) {
      if (b.t === 'kick' || b.t === 'title') { title.push(b); continue; }
      if (b.t === 'sub') { flush(); cur = [b]; }
      else if (b.t === 'p' && b.mute) { flush(); cards.push([b]); }
      else if (b.t === 'p') { if (cur && cur.length === 1 && cur[0].t === 'sub') cur.push(b); else { flush(); cur = [b]; } }
      else if (b.t === 'li') { const last = cur && cur[cur.length - 1]; if (last && (last.t === 'li' || last.t === 'sub' || (last.t === 'p' && cur.length <= 2))) cur.push(b); else { flush(); cur = [b]; } }
      else if (b.t === 'quote') { flush(); cards.push([b]); }
      else if (b.t === 'fact') { if (cur && cur[0].t === 'fact') cur.push(b); else { flush(); cur = [b]; } }
    }
    flush();
    return { title, cards };
  };

  const J = { k: -1, p: 0, pT: 0, end: 0, pull: 0, items: [], clicks: [], objs: [], lmats: [] };
  const GAP = 7.5;
  function buildJourney(d) {
    disposeJourney();
    J.k = d.k; J.items = []; J.clicks = []; J.objs = []; J.lmats = [];
    const own = (m) => { J.lmats.push(m); return m; };
    const add = (o) => { sky.add(o); J.objs.push(o); return o; };
    // an item: a group that pops in when you near it and drifts out once you pass it
    const item = (z, x, y, rotY) => {
      const g = add(new T.Group()); g.position.set(x, y, z); g.rotation.y = rotY;
      const it = { g, base: V(x, y, z), o: 0, s: 0.6, rise: 0.5, shown: false, mats: [], ph: Math.random() * TAU };
      g.scale.setScalar(0.6); J.items.push(it); return it;
    };
    const card = (it, tex, w, h) => {
      const sm = shadowMat(), sh = plane(sm, w * 1.32, h * 1.32 + 0.25); sh.position.set(0.1, -0.16, -0.12); sh.renderOrder = 1; it.g.add(sh); it.mats.push([sm, 0.75]);
      const m = photoMat(); m.uniforms.uNear.value = 15; m.uniforms.uFar.value = 26; m.uniforms.map.value = tex;
      const mesh = plane(m, w, h); mesh.renderOrder = 2; it.g.add(mesh); it.mats.push([m, 1]);
      const cw = Math.max(w, h * 0.8) * 0.95, ch = cw / 2, cm = cloudMat(cloudTexes[J.items.length % 4], 15, 26), cl = plane(cm, cw, ch);
      cl.position.set(rand(-0.15, 0.15), -h / 2 - ch * 0.4, 0.08); cl.renderOrder = 4; it.g.add(cl); it.mats.push([cm, 1]);
      return mesh;
    };
    const outline = (it, w, h, mesh, tip, onClick) => {
      const o = new Sketch(), hw = w / 2 + 0.07, hh = h / 2 + 0.07;
      o.poly([V(-hw, -hh, 0.01), V(hw, -hh, 0.01), V(hw, hh, 0.01), V(-hw, hh, 0.01)], true);
      const om = own(lineMat({ far: 40, draw: 1, opacity: 0 })); it.g.add(o.build(om, { passes: 1 })); it.mats.push([om, 0.9]);
      it.g.updateMatrixWorld(true);
      const c = { mesh, mats: [om], samples: o.samples(260).map((p) => p.applyMatrix4(it.g.matrixWorld)), tip, onClick, it };
      J.clicks.push(c);
    };

    const { title, cards } = cardsOf(d.sec);
    const imgs = [...d.sec.querySelectorAll('.ba-photos img')];
    // the title, straight ahead, with the drawn thing for this kind of door beside it
    let z = -9;
    { const tx = cardTex(title), w = 3.7, h = w / tx.a, it = item(z, 0, 0.55, 0); it.near = 5; card(it, tx.t, w, h);
      const tm = own(lineMat({ far: 40, draw: 1, opacity: 0 })), th = thing(d.kind).build(tm); th.scale.setScalar(0.62); th.position.set(2.6, -2.1, -0.4); th.rotation.y = -0.5; it.g.add(th); it.mats.push([tm, 1]); it.spin = th; }
    // the story, card by card, with the photos spread between
    const seq = []; let pi = 0;
    cards.forEach((c, i) => { seq.push({ c }); const want = Math.round((i + 1) * imgs.length / Math.max(1, cards.length)); while (pi < want) seq.push({ img: imgs[pi++] }); });
    while (pi < imgs.length) seq.push({ img: imgs[pi++] });
    seq.forEach((e, i) => {
      z -= e.img ? GAP * 0.9 : GAP;
      const side = i % 2 ? 1 : -1, y = rand(-0.2, 0.45);
      if (e.c) {
        const tx = cardTex(e.c), w = 2.8, h = w / tx.a, it = item(z, side * 1.85, y, -side * 0.24); card(it, tx.t, w, h);
      } else {
        const a = (+e.img.getAttribute('width') || 4) / (+e.img.getAttribute('height') || 3);
        let pw = 2.4, ph = pw / a; if (ph > 2.5) { ph = 2.5; pw = ph * a; }
        const bw = pw + 0.24, bh = ph + 0.6, it = item(z, side * 2.0, y, -side * 0.28);
        // a print: the photo, whole, on a paper mount with a wider foot
        const { c } = paperCanvas(256, Math.round(256 * bh / bw)); const mt = new T.CanvasTexture(c);
        const mount = card(it, mt, bw, bh);
        const pm = photoMat(); pm.uniforms.uNear.value = 15; pm.uniforms.uFar.value = 26;
        const ph1 = plane(pm, pw, ph); ph1.position.set(0, 0.18, 0.01); ph1.renderOrder = 3; it.g.add(ph1); it.mats.push([pm, 0]);
        photoTex(e.img.getAttribute('src')).then((t) => { if (!t || J.k !== d.k) return; pm.uniforms.map.value = t; const m = it.mats.find((q) => q[0] === pm); if (m) m[1] = 1; });
        outline(it, bw, bh, mount, { name: e.img.getAttribute('alt') || 'Photo', quip: 'Click to see it whole.' }, () => openPhoto(e.img));
      }
    });
    // the end: back to the corridor, or on to the next door
    z -= GAP;
    const sign = (x, a, bb, blue, onClick, tip) => {
      const tx = cardTex([{ t: 'btn', a, b: bb, blue }]), w = 2.6, h = w / tx.a, it = item(z, x, 0.2, -Math.sign(x) * 0.15), mesh = card(it, tx.t, w, h);
      outline(it, w, h, mesh, tip, onClick);
    };
    const next = doors[d.k + 1];
    sign(next ? -1.5 : 0, 'Back', 'To the corridor', false, () => closePanel(), { name: 'Back to the corridor', quip: 'Or press Esc.' });
    if (next) sign(1.5, 'Next door', next.tip.name, true, () => goDoor(d.k + 1), { name: next.tip.name, quip: next.tip.quip });
    J.end = 2 - (z + 5.2);

    // the sky: clouds at every depth on both sides, a sea of cloud below, and a few birds in lines
    for (let zz = 2; zz > z - 18; zz -= 3.2) {
      const sd = Math.random() < 0.5 ? -1 : 1, w = rand(2.2, 5.5), m = cloudMat(cloudTexes[Math.floor(rand(0, 4))]);
      const cl = add(plane(m, w, w / 2)); cl.position.set(sd * rand(4.8, 14), rand(-2.2, 5.5), zz + rand(-1, 1)); cl.renderOrder = -2;
      if (Math.random() < 0.6) { const w2 = rand(6, 10), m2 = cloudMat(cloudTexes[Math.floor(rand(0, 4))], 16, 36), sea = add(plane(m2, w2, w2 / 2)); m2.uniforms.uOpacity.value = 0.75; sea.position.set((Math.random() < 0.5 ? -1 : 1) * rand(2.5, 15), rand(-7, -5.6), zz + rand(-1, 1)); sea.renderOrder = -3; }
    }
    J.birds = [];
    for (let zz = -6; zz > z - 6; zz -= rand(9, 15)) {
      const bs = new Sketch(), bm = own(lineMat({ far: 40, draw: 1, opacity: 0.7 }));
      bs.poly([V(-0.28, 0.1, 0), V(-0.12, 0.02, 0), V(0, -0.03, 0)]).poly([V(0, -0.03, 0), V(0.12, 0.02, 0), V(0.28, 0.1, 0)]);
      const bird = add(bs.build(bm, { passes: 1 })); bird.position.set(rand(-5, 5), rand(1.6, 3.6), zz); bird.userData.ph = rand(0, TAU); bird.userData.vx = rand(-0.004, 0.004); J.birds.push(bird);
    }
    // doodles in the distance, for depth: scribbled clouds, sparks, spirals, loops
    const dd = new Sketch();
    for (let zz = -4; zz > z - 10; zz -= 4.2) {
      const sd = Math.random() < 0.5 ? -1 : 1, c = V(sd * rand(4.5, 10), rand(-2.5, 4.5), zz + rand(-1, 1)), kind = Math.floor(rand(1, 4));
      if (kind === 0) { const r = rand(0.35, 0.7); for (let j = 0; j < 4; j++) dd.poly(circle(V(c.x + j * r * 0.9 - r * 1.3, c.y + (j % 2) * r * 0.35, c.z), r * (j % 2 ? 0.85 : 0.65), 'xy', 18, Math.PI * 0.05, Math.PI * 1.05)); dd.line(V(c.x - r * 2, c.y - r * 0.4, c.z), V(c.x + r * 2.4, c.y - r * 0.4, c.z)); }
      else if (kind === 1) { const r = rand(0.15, 0.3); for (let j = 0; j < 4; j++) { const an = j * Math.PI / 4; dd.line(V(c.x - Math.cos(an) * r, c.y - Math.sin(an) * r, c.z), V(c.x + Math.cos(an) * r, c.y + Math.sin(an) * r, c.z)); } }
      else if (kind === 2) { const sp = []; for (let j = 0; j < 40; j++) { const an = j * 0.45, r = 0.03 + j * 0.012; sp.push(V(c.x + Math.cos(an) * r, c.y + Math.sin(an) * r, c.z)); } dd.poly(sp); }
      else { const lp = []; for (let j = 0; j < 36; j++) { const tt = j / 35 * TAU; lp.push(V(c.x + Math.sin(tt) * 0.6, c.y + Math.sin(tt * 2) * 0.25, c.z + Math.cos(tt) * 0.2)); } dd.poly(lp); }
    }
    const ddm = own(lineMat({ far: 42, draw: 1, opacity: 0.5 })); add(dd.build(ddm, { passes: 1 }));
    J.p = -7; J.pT = 0; J.pull = 0; pf.x = 0;
  }
  function disposeJourney() {
    J.objs.forEach((o) => { sky.remove(o); o.traverse((c) => { c.geometry?.dispose(); if (c.material) { const tx = c.material.uniforms?.map?.value; if (tx && !tx.userData?.keep) tx.dispose(); c.material.dispose(); } }); });
    J.lmats.forEach((m) => { const i = mats.indexOf(m); if (i >= 0) mats.splice(i, 1); });
    J.objs = []; J.items = []; J.clicks = []; J.lmats = []; J.k = -1;
  }
  // each frame: cards near you pop in, cards behind you or far ahead slip away
  function stepJourney(t) {
    const cz = camera.position.z;
    for (const it of J.items) {
      const dist = cz - it.base.z, want = dist > (it.near || 1.6) && dist < 21;
      if (want !== it.shown) {
        it.shown = want; gsap.killTweensOf(it);
        if (want) { gsap.to(it, { o: 1, duration: 0.45, ease: 'power1.out' }); gsap.to(it, { s: 1, rise: 0, duration: 0.85, ease: 'back.out(1.6)' }); }
        else gsap.to(it, { o: 0, s: 0.8, duration: 0.35, ease: 'power1.in' });
      }
      it.g.scale.setScalar(it.s);
      it.g.position.y = it.base.y - it.rise + Math.sin(t * 0.55 + it.ph) * 0.04;
      for (const [m, f] of it.mats) m.uniforms.uOpacity.value = it.o * f;
      if (it.spin) it.spin.rotation.y = -0.5 + Math.sin(t * 0.4) * 0.25;
    }
    hits.room = [...J.clicks.filter((c) => c.it.o > 0.6), planeItem];
    // the plane: ahead and below, following the cursor softly, banking into its turns, riding the air
    const tx = ps.x * 1.3, dx = tx - pf.x; pf.x += dx * 0.035;
    const vel = Math.max(-1, Math.min(1, (J.pT - J.p) * 0.25));
    plane3.position.set(camera.position.x * 0.4 + pf.x, -0.78 + ps.y * 0.2 + Math.sin(t * 1.3) * 0.05 - vel * 0.08, camera.position.z - 4.6);
    plane3.rotation.set(0.16 + Math.sin(t * 1.1) * 0.03 - vel * 0.06, -dx * 0.35, -dx * 0.9 + Math.sin(t * 0.8) * 0.06 + pf.roll, 'YXZ');
    for (const bd of J.birds || []) { bd.scale.y = 0.4 + Math.abs(Math.sin(t * 5 + bd.userData.ph)) * 0.9; bd.position.x += bd.userData.vx; }
  }

  // a photo, seen whole: closes on Esc, a click anywhere, or the button
  const lb = document.createElement('div');
  lb.className = 'ba-lightbox'; lb.hidden = true; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true'); lb.setAttribute('aria-label', 'Photo');
  lb.innerHTML = '<button type="button" class="ba-lb-close">Close</button><img alt="">';
  document.body.appendChild(lb);
  const lbImg = lb.querySelector('img');
  let lbFrom = null;
  function openPhoto(img) { lbFrom = document.activeElement; lbImg.src = img.getAttribute('src'); lbImg.alt = img.getAttribute('alt') || ''; lb.hidden = false; gsap.fromTo(lb, { opacity: 0 }, { opacity: 1, duration: 0.3 }); gsap.fromTo(lbImg, { scale: 0.92 }, { scale: 1, duration: 0.5, ease: 'power3.out' }); lb.querySelector('button').focus(); hover(null); }
  function closePhoto() { if (lb.hidden) return false; gsap.to(lb, { opacity: 0, duration: 0.25, onComplete: () => { lb.hidden = true; lbImg.removeAttribute('src'); } }); lbFrom?.focus?.(); return true; }
  lb.addEventListener('click', () => closePhoto());

  // the years, painted on the floor where each one starts
  let lastYear = '';
  doors.forEach((d) => {
    const y = d.sec.dataset.year || ''; if (!y || y === lastYear) return; lastYear = y;
    const t = label(y === 'now' ? 'Now' : y, '250 160px Canela', 1.3, { far: 34 });
    t.mesh.rotation.x = -Math.PI / 2; t.mesh.position.set(0, 0.012, d.z + 3); corridor.add(t.mesh); frameMats.push(t.mat);
  });

  // the end: double doors under the footer's line, which open back onto the start
  const endSk = new Sketch(), ew = 1.5, eh = 3.2;
  endSk.poly([V(-ew, 0, END), V(-ew, eh, END), V(ew, eh, END), V(ew, 0, END)]);
  endSk.poly([V(-ew - 0.14, 0, END), V(-ew - 0.14, eh + 0.14, END), V(ew + 0.14, eh + 0.14, END), V(ew + 0.14, 0, END)]);
  endSk.line(V(-CW, CH, END), V(CW, CH, END)).line(V(-CW, 0, END), V(-ew - 0.14, 0, END)).line(V(ew + 0.14, 0, END), V(CW, 0, END)).line(V(-CW, 0, END), V(-CW, CH, END)).line(V(CW, 0, END), V(CW, CH, END));
  const endMat = lineMat({ far: 60 }); corridor.add(endSk.build(endMat));
  const endLeaves = [-1, 1].map((s) => {
    const g = new T.Group(); g.position.set(s * ew, 0, END + 0.01); corridor.add(g);
    const l = new Sketch();
    l.poly([V(0, 0.02, 0), V(0, eh - 0.03, 0), V(-s * (ew - 0.03), eh - 0.03, 0), V(-s * (ew - 0.03), 0.02, 0)], true);
    l.poly([V(-s * 0.25, 0.4, 0), V(-s * 0.25, eh - 0.4, 0), V(-s * (ew - 0.3), eh - 0.4, 0), V(-s * (ew - 0.3), 0.4, 0)], true);
    l.line(V(-s * (ew - 0.15), 1.3, 0), V(-s * (ew - 0.15), 1.8, 0));
    const m = lineMat({ far: 60 }); g.add(l.build(m));
    return { g, m, s };
  });
  const codeText = document.querySelector('.ba-loop code')?.textContent.trim() || 'while (designing) { look(); make(); look(); }';
  const code = label(codeText, '400 64px ui-monospace, Consolas, monospace', 0.2, { far: 60 });
  code.mesh.position.set(0, eh + 0.45, END + 0.02); corridor.add(code.mesh);

  const hallDust = new Dust(corridor, 520, () => ({ x0: -CW + 0.2, x1: CW - 0.2, y0: 0.2, y1: CH - 0.3, z0: camera.position.z - 22, z1: camera.position.z + 1 }));
  const corridorMats = [hallMat, hallLightMat, endMat, code.mat, ...doors.flatMap((d) => d.mats), ...frameMats, ...endLeaves.map((l) => l.m)];
  const corridorLines = [hallMat, hallLightMat, endMat, ...doors.flatMap((d) => d.mats.filter((m) => m.uniforms.uDraw)), ...doors.map((d) => d.arMat), ...frameMats.filter((m) => m.uniforms.uDraw), ...endLeaves.map((l) => l.m)];
  const corridorPlanes = () => [code.mat, ...doors.flatMap((d) => d.mats.filter((m) => !m.uniforms.uDraw)), ...frameMats.filter((m) => !m.uniforms.uDraw), ...photos.filter((p) => p.mat.uniforms.map.value).map((p) => p.mat)];
  corridorLines.forEach((m) => { m.userData.o = m.uniforms.uOpacity.value; });
  const fadeCorridor = (on, dur = 0.9) => {
    corridorLines.forEach((m) => gsap.to(m.uniforms.uOpacity, { value: on ? m.userData.o : 0, duration: dur, overwrite: 'auto' }));
    corridorPlanes().forEach((m) => gsap.to(m.uniforms.uOpacity, { value: on ? 1 : 0, duration: dur, overwrite: 'auto' }));
    gsap.to(hallDust.mat.uniforms.uOpacity, { value: on ? 0.4 : 0, duration: dur });
  };

  /* ================================================================== the HUD and the HTML around the world */
  const hud = document.createElement('div');
  hud.className = 'ba-hud';
  hud.innerHTML = '<p class="ba-hint" aria-live="polite"></p><div class="ba-hud-btns"><button type="button" class="ba-hud-btn" data-act="trophies" aria-expanded="false"></button><button type="button" class="ba-hud-btn" data-act="sound" aria-pressed="false">Sound off</button><button type="button" class="ba-hud-btn" data-act="text" hidden>Read it as text</button><button type="button" class="ba-hud-btn" data-act="plain">Read it as a page</button></div><ul class="ba-trophies" hidden></ul>';
  document.body.appendChild(hud);
  const hint = hud.querySelector('.ba-hint');
  const setHint = (t) => { if (hint.textContent !== t) hint.textContent = t; };
  hud.querySelector('[data-act="plain"]').addEventListener('click', () => { sessionStorage.setItem('ba-plain', '1'); location.reload(); });
  const textBtn = hud.querySelector('[data-act="text"]');
  textBtn.addEventListener('click', () => showText());
  // the back button: one place, top left, always one step back (a journey to the corridor, the corridor to the book)
  const back = document.createElement('button');
  back.type = 'button'; back.className = 'ba-back'; back.hidden = true;
  back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg><span></span>';
  document.body.appendChild(back);
  const backT = back.querySelector('span');
  back.addEventListener('click', () => stepBack());
  function stepBack() { if (S.busy) return; if (S.mode === 'room') closePanel(); else if (S.mode === 'corridor') closeBook(); }
  const setBack = () => {
    const t = S.mode === 'room' ? 'Back to the corridor' : S.mode === 'corridor' ? 'Close the book' : '';
    back.hidden = !t; if (backT.textContent !== t) backT.textContent = t; textBtn.hidden = S.mode !== 'room';
  };

  /* ------------------------------------------------------------------ trophies (Claude's names, for Abhishek's review) */
  const TROPHIES = [
    ['book', 'Opened the sketchbook'],
    ['wave', 'Waved back'],
    ['dragon', 'Met the dragon'],
    ['vr', 'Learned VR in a week'],
    ['404', '404: Trophy Not Found'],
    ['all', 'Opened every door'],
    ['loop', 'Went round the loop'],
  ];
  const opened = new Set();
  let got = new Set(); try { got = new Set(JSON.parse(localStorage.getItem('ba-trophies') || '[]')); } catch (e) {}
  const tBtn = hud.querySelector('[data-act="trophies"]'), tList = hud.querySelector('.ba-trophies');
  const toast = document.createElement('div'); toast.className = 'ba-toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast);
  const drawTrophies = () => {
    tBtn.textContent = 'Trophies ' + got.size + '/' + TROPHIES.length;
    tList.innerHTML = TROPHIES.map(([id, name]) => '<li class="' + (got.has(id) ? 'is-got' : '') + '">' + (got.has(id) ? name : '? ? ?') + '</li>').join('');
  };
  function award(id) {
    if (got.has(id)) return;
    got.add(id); try { localStorage.setItem('ba-trophies', JSON.stringify([...got])); } catch (e) {}
    drawTrophies(); snd.chime();
    toast.textContent = 'Trophy: ' + TROPHIES.find((t) => t[0] === id)[1];
    gsap.killTweensOf(toast); gsap.fromTo(toast, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.5, ease: 'power3.out' }); gsap.to(toast, { opacity: 0, duration: 0.6, delay: 3 });
  }
  function checkTrophies(d) {
    const id = d.sec.id;
    if (id === 'com') award('dragon');
    if (id === 'sih') award('vr');
    if (id === 'not-found') award('404');
    if (opened.size === doors.length) award('all');
  }
  const showTrophies = (open) => { tList.hidden = !open; tBtn.setAttribute('aria-expanded', String(open)); };
  tBtn.addEventListener('click', () => showTrophies(tList.hidden));
  document.addEventListener('pointerdown', (e) => { if (!tList.hidden && !e.target.closest('.ba-trophies, [data-act="trophies"]')) showTrophies(false); });
  drawTrophies();

  /* ------------------------------------------------------------------ sound: off until asked for, all made here, no files */
  const snd = (() => {
    let ctx = null, on = false, noiseBuf = null;
    try { on = localStorage.getItem('ba-sound') === '1'; } catch (e) {}
    const start = () => {
      if (ctx) return ctx.state === 'suspended' && ctx.resume();
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    };
    const noise = (dur, type, f0, f1, vol) => {
      if (!on || !ctx) return;
      const t = ctx.currentTime, n = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
      n.buffer = noiseBuf; fl.type = type; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      n.connect(fl).connect(g).connect(ctx.destination); n.start(t, Math.random() * 0.5); n.stop(t + dur + 0.05);
    };
    const tone = (f, dur, vol, at = 0, type = 'sine', f1) => {
      if (!on || !ctx) return;
      const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.05);
    };
    const btn = hud.querySelector('[data-act="sound"]');
    const show = () => { btn.textContent = on ? 'Sound on' : 'Sound off'; btn.setAttribute('aria-pressed', String(on)); };
    btn.addEventListener('click', () => { on = !on; try { localStorage.setItem('ba-sound', on ? '1' : '0'); } catch (e) {} if (on) start(); show(); });
    if (on) addEventListener('pointerdown', start, { once: true });
    show();
    return {
      step: () => noise(0.09, 'lowpass', 900, 300, 0.05),                       // a soft footstep on paper
      page: () => noise(0.7, 'bandpass', 2500, 600, 0.08),                      // the cover turning
      door: (shut) => shut ? (tone(90, 0.18, 0.12, 0, 'triangle'), noise(0.12, 'lowpass', 600, 200, 0.06)) : (tone(160, 0.6, 0.03, 0, 'sawtooth', 110), noise(0.5, 'bandpass', 1200, 500, 0.03)),
      whoosh: () => noise(0.8, 'lowpass', 300, 3000, 0.06),
      chime: () => { tone(880, 0.6, 0.06); tone(1320, 0.8, 0.05, 0.12); },
    };
  })();

  const tip = document.createElement('div');
  tip.className = 'ba-tip'; tip.setAttribute('aria-hidden', 'true');
  document.body.appendChild(tip);

  const flash = document.createElement('div');
  flash.className = 'ba-flash'; flash.setAttribute('aria-hidden', 'true');
  document.body.appendChild(flash);

  // each door's text becomes a panel with a close button
  doorSecs.forEach((sec, k) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'ba-close'; b.textContent = 'Close the text';
    b.addEventListener('click', () => { hideText(); renderer.domElement.focus?.(); });
    sec.prepend(b);
    sec.querySelector('h2').setAttribute('tabindex', '-1');
  });

  /* ================================================================== state and moves */
  const S = { mode: 'front', walk: 0, walkT: 0, yaw: 0, yawT: 0, look: 0, tilt: 0, camX: 0, camXT: 0, focus: -1, open: -1, busy: false, loops: 0, frontPull: 0 };
  const look = new T.Vector3(0, 0, 0.8);
  const camFront = { x: 0, y: 12.5, z: 12.8, lx: 0, ly: 0, lz: 0.9 };
  const pointer = new T.Vector2(-9, -9), ptr = { x: 0, y: 0 }, ps = { x: 0, y: 0 }; // ps: the pointer, smoothed, for the camera
  let scene = front;

  function openBook(then) {
    if (S.mode !== 'front' || S.busy) return;
    S.busy = true; hover(null); snd.page(); award('book');
    const tl = gsap.timeline({ onComplete: () => { S.busy = false; then && then(); } });
    tl.to(hinge.rotation, { z: Math.PI, x: 0, duration: 1.5, ease: 'power2.inOut' }, 0)
      .add(() => root.classList.add('ba-opening'), 0)
      .to([bandMat.uniforms.uOpacity, logoMat?.uniforms.uOpacity, nameL.mat.uniforms.uOpacity, frameMat.uniforms.uOpacity].filter(Boolean), { value: 0, duration: 0.4 }, 0)
      .to(stickers, { opacity: 0, duration: 0.5 }, 0.5)
      .to(ruleMat.uniforms.uOpacity, { value: 0.55, duration: 0.6 }, 0.7)
      .fromTo(pageMat.uniforms.uDraw, { value: 0 }, { value: 1, duration: 1.1, ease: 'power1.inOut' }, 0.8)
      .to(camFront, { x: 0, y: 3.0, z: 1.5, lx: 0, ly: 0, lz: 0.05, duration: 1.4, ease: 'power3.inOut' }, 1.5)
      .to(frontDust.mat.uniforms.uOpacity, { value: 0, duration: 0.6 }, 1.5)
      .to(flash, { opacity: 1, duration: 0.35, ease: 'power1.in' }, 2.6)
      .add(() => enterCorridor(), 2.95)
      .to(flash, { opacity: 0, duration: 0.6, ease: 'power1.out' }, 3.0);
  }

  function enterCorridor() {
    S.mode = 'corridor'; scene = corridor;
    S.walk = S.walkT = 0; S.yaw = S.yawT = 0; S.camX = S.camXT = 0; S.focus = -1;
    root.classList.add('ba-in');
    corridorMats.forEach((m) => { if (m.uniforms.uDraw) m.uniforms.uDraw.value = 0; else m.uniforms.uOpacity.value = 0; });
    corridorMats.forEach((m, i) => {
      if (m.uniforms.uDraw) gsap.to(m.uniforms.uDraw, { value: 1, duration: 1.6, delay: 0.1 + (i % 6) * 0.08, ease: 'power1.inOut' });
      else gsap.to(m.uniforms.uOpacity, { value: 1, duration: 0.8, delay: 1 });
    });
    gsap.fromTo(hallDust.mat.uniforms.uOpacity, { value: 0 }, { value: 0.4, duration: 1.4, delay: 0.6 });
  }

  function closeBook() {
    if (S.mode !== 'corridor' || S.busy) return;
    closePanel(true);
    S.busy = true;
    gsap.timeline({ onComplete: () => { S.busy = false; } })
      .to(flash, { opacity: 1, duration: 0.3 })
      .add(() => {
        S.mode = 'front'; scene = front; root.classList.remove('ba-in');
        Object.assign(camFront, { x: 0, y: 3.0, z: 1.5, lx: 0, ly: 0, lz: 0.05 });
      })
      .to(flash, { opacity: 0, duration: 0.5 })
      .to(camFront, { x: 0, y: 12.5, z: 12.8, lx: 0, ly: 0, lz: 0.9, duration: 1.3, ease: 'power3.inOut' }, '<')
      .to(hinge.rotation, { z: 0, duration: 1.3, ease: 'power2.inOut' }, '-=0.6')
      .to(ruleMat.uniforms.uOpacity, { value: 0, duration: 0.4 }, '<')
      .to([bandMat.uniforms.uOpacity, logoMat?.uniforms.uOpacity, nameL.mat.uniforms.uOpacity, frameMat.uniforms.uOpacity].filter(Boolean), { value: 1, duration: 0.5 }, '-=0.3')
      .add(() => root.classList.remove('ba-opening'), '<')
      .to(stickers, { opacity: 1, duration: 0.5 }, '<')
      .to(frontDust.mat.uniforms.uOpacity, { value: 0.5, duration: 0.6 }, '<');
  }

  function faceDoor(k) {
    const d = doors[k];
    S.focus = k;
    S.walkT = walkTo(d.z); S.yawT = -d.side * Math.PI / 2; S.camXT = -d.side * 0.9;
    doors.forEach((o) => gsap.to(o.arMat.uniforms.uDraw, { value: o.k === k ? 1 : 0, duration: o.k === k ? 0.8 : 0.3, delay: o.k === k ? 0.5 : 0 }));
  }
  function unfocus() {
    if (S.focus < 0) return;
    S.focus = -1; S.yawT = 0; S.camXT = 0;
    doors.forEach((o) => gsap.to(o.arMat.uniforms.uDraw, { value: 0, duration: 0.3 }));
  }
  function clickDoor(k) {
    if (S.open >= 0) return;
    if (S.focus === k) openPanel(k); else faceDoor(k);
  }
  // open a door: it swings in, you step up to it, and the page goes white as you go through into its journey
  function openPanel(k) {
    if (S.busy) return;
    const d = doors[k];
    S.busy = true; S.open = k; hover(null); snd.door(); opened.add(k); checkTrophies(d); setNav(k);
    d.anim = true; gsap.to(d.leaf.rotation, { y: -d.side * 1.4, duration: 1.0, ease: 'power2.inOut' });
    S.camXT = d.side * (CW - 1.1);
    gsap.timeline({ onComplete: () => { S.busy = false; } })
      .to(flash, { opacity: 1, duration: 0.45, ease: 'power1.in' }, 0.85)
      .add(() => {
        buildJourney(d); S.mode = 'room'; scene = sky; camera.fov = 50; camera.updateProjectionMatrix();
        gsap.to(skyDust.mat.uniforms.uOpacity, { value: 0.45, duration: 1.2 });
        d.sec.classList.add('is-room');
        setTimeout(() => d.sec.querySelector('h2').focus({ preventScroll: true }), 50);
      })
      .to(flash, { opacity: 0, duration: 0.7, ease: 'power1.out' });
  }
  // step back out: white, then the corridor, standing at the door as it swings shut
  function closePanel(quiet) {
    if (S.open < 0) return;
    const k = S.open, d = doors[k];
    hideText(); closePhoto(); hover(null);
    const finish = () => {
      disposeJourney(); skyDust.mat.uniforms.uOpacity.value = 0;
      d.sec.classList.remove('is-room');
      S.mode = 'corridor'; scene = corridor; S.open = -1; S.focus = k;
      camera.fov = 35; camera.updateProjectionMatrix();
      S.walk = S.walkT = walkTo(d.z); S.yaw = S.yawT = -d.side * Math.PI / 2; S.look = 0; S.tilt = 0;
      S.camX = d.side * (CW - 1.1); S.camXT = -d.side * 0.9;
      gsap.to(d.leaf.rotation, { y: 0, duration: 0.9, delay: 0.35, ease: 'power2.inOut', onStart: () => snd.door(true), onComplete: () => { d.anim = false; } });
      if (!quiet) renderer.domElement.focus?.();
    };
    if (quiet) { finish(); return; }
    S.busy = true;
    gsap.timeline({ onComplete: () => { S.busy = false; } })
      .to(flash, { opacity: 1, duration: 0.35, ease: 'power1.in' })
      .add(finish)
      .to(flash, { opacity: 0, duration: 0.6, ease: 'power1.out' });
  }
  // the same story as plain text, over the journey, for anyone who would rather read it that way
  function showText() { if (S.open < 0) return; const d = doors[S.open]; d.sec.classList.add('is-open'); root.classList.add('ba-panel'); d.sec.scrollTop = 0; setTimeout(() => d.sec.querySelector('h2').focus({ preventScroll: true }), 50); }
  function hideText() { doorSecs.forEach((sec) => sec.classList.remove('is-open')); root.classList.remove('ba-panel'); }
  // the header's years walk to that year's first door and open it
  const navLinks = [...document.querySelectorAll('.wk-chapters a')];
  const navAt = navLinks.map((a) => doorSecs.findIndex((sec) => '#' + sec.id === a.getAttribute('href')));
  const setNav = (k) => navLinks.forEach((a, i) => a.classList.toggle('is-on', k >= 0 && navAt[i] <= k && (i === navLinks.length - 1 || k < navAt[i + 1])));
  setNav(-1);
  function goDoor(k) {
    if (k < 0) return;
    const go = () => {
      if (S.open >= 0) { closePanel(true); S.busy = false; }
      const far = Math.abs(S.walk - walkTo(doors[k].z)) > 14;
      const arrive = () => { faceDoor(k); setTimeout(() => { if (S.focus === k && S.open < 0) openPanel(k); }, 1600); };
      if (!far) return arrive();
      gsap.timeline().to(flash, { opacity: 1, duration: 0.35 }).add(() => { faceDoor(k); S.walk = S.walkT; S.yaw = S.yawT; S.camX = S.camXT; }).to(flash, { opacity: 0, duration: 0.5 }).add(() => setTimeout(() => { if (S.focus === k && S.open < 0) openPanel(k); }, 700));
    };
    if (S.mode === 'front') openBook(() => setTimeout(go, 300)); else go();
  }
  navLinks.forEach((a, i) => a.addEventListener('click', (e) => { e.preventDefault(); goDoor(navAt[i]); }));

  /* ------------------------------------------------------------------ the gesture: Observer walks the camera */
  const walk = (dy) => {
    if (S.busy) return;
    if (S.mode === 'front') {
      S.frontPull += dy;
      if (S.frontPull > 260) { S.frontPull = 0; openBook(); }
      return;
    }
    dy = Math.max(-140, Math.min(140, dy));
    if (S.mode === 'room') {
      if (root.classList.contains('ba-panel') || !lb.hidden) return;
      J.pT = Math.min(J.end, J.pT + dy * 0.02);
      // scrolling back past the start steps back out into the corridor
      if (J.pT < 0) { J.pT = 0; J.pull -= dy; if (J.pull > 360) { J.pull = 0; closePanel(); } } else J.pull = 0;
      return;
    }
    if (S.open >= 0) return;
    if (S.focus >= 0) unfocus();
    S.walkT = Math.max(0, S.walkT + dy * 0.013); lastWheel = performance.now();
  };
  ST.observe({
    target: window, type: 'wheel', wheelSpeed: 1, tolerance: 4,
    onChange: (self) => { if (self.event.target.closest?.('.ba-door.is-open, .ba-trophies, .ba-lightbox')) return; walk(self.deltaY); },
  });
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea')) return;
    if (e.key === 'Escape') {
      if (closePhoto()) return;
      if (!tList.hidden) { showTrophies(false); tBtn.focus(); return; }
      if (root.classList.contains('ba-panel')) hideText(); else if (S.open >= 0) closePanel(); else unfocus();
      return;
    }
    if (!lb.hidden) return;
    if (S.open >= 0) { if (['ArrowDown', 'PageDown'].includes(e.key)) walk(200); if (['ArrowUp', 'PageUp'].includes(e.key)) walk(-200); return; }
    if (['ArrowDown', 'PageDown', ' '].includes(e.key) && !e.target.closest?.('button, a')) { e.preventDefault(); walk(S.mode === 'front' ? 300 : 260); }
    if (['ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); walk(-260); }
    if (e.key === 'Enter' && S.mode === 'front' && e.target === document.body) openBook();
  });

  /* ------------------------------------------------------------------ the pointer */
  const ray = new T.Raycaster();
  let hovered = null;
  function hover(item) {
    if (item === hovered) return;
    if (hovered) { hovered.mats.forEach((m) => gsap.to(m.uniforms.uMix, { value: 0, duration: 0.5 })); hovered.onHover?.(false); }
    hovered = item;
    if (item) { item.mats.forEach((m) => gsap.to(m.uniforms.uMix, { value: 1, duration: 0.35 })); item.onHover?.(true); }
    renderer.domElement.style.cursor = item ? 'pointer' : '';
    if (item?.tip) { tip.innerHTML = '<b></b><span></span>'; tip.firstChild.textContent = item.tip.name; tip.lastChild.textContent = item.tip.quip; tip.classList.add('is-on'); }
    else tip.classList.remove('is-on');
  }
  addEventListener('pointermove', (e) => {
    pointer.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ptr.x = pointer.x; ptr.y = pointer.y;
    if (e.target !== renderer.domElement) pointer.set(-9, -9);
    tip.style.transform = `translate(${e.clientX + 18}px, ${e.clientY + 18}px)`;
  });
  renderer.domElement.addEventListener('pointerleave', () => { pointer.set(-9, -9); hover(null); });
  renderer.domElement.addEventListener('click', () => {
    if (S.busy) return;
    if (hovered?.onClick) return hovered.onClick();
    if (hovered?.wiggle && hovered.group) gsap.fromTo(hovered.group.rotation, { z: 0 }, { z: 0.12, duration: 0.12, yoyo: true, repeat: 3, ease: 'sine.inOut', onComplete: () => { hovered && (hovered.group.rotation.z = 0); } });
    else if (S.mode === 'corridor' && S.focus >= 0 && S.open < 0) unfocus();
  });

  /* ------------------------------------------------------------------ the loop */
  let endOpen = false, lastStep = 0, lastWheel = 0;
  const LOOK_MAX = 80 * Math.PI / 180;
  const clock = new T.Clock();
  let raf = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    const t = clock.getElapsedTime(), boil = Math.floor(t * 8) / 8;
    for (const m of mats) m.uniforms.uTime.value = boil;
    // he waves when you arrive, now and then after, and whenever you point at him
    if (S.mode === 'front') {
      if (t - waveAt > 7) waveAt = t;
      const w = t - waveAt < 2.2 || hovered === boyItem;
      fore.rotation.z = w ? Math.sin((t - waveAt) * 10) * 0.55 : fore.rotation.z * 0.9;
    }

    ps.x += (ptr.x - ps.x) * 0.06; ps.y += (ptr.y - ps.y) * 0.06;
    setBack();
    if (S.mode === 'room') {
      // the flight: smoothed, straight ahead, with only a touch of drift from the cursor
      J.p += (J.pT - J.p) * 0.05;
      camera.position.set(ps.x * 0.35, 0.15 + ps.y * 0.2, 2 - J.p);
      camera.rotation.set(ps.y * 0.03, -ps.x * 0.05, 0, 'YXZ');
      paperSky.position.copy(camera.position);
      stepJourney(t);
    } else if (S.mode === 'front') {
      camera.position.set(camFront.x + ps.x * 0.25, camFront.y + ps.y * 0.15, camFront.z);
      look.set(camFront.lx, camFront.ly, camFront.lz);
      camera.lookAt(look);
    } else {
      // turned far to a wall and not scrolling: step back and settle square on the nearest photo or door
      {
        const ax = Math.abs(ps.x), e = Math.min(1, Math.max(0, (ax - 0.3) / 0.6));
        if (S.focus < 0 && S.open < 0 && !S.busy) {
          S.camXT = -Math.sign(ps.x) * 1.8 * e;
          const ang = Math.abs(S.look);
          if (e > 0.55 && ang > 0.6 && performance.now() - lastWheel > 700) {
            const cz = 4 - S.walk, k = Math.max(0, Math.min(doors.length - 1, Math.round((doorZ(0) - cz) / SP)));
            const target = walkTo(doors[k].z + (CW + Math.abs(S.camX)) / Math.tan(ang));
            if (Math.abs(target - S.walkT) < SP * 0.75) S.walkT += (target - S.walkT) * 0.02;
          }
        }
      }
      S.walk += (S.walkT - S.walk) * 0.045;
      S.yaw += (S.yawT - S.yaw) * 0.035;
      S.camX += (S.camXT - S.camX) * 0.035;
      // near the end the double doors open; past them the corridor starts again
      const nearEnd = S.walk > WALK_MAX - 7;
      if (nearEnd !== endOpen) { endOpen = nearEnd; endLeaves.forEach((l) => gsap.to(l.g.rotation, { y: endOpen ? l.s * 1.35 : 0, duration: 1, ease: 'power3.out' })); }
      if (S.walk > WALK_MAX - 0.4 && !S.busy) {
        S.busy = true; S.loops++; snd.whoosh(); award('loop');
        gsap.timeline({ onComplete: () => { S.busy = false; } })
          .to(flash, { opacity: 1, duration: 0.25 })
          .add(() => { S.walk = S.walkT = 0; })
          .to(flash, { opacity: 0, duration: 0.6 });
      }
      S.walkT = Math.min(S.walkT, WALK_MAX);
      const z = 4 - S.walk;
      loadPhotos(z);
      if (Math.abs(S.walk - lastStep) > 1.3) { lastStep = S.walk; snd.step(); }
      camera.position.set(S.camX, 1.7, z); // no head bob: it only makes people queasy
      // the cursor turns the head, up to 80 degrees towards either wall, with a still zone in the middle
      const free = S.focus < 0 && S.open < 0 && !S.busy;
      const ax = Math.abs(ps.x), ease = Math.min(1, Math.max(0, (ax - 0.3) / 0.6));
      // as a door comes up, the head turns towards it on its own and the door leans open a little, then both settle
      let glance = 0;
      for (const d of doors) {
        const dist = z - d.z; let st = 0;
        if (dist > 2.5 && dist < 9) st = (9 - dist) / 6.5; else if (dist > -1.5 && dist <= 2.5) st = (dist + 1.5) / 4;
        st = st * (2 - st);
        if (Math.abs(st) > Math.abs(glance)) glance = -d.side * st * 0.42;
        if (S.open !== d.k && !d.anim) { const lean = S.focus === d.k ? 0.12 : st * 0.22; d.leaf.rotation.y += (-d.side * lean - d.leaf.rotation.y) * 0.05; }
      }
      const lookT = free ? -Math.sign(ps.x) * ease * ease * (3 - 2 * ease) * LOOK_MAX + glance * (1 - ease) : -ps.x * 0.03;
      S.look += (lookT - S.look) * 0.025; S.tilt += ((free ? ps.y * 0.05 + ease * 0.06 : ps.y * 0.02) - S.tilt) * 0.03;
      camera.rotation.set(S.tilt, S.yaw + S.look, 0, 'YXZ');
    }

    // the pointer finds one thing at a time
    if (!S.busy && lb.hidden && (S.open < 0 || (S.mode === 'room' && !root.classList.contains('ba-panel'))) && pointer.x > -2) {
      ray.setFromCamera(pointer, camera);
      const list = hits[S.mode];
      const found = ray.intersectObjects(list.map((h) => h.mesh), false)[0];
      hover(found ? list.find((h) => h.mesh === found.object) : null);
    } else if (hovered) hover(null);

    if (S.mode === 'front') frontDust.update(hovered?.samples); else if (S.mode === 'corridor') hallDust.update(hovered?.samples); else skyDust.update(hovered?.samples);

    if (S.mode === 'front') setHint('Click the sketchbook, or scroll, to open it.');
    else if (S.mode === 'room') setHint(J.pT >= J.end - 0.5 ? 'The end of this door. Back to the corridor, or on to the next.' : 'Scroll to fly through. Click a photo to see it whole.');
    else if (S.focus >= 0) setHint('Click the door again to open it.');
    else if (S.loops) setHint('Round the loop ' + (S.loops === 1 ? 'once' : S.loops + ' times') + '. Keep walking, or open a door.');
    else setHint('Scroll to walk. Click a door to face it, again to open it.');

    renderer.render(scene, camera);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAnimationFrame(raf); else { clock.getDelta(); raf = requestAnimationFrame(frame); } });

  /* ------------------------------------------------------------------ the first lines */
  root.classList.add('ba-ready');
  raf = requestAnimationFrame(frame);
  const load = document.querySelector('.ba-load');
  if (load) gsap.to(load, { opacity: 0, duration: 0.6, delay: 0.2, onComplete: () => load.remove() });
  const frontMats = [tableMat, bodyMat, bandMat, coverMat, frameMat, boyMat, ...props.flatMap((p) => p.mats.filter((m) => m.uniforms.uDraw))];
  frontMats.forEach((m, i) => gsap.fromTo(m.uniforms.uDraw, { value: 0 }, { value: 1, duration: 2.2, delay: 0.3 + i * 0.09, ease: 'power1.inOut' }));
  gsap.to([nameL.mat.uniforms.uOpacity, logoMat?.uniforms.uOpacity].filter(Boolean), { value: 1, duration: 1, delay: 1.8 });
  gsap.to(stickers, { opacity: 1, duration: 0.8, delay: 2.2, stagger: 0.1 });
  gsap.to(frontDust.mat.uniforms.uOpacity, { value: 0.5, duration: 1.5, delay: 1.5 });
  gsap.fromTo(camFront, { y: 15, z: 16 }, { y: 12.5, z: 12.8, duration: 2.6, ease: 'power3.out' });
}
