import * as THREE from 'three';
import { W, H, RUN, WALK, GHOST, UP, DOWN, GHOSTED, ESCAPED, REACH, NAIL_RANGE, PILLARS, PROPS, GATE, isSolid, blocked, slide, sees } from 'haunt';
import { makeFigure, mesh, cyl, ball, torus, mat, gold, calm } from './scene.js';
import { t } from './i18n.js';
import * as audio from './audio.js';

const basic = (color, o = {}) => new THREE.MeshBasicMaterial({ color, ...o });
const TAU = Math.PI * 2;
const turn = (a, b, k) => a + (((((b - a) % TAU) + Math.PI * 3) % TAU) - Math.PI) * k;

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function floorTexture() {
  const S = 32, c = document.createElement('canvas'); c.width = W * S; c.height = H * S;
  const x = c.getContext('2d');
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const yard = i >= 12 && i <= 20 && j >= 9 && j <= 15, v = ((i * 7 + j * 13) % 5) * 2;
    x.fillStyle = yard ? `hsl(95 18% ${24 + v}%)` : `hsl(8 52% ${27 + ((i + j) % 2) * 3}%)`;
    x.fillRect(i * S, j * S, S, S);
    if (!yard) { x.strokeStyle = 'rgba(0,0,0,.28)'; x.strokeRect(i * S, j * S, S, S); }
  }
  x.strokeStyle = '#1a1210'; x.lineWidth = 6; x.strokeRect(12 * S, 9 * S, 9 * S, 7 * S);
  // kolam in front of the gate
  x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 3;
  for (let k = 0; k < 8; k++) { x.save(); x.translate(16.5 * S, 21 * S); x.rotate((k * Math.PI) / 4); x.beginPath(); x.ellipse(0, 24, 9, 22, 0, 0, TAU); x.stroke(); x.restore(); }
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; return tx;
}

function makeYakshi() {
  const g = new THREE.Group(), white = mat(0xf2efe6, { roughness: 0.8, emissive: 0x555a6a }), hair = mat(0x0a0808, { roughness: 0.6 });
  g.add(mesh(new THREE.CylinderGeometry(0.13, 0.44, 1.25, 20), white, 0, 0.72), mesh(torus(0.43, 0.025), gold, 0, 0.13), mesh(torus(0.16, 0.05), white, 0, 1.3));
  g.add(mesh(ball(0.2), 0xd9d2c4, 0, 1.52));
  const long = mesh(new THREE.ConeGeometry(0.19, 1.15, 14), hair, 0, 1.06, -0.2); long.rotation.x = 0.16; g.add(long);
  const cap = mesh(new THREE.SphereGeometry(0.235, 18, 12, 0, 7, 0, 1.6), hair, 0, 1.54, -0.03); cap.rotation.x = -0.5; g.add(cap);
  g.eyes = basic(0xff2a1a);
  for (const s of [-1, 1]) {
    g.add(mesh(ball(0.036), g.eyes, s * 0.075, 1.54, 0.185));
    const arm = mesh(new THREE.CapsuleGeometry(0.045, 0.5, 4, 8), white, s * 0.24, 1.15, 0.28); arm.rotation.x = 1.25; g.add(arm);
    g.add(mesh(ball(0.06), 0xd9d2c4, s * 0.24, 1.07, 0.6));
  }
  for (let i = 0; i < 5; i++) { const a = -0.8 + i * 0.4; g.add(mesh(ball(0.045), 0xfffbe8, Math.sin(a) * 0.23, 1.68, -Math.cos(a) * 0.1)); } // jasmine
  return g;
}

export class HauntView {
  constructor(stage, { send, loud, meId, names }) {
    Object.assign(this, { stage, send, loud, meId, names, snap: null, me: null, people: new Map(), yaks: [], keys: new Set(), stick: { x: 0, y: 0 }, holding: false, sent: 0, beat: 0, jingle: 0, bob: 0 });
    this.ray = glowTexture();
  }

