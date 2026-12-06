// Vrstva scény: renderer, kamera, post-processing (bloom), galaktické častice,
// čierna diera (horizont + akrečný disk + fotónový prstenec), hviezdne pole.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TWO, GAL_V } from './physics.js';

export function createVisuals(stageEl) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070b17);
  scene.fog = new THREE.FogExp2(0x070b17, 0.0032);

  const camera = new THREE.PerspectiveCamera(43, innerWidth / innerHeight, 0.1, 12000);
  camera.position.set(0, -30, 135);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.localClippingEnabled = true;
  stageEl.appendChild(renderer.domElement);

  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.065;
  // Extremy zoomu: od kotúča planéty (0.8) po celú galaxiu s blokom (1500) —
  // ďalej by kamera vyšla z obalu hviezd poľa.
  orbit.minDistance = 0.8;
  orbit.maxDistance = 1500;
  orbit.enabled = false;

  scene.add(new THREE.AmbientLight(0xbfd4ff, 0.55));
  const rim = new THREE.DirectionalLight(0x9abfff, 0.9);
  rim.position.set(8, -10, 16);
  scene.add(rim);

  // Post-processing: bloom dá žiaru akrečnému disku, fotónovému prstencu a hviezdam.
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.45, 0.4, 0.35);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  let useBloom = false;   // defaultne vypnutá: žiara scénu zahmlieva namiesto toho, aby ju sprievádzala

  // ——— Čierna diera v galaktickom strede ———
  // 2D vesmír → diera je kotúč v galaktickej rovine (nie guľa): jej svetová
  // čiara je zvislý stĺp v bloku (block.js) a rez otvára jej okamihy.
  const blackHole = new THREE.Group();
  const horizon = new THREE.Mesh(
    new THREE.CircleGeometry(1.55, 64),
    new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, side: THREE.DoubleSide }),
  );
  blackHole.add(horizon);

  const diskUniforms = {
    uTime: { value: 0 },
    uWall: { value: 0 },
    uCamPhi: { value: 0 },
  };
  const disk = new THREE.Mesh(
    new THREE.RingGeometry(1.9, 4.6, 160, 6),
    new THREE.ShaderMaterial({
      uniforms: diskUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vP;
        void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime, uWall, uCamPhi;
        varying vec2 vP;
        void main(){
          float r = length(vP);
          float th = atan(vP.y, vP.x);
          // vnútornejšie časti sa točia rýchlejšie (Keplerovský swirl)
          float swirl = th + uTime * 2.6 / (0.4 + r * 0.35);
          float bands = 0.5 + 0.5 * sin(swirl * 3.0 + r * 1.8);
          float flick = 0.5 + 0.5 * sin(swirl * 7.0 - uWall * 0.7) * sin(r * 3.1 + uWall * 0.5);
          float dens = bands * 0.62 + flick * 0.38;
          float edge = smoothstep(1.9, 2.45, r) * (1.0 - smoothstep(3.3, 4.6, r));
          // dopplerovský beam: svetlejšia strana, ktorá sa k camera blíž
          float beam = 1.0 + 0.65 * sin(th - uCamPhi + 1.5708);
          vec3 col = mix(vec3(1.0, 0.9, 0.75), vec3(1.0, 0.55, 0.22), smoothstep(1.9, 3.0, r));
          col = mix(col, vec3(0.68, 0.22, 0.11), smoothstep(3.0, 4.6, r));
          float a = edge * dens * beam * 0.8;
          gl_FragColor = vec4(col * 1.15, a);
        }`,
    }),
  );
  blackHole.add(disk);

  const photonMat = () => new THREE.MeshBasicMaterial({
    color: 0xffd9a0, transparent: true, opacity: 0.9, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const photonRing = new THREE.Mesh(new THREE.RingGeometry(1.56, 1.72, 128), photonMat());
  blackHole.add(photonRing);
  scene.add(blackHole);

  // ——— Galaktické častice: diferenčný obeh priamo vo vertex shaderi ———
  // Plyn, nie hviezdy: hviezdy má pole s trubicami (physics.makeFieldStars),
  // takže prach je len slabá modrá hmla pre atmosféru.
  const GN = 5200;
  const gPos = new Float32Array(GN * 3); // placeholder, pozícia sa počíta v shaderi
  const gR = new Float32Array(GN), gTh = new Float32Array(GN), gZ = new Float32Array(GN);
  const gCol = new Float32Array(GN * 3), gSize = new Float32Array(GN);
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
  const warm = new THREE.Color(0xffd9a0), cool = new THREE.Color(0x9ec2ff);
  const tmp = new THREE.Color();
  for (let i = 0; i < GN; i++) {
    const r = 3.2 + Math.pow(Math.random(), 0.72) * 60.8;
    let th;
    if (Math.random() < 0.72) {
      const arm = (Math.random() * 3) | 0;
      th = arm * TWO / 3 + 2.2 * Math.log(r / 3.2) + gauss() * (0.5 + r * 0.014);
    } else {
      th = Math.random() * TWO;
    }
    gR[i] = r; gTh[i] = th; gZ[i] = gauss() * 0.9 * (1 + r * 0.02);
    tmp.copy(warm).lerp(cool, Math.min(1, r / 50) * (0.7 + Math.random() * 0.3));
    gCol[i * 3] = tmp.r; gCol[i * 3 + 1] = tmp.g; gCol[i * 3 + 2] = tmp.b;
    gSize[i] = 0.5 + Math.random() * 1.0;
  }
  const gGeo = new THREE.BufferGeometry();
  gGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
  gGeo.setAttribute('aR', new THREE.BufferAttribute(gR, 1));
  gGeo.setAttribute('aTh', new THREE.BufferAttribute(gTh, 1));
  gGeo.setAttribute('aZ', new THREE.BufferAttribute(gZ, 1));
  gGeo.setAttribute('aCol', new THREE.BufferAttribute(gCol, 3));
  gGeo.setAttribute('aSize', new THREE.BufferAttribute(gSize, 1));
  const gUniforms = { uTime: { value: 0 } };
  const galaxyMat = new THREE.ShaderMaterial({
    uniforms: gUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float aR, aTh, aZ, aSize;
      attribute vec3 aCol;
      uniform float uTime;
      varying vec3 vCol;
      varying float vA;
      void main(){
        float om = ${TWO.toFixed(6)} * ${GAL_V.toFixed(2)} / aR;   // plochá rotačná krivka
        float ang = aTh + om * uTime;
        vec4 mv = modelViewMatrix * vec4(aR * cos(ang), aR * sin(ang), aZ, 1.0);
        gl_PointSize = aSize * (260.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
        vCol = aCol;
        // jadro nesytiť: slabšia priepustnosť blízko čiernej diery
        vA = (0.25 + 0.75 * smoothstep(3.0, 7.0, aR)) * (1.0 - smoothstep(48.0, 64.0, aR))
           * (0.15 + 0.85 * smoothstep(3.2, 10.0, aR)) * 0.22;
      }`,
    fragmentShader: `
      varying vec3 vCol;
      varying float vA;
      void main(){
        float m = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vCol * m, m * vA);
      }`,
  });
  const galaxy = new THREE.Points(gGeo, galaxyMat);
  galaxy.frustumCulled = false;
  scene.add(galaxy);

  // ——— Hviezdne pozadie ———
  const SN = 2600;
  const sp = new Float32Array(SN * 3);
  for (let i = 0; i < SN; i++) {
    const r = 3000 + Math.random() * 2000;
    const u = Math.random() * TWO, v = Math.acos(2 * Math.random() - 1);
    sp[i * 3] = r * Math.sin(v) * Math.cos(u);
    sp[i * 3 + 1] = r * Math.sin(v) * Math.sin(u);
    sp[i * 3 + 2] = r * Math.cos(v);
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const starfield = new THREE.Points(sGeo, new THREE.PointsMaterial({
    color: 0x8fa8c8, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.8, fog: false,
  }));
  scene.add(starfield);

  // ——— Pomocné textúry: glow sprite a menovky ———
  function makeGlowTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.25, 'rgba(255,220,160,0.55)');
    grad.addColorStop(0.6, 'rgba(255,160,80,0.16)');
    grad.addColorStop(1, 'rgba(255,140,60,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const glowTex = makeGlowTexture();
  function makeGlowSprite(color, scale) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    s.scale.setScalar(scale);
    return s;
  }
  function makeLabelSprite(text, color) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.font = '600 30px Inter, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,0.9)';
    g.shadowBlur = 8;
    g.fillStyle = '#' + color.toString(16).padStart(6, '0');
    g.fillText(text, 128, 32);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
    s.scale.set(4.4, 1.1, 1);
    return s;
  }

  function setBloom(on) { useBloom = on; }

  function render(t, wall) {
    gUniforms.uTime.value = t;
    diskUniforms.uTime.value = t * 6;
    diskUniforms.uWall.value = wall;
    diskUniforms.uCamPhi.value = Math.atan2(camera.position.y, camera.position.x);
    // Hmla prispôsobená vzdialenosti: pri zomknutí na planétu hustá, pri
    // monumentálnom záberi na celú galaxiu tak riedka, že nič nezahmlí.
    const d = camera.position.distanceTo(orbit.target);
    // Hmla: pri zomknutí hustá atmosféra, pri monumentálnej veži tak riedka,
    // že ju neochudí (kubus distance — inak by diaľkový záber topil hmla).
    scene.fog.density = 0.0032 * Math.min(1, Math.pow(220 / Math.max(d, 1), 3));
    if (useBloom) composer.render();
    else renderer.render(scene, camera);
  }

  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
  }

  return { scene, camera, renderer, orbit, render, resize, setBloom, makeGlowSprite, makeLabelSprite, makeGlowTexture, bloomPass, blackHole };
}