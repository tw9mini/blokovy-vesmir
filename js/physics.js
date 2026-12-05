// Analytické dráhy — poloha každého telesa je čistou funkciou času, žiadne
// integrovanie stavu. Dve škály:
//  • vnútri hviezdnej sústavy: Keplerova elipsa s reálnou excentricitou a
//    periodom z tretieho Keplerovho zákona (T = a^1.5 v rokoch);
//  • galaktická: plochá rotačná krivka (rýchlosť ≈ konštantna s polomerom),
//    teda uhlová rýchlosť klesá s r — sústavy sa časom šmýkajú do špirály.
// Časová os: slider [0,1] = SPAN_YEARS simulovaných rokov vnútri sústavy;
// galaktická obehová doba je na túto os zkomprimovaná (viditeľný šmyk).

export const TWO = Math.PI * 2;
export const H = 16;              // výška bloku (os času) v scénových jednotkách
export const SPAN_YEARS = 3;      // simulovaných rokov na celý slider
export const GAL_V = 8;           // plochá rotačná krivka: obr./čas = GAL_V / r
export const PANE = 88;           // strana „kart“ 2D rezu (galaktická rovina)

// Newtonova iterácia pre Keplerovu rovnicu M = E − e·sin E.
export function solveKepler(M, e) {
  let E = M;
  for (let i = 0; i < 7; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return E;
}

// Reálne velké polosi (AU) → stránková polosi dráhy (logaritmické stlačenie,
// aby vnútorné aj vonkajšie planéty čitateľne ležali v záberi).
const pageA = au => 1.1 + 1.35 * Math.log(1 + au);

// Planéty nášho Slnka: reálne excentricity, perihélia rozmanité, polomery
// kresby oldo. T (rok) = a^1.5 — tretí Keplerov zákon.
const SOLAR = [
  { key: 'mercury', a: 0.387, e: 0.206, peri: 1.35, r: 0.16, color: 0xb5a08c },
  { key: 'venus',   a: 0.723, e: 0.007, peri: 4.10, r: 0.24, color: 0xe8c46f },
  { key: 'earth',   a: 1.000, e: 0.017, peri: 2.60, r: 0.28, color: 0x4aa3e8 },
  { key: 'mars',    a: 1.524, e: 0.093, peri: 5.30, r: 0.20, color: 0xd96a4a },
  { key: 'jupiter', a: 5.203, e: 0.048, peri: 0.90, r: 0.46, color: 0xd8a56b },
  { key: 'saturn',  a: 9.537, e: 0.054, peri: 3.40, r: 0.40, color: 0xe3c98a, ring: true },
  { key: 'uranus',  a: 19.19, e: 0.047, peri: 5.90, r: 0.30, color: 0x9adbe8 },
  { key: 'neptune', a: 30.07, e: 0.009, peri: 1.90, r: 0.28, color: 0x4a6fd9 },
];
const MOON = { key: 'moon', a: 0.0, e: 0.055, peri: 0.9, phase: 2.3, r: 0.10, color: 0xbfc4cc, T: 0.12, orbitPage: 0.55 };

// Hviezdne sústavy obehujúce galaktický stred. gal.a = polomer obehu,
// gal.phase = počiatočný uhol. planets = vnútorná sústava (a v AU, e reálne).
const SYSTEM_DEFS = [
  { key: 'sun',   color: 0xffc46a, r: 0.72, glow: 0xffb040, gal: { a: 10, phase: 0.40 }, planets: SOLAR },
  { key: 'starB', color: 0xa8c8ff, r: 0.52, glow: 0x9ec2ff, gal: { a: 16, phase: 2.20 }, planets: [
    { key: 'B1', a: 0.62, e: 0.11, peri: 2.2, r: 0.20, color: 0x62d9fc },
    { key: 'B2', a: 1.35, e: 0.06, peri: 5.0, r: 0.26, color: 0xc19cff },
    { key: 'B3', a: 2.40, e: 0.14, peri: 3.6, r: 0.18, color: 0x8ef2b3 },
  ] },
  { key: 'starC', color: 0xffb066, r: 0.60, glow: 0xff9a3c, gal: { a: 22, phase: 4.60 }, planets: [
    { key: 'C1', a: 0.80, e: 0.03, peri: 1.1, r: 0.24, color: 0xffd36a },
    { key: 'C2', a: 1.90, e: 0.18, peri: 4.4, r: 0.30, color: 0xff9d6f },
  ] },
  { key: 'starD', color: 0xff8a5c, r: 0.44, glow: 0xff6a3c, gal: { a: 28, phase: 1.10 }, planets: [
    { key: 'D1', a: 0.55, e: 0.09, peri: 0.4, r: 0.18, color: 0xffe2a0 },
    { key: 'D2', a: 1.20, e: 0.05, peri: 2.8, r: 0.22, color: 0x9ad2ff },
    { key: 'D3', a: 2.10, e: 0.12, peri: 5.6, r: 0.20, color: 0xd6a3ff },
  ] },
  { key: 'starE', color: 0x9ab8ff, r: 0.66, glow: 0x7fa8ff, gal: { a: 34, phase: 3.30 }, planets: [
    { key: 'E1', a: 0.95, e: 0.07, peri: 3.9, r: 0.26, color: 0x7de3c4 },
    { key: 'E2', a: 2.20, e: 0.10, peri: 0.7, r: 0.32, color: 0xffb0d2 },
  ] },
];

// Zoznam telies: hviezda (parent −1 v rámci sústavy), planéty, Mesiac.
// idx.parent ukazuje na teleso v tej istej sústave, okolo ktorého obieha.
export function makeBodies(planetCount) {
  const bodies = [];
  for (const def of SYSTEM_DEFS) {
    const sys = { key: def.key, color: def.color, r: def.r, glow: def.glow, gal: def.gal, idx: bodies.length };
    const star = {
      sys, key: def.key, color: def.color, r: def.r, parent: -1,
      orbitPage: 0, T: 0, e: 0, peri: 0, phase: 0, aP: 0, isStar: true, ring: false,
    };
    bodies.push(star);
    const planets = def.planets.slice(0, def.key === 'sun' ? planetCount : def.planets.length);
    for (const p of planets) {
      bodies.push({
        sys, key: p.key, color: p.color, r: p.r, parent: star.idx,
        aAu: p.a, e: p.e, peri: p.peri, phase: (p.key.charCodeAt(0) % 7) * 0.9,
        T: Math.pow(p.a, 1.5), aP: pageA(p.a), orbitPage: pageA(p.a), isStar: false, ring: !!p.ring,
      });
    }
    if (def.key === 'sun' && planetCount >= 3) {
      const earthIdx = bodies.findIndex(b => b.key === 'earth');
      bodies.push({
        sys, key: 'moon', color: MOON.color, r: MOON.r, parent: earthIdx,
        aAu: 0, e: MOON.e, peri: MOON.peri, phase: MOON.phase, T: MOON.T,
        aP: MOON.orbitPage, orbitPage: MOON.orbitPage, isStar: false, ring: false,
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