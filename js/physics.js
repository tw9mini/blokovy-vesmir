// Analytické dráhy — poloha každého telesa je čistou funkciou času, žiadne
// integrovanie stavu. Dve škály:
//  • vnútri hviezdnej sústavy: Keplerova elipsa s reálnou excentricitou a
//    periodom z tretieho Keplerovho zákona (T = a^1.5 v rokoch);
//  • galaktická: plochá rotačná krivka (rýchlosť ≈ konštantna s polomerom),
//    teda uhlová rýchlosť klesá s r — hviezdy sa časom šmýkajú do špirály.
// Časová os: slider [0,1] = SPAN_YEARS simulovaných rokov vnútri sústavy;
// galaktická obehová doba je na tú istos os zkomprimovaná (viditeľný šmyk).
//
// MIERKA JE JEDNOTNÁ: každá hviezda (aj pole hviezd) má planéty v tej istej
// mappingu AU → stránková polosi (pageA) a každé teleso necháva svetovú
// trubicu — rovnako ako čierna diera, ktorej svetová čiara je zvislá.

export const TWO = Math.PI * 2;
// PÔVODNÁ MIERSKA ČASU: 48 jednotiek na 9 rokov = 5.333 j/rok. Pri 900 rokoch
// sa blok roztiahne na 4800 jednotiek — dlhšie trajektórie pri nezmenennej
// mierke, nie natlačené závitovky do rovnakej dĺžky.
export const H = 4800;
export const SPAN_YEARS = 900;    // simulovaných rokov na celý slider
export const GAL_V = 8;           // plochá rotačná krivka: obr./čas = GAL_V / r
export const PANE = 140;          // strana „kart“ 2D rezu (galaktická rovina)
export const FIELD_R_MAX = 64;    // vonkajší polomer galaxie s poľom hviezd

