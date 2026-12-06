// Orkestrátor: stavový automat úvod/explore, choreografia kamery po kapitolách,
// HUD ovládanie, jazyk, prestavba sveta a slučka.

import * as THREE from 'three';
import { I18N } from './i18n.js';
import { createVisuals } from './visuals.js';
import { createBlock } from './block.js';
import { makeBodies, setBodies, bodyPos, orbitPath, SPAN_YEARS, TWO } from './physics.js';

const $ = id => document.getElementById(id);
const pipCtx = $('pipCanvas').getContext('2d');
function renderPip() {
  block.drawPip(pipCtx, bodies, time);
  $('pipTime').textContent = 't = ' + time.toFixed(3);
}
const store = {
  get() { try { return localStorage.getItem('blokLang'); } catch { return null; } },
  set(v) { try { localStorage.setItem('blokLang', v); } catch { /* súkromný režim */ } },
};
let lang = store.get() === 'en' ? 'en' : 'sk';
const L = () => I18N[lang];

const visuals = createVisuals($('stage'));
const { scene, camera, renderer, orbit } = visuals;
const glowTex = visuals.makeGlowTexture();
const block = createBlock(scene, glowTex);

const flat = new THREE.Group();
scene.add(flat);

// ——— stav ———
let planetCount = 4;
let starCount = 220;
let bodies = [];
let state = 'intro';
let paused = false, playing = false;
let elapsed = 0, previous = performance.now();
let time = 0, timeScale = 1;
let followIdx = null;
const toggles = { orbits: false, trails: false, labels: false, bloom: false };
const DURATION = 72;
const CHAPTERS = [[0, 10], [10, 20], [20, 38], [38, 50], [50, 60], [60, 72]];

// ——— svetlá hviezd (sledujú polohu sústavy v orezávacej rovine) ———
const starLights = [];

// ——— 2D vrstva (disks, dráhy, stopy, menovky) ———
let entities = null;

// ——— body hviezd poľa: jedna Points geometria v orezávacej rovine ———
const fieldGlowTex = glowTex;
let fieldGlow = null;
function rebuildFieldGlow(list) {
  if (fieldGlow) {
    fieldGlow.points.parent && fieldGlow.points.parent.remove(fieldGlow.points);
    fieldGlow.points.geometry.dispose();
    fieldGlow.points.material.dispose();
    fieldGlow = null;
  }
  if (!list.length) return;
  const pos = new Float32Array(list.length * 3);
  const col = new Float32Array(list.length * 3);
  const c = new THREE.Color();
  list.forEach((b, i) => {
    c.set(b.color);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: 2.6, sizeAttenuation: true, map: fieldGlowTex, vertexColors: true,
    transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  block.overlay.add(points);
  fieldGlow = { points, list };
}

function smooth(a, b, x) {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function buildEntities(list) {
  if (entities) {
    for (const o of entities.all) o.parent && o.parent.remove(o);
    for (const o of entities.disposables) o.dispose();
  }
  const disposables = [];
  const all = [];
  const rings = [], trails = [], disks = [], labels = [], glows = [], gals = [];
  const ringGeo = new Float32Array(96 * 3);
  for (const b of list) {
    if (b.isStar) {
      const galGeo = new THREE.BufferGeometry();
      const pts = new Float32Array(128 * 3);
      for (let i = 0; i < 128; i++) {
        const a = i / 128 * TWO;
        pts[i * 3] = b.sys.gal.a * Math.cos(a);
        pts[i * 3 + 1] = b.sys.gal.a * Math.sin(a);
        pts[i * 3 + 2] = 0;
      }
      galGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const line = new THREE.LineLoop(galGeo, new THREE.LineBasicMaterial({ color: 0x2c4a68, transparent: true, opacity: 0.5 }));
      disposables.push(galGeo, line.material);
      flat.add(line); all.push(line); gals.push(line);
      const glow = visuals.makeGlowSprite(b.sys.glow, b.r * 3.5);
      flat.add(glow); all.push(glow); glows.push({ sprite: glow, body: b, base: b.r * 3.5 });
      continue;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(96 * 3), 3));
    const line = new THREE.LineLoop(geo, new THREE.LineBasicMaterial({ color: 0x45617b, transparent: true, opacity: 0.42 }));
    disposables.push(geo, line.material);
    flat.add(line); all.push(line);
    rings.push({ line, body: b });

    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(41 * 3), 3));
    const tLine = new THREE.Line(tGeo, new THREE.LineBasicMaterial({
      color: b.color, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    disposables.push(tGeo, tLine.material);
    flat.add(tLine); all.push(tLine);
    trails.push({ line: tLine, body: b });
  }
  for (const b of list) {
    const geo = new THREE.CircleGeometry(b.r, 32);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: b.color, side: THREE.DoubleSide }));
    disposables.push(geo, m.material);
    flat.add(m); all.push(m);
    disks.push({ mesh: m, body: b });
    if (b.ring) {
      const rg = new THREE.RingGeometry(b.r * 1.5, b.r * 2.3, 48);
      const rm = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xd8c9a0, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
      rm.rotation.x = 1.05;
      m.add(rm);
      disposables.push(rg, rm.material);
    }
    const lab = visuals.makeLabelSprite(L().bodies[b.key] || b.key, b.color);
    flat.add(lab); all.push(lab);
    labels.push({ sprite: lab, body: b });
  }
  entities = { rings, trails, disks, labels, glows, gals, all, disposables };
  applyToggles();
}

