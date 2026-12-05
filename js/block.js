// Blokový vesmír: svetové trubice (časová extrúzia), karty snímok, orezávacia
// rovina s 2D rezom a PIP náhľad galaktickej roviny.

import * as THREE from 'three';
import { TWO, H, PANE, bodyPos, orbitPath } from './physics.js';

const STEPS = 700;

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

  const tubes = [], caps = [];
  let shared = [];
  let bodies = [];
  const pipPath = new Float32Array(96 * 3);

  function clearShared() { for (const o of shared) o.dispose(); shared = []; }

  // Svetová trubica = časová extrúzia priestorového kotúča. Poloha v čase t už
  // zahŕňa galaktický obeh, takže trubica sústavy je skrutka okolo čiernej diery.
  function extrudedWorldTube(sample, radius, segments) {
    const rows = STEPS + 1, cols = segments + 1;
    const position = new Float32Array(rows * cols * 3);
    const normal = new Float32Array(rows * cols * 3);
    const nx = new Float32Array(cols), ny = new Float32Array(cols);
    for (let a = 0; a < cols; a++) { const th = a / segments * TWO; nx[a] = Math.cos(th); ny[a] = Math.sin(th); }
    for (let s = 0; s < rows; s++) {
      const c = sample(s / STEPS);
      for (let a = 0; a < cols; a++) {
        const o = (s * cols + a) * 3;
        position[o] = c.x + radius * nx[a];
        position[o + 1] = c.y + radius * ny[a];
        position[o + 2] = c.z;
        normal[o] = nx[a];
        normal[o + 1] = ny[a];
      }
    }
    const index = rows * cols > 65535 ? new Uint32Array(STEPS * segments * 6) : new Uint16Array(STEPS * segments * 6);
    let k = 0;
    for (let s = 0; s < STEPS; s++) for (let a = 0; a < segments; a++) {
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

  function buildTubes(list) {
    bodies = list;
    for (const mesh of [...tubes, ...caps]) { mesh.geometry.dispose(); mesh.material.dispose(); }
    tubes.length = 0; caps.length = 0;
    tubeGroup.clear();
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const geometry = extrudedWorldTube(t => {
        const p = bodyPos(b, t);
        return { x: p.x, y: p.y, z: H * (t - 0.5) };
      }, b.r, b.isStar ? 24 : 12);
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
    }
  }

  // Karty: každý snímok je celý dvojrozmerný vesmír (galaktická rovina) v čase t.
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
      const p = bodyPos(bodies[i], t);
      cap.position.set(p.x, p.y, z + 0.002);
    }
    sliceGroup.position.z = z;
    return z;
  }

  // PIP: 2D rez galaktickej roviny v čase t — čierna diera, galaktické dráhy,
  // sústavy a ich planéty.
  function drawPip(ctx, list, t) {
    const w = 620, c = w / 2, scale = 7.1;
    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = '#071323';
    ctx.fillRect(0, 0, w, w);
    // galaktické dráhy sústavy
    ctx.strokeStyle = '#22405c';
    ctx.lineWidth = 1;
    const seen = new Set();
    for (const b of list) {
      if (!b.isStar || seen.has(b.sys.gal.a)) continue;
      seen.add(b.sys.gal.a);
      ctx.beginPath();
      ctx.arc(c, c, b.sys.gal.a * scale, 0, TWO);
      ctx.stroke();
    }
    // čierna diera
    ctx.strokeStyle = '#ff9a3c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(c, c, 1.7 * scale, 0, TWO);
    ctx.stroke();
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(c, c, 1.5 * scale, 0, TWO);
    ctx.fill();
    // telesá
    for (const b of list) {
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
      ctx.arc(c + p.x * scale, c - p.y * scale, Math.max(1.4, b.r * scale * 0.8), 0, TWO);
      ctx.fillStyle = '#' + b.color.toString(16).padStart(6, '0');
      ctx.fill();
    }
    ctx.strokeStyle = '#64d9fb';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(26, 26, 568, 568);
  }

  return { block, tubeGroup, cards, sliceGroup, overlay, buildTubes, buildCards, clearCards, setRevealedTime, drawPip, cutPlane, getBodies: () => bodies };
}