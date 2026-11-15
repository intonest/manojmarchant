/* The watch as a real object: a case, crystal, crown and pushers, a caseback and a
   closed bracelet, lit by one environment. The dial and the caseback are the product
   photographs; the case, lugs, crown, pushers and three-row bracelet are built to the
   proportions of the side and back views. One instance, drawn on
   its own transparent canvas above the page. Units: the case radius is 1. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const GUN = new THREE.Color(0x41454b), GUN_HI = new THREE.Color(0x5a5f66);
const SILVER = new THREE.Color(0x7c8086), SILVER_HI = new THREE.Color(0x92979d);
// how the watch sits on his wrist in the photograph (band running up-left to down-right,
// the face turned a little away)
const DOCK = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.30, 0.52, 0.80, 'ZYX'));
const IDENT = new THREE.Quaternion();
const STEEL_D = new THREE.Color(0xb9bfc5), STEEL_L = new THREE.Color(0xd9dde0);
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

export function createWatch(canvas) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.85;
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(-2.5, 3.5, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xbfd4ff, 0.7); rim.position.set(4, 1, -3); scene.add(rim);

  const PERSP = 4200;
  const camera = new THREE.PerspectiveCamera(40, 1, 100, 12000);
  camera.position.z = PERSP;

  const clip = new THREE.Plane(new THREE.Vector3(0, 0, 1), 1e5);
  renderer.clippingPlanes = [clip];

  /* ── materials ─────────────────────────────────────────────────────── */
  const polished = new THREE.MeshStandardMaterial({ color: GUN_HI.clone(), metalness: 1, roughness: 0.2 });
  const brushed  = new THREE.MeshStandardMaterial({ color: GUN.clone(), metalness: 1, roughness: 0.42 });
  const metals = [[polished, GUN_HI, SILVER_HI], [brushed, GUN, SILVER]];

  const loader = new THREE.TextureLoader();
  const tex = (src) => { const t = loader.load(src); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const photoMat = (src, extra = {}) => {
    const map = tex(src);
    return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.62,
      metalness: 0.35, roughness: 0.42, transparent: true, ...extra });
  };

  const root = new THREE.Group(); scene.add(root);
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = root) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m;
  };

  /* ── case: caseback, polished mid-case, a stepped bezel ─────────────── */
  const prof = [[0, -0.30], [0.70, -0.30], [0.76, -0.25], [0.90, -0.22], [0.985, -0.12], [1.0, -0.02], [0.995, 0.06],
                [0.965, 0.075], [0.975, 0.09], [0.975, 0.165], [0.955, 0.19], [0.79, 0.19], [0.79, 0.12], [0, 0.12]]
    .map(p => new THREE.Vector2(p[0], p[1]));
  const body = add(new THREE.LatheGeometry(prof, 120), polished);
  body.rotation.x = Math.PI / 2;

  // the photographed face, split in two so it has real depth: the bezel ring slopes up
  // and out, the dial sits recessed beneath the crystal
  const FACE_R = 0.972, DIAL_R = 0.795, DIAL_Z = 0.135, BEZ_IN = 0.235, BEZ_OUT = 0.195;
  const ringGeo = () => {
    const g = new THREE.RingGeometry(DIAL_R - 0.004, FACE_R, 120, 6);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      pos.setZ(i, BEZ_IN + (BEZ_OUT - BEZ_IN) * (r - DIAL_R) / (FACE_R - DIAL_R));
    }
    g.computeVertexNormals(); return g;
  };
  const dialGeo = () => {
    const g = new THREE.CircleGeometry(DIAL_R, 96), uv = g.attributes.uv, k = DIAL_R / FACE_R;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * k, 0.5 + (uv.getY(i) - 0.5) * k);
    return g;
  };
  const mBlack = photoMat('assets/face_black.webp'), mColor = photoMat('assets/face_color.webp', { opacity: 0, emissiveIntensity: 0.5 });
  add(dialGeo(), mBlack, 0, 0, DIAL_Z); add(ringGeo(), mBlack);
  const faceColor = add(dialGeo(), mColor, 0, 0, DIAL_Z + 0.002); faceColor.renderOrder = 1;
  const ringColor = add(ringGeo(), mColor, 0, 0, 0.002); ringColor.renderOrder = 1;
  // the wall between dial and bezel
  const wall = add(new THREE.CylinderGeometry(DIAL_R, DIAL_R, BEZ_IN - DIAL_Z, 96, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x0c0d0f, metalness: 0.6, roughness: 0.5, side: THREE.BackSide }), 0, 0, (BEZ_IN + DIAL_Z) / 2);
  wall.rotation.x = Math.PI / 2;

  // caseback
  const backDark = add(new THREE.CircleGeometry(0.7, 72), photoMat('assets/back_dark.webp', { emissiveIntensity: 0.5, metalness: 0.6 }), 0, 0, -0.303);
  backDark.rotation.y = Math.PI;
  const backColor = add(new THREE.CircleGeometry(0.7, 72), photoMat('assets/back_color.webp', { opacity: 0, emissiveIntensity: 0.4 }), 0, 0, -0.305);
  backColor.rotation.y = Math.PI; backColor.renderOrder = 1;

  /* ── hands (live): steel swords with a white insert, as on the watch ─── */
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9bfc5, metalness: 0.9, roughness: 0.25 });
  const lume = new THREE.MeshStandardMaterial({ color: 0xf4f5f5, emissive: 0xffffff, emissiveIntensity: 0.6, metalness: 0, roughness: 0.5 });
  const secMat = new THREE.MeshStandardMaterial({ color: 0xcfd5d9, emissive: 0xffffff, emissiveIntensity: 0.35, metalness: 0.4, roughness: 0.3 });
  const TEAL = new THREE.Color(0x36bccb), SEC = new THREE.Color(0xcfd5d9);
  const blade = (len, wid, tail, tipAt, depth) => {
    const s = new THREE.Shape();
    s.moveTo(-wid * 0.4, -tail); s.lineTo(-wid / 2, len * tipAt); s.lineTo(0, len);
    s.lineTo(wid / 2, len * tipAt); s.lineTo(wid * 0.4, -tail); s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  };
  const sword = (len, wid, z) => {
    const g = new THREE.Group(); g.position.z = z; root.add(g);
    add(blade(len, wid, 0.1, 0.84, 0.012), steel, 0, 0, 0, g);
    const ins = add(blade(len * 0.7, wid * 0.46, -len * 0.26, 0.86, 0.004), lume, 0, len * 0.2, 0.012, g);
    return g;
  };
  const hHour = sword(0.4, 0.095, DIAL_Z + 0.03);
  const hMin  = sword(0.62, 0.078, DIAL_Z + 0.048);
  const hSec  = add(blade(0.66, 0.016, 0.2, 0.97, 0.008), secMat, 0, 0, DIAL_Z + 0.066);
  const hub = add(new THREE.CylinderGeometry(0.052, 0.052, 0.08, 24), steel, 0, 0, DIAL_Z + 0.045); hub.rotation.x = Math.PI / 2;
  // the three sub-dial hands; the one at nine reads the 24-hour time
  const sub = (x, y) => {
    const m = add(blade(0.125, 0.026, 0.03, 0.8, 0.006), steel, x, y, DIAL_Z + 0.012);
    const c = add(new THREE.CylinderGeometry(0.02, 0.02, 0.02, 12), steel, x, y, DIAL_Z + 0.016); c.rotation.x = Math.PI / 2;
    return m;
  };
  sub(0, 0.385); const h24 = sub(-0.385, 0); const hSmall = sub(0, -0.385);

  // crystal: almost invisible until a light slides across it
  add(new THREE.CircleGeometry(DIAL_R, 72),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, roughness: 0.03, metalness: 0, envMapIntensity: 2.2, depthWrite: false }),
    0, 0, BEZ_IN - 0.004).renderOrder = 3;

  /* ── crown, pushers, crown guards ──────────────────────────────────── */
  const stud = (ang, r, len, cap, flute) => {
    const g = new THREE.Group(); root.add(g);
    g.rotation.z = ang; g.position.z = -0.04;
    const stem = add(new THREE.CylinderGeometry(r * 0.7, r * 0.7, len, 20), polished, 0.98 + len / 2, 0, 0, g); stem.rotation.z = Math.PI / 2;
    const collar = add(new THREE.CylinderGeometry(r * 0.95, r * 0.95, 0.03, 24), polished, 0.99, 0, 0, g); collar.rotation.z = Math.PI / 2;
    const head = add(new THREE.CylinderGeometry(r, r, cap, flute || 28), polished, 0.98 + len + cap / 2, 0, 0, g); head.rotation.z = Math.PI / 2;
    head.material = flute ? brushed : polished;
  };
  stud(0, 0.125, 0.04, 0.15, 14);            // fluted crown at 3
  stud(0.55, 0.09, 0.08, 0.075);             // pusher at 2
  stud(-0.55, 0.09, 0.08, 0.075);            // pusher at 4
  [0.28, -0.28].forEach(a => {               // guards either side of the crown
    const g = add(new RoundedBoxGeometry(0.14, 0.16, 0.2, 2, 0.04), polished, Math.cos(a) * 1.01, Math.sin(a) * 1.01, -0.05);
    g.rotation.z = a;
  });

  /* ── lugs and the solid end links that meet the case ───────────────── */
  const BW = 1.24;                            // bracelet width, in case radii — as on the watch
  const CW = 0.6, SW = (BW - CW) / 2 - 0.012, SX = CW / 2 + 0.012 + SW / 2;
  [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([sx, sy]) => {
    const l = add(new RoundedBoxGeometry(0.26, 0.52, 0.3, 4, 0.09), polished, sx * (BW / 2 - 0.12), sy * 0.9, -0.1);
    l.rotation.x = -sy * 0.62; l.rotation.z = -sx * sy * 0.1;
  });
  [1, -1].forEach(sy => {
    const e = add(new RoundedBoxGeometry(CW + 0.16, 0.36, 0.2, 4, 0.07), brushed, 0, sy * 1.03, -0.16);
    e.rotation.x = -sy * 0.55;
  });

  /* ── bracelet: three-row links, the outer rows offset by half a link, pill-shaped in
        profile, running in a closed loop to a fold-over clasp at the back ───────────── */
  const AY = 1.72, AZ = 1.2, ZC = AZ + 0.16;
  const P = t => [AY * Math.sin(t), -ZC + AZ * Math.cos(t)];
  const T0 = 0.74, T1 = Math.PI * 2 - T0, STEPS = 800;
  const pts = []; let acc = 0;
  for (let i = 0; i <= STEPS; i++) {
    const t = T0 + (T1 - T0) * i / STEPS, p = P(t);
    if (i) acc += Math.hypot(p[0] - pts[i - 1].p[0], p[1] - pts[i - 1].p[1]);
    pts.push({ t, p, s: acc });
  }
  const at = s => {                           // point + frame at arc length s
    s = Math.min(acc, Math.max(0, s));
    let i = 1; while (i < STEPS && pts[i].s < s) i++;
    const a = pts[i - 1], b = pts[i], k = (s - a.s) / Math.max(1e-6, b.s - a.s);
    const t = a.t + (b.t - a.t) * k, p = P(t);
    return { y: p[0], z: p[1], ang: Math.atan2(-AZ * Math.sin(t), AY * Math.cos(t)) };
  };
  const N = Math.round(acc / 0.37), L = acc / N, TH = 0.17;
  const gC = new RoundedBoxGeometry(CW, L * 1.02, TH, 5, TH * 0.47);
  const gS = new RoundedBoxGeometry(SW, L * 1.02, TH * 0.94, 5, TH * 0.44);
  const place = (geo, mat, s, x, lift = 0) => {
    const f = at(s); const m = add(geo, mat, x, f.y, f.z); m.rotation.x = f.ang;
    if (lift) m.translateZ(lift);
    return m;
  };
  const mid = acc / 2, claspLen = 1.34;
  for (let i = 0; i < N; i++) {
    const s = (i + 0.5) * L, inClasp = Math.abs(s - mid) < claspLen / 2 - L * 0.4;
    if (!inClasp) place(gC, brushed, s, 0);
    const s2 = i * L + L;                     // outer rows sit half a link along
    if (i < N - 1 && Math.abs(s2 - mid) < claspLen / 2 - L * 0.4) continue;
    if (i < N - 1) { place(gS, brushed, s2, -SX); place(gS, brushed, s2, SX); }
  }
  place(gS, brushed, L * 0.12, -SX); place(gS, brushed, L * 0.12, SX);
  place(gS, brushed, acc - L * 0.12, -SX); place(gS, brushed, acc - L * 0.12, SX);
  // fold-over clasp: a long plate with a push button either side
  const cf = at(mid);
  const clasp = add(new RoundedBoxGeometry(BW, claspLen, 0.13, 4, 0.05), brushed, 0, cf.y, cf.z - 0.035);
  clasp.rotation.x = cf.ang;
  [-1, 1].forEach(sx => add(new RoundedBoxGeometry(0.06, 0.3, 0.09, 2, 0.025), polished, sx * (BW / 2 + 0.02), cf.y, cf.z - 0.03));
  const plate = (src, extra) => {
    const m = add(new THREE.PlaneGeometry(BW * 0.97, BW * 0.97 * 150 / 256), photoMat(src, { emissiveIntensity: 0.45, metalness: 0.6, ...extra }), 0, cf.y, cf.z - 0.103);
    m.rotation.y = Math.PI; return m;
  };
  plate('assets/clasp_dark.webp', {});
  const plateColor = plate('assets/clasp_color.webp', { opacity: 0 }); plateColor.position.z -= 0.002; plateColor.renderOrder = 1;

  /* ── per-frame ─────────────────────────────────────────────────────── */
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion();
  const IST = 5.5 * 3600e3;
  let W = 1, H = 1, shown = false;

  function resize() {
    W = innerWidth; H = innerHeight;
    renderer.setSize(W, H, false);
    camera.fov = 2 * Math.atan(H / 2 / PERSP) * 180 / Math.PI;
    camera.aspect = W / H; camera.updateProjectionMatrix();
  }
  resize();

  function hands() {
    const d = new Date(Date.now() + IST);
    const h = d.getUTCHours(), m = d.getUTCMinutes(), s = d.getUTCSeconds(), ms = d.getUTCMilliseconds();
    const p = Math.min(1, ms / 160);
    const tick = 1 - Math.pow(1 - p, 3) + Math.sin(Math.PI * p) * 0.06;     // quartz step
    const R = Math.PI / 180;
    hSec.rotation.z  = -((s - 1 + tick) * 6) * R;
    hMin.rotation.z  = -((m + s / 60) * 6) * R;
    hHour.rotation.z = -(((h % 12) + m / 60 + s / 3600) * 30) * R;
    h24.rotation.z = -((h + m / 60) * 15) * R;
    return { h, m, s, deg: { h: ((h % 12) + m / 60 + s / 3600) * 30, m: (m + s / 60) * 6, s: s * 6 } };
  }

  /** st: x,y (viewport px, case centre) · d (case diameter px) · dock 1→0 (wrist pose → free)
   *      spin (rad, about vertical) · tilt (rad) · hx,hy (hover lean, rad) · wrap 1→0 (only the
   *      part in front of the wrist is drawn) · mix (0 dark, 1 true colour) · glint 0..1 */
  function render(st) {
    if (!st) { if (shown) { renderer.clear(); canvas.style.visibility = 'hidden'; shown = false; } return null; }
    if (!shown) { canvas.style.visibility = 'visible'; shown = true; }
    const sc = st.d / 2;
    root.position.set(st.x - W / 2, H / 2 - st.y, 0);
    root.scale.setScalar(sc);
    qa.copy(IDENT).slerp(DOCK, st.dock);
    // off-centre on screen the camera would see it from the side; turn it to face the lens
    const free = 1 - st.dock;
    qb.setFromAxisAngle(Y, st.spin + st.hy - Math.atan2(root.position.x, PERSP) * free);
    qc.setFromAxisAngle(X, st.tilt + st.hx + Math.atan2(root.position.y, PERSP) * free);
    root.quaternion.copy(qc).multiply(qb).multiply(qa);
    clip.constant = sc * (1.15 + (1 - st.wrap) * 8);

    const mix = st.mix;
    metals.forEach(([m, a, b]) => m.color.copy(a).lerp(b, mix));
    steel.color.copy(STEEL_D).lerp(STEEL_L, mix);
    mColor.opacity = mix; backColor.material.opacity = mix; plateColor.material.opacity = mix;
    secMat.color.copy(SEC).lerp(TEAL, mix); secMat.emissive.copy(secMat.color);
    key.intensity = 1.6 + st.glint * 2.2;
    scene.environmentIntensity = 0.85 + st.glint * 0.5;
    const t = hands();
    renderer.render(scene, camera);
    return t;
  }

  return { render, resize, canvas, hands };
}
