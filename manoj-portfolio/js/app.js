import * as THREE from 'three';
import { SIG } from './signature.js';
import { createWatch } from './watch3d.js';

const { gsap } = window;
gsap.registerPlugin(window.ScrollTrigger);
const ST = window.ScrollTrigger;

const q  = (s, r = document) => r.querySelector(s);
const qa = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp  = (a, b, t) => a + (b - a) * t;
/** 0..1 as x moves from a to b, with soft shoulders */
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const inOut = gsap.parseEase('power2.inOut');
const glide = gsap.parseEase('sine.inOut');   // gentler peak speed for the flight

const isTouch = matchMedia('(hover: none)').matches;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (isTouch) document.documentElement.classList.add('touch');

/* pointer, smoothed once per frame and shared by everything */
const P = { x: innerWidth / 2, y: innerHeight / 2, nx: 0, ny: 0, sx: 0, sy: 0 };
addEventListener('pointermove', e => {
  P.x = e.clientX; P.y = e.clientY;
  P.nx = (e.clientX / innerWidth) * 2 - 1;
  P.ny = -((e.clientY / innerHeight) * 2 - 1);
}, { passive: true });

/* ══════════════════════════════════════════════════════════════════════
   Timing of the hero → Ikigai journey. H = viewport height of page scroll,
   p = progress through the Ikigai section's pinned scroll.
   ══════════════════════════════════════════════════════════════════════ */
const T = {
  swap:     0.015,          // H — the watch on his wrist hands over to the flying one
  dustOut:  [0.30, 0.95],   // H — particles live only in the hero
  cards:    0.05,           // p — the title has already settled when the section pins
  cardDur:  0.22,           // p — each card's rise
  cardGap:  0.17,           // p — stagger between cards
};
// the product watch's pivot (the hands' centre) and case diameter, as fractions of its
// image; position, scale and the 3D turn are all taken about this point
const CASE = { x: 0.4594, y: 0.4824, d: 0.83 };

/* ══════════════════════════════════════════════════════════════════════
   1 · signature — drawn in pen order on load, then perfectly still
   ══════════════════════════════════════════════════════════════════════ */
function buildSignature() {
  const NS = 'http://www.w3.org/2000/svg';
  const strokes = SIG.strokes.map(d => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    q('#sig-strokes').appendChild(p);
    const len = Math.max(p.getTotalLength(), 1);
    p.style.setProperty('--len', len);
    return { el: p, len };
  });
  return { strokes, total: strokes.reduce((a, x) => a + x.len, 0) };
}

function writeSignature({ strokes, total }, duration = 2.4) {
  const tl = gsap.timeline();
  let at = 0;
  strokes.forEach(s => {
    const share = Math.max((s.len / total) * duration, 0.12);
    tl.to(s.el, { strokeDashoffset: 0, duration: share, ease: 'power1.inOut' }, at);
    at += share * 0.9;
  });
  return tl;
}

/** Fit the signature into the free space above the headline: below the header,
 *  between the quote and the button, never touching "Meet Manoj!". */
function layoutSig() {
  const sig = q('#sig'), W = innerWidth, H = innerHeight;
  const AR = SIG.w / SIG.h;
  const quote = q('.hero-quote'), exp = q('.explore'), type = q('.hero-type');
  const markB = q('#top .mark').getBoundingClientRect().bottom + scrollY;
  const wide = W > 1024;
  // layout boxes (offset*, so in-flight animations don't skew the measurement)
  // the quote's italic overhangs its box a little; measure the text's own extent
  const qText = quote.querySelector('p');
  const qR = quote.offsetLeft + Math.max(quote.offsetWidth, qText.scrollWidth) + 8;
  const qB = quote.offsetTop + quote.offsetHeight;
  const eL = exp.offsetLeft, eB = exp.offsetTop + exp.offsetHeight;
  const bandTop = wide ? markB + H * 0.03 : Math.max(qB, eB) + 14;
  const bandBot = type.offsetTop - H * 0.035;
  const bandH = Math.max(60, bandBot - bandTop);
  // the signature is centred on the page, so it must clear whichever of the quote
  // (left) or the button (right) comes nearer to the centre
  const maxW = wide ? 2 * Math.min(W / 2 - qR - 32, eL - 32 - W / 2) : W * 0.92;
  const w = Math.max(160, Math.min(bandH * AR, maxW, 1180));
  const h = w / AR;
  sig.style.width = w.toFixed(1) + 'px';
  sig.style.top = (bandTop + (bandH - h) / 2).toFixed(1) + 'px';
}

/* ══════════════════════════════════════════════════════════════════════
   2 · dust — hero only
   ══════════════════════════════════════════════════════════════════════ */
const GL = { ok: false, hidden: false };