// Newtonova iterácia pre Keplerovu rovnicu M = E − e·sin E.
export function solveKepler(M, e) {
  let E = M;
  for (let i = 0; i < 7; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return E;
}

// Reálne veľké polosi (AU) → stránková polosi dráhy (logaritmické stlačenie,
// aby vnútorné aj vonkajšie planéty čitateľne ležali v záberi). Jedno mapovanie
// pre všetky sústavy — vďaka tomu je mierka jednotná od jadra po okraj galaxie.
const pageA = au => 0.62 + 0.85 * Math.log(1 + au);

// Planéty nášho Slnka: reálne excentricity, perihélia rozmanité, polomery
// kresby oldo. T (rok) = a^1.5 — tretí Keplerov zákon.
const SOLAR = [
  { key: 'mercury', a: 0.387, e: 0.206, peri: 1.35, r: 0.10, color: 0xb5a08c },
  { key: 'venus',   a: 0.723, e: 0.007, peri: 4.10, r: 0.15, color: 0xe8c46f },
  { key: 'earth',   a: 1.000, e: 0.017, peri: 2.60, r: 0.17, color: 0x4aa3e8 },
  { key: 'mars',    a: 1.524, e: 0.093, peri: 5.30, r: 0.12, color: 0xd96a4a },
  { key: 'jupiter', a: 5.203, e: 0.048, peri: 0.90, r: 0.28, color: 0xd8a56b },
  { key: 'saturn',  a: 9.537, e: 0.054, peri: 3.40, r: 0.25, color: 0xe3c98a, ring: true },
  { key: 'uranus',  a: 19.19, e: 0.047, peri: 5.90, r: 0.19, color: 0x9adbe8 },
  { key: 'neptune', a: 30.07, e: 0.009, peri: 1.90, r: 0.17, color: 0x4a6fd9 },
];
const MOON = { key: 'moon', a: 0.0, e: 0.055, peri: 0.9, phase: 2.3, r: 0.06, color: 0xbfc4cc, T: 0.12, orbitPage: 0.34 };

// Hviezdne sústavy obehujúce galaktický stred. gal.a = polomer obehu,
// gal.phase = počiatočný uhol. planets = vnútorná sústava (a v AU, e reálne).
// Velikosti hviezd sú v spoločnom pásme s poľom hviezd (0.10–0.30) — mierka
// je jednotná, sústavy sa od seba lišia iba počtom a menami planét.
const SYSTEM_DEFS = [
  { key: 'sun',   color: 0xffc46a, r: 0.30, glow: 0xffb040, gal: { a: 12, phase: 0.40 }, planets: SOLAR },
  { key: 'starB', color: 0xa8c8ff, r: 0.24, glow: 0x9ec2ff, gal: { a: 20, phase: 2.20 }, planets: [
    { key: 'B1', a: 0.62, e: 0.11, peri: 2.2, r: 0.12, color: 0x62d9fc },
    { key: 'B2', a: 1.35, e: 0.06, peri: 5.0, r: 0.16, color: 0xc19cff },
    { key: 'B3', a: 2.40, e: 0.14, peri: 3.6, r: 0.11, color: 0x8ef2b3 },
  ] },
  { key: 'starC', color: 0xffb066, r: 0.27, glow: 0xff9a3c, gal: { a: 28, phase: 4.60 }, planets: [
    { key: 'C1', a: 0.80, e: 0.03, peri: 1.1, r: 0.15, color: 0xffd36a },
    { key: 'C2', a: 1.90, e: 0.18, peri: 4.4, r: 0.19, color: 0xff9d6f },
  ] },
  { key: 'starD', color: 0xff8a5c, r: 0.20, glow: 0xff6a3c, gal: { a: 36, phase: 1.10 }, planets: [
    { key: 'D1', a: 0.55, e: 0.09, peri: 0.4, r: 0.11, color: 0xffe2a0 },
    { key: 'D2', a: 1.20, e: 0.05, peri: 2.8, r: 0.14, color: 0x9ad2ff },
    { key: 'D3', a: 2.10, e: 0.12, peri: 5.6, r: 0.12, color: 0xd6a3ff },
  ] },
  { key: 'starE', color: 0x9ab8ff, r: 0.29, glow: 0x7fa8ff, gal: { a: 44, phase: 3.30 }, planets: [
    { key: 'E1', a: 0.95, e: 0.07, peri: 3.9, r: 0.16, color: 0x7de3c4 },
    { key: 'E2', a: 2.20, e: 0.10, peri: 0.7, r: 0.20, color: 0xffb0d2 },
  ] },
];

// Deterministický RNG (mulberry32): rovnaký index dáva rovnakú hviezdu aj pri
// zmene počtu hviezd sliderom — pole sa pri posúvaní nepremiešava.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIELD_COLORS = [0xffd9a0, 0xffc46a, 0xffb066, 0xa8c8ff, 0x9ec2ff, 0xfff2d8, 0xff8a5c];
const FIELD_PLANET_COLORS = [0x62d9fc, 0xc19cff, 0x8ef2b3, 0xffd36a, 0x9ad2ff, 0xffb0d2, 0xd6a3ff];

// Pole hviezd galaxie: rovnomerné v ploche (sqrt), 72 % na logaritmických
// ramenách, každá so 1–3 planétami v jednotnej mappingu pageA.
export function makeFieldStars(n) {
  const stars = [];
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
  for (let i = 0; i < n; i++) {
    const rnd = mulberry32(i * 2654435761 + 0x9e3779b9);
    const r = Math.sqrt(36 + rnd() * (FIELD_R_MAX * FIELD_R_MAX - 36));
    let th;
    if (rnd() < 0.72) {
      const arm = (rnd() * 3) | 0;
      th = arm * TWO / 3 + 2.2 * Math.log(r / 6) + gauss() * (0.35 + r * 0.016);
    } else {
      th = rnd() * TWO;
    }
    const planets = [];
    const np = 1 + ((rnd() * 3) | 0);
    for (let j = 0; j < np; j++) {
      const aAu = 0.35 + rnd() * rnd() * 2.2;
      planets.push({
        aAu, e: rnd() * 0.16, peri: rnd() * TWO, phase: rnd() * TWO,
        r: 0.03 + 0.02 * rnd(), color: FIELD_PLANET_COLORS[(rnd() * FIELD_PLANET_COLORS.length) | 0],
      });
    }
    stars.push({
      i, gal: { a: r, phase: th },
      // hrúbka trubice v spoločnom pásme s hviezdami sústáv (0.20–0.30) —
      // v galaktickom záberi vzniká spleť viditeľných nití, nie podpixelov
      size: 0.26 + 0.16 * rnd() * rnd(),
      color: FIELD_COLORS[(rnd() * FIELD_COLORS.length) | 0],
      planets,
    });
  }
  return stars;
}

// Zoznam telies: hviezda (parent −1 v rámci sústavy), planéty, Mesiac.
// idx.parent ukazuje na teleso v tej istej sústave, okolo ktorého obieha.
// isField odlišuje pole hviezd od pomenovaných sústáv (tie majú menovky,
// dráhy a stopy; pole má iba trubice a planétne kotúče).
export function makeBodies(planetCount, starCount = 220) {
  const bodies = [];
  for (const def of SYSTEM_DEFS) {
    const sys = { key: def.key, color: def.color, r: def.r, glow: def.glow, gal: def.gal, field: false, idx: bodies.length };
    const star = {
      sys, idx: bodies.length, key: def.key, color: def.color, r: def.r, parent: -1,
      orbitPage: 0, T: 0, e: 0, peri: 0, phase: 0, aP: 0, isStar: true, isField: false, ring: false,
    };
    bodies.push(star);
    const planets = def.planets.slice(0, def.key === 'sun' ? planetCount : def.planets.length);
    for (const p of planets) {
      bodies.push({
        sys, key: p.key, color: p.color, r: p.r, parent: star.idx,
        aAu: p.a, e: p.e, peri: p.peri, phase: (p.key.charCodeAt(0) % 7) * 0.9,
        T: Math.pow(p.a, 1.5), aP: pageA(p.a), orbitPage: pageA(p.a), isStar: false, isField: false, ring: !!p.ring,
      });
    }
    if (def.key === 'sun' && planetCount >= 3) {
      const earthIdx = bodies.findIndex(b => b.key === 'earth');
      bodies.push({
        sys, key: 'moon', color: MOON.color, r: MOON.r, parent: earthIdx,
        aAu: 0, e: MOON.e, peri: MOON.peri, phase: MOON.phase, T: MOON.T,
        aP: MOON.orbitPage, orbitPage: MOON.orbitPage, isStar: false, isField: false, ring: false,
      });
    }
  }
  for (const s of makeFieldStars(starCount)) {
    const sys = { key: 'field' + s.i, color: s.color, glow: s.color, gal: s.gal, field: true, idx: bodies.length };
    const star = {
      sys, idx: bodies.length, key: 'field' + s.i, color: s.color, r: s.size, parent: -1,
      orbitPage: 0, T: 0, e: 0, peri: 0, phase: 0, aP: 0, isStar: true, isField: true, ring: false,
    };
    bodies.push(star);
    for (const p of s.planets) {
      bodies.push({
        sys, key: 'field' + s.i + 'p', color: p.color, r: p.r, parent: star.idx,
        aAu: p.aAu, e: p.e, peri: p.peri, phase: p.phase,
        T: Math.pow(p.aAu, 1.5), aP: pageA(p.aAu), orbitPage: pageA(p.aAu),
        isStar: false, isField: true, ring: false,
      });
    }
  }
  return bodies;
}

// Galaktická poloha sústavy (cirkulárny obeh, plochá rotačná krivka).
export function systemPos(sys, t) {
  const ang = TWO * (GAL_V / sys.gal.a) * t + sys.gal.phase;
  return { x: sys.gal.a * Math.cos(ang), y: sys.gal.a * Math.sin(ang) };
}

// Poloha telesa v rovine jeho sústavy (relatívne k hviezde).
function localPos(b, t) {
  if (b.isStar || !b.orbitPage) return { x: 0, y: 0 };
  let px = 0, py = 0;
  if (b.parent >= 0) {
    const p = bodiesRef[b.parent];
    const l = localPos(p, t);
    px = l.x; py = l.y;
  }
  const M = TWO * (t * SPAN_YEARS) / b.T + b.phase;
  const E = solveKepler(M, b.e);
  const x0 = b.aP * (Math.cos(E) - b.e);
  const y0 = b.aP * Math.sqrt(1 - b.e * b.e) * Math.sin(E);
  const ca = Math.cos(b.peri), sa = Math.sin(b.peri);
  return { x: px + x0 * ca - y0 * sa, y: py + x0 * sa + y0 * ca };
}

let bodiesRef = [];
export function setBodies(list) { bodiesRef = list; }

// Kompletná poloha telesa v galaktickej rovine.
export function bodyPos(b, t) {
  const s = systemPos(b.sys, t);
  const l = localPos(b, t);
  return { x: s.x + l.x, y: s.y + l.y };
}

// Body elipsy dráhy telesa okolo rodiča (pre kreslenie čiary), 96 krokov.
export function orbitPath(b, t, out) {
  const n = out ? out.length / 3 : 96;
  const s = b.parent >= 0 ? bodyPos(bodiesRef[b.parent], t) : { x: 0, y: 0 };
  for (let i = 0; i < n; i++) {
    const E = i / n * TWO;
    const x0 = b.aP * (Math.cos(E) - b.e);
    const y0 = b.aP * Math.sqrt(1 - b.e * b.e) * Math.sin(E);
    const ca = Math.cos(b.peri), sa = Math.sin(b.peri);
    out[i * 3] = s.x + x0 * ca - y0 * sa;
    out[i * 3 + 1] = s.y + x0 * sa + y0 * ca;
    out[i * 3 + 2] = 0;
  }
  return out;
}