  // ---------- building the house ----------
  start(setup) {
    this.setup = setup;
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0x04080d); s.fog = new THREE.Fog(0x04080d, 10, 20);
    this.cam = new THREE.PerspectiveCamera(40, 1, 0.5, 80);
    this.moon = new THREE.DirectionalLight(0x86a8d8, 1.0); this.moon.position.set(-4, 10, 3);
    s.add(new THREE.HemisphereLight(0x8aa5c8, 0x4a2c22, 1.15), this.moon);
    this.aura = new THREE.PointLight(0xffc98a, 7, 5.5, 1.3); s.add(this.aura);
    const torch = this.torch = new THREE.SpotLight(0xffe6b8, 75, 11, 0.5, 0.55, 1.3);
    torch.castShadow = true; torch.shadow.mapSize.set(512, 512); torch.shadow.camera.near = 0.3; torch.shadow.camera.far = 11; torch.shadow.bias = -0.004;
    s.add(torch, torch.target);
    this.lampLights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffa540, 0, 7, 1.2); s.add(l); return l; });

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2).translate(W / 2, 0, H / 2), mat(0xffffff, { map: floorTexture(), roughness: 0.55 }));
    floor.receiveShadow = true;
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2).translate(W / 2, -0.05, H / 2), mat(0x1c3324, { roughness: 1 }));
    s.add(floor, yard);

    const walls = [], skip = new Set([...PILLARS, ...PROPS.flatMap(([, x, y, w, d]) => Array.from({ length: w * d }, (_, k) => [x + (k % w), y + Math.floor(k / w)]))].map(String));
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (!isSolid(i, j) || skip.has(`${i},${j}`) || j > GATE.row || (j === GATE.row && i >= GATE.x0 && i <= GATE.x1)) continue;
      walls.push([i, j]);
    }
    const put = (geo, m, y) => { const im = new THREE.InstancedMesh(geo, m, walls.length), o = new THREE.Object3D(); walls.forEach(([i, j], k) => { o.position.set(i + 0.5, y, j + 0.5); o.updateMatrix(); im.setMatrixAt(k, o.matrix); }); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; s.add(im); };
    put(new THREE.BoxGeometry(1, 1, 1), mat(0xcbbd9e, { roughness: 0.95 }), 0.65);
    put(new THREE.BoxGeometry(1.02, 0.22, 1.02), mat(0x6e2419, { roughness: 0.7 }), 0.11);
    put(new THREE.BoxGeometry(1.01, 0.08, 1.01), mat(0x7a5234, { roughness: 0.9 }), 1.18);
    for (const [i, j] of PILLARS) s.add(mesh(cyl(0.2, 0.26, 1.7), 0x5b371f, i + 0.5, 0.85, j + 0.5), mesh(cyl(0.36, 0.4, 0.2), 0x8d8470, i + 0.5, 0.1, j + 0.5));
    for (const p of PROPS) s.add(this.prop(...p));

    this.gateL = this.door(GATE.x0, 1); this.gateR = this.door(GATE.x1 + 1, -1);
    const dawn = this.dawn = this.glow(0xffc46b, 9); dawn.position.set(GATE.x, 1, H + 2); dawn.visible = false; s.add(dawn);
    for (let i = 0; i < 16; i++) { // coconut palms outside
      const a = (i / 16) * TAU, x = W / 2 + Math.cos(a) * 22, z = H / 2 + Math.sin(a) * 18.5;
      const top = new THREE.Group(); top.position.set(x, 3.4, z);
      for (let k = 0; k < 6; k++) { const f = mesh(new THREE.ConeGeometry(0.25, 2, 4).rotateX(Math.PI / 2).translate(0, 0, 1), 0x1f4a30); f.rotation.set(0.45, (k / 6) * TAU, 0, 'YXZ'); top.add(f); }
      s.add(mesh(cyl(0.12, 0.2, 3.5, 8), 0x3a2c20, x, 1.7, z), top);
    }

    this.lamps = setup.lamps.map(([x, y]) => {
      const g = new THREE.Group(); g.position.set(x, 0, y);
      g.add(mesh(cyl(0.2, 0.24, 0.06), gold, 0, 0.03), mesh(cyl(0.04, 0.06, 0.62), gold, 0, 0.34), mesh(torus(0.07, 0.03), gold, 0, 0.35), mesh(cyl(0.22, 0.08, 0.09), gold, 0, 0.68), mesh(new THREE.ConeGeometry(0.04, 0.2, 10), gold, 0, 0.82));
      const fire = new THREE.Group();
      for (let k = 0; k < 5; k++) { const f = mesh(new THREE.ConeGeometry(0.03, 0.13, 8), basic(0xffd27a), Math.cos((k / 5) * TAU) * 0.18, 0.78, Math.sin((k / 5) * TAU) * 0.18); f.castShadow = false; fire.add(f); }
      const halo = this.glow(0xffa030, 2.2); halo.position.y = 0.8; fire.add(halo); fire.visible = false;
      const ring = mesh(torus(0.42, 0.02), basic(0x7fb4d8, { transparent: true, opacity: 0.55 }), 0, 0.03); ring.castShadow = false;
      g.add(fire, ring); s.add(g);
      return { g, fire, ring, x, y, p: 0 };
    });
    this.nails = new THREE.Group(); this.key = this.makeKey(); this.key.visible = false; s.add(this.nails, this.key);

    this.hud();
    this.stage.override = this;
    document.body.classList.add('in-haunt');
  }

  glow(color, size) { const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.ray, color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); g.scale.setScalar(size); return g; }
  door(x, dir) {
    const g = new THREE.Group(); g.position.set(x, 0, GATE.row + 0.5);
    g.add(mesh(new THREE.BoxGeometry(1.5, 1.35, 0.16), 0x4a2c17, dir * 0.75, 0.68));
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) g.add(mesh(ball(0.045), gold, dir * (0.3 + a * 0.45), 0.3 + b * 0.4, -0.1));
    this.scene.add(g); return g;
  }
  makeKey() {
    const g = new THREE.Group(), m = basic(0xffd75e);
    g.add(mesh(new THREE.TorusGeometry(0.13, 0.04, 10, 22), m, 0, 0.25), mesh(cyl(0.035, 0.035, 0.42), m, 0, -0.06), mesh(new THREE.BoxGeometry(0.14, 0.06, 0.05), m, 0.08, -0.22), mesh(new THREE.BoxGeometry(0.1, 0.05, 0.05), m, 0.07, -0.1), this.glow(0xffd75e, 2));
    return g;
  }
  prop(kind, x, y, w, d) {
    const g = new THREE.Group(); g.position.set(x + w / 2, 0, y + d / 2);
    const box = (bw, bh, bd, c, px = 0, py = 0, pz = 0) => g.add(mesh(new THREE.BoxGeometry(bw, bh, bd), c, px, py, pz));
    if (kind === 'tulsi') { box(0.95, 0.75, 0.95, 0xb9ab8a, 0, 0.37); box(0.7, 0.2, 0.7, 0x7a2b1e, 0, 0.82); for (let i = 0; i < 7; i++) g.add(mesh(ball(0.17), 0x2f6b3c, Math.sin(i * 2.4) * 0.2, 1.1 + (i % 3) * 0.14, Math.cos(i * 2.4) * 0.2)); }
    if (kind === 'bed') { box(w - 0.1, 0.34, d - 0.1, 0x5a3319, 0, 0.17); box(w - 0.25, 0.14, d - 0.25, 0xd8cfb8, 0, 0.4); }
    if (kind === 'chest') { box(w - 0.1, 0.62, d - 0.12, 0x6a3c1c, 0, 0.31); box(w - 0.05, 0.1, d - 0.06, 0x47260f, 0, 0.66); g.add(mesh(ball(0.06), gold, 0, 0.45, d / 2 - 0.05)); }
    if (kind === 'table') { box(w - 0.1, 0.1, d - 0.1, 0x6a3c1c, 0, 0.55); for (const a of [-1, 1]) for (const b of [-1, 1]) box(0.1, 0.5, 0.1, 0x47260f, a * (w / 2 - 0.15), 0.25, b * (d / 2 - 0.15)); }
    if (kind === 'hearth') { box(w - 0.05, 0.55, d - 0.1, 0x5b5148, 0, 0.27); for (let i = 0; i < w; i++) g.add(mesh(cyl(0.24, 0.17, 0.26), 0x2a211c, i - (w - 1) / 2, 0.68)); }
    return g;
  }

  // ---------- controls and on-screen information ----------
  hud() {
    const hud = document.getElementById('hud');
    hud.innerHTML = '<div id="h-goal" role="status"></div><canvas id="h-map" width="165" height="130" aria-hidden="true"></canvas><div id="h-tags" aria-hidden="true"></div><div id="h-red"></div><div id="h-stick"><i></i></div><div id="h-side"></div><div id="h-btns"><button id="h-nail" type="button"></button><button id="h-act" type="button"><span></span><em></em></button></div>';
    const $ = (id) => document.getElementById(id);
    Object.assign(this, { root: hud, goalEl: $('h-goal'), map: $('h-map').getContext('2d'), tags: $('h-tags'), red: $('h-red'), act: $('h-act'), nailBtn: $('h-nail'), stickEl: $('h-stick') });
    for (const e of ['help', 'here', 'come']) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = t(`em_${e}`); b.dataset.e = e;
      b.onclick = () => { audio.unlock(); this.send({ t: 'emote', e }); }; $('h-side').append(b);
    }
    this.off = new AbortController();
    const on = (el, ev, fn) => el.addEventListener(ev, fn, { signal: this.off.signal });
    let pid = null, ox = 0, oy = 0;
    on(hud, 'pointerdown', (e) => {
      audio.unlock();
      if (pid !== null || e.target.closest('button')) return;
      pid = e.pointerId; ox = e.clientX; oy = e.clientY;
      this.stickEl.style.cssText = `display:block;left:${ox}px;top:${oy}px`;
      e.preventDefault();
    });
    on(window, 'pointermove', (e) => {
      if (e.pointerId !== pid) return;
      const dx = e.clientX - ox, dy = e.clientY - oy, d = Math.hypot(dx, dy), k = Math.min(1, d / 52);
      this.stick = d < 8 ? { x: 0, y: 0 } : { x: (dx / d) * k, y: (dy / d) * k };
      this.stickEl.firstChild.style.transform = `translate(${this.stick.x * 46}px,${this.stick.y * 46}px)`;
    });
    const end = (e) => { if (e.pointerId !== pid) return; pid = null; this.stick = { x: 0, y: 0 }; this.stickEl.style.display = 'none'; this.stickEl.firstChild.style.transform = ''; };
    on(window, 'pointerup', end); on(window, 'pointercancel', end);
    on(this.act, 'pointerdown', (e) => { this.holding = true; this.act.setPointerCapture(e.pointerId); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) on(this.act, ev, () => { this.holding = false; });
    on(this.nailBtn, 'click', () => this.send({ t: 'nail' }));
    on(window, 'keydown', (e) => {
      if (e.metaKey || e.ctrlKey || document.querySelector('dialog[open]')) return;
      if (/^(Arrow|Space|Key[WASDEF]|Shift)/.test(e.code)) { if (e.code !== 'Space' || !e.target.closest?.('button')) e.preventDefault(); audio.unlock(); }
      if (e.code === 'KeyF' && !e.repeat) this.send({ t: 'nail' });
      this.keys.add(e.code);
    });
    on(window, 'keyup', (e) => this.keys.delete(e.code));
    on(window, 'blur', () => { this.keys.clear(); this.holding = false; });
    on(hud, 'contextmenu', (e) => e.preventDefault());
  }

  relabel() { for (const b of this.root.querySelectorAll('#h-side button')) b.textContent = t(`em_${b.dataset.e}`); this.goal(); }

  goal() {
    const s = this.snap, me = this.mine;
    if (!s || !me) return;
    const lit = s.l.filter((p) => p >= 1).length;
    const carrier = typeof s.k === 'string' ? s.k : null;
    const text = me[4] === DOWN ? t('hDown', me[9]) : me[4] === GHOSTED ? t('hGhost') : me[4] === ESCAPED ? t('hSafe')
      : s.s === 0 ? t('hGoal0', lit, s.l.length) : s.s === 1 ? t('hGoal1') : s.s === 2 ? (carrier === this.meId ? t('hGoal2me') : t('hGoal2', this.names(carrier))) : t('hGoal3', s.left);
    if (this.goalEl.textContent !== text) this.goalEl.textContent = text;
  }

  // ---------- messages from the server ----------
  snapshot(m) {
    this.snap = m;
    for (const p of m.p) {
      const [id, x, y, a, st, , , fix] = p;
      if (id === this.meId) {
        this.mine = p;
        if (!this.me) this.me = { x, y, a, fix };
        if (this.me.fix !== fix) Object.assign(this.me, { x, y, fix });
      }
      let o = this.people.get(id);
      if (!o) {
        const info = this.names(id, true);
        const f = makeFigure(info.color, Number(id.replace(/\D/g, '')) || 1); f.g.scale.setScalar(0.62);
        o = { f, x, y, a, tag: document.createElement('div') };
        o.tag.className = 'tag'; o.tag.textContent = info.name; o.tag.style.setProperty('--c', info.color); this.tags.append(o.tag);
        o.cone = new THREE.Mesh(new THREE.CircleGeometry(3.2, 12, Math.PI / 2 - 0.35, 0.7).rotateX(-Math.PI / 2).rotateY(Math.PI), basic(0xffe6b8, { transparent: true, opacity: 0.1, depthWrite: false })); o.cone.position.y = 0.04;
        if (id !== this.meId) f.g.add(o.cone);
        this.scene.add(f.g); this.people.set(id, o);
      }
      if (o.st !== st) {
        o.st = st;
        o.f.g.visible = st !== ESCAPED; o.cone.visible = st === UP;
        o.f.body.traverse((q) => { if (q.material && st === GHOSTED) { q.material = q.material.clone(); Object.assign(q.material, { transparent: true, opacity: 0.25, depthWrite: false }); q.castShadow = false; } });
        o.tag.classList.toggle('hurt', st === DOWN); o.tag.classList.toggle('off', st === GHOSTED);
      }
      o.to = p;
    }
    m.y.forEach((y, i) => { if (!this.yaks[i]) { const g = makeYakshi(), halo = this.glow(0xa9c4ff, 3); halo.position.y = 0.8; halo.material.opacity = 0.3; g.add(halo); this.scene.add(g); this.yaks.push({ g, x: y[0], y: y[1], a: y[2], show: 0 }); } this.yaks[i].to = y; });
    m.l.forEach((p, i) => { const l = this.lamps[i]; l.p = p; l.fire.visible = p >= 1; l.ring.visible = p < 1; });
    const nk = JSON.stringify(m.n);
    if (nk !== this.nk) {
      this.nk = nk; this.nails.clear();
      for (const [x, y] of m.n) { const g = new THREE.Group(); g.position.set(x, 0.35, y); const n = mesh(new THREE.ConeGeometry(0.045, 0.34, 8).rotateX(Math.PI), basic(0xbfe4ff)); g.add(n, mesh(cyl(0.09, 0.09, 0.03), basic(0xbfe4ff), 0, 0.17), this.glow(0x6fb8ff, 0.9)); this.nails.add(g); }
    }
    this.goal();
    this.drawMap();
  }

  event(m, toast) {
    const me = m.id === this.meId, n = m.id ? this.names(m.id) : '';
    const say = { lamp: 'hLamp', key: 'hKey', got: 'hGot', down: me ? 'hYouDown' : 'hFell', saved: me ? 'hYouSaved' : 'hSaved', open: 'hOpen', out: 'hOut', stun: 'hStun', ghost: me ? 'hYouGhost' : 'hGone' }[m.e];
    if (say) toast(t(say, n));
    if (me && m.e === 'chase') toast(t('hRun'));
    if (me && m.e === 'miss') toast(t('hMiss'));
    if (me && m.e === 'nail') toast(t('hNail'));
    const sound = { lamp: 'lamp', key: 'win', got: 'lamp', down: 'scream', saved: 'vote', open: 'gate', stun: 'stun', nail: 'slip', chase: me ? 'sting' : null }[m.e];
    if (sound && (m.e !== 'nail' || me)) audio.play(sound);
    if (m.e === 'down' && me && !calm) { this.red.classList.remove('hit'); void this.red.offsetWidth; this.red.classList.add('hit'); }
  }
  bubble(id, text) {
    const o = this.people.get(id); if (!o) return;
    clearTimeout(o.sayT); o.tag.textContent = `${this.names(id)}: ${text}`; o.tag.classList.add('say');
    o.sayT = setTimeout(() => { o.tag.textContent = this.names(id); o.tag.classList.remove('say'); }, 2600);
  }
  setVoice(mics, talking) { for (const [id, o] of this.people) { o.tag.classList.toggle('mic', mics.has(id)); o.tag.classList.toggle('talk', talking.has(id)); } }

  // What the action button would do right now, by the same rules the server uses.
  option() {
    const s = this.snap, me = this.me;
    if (!s || this.mine[4] !== UP) return null;
    const near = (x, y, r = REACH) => Math.hypot(x - me.x, y - me.y) < r;
    const hurt = s.p.find((p) => p[4] === DOWN && near(p[1], p[2]));
    if (hurt) return t('hActSave', this.names(hurt[0]));
    if (s.k === this.meId && near(GATE.x, GATE.y, 2.2)) return t('hActGate');
    if (this.lamps.some((l) => l.p < 1 && near(l.x, l.y))) return t('hActLamp');
    return null;
  }

  drawMap() {
    const c = this.map, S = 5, s = this.snap;
    if (!this.mapBg) {
      this.mapBg = document.createElement('canvas'); this.mapBg.width = W * S; this.mapBg.height = H * S;
      const b = this.mapBg.getContext('2d'); b.fillStyle = 'rgba(4,10,14,.72)'; b.fillRect(0, 0, 999, 999); b.fillStyle = '#6d7f86';
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (!isSolid(i, j, true)) b.fillRect(i * S, j * S, S, S);
    }
    c.clearRect(0, 0, 165, 130); c.drawImage(this.mapBg, 0, 0);
    const dot = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x * S, y * S, r, 0, TAU); c.fill(); };
    for (const l of this.lamps) { dot(l.x, l.y, 4, '#101c22'); dot(l.x, l.y, 3, l.p >= 1 ? '#ffb13d' : '#dfe9ee'); }
    if (Array.isArray(s.k)) dot(s.k[0], s.k[1], 5, '#ffe14d');
    if (s.s >= 2) { c.fillStyle = '#ffe14d'; c.fillRect(GATE.x0 * S, (GATE.row - 0.4) * S, 15, 5); }
    for (const p of s.p) if (p[4] !== ESCAPED && p[4] !== GHOSTED) { const mine = p[0] === this.meId; if (mine || p[4] === DOWN) dot(p[1], p[2], 5.5, mine ? '#fff' : '#ff3b2f'); dot(p[1], p[2], 3.5, this.names(p[0], true).color); }
  }

  // ---------- every frame ----------
  frame(dt, now) {
    const time = now / 1000, me = this.me, s = this.snap;
    if (me && s) this.control(dt, now);
    const w = innerWidth, h = innerHeight, tan = Math.tan((this.cam.fov * Math.PI) / 360);
    this.cam.aspect = w / h;
    const dist = Math.max(10.5, 3.7 / (tan * this.cam.aspect)), fx = me?.x ?? 16, fy = me?.y ?? 20;
    this.fx = this.fx === undefined || Math.hypot(fx - this.fx, fy - this.fy) > 6 ? fx : this.fx + (fx - this.fx) * Math.min(1, dt * 9);
    this.fy = this.fy === undefined || Math.abs(fy - this.fy) > 6 ? fy : this.fy + (fy - this.fy) * Math.min(1, dt * 9);
    this.cam.position.set(this.fx, dist * 0.87, this.fy + dist * 0.5); this.cam.lookAt(this.fx, 0.3, this.fy); this.cam.updateProjectionMatrix();
    this.scene.fog.near = dist + 0.5; this.scene.fog.far = dist + (this.mine?.[4] === GHOSTED ? 16 : 8.5);

    for (const [id, o] of this.people) {
      const mine = id === this.meId, [, x, y, a, st, mv] = o.to, k = Math.min(1, dt * 11);
      if (mine && me) { o.x = me.x; o.y = me.y; o.a = turn(o.a, me.a, Math.min(1, dt * 14)); }
      else { if (Math.hypot(x - o.x, y - o.y) > 4) { o.x = x; o.y = y; } o.x += (x - o.x) * k; o.y += (y - o.y) * k; o.a = turn(o.a, a, k); }
      const g = o.f.g, moving = mine ? this.moving : mv;
      g.position.set(o.x, st === GHOSTED ? 0.45 + Math.sin(time * 2) * 0.1 : moving ? Math.abs(Math.sin(time * (moving > 1 ? 13 : 7))) * 0.1 : 0, o.y);
      g.rotation.y = o.a; o.f.body.rotation.x = st === DOWN ? -1.45 : moving > 1 ? 0.14 : 0; o.f.body.position.y = st === DOWN ? 0.4 : 0;
      this.place(o.tag, o.x, 1.15, o.y, st !== ESCAPED && !(mine && !o.tag.classList.contains('say')));
    }

    let danger = 0, closest = null;
    for (const y of this.yaks) {
      const [x, z, a, mode] = y.to, k = Math.min(1, dt * 11);
      y.x += (x - y.x) * k; y.y += (z - y.y) * k; y.a = turn(y.a, a, Math.min(1, dt * 7));
      const d = me ? Math.hypot(y.x - me.x, y.y - me.y) : 99;
      const see = !me || this.mine?.[4] !== UP || sees(me.x, me.y, y.x, y.y);
      y.show += ((see ? 1 : 0) - y.show) * Math.min(1, dt * 9);
      y.g.visible = y.show > 0.05 && mode !== 'sleep';
      y.g.scale.setScalar(0.95 * (0.5 + y.show * 0.5));
      y.g.position.set(y.x + (mode === 'stun' ? Math.sin(time * 50) * 0.03 : 0), 0.1 + Math.sin(time * 2.2) * 0.07, y.y); y.g.rotation.y = y.a; y.g.rotation.x = mode === 'chase' ? 0.22 : mode === 'stun' ? -0.3 : 0;
      y.g.eyes.color.setHex(mode === 'stun' ? 0x4aa3ff : 0xff2a1a);
      if (mode !== 'sleep' && mode !== 'stun' && (!closest || d < closest.d)) closest = { d, dx: y.x - (me?.x ?? 0), mode };
    }
    if (closest) danger = Math.max(0, 1 - closest.d / 9);
    if (this.mine && this.mine[4] === UP && closest) {
      this.jingle -= dt; this.beat -= dt;
      if (this.jingle <= 0 && closest.d < 13) { this.jingle = closest.mode === 'chase' ? 0.24 : 0.48; audio.play('anklet', { vol: (1 - closest.d / 13) ** 1.5, pan: Math.max(-0.9, Math.min(0.9, closest.dx / 6)) }); }
      if (this.beat <= 0 && danger > 0.15) { this.beat = 1.05 - danger * 0.6; audio.play('heart', danger); }
      this.red.style.opacity = closest.mode === 'chase' || danger > 0.4 ? danger * 0.75 : 0;
    } else if (this.red) this.red.style.opacity = this.mine?.[4] === DOWN ? 0.6 : 0;

    if (me) {
      this.aura.position.set(me.x, 1.5, me.y); this.aura.intensity = this.mine?.[4] === GHOSTED ? 3 : 7 * (1 + (calm ? 0 : Math.sin(time * 9) * 0.04));
      const a = this.people.get(this.meId)?.a ?? me.a;
      this.torch.visible = this.mine?.[4] === UP;
      this.torch.position.set(me.x + Math.sin(a) * 0.3, 0.9, me.y + Math.cos(a) * 0.3); this.torch.target.position.set(me.x + Math.sin(a) * 5, 0.25, me.y + Math.cos(a) * 5);
      const lit = this.lamps.filter((l) => l.p >= 1).sort((p, q) => Math.hypot(p.x - me.x, p.y - me.y) - Math.hypot(q.x - me.x, q.y - me.y));
      this.lampLights.forEach((l, i) => { if (lit[i]) { l.position.set(lit[i].x, 1.2, lit[i].y); l.intensity = 9 + (calm ? 0 : Math.sin(time * 8 + i * 2) * 0.8); } else l.intensity = 0; });
    }
    for (const l of this.lamps) if (l.ring.visible) l.ring.material.opacity = 0.35 + Math.sin(time * 3) * 0.2;
    for (const n of this.nails.children) n.rotation.y = time * 2;
    if (s) {
      const held = typeof s.k === 'string' ? this.people.get(s.k) : null;
      this.key.visible = !!s.k;
      if (held) this.key.position.set(held.x, 1.6, held.y); else if (s.k) this.key.position.set(s.k[0], 0.6 + Math.sin(time * 2.5) * 0.08, s.k[1]);
      this.key.scale.setScalar(held ? 0.7 : 1); this.key.rotation.y = time * 1.6;
      const open = s.s === 3 ? 1.9 : s.g * 0.25;
      this.gateL.rotation.y += (-open - this.gateL.rotation.y) * Math.min(1, dt * 4); this.gateR.rotation.y = -this.gateL.rotation.y;
      this.dawn.visible = s.s === 3;
    }
    this.stage.renderer.render(this.scene, this.cam);
  }

  control(dt, now) {
    const me = this.me, st = this.mine[4], K = this.keys;
    let dx = this.stick.x + (K.has('ArrowRight') || K.has('KeyD') ? 1 : 0) - (K.has('ArrowLeft') || K.has('KeyA') ? 1 : 0);
    let dy = this.stick.y + (K.has('ArrowDown') || K.has('KeyS') ? 1 : 0) - (K.has('ArrowUp') || K.has('KeyW') ? 1 : 0);
    const m = Math.hypot(dx, dy), run = m > 0.62 && !K.has('ShiftLeft') && !K.has('ShiftRight');
    this.moving = 0;
    if (m > 0.05 && (st === UP || st === GHOSTED)) {
      dx /= m; dy /= m;
      const v = (st === GHOSTED ? GHOST : run ? RUN : WALK) * dt;
      me.a = Math.atan2(dx, dy); this.moving = run ? 2 : 1;
      if (st === GHOSTED) { me.x = Math.min(W - 0.5, Math.max(0.5, me.x + dx * v)); me.y = Math.min(H - 0.5, Math.max(0.5, me.y + dy * v)); }
      else if (!blocked(me.x, me.y, this.snap.s === 3)) slide(me, dx * v, dy * v, this.snap.s === 3);
    }
    const opt = this.option(), act = this.holding || K.has('KeyE') || K.has('Space');
    const label = opt ?? '';
    if (this.act.firstChild.textContent !== label) this.act.firstChild.textContent = label;
    this.act.classList.toggle('on', !!opt); this.act.classList.toggle('held', act && !!opt);
    this.act.lastChild.style.width = `${this.mine[6] * 100}%`;
    const nail = this.mine[8] === 1 && st === UP;
    this.nailBtn.classList.toggle('on', nail);
    const inRange = nail && this.yaks.some((y) => y.to[3] !== 'stun' && y.to[3] !== 'sleep' && Math.hypot(y.x - me.x, y.y - me.y) < NAIL_RANGE && sees(me.x, me.y, y.x, y.y));
    this.nailBtn.classList.toggle('now', inRange);
    if (this.nailBtn.textContent !== t('hThrow')) this.nailBtn.textContent = t('hThrow');
    if (now - this.sent > 95) {
      this.sent = now;
      const msg = { t: 'mv', x: +me.x.toFixed(2), y: +me.y.toFixed(2), a: +me.a.toFixed(2), f: me.fix, move: this.moving > 0, run: this.moving > 1, act: act && !!opt, loud: this.loud() };
      const key = JSON.stringify(msg);
      if (key !== this.lastKey || now - (this.lastFull ?? 0) > 1000) { this.lastKey = key; this.lastFull = now; this.send(msg); }
    }
  }

  place(el, x, y, z, show) {
    if (!show) { el.style.display = 'none'; return; }
    const v = this.v ??= new THREE.Vector3(); v.set(x, y, z).project(this.cam);
    // friends off the screen stay visible as a name at the edge
    const px = Math.min(innerWidth - 34, Math.max(34, ((v.x + 1) / 2) * innerWidth)), py = Math.min(innerHeight - 30, Math.max(innerWidth < 860 && innerHeight > 600 ? 190 : 90, ((1 - v.y) / 2) * innerHeight));
    el.style.display = ''; el.style.transform = `translate(${px}px,${py}px) translate(-50%,-100%)`;
  }

  stop() {
    this.off?.abort();
    if (this.root) this.root.innerHTML = '';
    document.body.classList.remove('in-haunt');
    if (this.stage.override === this) this.stage.override = null;
    this.scene?.traverse((o) => { o.geometry?.dispose?.(); for (const m of [o.material].flat()) if (m && m !== gold) { m.map?.dispose(); m.dispose?.(); } });
    this.stage.resize?.();
  }
}