function initGL() {
  const canvas = q('#gl');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { canvas.style.display = 'none'; return false; }

  const DPR = Math.min(devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(DPR);
  renderer.setSize(innerWidth, innerHeight, false);

  const scene = new THREE.Scene();
  const PERSP = 1100;
  const camera = new THREE.PerspectiveCamera(
    2 * Math.atan(innerHeight / 2 / PERSP) * (180 / Math.PI), innerWidth / innerHeight, 1, 6000);
  camera.position.z = PERSP;

  const COUNT = isTouch ? 2600 : 7200;
  const pos = new Float32Array(COUNT * 3), siz = new Float32Array(COUNT),
        pha = new Float32Array(COUNT), spd = new Float32Array(COUNT), bri = new Float32Array(COUNT);
  const SX = innerWidth * 1.9, SY = innerHeight * 2.3;
  for (let i = 0; i < COUNT; i++) {
    const rx = (Math.random() + Math.random() + Math.random()) / 3 - 0.5;
    const ry = (Math.random() + Math.random() + Math.random()) / 3 - 0.5;
    pos[i * 3] = rx * SX; pos[i * 3 + 1] = ry * SY; pos[i * 3 + 2] = -1500 + Math.random() * 1900;
    const big = Math.random() > 0.955;
    siz[i] = big ? 4.5 + Math.random() * 7 : 0.7 + Math.random() * 1.9;
    pha[i] = Math.random() * Math.PI * 2;
    spd[i] = 0.12 + Math.random() * 0.5;
    bri[i] = big ? 0.1 + Math.random() * 0.14 : 0.22 + Math.random() * 0.68;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize',  new THREE.BufferAttribute(siz, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(pha, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(spd, 1));
  geo.setAttribute('aBri',   new THREE.BufferAttribute(bri, 1));

  const U = {
    uTime: { value: 0 }, uMouse: { value: new THREE.Vector2() }, uAspect: { value: innerWidth / innerHeight },
    uScroll: { value: 0 }, uDpr: { value: DPR }, uBurst: { value: 0 }, uVis: { value: 1 }
  };
  const dust = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute float aSize, aPhase, aSpeed, aBri;
      uniform float uTime, uScroll, uDpr, uBurst, uAspect;
      uniform vec2 uMouse;
      varying float vBri;
      void main(){
        vec3 p = position;
        float t = uTime * aSpeed;
        p.x += sin(t + aPhase) * 22.0;
        p.y += cos(t * 0.77 + aPhase * 1.3) * 17.0;
        p.z += sin(t * 0.4 + aPhase) * 30.0;
        float depth = (p.z + 1500.0) / 1900.0;
        p.y += uScroll * mix(0.05, 0.42, depth);
        float H = ${(innerHeight * 2.3).toFixed(1)};
        p.y = mod(p.y + H * 0.5, H) - H * 0.5;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vec4 clip = projectionMatrix * mv;
        vec2 ndc = clip.xy / clip.w;
        vec2 d = (ndc - uMouse) * vec2(uAspect, 1.0);
        float f = smoothstep(0.42, 0.0, length(d)) * (0.07 + uBurst * 0.1) * mix(0.35, 1.0, depth);
        ndc += normalize(d + 1e-5) * f;
        clip.xy = ndc * clip.w;
        gl_Position = clip;
        gl_PointSize = aSize * uDpr * (900.0 / max(-mv.z, 1.0));
        vBri = aBri * smoothstep(0.0, 0.25, depth);
      }`,
    fragmentShader: /* glsl */`
      uniform float uVis;
      varying float vBri;
      void main(){
        float r = length(gl_PointCoord - 0.5);
        if (r > 0.5) discard;
        float a = smoothstep(0.5, 0.02, r);
        gl_FragColor = vec4(vec3(1.0), a * a * vBri * uVis);
      }`
  }));
  dust.frustumCulled = false;
  scene.add(dust);

  Object.assign(GL, { ok: true, renderer, scene, camera, U, PERSP, canvas });
  return true;
}

function resizeGL() {
  if (!GL.ok) return;
  GL.renderer.setSize(innerWidth, innerHeight, false);
  GL.camera.fov = 2 * Math.atan(innerHeight / 2 / GL.PERSP) * (180 / Math.PI);
  GL.camera.aspect = innerWidth / innerHeight;
  GL.camera.updateProjectionMatrix();
  GL.U.uAspect.value = innerWidth / innerHeight;
}

function renderGL(dt, s) {
  if (!GL.ok) return;
  const H = innerHeight;
  const vis = 1 - smooth(T.dustOut[0] * H, T.dustOut[1] * H, s);
  if (vis <= 0.001) {
    // past the hero: stop drawing entirely, no GPU work at all
    if (!GL.hidden) { GL.renderer.clear(); GL.canvas.style.visibility = 'hidden'; GL.hidden = true; }
    return;
  }
  if (GL.hidden) { GL.canvas.style.visibility = 'visible'; GL.hidden = false; }
  const U = GL.U;
  U.uTime.value += dt;
  U.uVis.value = vis;
  U.uScroll.value = s;
  U.uMouse.value.set(P.sx, P.sy);
  U.uBurst.value = lerp(U.uBurst.value, 0, 0.05);
  GL.renderer.render(GL.scene, GL.camera);
}

/* ══════════════════════════════════════════════════════════════════════
   3 · hero — 3D headline, colour-reveal photograph, still signature
   ══════════════════════════════════════════════════════════════════════ */
const Hero = {
  photo: q('.photo'), col: q('.ph-col'), wrist: q('#wrist'), h1: q('.hero-type h1'),
  intro: { photo: 0 },
  time: 0, scrolled: false,
  // pointer-on-photo state: colour radius, tilt
  r: 0, rT: 0, tx: 0, ty: 0, cx: 0, cy: 0, bare: -1
};

function photoHover() {
  const el = Hero.photo;
  const aim = e => {
    const b = el.getBoundingClientRect();
    const mx = ((e.clientX - b.left) / b.width) * 100, my = ((e.clientY - b.top) / b.height) * 100;
    Hero.col.style.setProperty('--mx', mx.toFixed(2) + '%');
    Hero.col.style.setProperty('--my', my.toFixed(2) + '%');
    return [mx, my];
  };
  const size = () => Math.max(190, el.offsetWidth * 0.42);
  if (isTouch) {
    let t;
    el.addEventListener('pointerdown', e => {
      aim(e); Hero.rT = size();
      clearTimeout(t); t = setTimeout(() => { Hero.rT = 0; }, 1800);
    });
    return;
  }
  el.addEventListener('pointerenter', e => { aim(e); Hero.rT = size(); });
  el.addEventListener('pointerleave', () => { Hero.rT = 0; Hero.tx = 0; Hero.ty = 0; });
  el.addEventListener('pointermove', e => {
    const [mx, my] = aim(e);
    Hero.tx = (mx - 50) / 50; Hero.ty = (my - 50) / 50;
  });
}

function updateHero(s, dt) {
  const H = innerHeight;
  Hero.time += dt;

  /* the photograph: full size, full opacity; it simply scrolls away with the page.
     Hover effects settle to rest as soon as scrolling starts, so the hand-over of the
     watch happens on an untilted photo. */
  const calm = 1 - smooth(0, 0.012 * H, s);
  Hero.r  = lerp(Hero.r,  Hero.rT * calm, 0.1);
  Hero.cx = lerp(Hero.cx, Hero.tx * calm, 0.08);
  Hero.cy = lerp(Hero.cy, Hero.ty * calm, 0.08);
  Hero.photo.style.opacity = Hero.intro.photo.toFixed(3);
  Hero.photo.style.transform =
    `translateX(-50%) rotateY(${(Hero.cx * 5).toFixed(3)}deg) rotateX(${(-Hero.cy * 3.5).toFixed(3)}deg)`;
  Hero.col.style.setProperty('--r', Hero.r.toFixed(1) + 'px');


  /* "Meet Manoj!" in 3D: the word turns toward the pointer and its letters, each at
     its own depth, separate in parallax; the shadow moves opposite to the turn */
  const t = Hero.time;
  const tx = isTouch ? Math.sin(t * 0.42) * 0.55 : P.sx;
  const ty = isTouch ? Math.cos(t * 0.33) * 0.45 : P.sy;
  Hero.h1.style.transform = `rotateX(${(ty * 10).toFixed(3)}deg) rotateY(${(tx * 16).toFixed(3)}deg)`;
  Hero.h1.style.setProperty('--tsx', (-tx * 18).toFixed(1) + 'px');
  Hero.h1.style.setProperty('--tsy', (18 + ty * 12).toFixed(1) + 'px');

  const sc = s > H * 0.4;
  if (sc !== Hero.scrolled) { Hero.scrolled = sc; document.body.classList.toggle('scrolled', sc); }
}

/* ══════════════════════════════════════════════════════════════════════
   4 · the watch — ONE element, one continuous path, a pure function of scroll
      at rest : the photograph shows its own watch
      lift    : at the first touch of scroll the identical watch cut from the photo
                takes its place (and the wrist underneath is revealed); it lifts,
                makes one full smooth turn as it travels, turns from silver to black
      landed  : beside the title, arriving as the title settles; leaves with the section
   ══════════════════════════════════════════════════════════════════════ */
const Watch = {
  el: q('#watch'), stage: q('.ik-stage'), clock: q('#w-clock'), lastSec: -1, gl: null,
  mix: 0, mixT: 0, hrx: 0, hry: 0, trx: 0, try: 0,
  landed: false, lockAt: -10, prevS: 0
};
const M = {};        // layout measurements, refreshed with ScrollTrigger

function measure() {
  const H = innerHeight, W = innerWidth;
  const ik = q('#ikigai'), stage = Watch.stage;
  const top = ik.getBoundingClientRect().top + scrollY;
  M.W = W; M.H = H;
  M.SH = stage.clientHeight;               // 100svh — can differ from innerHeight on phones
  M.pinStart = top;
  M.pinEnd = top + ik.offsetHeight - H;
  M.span = Math.max(1, M.pinEnd - M.pinStart);

  const g = stage.getBoundingClientRect();
  const sr = q('#watch-slot').getBoundingClientRect();
  // the watch is positioned by its case centre
  M.slot = {
    x: sr.left - g.left + sr.width * CASE.x, y: sr.top - g.top + sr.height * CASE.y,
    w: sr.width, h: sr.height, left: sr.left - g.left
  };
  const hr = q('.ik-head').getBoundingClientRect();
  M.head = { x: hr.left - g.left, y: hr.top - g.top, w: hr.width, h: hr.height };

  M.swap = T.swap * H;
  M.land = M.pinStart;                     // the title settles exactly as the section pins
  M.titleIn = M.pinStart + M.head.y - H;   // where the title would enter at the bottom
  M.narrow = W <= 900;
  layoutCards();
  layoutSig();
}

function wristNow() {
  const r = Hero.wrist.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width / CASE.d };
}

function setClass(name, on) { Watch.el.classList.toggle(name, on); }
const sineIO = t => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));

function updateWatch(s) {
  const H = innerHeight, W = innerWidth;
  const el = Watch.el, now = performance.now() / 1000;
  let x, y, w, op = 1, live = false, cap = false;
  const st = { dock: 0, spin: 0, tilt: 0, hx: 0, hy: 0, wrap: 0, mix: 0, glint: 0 };

  Watch.mix = lerp(Watch.mix, Watch.mixT, 0.08);
  Watch.hrx = lerp(Watch.hrx, Watch.trx, 0.09);
  Watch.hry = lerp(Watch.hry, Watch.try, 0.09);

  if (s < M.swap) {
    /* ── on the wrist: the photograph's own watch shows. With the first touch of
       scroll the 3D watch fades in exactly over it, in the same pose and colour. */
    const a = wristNow();
    x = a.x; y = a.y; w = a.w;
    op = s <= 0.5 ? 0 : smooth(0, M.swap * 0.9, s) * Hero.intro.photo;
    st.dock = 1; st.wrap = 1;
  } else if (s < M.land) {
    /* ── flight: it lifts toward you off the wrist, straightens, and makes ONE slow
       turn about its vertical axis — face, side, back, side, face — spread over the
       whole journey, arriving square-on exactly as the title settles. */
    const t = (s - M.swap) / (M.land - M.swap);
    const e = glide(t);
    const a = wristNow();
    const L = M.slot;
    const P1 = { x: a.x + W * (M.narrow ? -0.02 : 0.04), y: a.y - H * 0.30 };
    const P2 = { x: L.x + (M.narrow ? 0 : W * 0.06), y: L.y - H * (M.narrow ? 0.06 : 0.22) };
    const fast = 1 - Math.pow(1 - e, 1.7);
    const ex = M.narrow ? e : fast, ey = M.narrow ? fast : e;
    const bz = (k, p0, p1, p2, p3) => { const u = 1 - k; return u*u*u*p0 + 3*u*u*k*p1 + 3*u*k*k*p2 + k*k*k*p3; };
    x = bz(ex, a.x, P1.x, P2.x, L.x);
    y = bz(ey, a.y, P1.y, P2.y, L.y);
    const g = 1 - Math.pow(1 - t, 2.2);
    w = a.w * Math.pow(L.w / a.w, g) * (1 + 0.07 * Math.sin(Math.PI * t));
    st.dock = 1 - smooth(0, 0.2, t);
    st.wrap = 1 - smooth(0, 0.1, t);
    const f = sineIO((t - 0.05) / 0.9);
    st.spin = Math.PI * 2 * f;
    st.tilt = 0.2 * Math.sin(Math.PI * f);
    op = Hero.intro.photo;
  } else {
    /* ── landed: follows its slot, so it leaves with the section ─────────── */
    const g = Watch.stage.getBoundingClientRect();
    x = g.left + M.slot.x; y = g.top + M.slot.y; w = M.slot.w;
    st.hy = Watch.hry; st.hx = Watch.hrx; st.mix = Watch.mix;
    const pinned = s <= M.pinEnd + 1;
    live = pinned; cap = pinned;
    if (y + M.slot.h < -40) op = 0;                    // gone above the fold
  }

  /* the lock: as it reaches its place it presses in a hair and a light crosses it */
  const landed = s >= M.land;
  if (landed && !Watch.landed && Watch.prevS < s) Watch.lockAt = now;
  Watch.landed = landed; Watch.prevS = s;
  const tau = now - Watch.lockAt;
  if (landed && tau < 1.6) {
    w *= 1 - 0.035 * Math.exp(-5.5 * tau) * Math.sin(13 * tau);
    st.glint = Math.sin(Math.PI * clamp(tau / 0.9, 0, 1));
    st.hy += 0.05 * Math.exp(-4 * tau) * Math.sin(9 * tau);
  }

  const visible = op > 0.002;
  setClass('on', visible);
  setClass('live', visible && live);
  setClass('show-cap', visible && cap && tau > 0.25);
  const bare = Watch.gl && s >= M.swap ? 1 : 0;
  if (bare !== Hero.bare) { Hero.bare = bare; Hero.photo.style.setProperty('--bare', bare); }
  if (!Watch.gl) return;
  if (!visible) { Watch.gl.render(null); return; }

  el.style.setProperty('--ww', w.toFixed(2) + 'px');
  el.style.transform =
    `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-${CASE.x * 100}%, -${CASE.y * 100}%)`;
  Watch.gl.canvas.style.opacity = op.toFixed(3);
  st.x = x; st.y = y; st.d = w * CASE.d;
  const tm = Watch.gl.render(st);
  if (tm && tm.s !== Watch.lastSec) {
    Watch.lastSec = tm.s;
    const z = n => String(n).padStart(2, '0');
    Watch.clock.textContent = `${z(tm.h)}:${z(tm.m)}:${z(tm.s)}`;
    Watch.el.dataset.deg = `${tm.deg.h.toFixed(2)},${tm.deg.m.toFixed(2)},${tm.deg.s}`;
  }
}

/* the title rides up with its section and eases to a stop exactly as the section
   pins: offset = (distance)·(u − E(u)) with E = power2.out, so it enters at the
   bottom, overtakes the scroll, decelerates and stops dead — then never moves */
function updateTitle(s) {
  const el = q('.ik-rise');
  const D = M.pinStart - M.titleIn;
  let off = 0, tilt = 22;
  if (s >= M.pinStart) { off = 0; tilt = 0; }
  else if (s > M.titleIn) {
    const u = (s - M.titleIn) / D;
    const E = 1 - (1 - u) * (1 - u);
    off = D * (u - E);
    tilt = 22 * (1 - E);
  }
  el.style.transform = `translate3d(0, ${off.toFixed(2)}px, 0) rotateX(${tilt.toFixed(3)}deg)`;
}

/* its true colour comes up under the pointer, and it leans a little toward it */
function watchHover() {
  const el = Watch.el;
  if (isTouch) {
    let t;
    el.addEventListener('pointerdown', () => {
      Watch.mixT = 1; clearTimeout(t); t = setTimeout(() => { Watch.mixT = 0; }, 2200);
    });
    return;
  }
  el.addEventListener('pointerenter', () => { Watch.mixT = 1; });
  el.addEventListener('pointerleave', () => { Watch.mixT = 0; Watch.trx = 0; Watch.try = 0; });
  el.addEventListener('pointermove', e => {
    const b = el.getBoundingClientRect();
    Watch.try = ((e.clientX - b.left) / b.width - 0.5) * 0.7;
    Watch.trx = ((e.clientY - b.top) / b.height - 0.5) * 0.45;
  });
}

/* ══════════════════════════════════════════════════════════════════════
   5 · Ikigai — the title rises and settles, then the cards rise from below
   ══════════════════════════════════════════════════════════════════════ */
const cards = qa('.card');
const RISE_TILT = [-10, 8, -7, 11];   // rotation while rising (from the reference)
const REST_TILT = [-2.2, 1.6, -1.2, 2.2];
const DRIFT_X   = [-34, 22, -18, 40];

function layoutCards() {
  const W = M.W, H = M.SH, head = M.head, slot = M.slot;
  const AR = 553 / 449;
  let cw, spots;

  if (!M.narrow) {
    // big cards, fanned across the whole title so it is hidden, stopping short of the
    // watch so the watch stays in view beside them
    const left  = W * 0.035;
    const right = slot.left - W * 0.015;
    const region = right - left;
    cw = Math.min(region / 3.0, (H * 0.64) / AR, W * 0.25);
    const ch = cw * AR;
    const step = (region - cw) / 3;
    const cy = head.y + head.h / 2;
    const top = clamp(cy - ch / 2, H * 0.06, H - ch - H * 0.05);
    const dy = [-0.022, 0.024, -0.010, 0.030];
    spots = [0, 1, 2, 3].map(i => ({ x: left + step * i, y: top + dy[i] * H }));
  } else {
    // 2 x 2, overlapping, covering the title and the rest of the screen below it
    const pad = Math.max(12, W * 0.035);
    const top = head.y - 6;
    cw = Math.min(W * 0.6, (H - top - 10) / (1.7 * AR));
    const ch = cw * AR;
    const xs = [pad, W - pad - cw];
    spots = [
      { x: xs[0], y: top },
      { x: xs[1], y: top + ch * 0.06 },
      { x: xs[0] + cw * 0.03, y: top + ch * 0.68 },
      { x: xs[1] - cw * 0.02, y: top + ch * 0.72 },
    ];
  }

  q('#cards').style.setProperty('--cw', cw.toFixed(1) + 'px');
  cards.forEach((c, i) => {
    c._to = { x: spots[i].x, y: spots[i].y, r: REST_TILT[i] };
    c.style.zIndex = 10 + i;
  });
}

function buildScroll() {
  /* the hero is not faded or shrunk: it simply scrolls away at full size */

  /* Ikigai: the cards, on one scrubbed timeline normalised so its time == progress */
  const ik = gsap.timeline({
    defaults: { immediateRender: true },
    scrollTrigger: {
      trigger: '#ikigai', start: 'top top', end: 'bottom bottom',
      scrub: true, invalidateOnRefresh: true
    }
  });

  // (the title's rise happens before the pin and is frame-driven: see updateTitle)

  // cards: each rises from below its landing spot, tilted, and settles into the fan
  cards.forEach((c, i) => {
    const at = T.cards + i * T.cardGap;
    ik.fromTo(c,
      {
        x: () => c._to.x + DRIFT_X[i],
        y: () => M.SH + 60,
        rotate: RISE_TILT[i], rotateX: 24, scale: 0.94
      },
      {
        x: () => c._to.x, y: () => c._to.y,
        rotate: () => c._to.r, rotateX: 0, scale: 1,
        ease: 'power3.out', duration: T.cardDur
      }, at);
  });

  // hold the finished composition for the rest of the section
  ik.to({}, { duration: 1 - ik.duration() }, ik.duration());

  buildWork(); buildJourney(); buildWords(); buildContact();
}

/* ══════════════════════════════════════════════════════════════════════
   5b · work — a coverflow: the panels stand in a row in depth, scroll brings
        each one forward to face you while its neighbours turn away
   ══════════════════════════════════════════════════════════════════════ */
const Work = { pos: 0, target: 0, els: [], active: -1, mx: 0, my: 0 };
function buildWork() {
  Work.els = qa('.cf');
  const n = Work.els.length;
  ST.create({
    trigger: '#work', start: 'top top', end: 'bottom bottom',
    onUpdate: st => { Work.target = st.progress * (n - 1); }
  });
  ST.create({ trigger: '#work', start: 'top bottom', end: 'bottom top', onToggle: st => { Work.live = st.isActive; } });
  Work.els.forEach(el => {
    el.addEventListener('pointermove', e => {
      const b = el.getBoundingClientRect();
      const px = (e.clientX - b.left) / b.width, py = (e.clientY - b.top) / b.height;
      el.style.setProperty('--gx', px * 100 + '%'); el.style.setProperty('--gy', py * 100 + '%');
    });
  });
}
function updateWork() {
  if (!Work.live) return;
  const n = Work.els.length, W = innerWidth;
  // ease toward the scroll position, with a pull toward whole panels so each one rests
  const snapped = Math.round(Work.target);
  const pull = Work.target + (snapped - Work.target) * 0.55;
  Work.pos = lerp(Work.pos, pull, 0.09);
  Work.mx = lerp(Work.mx, P.sx, 0.08); Work.my = lerp(Work.my, P.sy, 0.08);
  const pw = Work.els[0].offsetWidth;
  const near = pw * (W <= 900 ? 0.74 : 0.66), far = pw * 0.34;
  Work.els.forEach((el, i) => {
    const d = i - Work.pos, ad = Math.abs(d), sg = Math.sign(d);
    const k = Math.min(ad, 1), x = sg * (k * near + Math.max(ad - 1, 0) * far);
    const ry = -sg * k * 54 + (ad < 0.5 ? Work.mx * 7 : 0);
    const rx = ad < 0.5 ? Work.my * 5 : 0;
    const z = -k * 360 - Math.max(ad - 1, 0) * 220;
    el.style.transform = `translate3d(${x.toFixed(1)}px,0,${z.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg)`;
    el.style.zIndex = 100 - Math.round(ad * 10);
    el.style.opacity = clamp(1.9 - ad * 0.62, 0, 1).toFixed(3);
    el.firstElementChild.style.setProperty('--dim', (Math.min(ad, 1.6) * 0.46).toFixed(3));
    el.classList.toggle('is-on', ad < 0.5);
  });
  const act = clamp(Math.round(Work.pos), 0, n - 1);
  if (act !== Work.active) { Work.active = act; q('#wk-n').textContent = String(act + 1).padStart(2, '0'); }
  q('.wk-bar i').style.transform = `translateX(${(Work.pos / (n - 1) * 300).toFixed(1)}%)`;
}

/* ══════════════════════════════════════════════════════════════════════
   5c · journey — India laid flat like a map on a table; pins stand up out of
        it and the route is drawn as each chapter comes round
   ══════════════════════════════════════════════════════════════════════ */
const Journey = { step: -1, live: false, tx: 0, tz: 0 };
const J_PINS = [['p-che'], ['p-bal', 'p-blr'], ['p-che'], ['p-try']];
function buildJourney() {
  const stage = q('.jr-stage'), stops = qa('.jstop'), n = stops.length;
  const set = i => {
    if (i === Journey.step) return;
    Journey.step = i; stage.dataset.s = i;
    stops.forEach((s, k) => { s.classList.toggle('on', k === i); s.classList.toggle('past', k < i); });
    qa('.jpin').forEach(p => p.classList.toggle('on', J_PINS[i].some(c => p.classList.contains(c))));
    q('#j-n').textContent = String(i + 1).padStart(2, '0');
  };
  ST.create({
    trigger: '#journey', start: 'top 55%', end: 'bottom bottom',
    onUpdate: st => set(clamp(Math.floor(st.progress * n * 0.999), 0, n - 1)),
    onToggle: st => { Journey.live = st.isActive; }
  });
  // the table swings round a little as you travel through the chapters
  gsap.fromTo('.jm-plane', { '--sz': '10deg' }, { '--sz': '-10deg', ease: 'none',
    scrollTrigger: { trigger: '#journey', start: 'top top', end: 'bottom bottom', scrub: 0.6 } });
}
function updateJourney() {
  if (!Journey.live) return;
  Journey.tx = lerp(Journey.tx, P.sy * 5, 0.06); Journey.tz = lerp(Journey.tz, P.sx * 9, 0.06);
  const pl = q('.jm-plane');
  pl.style.setProperty('--tx', Journey.tx.toFixed(2) + 'deg');
  pl.style.setProperty('--tz', (Journey.tz + (parseFloat(pl.style.getPropertyValue('--sz')) || 0)).toFixed(2) + 'deg');
}

/* ══════════════════════════════════════════════════════════════════════
   5d · words — every word starts at its own depth, scattered through space,
        and they fall into one line of type as you arrive; two ribbons cross
   ══════════════════════════════════════════════════════════════════════ */
function buildWords() {
  const bq = q('blockquote.deep');
  const HOT = ['mind,', 'heart,', 'gives.'];
  bq.innerHTML = bq.textContent.trim().split(/\s+/).map(w => `<span class="wd${HOT.includes(w) ? ' hot' : ''}">${w}</span>`).join(' ');
  const wds = qa('.wd', bq);
  const rnd = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  gsap.fromTo(wds, {
    z: i => -900 + rnd(i, 1) * 1250, x: i => (rnd(i, 2) - 0.5) * 520, y: i => (rnd(i, 3) - 0.5) * 300,
    rotateY: i => (rnd(i, 4) - 0.5) * 80, opacity: 0
  }, {
    z: 0, x: 0, y: 0, rotateY: 0, opacity: 1, ease: 'power2.out', stagger: 0.03,
    scrollTrigger: { trigger: '#words', start: 'top 85%', end: 'top 12%', scrub: 0.6 }
  });
  gsap.fromTo('.r1 .mq-track', { xPercent: -30 }, { xPercent: 0, ease: 'none',
    scrollTrigger: { trigger: '.ribbons', start: 'top bottom', end: 'bottom top', scrub: 0.4 } });
  gsap.fromTo('.r2 .mq-track', { xPercent: 0 }, { xPercent: -30, ease: 'none',
    scrollTrigger: { trigger: '.ribbons', start: 'top bottom', end: 'bottom top', scrub: 0.4 } });
}

/* ══════════════════════════════════════════════════════════════════════
   5e · contact — a ring of type turning in space behind the headline
   ══════════════════════════════════════════════════════════════════════ */
function buildContact() {

  gsap.from(qa('#contact .huge .ch'), {
    rotateX: -92, yPercent: 40, opacity: 0, duration: 1.1, stagger: 0.03, ease: 'power3.out',
    scrollTrigger: { trigger: '#contact', start: 'top 68%' }
  });
  gsap.from('.c-links a', {
    y: 40, opacity: 0, rotateX: -30, duration: .9, stagger: .08, ease: 'power3.out',
    scrollTrigger: { trigger: '.c-links', start: 'top 88%' }
  });
}

/* ══════════════════════════════════════════════════════════════════════
   6 · small pieces
   ══════════════════════════════════════════════════════════════════════ */
function splitChars(el) {
  el.innerHTML = el.innerHTML.split('<br>').map(line =>
    [...line].map(c => c === ' ' ? '<span class="ch">&nbsp;</span>' : `<span class="ch">${c}</span>`).join('')
  ).join('<br>');
  return qa('.ch', el);
}
function splitLines(el) {
  el.innerHTML = el.innerHTML.split('<br>').map(l => `<span class="ln"><span>${l.trim()}</span></span>`).join('');
}

function tiltCards() {
  if (isTouch) return;
  qa('.tilt').forEach(card => {
    const inner = q('.tilt-in', card), glare = q('.glare', card);
    let raf = null, tx = 0, ty = 0, cx = 0, cy = 0;
    const run = () => {
      cx = lerp(cx, tx, 0.12); cy = lerp(cy, ty, 0.12);
      inner.style.transform = `rotateX(${cx}deg) rotateY(${cy}deg) translateZ(0)`;
      raf = (Math.abs(cx - tx) > 0.01 || Math.abs(cy - ty) > 0.01) ? requestAnimationFrame(run) : null;
    };
    card.addEventListener('pointermove', e => {
      const b = card.getBoundingClientRect();
      const px = (e.clientX - b.left) / b.width, py = (e.clientY - b.top) / b.height;
      tx = (py - 0.5) * -11; ty = (px - 0.5) * 14;
      glare.style.setProperty('--gx', px * 100 + '%');
      glare.style.setProperty('--gy', py * 100 + '%');
      if (!raf) raf = requestAnimationFrame(run);
    });
    card.addEventListener('pointerleave', () => { tx = 0; ty = 0; if (!raf) raf = requestAnimationFrame(run); });
  });
}

function cursor() {
  if (isTouch) return;
  const dot = q('#cur-dot'), ring = q('#cur-ring'), label = q('#cur-label');
  let rx = P.x, ry = P.y, scale = 1, tScale = 1;
  qa('a, button, [data-cur], .tilt').forEach(el => {
    el.addEventListener('pointerenter', () => {
      tScale = 1.85;
      const t = el.dataset.cur;
      if (t) { label.textContent = t; gsap.to(label, { opacity: 1, duration: .25 }); }
    });
    el.addEventListener('pointerleave', () => { tScale = 1; gsap.to(label, { opacity: 0, duration: .2 }); });
  });
  // over the watch the ring folds away completely: nothing circles the watch
  Watch.el.addEventListener('pointerenter', () => { tScale = 0; });
  Watch.el.addEventListener('pointerleave', () => { tScale = 1; });
  (function loop() {
    rx = lerp(rx, P.x, 0.17); ry = lerp(ry, P.y, 0.17);
    scale = lerp(scale, tScale, 0.16);
    dot.style.transform  = `translate(${P.x}px, ${P.y}px) translate(-50%,-50%)`;
    ring.style.transform = `translate(${rx}px, ${ry}px) translate(-50%,-50%) scale(${scale})`;
    ring.style.opacity = clamp(scale * 1.4, 0, 1);
    label.style.transform = `translate(${rx}px, ${ry + 34}px) translate(-50%,-50%)`;
    requestAnimationFrame(loop);
  })();
}

function menu() {
  qa('#menu a').forEach((a, i) => a.style.setProperty('--dl', 0.06 * i + 's'));
  q('#burger').addEventListener('click', () => document.body.classList.toggle('menu-open'));
  qa('#menu a').forEach(a => a.addEventListener('click', () => document.body.classList.remove('menu-open')));
  addEventListener('keydown', e => { if (e.key === 'Escape') document.body.classList.remove('menu-open'); });
}

function clock() {
  const el = q('#clock');
  const tick = () => {
    const t = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });
    el.textContent = `Chennai, India — ${t} (UTC+5:30)`;
  };
  tick(); setInterval(tick, 10000);
  q('#yr').textContent = new Date().getFullYear();
}

function smoothScroll() {
  if (!window.Lenis || reduced) return null;
  const lenis = new window.Lenis({ lerp: 0.085, wheelMultiplier: 1, smoothWheel: true, syncTouch: false });
  lenis.on('scroll', ST.update);
  gsap.ticker.add(t => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  qa('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const id = a.getAttribute('href');
    const t = q(id);
    if (!t) return;
    e.preventDefault();
    // Ikigai is a scroll-driven scene: arrive where the title has settled and the
    // watch has landed, rather than on its empty first frame
    if (id === '#ikigai') lenis.scrollTo(M.land + 2, { duration: 2.0 });
    else lenis.scrollTo(t, { offset: 0, duration: 1.4 });
  }));
  return lenis;
}

/* ══════════════════════════════════════════════════════════════════════
   7 · boot
   ══════════════════════════════════════════════════════════════════════ */
function preload(srcs, onP) {
  let done = 0;
  return Promise.all(srcs.map(s => new Promise(res => {
    const i = new Image();
    i.onload = i.onerror = () => { onP(++done / srcs.length); res(); };
    i.src = s;
  })));
}

async function boot() {
  const bar = q('.boot-bar i'), pct = q('.boot-pct');
  const sig = buildSignature();
  const chars = splitChars(q('.hero-type h1'));
  splitChars(q('#contact .huge'));

  initGL();
  Watch.gl = createWatch(q('#wgl'));
  cursor(); menu(); clock(); watchHover(); photoHover();
  // every letter of the headline at its own depth (the intro only animates y/rotation)
  gsap.set(chars, { z: (i, _, all) => (Math.sin((i / (all.length - 1)) * Math.PI) * 52 - 8).toFixed(1) });

  let shown = 0;
  await preload([
    'assets/portrait_bw.webp', 'assets/portrait_color.webp', 'assets/bare_bw.webp', 'assets/bare_color.webp',
    'assets/signature.webp', 'assets/face_black.webp', 'assets/face_color.webp', 'assets/back_dark.webp',
    'assets/india_card.svg', 'assets/card_cricket.webp', 'assets/card_tedx.webp', 'assets/card_branding.webp'
  ], p => {
    shown = Math.max(shown, p);
    bar.style.width = (shown * 100) + '%';
    pct.textContent = String(Math.round(shown * 100)).padStart(2, '0');
  });
  if (document.fonts) { try { await document.fonts.ready; } catch (e) {} }

  smoothScroll();
  measure();
  ST.addEventListener('refreshInit', measure);
  buildScroll();
  ST.refresh();

  q('#boot').classList.add('gone');

  /* ---- the opening --------------------------------------------------- */
  const I = Hero.intro;
  gsap.timeline({ delay: 0.15 })
    .add(writeSignature(sig, 2.5), 0)
    .to(I, { photo: 1, duration: 1.5, ease: 'power2.out' }, 0.45)
    .from(chars, { yPercent: 118, rotate: 6, duration: 1.15, stagger: 0.028, ease: 'power3.out' }, 0.75)
    .to('.hero-quote', { opacity: 1, y: 0, duration: 1, ease: 'power3.out' }, 1.1)
    .from('.roles',   { opacity: 0, y: 20, duration: .9, ease: 'power3.out' }, 1.35)
    .from('.explore', { opacity: 0, y: 24, duration: .9, ease: 'power3.out' }, 1.3)
    .from('#top .mark',  { opacity: 0, y: -14, duration: .8 }, 1.0)
    .from('#top .based', { opacity: 0, y: -14, duration: .8 }, 1.1);

  /* ---- one frame function, after Lenis has moved the page ------------ */
  gsap.ticker.add((time, deltaMs) => {
    const dt = Math.min(deltaMs / 1000, 0.05);
    const s = window.scrollY;
    P.sx = lerp(P.sx, P.nx, 0.07);
    P.sy = lerp(P.sy, P.ny, 0.07);
    updateHero(s, dt);      // photo transform first: the watch reads the wrist from it
    updateWatch(s);
    updateTitle(s);
    renderGL(dt, s);
    updateWork(); updateJourney();
  });

  let rz;
  addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => { resizeGL(); if (Watch.gl) Watch.gl.resize(); ST.refresh(); }, 120);
  });
  addEventListener('pointerdown', () => { if (GL.ok) GL.U.uBurst.value = 1; });
}

if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot);
else boot();
