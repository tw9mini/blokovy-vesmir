// Blokový vesmír: svetové trubice (časová extrúzia), karty snímok, orezávacia
// rovina s 2D rezom a PIP náhľad galaktickej roviny.
//
// MIERKA JE JEDNOTNÁ: trubica necháva KAŽDÉ teleso — hviezdy pomenovaných
// sústáv, hviezdy poľa (stovky, zliaté do dvoch geometrií) aj ich planéty.
// Čierna diera je v galaktickom strede statická, jej svetová čiara je preto
// zvislá trubica priamo v osi bloku (žiarivý stĺp vo vlastnej skupine mimo
// tubeGroup, orezávaný tou istou rovinou ako ostatné trubice).

import * as THREE from 'three';
import { TWO, H, PANE, SPAN_YEARS, bodyPos, orbitPath } from './physics.js';

const STEPS = 900;        // rozlíšenie trubíc hviezd pomenovaných sústáv
const F_STEPS = 320;      // trubice hviezd poľa
// Planéty pomenovaných sústáv: kroky prispôsobené obežnej dobe, aby sa trubica
// pri 900 rokoch nelamala na kusy (~9 krokov na obeh, najrýchlejšia strop).
const bodySteps = b => Math.min(36000, Math.max(500, Math.round(9 * SPAN_YEARS / b.T)));

