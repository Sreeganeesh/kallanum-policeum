import * as THREE from 'three';

// The table on a red-oxide veranda floor, with lacquered wooden toys as players and monsoon rain outside.
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const GOLD = 0xe2a72e, SKIN = [0xc98d5c, 0xa86e42, 0xdba878, 0x8d5935];
export const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...o });
export const gold = mat(GOLD, { metalness: 0.55, roughness: 0.3, emissive: 0x3a2400 });
export const mesh = (geo, m, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(geo, typeof m === 'number' ? mat(m) : m);
  o.position.set(x, y, z);
  o.castShadow = true;
  return o;
};
export const cyl = (a, b, h, n = 24) => new THREE.CylinderGeometry(a, b, h, n);
export const ball = (r) => new THREE.SphereGeometry(r, 20, 14);
export const torus = (r, t) => new THREE.TorusGeometry(r, t, 10, 28).rotateX(Math.PI / 2);
const ease = (x) => 1 - (1 - x) ** 3;

// Hats and props. The head is a sphere of radius .3 centred on y=0; the figure faces +z.
const PROPS = {
  king(g) { crown(g, 0.25, 7, 0.2, 0xd6213c); },
  queen(g) { crown(g, 0.21, 5, 0.13, 0xff6fb5); g.add(mesh(ball(0.05), 0xff6fb5, 0, 0.1, 0.3)); },
  minister(g) { g.add(mesh(torus(0.24, 0.085), 0xf7f2e4, 0, 0.17), mesh(torus(0.17, 0.085), 0xf7f2e4, 0, 0.27), mesh(ball(0.15), 0xe08a1e, 0, 0.3), mesh(ball(0.05), gold, 0, 0.22, 0.31)); },
  general(g) { const h = mesh(new THREE.SphereGeometry(0.33, 20, 10, 0, 7, 0, 1.45), gold, 0, 0.05); g.add(h, mesh(new THREE.ConeGeometry(0.05, 0.22, 10), gold, 0, 0.46), mesh(ball(0.09), 0xd6213c, 0, 0.6)); },
  police(g) { g.add(mesh(cyl(0.31, 0.29, 0.1), 0xc22a2a, 0, 0.17), mesh(cyl(0.38, 0.31, 0.12), 0xb99a5b, 0, 0.27), mesh(cyl(0.3, 0.3, 0.02), 0x1c1c1c, 0, 0.13, 0.13), mesh(ball(0.05), gold, 0, 0.25, 0.34)); },
  thief(g) {
    g.add(mesh(new THREE.SphereGeometry(0.31, 20, 10, 0, 7, 0, 1.15), 0x20242c, 0, 0.02));
    g.add(mesh(new THREE.CylinderGeometry(0.312, 0.312, 0.13, 24, 1, true, -1.3, 2.6), mat(0x20242c, { side: 2 }), 0, 0.03));
    for (const x of [-0.1, 0.1]) g.add(mesh(ball(0.045), 0xffffff, x, 0.04, 0.3));
    g.add(mesh(ball(0.25), 0x9a7442, 0.42, -0.5, 0.05), mesh(cyl(0.1, 0.06, 0.12), 0x9a7442, 0.42, -0.24, 0.05));
  },
  merchant(g) { g.add(mesh(cyl(0.2, 0.25, 0.2), 0x6b2fa0, 0, 0.3)); for (let i = 0; i < 4; i++) g.add(mesh(cyl(0.09, 0.09, 0.035), gold, 0.33, -0.72 + i * 0.045, 0.32)); },
  doctor(g) { g.add(mesh(torus(0.28, 0.045), 0xffffff, 0, 0.14), mesh(cyl(0.13, 0.08, 0.16), 0x2f8f5b, 0.33, -0.66, 0.3), mesh(cyl(0.02, 0.03, 0.22), 0xe8d9b8, 0.37, -0.53, 0.3)); },
  teacher(g) { for (const x of [-0.11, 0.11]) { const r = mesh(new THREE.TorusGeometry(0.075, 0.014, 8, 20), 0x1c1c1c, x, 0.03, 0.3); g.add(r); } g.add(mesh(new THREE.BoxGeometry(0.28, 0.07, 0.2), 0x2563c9, 0.3, -0.6, 0.32)); },
  poet(g) { g.add(mesh(torus(0.27, 0.07), 0xd6213c, 0, -0.33)); const q = mesh(new THREE.ConeGeometry(0.05, 0.4, 8), 0xffffff, 0.36, -0.4, 0.3); q.rotation.z = -0.5; g.add(q); },
  farmer(g) { g.add(mesh(new THREE.ConeGeometry(0.52, 0.28, 24), 0xd9b35f, 0, 0.27)); },
  boatman(g) { g.add(mesh(torus(0.28, 0.05), 0xf5f5f0, 0, 0.12)); const o = mesh(cyl(0.025, 0.025, 1.3), 0x8a5a2b, 0.42, -0.35, 0.1); o.add(mesh(new THREE.BoxGeometry(0.17, 0.3, 0.04), 0x8a5a2b, 0, 0.7)); g.add(o); },
  fisher(g) { g.add(mesh(cyl(0.2, 0.27, 0.16), 0x2b7fa8, 0, 0.28), mesh(cyl(0.4, 0.4, 0.025), 0x2b7fa8, 0, 0.2)); const f = mesh(ball(0.15), 0x9fc6d8, 0.36, -0.5, 0.25); f.scale.set(1.5, 0.75, 0.5); const tl = mesh(new THREE.ConeGeometry(0.1, 0.16, 4), 0x9fc6d8, 0.62, -0.5, 0.25); tl.rotation.z = Math.PI / 2; g.add(f, tl); },
  cook(g) { g.add(mesh(cyl(0.24, 0.24, 0.17), 0xffffff, 0, 0.25), mesh(ball(0.28), 0xffffff, 0, 0.42)); },
  drummer(g) { const d = mesh(cyl(0.17, 0.17, 0.42), 0xb5742e, 0, -0.55, 0.4); d.add(mesh(torus(0.175, 0.025), 0xf5ead0, 0, 0.2), mesh(torus(0.175, 0.025), 0xf5ead0, 0, -0.2)); g.add(d, mesh(torus(0.28, 0.05), 0xf0a020, 0, 0.14)); },
};
function crown(g, r, n, h, gem) {
  g.add(mesh(cyl(r, r * 0.95, 0.11), gold, 0, 0.25));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.PI / 2;
    g.add(mesh(new THREE.ConeGeometry(0.065, h, 4), gold, Math.cos(a) * r * 0.9, 0.3 + h / 2, Math.sin(a) * r * 0.9));
  }
  g.add(mesh(ball(0.05), gem, 0, 0.25, r));
}