function applyToggles() {
  if (!entities) return;
  // Dráhy (planétne elipsy aj galaktické kružnice) sú voliteľná vrstva —
  // v základnom pohľade nesmú rušiť čitlivosť trubíc.
  for (const r of entities.rings) r.line.visible = toggles.orbits;
  for (const g of entities.gals) g.visible = toggles.orbits;
  for (const t of entities.trails) t.line.visible = toggles.trails;
  for (const l of entities.labels) l.sprite.visible = toggles.labels;
  visuals.setBloom(toggles.bloom);
  $('tgBloom').classList.toggle('active', toggles.bloom);
}

let sliceHost = flat;
function mountSlice(host) {
  if (!entities) return;
  sliceHost = host;
  for (const r of entities.rings) host.add(r.line);
  for (const t of entities.trails) host.add(t.line);
  for (const d of entities.disks) host.add(d.mesh);
  for (const l of entities.labels) host.add(l.sprite);
  for (const g of entities.glows) host.add(g.sprite);
}

function unmountSlice() {
  if (!entities) return;
  sliceHost = flat;
  for (const r of entities.rings) flat.add(r.line);
  for (const t of entities.trails) flat.add(t.line);
  for (const d of entities.disks) flat.add(d.mesh);
  for (const l of entities.labels) flat.add(l.sprite);
  for (const g of entities.glows) flat.add(g.sprite);
}

// Polohy 2D vrstvy v čase t: dráhy ako elipsy s hviezdou v ohnisku, stopy
// ako analytická špirála posledných Δt, menovky nad telesami.
function updateSliceEntities(t) {
  if (!entities) return;
  const arr = new Float32Array(96 * 3);
  for (const r of entities.rings) {
    orbitPath(r.body, t, arr);
    r.line.geometry.attributes.position.array.set(arr);
    r.line.geometry.attributes.position.needsUpdate = true;
  }
  for (const tr of entities.trails) {
    const pos = tr.line.geometry.attributes.position.array;
    for (let k = 0; k < 41; k++) {
      const p = bodyPos(tr.body, t - k * 0.0009);
      pos[k * 3] = p.x; pos[k * 3 + 1] = p.y; pos[k * 3 + 2] = 0;
    }
    tr.line.geometry.attributes.position.needsUpdate = true;
  }
  for (const d of entities.disks) {
    const p = bodyPos(d.body, t);
    d.mesh.position.set(p.x, p.y, 0);
  }
  for (const l of entities.labels) {
    const p = bodyPos(l.body, t);
    l.sprite.position.set(p.x, p.y + l.body.r + 0.55, 0.1);
  }
  for (const g of entities.glows) {
    const p = bodyPos(g.body, t);
    g.sprite.position.set(p.x, p.y, 0.05);
    // pri priblížení obmedziť veľkosť sprite, aby nezaplňoval celý záber
    const d = camera.position.distanceTo(g.sprite.position);
    g.sprite.scale.setScalar(Math.min(g.base, d * 0.14));
  }
  if (fieldGlow) {
    const pos = fieldGlow.points.geometry.attributes.position.array;
    for (let i = 0; i < fieldGlow.list.length; i++) {
      const p = bodyPos(fieldGlow.list[i], t);
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = 0;
    }
    fieldGlow.points.geometry.attributes.position.needsUpdate = true;
  }
}