export function createBlock(scene) {
  const block = new THREE.Group();
  scene.add(block);
  const tubeGroup = new THREE.Group();
  block.add(tubeGroup);
  const cards = new THREE.Group();
  block.add(cards);

  // Jedna vodorovná orezávacia rovina pre všetky svetové trubice.
  const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);

  // Rez galaktickej roviny: priehľadná tabuľa + rám + vrstva s dráhami,
  // stopami, kotúčmi a menovkami (obsah riadi main.js podľa prepínačov).
  const sliceGroup = new THREE.Group();
  block.add(sliceGroup);
  const slice = new THREE.Mesh(
    new THREE.PlaneGeometry(PANE, PANE),
    new THREE.MeshBasicMaterial({ color: 0x6cdbff, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.DoubleSide }),
  );
  sliceGroup.add(slice);
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.PlaneGeometry(PANE, PANE)),
    new THREE.LineBasicMaterial({ color: 0x65e3fa, transparent: true, opacity: 0.85 }),
  );
  sliceGroup.add(edges);
  const overlay = new THREE.Group();
  sliceGroup.add(overlay);

  const tubes = [], caps = [], featuredCapBodies = [];
  let shared = [];
  let bodies = [];
  const pipPath = new Float32Array(96 * 3);

  // Pole: zliaté trubice + zliaté uzávery, aby stovky telies neznamenali
  // stovky draw callov.
  let fieldMeshes = [], fieldCapMesh = null;
  let fieldTubeList = [], fieldCapBases = [];

  function clearShared() { for (const o of shared) o.dispose(); shared = []; }

  // Svetová trubica = časová extrúzia priestorového kotúča. Poloha v čase t už
  // zahŕňa galaktický obeh, takže trubica sústavy je skrutka okolo čiernej diery.
  function extrudedWorldTube(sample, radius, segments, steps = STEPS) {
    const rows = steps + 1, cols = segments + 1;
    const position = new Float32Array(rows * cols * 3);
    const normal = new Float32Array(rows * cols * 3);
    const nx = new Float32Array(cols), ny = new Float32Array(cols);
    for (let a = 0; a < cols; a++) { const th = a / segments * TWO; nx[a] = Math.cos(th); ny[a] = Math.sin(th); }
    for (let s = 0; s < rows; s++) {
      const c = sample(s / steps);
      for (let a = 0; a < cols; a++) {
        const o = (s * cols + a) * 3;
        position[o] = c.x + radius * nx[a];
        position[o + 1] = c.y + radius * ny[a];
        position[o + 2] = c.z;
        normal[o] = nx[a];
        normal[o + 1] = ny[a];
      }
    }
    const index = rows * cols > 65535 ? new Uint32Array(steps * segments * 6) : new Uint16Array(steps * segments * 6);
    let k = 0;
    for (let s = 0; s < steps; s++) for (let a = 0; a < segments; a++) {
      const i0 = s * cols + a, i1 = i0 + 1, j0 = (s + 1) * cols + a, j1 = j0 + 1;
      index[k++] = i0; index[k++] = i1; index[k++] = j0;
      index[k++] = i1; index[k++] = j1; index[k++] = j0;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    return geometry;
  }

  // Zliatie trubíc viacerých telies do jednej geometrie s vertex colors.
  function mergeFieldTubes(list, steps, segments, bright) {
    const rows = steps + 1, cols = segments + 1;
    const vPer = rows * cols;
    const position = new Float32Array(list.length * vPer * 3);
    const normal = new Float32Array(list.length * vPer * 3);
    const color = new Float32Array(list.length * vPer * 3);
    const index = new Uint32Array(list.length * steps * segments * 6);
    const nx = new Float32Array(cols), ny = new Float32Array(cols);
    for (let a = 0; a < cols; a++) { const th = a / segments * TWO; nx[a] = Math.cos(th); ny[a] = Math.sin(th); }
    const col = new THREE.Color();
    let vo = 0, io = 0;
    for (const b of list) {
      col.set(b.color).multiplyScalar(bright);
      for (let s = 0; s < rows; s++) {
        const u = s / steps;
        const p = bodyPos(b, u);
        const z = H * (u - 0.5);
        for (let a = 0; a < cols; a++) {
          const o = (vo + s * cols + a) * 3;
          position[o] = p.x + b.r * nx[a];
          position[o + 1] = p.y + b.r * ny[a];
          position[o + 2] = z;
          normal[o] = nx[a];
          normal[o + 1] = ny[a];
          color[o] = col.r; color[o + 1] = col.g; color[o + 2] = col.b;
        }
      }
      const base = vo;
      vo += vPer;
      for (let s = 0; s < steps; s++) for (let a = 0; a < segments; a++) {
        const i0 = base + s * cols + a, i1 = i0 + 1, j0 = base + (s + 1) * cols + a, j1 = j0 + 1;
        index[io++] = i0; index[io++] = i1; index[io++] = j0;
        index[io++] = i1; index[io++] = j1; index[io++] = j0;
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    return geometry;
  }

  // Planéty poľa ako svetové priehliady: po stovkách obehov sa ich dráha
  // časovo spriemernuje do priesvitného obalu okolo svetovej trubice hviezdy.
  // (Pri 900 rokoch by helix so stovkami závitov bol len šum — obal je ten istý
  // fyzikálny priemer, len kreslený ako celok.)
  function mergeFieldSheaths(list, steps, segments, bright) {
    const rows = steps + 1, cols = segments + 1;
    const vPer = rows * cols;
    const position = new Float32Array(list.length * vPer * 3);
    const normal = new Float32Array(list.length * vPer * 3);
    const color = new Float32Array(list.length * vPer * 3);
    const index = new Uint32Array(list.length * steps * segments * 6);
    const nx = new Float32Array(cols), ny = new Float32Array(cols);
    for (let a = 0; a < cols; a++) { const th = a / segments * TWO; nx[a] = Math.cos(th); ny[a] = Math.sin(th); }
    const col = new THREE.Color();
    let vo = 0, io = 0;
    for (const b of list) {
      const star = bodies[b.parent];
      col.set(b.color).multiplyScalar(bright);
      for (let s = 0; s < rows; s++) {
        const u = s / steps;
        const p = bodyPos(star, u);
        const z = H * (u - 0.5);
        for (let a = 0; a < cols; a++) {
          const o = (vo + s * cols + a) * 3;
          position[o] = p.x + b.aP * nx[a];
          position[o + 1] = p.y + b.aP * ny[a];
          position[o + 2] = z;
          normal[o] = nx[a];
          normal[o + 1] = ny[a];
          color[o] = col.r; color[o + 1] = col.g; color[o + 2] = col.b;
        }
      }
      const base = vo;
      vo += vPer;
      for (let s = 0; s < steps; s++) for (let a = 0; a < segments; a++) {
        const i0 = base + s * cols + a, i1 = i0 + 1, j0 = base + (s + 1) * cols + a, j1 = j0 + 1;
        index[io++] = i0; index[io++] = i1; index[io++] = j0;
        index[io++] = i1; index[io++] = j1; index[io++] = j0;
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    return geometry;
  }

  // Uzávery poľa: jedna zliatá geometria kruhových kotúčov, ktorých sa pozícia
  // prepočítava pri každom posune orezávacej roviny (rovnaký kruh ako v reze).
  const CAP_SEG = 14;
  const capUnit = new Float32Array((CAP_SEG + 1) * 3);
  for (let i = 0; i <= CAP_SEG; i++) {
    const th = i / CAP_SEG * TWO;
    capUnit[i * 3] = Math.cos(th);
    capUnit[i * 3 + 1] = Math.sin(th);
  }
  const capIndex = new Uint16Array(CAP_SEG * 3);
  for (let i = 0; i < CAP_SEG; i++) { capIndex[i * 3] = 0; capIndex[i * 3 + 1] = i + 1; capIndex[i * 3 + 2] = i + 2; }

  function buildFieldCaps(list) {
    const position = new Float32Array(list.length * (CAP_SEG + 1) * 3);
    const color = new Float32Array(list.length * (CAP_SEG + 1) * 3);
    const index = new Uint32Array(list.length * CAP_SEG * 3);
    const col = new THREE.Color();
    fieldCapBases = [];
    let vo = 0, io = 0;
    for (const b of list) {
      col.set(b.color).multiplyScalar(b.isStar ? 1.4 : 0.9);
      for (let i = 0; i <= CAP_SEG; i++) {
        const o = (vo + i) * 3;
        color[o] = col.r; color[o + 1] = col.g; color[o + 2] = col.b;
      }
      for (let i = 0; i < CAP_SEG; i++) {
        index[io++] = vo; index[io++] = vo + i + 1; index[io++] = vo + i + 2;
      }
      fieldCapBases.push({ base: vo, r: b.r });
      vo += CAP_SEG + 1;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    return geometry;
  }

  function writeFieldCaps(t, z) {
    if (!fieldCapMesh) return;
    const pos = fieldCapMesh.geometry.attributes.position.array;
    for (let i = 0; i < fieldTubeList.length; i++) {
      const p = bodyPos(fieldTubeList[i], t);
      const { base, r } = fieldCapBases[i];
      for (let v = 0; v <= CAP_SEG; v++) {
        const o = (base + v) * 3;
        pos[o] = p.x + r * capUnit[v * 3];
        pos[o + 1] = p.y + r * capUnit[v * 3 + 1];
        pos[o + 2] = z + 0.002;
      }
    }
    fieldCapMesh.geometry.attributes.position.needsUpdate = true;
  }

  function buildTubes(list) {
    bodies = list;
    for (const mesh of [...tubes, ...caps]) { mesh.geometry.dispose(); mesh.material.dispose(); }
    tubes.length = 0; caps.length = 0;
    for (const mesh of fieldMeshes) { mesh.geometry.dispose(); mesh.material.dispose(); }
    fieldMeshes.length = 0;
    if (fieldCapMesh) { fieldCapMesh.geometry.dispose(); fieldCapMesh.material.dispose(); fieldCapMesh = null; }
    featuredCapBodies.length = 0;
    tubeGroup.clear();

    const featured = list.filter(b => !b.isField);
    const fieldStars = list.filter(b => b.isField && b.isStar);
    const fieldPlanets = list.filter(b => b.isField && !b.isStar);

    for (const b of featured) {
      const geometry = extrudedWorldTube(t => {
        const p = bodyPos(b, t);
        return { x: p.x, y: p.y, z: H * (t - 0.5) };
      }, b.r, b.isStar ? 24 : 12, b.isStar ? STEPS : bodySteps(b));
      const material = new THREE.MeshStandardMaterial({
        color: b.color, roughness: b.isStar ? 0.42 : 0.54, metalness: 0.08,
        side: THREE.FrontSide,
        emissive: b.isStar ? b.sys.glow : 0x000000,
        emissiveIntensity: b.isStar ? 0.35 : 0,
        clippingPlanes: [cutPlane],
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      tubeGroup.add(mesh);
      tubes.push(mesh);
      const cap = new THREE.Mesh(
        new THREE.CircleGeometry(b.r, 48),
        new THREE.MeshStandardMaterial({
          color: b.color, roughness: 0.55, metalness: 0.08, side: THREE.DoubleSide,
          emissive: b.isStar ? b.sys.glow : 0x000000,
          emissiveIntensity: b.isStar ? 0.5 : 0,
        }),
      );
      tubeGroup.add(cap);
      caps.push(cap);
      featuredCapBodies.push(b);
    }

    // Pole hviezd: dve zliaté trubice (hviezdy svietivejšie kvôli bloom) +
    // zliaté uzávery. Miera žiary je v vertex colors, nie v emissive mape.
    if (fieldStars.length) {
      const m = new THREE.Mesh(
        mergeFieldTubes(fieldStars, F_STEPS, 6, 1.6),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.05, emissive: 0xff9a3c, emissiveIntensity: 0.14, clippingPlanes: [cutPlane] }),
      );
      m.frustumCulled = false;
      tubeGroup.add(m); fieldMeshes.push(m);
    }
    if (fieldPlanets.length) {
      const m = new THREE.Mesh(
        mergeFieldSheaths(fieldPlanets, F_STEPS, 6, 0.6),
        new THREE.MeshBasicMaterial({
          vertexColors: true, transparent: true, opacity: 0.09, side: THREE.DoubleSide,
          depthWrite: false, clippingPlanes: [cutPlane],
        }),
      );
      m.frustumCulled = false;
      tubeGroup.add(m); fieldMeshes.push(m);
    }
    fieldTubeList = [...fieldStars, ...fieldPlanets];
    if (fieldTubeList.length) {
      fieldCapMesh = new THREE.Mesh(
        buildFieldCaps(fieldTubeList),
        new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
      );
      fieldCapMesh.frustumCulled = false;
      tubeGroup.add(fieldCapMesh);
    }
  }

  // Karty: každý snímok je celý dvojrozmerný vesmír (galaktická rovina) v čase t.
  // Karty zobrazujú iba pomenované telesá — pole by z nich urobilo kašu.
  function buildCards(list) {
    cards.clear();
    const paneGeo = new THREE.PlaneGeometry(PANE, PANE);
    const frameGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(PANE, PANE));
    const paneMat = new THREE.MeshBasicMaterial({ color: 0x153956, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
    const frameMat = new THREE.LineBasicMaterial({ color: 0x70dffc, transparent: true, opacity: 0.4 });
    shared.push(paneGeo, frameGeo, paneMat, frameMat);
    const discGeo = list.map(b => new THREE.CircleGeometry(b.r, 24));
    const discMat = list.map(b => new THREE.MeshBasicMaterial({ color: b.color, transparent: true, opacity: 0.55, depthWrite: false }));
    shared.push(...discGeo, ...discMat);
    const N = 36;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1) * 0.9;
      const z = H * (t - 0.5);
      const group = new THREE.Group();
      group.position.z = z;
      group.add(new THREE.Mesh(paneGeo, paneMat));
      group.add(new THREE.LineSegments(frameGeo, frameMat));
      for (let j = 0; j < list.length; j++) {
        const p = bodyPos(list[j], t);
        const circle = new THREE.Mesh(discGeo[j], discMat[j]);
        circle.position.set(p.x, p.y, 0.03);
        group.add(circle);
      }
      group.userData.t = t;
      cards.add(group);
    }
  }

  function clearCards() {
    cards.clear();
    clearShared();
  }

  // ——— Čierna diera ako svetová čiara: zvislá trubica v osi bloku ———
  // V 2D vesmíre je diera kotúč v galaktickej rovine (žiadna guľa); jej
  // svetová čiara je statická, teda zvislý stĺp v osi bloku. Stĺp leží vo
  // vlastnej skupine mimo tubeGroup: buildTubes() volá tubeGroup.clear() pri
  // každej prestavbe a v tubeGroup by sa stĺp po prvej prestavbe stratil.
  // Žiarivý (emissive) a orezávaný tou istou clipping rovinou ako všetky
  // ostatné trubice — z každého uhla je center bloku jej stĺp.
  const bhGroup = new THREE.Group();
  block.add(bhGroup);
  const bhTube = new THREE.Mesh(
    extrudedWorldTube(u => ({ x: 0, y: 0, z: H * (u - 0.5) }), 2.2, 24, 8),
    new THREE.MeshStandardMaterial({
      color: 0x2a1206, roughness: 0.5, metalness: 0.1,
      emissive: 0xff7a1a, emissiveIntensity: 2.2,
      clippingPlanes: [cutPlane],
    }),
  );
  bhTube.frustumCulled = false;
  bhTube.visible = false;
  bhGroup.add(bhTube);
  // Rez stĺpom: prstenec, ktorý zhora necháva čierne horizonte a svieti ako
  // priesečník svetovej trubice s orezávacou rovinou.
  const bhCap = new THREE.Mesh(
    new THREE.RingGeometry(1.6, 2.3, 48),
    new THREE.MeshStandardMaterial({
      color: 0x000000, roughness: 0.6, side: THREE.DoubleSide,
      emissive: 0xff8a2a, emissiveIntensity: 1.2,
    }),
  );
  bhCap.visible = false;
  bhGroup.add(bhCap);

  // Orezávacia rovina: viditeľná zostáva geometria pod rezom; uzávery trubíc
  // ležia presne v rovine rezu (ten istý kruh ako v 2D reze a v PIP).
  function setRevealedTime(t) {
    t = THREE.MathUtils.clamp(t, 0, 1);
    const z = H * (t - 0.5);
    cutPlane.constant = z;
    for (let i = 0; i < tubes.length; i++) {
      tubes[i].visible = t > 0;
      const cap = caps[i];
      cap.visible = t > 0;
      const p = bodyPos(featuredCapBodies[i], t);
      cap.position.set(p.x, p.y, z + 0.002);
    }
    for (const m of fieldMeshes) m.visible = t > 0;
    if (fieldCapMesh) {
      fieldCapMesh.visible = t > 0;
      writeFieldCaps(t, z);
    }
    bhTube.visible = t > 0;
    bhCap.visible = t > 0;
    bhCap.position.set(0, 0, z + 0.004);
    sliceGroup.position.z = z;
    return z;
  }

  // PIP: 2D rez galaktickej roviny v čase t — čierna diera, body všetkých
  // hviezd poľa, dráhy pomenovaných sústáv a ich planéty.
  function drawPip(ctx, list, t) {
    const w = 620, c = w / 2, scale = 4.35;
    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = '#071323';
    ctx.fillRect(0, 0, w, w);
    // hviezdy poľa ako bodky
    for (const b of list) {
      if (!b.isField || !b.isStar) continue;
      const p = bodyPos(b, t);
      ctx.beginPath();
      ctx.arc(c + p.x * scale, c - p.y * scale, 1.5, 0, TWO);
      ctx.fillStyle = '#' + b.color.toString(16).padStart(6, '0');
      ctx.fill();
    }
    // galaktické dráhy pomenovaných sústáv
    ctx.strokeStyle = '#22405c';
    ctx.lineWidth = 1;
    const seen = new Set();
    for (const b of list) {
      if (!b.isStar || b.isField || seen.has(b.sys.gal.a)) continue;
      seen.add(b.sys.gal.a);
      ctx.beginPath();
      ctx.arc(c, c, b.sys.gal.a * scale, 0, TWO);
      ctx.stroke();
    }
    // čierna diera (priesečník jej svetovej trubice s rovinou rezu)
    ctx.strokeStyle = '#ff9a3c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(c, c, 2.2 * scale, 0, TWO);
    ctx.stroke();
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(c, c, 1.5 * scale, 0, TWO);
    ctx.fill();
    // telesá pomenovaných sústáv
    for (const b of list) {
      if (b.isField) continue;
      const p = bodyPos(b, t);
      if (!b.isStar) {
        ctx.strokeStyle = 'rgba(101,227,250,0.35)';
        ctx.lineWidth = 1;
        const path = orbitPath(b, t, pipPath);
        ctx.beginPath();
        for (let i = 0; i <= 96; i++) {
          const k = (i % 96) * 3;
          const x = c + path[k] * scale, y = c - path[k + 1] * scale;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(c + p.x * scale, c - p.y * scale, Math.max(1.6, b.r * scale * 0.8), 0, TWO);
      ctx.fillStyle = '#' + b.color.toString(16).padStart(6, '0');
      ctx.fill();
    }
    ctx.strokeStyle = '#64d9fb';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(26, 26, 568, 568);
  }

  return { block, tubeGroup, cards, sliceGroup, overlay, buildTubes, buildCards, clearCards, setRevealedTime, drawPip, cutPlane, getBodies: () => bodies };
}