const bodyGeo = new THREE.LatheGeometry([[0, 0], [0.4, 0], [0.43, 0.06], [0.38, 0.14], [0.42, 0.3], [0.36, 0.55], [0.2, 0.74], [0.14, 0.82], [0, 0.82]].map((p) => new THREE.Vector2(...p)), 32);

export function makeFigure(color, seed) {
  const g = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group();
  const paint = mat(color, { roughness: 0.28 });
  body.add(mesh(bodyGeo, paint), mesh(torus(0.405, 0.03), 0xf6ecd2, 0, 0.3), mesh(torus(0.37, 0.018), gold, 0, 0.5));
  for (const s of [-1, 1]) { const arm = mesh(new THREE.CapsuleGeometry(0.075, 0.26, 4, 10), paint, s * 0.37, 0.42, 0.13); arm.rotation.set(-0.7, 0, s * 0.3); body.add(arm); }
  const skin = SKIN[seed % SKIN.length];
  head.position.y = 1.05;
  head.add(mesh(ball(0.3), skin));
  const hair = mesh(new THREE.SphereGeometry(0.315, 20, 12, 0, 7, 0, 1.35), 0x17120f); hair.rotation.x = -0.45; head.add(hair);
  for (const x of [-0.1, 0.1]) head.add(mesh(ball(0.033), 0x17120f, x, 0.04, 0.285));
  if (seed % 3 === 0) for (const s of [-1, 1]) { const m = mesh(new THREE.CapsuleGeometry(0.022, 0.08, 4, 8), 0x17120f, s * 0.05, -0.08, 0.292); m.rotation.z = s * 1.2; head.add(m); }
  else if (seed % 3 === 1) { head.add(mesh(ball(0.1), 0x17120f, 0, 0.22, -0.26), mesh(ball(0.02), 0xd6213c, 0, 0.12, 0.28)); }
  const prop = new THREE.Group();
  head.add(prop);
  body.add(head);
  g.add(body);
  const ring = mesh(torus(0.52, 0.035), new THREE.MeshBasicMaterial({ color: 0xffd65c }), 0, 0.04);
  ring.castShadow = false; ring.visible = false;
  g.add(ring);
  return { g, body, head, prop, ring, role: null, phase: seed * 1.7, hop: 0 };
}

function paperTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#fbfaf3'; x.fillRect(0, 0, 128, 128);
  x.strokeStyle = '#9db9dd'; x.lineWidth = 2;
  for (let y = 16; y < 128; y += 20) { x.beginPath(); x.moveTo(0, y); x.lineTo(128, y); x.stroke(); }
  x.strokeStyle = '#e58a8a'; x.beginPath(); x.moveTo(22, 0); x.lineTo(22, 128); x.stroke();
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
}

export class Scene {
  constructor(canvas, labels, { onSlip, onPlayer }) {
    Object.assign(this, { canvas, labelRoot: labels, onSlip, onPlayer });
    this.figs = new Map(); this.slips = []; this.insets = { top: 60, bottom: 200, left: 0 }; this.anims = [];
    this.radius = 2.5; this.selectable = new Set(); this.canPick = false; this.confetti = null;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0x0c2b30); s.fog = new THREE.Fog(0x0c2b30, 13, 30);
    this.cam = new THREE.PerspectiveCamera(38, 1, 0.1, 80);
    this.dist = 12;
    this.hemi = new THREE.HemisphereLight(0xbfe3e0, 0x6b2a1c, 1.5);
    const key = this.key = new THREE.DirectionalLight(0xffe2b0, 2.3);
    key.position.set(4, 9, 5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, far: 25 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03;
    this.spot = new THREE.SpotLight(0xfff0c0, 0, 20, 0.17, 0.45, 1); this.spot.position.set(0, 8, 0);
    s.add(this.hemi, key, this.spot, this.spot.target);
    this.beam = new THREE.Mesh(new THREE.ConeGeometry(0.95, 8, 32, 1, true).translate(0, -4, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.13, side: 2, depthWrite: false }));
    this.beam.position.set(0, 8, 0); this.beam.visible = false; s.add(this.beam);
    this.room();
    this.tableG = new THREE.Group(); s.add(this.tableG);
    this.jail = this.makeJail(); this.jail.visible = false; s.add(this.jail);
    this.slipMat = mat(0xffffff, { map: paperTexture(), roughness: 0.9, side: 2 });
    const ray = this.ray = new THREE.Raycaster();
    let down = null;
    canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    canvas.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 14) return;
      const b = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), this.cam);
      if (this.canPick) {
        const hit = ray.intersectObjects(this.slips.filter((o) => !o.userData.owner), true)[0];
        if (hit) { let o = hit.object; while (o.userData.index === undefined) o = o.parent; this.onSlip(o.userData.index); }
      } else if (this.selectable.size) {
        const hit = ray.intersectObjects([...this.selectable].flatMap((id) => this.figs.get(id)?.g ?? []), true)[0];
        if (hit) { let o = hit.object; while (!o.userData.pid) o = o.parent; this.onPlayer(o.userData.pid); }
      }
    });
    addEventListener('resize', () => this.resize());
    this.resize();
    this.last = performance.now();
    r.setAnimationLoop((t) => this.frame(t));
  }

  room() {
    const s = this.scene;
    const floor = mesh(cyl(9, 9, 0.3, 64), mat(0x8d2a20, { roughness: 0.32 }), 0, -0.15); floor.receiveShadow = true;
    const rim = mesh(torus(8.7, 0.05), mat(0x1d1d1d), 0, 0.01);
    const yard = mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), 0x12383a, 0, -0.5);
    yard.castShadow = false;
    s.add(floor, rim, yard);
    for (let i = 0; i < 5; i++) {
      const a = Math.PI + (i + 0.5) * (Math.PI / 5), x = Math.cos(a) * 8, z = Math.sin(a) * 8;
      s.add(mesh(cyl(0.22, 0.27, 6), 0x5d3a22, x, 3, z), mesh(cyl(0.42, 0.46, 0.5), 0xcfc4a8, x, 0.25, z));
      if (i % 2) { const l = mesh(ball(0.2), new THREE.MeshBasicMaterial({ color: 0xffcf73 }), x * 0.9, 3.5, z * 0.9); l.castShadow = false; s.add(l, mesh(cyl(0.1, 0.24, 0.16), gold, x * 0.9, 3.72, z * 0.9)); }
    }
    const green = mat(0x1f6a4a, { side: 2, roughness: 0.8 });
    for (let i = 0; i < 9; i++) { // banana plants in the yard
      const a = Math.PI + (i / 8) * Math.PI, r = 11 + (i % 3) * 1.5, p = new THREE.Group();
      p.add(mesh(cyl(0.15, 0.25, 2.6), 0x4c7a3f, 0, 1));
      for (let k = 0; k < 6; k++) { const lf = mesh(new THREE.SphereGeometry(1, 8, 6), green); lf.scale.set(0.32, 0.04, 1.3); const piv = new THREE.Group(); lf.position.z = 1.2; piv.add(lf); piv.rotation.set(-0.7 + (k % 2) * 0.5, k * 1.05, 0, 'YXZ'); piv.position.y = 2.3; p.add(piv); }
      p.position.set(Math.cos(a) * r, -0.5, Math.sin(a) * r); s.add(p);
    }
    const n = 420, pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = 9.6 + Math.random() * 8, y = Math.random() * 10;
      pos.set([Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a) * r, y + 0.4, Math.sin(a) * r], i * 6);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9fd2d6, transparent: true, opacity: 0.35 }));
    s.add(this.rain);
  }

  makeJail() {
    const g = new THREE.Group(), iron = mat(0x3c4650, { metalness: 0.6, roughness: 0.35 });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.add(mesh(cyl(0.03, 0.03, 1.9, 8), iron, Math.cos(a) * 0.66, 0.95, Math.sin(a) * 0.66)); }
    g.add(mesh(torus(0.66, 0.05), iron, 0, 0.05), mesh(torus(0.66, 0.05), iron, 0, 1.9));
    return g;
  }

  buildTable(r) {
    this.tableG.clear();
    const top = mesh(cyl(r, r, 0.12, 64), mat(0x7a4a26, { roughness: 0.4 }), 0, 0.5); top.receiveShadow = true;
    this.tableG.add(top, mesh(torus(r, 0.06), 0x54301a, 0, 0.5), mesh(cyl(r * 0.35, r * 0.5, 0.45), 0x54301a, 0, 0.22), mesh(torus(r * 0.82, 0.014), gold, 0, 0.56));
  }

  seat(i, n) { const a = Math.PI / 2 + (i / n) * Math.PI * 2; return [Math.cos(a) * this.radius, Math.sin(a) * this.radius]; }

  setPlayers(list, meId) {
    const key = JSON.stringify([list.map((p) => p.id), meId]);
    if (key !== this.seatKey) {
      this.seatKey = key;
      const n = list.length, mine = Math.max(0, list.findIndex((p) => p.id === meId));
      this.radius = Math.max(2.05, 0.2 * n + 1.15);
      this.buildTable(this.radius - 0.75);
      for (const [id, f] of this.figs) if (!list.some((p) => p.id === id)) { this.scene.remove(f.g); f.label.remove(); this.figs.delete(id); }
      list.forEach((p, i) => {
        let f = this.figs.get(p.id);
        if (!f) {
          f = makeFigure(p.color, Number(p.id.replace(/\D/g, '')) || i);
          f.g.traverse((o) => { o.userData.pid = p.id; });
          f.label = document.createElement('div'); f.label.className = 'tag'; this.labelRoot.append(f.label);
          this.figs.set(p.id, f); this.scene.add(f.g);
          f.g.scale.setScalar(0.01); this.anim(450, (k) => f.g.scale.setScalar(Math.max(0.01, k)));
        }
        const [x, z] = this.seat((i - mine + n) % n, n);
        f.home = new THREE.Vector3(x, 0, z); f.face = Math.atan2(-x, -z);
      });
      this.resetPose();
      this.resize();
    }
    for (const p of list) {
      const f = this.figs.get(p.id);
      f.label.textContent = p.name;
      f.label.style.setProperty('--c', p.color);
      f.label.classList.toggle('me', p.id === meId);
      f.label.classList.toggle('done', !!p.done);
      f.label.classList.toggle('off', p.online === false);
    }
  }

  resetPose() {
    for (const f of this.figs.values()) { f.g.position.copy(f.home); f.g.rotation.y = f.face; f.run = false; }
    this.jail.visible = false; this.podiumG && this.scene.remove(this.podiumG); this.podiumG = null; this.tableG.visible = true;
  }

  setRoles(map) {
    for (const [id, f] of this.figs) {
      const role = map[id] ?? null;
      if (f.role === role) continue;
      f.role = role; f.prop.clear();
      if (role) { PROPS[role](f.prop); f.prop.traverse((o) => { o.userData.pid = id; }); f.hop = 1; }
    }
  }

  setSelectable(ids, selected) {
    this.selectable = new Set(ids);
    for (const [id, f] of this.figs) { f.ring.visible = id === selected; f.label.classList.toggle('picked', id === selected); }
    this.canvas.style.cursor = ids.length || this.canPick ? 'pointer' : '';
  }

  setSlips(taken, canPick) {
    this.canPick = canPick;
    const n = taken?.length ?? 0;
    if (this.slips.length !== n || (n && !taken.some(Boolean) && this.slips.some((s) => s.userData.owner))) {
      for (const s of this.slips) this.scene.remove(s);
      this.slips = [];
      for (let i = 0; i < n; i++) {
        const g = new THREE.Group();
        for (const s of [-1, 1]) { const q = mesh(new THREE.PlaneGeometry(0.4, 0.25).rotateX(-Math.PI / 2).translate(0, 0, s * 0.125), this.slipMat); q.rotation.x = s * 0.45; q.position.y = 0.06; g.add(q); }
        const hit = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.4, 0.62), new THREE.MeshBasicMaterial({ visible: false })); g.add(hit);
        const rr = (this.radius - 1.3) * Math.sqrt((i + 0.4) / n), a = i * 2.4 + 0.4;
        g.userData = { index: i, owner: null };
        const to = new THREE.Vector3(Math.cos(a) * rr, 0.57, Math.sin(a) * rr);
        g.position.copy(to); g.rotation.y = a * 3; this.scene.add(g); this.slips.push(g);
        if (!calm) { g.position.y = 4; this.anim(500 + i * 50, (k) => { if (!g.userData.owner) g.position.y = 4 + (to.y - 4) * k; }); }
      }
    }
    taken?.forEach((id, i) => {
      const s = this.slips[i];
      if (!id || s.userData.owner) return;
      s.userData.owner = id;
      const f = this.figs.get(id), from = s.position.clone();
      if (!f) { s.visible = false; return; }
      const to = f.home.clone().multiplyScalar(0.8).setY(0.68);
      this.anim(600, (k) => { s.position.lerpVectors(from, to, k); s.position.y += Math.sin(k * Math.PI) * 0.8; s.rotation.y += 0.05; });
      f.hop = 1;
    });
  }

  setVoice(mics, talking) {
    for (const [id, f] of this.figs) { f.label.classList.toggle('mic', mics.has(id)); f.label.classList.toggle('talk', talking.has(id)); }
  }

  bubble(id, text) {
    const f = this.figs.get(id);
    if (!f) return;
    f.say?.remove(); clearTimeout(f.sayT);
    f.say = document.createElement('div'); f.say.className = 'bubble'; f.say.textContent = text; this.labelRoot.append(f.say);
    f.sayT = setTimeout(() => { f.say?.remove(); f.say = null; }, 2400);
    f.hop = 1;
  }

  dim(on) { this.hemi.intensity = on ? 0.45 : 1.5; this.key.intensity = on ? 0.5 : 2.3; this.spot.intensity = on ? 90 : 0; this.beam.visible = on; }
  aim(v) {
    this.spot.target.position.set(v.x, 0.5, v.z);
    this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(v.x, -8, v.z).normalize());
  }

  sweep(ids, target, ms) {
    this.stopSweep = false;
    this.dim(true);
    const pts = ids.map((id) => this.figs.get(id)?.home).filter(Boolean);
    const end = this.figs.get(target)?.home;
    if (calm || ms < 800) return this.aim(end ?? new THREE.Vector3());
    const last = Math.max(0, ids.indexOf(target)), total = ids.length * Math.max(2, Math.round(14 / ids.length)) + last;
    this.anim(ms, (k) => {
      if (this.stopSweep) return;
      const f = k * total, i = Math.floor(f);
      if (k === 1) return this.aim(end ?? new THREE.Vector3());
      this.aim(pts[i % pts.length].clone().lerp(pts[(i + 1) % pts.length], ease(f - i)));
    });
  }
  endSweep() { this.stopSweep = true; this.dim(false); }

  showResult(caught, thief) {
    const f = this.figs.get(thief);
    if (!f) return;
    if (caught) {
      this.jail.visible = true; this.jail.position.copy(f.home);
      this.anim(450, (k) => { this.jail.position.y = 5 * (1 - k); });
    } else if (!calm) { f.run = true; f.runA = Math.atan2(f.home.z, f.home.x); }
    else f.hop = 1;
  }

  podium(ids) {
    this.resetPose(); this.tableG.visible = false;
    const g = this.podiumG = new THREE.Group();
    [[0, 1.1, GOLD], [-1.15, 0.75, 0xb9c2c9], [1.15, 0.5, 0xb06f3a]].forEach(([x, h, c], i) => {
      const f = this.figs.get(ids[i]);
      if (!f) return;
      g.add(mesh(cyl(0.56, 0.62, h, 40), mat(c, { metalness: 0.4, roughness: 0.35 }), x, h / 2, 0));
      f.g.position.set(x, h, 0); f.g.rotation.y = 0;
    });
    this.scene.add(g);
    ids.slice(3).forEach((id, i, a) => { // everyone else stands behind and cheers
      const th = Math.PI + ((i + 0.5) / a.length) * Math.PI, f = this.figs.get(id);
      f.g.position.set(Math.cos(th) * 2.6, 0, Math.sin(th) * 1.7); f.g.rotation.y = 0;
    });
    if (!calm) this.burst();
  }

  burst() {
    if (this.confetti) this.scene.remove(this.confetti);
    const n = 160, m = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.09, 0.14), new THREE.MeshBasicMaterial({ side: 2 }), n), c = new THREE.Color();
    m.userData.p = Array.from({ length: n }, (_, i) => { m.setColorAt(i, c.set(['#f5a524', '#e5484d', '#22a06b', '#3b82f6', '#fff'][i % 5])); return { x: (Math.random() - 0.5) * 7, y: 4 + Math.random() * 6, z: (Math.random() - 0.5) * 4, s: 1 + Math.random(), r: Math.random() * 6 }; });
    m.frustumCulled = false;
    this.confetti = m; this.scene.add(m);
  }

  anim(ms, fn) { this.anims.push({ t0: performance.now(), ms, fn }); }

  setInsets(i) { if (JSON.stringify(i) !== JSON.stringify(this.insets)) { this.insets = i; this.resize(); } }

  resize() {
    const w = innerWidth, h = innerHeight, { top, bottom, left = 0 } = this.insets;
    this.renderer.setSize(w, h, false);
    const freeH = Math.max(150, h - top - bottom), freeW = Math.max(200, w - left);
    this.cam.aspect = w / h;
    this.cam.setViewOffset(w, h, -left / 2, (bottom - top) / 2, w, h);
    const tan = Math.tan((this.cam.fov / 2) * Math.PI / 180), R = this.radius;
    const byW = ((R + 0.55) * h) / (tan * freeW), byH = ((R * 0.78 + 0.95) * h) / (tan * freeH);
    this.goal = Math.max(byW, byH) + R * 0.45;
  }

  frame(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    if (this.override) return this.override.frame(dt, now); // the haunted house has its own world
    const time = now / 1000;
    this.anims = this.anims.filter((a) => { const k = Math.min(1, Math.max(0, (performance.now() - a.t0) / a.ms)); a.fn(k === 1 ? 1 : ease(k)); return k < 1; });
    this.dist += (this.goal - this.dist) * Math.min(1, dt * 5);
    const sway = calm ? 0 : Math.sin(time * 0.25) * 0.05;
    this.scene.fog.near = this.dist + 3; this.scene.fog.far = this.dist + 20;
    this.cam.position.set(Math.sin(sway) * this.dist * 0.72, this.dist * 0.69 + 0.5, Math.cos(sway) * this.dist * 0.72);
    this.cam.lookAt(0, 0.5, 0);
    for (const f of this.figs.values()) {
      if (!calm) { f.body.rotation.z = Math.sin(time * 1.6 + f.phase) * 0.035; f.head.rotation.y = Math.sin(time * 0.7 + f.phase * 2) * 0.28; }
      if (f.hop > 0) { f.hop = Math.max(0, f.hop - dt * 2.6); f.body.position.y = Math.sin(f.hop * Math.PI) * 0.35; }
      if (f.run) {
        f.runA += dt * 1.9; const R = this.radius + 0.95;
        f.g.position.set(Math.cos(f.runA) * R, Math.abs(Math.sin(time * 11)) * 0.18, Math.sin(f.runA) * R); f.g.rotation.y = -f.runA;
      }
    }
    if (!calm) {
      const a = this.rain.geometry.attributes.position;
      for (let i = 0; i < a.count; i += 2) { let y = a.getY(i) - dt * 11; if (y < -0.5) y += 10.5; a.setY(i, y); a.setY(i + 1, y + 0.4); }
      a.needsUpdate = true;
      if (this.canPick) for (const s of this.slips) if (!s.userData.owner && s.position.y < 1) s.position.y = 0.6 + Math.max(0, Math.sin(time * 3 + s.userData.index)) * 0.08;
    }
    if (this.confetti) {
      const o = this.tmp ??= new THREE.Object3D(); let alive = false;
      this.confetti.userData.p.forEach((p, i) => { p.y -= dt * p.s * 1.3; p.r += dt * 4; if (p.y > 0) alive = true; o.position.set(p.x + Math.sin(p.r) * 0.2, Math.max(-1, p.y), p.z); o.rotation.set(p.r, p.r * 0.7, 0); o.updateMatrix(); this.confetti.setMatrixAt(i, o.matrix); });
      this.confetti.instanceMatrix.needsUpdate = true;
      if (!alive) { this.scene.remove(this.confetti); this.confetti = null; }
    }
    this.renderer.render(this.scene, this.cam);
    const v = this.v ??= new THREE.Vector3();
    for (const f of this.figs.values()) {
      const put = (el, y) => { v.copy(f.g.position); v.y += y; v.project(this.cam); el.style.transform = `translate(${((v.x + 1) / 2) * innerWidth}px,${((1 - v.y) / 2) * innerHeight}px) translate(-50%,0)`; };
      put(f.label, -0.02);
      if (f.say) put(f.say, 1.95);
    }
  }
}