function rebuild() {
  bodies = makeBodies(planetCount, starCount);
  setBodies(bodies);
  const featured = bodies.filter(b => !b.isField);
  buildEntities(featured);
  block.buildTubes(bodies);
  block.clearCards();
  block.buildCards(featured);
  rebuildFieldGlow(bodies.filter(b => b.isField && b.isStar));
  for (const l of starLights) { l.light.parent && l.light.parent.remove(l.light); }
  starLights.length = 0;
  for (const b of featured) {
    if (!b.isStar) continue;
    const light = new THREE.PointLight(b.sys.glow, 500, 120, 2);
    scene.add(light);
    starLights.push({ light, body: b });
  }
  buildLegend();
  buildFollowOptions();
  if (state === 'explore') {
    mountSlice(block.overlay);
    renderPip();
  }
  updateSliceEntities(time);
}

function buildLegend() {
  const rows = [];
  rows.push(`<span><i class="dot" style="background:#000;box-shadow:0 0 6px #ff9a3c"></i>${L().bodies.bh}</span>`);
  for (const b of bodies) {
    if (b.key === 'moon') continue;
    if (b.isField) continue;
    if (!b.isStar && b.sys.key !== 'sun') continue;
    rows.push(`<span><i class="dot" style="background:#${b.color.toString(16).padStart(6, '0')}"></i>${L().bodies[b.key] || b.key}</span>`);
  }
  rows.push(`<span><i class="dot" style="background:#ffd9a0"></i>${starCount} ${L().starsWord}</span>`);
  $('legend').innerHTML = rows.join('');
}

function buildFollowOptions() {
  const sel = $('follow');
  sel.innerHTML = '';
  const opt = document.createElement('option');
  opt.value = '';
  opt.textContent = L().followFree;
  sel.appendChild(opt);
  const bhOpt = document.createElement('option');
  bhOpt.value = '-1';
  bhOpt.textContent = L().bodies.bh;
  sel.appendChild(bhOpt);
  for (const b of bodies) {
    if (!b.isStar || b.isField) continue;
    const o = document.createElement('option');
    o.value = String(bodies.indexOf(b));
    o.textContent = L().bodies[b.key] || b.key;
    sel.appendChild(o);
  }
  sel.value = followIdx === null ? '' : String(followIdx);
}

// ——— jazyk ———
function syncControls() {
  const l = L();
  if (state === 'explore') {
    $('play').textContent = l.playStartIntro;
    $('status').textContent = l.statusExplore;
  } else {
    $('play').textContent = paused ? l.playResume : l.playPause;
    $('status').textContent = l.statusIntro;
  }
  $('replay').textContent = l.replay;
  $('three').textContent = l.wholeBlock;
  $('auto').textContent = playing ? l.autoStop : l.autoPlay;
  $('timeLabel').textContent = l.timeLabel;
  $('planetsLabel').textContent = l.planetsLabel;
  $('starsLabel').textContent = l.starsLabel;
  $('scaleLabel').textContent = l.scaleLabel;
  $('tgOrbits').textContent = l.orbits;
  $('tgTrails').textContent = l.trails;
  $('tgLabels').textContent = l.labels;
  $('tgBloom').textContent = l.bloom;
  $('camGalaxyBtn').textContent = l.camGalaxy;
  $('camSystemBtn').textContent = l.camSystem;
  $('followLabel').textContent = l.followLabel;
  $('pipTitle').textContent = l.pipTitle;
  $('timeValue').textContent = fmtTime(time);
}
function fmtTime(t) {
  return 't = ' + t.toFixed(3) + ' · ' + (t * SPAN_YEARS).toFixed(SPAN_YEARS < 10 ? 2 : 0) + ' ' + L().years;
}

function applyLang() {
  const l = L();
  document.title = l.title;
  document.documentElement.lang = lang;
  $('eyebrow').textContent = l.eyebrow;
  $('mainTitle').textContent = l.h1;
  $('subtitle').textContent = l.sub;
  $('hint').innerHTML = l.hint;
  $('skip').textContent = l.skip;
  $('langSk').classList.toggle('active', lang === 'sk');
  $('langEn').classList.toggle('active', lang === 'en');
  if (state === 'intro') {
    const ci = Math.max(0, CHAPTERS.findIndex(c => elapsed >= c[0] && elapsed < c[1]));
    const ch = l.chapters[ci < 0 ? 0 : ci];
    $('chapterLabel').textContent = ch.label;
    $('chapterText').textContent = ch.text;
  } else {
    $('chapterLabel').textContent = l.exploreLabel;
    $('chapterText').textContent = l.exploreText;
  }
  if (entities) {
    for (let i = 0; i < entities.labels.length; i++) {
      const l2 = entities.labels[i];
      const old = l2.sprite;
      const fresh = visuals.makeLabelSprite(L().bodies[l2.body.key] || l2.body.key, l2.body.color);
      const host = old.parent || sliceHost;
      host.remove(old);
      old.material.map.dispose();
      old.material.dispose();
      host.add(fresh);
      entities.all[entities.all.indexOf(old)] = fresh;
      l2.sprite = fresh;
    }
  }
  buildLegend();
  buildFollowOptions();
  syncControls();
}

