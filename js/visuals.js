// Vrstva scény: renderer, kamera, post-processing (bloom),
// čierna diera (horizont + akrečný disk + fotónový prstenec).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export function createVisuals(stageEl) {
  const scene = new THREE.Scene();
  // Pozadie je čierne a prázdne: vesmír je dvojrozmerný, takže hviezdna
  // obálka ani hmla by navodili dojem, že v trojrozmernom priestore leží.
  scene.background = new THREE.Color(0x000000);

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
    diskUniforms.uTime.value = t * 6;
    diskUniforms.uWall.value = wall;
    diskUniforms.uCamPhi.value = Math.atan2(camera.position.y, camera.position.x);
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