// ——— úvod / explore ———
function showExploration() {
  state = 'explore';
  elapsed = DURATION;
  paused = false; playing = false;
  orbit.enabled = true;
  orbit.target.set(0, 0, 0);
  $('chapterLabel').textContent = L().exploreLabel;
  $('chapterText').textContent = L().exploreText;
  $('skip').style.display = 'none';
  applyToggles();
  tweenCamera(new THREE.Vector3(120, -160, 90), new THREE.Vector3(0, 0, -10), 1.6);
  for (const id of ['three', 'time', 'auto', 'planets', 'stars', 'scale']) $(id).disabled = false;
  $('pip').style.display = 'block';
  time = 0.5;
  $('time').value = 500;
  flat.visible = false;
  block.cards.visible = false;
  block.tubeGroup.visible = true;
  block.bhGroup.visible = true;
  block.sliceGroup.visible = true;
  visuals.blackHole.visible = true;
  mountSlice(block.overlay);
  block.setRevealedTime(time);
  updateSliceEntities(time);
  renderPip();
  syncControls();
}

function restart() {
  state = 'intro';
  elapsed = 0;
  paused = false; playing = false;
  followIdx = null;
  $('follow').value = '';
  orbit.enabled = false;
  orbit.target.set(0, 0, 0);
  camera.position.set(0, -30, 135);
  camera.lookAt(0, 0, 0);
  $('skip').style.display = 'block';
  $('pip').style.display = 'none';
  for (const id of ['three', 'time', 'auto', 'planets', 'stars', 'scale']) $(id).disabled = true;
  flat.visible = true;
  block.sliceGroup.visible = false;
  block.bhGroup.visible = false;
  unmountSlice();
  syncControls();
}

$('skip').onclick = showExploration;
$('replay').onclick = restart;
$('play').onclick = () => {
  if (state === 'explore') { restart(); return; }
  paused = !paused;
  syncControls();
};
$('three').onclick = () => {
  if (state !== 'explore') return;
  time = 1;
  $('time').value = 1000;
  block.setRevealedTime(time);
  updateSliceEntities(time);
  renderPip();
  $('timeValue').textContent = fmtTime(time);
};
$('time').oninput = e => {
  time = +e.target.value / 1000;
  block.setRevealedTime(time);
  updateSliceEntities(time);
  renderPip();
  $('timeValue').textContent = fmtTime(time);
};
$('auto').onclick = () => { playing = !playing; syncControls(); };
$('planets').oninput = e => { $('planetCount').textContent = e.target.value; };
$('planets').onchange = e => { planetCount = +e.target.value; rebuild(); };
$('stars').oninput = e => { $('starCount').textContent = e.target.value; };
let starDebounce = 0;
$('stars').onchange = e => {
  starCount = +e.target.value;
  clearTimeout(starDebounce);
  starDebounce = setTimeout(rebuild, 120);
};
$('scale').oninput = e => {
  timeScale = 0.25 * Math.pow(24, +e.target.value / 100);
  $('scaleValue').textContent = '×' + timeScale.toFixed(1);
};
for (const [id, key] of [['tgOrbits', 'orbits'], ['tgTrails', 'trails'], ['tgLabels', 'labels'], ['tgBloom', 'bloom']]) {
  $(id).onclick = () => {
    toggles[key] = !toggles[key];
    applyToggles();
    $(id).classList.toggle('active', toggles[key]);
  };
}
$('camGalaxyBtn').onclick = () => {
  followIdx = null;
  $('follow').value = '';
  tweenCamera(new THREE.Vector3(120, -160, 90), new THREE.Vector3(0, 0, -10));
};
$('camSystemBtn').onclick = () => {
  camTween = null;
  followIdx = bodies.findIndex(b => b.isStar && b.sys.key === 'sun');
  $('follow').value = String(followIdx);
};
$('follow').onchange = e => {
  followIdx = e.target.value === '' ? null : +e.target.value;
};
$('langSk').onclick = () => { if (lang !== 'sk') { lang = 'sk'; store.set('sk'); applyLang(); } };
$('langEn').onclick = () => { if (lang !== 'en') { lang = 'en'; store.set('en'); applyLang(); } };
renderer.domElement.ondblclick = () => tweenCamera(new THREE.Vector3(120, -160, 90), new THREE.Vector3(0, 0, -10));

const followTarget = new THREE.Vector3();
const followDelta = new THREE.Vector3();
let camTween = null;
function tweenCamera(toPos, toTarget, dur = 1.2) {
  camTween = { fromPos: camera.position.clone(), toPos, fromTarget: orbit.target.clone(), toTarget, t: 0, dur };
}

// ——— choreografia úvodu ———
const camPos = new THREE.Vector3();
function introFrame(el) {
  const ci = Math.max(0, CHAPTERS.findIndex(c => el >= c[0] && el < c[1]));
  const ch = L().chapters[ci];
  $('chapterLabel').textContent = ch.label;
  $('chapterText').textContent = ch.text;
  $('progress').style.width = (el / DURATION * 100) + '%';

  // Čas úvodu: 2D fáza plynie prirodzenou rýchlosťou (~0.13 r/s), takže scéna
  // sa nedá „rýchlo točiť". Odhalenie bloku odspodu nahor je strih orezávacej
  // roviny (cut), nie rotácia: čas rezu (time) je zmrazený na sliceT.
  const sliceT = 0.2;   // zmrazený moment: 4 rok — planéty už viditeľne sahnuli
  let cut;
  if (el < 20) { time = cut = Math.min(sliceT, el * 0.0067); }
  else if (el < 38) { time = sliceT; cut = 0; }   // karty sú statické, trubice ešte nie
  else if (el < 50) { time = sliceT; cut = smooth(38, 50, el); }   // nekonečne veľa kariet → súvislé trubice
  else { time = sliceT; cut = 1; }

  // 2D vrstva zostáva vidieť aj v druhom slajde (vesmír nesmie zmiznúť);
  // mizne až keď preberú karty snímok. Trubice vrátane stĺpa čiernej diery
  // vzniknú až v štvrtej kapitole, keď sa karty stanú nekonečnými —
  // pri skladaním statických kariet nesmú byť žiadne trubice.
  flat.visible = el < 20;
  block.cards.visible = el >= 20 && el < 38;
  block.tubeGroup.visible = el >= 38;
  block.bhGroup.visible = el >= 38;
  block.sliceGroup.visible = el < 20 || el >= 38;
  // pri skladaní kariet žiadna plávajúca diera v strede balíka: jej disk by
  // visel ako hmlovina uprostred časového bloku; diera patrí do 2D fázy a až
  // spolu so stĺpom jej svetovej čiary
  visuals.blackHole.visible = el < 20 || el >= 38;
  if (block.cards.visible) {
    const n = Math.max(4, Math.floor(4 + (el - 20) / 18 * 32));
    block.cards.children.forEach((c, i) => { c.visible = i < n; });
  }
  // Úvod = normálne plynutie času: objekty nezanechávajú stopy ani trubice.
  if (entities) for (const tr of entities.trails) tr.line.visible = false;
  block.setRevealedTime(cut);
  // 2D fáza: orezávacia rovina ešte neexistuje — rez s poľom hviezd musí ležať
  // v tej istej rovine ako celá 2D vrstva, nie desiatky jednotiek za ňou.
  if (el < 20) block.sliceGroup.position.z = 0;
  updateSliceEntities(time);
  $('timeValue').textContent = fmtTime(time);

  // kamera
  if (ci === 0) {
    camPos.set(Math.sin(el * 0.05) * 14, -30, 135);
    camera.position.copy(camPos);
    orbit.target.set(0, 0, 0);
  } else if (ci === 1) {
    const k = smooth(10, 20, el);
    camPos.set(0, -30 - 24 * k, 135 - 34 * k);
    camera.position.copy(camPos);
    orbit.target.set(0, 0, 0);
  } else if (ci === 2) {
    // skladanie kariet: šikmá kamera, aby boli vidieť medzery medzi kartami
    // aj bodky telies posunuté na každej karte inak
    const a = 0.9 + smooth(20, 38, el) * 0.4;
    camPos.set(Math.sin(a) * 260, -Math.cos(a) * 260, 150);
    camera.position.copy(camPos);
    orbit.target.set(0, 0, 0);
  } else if (ci === 3) {
    // ústup od balíčka kariet k pohľadu z boku: kamera uvidela minulosť
    // ako statické karty, teraz uvidí tú istú minulosť ako trubice
    const k = smooth(38, 48, el);
    camera.position.lerpVectors(new THREE.Vector3(250, -70, 150), new THREE.Vector3(0, -200, 55), k);
    orbit.target.set(0, 0, 0);
  } else if (ci === 4) {
    // celý blok: monumentálna veža svetových trubíc
    const k = smooth(50, 60, el);
    camera.position.lerpVectors(new THREE.Vector3(0, -200, 55), new THREE.Vector3(0, -280, 110), k);
    orbit.target.set(0, 0, 0);
  } else {
    // ponor k Slnku: po svetovej skrutke Slnka až k jej vrcholu v veži
    const k = smooth(60, 68, el);
    const sun = bodies.find(b => b.isStar && b.sys.key === 'sun');
    const sp = bodyPos(sun, 1);
    camPos.set(sp.x + 40, sp.y - 40, 95);
    camera.position.lerpVectors(
      new THREE.Vector3(0, -280, 110),
      camPos, k);
    orbit.target.lerpVectors(new THREE.Vector3(0, 0, 0), new THREE.Vector3(sp.x * 0.4, sp.y * 0.4, 25), k);
  }
  camera.lookAt(orbit.target);
}

// ——— slučka ———
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - previous) / 1000, 0.06);
  previous = now;
  const wall = now / 1000;

  if (camTween) {
    camTween.t += dt / camTween.dur;
    const k = smooth(0, 1, camTween.t);
    camera.position.lerpVectors(camTween.fromPos, camTween.toPos, k);
    orbit.target.lerpVectors(camTween.fromTarget, camTween.toTarget, k);
    if (camTween.t >= 1) camTween = null;
  }

  if (state === 'intro') {
    if (!paused) elapsed += dt * timeScale;
    if (elapsed >= DURATION) showExploration();
    else introFrame(elapsed);
  } else {
    if (playing) {
      // pôvodná rýchlosť plynutia času: ~0.675 r/s pri ×1 (20 r / 30 s)
      time = (time + dt * 0.03375 * timeScale) % 1;
      $('time').value = Math.round(time * 1000);
      block.setRevealedTime(time);
      updateSliceEntities(time);
      renderPip();
      $('timeValue').textContent = fmtTime(time);
    }
    updateSliceEntities(time);
    if (followIdx !== null) {
      const z = block.cutPlane.constant;
      if (followIdx === -1) {
        followTarget.set(0, 0, z);
      } else {
        const p = bodyPos(bodies[followIdx], time);
        followTarget.set(p.x, p.y, z);
      }
      // kĺzavé sledovanie: ciel aj kamera sa posúvajú o rovnaký delta vektor
      followDelta.copy(followTarget).sub(orbit.target).multiplyScalar(1 - Math.pow(0.002, dt));
      orbit.target.add(followDelta);
      camera.position.add(followDelta);
    }
    orbit.update();
  }

  // svetlá hviezd v rovine rezu; v 2D fáze leží diera v galaktickej rovine
  // (0.6 je len offset proti z-fightu s nepriehľadným horizontom)
  const lz = flat.visible ? 0.6 : block.cutPlane.constant;
  for (const sl of starLights) {
    const p = bodyPos(sl.body, time);
    sl.light.position.set(p.x, p.y, lz);
  }
  // čierna diera (horizont + disk) cestuje s orezávacou rovinou: vrchol jej
  // svetovej trubice je presne tam, kde leží horizont v danom okamihu
  visuals.blackHole.position.z = lz;
  visuals.render(time, wall);
}

window.addEventListener('resize', () => visuals.resize());

// Ladıcı: konzola a E2E skripty vidia scénu bez priamej referencie z main.js.
window.__bv = {
  scene, camera, visuals, block,
  get bodies() { return bodies; },
  get time() { return time; },
  get state() { return state; },
  get elapsed() { return elapsed; },
  get starCount() { return starCount; },
  get fieldGlow() { return fieldGlow; },
  seek(t) { elapsed = t; },
};

applyLang();
rebuild();
requestAnimationFrame(animate);