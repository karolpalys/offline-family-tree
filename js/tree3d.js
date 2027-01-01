/* ═══════════════════════════════════════════════════════════════════════════
   Drzewo rodu — DĄB RODOWY 3D v4.0 (Three.js, offline)
   • Szkielet botaniczny: pień → konary rodowe → gałęzie → gałązki; grubość każdego
     odcinka wynika z liczby gałązek, które dźwiga (model rurkowy, jak w naturze)
   • Korona w kształcie prawdziwej kopuły dębu: wysokość = pokolenie, przodkowie
     od frontu, rodziny boczne dookoła
   • Liście: gałązki z atlasu prawdziwych, klapowanych liści dębu z unerwieniem,
     światło przechodzące przez blaszki, cień w głębi korony, lekki wiatr
   • Kora z głębokimi bruzdami i mchem, nabiegi korzeniowe, system korzeniowy
     z korzeniami włośnikowymi w przekroju gleby
   • Funkcje jak w v3: portrety offline, Ścieżka krwi, Oś czasu, Przelot, Izolator
     gałęzi, Winda pokoleń
   • Wzrost: przy __TREE3D_CFG__.grow drzewo zaczyna jako młody dąb i rośnie z każdą osobą
   Wymaga: three.min.js (r147), oak_textures.js; opcjonalnie avatars_3d.js (portrety offline)
   ═══════════════════════════════════════════════════════════════════════════ */
(function(){
  'use strict';

  const NOW_Y      = Math.max(2026, new Date().getFullYear());
  const GEN_H      = 6.4;
  const GROW_FULL  = 80;   // od tylu osób dąb jest w pełni wyrośnięty (działa przy __TREE3D_CFG__.grow)
  const GROUND_Y   = -2.4;
  const CARD_W     = 4.55;
  const CARD_H     = 1.84;
  const SCARD_W    = 3.15; // Delikatniejsze, mniejsze karty boczne, aby NIE zasłaniały bujnej zielonej korony dębu!
  const SCARD_H    = 1.28;
  const WING_STEP  = 3.90;
  const WING_START = 4.4;
  const WING_GAP   = 2.6;

  let host = null;
  let canvasWrap = null;
  let hudEl = null;
  const PORTRAIT_ONLY = !!(window.__TREE3D_CFG__ && window.__TREE3D_CFG__.portraitOnly);   // np. gdy zdjęcia osób to nagrobki
  let navEl = null;
  let elevEl = null;
  let bannerEl = null;
  let tlEl = null;
  let tipEl = null;
  let statsEl = null;
  let angleSlider = null;
  let angleReadout = null;

  let renderer = null;
  let scene = null;
  let camera = null;
  let rootGroup = null;
  let lightsGroup = null;
  let pickMeshes = [];
  let nodeMap = new Map();
  let allNodes = [];
  let allNodeEntries = [];
  let woodMeshes = [];
  let foliageInst = null;
  let foliageMeta = [];
  let driftInst = null;
  let driftData = [];
  let bodyInstMesh = null;
  let coupleInstMain = null;
  let coupleInstDiv = null;
  let lastLayout = null;
  let availableGens = [];
  let selectedId = null;
  let hoveredMesh = null;
  let rafId = 0;
  let active = false;
  let resizeObs = null;
  let textures = [];
  let geometries = [];
  let materials = [];
  let lastFrameT = 0;
  let animClock = 0;
  const keysDown = new Set();

  let pathGroup = null;
  let pathPulseMesh = null;
  let pathCurve = null;
  let pathPhase = 0;
  let pathNodeIds = null;

  const tl = {
    open: false,
    playing: false,
    minY: 1700,
    maxY: NOW_Y,
    year: NOW_Y,
    speed: 14,
    nodeYears: new Map(),
  };

  const tour = {
    active: false,
    t: 0,
    duration: 24,
    minGen: 0,
    maxGen: 5,
    genSpanY: new Map(),
  };

  const cfg = {
    wingMode:     'both',  // Domyślnie OKRĄGŁA, zrównoważona korona (±Z wokół drzewa, nie ucieka w tył!)
    cardFace:     'front', // Karty w koronie łagodnie skierowane ku widzowi dla świetnej czytelności w 3D!
    camPreset:    'iso',
    dragMode:     'pan',
    branchFilter: 'ALL',
    leavesMode:   'full',
    season:       'summer',  // spring | summer | autumn | winter (zapamiętywana w przeglądarce)
    pathMode:     false,
  };

  const cam = {
    theta: 0.26,
    phi: 1.44,
    radius: 62,
    target: null,
    curTheta: 0.26,
    curPhi: 1.44,
    curRadius: 62,
    curTarget: null,
    dirty: true,
    bounds: { minX: -20, maxX: 20, minY: -5, maxY: 25, minZ: -20, maxZ: 20 },
    coreBounds: { minX: -12, maxX: 12, minY: -4, maxY: 20, minZ: -12, maxZ: 12 },
    rootPos: { x: 0, y: 0, z: 0 },
  };

  let API = null;
  const _tmpMat   = new THREE.Matrix4();
  const _tmpPos   = new THREE.Vector3();
  const _tmpQuat  = new THREE.Quaternion();
  const _tmpEuler = new THREE.Euler();
  const _tmpScale = new THREE.Vector3();
  const _tmpCol   = new THREE.Color();

  const isEN   = () => (window.__LANG__ === 'en');
  const isDark = () => document.documentElement.dataset.theme === 'dark';
  function T3(pl, en){ return isEN() ? en : pl; }

  function cssVar(name, fallback){
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  function hashStr(s){
    let h = 2166136261 >>> 0;
    for(let i = 0; i < s.length; i++){
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed){
    let a = seed >>> 0;
    return function(){
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function themePalette(){
    const dark = isDark();
    return {
      dark,
      skyTop:     dark ? '#0a121c' : '#a8c8df',
      skyMid:     dark ? '#131d26' : '#dde8e5',
      skyBot:     dark ? '#1a140f' : '#ddd1be',
      soilTop:    dark ? '#233626' : '#567543',
      soilEdge:   dark ? '#2e2117' : '#6c4f35',
      soilDeep:   dark ? '#19120d' : '#b29775',
      cardBg:     dark ? '#241f1a' : '#fffdf8',
      cardSide:   dark ? '#1e1b16' : '#f8f4eb',
      cardRootBg: dark ? '#2a2016' : '#fff9ec',
      cardShadow: dark ? 'rgba(0,0,0,0.48)' : 'rgba(35,28,18,0.18)',
      ink:        dark ? '#f6efe4' : '#1e1912',
      mute:       dark ? '#bdb09c' : '#5d5243',
      gold:       dark ? '#ecc063' : '#9c6306',
      goldHex:    dark ? 0xf2c15a : 0xb37408,
      goldBright: dark ? 0xffe49c : 0xd98a00,
      divHex:     dark ? 0xe87d65 : 0xb53d29,
      bioHex:     dark ? 0x45d9cc : 0x0e7c7b,
      bodyMain:   dark ? 0x4d3a27 : 0x8a6948,
      bodySide:   dark ? 0x3b3328 : 0xb6a68d,
      bodyRoot:   dark ? 0x523925 : 0x7a5639,
      // Naturalne, zróżnicowane barwy liści dębu (od ciemnego cienia głębi po słoneczne wierzchołki!)
      leafPalette: dark
        ? [0x1f4b33, 0x2a6142, 0x35744c, 0x245539, 0x447c4c, 0x627a3e]
        : [0x2e5728, 0x3f6e33, 0x4f803c, 0x37632d, 0x659246, 0x859d4a, 0xa89242],
      branches: {
        P: cssVar('--P', dark ? '#96a8ff' : '#2540c4'),
        D: cssVar('--D', dark ? '#f387ad' : '#ae2a5a'),
        G: cssVar('--G', dark ? '#63d6c5' : '#11786b'),
        S: cssVar('--S', dark ? '#eab14d' : '#9a6200'),
        A: cssVar('--A', dark ? '#c2b0ff' : '#654dc0'),
        K: cssVar('--K', dark ? '#dfd5c6' : '#3a3127'),
      }
    };
  }

  function hexToInt(cssColor, fallback){
    if(!cssColor || cssColor[0] !== '#') return fallback;
    const h = cssColor.slice(1);
    if(h.length === 3) return parseInt(h[0]+h[0]+h[1]+h[1]+h[2]+h[2], 16);
    const n = parseInt(h.slice(0, 6), 16);
    return isNaN(n) ? fallback : n;
  }

  function genLabel(g){
    if(g === 0)  return T3('Pień · Pokolenie 0', 'Trunk · Generation 0');
    if(g === 1)  return T3('Korona · Rodzice (+1)', 'Crown · Parents (+1)');
    if(g === 2)  return T3('Korona · Dziadkowie (+2)', 'Crown · Grandparents (+2)');
    if(g === 3)  return T3('Korona · Pradziadkowie (+3)', 'Crown · Great-grandparents (+3)');
    if(g === 4)  return T3('Korona · Prapradziadkowie (+4)', 'Crown · 2× Great-grandparents (+4)');
    if(g > 4)    return T3(`Korona · Pokolenie +${g}`, `Crown · Generation +${g}`);
    if(g === -1) return T3('Korzenie · Dzieci (−1)', 'Roots · Children (−1)');
    if(g === -2) return T3('Korzenie · Wnuki (−2)', 'Roots · Grandchildren (−2)');
    return T3(`Korzenie · Potomkowie (${g})`, `Roots · Descendants (${g})`);
  }

  function genShort(g){
    if(g === 0)  return T3('🪵 Pień', '🪵 Trunk');
    if(g === 1)  return T3('Rodz. +1', 'Par. +1');
    if(g === 2)  return T3('Dziad. +2', 'Grnd. +2');
    if(g === 3)  return T3('Pra +3', 'Gt. +3');
    if(g > 3)    return '🍃 +' + g;
    if(g === -1) return T3('Dz. −1', 'Ch. −1');
    return '🌱 ' + g;
  }

  function eraName(yr){
    // in English: world history; in Polish: Polish history
    if(window.__LANG__ === 'en'){
      if(yr < 1760) return 'Early Modern Era';
      if(yr < 1789) return 'Age of Enlightenment';
      if(yr < 1815) return 'Age of Revolutions & Napoleonic Wars';
      if(yr < 1870) return 'Industrial Revolution';
      if(yr < 1914) return 'Railroads & Mass Migration';
      if(yr < 1919) return 'World War I';
      if(yr < 1939) return 'Interwar Years';
      if(yr < 1946) return 'World War II';
      if(yr < 1990) return 'Cold War Era';
      return 'Contemporary Era';
    }
    if(yr < 1772) return 'I Rzeczpospolita';
    if(yr < 1815) return 'Rozbiory i epoka napoleońska';
    if(yr < 1867) return 'Galicja i zabór pruski (XIX w.)';
    if(yr < 1914) return 'Autonomia galicyjska i emigracja';
    if(yr < 1919) return 'I wojna światowa';
    if(yr < 1939) return 'II Rzeczpospolita';
    if(yr < 1946) return 'II wojna światowa';
    if(yr < 1990) return 'Polska powojenna';
    return 'Współczesność';
  }

  function parseYearFromStr(s){
    if(!s) return null;
    const m = String(s).match(/(1[5-9]\d\d|20[0-2]\d)/);
    return m ? Number(m[1]) : null;
  }

  function hasArchivalRecord(id){
    const p = API.P[id];
    if(!p) return false;
    if(p.src === 'book' || p.br || p.dr) return true;
    const evs = API.D && API.D.EV && API.D.EV[id];
    return !!(evs && evs.some(e => e.rec));
  }

  function clampTargetToBounds(){
    const b = cam.bounds;
    if(!b || !isFinite(b.minX)) return;
    const padX = 20, padY = 12, padZ = 24;
    cam.target.x = Math.max(b.minX - padX, Math.min(b.maxX + padX, cam.target.x));
    cam.target.y = Math.max(b.minY - padY, Math.min(b.maxY + padY, cam.target.y));
    cam.target.z = Math.max(b.minZ - padZ, Math.min(b.maxZ + padZ, cam.target.z));
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     SILNIK DĘBU v4 — szkielet botaniczny, kora, listowie, gleba, niebo
     Tekstury (kora, gałązki, gleba) leżą w js/oak_textures.js jako data:URL,
     dzięki czemu działają także przy otwarciu pliku z dysku (file://).
     ═══════════════════════════════════════════════════════════════════════════ */
  const ASSET = { ready: false, started: false, tex: {} };
  const U = {                       // wspólne uniformy (wiatr, prześwit, przerzedzanie, oś czasu)
    uTime:  { value: 0 },
    uWind:  { value: 1 },
    uKeep:  { value: 1 },           // 1 = pełne listowie, 0 = bezlistny dąb
    uYear:  { value: 9999 },
    uSee:   { value: 0 },           // prześwit między kamerą a celem przy zbliżeniu
    uSeeD:  { value: 60 },
    uNear:  { value: 0 },           // 0 = widok całości (małe karty w listowiu), 1 = zbliżenie (pełne karty, odsłonięte)
    uSunV:  { value: new THREE.Vector3(0, 1, 0) },
    uCrown: { value: new THREE.Vector3(0, 20, 0) },
    uSpr:   { value: 0 },           // pory roku: wiosna, jesień, śnieg (0–1)
    uAut:   { value: 0 },
    uSnow:  { value: 0 },
  };
  let keepTarget = 1, leafShadowDirty = false, sunLight = null, quality = { level: 0, acc: 0, n: 0 }, idleAcc = 0;

  const lc = hex => new THREE.Color(hex).convertSRGBToLinear();

  function loadAssets(){
    if(ASSET.started) return;
    ASSET.started = true;
    const src = window.__OAK_TEX__ || {};
    const names = ['bark_c', 'bark_n', 'leaf_c', 'leaf_n', 'soil_c', 'soil_n'];
    const fb = { bark_c: [110, 92, 74, 255], bark_n: [128, 128, 200, 255], leaf_c: [84, 118, 50, 0], leaf_n: [128, 128, 200, 255], soil_c: [120, 92, 64, 255], soil_n: [128, 128, 200, 255] };
    let left = names.length;
    const done = () => {
      if(--left > 0) return;
      ASSET.ready = true;
      if(sunLight){ sunLight.shadow.needsUpdate = true; leafShadowDirty = true; }
      cam.dirty = true;
    };
    for(const n of names){
      const cv = document.createElement('canvas'); cv.width = cv.height = 1;
      const cx = cv.getContext('2d'); cx.fillStyle = `rgba(${fb[n].join(',')})`; cx.fillRect(0, 0, 1, 1);
      const t = new THREE.Texture(cv);
      const leaf = n[0] === 'l';
      t.wrapS = t.wrapT = leaf ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = Math.min(leaf ? 4 : 12, renderer.capabilities.getMaxAnisotropy());
      t.premultiplyAlpha = false;
      if(n.endsWith('_c')) t.encoding = THREE.sRGBEncoding;
      t.needsUpdate = true;
      ASSET.tex[n] = t;
      if(src[n]){
        const im = new Image();
        im.onload = () => { t.dispose(); t.image = im; t.needsUpdate = true; done(); };
        im.onerror = done;
        im.src = src[n];
      } else done();
    }
  }

  /* ── szum 3D (gradientowy, deterministyczny) ── */
  const _perm = (() => { const r = mulberry32(1337), p = new Uint8Array(512), a = [...Array(256).keys()]; for(let i = 255; i > 0; i--){ const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } for(let i = 0; i < 512; i++) p[i] = a[i & 255]; return p; })();
  function _grad(h, x, y, z){ h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : (h === 12 || h === 14 ? x : z); return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); }
  function noise3(x, y, z){
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); x -= X; y -= Y; z -= Z;
    const a = X & 255, b = Y & 255, c = Z & 255, f = t => t * t * t * (t * (t * 6 - 15) + 10), u = f(x), v = f(y), w = f(z), p = _perm;
    const A = p[a] + b, AA = p[A & 255] + c, AB = p[(A + 1) & 255] + c, B = p[(a + 1) & 255] + b, BA = p[B & 255] + c, BB = p[(B + 1) & 255] + c;
    const L = (s, t, k) => s + k * (t - s);
    return L(L(L(_grad(p[AA & 255], x, y, z), _grad(p[BA & 255], x - 1, y, z), u), L(_grad(p[AB & 255], x, y - 1, z), _grad(p[BB & 255], x - 1, y - 1, z), u), v),
             L(L(_grad(p[(AA + 1) & 255], x, y, z - 1), _grad(p[(BA + 1) & 255], x - 1, y, z - 1), u), L(_grad(p[(AB + 1) & 255], x, y - 1, z - 1), _grad(p[(BB + 1) & 255], x - 1, y - 1, z - 1), u), v), w);
  }
  const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /* ── szkielet drzewa: graf węzłów; grubości wynikają z liczby gałązek, które dany odcinek dźwiga ── */
  class Skeleton{
    constructor(){ this.x = []; this.y = []; this.z = []; this.par = []; this.load = []; this.born = []; this.own = []; this.kids = []; this.r = []; }
    get n(){ return this.x.length; }
    add(x, y, z, par, born){
      const i = this.x.length;
      this.x.push(x); this.y.push(y); this.z.push(z); this.par.push(par); this.own.push(0); this.load.push(0);
      this.born.push(born != null ? born : (par >= 0 ? this.born[par] : 0));
      this.kids.push([]); if(par >= 0) this.kids[par].push(i);
      return i;
    }
    dir(i, out){
      const p = this.par[i];
      if(p < 0) return out.set(0, 1, 0);
      return out.set(this.x[i] - this.x[p], this.y[i] - this.y[p], this.z[i] - this.z[p]).normalize();
    }
    /* naturalnie powyginany pęd od węzła a do punktu (tx,ty,tz) */
    grow(a, tx, ty, tz, o){
      const sx = this.x[a], sy = this.y[a], sz = this.z[a];
      const dx = tx - sx, dy = ty - sy, dz = tz - sz, len = Math.hypot(dx, dy, dz) || 1e-3;
      const n = Math.max(1, Math.round(len / (o.step || 1.9)));
      const d0 = this.dir(a, _v0), k = (o.follow != null ? o.follow : 0.5) * len;
      const hx = dx / len, hy = dy / len, hz = dz / len;
      // styczna początkowa: mieszanka kierunku gałęzi macierzystej i kierunku celu
      let mx = hx * len * 0.55 + d0.x * k, my = hy * len * 0.55 + d0.y * k + (o.lift || 0) * len, mz = hz * len * 0.55 + d0.z * k;
      let ex = hx * len, ey = hy * len + (o.endUp || 0) * len, ez = hz * len;
      const amp = Math.min(1.5, len * 0.105) * (o.gnarl != null ? o.gnarl : 1), fr = o.freq || 0.33, sd = o.seed || 0;
      let last = a;
      for(let i = 1; i <= n; i++){
        const t = i / n, t2 = t * t, t3 = t2 * t;
        const h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = -2 * t3 + 3 * t2, h3 = t3 - t2;
        let x = h0 * sx + h1 * mx + h2 * tx + h3 * ex, y = h0 * sy + h1 * my + h2 * ty + h3 * ey, z = h0 * sz + h1 * mz + h2 * tz + h3 * ez;
        if(i < n){
          const b = Math.sin(Math.PI * t) * amp, zig = ((i & 1) ? 1 : -1) * 0.22 * b;
          x += (noise3(x * fr + sd, y * fr, z * fr) * 1.9) * b + zig * hz;
          y += (noise3(x * fr + 31.4, y * fr + sd, z * fr) * 1.5) * b + zig * 0.5;
          z += (noise3(x * fr, y * fr + 17.2, z * fr + sd) * 1.5) * b - zig * hx;
        }
        last = this.add(x, y, z, last, o.born);
      }
      return last;
    }
    /* model rurkowy: r = tip · (obciążenie)^e, e dobrane tak, by nasada miała zadaną grubość */
    solve(root, tip, rRoot, eMax){
      const order = []; const st = [root]; while(st.length){ const i = st.pop(); order.push(i); for(const k of this.kids[i]) st.push(k); }
      for(let q = order.length - 1; q >= 0; q--){ const i = order[q]; let s = this.own[i]; for(const k of this.kids[i]) s += this.load[k]; this.load[i] = Math.max(1, s); }
      const e = Math.min(eMax || 0.72, Math.log(rRoot / tip) / Math.log(Math.max(4, this.load[root])));
      for(const i of order) this.r[i] = tip * Math.pow(this.load[i], e);
      const f = rRoot / this.r[root];               // gdy mało gałązek – dopasuj łagodnie samą podstawę
      if(f > 1.02) for(const i of order){ const w = Math.pow(this.load[i] / this.load[root], 0.85); this.r[i] *= 1 + (f - 1) * w; }
      return order;
    }
  }
  /* końcówki grubszych korzeni i konarów schodzą w szpic, zamiast urywać się tępo */
  function taperEnds(S, from){
    for(let i = from; i < S.n; i++){
      if((S.kids[i].length && S.own[i] < 12) || S.r[i] < 0.05) continue;
      let p = i;
      for(let k = 0; k < 8 && p > from; k++){
        const thin = S.kids[p].reduce((m, c) => Math.max(m, S.r[c]), 0);
        S.r[p] = Math.max(Math.min(S.r[p], thin), S.r[p] * (0.14 + 0.86 * Math.pow(k / 8, 0.8)));
        p = S.par[p];
        if(S.kids[p].length > 1 && S.kids[p].some(c => S.load[c] > S.load[i] * 0.6 && c !== i && S.r[c] > S.r[p] * 0.7)) break;
      }
    }
  }
  const _v0 = new THREE.Vector3();

  /* siatka przestrzenna do szybkiego szukania najbliższej gałęzi */
  class Hash{
    constructor(c){ this.c = c; this.m = new Map(); }
    key(a, b, d){ return (a + 512) * 1048576 + (b + 512) * 1024 + (d + 512); }
    put(i, x, y, z){ const c = this.c, k = this.key(Math.floor(x / c), Math.floor(y / c), Math.floor(z / c)); const a = this.m.get(k); a ? a.push(i) : this.m.set(k, [i]); }
    scan(x, y, z, rings, fn){
      const c = this.c, a = Math.floor(x / c), b = Math.floor(y / c), d = Math.floor(z / c);
      for(let R = 0; R <= rings; R++){
        for(let i = -R; i <= R; i++) for(let j = -R; j <= R; j++) for(let k = -R; k <= R; k++){
          if(Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== R) continue;
          const q = this.m.get(this.key(a + i, b + j, d + k)); if(q) for(const id of q) fn(id);
        }
        if(fn.best && fn.best() < R * c) return;
      }
    }
  }

  /* dowiązanie gałązek do najbliższego konaru (kompromis: krótka gałązka ↔ krótka droga do pnia, jak w naturze) */
  function attachTwigs(sk, pts, o){
    const hash = new Hash(3.6);
    for(let i = o.from || 0; i < sk.n; i++) if(!o.skip || !o.skip(i)) hash.put(i, sk.x[i], sk.y[i], sk.z[i]);
    const ends = [];
    for(const p of pts){
      let bi = -1, bc = Infinity;
      const f = i => {
        const dx = p.x - sk.x[i], dy = p.y - sk.y[i], dz = p.z - sk.z[i], d = Math.hypot(dx, dy, dz);
        if(d < 0.25) return;
        const dir = sk.dir(i, _v0), along = (dx * dir.x + dy * dir.y + dz * dir.z) / d;
        const out = o.outward(p, _v1), ou = (dx * out.x + dy * out.y + dz * out.z) / d;
        const c = d * (1 + 0.42 * (1 - along) * 0.5 + 0.75 * Math.max(0, 0.15 - ou)) + (sk.kids[i].length > 2 ? 1.2 : 0);
        if(c < bc){ bc = c; bi = i; }
      };
      f.best = () => bc;
      hash.scan(p.x, p.y, p.z, o.rings || 7, f);
      if(bi < 0) continue;
      const a0 = sk.n;
      const e = sk.grow(bi, p.x, p.y, p.z, { step: o.step || 1.25, follow: 0.55, gnarl: o.gnarl || 1.0, lift: o.lift || 0, freq: 0.5, seed: p.s || 0, endUp: o.endUp || 0 });
      for(let i = a0; i < sk.n; i++) hash.put(i, sk.x[i], sk.y[i], sk.z[i]);
      sk.own[e] += 1;
      ends.push({ i: e, a0 });
    }
    return ends;
  }
  const _v1 = new THREE.Vector3();

  /* ── siatka drewna: gładkie, zwężające się konary z kołnierzem u nasady ── */
  function meshSkeleton(acc, sk, root, o){
    const starts = [[root, -1]];
    const P = new THREE.Vector3(), T = new THREE.Vector3(), Tp = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
    while(starts.length){
      const [s0, from] = starts.pop();
      // łańcuch: zawsze dalej przez najgrubszego potomka
      const ids = []; if(from >= 0) ids.push(from);
      let i = s0;
      while(i >= 0){
        ids.push(i);
        let best = -1, bl = -1;
        for(const k of sk.kids[i]){ const a = sk.load[k]; if(a > bl){ bl = a; best = k; } }
        for(const k of sk.kids[i]) if(k !== best) starts.push([k, i]);
        i = best;
      }
      if(ids.length < 2) continue;
      const m = ids.length, rs = ids.map(k => sk.r[k]);
      if(from >= 0) rs[0] = Math.min(rs[1] * 1.02, sk.r[from] * 0.96);
      const rPar = from >= 0 ? sk.r[from] : 0;
      // próbkowanie Catmulla–Roma
      const X = [], Y = [], Z = [], RR = [], LL = [], BORN = [];
      let L = 0;
      for(let q = 0; q < m - 1; q++){
        const a = ids[Math.max(0, q - 1)], b = ids[q], c = ids[q + 1], d = ids[Math.min(m - 1, q + 2)];
        const seg = Math.hypot(sk.x[c] - sk.x[b], sk.y[c] - sk.y[b], sk.z[c] - sk.z[b]);
        const rr = (rs[q] + rs[q + 1]) / 2;
        const sub = clamp(Math.ceil(seg / Math.max(rr < 0.05 ? 1.3 : (rr > 1 ? 0.26 : 0.55), rr * (rr > 1 ? 0.10 : 0.85))), 1, 24);
        for(let u = (q ? 1 : 0); u <= sub; u++){
          const t = u / sub, t2 = t * t, t3 = t2 * t;
          const f = A => 0.5 * ((2 * A[b]) + (-A[a] + A[c]) * t + (2 * A[a] - 5 * A[b] + 4 * A[c] - A[d]) * t2 + (-A[a] + 3 * A[b] - 3 * A[c] + A[d]) * t3);
          const x = f(sk.x), y = f(sk.y), z = f(sk.z), k = X.length;
          if(k) L += Math.hypot(x - X[k - 1], y - Y[k - 1], z - Z[k - 1]);
          X.push(x); Y.push(y); Z.push(z); LL.push(L);
          let r = rs[q] + (rs[q + 1] - rs[q]) * t;
          if(from >= 0){                          // kołnierz gałęziowy – płynne przejście w gałąź macierzystą
            const w = Math.max(0, L - rPar * 0.75) / (r * 1.25 + 0.02);
            r *= 1 + 0.62 * Math.exp(-w * w * 0.9);
            r = Math.min(r, Math.max(rs[0], rPar * 0.97));
          }
          RR.push(r); BORN.push(ids[q]);
        }
      }
      const cnt = X.length, rMax = Math.max(RR[0], RR[Math.min(2, cnt - 1)]);
      let seg = rMax > 1.6 ? 64 : rMax > 0.55 ? 32 : rMax > 0.2 ? 16 : rMax > 0.07 ? 8 : 4;
      if(o.minSeg) seg = Math.max(seg, o.minSeg);
      // układ odniesienia przenoszony równolegle
      let prev = -1;
      for(let q = 0; q < cnt; q++){
        const a = Math.max(0, q - 1), b = Math.min(cnt - 1, q + 1);
        T.set(X[b] - X[a], Y[b] - Y[a], Z[b] - Z[a]).normalize();
        if(q === 0){ N.set(1, 0, 0); if(Math.abs(T.x) > 0.85) N.set(0, 0, 1); }
        N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(T, N);
        const r = RR[q], id = BORN[q];
        // stopniowe zmniejszanie liczby boków wraz ze zwężaniem
        const want = r > 1.1 ? 64 : r > 0.38 ? 32 : r > 0.14 ? 16 : r > 0.045 ? 8 : 4;
        let sg = seg; if(want <= seg / 2 && q > 2 && seg > 4) sg = seg / 2;
        const ao = o.ao ? o.ao(X[q], Y[q], Z[q]) : 1;
        const base = acc.pos.length / 3;
        for(let j = 0; j <= seg; j++){
          const th = (j % seg) / seg * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
          let nx = N.x * c + B.x * s, ny = N.y * c + B.y * s, nz = N.z * c + B.z * s, rr = r;
          if(r > 0.11){
            const k = 0.55 / Math.max(0.4, r), px = X[q] + nx * r, py = Y[q] + ny * r, pz = Z[q] + nz * r;
            rr *= 1 + 0.17 * noise3(px * k + 9, py * k * 0.42, pz * k) + 0.06 * noise3(px * k * 2.6, py * k * 1.1 + 5, pz * k * 2.6);
          }
          if(o.shape) rr = o.shape(rr, X[q], Y[q], Z[q], nx, ny, nz, q / (cnt - 1), from < 0);
          acc.pos.push(X[q] + nx * rr, Y[q] + ny * rr, Z[q] + nz * rr);
          acc.nrm.push(nx, ny, nz);
          acc.buv.push(j / seg, LL[q] + (from >= 0 ? (s0 % 97) * 0.77 : 0), Math.max(0.012, r), ao);
          acc.axis.push(T.x, T.y, T.z);
        }
        if(prev >= 0){
          for(let j = 0; j < seg; j++){ const p0 = prev + j, p1 = prev + j + 1, p2 = base + j, p3 = base + j + 1; acc.idx.push(p0, p1, p2, p1, p3, p2); }
        }
        prev = base;
        if(sg !== seg){                             // pierścień o połowie wierzchołków w tym samym miejscu
          const b2 = acc.pos.length / 3;
          for(let j = 0; j <= sg; j++){ const v = base + j * 2; for(const [arr, k] of [[acc.pos, 3], [acc.nrm, 3], [acc.buv, 4], [acc.axis, 3]]) for(let w = 0; w < k; w++) arr.push(arr[v * k + w]); }
          prev = b2; seg = sg;
        }
      }
      // zaokrąglona końcówka
      const tip = acc.pos.length / 3; acc.pos.push(X[cnt - 1] + T.x * RR[cnt - 1] * 1.5, Y[cnt - 1] + T.y * RR[cnt - 1] * 1.5, Z[cnt - 1] + T.z * RR[cnt - 1] * 1.5);
      acc.nrm.push(T.x, T.y, T.z); acc.buv.push(0.5, LL[cnt - 1], Math.max(0.012, RR[cnt - 1]), 1); acc.axis.push(T.x, T.y, T.z);
      for(let j = 0; j < seg; j++) acc.idx.push(prev + j, prev + j + 1, tip);
    }
  }
  const newAcc = () => ({ pos: [], nrm: [], buv: [], axis: [], idx: [] });

  function finishWood(acc, mat){
    if(!acc.pos.length) return null;
    const pos = new Float32Array(acc.pos), nA = new Float32Array(acc.nrm), nG = new Float32Array(pos.length), ix = acc.idx;
    for(let i = 0; i < ix.length; i += 3){
      const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for(const k of [a, b, c]){ nG[k] += nx; nG[k + 1] += ny; nG[k + 2] += nz; }
    }
    // sklejenie szwu (pierwszy i ostatni wierzchołek pierścienia to to samo miejsce)
    const buv = new Float32Array(acc.buv);
    for(let v = 0, n = pos.length / 3, start = 0; v < n; v++){
      const u = buv[v * 4];
      if(u === 0) start = v;
      else if(u === 1){ for(let k = 0; k < 3; k++){ const s = nG[start * 3 + k] + nG[v * 3 + k]; nG[start * 3 + k] = s; nG[v * 3 + k] = s; } }
    }
    for(let v = 0; v < pos.length; v += 3){
      const l = Math.hypot(nG[v], nG[v + 1], nG[v + 2]); if(l < 1e-9) continue;
      let x = nG[v] / l, y = nG[v + 1] / l, z = nG[v + 2] / l;
      if(x * nA[v] + y * nA[v + 1] + z * nA[v + 2] < 0){ x = -x; y = -y; z = -z; }
      nA[v] = x; nA[v + 1] = y; nA[v + 2] = z;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nA, 3));
    g.setAttribute('aBuv', new THREE.BufferAttribute(buv, 4));
    g.setAttribute('aAxis', new THREE.Float32BufferAttribute(acc.axis, 3));
    g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(ix, 1) : new THREE.Uint16BufferAttribute(ix, 1));
    geometries.push(g);
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  const WIND_GLSL = `
    uniform float uTime; uniform float uWind;
    vec3 oakSway(vec3 p){
      float h = smoothstep(4., 40., p.y) * uWind;
      float t = uTime;
      return vec3(
        sin(t*.72 + p.x*.07 + p.z*.05)*.16 + sin(t*1.9 + p.y*.31 + p.x*.23)*.055,
        sin(t*1.35 + p.x*.19 - p.z*.13)*.05,
        cos(t*.63 + p.z*.08 + p.y*.04)*.12 + sin(t*2.1 + p.z*.33)*.045) * h;
    }`;

  function makeWoodMaterial(pal, gy){
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const A = ASSET.tex;
    m.userData.uni = { uC: { value: A.bark_c }, uN: { value: A.bark_n }, uTint: { value: lc(pal.dark ? '#b9b2a8' : '#f4ead9') }, uGy: { value: gy } };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, m.userData.uni, { uTime: U.uTime, uWind: U.uWind, uSee: U.uSee, uSeeD: U.uSeeD, uSnow: U.uSnow });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\n uniform float uSnow; uniform float uGy; varying float vUp; attribute vec4 aBuv; attribute vec3 aAxis; varying vec4 vB; varying vec3 vAx; varying vec3 vWp;${WIND_GLSL}`)
        .replace('#include <begin_vertex>', `vec3 transformed = position; vB = aBuv; vAx = normalMatrix * aAxis; vWp = position; vUp = normal.y;
          transformed.y += uSnow * smoothstep(.15, .75, normal.y) * smoothstep(uGy - .4, uGy + .8, position.y) * (.03 + .13 * min(aBuv.z, 1.));   // czapa śnieżna ma grubość
          transformed += oakSway(position) * (1. - smoothstep(.03, .42, aBuv.z));`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uC; uniform sampler2D uN; uniform vec3 uTint; uniform float uGy; float uRoot; uniform float uSee; uniform float uSeeD; uniform float uSnow; varying float vUp;
          varying vec4 vB; varying vec3 vAx; varying vec3 vWp; vec3 oakN; float oakH;`)
        .replace('#include <map_fragment>', `
          if(uSee > .001 && vWp.y > uGy + 9.){          // konary i gałązki między kamerą a oglądaną osobą znikają
            float dz = vViewPosition.z, lat = length(vViewPosition.xy) / max(dz, 1.);
            float cut = smoothstep(uSeeD - 1.0, uSeeD - 2.6, dz) * smoothstep(.34, .20, lat);
            cut = max(cut, smoothstep(.085, .05, vB.z) * smoothstep(uSeeD + 9., uSeeD + 3., dz) * smoothstep(.75, .55, lat));
            cut = max(cut, smoothstep(9., 5., dz)) * uSee; cut = smoothstep(.30, .55, cut);
            float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
            if(cut > ign * .98 + .01) discard;
          }
          uRoot = smoothstep(uGy + .5, uGy - 2.2, vWp.y);
          float circ = 6.28318 * vB.z / 5.2;                 // ile razy tekstura kory mieści się w obwodzie
          float lv = log2(max(circ, .08)); float f0 = floor(lv); float k0 = exp2(f0), k1 = k0 * 2.; float bl = smoothstep(.25, .75, lv - f0);
          float ku0 = max(1., k0), ku1 = max(1., k1);
          // dwa sąsiednie poziomy skali przenikają się, więc kora ma stałą wielkość bruzd na pniu i na gałęzi – bez szwów
          vec2 q0 = vec2(vB.x * ku0, vB.y * .19 * max(1., exp2(-min(f0, 0.)) * .55)), q1 = vec2(vB.x * ku1, vB.y * .19 * max(1., exp2(-min(f0 + 1., 0.)) * .55));
          vec3 c0 = mix(texture2D(uC, q0).rgb, texture2D(uC, q1).rgb, bl);
          vec3 n0 = mix(texture2D(uN, q0).rgb, texture2D(uN, q1).rgb, bl);
          oakN = vec3((n0.xy * 2. - 1.), 0.); oakH = n0.z;
          float thick = smoothstep(.04, .55, vB.z);
          vec3 smoothBark = mix(vec3(.150,.118,.082), vec3(.235,.205,.165), n0.z);   // młode gałązki mają gładką, szarobrązową korę
          vec3 bark = mix(smoothBark, c0 * 1.25, mix(.25, 1., thick)) * uTint;
          { float deep = smoothstep(uGy, uGy - 9., vWp.y); vec3 rb = bark * vec3(.98, .84, .68); rb = mix(rb, vec3(.34,.245,.155) * (.50 + .85 * n0.z), .40 * deep + .30 * (1. - thick)); bark = mix(bark, rb, uRoot); }
          diffuseColor.rgb *= bark;`)
        .replace('#include <normal_fragment_maps>', `
          vec3 axV = normalize(vAx - normal * dot(vAx, normal)); vec3 ciV = cross(axV, normal);
          float ns = mix(.35, 1.25, smoothstep(.03, .5, vB.z));
          normal = normalize(normal + (ciV * oakN.x + axV * oakN.y) * ns);
          // mech i wilgoć przy ziemi, po zacienionej stronie
          float up = clamp(inverseTransformDirection(normal, viewMatrix).y, 0., 1.);
          float ms = (1. - uRoot) * smoothstep(uGy + 11., uGy + 1.5, vWp.y) * smoothstep(.62, .30, oakH + .25 * sin(vWp.x * 1.7 + vWp.y * .9) * sin(vWp.y * 1.3 + vWp.z));
          ms = max(ms * .75, (1. - uRoot) * smoothstep(.55, .95, up) * smoothstep(.18, .7, vB.z) * .42 * smoothstep(.25, .6, oakH));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.070, .105, .024) * (.6 + .9 * oakH), ms);
          float sn = uSnow * smoothstep(uGy - .5, uGy + .6, vWp.y) * smoothstep(.16, .46, vUp + .22 * (oakH - .5) + .10 * sin(vWp.x * 2.1 + vWp.z * 1.3) * sin(vWp.y * 1.7));
          sn = max(sn, uSnow * (1. - uRoot) * .30 * smoothstep(.55, .9, oakH) * smoothstep(-.2, .3, vUp));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.66, .71, .78), sn); oakH = mix(oakH, 1., sn);`)
        .replace('#include <aomap_fragment>', `
          float cav = mix(.42, 1., smoothstep(.05, .55, oakH));
          reflectedLight.indirectDiffuse *= vB.w * cav; reflectedLight.directDiffuse *= mix(.35, 1., vB.w) * mix(.7, 1., cav);`);
    };
    materials.push(m);
    return m;
  }

  /* ── gałązka liściasta: dwie wygięte blaszki z atlasu prawdziwych liści dębu ── */
  function makeSprayGeometry(){
    const pos = [], uv = [], cell = [], idx = [], nr = [];
    const spec = [{ ry: 0, rx: -0.10, c: 0, s: 1 }, { ry: 1.25, rx: 0.16, c: 1, s: 0.94 }, { ry: -1.15, rx: 0.34, c: 2, s: 0.86 }];
    const E = new THREE.Euler(), v = new THREE.Vector3(), nn = new THREE.Vector3();
    const W = 2, H = 3;
    for(const s of spec){
      E.set(s.rx, s.ry, 0, 'YXZ');
      const b = pos.length / 3;
      for(let y = 0; y <= H; y++) for(let x = 0; x <= W; x++){
        const u = x / W, t = y / H, X = (u - 0.5), r2 = X * X;
        v.set(X * (1 - 0.10 * t), t - 0.02, -0.55 * r2 - 0.26 * t * t).multiplyScalar(s.s).applyEuler(E);
        nn.set(1.1 * X, 0.5 * t, 1).normalize().applyEuler(E);
        pos.push(v.x, v.y, v.z); nr.push(nn.x, nn.y, nn.z); uv.push(u, t); cell.push(s.c);
      }
      for(let y = 0; y < H; y++) for(let x = 0; x < W; x++){ const q = b + y * (W + 1) + x; idx.push(q, q + 1, q + W + 1, q + 1, q + W + 2, q + W + 1); }
    }
    return { pos, uv, cell, idx, nr };
  }

  const LEAF_VERT_PARS = `
    attribute vec2 aUv; attribute float aCell; attribute vec4 aInf; attribute vec3 aInf2;
    varying vec2 vUv2; varying vec4 vInf; varying vec3 vCr;
    uniform float uKeep; uniform float uYear; uniform float uSee; uniform float uSeeD; uniform float uNear; uniform vec3 uCrown; uniform float uSpr; uniform float uAut; uniform float uSnow;`;
  // aInf: x = los, y = przesłona nieba, z = słońce, w = odcień ; aInf2: x = rok, y = ziarno wiatru
  const LEAF_SCALE = `
    vec3 ctr = vec3(instanceMatrix[3]);
    float sc = 1. - smoothstep(uKeep - .07, uKeep + .001, aInf.x);
    sc *= step(aInf2.x, uYear) * (1. - .24 * uSpr - .25 * uSnow);
    sc *= 1. - aInf2.z * uNear;
    #ifndef OAK_SHADOW
    if(uSee > .001){
      vec4 mc = modelViewMatrix * vec4(ctr, 1.); float dz = -mc.z;
      float nearer = smoothstep(uSeeD - .6, uSeeD - 2.4, dz);
      float lat = length(mc.xy) / max(dz, 1.);
      sc *= 1. - uSee * nearer * smoothstep(.40, .24, lat);
      sc *= 1. - uSee * smoothstep(7., 3.5, dz);
    }
    #endif`;
  const LEAF_MOVE = `
    vec3 lp = position * sc; float fl = aUv.y * aUv.y;
    lp.x += fl * uWind * .045 * sin(uTime * 2.3 + aInf2.y); lp.z += fl * uWind * .05 * cos(uTime * 1.9 + aInf2.y * 1.7);
    vec3 transformed = lp;`;
  const LEAF_ATLAS = `
    float cl = mod(aCell + floor(aInf.w * 4.), 4.);
    vUv2 = (vec2(aUv.x, aUv.y) * .996 + .002) * .5 + vec2(mod(cl, 2.) * .5, .5 - floor(cl / 2.) * .5);`;

  function makeLeafMaterial(pal){
    const A = ASSET.tex;
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    m.alphaToCoverage = true;
    const uni = { uLC: { value: A.leaf_c }, uLN: { value: A.leaf_n }, uTint: { value: lc(pal.dark ? '#b9bfd0' : '#ffffff') }, uSunCol: { value: lc(pal.dark ? '#9fb8dc' : '#fff0c8').multiplyScalar(pal.dark ? 0.55 : 2.1) } };
    m.userData.uni = uni;
    const shared = { uTime: U.uTime, uWind: U.uWind, uKeep: U.uKeep, uYear: U.uYear, uSee: U.uSee, uSeeD: U.uSeeD, uNear: U.uNear, uSpr: U.uSpr, uAut: U.uAut, uSnow: U.uSnow, uCrown: U.uCrown, uSunV: U.uSunV };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, uni, shared);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>${LEAF_VERT_PARS}${WIND_GLSL}`)
        .replace('#include <begin_vertex>', `${LEAF_SCALE}${LEAF_MOVE}${LEAF_ATLAS}
          vInf = aInf; vec3 cr = normalize((ctr - uCrown) * vec3(1., 1.15, 1.25)); vCr = normalize((viewMatrix * vec4(cr, 0.)).xyz);`)
        .replace('#include <project_vertex>', `
          vec4 mvPosition = vec4(transformed, 1.0); mvPosition = instanceMatrix * mvPosition; mvPosition.xyz += oakSway(ctr);
          mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uLC; uniform sampler2D uLN; uniform vec3 uTint; uniform vec3 uSunV; uniform vec3 uSunCol; uniform float uSpr; uniform float uAut; uniform float uSnow;
          varying vec2 vUv2; varying vec4 vInf; varying vec3 vCr; vec3 lnT;`)
        .replace('#include <map_fragment>', `
          vec4 lt = texture2D(uLC, vUv2);
          vec2 dx = dFdx(vUv2 * 2048.), dy = dFdy(vUv2 * 2048.); float mip = max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy))));
          float al = lt.a * (1. + min(mip, 4.) * .20);
          al = clamp((al - .46) / clamp(fwidth(al), .0008, .9) + .5, 0., 1.);
          if(al < .06) discard;
          vec3 fx = dFdx(vViewPosition), fy = dFdy(vViewPosition); float facing = abs(dot(normalize(cross(fx, fy)), normalize(vViewPosition)));
          al *= smoothstep(.13, .36, facing); if(al < .06) discard;
          lnT = texture2D(uLN, vUv2).xyz;
          vec3 lcol = lt.rgb;
          float hu = fract(vInf.w * 4.);                       // odcień gałązki: od chłodnej zieleni po złotawą
          lcol *= mix(vec3(.80,.97,.90), vec3(1.34,1.12,.72), hu * hu) * (.94 + .38 * fract(vInf.x * 7.31));
          float twig = step(lt.g * 1.02, lt.r), lumL = clamp(dot(lt.rgb, vec3(.25, .60, .15)) / .135, .22, 2.1);
          float a1 = fract(vInf.x * 13.7), a2 = fract(vInf.y * 5.3 + vInf.x * 3.1);
          vec3 fall = mix(vec3(.54,.270,.028), vec3(.47,.145,.020), smoothstep(.22, .62, a1)); fall = mix(fall, vec3(.245,.080,.026), smoothstep(.72, .95, a1)); fall = mix(fall, vec3(.30,.26,.040), smoothstep(.84, .98, a2) * .8);
          lcol = mix(lcol, fall * lumL * (.80 + .40 * fract(vInf.x * 7.31)), uAut * (1. - twig));
          lcol = mix(lcol, mix(lcol * vec3(1.62, 1.42, .92), mix(vec3(.265,.345,.052), vec3(.335,.335,.070), smoothstep(.55, .95, a1)) * lumL, .68), uSpr * (1. - twig));
          lcol = mix(lcol, vec3(.20,.105,.045) * lumL, uSnow * (1. - twig));
          lcol *= uTint;
          diffuseColor = vec4(lcol, al);`)
        .replace('#include <normal_fragment_maps>', `
          vec3 dpx = dFdx(vViewPosition), dpy = dFdy(vViewPosition); vec2 dux = dFdx(vUv2), duy = dFdy(vUv2);
          vec3 tU = normalize(dpx * duy.y - dpy * dux.y + 1e-7), tV = normalize(-dpx * duy.x + dpy * dux.x + 1e-7);
          float hand = sign(dux.x * duy.y - duy.x * dux.y); tU *= hand; tV *= hand;
          vec2 nt = lnT.xy * 2. - 1.;
          vec3 flatN = normal;
          vec3 detail = normalize(flatN - (tU * nt.x + tV * nt.y) * .95);
          normal = normalize(mix(detail, vCr, .52));`)
        .replace('#include <aomap_fragment>', `
          float sky = vInf.y, sun = vInf.z, occ = smoothstep(.30, 1., lnT.z);
          reflectedLight.indirectDiffuse *= sky * mix(.55, 1., occ);
          // światło przechodzące przez blaszkę liścia – żywa, ciepła zieleń pod słońce
          vec3 V = normalize(vViewPosition); float back = pow(clamp(dot(V, -uSunV) * .5 + .5, 0., 1.), 2.2);
          float wrap = clamp(dot(-detail, uSunV) * .6 + .4, 0., 1.);
          float lum = dot(reflectedLight.directDiffuse, vec3(.33));
          reflectedLight.directDiffuse *= mix(.22, 1., sun);
          reflectedLight.directDiffuse += diffuseColor.rgb * mix(vec3(1.25, 1.18, .42), vec3(1.25, .95, .50), max(uAut, uSnow)) * uSunCol * (wrap * .26 + back * .42) * sun * lnT.z;
          // delikatny połysk woskowej powierzchni
          vec3 Hh = normalize(V + uSunV); float sp = pow(clamp(dot(detail, Hh), 0., 1.), 26.);
          reflectedLight.directDiffuse += uSunCol * sp * .045 * sun * step(.0001, lum);`);
    };
    materials.push(m);

    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    dm.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uLC: uni.uLC }, shared);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#define OAK_SHADOW\n#include <common>${LEAF_VERT_PARS}${WIND_GLSL}`)
        .replace('#include <begin_vertex>', `${LEAF_SCALE}${LEAF_MOVE}${LEAF_ATLAS}`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n uniform sampler2D uLC; varying vec2 vUv2;')
        .replace('#include <map_fragment>', 'if(texture2D(uLC, vUv2).a < .42) discard;');
    };
    materials.push(dm);
    return { m, dm };
  }

  /* ── niebo: gradient, miękkie chmury, daleki las; malowane raz na GPU ── */
  function makeSky(pal){
    const rt = new THREE.WebGLRenderTarget(2048, 1024, { depthBuffer: false });
    rt.texture.minFilter = THREE.LinearFilter; rt.texture.generateMipmaps = false;
    const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { D: { value: pal.dark ? 1 : 0 }, uSpr: { value: curSeason().spr }, uAut: { value: curSeason().aut }, uSnow: { value: curSeason().snow } },
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `varying vec2 v; uniform float D; uniform float uSpr; uniform float uAut; uniform float uSnow;
        float h(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
          return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
        float fb(vec3 p){ float s = 0., a = .5; for(int i = 0; i < 6; i++){ s += a * n(p); p = p * 2.03 + 1.7; a *= .5; } return s; }
        void main(){
          float az = (v.x) * 6.283185, el = (v.y - .5) * 3.14159265; vec3 d = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az));
          float y = max(d.y, 0.);
          vec3 dayTop = vec3(.235,.455,.735), dayMid = vec3(.545,.725,.870), dayLow = vec3(.880,.905,.885);
          dayTop = mix(dayTop, vec3(.235,.420,.660), uAut); dayMid = mix(dayMid, vec3(.620,.740,.840), uAut); dayLow = mix(dayLow, vec3(.945,.895,.800), uAut);
          dayTop = mix(dayTop, vec3(.470,.590,.720), uSnow); dayMid = mix(dayMid, vec3(.690,.770,.850), uSnow); dayLow = mix(dayLow, vec3(.890,.910,.930), uSnow);
          vec3 c = mix(dayLow, dayMid, smoothstep(0., .20, y)); c = mix(c, dayTop, smoothstep(.12, .85, y));
          vec3 nt = mix(vec3(.135,.185,.235), vec3(.055,.090,.150), smoothstep(0., .22, y)); nt = mix(nt, vec3(.018,.032,.070), smoothstep(.15, .8, y));
          c = mix(c, nt, D);
          // chmury kłębiaste
          vec3 q = d / (d.y + .16) * 1.05; float f = fb(vec3(q.xz * 1.15, .3)) + .22 * fb(vec3(q.xz * 4.2, 2.1)) - .11;
          float cov = smoothstep(.52 - .09 * uSnow, .78 - .06 * uSnow, f) * smoothstep(.015, .16, d.y); float lit = smoothstep(.50, .90, fb(vec3(q.xz * 1.15 + vec2(-.16, .12), .3)) + .1);
          vec3 cl = mix(vec3(.995,.990,.975), vec3(.780,.815,.850), lit); cl = mix(cl, vec3(.115,.140,.185), D);
          c = mix(c, cl, cov * mix(.88, .55, D));
          // gwiazdy i księżyc
          if(D > .5){ vec3 g = d * 170.; vec3 ig = floor(g); float s = h(ig); float r = length(fract(g) - .5); c += vec3(.85,.9,1.) * step(.990, s) * smoothstep(.22, .0, r) * (.35 + .65 * fract(s * 997.)) * smoothstep(.05, .3, d.y) * (1. - cov);
            vec3 md = normalize(vec3(-.55, .52, -.62)); float mm = dot(d, md); c += vec3(.95,.93,.82) * smoothstep(.99935, .99965, mm) * (.75 + .35 * n(d * 60.)); c += vec3(.16,.19,.24) * pow(max(mm, 0.), 60.); }
          vec3 gr = mix(vec3(.640,.720,.640), vec3(.060,.085,.095), D); float dn = clamp(-d.y, 0., 1.); vec3 vq = vec3(d.xz / (dn + .05), 1.) * 1.4;
          gr = mix(gr, mix(vec3(.820,.860,.900), vec3(.130,.165,.210), D), uSnow);
          gr = mix(gr, mix(mix(mix(vec3(.420,.520,.315), vec3(.540,.470,.270), uAut), vec3(.740,.790,.840), uSnow), mix(vec3(.030,.048,.040), vec3(.095,.120,.155), uSnow), D) * (.82 + .36 * fb(vq)), smoothstep(.02, .32, dn)); c = mix(c, gr, smoothstep(.0, -.012, d.y));
          gl_FragColor = vec4(c, 1.);
        }` });
    const sc = new THREE.Scene(), cm = new THREE.Camera(), g = new THREE.PlaneGeometry(2, 2);
    sc.add(new THREE.Mesh(g, m));
    const oe = renderer.outputEncoding; renderer.outputEncoding = THREE.LinearEncoding;
    renderer.setRenderTarget(rt); renderer.render(sc, cm); renderer.setRenderTarget(null); renderer.outputEncoding = oe;
    g.dispose(); m.dispose();
    textures.push(rt);
    rt.texture.encoding = THREE.sRGBEncoding;
    rt.texture.wrapS = THREE.RepeatWrapping;
    const sg = new THREE.SphereGeometry(900, 48, 32); geometries.push(sg);
    const mm = new THREE.MeshBasicMaterial({ map: rt.texture, side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false }); materials.push(mm);
    const mesh = new THREE.Mesh(sg, mm); mesh.renderOrder = -10; mesh.frustumCulled = false;
    mesh.onBeforeRender = (r, s, c) => { mesh.position.copy(c.position); mesh.updateMatrixWorld(); mesh.modelViewMatrix.multiplyMatrices(c.matrixWorldInverse, mesh.matrixWorld); };
    const grp = new THREE.Group(); grp.add(mesh); grp.add(makeTreeline(pal));
    return grp;
  }

  /* daleki las: trzy plany koron drzew w powietrznej mgle, osobny pas o wysokiej rozdzielczości */
  function makeTreeline(pal){
    const w = Math.min(8192, renderer.capabilities.maxTextureSize), rt = new THREE.WebGLRenderTarget(w, 256, { depthBuffer: false });
    rt.texture.generateMipmaps = false; rt.texture.minFilter = THREE.LinearFilter;
    const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { D: { value: pal.dark ? 1 : 0 }, uSpr: { value: curSeason().spr }, uAut: { value: curSeason().aut }, uSnow: { value: curSeason().snow } },
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `varying vec2 v; uniform float D; uniform float uSpr; uniform float uAut; uniform float uSnow;
        float h(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float n2(vec2 p, float per){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); float a = mod(i.x, per), b = mod(i.x + 1., per); return mix(mix(h2(vec2(a,i.y)),h2(vec2(b,i.y)),f.x),mix(h2(vec2(a,i.y+1.)),h2(vec2(b,i.y+1.)),f.x),f.y); }
        // korony drzew jako kopuły o losowej wysokości; zwraca (wysokość, względna pozycja w koronie)
        vec2 crowns(float x, float n, float sd){ float best = .001, q = 0.; float i0 = floor(x * n);
          for(int k = -2; k <= 2; k++){ float i = mod(i0 + float(k), n), c = (i0 + float(k) + .5 + (h(i + sd) - .5) * .9) / n; float r = (.75 + .75 * h(i + sd + 3.)) / n, hh = .45 + .55 * h(i + sd + 7.); float u = (x - c) / r; if(abs(u) < 1.){ float y = hh * pow(1. - pow(abs(u), 2.4), .55); if(y > best){ best = y; q = u; } } }
          return vec2(best, q); }
        void main(){
          float el = max(0., (v.y - .32) / .68); vec4 o = vec4(0.);
          for(int k = 2; k >= 0; k--){ float fk = float(k), n = 620. + fk * 150. + fk * fk * 120.; vec2 c = crowns(v.x, n, fk * 41.);
            float roll = .10 + .12 * fk + (.13 + .07 * fk) * n2(vec2(v.x * (7. + fk * 2.), fk), 7. + fk * 2.);
            float top = roll + (.15 - .030 * fk) * c.x + .060 * n2(vec2(v.x * 90., fk + 5.), 90.) + .020 * n2(vec2(v.x * 2600., el * 50.), 2600.);
            float e = smoothstep(top + .006, top - .006, el);
            vec3 near = mix(vec3(.245,.345,.205), vec3(.030,.046,.046), D), far = mix(vec3(.620,.715,.735), vec3(.085,.118,.155), D);
            float hu = n2(vec2(v.x * 1500., fk * 3. + 1.), 1500.); vec3 an = mix(vec3(.640,.440,.150), vec3(.560,.270,.110), smoothstep(.35, .75, hu)); an = mix(an, vec3(.330,.380,.190), smoothstep(.62, .30, n2(vec2(v.x * 800., fk + 8.), 800.)) * .8); an = mix(vec3(.430,.400,.240), an, smoothstep(top - .16, top - .02, el) * (.85 - .2 * fk));
            near = mix(near, mix(an, an * .16, D), uAut); near = mix(near, near * vec3(1.45, 1.28, 1.0), uSpr * (1. - D * .6));
            near = mix(near, mix(vec3(.400,.410,.420), vec3(.060,.072,.088), D) + (vec3(.20,.215,.23) * (1. - .75 * D)) * smoothstep(top - .06, top, el) * (.45 + .9 * n2(vec2(v.x * 2200., el * 40.), 2200.)), uSnow);
            vec3 tr = mix(near, far, .30 + fk * .27);
            float lit = mix(.5, smoothstep(-.9, .7, -c.y), smoothstep(top - .10, top, el)) * .34 + .66 * smoothstep(top - .20, top, el); lit *= .75 + .5 * n2(vec2(v.x * 1700., el * 60.), 1700.);
            tr *= mix(.74, 1.16, lit * (1. - fk * .25) + fk * .12); tr = mix(tr, far, .30 * (1. - smoothstep(0., .22, el)));
            o = mix(o, vec4(tr, 1.), e); }
          gl_FragColor = o;
        }` });
    const sc = new THREE.Scene(), g = new THREE.PlaneGeometry(2, 2); sc.add(new THREE.Mesh(g, m));
    const oe = renderer.outputEncoding; renderer.outputEncoding = THREE.LinearEncoding;
    renderer.setRenderTarget(rt); renderer.render(sc, new THREE.Camera()); renderer.setRenderTarget(null); renderer.outputEncoding = oe;
    g.dispose(); m.dispose(); textures.push(rt); rt.texture.encoding = THREE.sRGBEncoding; rt.texture.wrapS = THREE.RepeatWrapping; rt.texture.anisotropy = 4;
    const R = 880, cg = new THREE.CylinderGeometry(R, R, R * 0.128, 96, 1, true); cg.translate(0, R * 0.128 / 2 - R * 0.046, 0); geometries.push(cg);
    const mm = new THREE.MeshBasicMaterial({ map: rt.texture, side: THREE.BackSide, transparent: true, depthWrite: false, toneMapped: false, fog: false }); materials.push(mm);
    const mesh = new THREE.Mesh(cg, mm); mesh.renderOrder = -9; mesh.frustumCulled = false;
    mesh.onBeforeRender = (r, s, c) => { mesh.position.set(c.position.x, Math.max(0, c.position.y * 0.98), c.position.z); mesh.updateMatrixWorld(); mesh.modelViewMatrix.multiplyMatrices(c.matrixWorldInverse, mesh.matrixWorld); };
    return mesh;
  }

  /* ── teren: łąka, naturalny przekrój gleby z poziomami, kamienie, trawa ── */
  const CUT_Z = -1.65;
  function makeTerrain(grp, pal, ctx){
    const rnd = mulberry32(8123), hill = ctx.hill, A = ASSET.tex;
    // A) łąka
    const W = 1900, Dp = 860, sx = 170, sz = 90;
    const g = new THREE.PlaneGeometry(1, 1, sx, sz); const p = g.attributes.position;
    for(let i = 0; i < p.count; i++){
      const u = p.getX(i) * 2, v = 0.5 - p.getY(i);               // zagęszczenie przy drzewie
      const x = Math.sign(u) * Math.pow(Math.abs(u), 2.3) * W / 2, z = CUT_Z - Math.pow(v, 2.3) * Dp;
      p.setXYZ(i, x, hill(x, z), z);
    }
    for(let i = 0, a = g.index.array; i < a.length; i += 3){ const q = a[i]; a[i] = a[i + 1]; a[i + 1] = q; }
    g.computeVertexNormals(); geometries.push(g);
    const gm = new THREE.MeshLambertMaterial({ color: 0xffffff }); materials.push(gm);
    gm.onBeforeCompile = sh => {
      sh.uniforms.uSoil = { value: A.soil_c }; sh.uniforms.uSN = { value: A.soil_n }; sh.uniforms.uD = { value: pal.dark ? 1 : 0 }; Object.assign(sh.uniforms, { uSpr: U.uSpr, uAut: U.uAut, uSnow: U.uSnow, uCr: { value: new THREE.Vector2(ctx.Rx, ctx.Rz) } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vW;').replace('#include <begin_vertex>', 'vec3 transformed = position; vW = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vW; uniform sampler2D uSoil; uniform sampler2D uSN; uniform float uD; uniform vec2 uCr; uniform float uSpr; uniform float uAut; uniform float uSnow;`)
        .replace('#include <map_fragment>', `
          float a = texture2D(uSN, vW.xz * .021).z, b = texture2D(uSN, vW.zx * .087).z, c2 = mix(texture2D(uSN, vW.xz * .41).z, texture2D(uSN, mat2(.8, .6, -.6, .8) * vW.xz * .157).z, .6), m3 = texture2D(uSN, vW.xz * .0061).z;
          vec3 gr = mix(vec3(.026,.052,.011), vec3(.066,.104,.022), clamp(a * .9 + b * .5 - .15, 0., 1.)); gr = mix(gr, vec3(.120,.126,.040), smoothstep(.45, .85, m3 + .3 * b) * .45); gr *= .70 + .62 * c2;
          gr = mix(gr, gr * vec3(1.18, 1.34, .95), uSpr); gr = mix(gr, mix(gr, vec3(.150,.118,.036) * (.6 + .8 * c2), .55), uAut);
          float carpet = smoothstep(1.25, .30, length(vW.xz / uCr)) * smoothstep(.08, .40, c2 * .7 + b * .45); gr = mix(gr, mix(vec3(.235,.105,.022), vec3(.330,.185,.030), c2) * (.55 + .7 * a), uAut * carpet * .92);
          float rt = length((vW.xz - vec2(0., -2.)) * vec2(1., 1.2)); float bare = smoothstep(11., 4.2, rt + 5. * (b - .4));
          gr = mix(gr, texture2D(uSoil, vW.xz * .11).rgb * vec3(.62,.58,.50), bare * .85);
          float far = smoothstep(40., 420., length(vW.xz)); gr = mix(gr, mix(mix(vec3(.098,.150,.060), vec3(.120,.190,.065), uSpr), vec3(.150,.140,.060), uAut), far * .8);
          float sh = smoothstep(.10, .34, a * .55 + b * .45 + .14 + .25 * smoothstep(5., 26., rt)) ; float dune = texture2D(uSN, vW.xz * vec2(.0135, .034)).z * .6 + texture2D(uSN, vW.zx * vec2(.052, .019)).z * .4; gr = mix(gr, mix(vec3(.30,.365,.47), vec3(.60,.635,.68), smoothstep(.22, .62, dune + .12 * c2)), uSnow * max(sh, far)); gr = mix(gr, mix(mix(vec3(.170,.215,.165), vec3(.52,.58,.65), uSnow), vec3(.040,.055,.058) * (1. + 1.6 * uSnow), uD), smoothstep(260., 850., length(vW.xz)) * .85);
          gr = mix(gr, vec3(dot(gr, vec3(.3,.5,.2))) * mix(vec3(.66,.84,.62), vec3(1.06,1.0,.93), uSnow), uD * mix(.62, .8, uSnow)) * mix(1., .55 - .10 * uSnow, uD); diffuseColor.rgb = gr;`);
    };
    const mg = new THREE.Mesh(g, gm); mg.receiveShadow = true; grp.add(mg);

    // B) ściana wykopu
    const wallZ = (x, d) => CUT_Z + Math.min(1, d / 1.2) * (0.62 * noise3(x * 0.11, d * 0.14, 3.3) + 0.34 * noise3(x * 0.33, d * 0.4, 8.1) + 0.15 * noise3(x, d * 1.1, 1.1) - 0.25 * Math.exp(-d * 0.9));
    const depth = ctx.depth, wx = 260, wy = 46;
    const wg = new THREE.PlaneGeometry(1, 1, wx, wy), q = wg.attributes.position, dep = new Float32Array(q.count);
    for(let i = 0; i < q.count; i++){
      const u = q.getX(i) * 2, v = 0.5 - q.getY(i), x = Math.sign(u) * Math.pow(Math.abs(u), 1.55) * W / 2, d = Math.pow(v, 1.35) * depth, top = hill(x, CUT_Z);
      const z = wallZ(x, d);
      q.setXYZ(i, x, top - d, z); dep[i] = d;
    }
    wg.setAttribute('aDep', new THREE.BufferAttribute(dep, 1)); wg.computeVertexNormals(); geometries.push(wg);
    const wm = new THREE.MeshLambertMaterial({ color: 0xffffff }); materials.push(wm);
    wm.onBeforeCompile = sh => {
      sh.uniforms.uSoil = { value: A.soil_c }; sh.uniforms.uSN = { value: A.soil_n }; sh.uniforms.uD = { value: pal.dark ? 1 : 0 }; sh.uniforms.uSnow = U.uSnow;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n attribute float aDep; varying vec3 vW; varying float vD;').replace('#include <begin_vertex>', 'vec3 transformed = position; vW = position; vD = aDep;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vW; varying float vD; uniform sampler2D uSoil; uniform sampler2D uSN; uniform float uD; uniform float uSnow; vec3 sN;`)
        .replace('#include <map_fragment>', `
          vec2 q = vW.xy / 15.; vec3 t1 = texture2D(uSoil, q).rgb, t2 = texture2D(uSoil, q.yx * .37 + .3).rgb; vec3 m1 = texture2D(uSN, q).xyz, m2 = texture2D(uSN, q * 2.7 + .4).xyz; float big = texture2D(uSN, vW.xy * .009 + .7).z;
          vec2 qb = mat2(.829, .559, -.559, .829) * q * .73 + .17; float mk = smoothstep(.38, .58, texture2D(uSN, vW.xy * .0131 + .2).z); t1 = mix(t1, texture2D(uSoil, qb).rgb, mk); m1 = mix(m1, texture2D(uSN, qb).xyz, mk);
          sN = vec3(m1.xy + m2.xy * .7 - .85, 0.);
          float d = vD + (big - .45) * 7. + (m1.z - .4) * 1.1;
          vec3 hum = vec3(.085,.058,.038), loam = vec3(.335,.225,.135), clay = vec3(.430,.285,.160), deep = vec3(.300,.215,.145);
          vec3 hz = mix(hum, loam, smoothstep(1.4, 5.5, d)); hz = mix(hz, clay, smoothstep(8., 15., d)); hz = mix(hz, deep, smoothstep(22., 42., d));
          hz *= .74; hz *= 1. + .10 * sin(d * 1.1 + big * 9.) * smoothstep(5., 12., d);
          float l1 = dot(t1, vec3(.33)), l2 = dot(t2, vec3(.33));
          vec3 col = hz * (.32 + 2.7 * l1) * (.55 + 1.7 * l2); col = mix(col, t1 * 1.1, .22);
          col *= mix(.55, 1., smoothstep(.10, .55, m1.z)) * mix(.62, 1., smoothstep(.0, 2.2, vD));
          col = mix(col, vec3(.60,.65,.72), uSnow * smoothstep(.62, .22, vD + .55 * (big - .45) + .35 * (m1.z - .4)));
          diffuseColor.rgb = col * mix(1.15, .85, uD);`)
        .replace('#include <normal_fragment_maps>', `vec3 wxV = normalize((viewMatrix * vec4(1.,0.,0.,0.)).xyz), wyV = normalize((viewMatrix * vec4(0.,1.,0.,0.)).xyz); normal = normalize(normal + (wxV * sN.x + wyV * sN.y) * 1.15);`);
    };
    const mw = new THREE.Mesh(wg, wm); mw.receiveShadow = true; grp.add(mw);

    // C) kamienie osadzone w ścianie
    const sgeo = new THREE.IcosahedronGeometry(1, 3), sp = sgeo.attributes.position;
    for(let i = 0; i < sp.count; i++){ const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), k = 1 + 0.34 * noise3(x * 1.1 + 4, y * 1.1, z * 1.1) + 0.10 * noise3(x * 3.1, y * 3.1, z * 3.1 + 2); sp.setXYZ(i, x * k, y * k * 0.74, z * k * 0.8); }
    sgeo.computeVertexNormals(); geometries.push(sgeo);
    { const nn = sgeo.attributes.normal, K = new Map(), key = i => `${Math.round(sp.getX(i) * 400)},${Math.round(sp.getY(i) * 400)},${Math.round(sp.getZ(i) * 400)}`; for(let i = 0; i < sp.count; i++){ const k = key(i), a = K.get(k) || [0, 0, 0]; a[0] += nn.getX(i); a[1] += nn.getY(i); a[2] += nn.getZ(i); K.set(k, a); } for(let i = 0; i < sp.count; i++){ const a = K.get(key(i)), l = Math.hypot(a[0], a[1], a[2]) || 1; nn.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); } }
    const sm = new THREE.MeshLambertMaterial({ color: 0xffffff }); materials.push(sm);
    sm.onBeforeCompile = sh => {
      sh.uniforms.uSN = { value: A.soil_n };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vO;').replace('#include <begin_vertex>', 'vec3 transformed = position; vO = position + instanceMatrix[3].xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vO; uniform sampler2D uSN;').replace('#include <map_fragment>', 'float sa = texture2D(uSN, vO.xy * .31).z, sb = texture2D(uSN, vO.yz * 1.1).z; diffuseColor.rgb *= (.55 + .55 * sa + .35 * sb);');
    };
    const nS = 210, si = new THREE.InstancedMesh(sgeo, sm, nS), cs = ['#8b8273', '#7b6f60', '#a2937c', '#6f675d', '#94826a'];
    for(let i = 0; i < nS; i++){
      const x = (rnd() - 0.5) * (i < 130 ? 120 : 420), d = 1.8 + Math.pow(rnd(), 0.8) * Math.min(depth - 6, 58), s = (0.16 + Math.pow(rnd(), 4) * 1.35) * (0.7 + d * 0.016);
      _tmpPos.set(x, hill(x, CUT_Z) - d, wallZ(x, d) - s * 0.18); _tmpEuler.set(rnd() * 6, rnd() * 6, (rnd() - 0.5) * 0.9); _tmpQuat.setFromEuler(_tmpEuler); _tmpScale.set(s * (1 + rnd() * 0.5), s, s);
      si.setMatrixAt(i, _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale)); si.setColorAt(i, lc(cs[i % 5]).multiplyScalar(pal.dark ? 0.8 : 1.15));
    }
    si.castShadow = si.receiveShadow = true; grp.add(si);

    // D) źdźbła trawy: gęste przy krawędzi wykopu i wokół pnia
    const bp = [], bn = [], bi = [], bh = []; const br = mulberry32(55);
    for(let k = 0; k < 6; k++){
      const a = br() * 6.28, r = br() * 0.30, h = 0.55 + br() * 0.75, w = 0.022 + br() * 0.022, l = 0.12 + br() * 0.42, c = Math.cos(a), s = Math.sin(a), x0 = Math.cos(br() * 6.28) * r, z0 = Math.sin(br() * 6.28) * r, b = bp.length / 3;
      for(let t = 0; t < 4; t++){ const f = t / 3, ww = w * (1 - f * 0.96), yy = h * f * (1 - 0.18 * f), o = l * f * f; if(t < 3){ bp.push(x0 + c * o - s * ww, yy, z0 + s * o + c * ww, x0 + c * o + s * ww, yy, z0 + s * o - c * ww); bn.push(c * 0.35, 0.9, s * 0.35, c * 0.35, 0.9, s * 0.35); bh.push(f, f); } else { bp.push(x0 + c * o, yy, z0 + s * o); bn.push(c * 0.35, 0.9, s * 0.35); bh.push(1); } }
      bi.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4, b + 3, b + 5, b + 4, b + 4, b + 5, b + 6);
    }
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); tg.setAttribute('normal', new THREE.Float32BufferAttribute(bn, 3)); tg.setAttribute('aH', new THREE.Float32BufferAttribute(bh, 1)); tg.setIndex(bi); geometries.push(tg);
    const tm = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }); materials.push(tm);
    tm.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uTime: U.uTime, uWind: U.uWind, uSpr: U.uSpr, uAut: U.uAut, uSnow: U.uSnow });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n attribute float aH; varying float vH; uniform float uTime; uniform float uWind; uniform float uSnow; uniform float uSpr;')
        .replace('#include <begin_vertex>', 'vec3 transformed = position * (1. - .48 * uSnow + .10 * uSpr); vH = aH; transformed.x += aH * aH * uWind * .10 * sin(uTime * 1.7 + instanceMatrix[3].x * .5 + instanceMatrix[3].z * .3);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying float vH; uniform float uSpr; uniform float uAut; uniform float uSnow;').replace('#include <map_fragment>', 'diffuseColor.rgb *= mix(vec3(.30,.34,.28), vec3(1.18,1.12,.92), vH);')
        .replace('#include <alphatest_fragment>', 'vec3 gl0 = diffuseColor.rgb; diffuseColor.rgb = mix(diffuseColor.rgb, gl0 * vec3(1.12, 1.30, .95), uSpr); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34,.25,.085) * (.25 + 2.2 * gl0.g), uAut * .72); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.16,.14,.08), vec3(.56,.61,.68), smoothstep(.05, .55, vH)), uSnow * .9);')
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(0., 1., .25, 0.)).xyz);');
    };
    const nG = 11000, ti = new THREE.InstancedMesh(tg, tm, nG), gc = ['#4a7329', '#5c8230', '#3c6425', '#6d8b3a', '#7f8f43', '#527a2c'];
    for(let i = 0; i < nG; i++){
      const edge = i < 4200; const x = Math.sign(rnd() - 0.5) * Math.pow(rnd(), 1.5) * (edge ? 190 : 130), z = edge ? CUT_Z + 0.12 - Math.pow(rnd(), 1.6) * 2.2 : CUT_Z - 1 - Math.pow(rnd(), 1.5) * 78;
      const rt = Math.hypot(x, (z + 2) * 1.2); const near = sstep(3.4, 7.5, rt); const s = (rt < 3.9 ? 0 : 1) * (0.55 + rnd() * 0.75) * (0.45 + 0.55 * near) * (edge ? 0.95 : 1.05 + (-z) * 0.006);
      _tmpPos.set(x, hill(x, Math.min(z, CUT_Z)) - 0.05, z); _tmpEuler.set(edge && z > CUT_Z - 0.5 ? 0.35 + rnd() * 0.75 : (rnd() - 0.5) * 0.2, edge ? (rnd() - 0.5) * 1.5 : rnd() * 6.28, (rnd() - 0.5) * 0.2); _tmpQuat.setFromEuler(_tmpEuler); _tmpScale.set(s * 1.25, s, s * 1.25);
      ti.setMatrixAt(i, _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale)); ti.setColorAt(i, lc(gc[Math.floor(rnd() * 6)]).multiplyScalar((0.75 + rnd() * 0.5) * (pal.dark ? 0.42 : 1)));
    }
    ti.receiveShadow = true; grp.add(ti);
    return { wallZ };
  }

  /* spadający listek – ten sam klapowany kształt co w koronie */
  function makeSingleDriftLeafTexture(){
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d');
    c.translate(64, 122); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, 0);
    const P = []; for(let i = 0; i <= 60; i++){ const t = i / 60, e = 34 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(t, 1.25) * 0.99 + 0.005)), 0.75), lob = 0.5 + 0.5 * Math.cos((t * 4.1 + 0.15) * 6.283); P.push([e * (1 - 0.5 * Math.pow(1 - lob, 1.2)) * (t > 0.9 ? 0.9 : 1), -t * 112]); }
    for(const [x, y] of P) c.lineTo(-x, y - x * 0.25); for(const [x, y] of P.reverse()) c.lineTo(x, y - x * 0.25); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(70,80,30,.55)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 4); c.lineTo(0, -104); c.stroke();
    const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding; textures.push(tex); return tex;
  }

  /* ═══ PORY ROKU ═══
     Jedno drzewo, cztery stroje: przejście jest płynne, bo pory to tylko uniformy w shaderach
     (barwa i gęstość listowia, śnieg na konarach i łące, źdźbła), a nie osobne modele. */
  const SEASONS = {
    spring: { spr: 1, aut: 0, snow: 0, keep: 0.74, drift: 0,   sun: '#fff3da', sunI: 3.0, sky: '#cfe5f8', gnd: '#a9b87c', hemiI: 1.22 },
    summer: { spr: 0, aut: 0, snow: 0, keep: 1.00, drift: 26,  sun: '#fff0d2', sunI: 3.1, sky: '#cfe3f6', gnd: '#a8a878', hemiI: 1.18 },
    autumn: { spr: 0, aut: 1, snow: 0, keep: 0.86, drift: 170, sun: '#ffdfae', sunI: 3.1, sky: '#d3dff0', gnd: '#b08f5c', hemiI: 1.12 },
    winter: { spr: 0, aut: 0, snow: 1, keep: 0.045, drift: 0,  sun: '#fff0de', sunI: 2.0, sky: '#cddcf0', gnd: '#c3ccd8', hemiI: 1.05 },
  };
  const SEASON_KEY = 'drzewo3d_pora';
  const curSeason = () => SEASONS[cfg.season] || SEASONS.summer;
  let skyGroup = null, hemiLight = null, snowPts = null, litterInst = null, flowerInst = null, seasonMoving = false;
  const _c1 = new THREE.Color();
  try{ const s = localStorage.getItem(SEASON_KEY); if(s && SEASONS[s]) cfg.season = s; }catch(_){}

  function seasonLightsTo(k, dark){
    const s = curSeason();
    if(sunLight){ sunLight.color.lerp(_c1.copy(lc(dark ? '#b9d0f5' : s.sun)), k); sunLight.intensity += ((dark ? (s.snow ? 1.35 : 1.9) : s.sunI) - sunLight.intensity) * k; }
    if(hemiLight){
      hemiLight.color.lerp(_c1.copy(lc(dark ? '#8fb2dd' : s.sky)), k); hemiLight.groundColor.lerp(_c1.copy(lc(dark ? (s.snow ? '#6d7c92' : '#4c5245') : s.gnd)), k);
      hemiLight.intensity += ((dark ? (s.snow ? 0.85 : 1.20) : s.hemiI) - hemiLight.intensity) * k;
    }
  }
  function applySeasonNow(){
    const s = curSeason();
    U.uSpr.value = s.spr; U.uAut.value = s.aut; U.uSnow.value = s.snow; seasonMoving = false;
    seasonLightsTo(1, isDark()); seasonProps();
  }
  function seasonProps(){
    if(driftInst){
      const s = curSeason(); driftInst.count = Math.min(driftData.length, s.drift);
      const dc = s.aut ? ['#d18f22', '#c05f1c', '#a8451b', '#d6a234', '#85522a'] : ['#8a9a3a', '#b58a35', '#6f8c33', '#a4672c'];
      for(let i = 0; i < driftData.length; i++) driftInst.setColorAt(i, lc(dc[i % dc.length]).multiplyScalar(isDark() ? 0.6 : 1.2));
      driftInst.instanceColor.needsUpdate = true;
    }
    const near = (u) => u.value > 0.004;
    if(litterInst) litterInst.visible = near(U.uAut);
    if(flowerInst) flowerInst.visible = near(U.uSpr);
    if(snowPts) snowPts.visible = near(U.uSnow);
  }
  function stepSeason(dt){
    if(!seasonMoving) return;
    const s = curSeason(), k = 1 - Math.exp(-2.6 * dt); let far = 0;
    for(const [u, v] of [[U.uSpr, s.spr], [U.uAut, s.aut], [U.uSnow, s.snow]]){ u.value += (v - u.value) * k; if(Math.abs(v - u.value) < 0.006) u.value = v; far = Math.max(far, Math.abs(v - u.value)); }
    seasonLightsTo(k, isDark()); seasonProps();
    if(far === 0){ applySeasonNow(); if(sunLight) leafShadowDirty = true; }
    cam.dirty = true;
  }
  function setSeason(name){
    if(!SEASONS[name] || name === cfg.season) return;
    cfg.season = name;
    try{ localStorage.setItem(SEASON_KEY, name); }catch(_){}
    syncHudButtons();
    if(!active || !rootGroup) return;
    if(skyGroup){ rootGroup.remove(skyGroup); skyGroup.traverse(o => { if(o.geometry) o.geometry.dispose(); if(o.material){ if(o.material.map && o.userData.rt) o.userData.rt.dispose(); o.material.dispose(); } }); }
    skyGroup = makeSky(themePalette()); rootGroup.add(skyGroup);
    seasonMoving = true;
    applyVisualFilters();
  }

  /* dywan liści pod dębem, wiosenne kwiaty na łące i padający śnieg */
  function makeSeasonProps(grp, pal, E, hill, gy, leafTex){
    const r = mulberry32(4711);
    const nL = 6000, lg = new THREE.PlaneGeometry(0.50, 0.66); lg.rotateX(-Math.PI / 2); geometries.push(lg);
    const lm = new THREE.MeshLambertMaterial({ map: leafTex, alphaTest: 0.4, side: THREE.DoubleSide }); materials.push(lm);
    lm.onBeforeCompile = sh => { sh.uniforms.uAut = U.uAut; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n uniform float uAut;').replace('#include <begin_vertex>', 'vec3 transformed = position * smoothstep(.15, 1., uAut);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', 'normal = normalize(mix(normal, normalize((viewMatrix * vec4(0., 1., .15, 0.)).xyz), .75));'); };
    litterInst = new THREE.InstancedMesh(lg, lm, nL);
    const lcN = ['#c98320', '#b9591b', '#9c3f1b', '#cf9a30', '#7c4a22', '#a9661f'];
    for(let i = 0; i < nL; i++){
      const a = Math.PI + r() * Math.PI, q = Math.pow(r(), 0.62) * 1.12, x = Math.cos(a) * E.Rx * q, z = Math.min(CUT_Z - 0.10 - r() * 3.0, E.zC + Math.sin(a) * E.Rz * q);
      const near = Math.hypot(x, z + 2.2) < 4.4 ? 0 : 1, s = near * (0.75 + r() * 0.75);
      _tmpPos.set(x, hill(x, z) + 0.08 + r() * 0.34, z); _tmpEuler.set((r() - 0.5) * 0.7, r() * 6.28, (r() - 0.5) * 0.7); _tmpQuat.setFromEuler(_tmpEuler); _tmpScale.setScalar(s);
      litterInst.setMatrixAt(i, _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale)); litterInst.setColorAt(i, lc(lcN[i % 6]).multiplyScalar((0.7 + r() * 0.6) * (pal.dark ? 0.55 : 1)));
    }
    litterInst.receiveShadow = true; litterInst.frustumCulled = false; grp.add(litterInst);

    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d'); c.translate(32, 32); c.fillStyle = '#fff';
    for(let k = 0; k < 11; k++){ c.save(); c.rotate(k / 11 * Math.PI * 2); c.beginPath(); c.ellipse(0, -18, 5.4, 12, 0, 0, Math.PI * 2); c.fill(); c.restore(); }
    c.fillStyle = '#e2a512'; c.beginPath(); c.arc(0, 0, 8.5, 0, Math.PI * 2); c.fill();
    const ft = new THREE.CanvasTexture(cv); ft.encoding = THREE.sRGBEncoding; textures.push(ft);
    const nF = 2200, fg = new THREE.PlaneGeometry(0.44, 0.44); fg.rotateX(-0.95); geometries.push(fg);
    const fm = new THREE.MeshLambertMaterial({ map: ft, alphaTest: 0.45, side: THREE.DoubleSide }); materials.push(fm);
    fm.onBeforeCompile = sh => { Object.assign(sh.uniforms, { uSpr: U.uSpr, uTime: U.uTime, uWind: U.uWind });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n uniform float uSpr; uniform float uTime; uniform float uWind;').replace('#include <begin_vertex>', 'vec3 transformed = position * smoothstep(.1, 1., uSpr); transformed.x += .08 * uWind * sin(uTime * 1.7 + instanceMatrix[3].x * .5 + instanceMatrix[3].z * .3);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(0., 1., .3, 0.)).xyz);'); };
    flowerInst = new THREE.InstancedMesh(fg, fm, nF);
    const fc = ['#ffffff', '#fff6d8', '#ffd21f', '#ffc60a', '#ffffff', '#c9a6ff', '#ff9fc0'];
    for(let i = 0; i < nF; i++){
      // kwiaty rosną w kępach
      const gx = noise3(Math.floor(i / 22) * 0.73, 2.4, 5.1) * 210, x = gx + (r() + r() - 1) * 26, z = CUT_Z - 0.5 - Math.pow(r(), 1.5) * 75, far = Math.hypot(x, z + 2) < 5.5 ? 0 : 1, s = far * (0.55 + r() * 0.6) * (1 - z * 0.006);
      _tmpPos.set(x, hill(x, z) + 0.45 + r() * 0.45, z); _tmpEuler.set((r() - 0.5) * 0.7, (r() - 0.5) * 1.6, (r() - 0.5) * 0.5); _tmpQuat.setFromEuler(_tmpEuler); _tmpScale.setScalar(s);
      flowerInst.setMatrixAt(i, _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale)); flowerInst.setColorAt(i, lc(fc[Math.floor(Math.abs(noise3(x * 0.05, 9, z * 0.07)) * 9 + r() * 2.2) % 7]).multiplyScalar(pal.dark ? 0.4 : 1));
    }
    flowerInst.frustumCulled = false; grp.add(flowerInst);

    const nS = 3200, sp = new Float32Array(nS * 3), sr = new Float32Array(nS * 2);
    for(let i = 0; i < nS; i++){ sp[i * 3] = (r() - 0.5) * 230; sp[i * 3 + 1] = r(); sp[i * 3 + 2] = -70 + r() * 135; sr[i * 2] = r(); sr[i * 2 + 1] = r() * 6.28; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('aR', new THREE.BufferAttribute(sr, 2)); geometries.push(sg);
    const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { uTime: U.uTime, uSnow: U.uSnow, uB: { value: gy - 3 }, uH: { value: E.yt + 22 - gy }, uPx: { value: renderer.getPixelRatio() }, uD: { value: pal.dark ? 1 : 0 } },
      vertexShader: `attribute vec2 aR; uniform float uTime; uniform float uB; uniform float uH; uniform float uPx; varying float vA;
        void main(){ vec3 p = position; float f = fract(p.y - uTime * (.022 + .022 * aR.x)); p.y = uB + f * uH; p.x += sin(uTime * (.35 + .4 * aR.x) + aR.y) * 2.2 + uTime * .0; p.z += cos(uTime * .31 + aR.y) * 1.6;
          vA = smoothstep(0., .06, f) * smoothstep(1., .93, f); vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = clamp((.16 + .20 * aR.x) * 1400. / max(-mv.z, 1.), 1.6, 9.) * uPx; }`,
      fragmentShader: `uniform float uSnow; uniform float uD; varying float vA; void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .18, d) * vA * uSnow * .92; if(a < .01) discard; gl_FragColor = vec4(mix(vec3(1.), vec3(.72,.80,.92), uD), a); }` }); materials.push(sm);
    snowPts = new THREE.Points(sg, sm); snowPts.frustumCulled = false; snowPts.renderOrder = 6; grp.add(snowPts);
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     ALGORYTM PRZESTRZENNEGO UKŁADU KORONY 3D (WYPUKŁA KOPUŁA + ZRÓWNOWAŻONE ±Z!)
     ═══════════════════════════════════════════════════════════════════════════ */
  function buildLayout3D(){
    const { P, S, effParents, byb, isDivorced } = API;
    const rootId = S.root;
    if(!rootId || !P[rootId]) return { nodes: [], edges: [], couples: [], genBounds: new Map(), counts: { main: 0, side: 0 } };

    const maxAnc  = Math.min(S.anc || 99, 12);
    const maxDesc = Math.min(S.desc != null ? S.desc : 99, 8);
    const showSibs = !!S.sibs;
    const showFams = !!(S.sibs && S.sibFams);

    const nodes = [], edges = [], couples = [];
    const mainPlaced = new Set();
    const mainAncList = [];

    /* ── KORONA JAK U PRAWDZIWEGO DĘBU ────────────────────────────────────────
       Wysokość = pokolenie (jak dotąd), ale osoby siedzą na powierzchni i we wnętrzu
       kopulastej korony: przodkowie w linii prostej od frontu, rodziny boczne dookoła. */
    // dojrzałość: z jedną osobą drzewko jest młode, od ok. GROW_FULL osób – to okazały dąb
    const mat = (window.__TREE3D_CFG__ && window.__TREE3D_CFG__.grow) ? Math.pow(clamp((Object.keys(P).length - 1) / (GROW_FULL - 1), 0, 1), 0.55) : 1;
    const gm = (a, b) => a + (b - a) * mat;
    const TRUNK_Z = -2.25, ROOT_Z = gm(-0.75, 2.35);
    const Y1 = gm(10.6, 22.5), GSTEP = gm(5.2, 6.7), YMIN = gm(7.2, 13.4);
    const yOfGen = g => (g > 0) ? (Y1 + (g - 1) * GSTEP) : (g === 0 ? 3.0 : (GROUND_Y - 2.95 + (g + 1) * GEN_H));
    const ySide  = g => (g > 0) ? yOfGen(g) - 0.9 : gm(8.1, 16.2);

    // ile osób będzie w każdym pokoleniu – od tego zależy rozpiętość korony
    const ancCount = new Map(); let maxG = 0;
    {
      let lvl = [rootId]; const seen = new Set([rootId]);
      for(let g = 0; g < maxAnc && lvl.length; g++){
        const nx = []; for(const id of lvl) for(const q of effParents(id, S.lin)) if(P[q.id] && !seen.has(q.id)){ seen.add(q.id); nx.push(q.id); }
        if(nx.length){ maxG = g + 1; ancCount.set(g + 1, nx.length); } lvl = nx;
      }
    }
    const estTotal = new Map(ancCount);
    if(showSibs){
      const cnt = (id, g, d, seen) => { if(!P[id] || seen.has(id)) return; seen.add(id); estTotal.set(g, (estTotal.get(g) || 0) + 1); if(!showFams) return; for(const s of P[id].sp || []) if(P[s] && !seen.has(s)){ seen.add(s); estTotal.set(g, (estTotal.get(g) || 0) + 1); } if(d > 0 && g > 0) for(const k of P[id].k || []) cnt(k, g - 1, d - 1, seen); };
      const seen = new Set([rootId]); let lvl = [rootId];
      for(let g = 0; g < maxAnc && lvl.length; g++){ const nx = []; for(const id of lvl) for(const q of effParents(id, S.lin)) if(P[q.id] && !seen.has(q.id)){ seen.add(q.id); nx.push(q.id); } for(const q of nx) for(const k of P[q].k || []) cnt(k, g, 2, seen); lvl = nx; }
    }
    const yb = gm(5.9, 12.0), yt = Math.max(gm(17.0, 58), yOfGen(Math.max(1, maxG)) + (mat < 1 && !maxG ? 2 : gm(6.2, 7.5))), hC = yt - yb;
    const prof = y => { const t = clamp((y - yb) / hC, 0, 1); return t < 0.38 ? 1 - 0.36 * Math.pow((0.38 - t) / 0.38, 1.9) : Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.38) / 0.62, 2.2))); };
    let Rx = Math.max(gm(7.4, 34), hC * gm(0.56, 0.76));
    if(mat < 1) for(const [g, n] of ancCount) if(g <= 3) Rx = Math.max(Rx, n * 2.5 + 3);
    for(const [g, n] of estTotal){ const y = g > 0 ? yOfGen(g) : ySide(0), s = Math.max(0.35, prof(y)); Rx = Math.max(Rx, Math.sqrt(n * 23 / (Math.PI * 0.66 * s * s))); }
    Rx = Math.min(Rx, 78);
    const Rz = Rx * 0.66, zC = TRUNK_Z * 0.6;
    const env = { yb, yt, Rx, Rz, zC, prof, rho: (x, y, z) => { const p = Math.max(0.02, prof(y)); return Math.hypot(x / (Rx * p), (z - zC) / (Rz * p)); } };

    const envAdd = (e, d, a, b) => {
      const cur = e.get(d);
      if(!cur) e.set(d, [a, b]);
      else { if(a < cur[0]) cur[0] = a; if(b > cur[1]) cur[1] = b; }
    };
    const envMerge = (dst, src, sh) => {
      for(const [d, [a, b]] of src) envAdd(dst, d, a + sh, b + sh);
    };
    const envSep = (A, B, gap) => {
      let req = -Infinity;
      for(const [d, [, a1]] of A){
        const vb = B.get(d);
        if(vb) req = Math.max(req, a1 + gap - vb[0]);
      }
      return isFinite(req) ? req : 0;
    };

    const addNode = (id, x, y, z, gen, kind, extra) => {
      const n = Object.assign({
        key: id + '@' + nodes.length,
        id, x, y, z, gen, kind,
        isMain: (kind === 'root' || kind === 'main' || kind === 'desc' || kind === 'spouse'),
        isRootZone: (gen < 0),
        wingDir: 0,
      }, extra || {});
      nodes.push(n);
      return n;
    };

    const occupied3D = [];
    const occY = new Map();                    // zajęte pudełka pogrupowane po wysokości
    const putBox = (x, y, z, hx, hy, hz) => { const b = { x0: x - hx, x1: x + hx, y0: y - hy, y1: y + hy, z0: z - hz, z1: z + hz }; occupied3D.push(b); for(let k = Math.floor(b.y0 / 3); k <= Math.floor(b.y1 / 3); k++){ if(!occY.has(k)) occY.set(k, []); occY.get(k).push(b); } };
    const freeBox = (x, y, z, hx, hy, hz) => {
      const x0 = x - hx, x1 = x + hx, y0 = y - hy, y1 = y + hy, z0 = z - hz, z1 = z + hz;
      for(let k = Math.floor(y0 / 3); k <= Math.floor(y1 / 3); k++){ const a = occY.get(k); if(a) for(const b of a) if(x0 < b.x1 && x1 > b.x0 && y0 < b.y1 && y1 > b.y0 && z0 < b.z1 && z1 > b.z0) return false; }
      return true;
    };
    // kara za zasłanianie się kart nawzajem w widoku od frontu
    const hidden = (x, y, z, hx, hy) => { let s = 0; const a = occY.get(Math.floor(y / 3)); if(a) for(const b of a){ if(x + hx * 0.7 > b.x0 && x - hx * 0.7 < b.x1 && y + hy * 0.5 > b.y0 && y - hy * 0.5 < b.y1 && Math.abs((b.z0 + b.z1) / 2 - z) < 16) s++; } return s; };
    const isWing = (cfg.cardFace === 'wing');
    const SHX = (isWing ? 0.45 : SCARD_W / 2) + 0.30, SHZ = (isWing ? SCARD_W / 2 : 0.45) + 0.55, SHY = SCARD_H / 2 + 0.22;
    const registerBox = n => { const m = n.isMain; putBox(n.x, n.y, n.z, m ? CARD_W / 2 + 0.25 : SHX, m ? CARD_H / 2 + 0.18 : SHY, m ? 0.95 : SHZ); };

    /* ── 1. PRZODKOWIE: każda osoba dostaje wycinek korony proporcjonalny do liczby swoich przodków ── */
    const upSeen = new Set([rootId]);
    const rootNode = addNode(rootId, 0, yOfGen(0), ROOT_Z, 0, 'root');
    mainPlaced.add(rootId); registerBox(rootNode);
    putBox(0, gm(3, 8), TRUNK_Z, gm(1.5, 4.6), gm(5, 10), gm(1.5, 4.6));        // pień
    const COUPLE_STEP = CARD_W + 0.62;
    const wMemo = new Map();
    const weight = (id, d) => { if(d <= 0 || !P[id]) return 0; const k = id + d; if(wMemo.has(k)) return wMemo.get(k); wMemo.set(k, 1); let s = 1; for(const q of effParents(id, S.lin)) s += weight(q.id, d - 1); wMemo.set(k, s); return s; };
    const rhoG = [0, 0.26, 0.46, 0.64, 0.79, 0.88, 0.91, 0.91, 0.90, 0.88, 0.86, 0.84, 0.82];
    const TH = 2.02;
    let level = [{ node: rootNode, a: -TH, b: TH }];
    const families = [];                       // dziecko + jego rodzice (z tego wyrasta drewno)

    for(let g = 0; g < maxAnc && level.length; g++){
      const jobs = [];
      for(const it of level){
        const pars = effParents(it.node.id, S.lin).filter(q => P[q.id] && !upSeen.has(q.id));
        pars.forEach(q => upSeen.add(q.id));
        if(!pars.length){ mainAncList.push({ id: it.node.id, node: it.node, gen: g, pars: [] }); continue; }
        jobs.push({ it, pars, mid: (it.a + it.b) / 2 });
      }
      jobs.sort((p, q) => Math.abs(p.mid) - Math.abs(q.mid));
      const next = [], yy0 = yOfGen(g + 1), rG = rhoG[Math.min(12, g + 1)];
      for(const J of jobs){
        const np = J.pars.length, hw = ((np - 1) * COUPLE_STEP + CARD_W) / 2 + 0.28, sd = hashStr(J.it.node.id);
        const jy = ((sd % 97) / 97 - 0.5) * 0.7;
        let best = null, bc = Infinity;
        const rows = (g + 1 <= 2) ? [0] : [0, 2.12, -2.12, 4.24, -4.24];
        for(const dr of [0, -0.10, 0.05, -0.20, -0.32, -0.45]){
          const rho = clamp(rG + dr, 0.12, 0.95);
          for(const dy of rows){
            const y = yy0 + jy + dy, pr = prof(y), arc = Math.max(4, Rx * pr * rho), st = 1.5 / arc;
            for(let k = 0; k <= 46; k++){
              const th = J.mid + ((k & 1) ? 1 : -1) * Math.ceil(k / 2) * st; if(Math.abs(th) > 2.9) continue;
              const x = Math.sin(th) * Rx * pr * rho, z = zC + Math.cos(th) * Rz * pr * rho;
              const c = Math.abs(th - J.mid) * arc + Math.abs(dy) * 1.1 + Math.abs(dr) * Rx * 0.75 + Math.hypot(x - J.it.node.x, (z - J.it.node.z) * 0.8) * 0.18;
              if(c >= bc) continue;
              if(!freeBox(x, y, z, hw, CARD_H / 2 + 0.16, 0.95)) continue;
              const c2 = c + hidden(x, y, z, hw, CARD_H / 2) * 5; if(c2 < bc){ bc = c2; best = { x, y, z, th }; }
            }
          }
        }
        if(!best){ const th = J.mid, R = Rx * 1.02; best = { x: Math.sin(th) * R + (sd % 13) - 6, y: yy0 + ((next.length % 5) - 2) * 2.2, z: zC + Math.cos(th) * Rz, th }; for(let q = 0; q < 60 && !freeBox(best.x, best.y, best.z, hw, CARD_H / 2 + 0.16, 0.95); q++) best.z -= 2.1; }
        const placed = J.pars.map((q, i) => {
          const n = addNode(q.id, best.x + (i - (np - 1) / 2) * COUPLE_STEP, best.y + ((hashStr(q.id) % 100) / 100 - 0.5) * 0.24, best.z, g + 1, 'main');
          mainPlaced.add(q.id); registerBox(n); return { q, node: n };
        });
        // wycinki dla rodziców
        const ws = placed.map(pp => Math.pow(weight(pp.q.id, 9), 0.62)), sum = ws.reduce((s, v) => s + v, 0); let a = J.it.a; const span = J.it.b - J.it.a;
        placed.forEach((pp, i) => { const b = a + span * ws[i] / sum; next.push({ node: pp.node, a, b }); a = b; });

        const ch = J.it.node, nodesP = placed.map(x => x.node), mx = best.x, my = (nodesP[0].y + nodesP[np - 1].y) / 2;
        const fP = placed.find(x => x.q.role === 'f'), mP = placed.find(x => x.q.role === 'm');
        const topY = ch.y + CARD_H / 2;
        if(fP && mP){
          const div = isDivorced(fP.node.id, mP.node.id), L_ = fP.node.x < mP.node.x ? fP.node : mP.node, R_ = L_ === fP.node ? mP.node : fP.node;
          couples.push({ a: fP.node, b: mP.node, x: (L_.x + R_.x) / 2, y: (L_.y + R_.y) / 2, z: best.z, gen: g + 1, kind: 'main', divorced: div });
          edges.push({ from: { x: L_.x + CARD_W / 2, y: L_.y, z: best.z }, to: { x: R_.x - CARD_W / 2, y: R_.y, z: best.z }, kind: div ? 'div' : 'mar', branch: API.BRN[ch.id], gen: g + 1, id: ch.id, isMain: true });
          edges.push({ from: { x: ch.x, y: topY, z: ch.z }, to: { x: (L_.x + R_.x) / 2, y: (L_.y + R_.y) / 2, z: best.z }, kind: 'limb', branch: API.BRN[ch.id], gen: g, id: ch.id, isMain: true });
        }
        for(const pp of placed) if(pp.q.bio || !(fP && mP && (pp === fP || pp === mP)))
          edges.push({ from: { x: ch.x, y: topY, z: ch.z }, to: { x: pp.node.x, y: pp.node.y - CARD_H / 2, z: pp.node.z }, kind: pp.q.bio ? 'bio' : 'limb', branch: API.BRN[ch.id], gen: g, id: pp.node.id, isMain: true });
        const fam = { ch, pars: nodesP, gen: g, x: mx, y: my, z: best.z, side: [] };
        families.push(fam);
        mainAncList.push({ id: ch.id, node: ch, gen: g, pars: nodesP, parMidX: mx, parMidY: my, parMidZ: best.z, fam, th: best.th });
      }
      level = next;
    }

    /* ── 2. PIEŃ (małżonek root) I KORZENIE W GŁĄB ZIEMI (potomkowie gen < 0) ── */
    const downSeen = new Set([rootId]);
    const DOWN_GAP = 1.90;
    const DOWN_SP_STEP = CARD_W + 0.80;

    function measureMainDown(pid, gen){
      const p = P[pid];
      const sps = (p.sp || []).filter(sid => P[sid] && !mainPlaced.has(sid) && !downSeen.has(sid));
      sps.forEach(sid => downSeen.add(sid));

      const selfLeft  = -CARD_W / 2;
      const selfRight = sps.length * DOWN_SP_STEP + CARD_W / 2;
      const env = new Map([[gen, [selfLeft, selfRight]]]);

      const kidBlocks = [];
      if(-gen < maxDesc){
        const rawKids = (p.k || []).filter(cid => P[cid] && !mainPlaced.has(cid) && !downSeen.has(cid)).sort(byb);
        if(rawKids.length){
          const spIndexOf = cid => {
            const cp = P[cid];
            if(!cp) return sps.length;
            const other = (cp.f === pid) ? cp.m : (cp.m === pid ? cp.f : null);
            const idx = other ? sps.indexOf(other) : -1;
            return idx >= 0 ? idx : (sps.length ? 0 : -1);
          };
          const kids = [...rawKids].sort((a, b) => (spIndexOf(a) - spIndexOf(b)) || byb(a, b));
          kids.forEach(cid => downSeen.add(cid));

          const subs = kids.map(cid => ({ cid, spIdx: spIndexOf(cid), sub: measureMainDown(cid, gen - 1) }));
          const kEnv = new Map();
          const shifts = [];
          for(let i = 0; i < subs.length; i++){
            const sh = (i === 0) ? 0 : envSep(kEnv, subs[i].sub.env, DOWN_GAP);
            shifts.push(sh);
            envMerge(kEnv, subs[i].sub.env, sh);
          }

          const anchorLocalX = sps.length ? (DOWN_SP_STEP / 2) : 0;
          const firstChildC = subs[0].sub.center + shifts[0];
          const lastChildC  = subs[subs.length - 1].sub.center + shifts[subs.length - 1];
          const kidShift = anchorLocalX - (firstChildC + lastChildC) / 2;

          for(let i = 0; i < subs.length; i++){
            kidBlocks.push({ cid: subs[i].cid, spIdx: subs[i].spIdx, sub: subs[i].sub, sh: shifts[i] + kidShift });
          }
          envMerge(env, kEnv, kidShift);
        }
      }

      return {
        pid, sps, gen, env, kidBlocks, center: 0,
        place(ox, existingNode){
          // Lekka organiczna głębia Z dla korzeni pod ziemią (±1.2), by korzenie żyły w 3D!
          const rz = (gen < 0) ? ((((hashStr(pid) % 100) / 100) - 0.5) * 1.8) : 0;
          const ry = yOfGen(gen) + ((gen < 0) ? ((((hashStr(pid + 'y') % 100) / 100) - 0.5) * 0.6) : 0);
          const parentNode = existingNode || (mainPlaced.add(pid), addNode(pid, ox, ry, rz, gen, 'desc'));
          const spNodes = [];
          const marAnchors = [];

          for(let i = 0; i < sps.length; i++){
            const sid = sps[i];
            mainPlaced.add(sid);
            const sx = ox + (i + 1) * DOWN_SP_STEP;
            const sNode = addNode(sid, sx, parentNode.y, parentNode.z, gen, 'spouse');
            const div = isDivorced(pid, sid);
            const prevX = ox + i * DOWN_SP_STEP;
            const mx = (prevX + sx) / 2;
            couples.push({ a: i === 0 ? parentNode : spNodes[i - 1], b: sNode, x: mx, y: parentNode.y, z: parentNode.z, gen, kind: 'main', divorced: div });
            edges.push({
              from: { x: prevX + CARD_W / 2, y: parentNode.y, z: parentNode.z },
              to:   { x: sx - CARD_W / 2,    y: parentNode.y, z: parentNode.z },
              kind: div ? 'div' : 'mar', branch: API.BRN[pid], gen, id: sid, isMain: true
            });
            spNodes.push(sNode);
            marAnchors.push({ x: mx, y: parentNode.y, z: parentNode.z });
          }

          for(const kb of kidBlocks){
            const cx = ox + kb.sh;
            const childNode = kb.sub.place(cx, null);
            const anc = (kb.spIdx >= 0 && marAnchors[kb.spIdx])
              ? marAnchors[kb.spIdx]
              : { x: parentNode.x, y: parentNode.y - CARD_H / 2, z: parentNode.z };
            edges.push({
              from: { x: anc.x, y: anc.y, z: anc.z },
              to:   { x: childNode.x, y: childNode.y + CARD_H / 2, z: childNode.z },
              kind: 'root', branch: API.BRN[kb.cid], gen: gen - 1, id: kb.cid, isMain: true
            });
          }
          return parentNode;
        }
      };
    }

    const downTree = measureMainDown(rootId, 0);
    downTree.place(rootNode.x, rootNode);

    /* ── 3. RODZINY BOCZNE: wolne miejsca w bryle korony, jak najbliżej własnej gałęzi ── */
    nodes.forEach(n => { if(n.gen <= 0 && n !== rootNode) registerBox(n); });
    const slotCache = new Map();
    const slotsOf = g => {
      if(slotCache.has(g)) return slotCache.get(g);
      const out = [], y0 = ySide(g), r = mulberry32(900 + g);
      const dys = g === 0 ? [0, 1.75, -1.75, 3.2] : [0, 1.75, -1.75, 3.1, -3.1];
      for(const dy of dys) for(let x = -Rx; x <= Rx; x += 1.95) for(let z = zC - Rz; z <= zC + Rz; z += 1.75){
        const X = x + (r() - 0.5) * 1.3, Z = z + (r() - 0.5) * 1.0, Y = y0 + dy + (r() - 0.5) * 0.5, q = env.rho(X, Y, Z);
        if(q > 0.93 || q < 0.16 || Y < YMIN) continue;
        if(Math.hypot(X, Z - TRUNK_Z) < (Y < yb + 8 ? gm(2.6, 6.0) : gm(1.8, 3.4))) continue;
        if(cfg.wingMode === 'back' && Z > zC + 2) continue;
        out.push({ x: X, y: Y, z: Z, q, dy: Math.abs(dy) });
      }
      slotCache.set(g, out); return out;
    };
    const findSlot = (ax, az, g, out, nearW) => {
      let best = null, bc = Infinity;
      const aq = env.rho(ax, ySide(g), az);
      for(const s of slotsOf(g)){
        if(s.used) continue;
        const d = Math.hypot(s.x - ax, (s.z - az) * 1.15) * (nearW || 1);
        let c = d + s.dy * 0.9 + Math.abs(s.q - 0.80) * 9 + Math.max(0, aq - s.q) * out * 16;
        if(d < 2.2) c += 3;
        if(c >= bc) continue;
        if(!freeBox(s.x, s.y, s.z, SHX, SHY, SHZ)){ s.miss = (s.miss || 0) + 1; if(s.miss > 2) s.used = true; continue; }
        c += hidden(s.x, s.y, s.z, SHX, SHY) * 2.6;
        if(c < bc){ bc = c; best = s; }
      }
      if(best){ best.used = true; return best; }
      // awaryjnie: pierścień tuż poza koroną
      for(let k = 0; k < 400; k++){ const th = k * 2.39996, R = 1.0 + k * 0.004, x = Math.sin(th) * Rx * R, z = zC + Math.cos(th) * Rz * R, y = ySide(g) + ((k % 3) - 1) * 1.8; if(y > YMIN - 0.4 && freeBox(x, y, z, SHX, SHY, SHZ)) return { x, y, z }; }
      return { x: ax, y: ySide(g), z: az - 6 };
    };

    const sidePlaced = new Set();
    function placeSide(pid, gen, depthLeft, anchor, fam, isFirst){
      if(sidePlaced.has(pid) || mainPlaced.has(pid) || gen < 0) return null;
      const p = P[pid]; if(!p) return null;
      const slot = findSlot(anchor.x, anchor.z, gen, isFirst ? 0.6 : 1, 1);
      sidePlaced.add(pid);
      const n = addNode(pid, slot.x, slot.y, slot.z, gen, isFirst ? 'sib' : 'sibdesc', { wingDir: slot.z >= zC ? 1 : -1 });
      registerBox(n);
      edges.push({ from: { x: anchor.x, y: anchor.y, z: anchor.z }, to: { x: n.x, y: n.y + SCARD_H / 2, z: n.z }, kind: 'sideChild', branch: API.BRN[pid], gen, id: pid, isMain: false });
      const unit = { n, kids: [], sps: [] };
      fam.side.push(unit);
      const next = { x: n.x, y: n.y - SCARD_H / 2, z: n.z };
      const sps = showFams ? (p.sp || []).filter(sid => P[sid] && !mainPlaced.has(sid) && !sidePlaced.has(sid)) : [];
      sps.forEach((sid, idx) => {
        let pos = null;
        const ord = n.x >= 0 ? [1, -1] : [-1, 1];
        for(const dz of [0, 1.0, -1.0]){ for(const sg of ord){ const x = n.x + sg * (SCARD_W + 0.62) * (Math.floor(idx / 2) + 1), z = n.z + dz; if(Math.hypot(x, z - TRUNK_Z) > gm(2.4, 5) && freeBox(x, n.y, z, SHX - 0.06, SHY, SHZ - 0.3)){ pos = { x, y: n.y, z }; break; } } if(pos) break; }
        if(!pos) for(const dy of [-1.72, 1.72]) if(n.y + dy > YMIN && freeBox(n.x, n.y + dy, n.z, SHX - 0.06, SHY - 0.05, SHZ - 0.3)){ pos = { x: n.x, y: n.y + dy, z: n.z }; break; }
        if(!pos) pos = findSlot(n.x, n.z, gen, 0, 1.6);
        sidePlaced.add(sid);
        const sn = addNode(sid, pos.x, pos.y, pos.z, gen, 'sibsp', { wingDir: n.wingDir }); registerBox(sn); unit.sps.push(sn);
        const div = isDivorced(pid, sid), mx = (n.x + sn.x) / 2, my = (n.y + sn.y) / 2, mz = (n.z + sn.z) / 2;
        couples.push({ a: n, b: sn, x: mx, y: my, z: mz, gen, kind: 'side', divorced: div });
        edges.push({ from: { x: n.x, y: n.y, z: n.z }, to: { x: sn.x, y: sn.y, z: sn.z }, kind: div ? 'div' : 'mar', branch: API.BRN[pid], gen, id: sid, isMain: false });
        if(idx === 0){ next.x = mx; next.y = my; next.z = mz; }
      });
      if(showFams && depthLeft > 0 && gen > 0){
        const kids = (p.k || []).filter(cid => P[cid] && !mainPlaced.has(cid) && !sidePlaced.has(cid)).sort(byb);
        const sub = { side: unit.kids };
        kids.forEach(cid => placeSide(cid, gen - 1, depthLeft - 1, next, sub, false));
      }
      return n;
    }

    /* inne małżeństwa przodków w linii prostej: karta tuż obok przodka,
       a przyrodnie rodzeństwo wyrasta z tamtego małżeństwa */
    const altOf = new Map();                   // id małżonka → { unit, x, y, z }
    const blood = new Set();                   // kto i tak wyrośnie przy własnych rodzicach – więzy krwi mają pierwszeństwo
    const addBlood = (id, g, d) => { if(!P[id] || g < 0 || blood.has(id + '/' + d)) return; blood.add(id + '/' + d); blood.add(id); if(d > 0 && g > 0) for(const k of P[id].k || []) addBlood(k, g - 1, d - 1); };
    if(showSibs && showFams) for(const it of mainAncList) for(const pn of it.pars) for(const k of P[pn.id].k || []) addBlood(k, it.gen, 2);
    if(showSibs && showFams) for(const fam of families) for(const an of fam.pars){
      const others = (P[an.id].sp || []).filter(sid => P[sid] && !mainPlaced.has(sid) && !sidePlaced.has(sid) && !blood.has(sid));
      const g = an.gen, out = (an.x - fam.x) >= 0 ? 1 : -1, DX = CARD_W / 2 + SCARD_W / 2 + 0.66, DY = CARD_H / 2 + SCARD_H / 2 + 0.46;
      others.forEach((sid, i) => {
        let pos = null;
        const cand = [];
        for(const dz of [0, 0.9, -0.9]) cand.push([out * (DX + i * (SCARD_W + 0.64)), 0, dz]);
        for(const dx of [out * 0.5, out * 2.4, -out * 0.9]) for(const dy of [DY, -DY]) cand.push([dx, dy, 0]);
        for(const dz of [1.8, -1.8]) cand.push([out * DX, 0, dz]);
        for(const dy of [DY, -DY]) cand.push([out * DX, dy, 0]);
        for(const c of cand) if(freeBox(an.x + c[0], an.y + c[1], an.z + c[2], SHX - 0.06, SHY - 0.05, SHZ - 0.3)){ pos = { x: an.x + c[0], y: an.y + c[1], z: an.z + c[2] }; break; }
        if(!pos) pos = findSlot(an.x, an.z, g, 0, 1.6);
        sidePlaced.add(sid);
        const sn = addNode(sid, pos.x, pos.y, pos.z, g, 'sibsp', { wingDir: pos.z >= zC ? 1 : -1, alt: true }); registerBox(sn);
        const unit = { n: sn, kids: [], sps: [], of: an };
        (fam.alts || (fam.alts = [])).push(unit);
        // łącznik: od brzegu karty do brzegu karty
        const ddx = sn.x - an.x, ddy = sn.y - an.y, flat = Math.abs(ddy) < 0.6 && Math.abs(ddx) > CARD_W / 2, sx = ddx >= 0 ? 1 : -1, sy = ddy >= 0 ? 1 : -1;
        const A = flat ? { x: an.x + sx * CARD_W / 2, y: an.y, z: an.z } : { x: an.x + clamp(ddx, -1.6, 1.6), y: an.y + sy * CARD_H / 2, z: an.z };
        const B = flat ? { x: sn.x - sx * SCARD_W / 2, y: sn.y, z: sn.z } : { x: sn.x, y: sn.y - sy * SCARD_H / 2, z: sn.z };
        const div = isDivorced(an.id, sid), m = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, z: (A.z + B.z) / 2 };
        couples.push({ a: an, b: sn, x: m.x, y: m.y, z: m.z, gen: g, kind: 'side', divorced: div });
        edges.push({ from: A, to: B, kind: div ? 'div' : 'mar', branch: API.BRN[an.id], gen: g, id: sid, isMain: false });
        altOf.set(sid, { unit, x: m.x, y: m.y, z: m.z });
      });
    }

    if(showSibs){
      const sorted = mainAncList.filter(i => i.pars.length).sort((a, b) => a.gen - b.gen || Math.abs(a.node.x) - Math.abs(b.node.x));
      for(const item of sorted){
        const set = new Set();
        for(const pn of item.pars) for(const cid of (P[pn.id].k || [])) if(P[cid] && !mainPlaced.has(cid) && !sidePlaced.has(cid)) set.add(cid);
        for(const sid of [...set].sort(byb)){
          const o = [P[sid].f, P[sid].m].find(q => q && altOf.has(q)), al = o && altOf.get(o);
          if(al){ placeSide(sid, item.gen, showFams ? 2 : 0, al, { side: al.unit.kids }, true); continue; }
          placeSide(sid, item.gen, showFams ? 2 : 0, { x: item.parMidX, y: item.pars.length >= 2 ? item.parMidY : item.parMidY - CARD_H / 2, z: item.parMidZ }, item.fam, true);
        }
      }
    }

    const genBounds = new Map();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    let cMinX = Infinity, cMaxX = -Infinity, cMinY = Infinity, cMaxY = -Infinity, cMinZ = Infinity, cMaxZ = -Infinity;
    let mainCnt = 0, sideCnt = 0;

    for(const n of nodes){
      if(n.isMain){
        mainCnt++;
        const cur = genBounds.get(n.gen);
        if(!cur) genBounds.set(n.gen, [n.x - CARD_W / 2, n.x + CARD_W / 2]);
        else { cur[0] = Math.min(cur[0], n.x - CARD_W / 2); cur[1] = Math.max(cur[1], n.x + CARD_W / 2); }
      } else {
        sideCnt++;
      }
      minX = Math.min(minX, n.x - CARD_W); maxX = Math.max(maxX, n.x + CARD_W);
      minY = Math.min(minY, n.y - CARD_H); maxY = Math.max(maxY, n.y + CARD_H);
      minZ = Math.min(minZ, n.z - SCARD_W); maxZ = Math.max(maxZ, n.z + SCARD_W);

      if(n.gen >= -1 && n.gen <= 3){
        cMinX = Math.min(cMinX, n.x - CARD_W); cMaxX = Math.max(cMaxX, n.x + CARD_W);
        cMinY = Math.min(cMinY, n.y - CARD_H); cMaxY = Math.max(cMaxY, n.y + CARD_H);
        cMinZ = Math.min(cMinZ, n.z - SCARD_W); cMaxZ = Math.max(cMaxZ, n.z + SCARD_W);
      }
    }

    // bryła drzewa (korona z liśćmi, pień, korzenie) – do kadrowania całości
    minX = Math.min(minX, -Rx); maxX = Math.max(maxX, Rx); maxY = Math.max(maxY, yt); minY = Math.min(minY, GROUND_Y - gm(6.5, 15)); minZ = Math.min(minZ, zC - Rz); maxZ = Math.max(maxZ, zC + Rz);

    if(!isFinite(cMinX)){ cMinX = minX; cMaxX = maxX; cMinY = minY; cMaxY = maxY; cMinZ = minZ; cMaxZ = maxZ; }

    return {
      nodes, edges, couples, genBounds, yOfGen, env, families, TRUNK_Z, mat,
      rootNode,
      bounds: { minX, maxX, minY, maxY, minZ, maxZ },
      coreBounds: { minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cMaxY, minZ: cMinZ, maxZ: cMaxZ },
      counts: { main: mainCnt, side: sideCnt }
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     OŚ CZASU I ŚCIEŻKA KRWI
     ═══════════════════════════════════════════════════════════════════════════ */
  function computeTimelineYears(nodes){
    tl.nodeYears.clear();
    const { P } = API;
    const genYears = new Map();
    const raw = new Map();

    for(const n of nodes){
      const p = P[n.id];
      const by = parseYearFromStr(p.b) || (p.br && API.D.R[p.br] ? API.D.R[p.br].year : null);
      const dy = parseYearFromStr(p.d) || (p.dr && API.D.R[p.dr] ? API.D.R[p.dr].year : null);
      raw.set(n.id, { by, dy, gen: n.gen });
      if(by){
        if(!genYears.has(n.gen)) genYears.set(n.gen, []);
        genYears.get(n.gen).push(by);
      }
    }

    const genMed = new Map();
    for(const [g, arr] of genYears){
      arr.sort((a, b) => a - b);
      genMed.set(g, arr[Math.floor(arr.length / 2)]);
    }
    const rootBy = (raw.get(API.S.root) && raw.get(API.S.root).by) || genMed.get(0) || 1985;

    let minY = NOW_Y;
    for(const n of nodes){
      const r = raw.get(n.id);
      let by = r.by;
      if(!by) by = genMed.has(n.gen) ? genMed.get(n.gen) : Math.round(rootBy - n.gen * 29);
      let dy = r.dy;
      if(!dy && by < 1922) dy = Math.min(NOW_Y, by + 68);
      if(by < minY) minY = by;
      tl.nodeYears.set(n.id, { by, dy });
    }

    tour.genSpanY.clear();
    for(const [g, arr] of genYears){
      arr.sort((a, b) => a - b);
      tour.genSpanY.set(g, [arr[0], arr[arr.length - 1]]);
    }

    tl.minY = Math.max(1650, Math.floor(minY / 5) * 5);
    tl.maxY = NOW_Y;
    if(tl.year < tl.minY) tl.year = tl.maxY;
    syncTimelineSliderRange();
  }

  function findKinshipPathIds(fromId, toId){
    if(!fromId || !toId || fromId === toId) return null;
    if(!nodeMap.has(fromId) || !nodeMap.has(toId)) return null;
    const { P } = API;
    const q = [fromId];
    const prev = new Map([[fromId, null]]);
    const neighbors = id => {
      const p = P[id];
      if(!p) return [];
      const arr = [];
      for(const x of [p.f, p.m, p.bf, p.bm]) if(x && nodeMap.has(x)) arr.push(x);
      for(const x of (p.k || [])) if(x && nodeMap.has(x)) arr.push(x);
      for(const x of (p.sp || [])) if(x && nodeMap.has(x)) arr.push(x);
      return arr;
    };
    while(q.length){
      const cur = q.shift();
      if(cur === toId) break;
      for(const nb of neighbors(cur)){
        if(!prev.has(nb)){ prev.set(nb, cur); q.push(nb); }
      }
    }
    if(!prev.has(toId)) return null;
    const path = [];
    for(let x = toId; x; x = prev.get(x)) path.push(x);
    path.reverse();
    return path;
  }

  function clearPathVisual(){
    if(pathGroup && rootGroup){
      rootGroup.remove(pathGroup);
      pathGroup.traverse(ch => {
        if(ch.geometry) try{ ch.geometry.dispose(); }catch(_){}
        if(ch.material) try{ ch.material.dispose(); }catch(_){}
      });
    }
    pathGroup = null; pathPulseMesh = null; pathCurve = null; pathNodeIds = null;
  }

  function buildKinshipPathVisual(targetId){
    clearPathVisual();
    if(!cfg.pathMode || !rootGroup || !targetId || targetId === API.S.root){
      updateBanner();
      applyVisualFilters();
      return;
    }
    const ids = findKinshipPathIds(API.S.root, targetId);
    if(!ids || ids.length < 2){
      updateBanner();
      applyVisualFilters();
      return;
    }

    pathNodeIds = new Set(ids);
    const pal = themePalette();
    const pts = ids.map(id => {
      const n = nodeMap.get(id)[0].node;
      return new THREE.Vector3(n.x, n.y, n.z + (n.isMain ? 0.24 : 0));
    });

    pathCurve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.28);
    pathGroup = new THREE.Group();

    const tubeGeo = new THREE.TubeGeometry(pathCurve, Math.max(36, ids.length * 16), 0.19, 8, false);
    const tubeMat = new THREE.MeshBasicMaterial({ color: lc(pal.goldBright), transparent: true, opacity: 0.94, toneMapped: false, depthTest: false });
    const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat); tubeMesh.renderOrder = 20;      // złota nić widoczna także przez listowie
    pathGroup.add(tubeMesh);

    const wpGeo = new THREE.SphereGeometry(0.30, 12, 10);
    const wpMat = new THREE.MeshBasicMaterial({ color: lc(pal.goldBright), toneMapped: false });
    for(const pt of pts){
      const sp = new THREE.Mesh(wpGeo, wpMat);
      sp.position.copy(pt);
      pathGroup.add(sp);
    }

    const pulseGeo = new THREE.SphereGeometry(0.46, 14, 12);
    const pulseMat = new THREE.MeshBasicMaterial({ color: lc(pal.dark ? 0xfff3c4 : 0xffb300), toneMapped: false });
    pathPulseMesh = new THREE.Mesh(pulseGeo, pulseMat);
    pathGroup.add(pathPulseMesh);
    pathPhase = 0;

    rootGroup.add(pathGroup);

    const box = new THREE.Box3().setFromPoints(pts);
    const center = new THREE.Vector3(), size = new THREE.Vector3();
    box.getCenter(center); box.getSize(size);
    cam.target.copy(center);
    const span = Math.max(18, Math.hypot(size.x, size.y, size.z));
    cam.radius = Math.max(28, Math.min(118, span * 1.78));
    if(Math.abs(cam.theta) < 0.35 && Math.abs(size.z) > 4) cam.theta = 0.56;

    updateBanner(ids);
    applyVisualFilters();
    cam.dirty = true;
  }

  /* Wielkość kart zależy od oddalenia: w widoku całości to drobne tabliczki w listowiu (widać DRZEWO),
     przy zbliżeniu rosną do pełnych, czytelnych kart, a liście przed nimi się rozstępują. */
  let cardNear = 1;
  const lodOf = n => (n.kind === 'root') ? 0.80 + 0.20 * cardNear : (n.isMain ? 0.60 + 0.40 * cardNear : 0.50 + 0.50 * cardNear);
  function applyCardLod(t){
    U.uNear.value = t;
    if(Math.abs(t - cardNear) < 0.012 && !(t !== cardNear && (t === 0 || t === 1))) return;
    cardNear = t;
    for(const e of allNodeEntries){
      const n = e.node, s = (e.scale || 1) * lodOf(n);
      e.group.scale.setScalar(s);
      if(!bodyInstMesh || e.vis === false || (e.op != null && e.op < 0.3) || e.occ) continue;
      _tmpPos.set(n.x, n.y, n.z);
      _tmpQuat.setFromAxisAngle(_yAxis, (!n.isMain && cfg.cardFace === 'wing') ? Math.PI / 2 : 0);
      _tmpScale.set((n.isMain ? CARD_W : SCARD_W) * s, (n.isMain ? CARD_H : SCARD_H) * s, s * (n.isMain ? 0.14 : 0.10));
      bodyInstMesh.setMatrixAt(e.bodyIdx, _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale));
    }
    if(bodyInstMesh) bodyInstMesh.instanceMatrix.needsUpdate = true;
  }
  const _yAxis = new THREE.Vector3(0, 1, 0);

  /* karty stojące dokładnie przed wybraną osobą chowają się, dopóki na nią patrzymy */
  const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3(), _p = new THREE.Vector3();
  function hideOccluders(){
    const sel = selectedId && nodeMap.get(selectedId) ? nodeMap.get(selectedId)[0] : null;
    let on = false, sd = 0, sx = 0, sy = 0, n0 = null;
    if(sel && !tour.active && cam.curRadius < 62){
      n0 = sel.node; _p.set(n0.x, n0.y, n0.z);
      if(_p.distanceTo(cam.curTarget) < 3.5){
        on = true; camera.matrixWorld.extractBasis(_r, _u, _f);
        _p.sub(camera.position); sd = -_p.dot(_f); sx = _p.dot(_r); sy = _p.dot(_u);
      }
    }
    let changed = false;
    for(const e of allNodeEntries){
      const n = e.node; let occ = false;
      if(on && e !== sel && n.id !== selectedId){
        _p.set(n.x, n.y, n.z).sub(camera.position);
        const d = -_p.dot(_f);
        if(d > 0.1 && d < sd - 0.5){
          const k = sd / d;
          occ = Math.abs(_p.dot(_r) * k - sx) < ((n0.isMain ? CARD_W : SCARD_W) + (n.isMain ? CARD_W : SCARD_W) * k) * 0.49
             && Math.abs(_p.dot(_u) * k - sy) < ((n0.isMain ? CARD_H : SCARD_H) + (n.isMain ? CARD_H : SCARD_H) * k) * 0.49;
        }
      }
      if(occ === !!e.occ) continue;
      e.occ = occ; changed = true;
      e.group.visible = !occ && e.vis !== false;
      if(!bodyInstMesh || e.vis === false || (e.op != null && e.op < 0.3)) continue;
      const s = occ ? 0 : (e.scale || 1) * lodOf(n);
      _tmpPos.set(n.x, n.y, n.z);
      _tmpQuat.setFromAxisAngle(_yAxis, (!n.isMain && cfg.cardFace === 'wing') ? Math.PI / 2 : 0);
      _tmpScale.set((n.isMain ? CARD_W : SCARD_W) * s, (n.isMain ? CARD_H : SCARD_H) * s, s * (n.isMain ? 0.14 : 0.10));
      bodyInstMesh.setMatrixAt(e.bodyIdx, _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale));
    }
    if(changed){ bodyInstMesh.instanceMatrix.needsUpdate = true; cam.dirty = true; }
  }

  function applyVisualFilters(){
    if(!allNodeEntries.length) return;
    const pal = themePalette();
    const hasBranch = (cfg.branchFilter !== 'ALL');
    const hasPath   = !!(cfg.pathMode && pathNodeIds && pathNodeIds.size);
    const hasTime   = tl.open;
    const yr        = Math.round(tl.year);

    let aliveCnt = 0, bornCnt = 0;
    const dimCol = lc(pal.dark ? 0x2a231c : 0xd2c7b4);
    const goldCol = lc(pal.goldBright);

    for(const e of allNodeEntries){
      const n = e.node;
      const br = API.BRN[n.id] || 'K';
      const ty = tl.nodeYears.get(n.id);

      let vis = true, op = 1.0;
      let ringOp = (n.id === selectedId) ? 0.92 : 0.0;
      let scale = (n.id === selectedId) ? 1.06 : 1.0;
      let bodyCol = e.baseBodyCol;

      if(hasTime && ty){
        if(ty.by > yr) vis = false;
        else {
          bornCnt++;
          if(!ty.dy || ty.dy >= yr){
            aliveCnt++; op = 1.0; ringOp = Math.max(ringOp, 0.58); bodyCol = goldCol;
          } else {
            op = 0.42; bodyCol = dimCol;
          }
        }
      }

      if(vis && hasBranch){
        const match = (br === cfg.branchFilter) || (n.id === API.S.root);
        if(!match){ op = Math.min(op, 0.14); ringOp = 0.0; bodyCol = dimCol; }
      }

      if(vis && hasPath){
        if(pathNodeIds.has(n.id)){
          op = 1.0; ringOp = 0.96; scale = (n.id === selectedId || n.id === API.S.root) ? 1.08 : 1.04; bodyCol = goldCol;
        } else {
          op = Math.min(op, 0.15); ringOp = 0.0; bodyCol = dimCol;
        }
      }

      e.group.visible = vis;
      e.scale = scale; e.op = op; e.vis = vis; e.bodyCol = bodyCol; e.occ = false;
      const lod = lodOf(n); scale *= lod;
      e.group.scale.setScalar(scale);
      e.faceMat.opacity = op;
      e.ringMat.opacity = ringOp; e.ringMat.visible = ringOp > 0.01;

      if(bodyInstMesh){
        if(!vis || op < 0.3){
          _tmpMat.makeScale(0, 0, 0);
          bodyInstMesh.setMatrixAt(e.bodyIdx, _tmpMat);
        } else {
          _tmpPos.set(n.x, n.y, n.z);
          _tmpQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (!n.isMain && cfg.cardFace === 'wing') ? Math.PI / 2 : 0);
          const bw = (n.isMain ? CARD_W : SCARD_W) * scale;
          const bh = (n.isMain ? CARD_H : SCARD_H) * scale;
          const bd = lod * (n.isMain ? 0.14 : 0.10) * (op < 0.3 ? 0.35 : 1.0);
          _tmpScale.set(bw, bh, bd);
          _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
          bodyInstMesh.setMatrixAt(e.bodyIdx, _tmpMat);
          bodyInstMesh.setColorAt(e.bodyIdx, bodyCol);
        }
      }
    }

    if(bodyInstMesh){
      bodyInstMesh.instanceMatrix.needsUpdate = true;
      if(bodyInstMesh.instanceColor) bodyInstMesh.instanceColor.needsUpdate = true;
    }

    if(foliageInst){
      const off = (cfg.leavesMode === 'off');
      foliageInst.visible = true;
      // przerzedzanie listowia zamiast półprzezroczystości: liście pozostają ostre, a karty i konary się odsłaniają
      keepTarget = off ? 0 : Math.min(curSeason().keep, cfg.leavesMode === 'light' ? 0.42 : 1, hasPath ? 0.16 : 1, hasBranch ? 0.34 : 1) * (quality.level >= 2 ? 0.72 : 1);
      U.uYear.value = hasTime ? yr : 9999;
      leafShadowDirty = true;
    }

    for(const wm of woodMeshes){
      if(!wm.isLineSegments) continue;             // drewno zostaje pełne – odsłania je przerzedzone listowie
      wm.material.opacity = hasPath ? 0.32 : (hasBranch ? 0.48 : 0.95);
    }

    if(hasTime && tlEl){
      const info = tlEl.querySelector('.t3-tl-info');
      if(info){
        info.innerHTML = `<b>${yr}</b> · ${API.esc(eraName(yr))} · ` +
          T3(`Żyjących: <b>${aliveCnt}</b> · Urodzonych: ${bornCnt}`,
             `Alive: <b>${aliveCnt}</b> · Born so far: ${bornCnt}`);
      }
    }
    cam.dirty = true;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     KARTY BOTANICZNO-ARCHIWALNE (Z PORTRETAMI OFFLINE + ZNACZNIKIEM STREFY + AKT)
     ═══════════════════════════════════════════════════════════════════════════ */
  function roundRectPath(ctx, x, y, w, h, r){
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function fitText(ctx, txt, maxW){
    if(!txt) return '';
    if(ctx.measureText(txt).width <= maxW) return txt;
    let s = txt;
    while(s.length > 2 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s + '…';
  }

  function drawCardCanvas(cv, node, pal, imgObj){
    const W = cv.width, H = cv.height;
    const sc = W / 640;
    const ctx = cv.getContext('2d');
    const p = API.P[node.id];
    const br = API.BRN[node.id] || 'K';
    const brCol = pal.branches[br] || pal.ink;
    const isRoot = (node.kind === 'root');
    const isMain = node.isMain;
    const isBelow = (node.gen < 0);
    const isFem  = p.x === 'F';
    const isBook = hasArchivalRecord(node.id);

    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.scale(sc, sc);

    const BW = 640, BH = 256;
    const pad = 14;
    const rad = isFem ? 44 : 18;

    ctx.save();
    ctx.shadowColor = pal.cardShadow;
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    roundRectPath(ctx, pad, pad, BW - pad * 2, BH - pad * 2, rad);
    ctx.fillStyle = isRoot ? pal.cardRootBg : (isMain ? pal.cardBg : pal.cardSide);
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRectPath(ctx, pad, pad, BW - pad * 2, BH - pad * 2, rad);
    ctx.clip();
    ctx.fillStyle = isBelow ? (pal.dark ? '#b68356' : '#7a5230') : brCol;
    ctx.fillRect(pad, pad, isMain ? 18 : 13, BH - pad * 2);
    if(isRoot){
      ctx.fillStyle = pal.gold;
      ctx.fillRect(pad, pad, BW - pad * 2, 12);
    }
    ctx.globalAlpha = pal.dark ? 0.14 : 0.11;
    ctx.fillStyle = isBelow ? '#8d5d36' : '#4a7a3a';
    ctx.beginPath();
    ctx.ellipse(BW - 52, BH - 40, 28, 12, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();

    roundRectPath(ctx, pad, pad, BW - pad * 2, BH - pad * 2, rad);
    ctx.lineWidth = isRoot ? 8.5 : (isMain ? 5.5 : 3.8);
    if(!isBook && !isRoot) ctx.setLineDash([14, 9]);
    else ctx.setLineDash([]);
    ctx.strokeStyle = isRoot ? pal.gold : (isBelow ? (pal.dark ? '#c49263' : '#7c5534') : brCol);
    ctx.stroke();
    ctx.setLineDash([]);

    const avSz = 128;
    const avX = pad + 32;
    const avY = (BH - avSz) / 2;
    const hasImg = !!(imgObj && imgObj.complete && imgObj.naturalWidth > 0);
    const thumbUrl = p.photo || (!PORTRAIT_ONLY && p.photos && p.photos[0] && (p.photos[0].src || p.photos[0].full)) || '';
    const initials = ((p.g || '').trim().charAt(0) + (p.s || '').trim().charAt(0)).toUpperCase() || '?';
    const showAvatarBox = hasImg || !!thumbUrl;

    if(showAvatarBox){
      ctx.save();
      roundRectPath(ctx, avX, avY, avSz, avSz, isFem ? avSz / 2 : 18);
      ctx.clip();
      if(hasImg){
        const iw = imgObj.naturalWidth, ih = imgObj.naturalHeight;
        const scl = Math.max(avSz / iw, avSz / ih);
        const dw = iw * scl, dh = ih * scl;
        ctx.drawImage(imgObj, avX + (avSz - dw) / 2, avY + Math.min(0, (avSz - dh) * 0.18), dw, dh);
      } else {
        ctx.fillStyle = pal.dark ? '#383027' : '#ece4d4';
        ctx.fillRect(avX, avY, avSz, avSz);
        ctx.font = '700 48px Alegreya, Georgia, serif';
        ctx.fillStyle = brCol;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initials, avX + avSz / 2, avY + avSz / 2 + 2);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      }
      ctx.restore();
      roundRectPath(ctx, avX, avY, avSz, avSz, isFem ? avSz / 2 : 18);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = isRoot ? pal.gold : brCol;
      ctx.stroke();
    }

    const tx = showAvatarBox ? (avX + avSz + 24) : (pad + 36);
    const maxW = BW - tx - pad - 22;

    if(isBook){
      const bx = BW - pad - 92, by = pad + 20, bw = 74, bh = 32;
      roundRectPath(ctx, bx, by, bw, bh, 14);
      ctx.fillStyle = pal.dark ? 'rgba(234,185,90,0.18)' : 'rgba(156,99,6,0.11)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = pal.gold;
      ctx.stroke();
      ctx.font = '800 18px "Alegreya Sans", system-ui, sans-serif';
      ctx.fillStyle = pal.gold;
      ctx.textAlign = 'center';
      ctx.fillText(T3('✓ AKT', '✓ REC'), bx + bw / 2, by + 22);
      ctx.textAlign = 'left';
    }

    ctx.font = '700 22px "Alegreya Sans", system-ui, sans-serif';
    ctx.fillStyle = isRoot ? pal.gold : (isBelow ? (pal.dark ? '#cf9e6e' : '#7a5230') : brCol);
    const badgeTxt = isRoot
      ? T3('★ PIEŃ RODU', '★ TRUNK · CENTER')
      : (isBelow
          ? (node.kind === 'spouse' ? T3('MAŁŻONEK · KORZENIE', 'SPOUSE · ROOTS') : T3('POTOMEK · KORZENIE', 'DESCENDANT · ROOTS'))
          : (isMain
              ? (node.kind === 'spouse' ? T3('MAŁŻONEK · PIEŃ', 'SPOUSE · TRUNK') : T3('PRZODEK · KORONA', 'ANCESTOR · CROWN'))
              : (node.kind === 'sib' ? T3('GAŁĄŹ BOCZNA', 'SIDE BRANCH') : (node.kind === 'sibsp' ? (node.alt ? T3('MAŁŻONEK PRZODKA', 'ANCESTOR’S SPOUSE') : T3('MAŁŻONEK', 'SPOUSE')) : T3('RODZINA BOCZNA', 'SIDE FAMILY')))));
    ctx.fillText(fitText(ctx, badgeTxt, maxW - (isBook ? 82 : 0)), tx, 62);

    ctx.font = '700 45px Alegreya, Georgia, serif';
    ctx.fillStyle = pal.ink;
    ctx.fillText(fitText(ctx, p.g || '—', maxW), tx, 118);

    ctx.font = '800 39px Alegreya, Georgia, serif';
    ctx.fillStyle = pal.ink;
    ctx.fillText(fitText(ctx, p.s || '', maxW), tx, 164);

    const yrsStr = API.span(node.id);
    const meta = (yrsStr && yrsStr !== '?' ? yrsStr : '');
    ctx.font = '700 27px "Alegreya Sans", system-ui, sans-serif';
    ctx.fillStyle = pal.mute;
    ctx.fillText(fitText(ctx, meta, maxW), tx, 210);

    ctx.restore();
  }

  function makeCardTexture(node, pal){
    const cv = document.createElement('canvas');
    cv.width  = node.isMain ? 512 : 384;
    cv.height = node.isMain ? 204 : 154;
    drawCardCanvas(cv, node, pal, null);

    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true;
    textures.push(tex);

    const p = API.P[node.id];
    const thumbUrl = p.photo || (!PORTRAIT_ONLY && p.photos && p.photos[0] && (p.photos[0].src || p.photos[0].full)) || '';
    const offlineData = (thumbUrl && window.__AVATARS_3D__ && window.__AVATARS_3D__[thumbUrl]) || null;
    const srcToLoad = offlineData || ((thumbUrl && (location.protocol !== 'file:' || /^data:image\//i.test(thumbUrl))) ? thumbUrl : null);

    if(srcToLoad){
      const im = new Image();
      if(!/^data:/i.test(srcToLoad)) im.crossOrigin = 'anonymous';
      im.onload = () => {
        if(!active && !renderer) return;
        if(!/^data:/i.test(srcToLoad)){
          try{
            const probe = document.createElement('canvas');
            probe.width = 2; probe.height = 2;
            probe.getContext('2d').drawImage(im, 0, 0, 2, 2);
            probe.getContext('2d').getImageData(0, 0, 1, 1);
          } catch(_tainted){ return; }
        }
        drawCardCanvas(cv, node, pal, im);
        tex.needsUpdate = true;
        cam.dirty = true;
      };
      im.src = srcToLoad;
    }
    return tex;
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     BUDOWA RZEŹBIARSKIEJ SCENY STAREGO DĘBU 3D v3.0
     ═══════════════════════════════════════════════════════════════════════════ */
  function disposeScene(){
    clearPathVisual();
    if(rootGroup && scene) scene.remove(rootGroup);
    textures.forEach(t => { try{ t.dispose(); }catch(e){} });
    geometries.forEach(g => { try{ g.dispose(); }catch(e){} });
    materials.forEach(m => { try{ m.dispose(); }catch(e){} });
    textures = []; geometries = []; materials = [];
    pickMeshes = []; nodeMap.clear();
    allNodes = []; allNodeEntries = [];
    woodMeshes = [];
    skyGroup = null; snowPts = null; litterInst = null; flowerInst = null;
    foliageInst = null; foliageMeta = [];
    driftInst = null; driftData = [];
    bodyInstMesh = null; coupleInstMain = null; coupleInstDiv = null;
    hoveredMesh = null; rootGroup = null;
    tl._wasFiltered = false;
  }

  function rebuildScene(keepCamera){
    if(!renderer || !scene || !API) return;
    disposeScene();

    const pal = themePalette();
    loadAssets();

    const L = buildLayout3D();
    lastLayout = L;
    allNodes = L.nodes;
    cam.bounds = L.bounds;
    cam.coreBounds = L.coreBounds;
    if(L.rootNode) cam.rootPos = { x: L.rootNode.x, y: L.rootNode.y, z: L.rootNode.z };

    computeTimelineYears(L.nodes);

    availableGens = [...L.genBounds.keys()].sort((a, b) => b - a);
    tour.maxGen = availableGens.length ? availableGens[0] : 0;
    tour.minGen = availableGens.length ? availableGens[availableGens.length - 1] : 0;
    rebuildElevator();
    const TRUNK_Z = L.TRUNK_Z, MT = L.mat == null ? 1 : L.mat, gm = (a, b) => a + (b - a) * MT;

    /* ═══ NIEBO, ŚWIATŁO ═══ */
    rootGroup = new THREE.Group();
    scene.add(rootGroup);
    scene.background = null; scene.fog = null;
    skyGroup = makeSky(pal); rootGroup.add(skyGroup);

    if(lightsGroup && scene){ scene.remove(lightsGroup); if(sunLight && sunLight.shadow.map){ sunLight.shadow.map.dispose(); } }
    lightsGroup = new THREE.Group();
    const E = L.env, cy = (E.yb + E.yt) / 2;
    const hemi = hemiLight = new THREE.HemisphereLight(lc(pal.dark ? '#8fb2dd' : '#cfe3f6'), lc(pal.dark ? '#4c5245' : '#a8a878'), pal.dark ? 1.20 : 1.18);
    sunLight = new THREE.DirectionalLight(lc(pal.dark ? '#b9d0f5' : '#fff0d2'), pal.dark ? 1.9 : 3.1);
    const sunDir = new THREE.Vector3(-0.52, 0.74, 0.56).normalize();
    const SR = Math.hypot(E.Rx, (E.yt + 24) / 2) * 1.02;
    sunLight.position.set(0, cy - 8, 0).addScaledVector(sunDir, 190); sunLight.target.position.set(0, cy - 8, 0);
    sunLight.castShadow = true;
    const sc = sunLight.shadow; sc.mapSize.set(4096, 4096); sc.camera.left = -SR; sc.camera.right = SR; sc.camera.top = SR; sc.camera.bottom = -SR; sc.camera.near = 40; sc.camera.far = 380;
    sc.bias = -0.0006; sc.normalBias = 0.10; sc.radius = 2.2; sc.autoUpdate = false; sc.needsUpdate = true;
    const fill = new THREE.DirectionalLight(lc(pal.dark ? '#5f8fa8' : '#dbe8f2'), pal.dark ? 0.45 : 0.42); fill.position.set(60, 24, 40);
    lightsGroup.add(hemi, sunLight, sunLight.target, fill);
    scene.add(lightsGroup);
    U.uCrown.value.set(0, E.yb + (E.yt - E.yb) * 0.30, E.zC);

    /* ═══ TEREN ═══ */
    const hill = (x, z) => {
      const zr = z - CUT_Z, rT = Math.hypot(x, (z - TRUNK_Z) * 1.1);
      return GROUND_Y + 2.15 * Math.exp(-(rT * rT) / 330) + 0.85 * Math.exp(-(rT * rT) / 30)
           + 0.75 * Math.sin(x * 0.045 + 0.7) * Math.cos(zr * 0.04) + 0.35 * Math.cos(x * 0.11 - zr * 0.08) + 0.28 * noise3(x * 0.16, z * 0.16, 2.2)
           + 5.5 * sstep(70, 300, -zr) * (0.5 + 0.5 * noise3(x * 0.008, z * 0.008, 7)) + 21 * sstep(220, 900, Math.hypot(x, zr));
    };
    const gy = hill(0, TRUNK_Z);                   // poziom gruntu przy pniu
    const minCardY = L.nodes.reduce((m, n) => Math.min(m, n.y), 0);
    const terr = makeTerrain(rootGroup, pal, { hill, Rx: E.Rx, Rz: E.Rz, depth: Math.max(88, -minCardY + 60) });

    /* ═══ SZKIELET KORONY ═══ */
    const seed0 = hashStr(String(API.S.root)), rs = mulberry32(seed0 ^ 0x5bd1e995);
    const yearOf = id => (tl.nodeYears.get(id) || {}).by || 0;
    const sk = new Skeleton();
    const trunkR = clamp(E.Rx * gm(0.05, 0.066), gm(0.40, 2.6), 4.0);
    const forkY = gm(6.4, 16.6);
    let t = sk.add(0.2, gy - 7.4, TRUNK_Z + 0.8, -1, 0);
    const baseNode = t;
    t = sk.add(0.1, gy - 5.9, TRUNK_Z + 0.6, t, 0); t = sk.add(0, gy - 4.4, TRUNK_Z + 0.35, t, 0); t = sk.add(0, gy - 3.0, TRUNK_Z + 0.15, t, 0); t = sk.add(0, gy - 1.6, TRUNK_Z, t, 0);
    const lean = (rs() - 0.5) * 1.1;
    for(let i = 1; i <= 6; i++){ const f = i / 6, y = gy - 1.6 + (forkY - gy + 1.6) * f; t = sk.add(lean * f * f + 0.34 * Math.sin(f * 5.1 + seed0 % 7) * f, y, TRUNK_Z + 0.25 * Math.sin(f * 4.2 + 1) * f, t, 0); }
    const fork = t;
    const behind = n => ({ x: n.x, y: n.y + 0.15, z: n.z - (n.isMain ? 1.05 : 0.85) });
    const woodAt = new Map();                      // węzeł szkieletu za kartą danej osoby
    const cardSpots = L.nodes.filter(n => n.gen >= 0);

    // przewodnik: pień przechodzi w górny trzon korony, z którego wychodzą konary szkieletowe
    const leadTop = sk.grow(fork, lean * 1.6 + (rs() - 0.5) * gm(1.6, 5), E.yb + (E.yt - E.yb) * 0.66, E.zC - E.Rz * 0.12, { step: gm(1.2, 2.6), follow: 0.7, gnarl: 1.0, seed: 3.1, born: 0, freq: 0.14 });
    const leadIds = []; for(let i = leadTop; i !== fork && i >= 0; i = sk.par[i]) leadIds.push(i); leadIds.push(fork); leadIds.reverse();

    // konary rodowe: od osoby do jej rodziców (rozwidlenie tuż przed kartami)
    const fams = L.families.slice().sort((a, b) => a.gen - b.gen);
    const famFork = new Map();
    for(const F of fams){
      const at = (F.ch === L.rootNode) ? fork : woodAt.get(F.ch);
      if(at == null) continue;
      const by = Math.max(...F.pars.map(p => yearOf(p.id)));
      const sx = sk.x[at], sy = sk.y[at], sz = sk.z[at];
      const mx = F.x, my = F.y, mz = F.z - 1.1;
      let fk = at;
      if(F.pars.length > 1){
        const len = Math.hypot(mx - sx, my - sy, mz - sz), f = F.gen === 0 ? 0.34 : clamp(1 - 3.4 / len, 0.35, 0.8);
        fk = sk.grow(at, sx + (mx - sx) * f, sy + (my - sy) * f - 0.25, sz + (mz - sz) * f - 0.5, { step: 2.0, follow: F.gen === 0 ? 0.5 : 0.42, gnarl: 1.15, seed: hashStr(F.ch.id) % 91, born: by, freq: 0.22 });
      }
      famFork.set(F, fk);
      for(const p of F.pars){ const q = behind(p), e = sk.grow(fk, q.x, q.y, q.z, { step: 1.9, follow: 0.45, gnarl: 1.0, seed: hashStr(p.id) % 83, born: yearOf(p.id), freq: 0.27 }); woodAt.set(p, e); sk.own[e] += 2; }
    }

    // konary szkieletowe (bez osób) domykające bryłę korony z tyłu i po bokach
    const scaffold = Math.round(gm(6, 11)), hS = gm(0.26, 1); let az = rs() * 6.28;
    for(let i = 0; i < scaffold; i++){
      const f = 0.02 + 0.93 * i / (scaffold - 1), from = leadIds[Math.min(leadIds.length - 1, Math.round(f * (leadIds.length - 1)))];
      az += 2.39996 + (rs() - 0.5) * 0.5; if(Math.cos(az) > 0.55) az += 1.5;       // od frontu miejsce zajmują konary rodowe
      const y = clamp(sk.y[from] + (5 + rs() * 8 - (i < 4 ? 5.5 : 0)) * hS, E.yb + gm(1.0, 3.5), E.yt * 0.9), R = (0.60 + rs() * 0.18) * E.prof(y);
      const e1 = sk.grow(from, Math.sin(az) * E.Rx * R * 0.55, sk.y[from] + (y - sk.y[from]) * 0.62 + 1.2 * hS, E.zC + Math.cos(az) * E.Rz * R * 0.55, { step: gm(1.1, 2.4), follow: 0.30, gnarl: 1.5, seed: i * 7.3, born: 0, freq: 0.17 });
      sk.grow(e1, Math.sin(az + 0.16) * E.Rx * R, y, E.zC + Math.cos(az + 0.16) * E.Rz * R, { step: gm(1.0, 2.2), follow: 0.55, gnarl: 1.5, seed: i * 3.7, born: 0, freq: 0.2 });
      const az2 = az - 0.55 - rs() * 0.3, y2 = Math.max(E.yb + gm(0.8, 3), y - (3 + rs() * 3) * hS);
      sk.grow(e1, Math.sin(az2) * E.Rx * R * 0.92, y2, E.zC + Math.cos(az2) * E.Rz * R * 0.92, { step: gm(1.0, 2.2), follow: 0.5, gnarl: 1.4, seed: i * 5.1, born: 0, freq: 0.2 });
    }

    // rodziny boczne: gałęzie opadające łukiem od rozwidlenia pary rodzicielskiej
    const hang = (from, unit, lvl) => {
      const n = unit.n, q = behind(n);
      const dx = q.x - sk.x[from], dz = q.z - sk.z[from], far = Math.hypot(dx, dz);
      const e = sk.grow(from, q.x, q.y + 0.35, q.z, { step: 1.7, follow: 0.28, lift: clamp(0.34 - far * 0.006, 0.06, 0.34), endUp: -0.30, gnarl: 1.05, seed: hashStr(n.id) % 71, born: yearOf(n.id), freq: 0.3 });
      woodAt.set(n, e); sk.own[e] += 1;
      for(const s of unit.sps){ const b = behind(s); const se = sk.grow(Math.hypot(b.x - sk.x[e], b.y - sk.y[e], b.z - sk.z[e]) < 9 ? sk.par[e] : e, b.x, b.y + 0.2, b.z, { step: 1.5, follow: 0.2, gnarl: 0.8, lift: 0.08, seed: hashStr(s.id) % 67, born: yearOf(s.id) }); woodAt.set(s, se); sk.own[se] += 1; }
      for(const k of unit.kids) hang(e, k, lvl + 1);
    };
    for(const F of fams){
      for(const un of F.alts || []){ const w = woodAt.get(un.of); if(w != null) hang(sk.par[w] > fork ? sk.par[w] : w, un, 0); }   // inne małżeństwa przodka
      const fk = famFork.get(F); if(fk == null) continue;
      // wspólny konar dla rodzeństwa leżącego po tej samej stronie
      const groups = new Map();
      for(const un of F.side){ const a = Math.atan2(un.n.x - sk.x[fk], un.n.z - sk.z[fk]), k = Math.round(a / 1.05); if(!groups.has(k)) groups.set(k, []); groups.get(k).push(un); }
      for(const [, g] of groups){
        g.sort((a, b) => Math.hypot(a.n.x - sk.x[fk], a.n.z - sk.z[fk]) - Math.hypot(b.n.x - sk.x[fk], b.n.z - sk.z[fk]));
        if(g.length === 1){ hang(fk, g[0], 0); continue; }
        const c = g.reduce((s, q) => [s[0] + q.n.x / g.length, s[1] + q.n.y / g.length, s[2] + q.n.z / g.length], [0, 0, 0]);
        const b = sk.grow(fk, sk.x[fk] + (c[0] - sk.x[fk]) * 0.55, sk.y[fk] + (c[1] - sk.y[fk]) * 0.25 + 1.0, sk.z[fk] + (c[2] - 0.8 - sk.z[fk]) * 0.55, { step: 1.9, follow: 0.30, lift: 0.16, gnarl: 1.2, seed: hashStr(g[0].n.id) % 61, born: yearOf(g[0].n.id), freq: 0.24 });
        for(const q of g) hang(b, q, 0);
      }
    }

    // odsuń drewno, które przechodziłoby tuż przed czyjąś kartą
    const pushBack = (S, cards) => {
      const H = new Hash(6); cards.forEach((n, i) => H.put(i, n.x, n.y, n.z));
      for(let it = 0; it < 3; it++) for(let i = 1; i < S.n; i++){
        const x = S.x[i], y = S.y[i], z = S.z[i];
        H.scan(x, y, z, 1, k => { const n = cards[k], w = (n.isMain ? CARD_W : SCARD_W) / 2 + 0.35, h = (n.isMain ? CARD_H : SCARD_H) / 2 + 0.3;
          if(Math.abs(S.x[i] - n.x) < w && Math.abs(S.y[i] - n.y) < h && S.z[i] > n.z - 0.62 && S.z[i] < n.z + 3.2){ const tgt = n.z - 0.95; S.z[i] += (tgt - S.z[i]) * 0.75; const p = S.par[i]; if(p > 0) S.z[p] += (tgt - S.z[p]) * 0.28; } });
      }
    };
    pushBack(sk, cardSpots);
    const guideN = sk.n;

    /* ═══ GAŁĄZKI: punkty wzrostu rozsiane w bryle korony ═══ */
    const clear = L.nodes.filter(n => n.gen >= 0).map(n => ({ x: n.x, y: n.y, z: n.z, w: (n.isMain ? CARD_W : SCARD_W) / 2, h: (n.isMain ? CARD_H : SCARD_H) / 2, q: E.rho(n.x, n.y, n.z), m: n.isMain }));
    const cH = new Hash(6); clear.forEach((c, i) => { cH.put(i, c.x, c.y, c.z); });
    // czy kula (x,y,z,r) zasłaniałaby kartę od frontu albo w nią wchodziła
    // tryb 0: karta pomniejszona (widok całości), tryb 1: karta pełnej wielkości (zbliżenie)
    const blocks = (x, y, z, r, full) => { let bad = false; cH.scan(x, y, z, 2, i => { if(bad) return; const c = clear[i]; if(!full && !c.m) return; const k = full ? 1 : 0.60, dz = z - c.z, deep = (c.m || c.q > 0.72) ? 9 : (full ? 6.5 : 4.2); if(Math.abs(x - c.x) < c.w * k + r && Math.abs(y - c.y) < c.h * k + r && dz > -0.35 - r * 0.25 && dz < deep) bad = true; }); return bad; };
    const area = (E.Rx * E.Rz * 2 + E.Rx * (E.yt - E.yb)) / 3200;
    const nTw = Math.round(clamp(2700 * Math.pow(area, 0.62), gm(340, 2000), 3900)), tw = [];
    for(let i = 0, tries = 0; i < nTw && tries < nTw * 7; tries++){
      const y = E.yb + 0.4 + (E.yt - E.yb - 0.5) * rs(), pr = E.prof(y); if(rs() > Math.pow(pr, 1.2) + 0.12) continue;
      const a = rs() * Math.PI * 2, q = Math.pow(rs(), 0.36) * 0.985;
      // brzeg korony tworzą kępy, a nie gładkie jajo
      const lump = 1.0 + 0.36 * noise3(Math.sin(a) * 1.9 + 5, y * 0.075, Math.cos(a) * 1.9 + seed0 % 13) + 0.10 * noise3(Math.sin(a) * 6, y * 0.22, Math.cos(a) * 6 + 3);
      const R = q * lump, x = Math.sin(a) * E.Rx * pr * R, z = E.zC + Math.cos(a) * E.Rz * pr * R;
      if(q < 0.40 || y < E.yb + 0.6 + gm(0.9, 2.4) * noise3(x * 0.10, 4, z * 0.10) + gm(1.0, 4.0) * Math.exp(-(x * x + z * z) / gm(16, 190))) continue;
      const gap = noise3(x * 0.085 + 20, y * 0.13, z * 0.085); if(gap < -0.13 && q > 0.45 && rs() < 0.92) continue;     // prześwity nieba
      if(blocks(x, y, z, 0.3, 0)) continue;
      tw.push({ x, y, z, s: rs() * 50, q }); i++;
    }
    tw.sort((a, b) => a.q - b.q);
    const cx0 = U.uCrown.value;
    const ends = attachTwigs(sk, tw, { from: fork, step: gm(0.72, 1.15), rings: 9, gnarl: 1.15, lift: 0.05, endUp: 0.12, outward: (p, v) => v.set((p.x - cx0.x) / E.Rx, (p.y - cx0.y) / (E.yt - E.yb) * 1.3, (p.z - cx0.z) / E.Rz).normalize() });
    for(const [, e] of woodAt) if(!sk.kids[e].length) ends.push({ i: e, a0: e, card: true });
    sk.solve(baseNode, 0.026, trunkR, 0.74);
    // konar nie może przebijać karty: cofamy go o własny promień, łagodnie wzdłuż gałęzi
    const tuck = (S, cards) => {
      const H = new Hash(6); cards.forEach((n, i) => H.put(i, n.x, n.y, n.z));
      // węzeł wolno przesunąć tylko trochę – inaczej stos kart przepycha gałąź dalej i dalej, aż powstaje kolec
      const Y0 = S.y.slice(), Z0 = S.z.slice(), MAXY = 1.7, MAXZ = 4.5;
      const canY = (i, d) => Math.abs(S.y[i] + d - Y0[i]) <= MAXY, room = i => Math.max(0, MAXZ - (Z0[i] - S.z[i]));
      for(let it = 0; it < 4; it++) for(let i = S.n - 1; i > 0; i--){
        const r = S.r[i];
        H.scan(S.x[i], S.y[i], S.z[i], 1, k => { const n = cards[k], w = (n.isMain ? CARD_W : SCARD_W) / 2 + r * 0.8, h = (n.isMain ? CARD_H : SCARD_H) / 2 + r * 0.8;
          if(Math.abs(S.x[i] - n.x) > w || Math.abs(S.y[i] - n.y) > h || S.z[i] > n.z + 2.6 + r) return;
          const need = S.z[i] + r + 0.28 - n.z; if(need <= 0) return;
          const lift = h + 0.06 - Math.abs(S.y[i] - n.y);      // bliżej nad/pod kartę niż w głąb korony
          const up = S.y[i] >= n.y ? lift : -lift;
          if(need > 1.0 && lift < need && canY(i, up)){ S.y[i] += up; return; }
          if(need > room(i)) return;
          S.z[i] -= need; let p = S.par[i], f = 0.7; for(let q = 0; q < 4 && p > fork; q++){ S.z[p] -= need * f * 0.5; f *= 0.6; p = S.par[p]; }
          for(const c of S.kids[i]){ S.z[c] -= need * 0.35; } });
      }
      // to samo dla odcinków między węzłami (krok gałęzi bywa dłuższy niż wysokość karty)
      for(let it = 0; it < 30; it++){
        let moved = 0;
        for(let i = S.n - 1; i > 0; i--){
          const p = S.par[i]; if(p < 0) continue;
          for(let t = 0; t < 0.95; t += 0.16){
            const x = S.x[i] + (S.x[p] - S.x[i]) * t, y = S.y[i] + (S.y[p] - S.y[i]) * t, r = S.r[i] + (S.r[p] - S.r[i]) * t;
            H.scan(x, y, S.z[i] + (S.z[p] - S.z[i]) * t, 1, k => { const n = cards[k], w = (n.isMain ? CARD_W : SCARD_W) / 2 + r * 0.8, h = (n.isMain ? CARD_H : SCARD_H) / 2 + r * 0.8;
              if(Math.abs(x - n.x) > w || Math.abs(y - n.y) > h) return;
              const z = S.z[i] + (S.z[p] - S.z[i]) * t; if(z > n.z + 3.0 + r) return;
              const need = z + r + 0.20 - n.z; if(need <= 0.02) return;
              if(it >= 18 && z - r > n.z + 0.7) return;            // drewno wyraźnie przed kartą – jak w prawdziwej koronie
              const a = p > fork ? 1 - t : 1, b = p > fork ? t : 0, q = need / (p > fork ? a * a + b * b : Math.max(0.3, 1 - t));
              moved++;
              const lift = h + 0.06 - Math.abs(y - n.y);
              if(it < 18 && need > 0.8 && lift < need){ const v = (y >= n.y ? 1 : -1) * lift * q / need; if(canY(i, v * a) && (!b || canY(p, v * b))){ S.y[i] += v * a; if(b) S.y[p] += v * b; return; } }
              if(q * a > room(i) || (b && q * b > room(p))) return;
              S.z[i] -= q * a; if(b) S.z[p] -= q * b; });
          }
        }
        if(!moved) break;
      }
    };
    taperEnds(sk, fork);
    tuck(sk, cardSpots);

    /* ═══ LISTOWIE ═══ */
    const leaves = []; const d = new THREE.Vector3(), up = new THREE.Vector3(), ax = new THREE.Vector3(), zA = new THREE.Vector3(), M3 = new THREE.Matrix4(), qq = new THREE.Quaternion(), yA = new THREE.Vector3(0, 1, 0);
    const addSpray = (x, y, z, dir, size, born) => {
      size *= gm(0.60, 1);
      const cx = x + dir.x * size * 0.45, cyy = y + dir.y * size * 0.45, cz = z + dir.z * size * 0.45;
      if(blocks(cx, cyy, cz, size * 0.18, 0)) return;
      if(cyy < E.yb - 0.6 + gm(0.9, 2.4) * noise3(cx * 0.10, 4, cz * 0.10) + gm(1.0, 4.0) * Math.exp(-(cx * cx + cz * cz) / gm(16, 190))) return;
      const fl = blocks(cx, cyy, cz, size * 0.54, 1) ? 1 : 0;
      leaves.push({ x, y, z, cx, cy: cyy, cz, dx: dir.x, dy: dir.y, dz: dir.z, s: size, born, r: rs(), fl });
    };
    for(const en of ends){
      let i = en.i, n = 0; const born = sk.born[i];
      sk.dir(i, d);
      const reps = en.card ? 3 : 4;
      for(let k = 0; k < reps && i > fork; k++){
        const px = sk.x[i], py = sk.y[i], pz = sk.z[i];
        if(k === 0 && !en.card){ up.copy(d); up.y += 0.25; up.normalize(); addSpray(px, py, pz, up, 2.5 + rs() * 1.1, born); n++; }
        else {
          ax.set(rs() - 0.5, rs() - 0.35, rs() - 0.5).normalize(); up.copy(d).multiplyScalar(0.55).addScaledVector(ax, 0.95);
          up.x += (px - cx0.x) / E.Rx * 0.5; up.z += (pz - cx0.z) / E.Rz * 0.5; up.y += 0.12; up.normalize(); addSpray(px, py, pz, up, 2.1 + rs() * 1.1, born); n++;
        }
        i = sk.par[i];
      }
    }
    // dodatkowe ulistnienie cienkich odcinków – żadnych łysych prętów w zielonej części korony
    for(let i = guideN; i < sk.n; i++) if(sk.r[i] < 0.075 && rs() < 0.30){ sk.dir(i, d); ax.set(rs() - 0.5, rs() - 0.2, rs() - 0.5).normalize(); up.copy(ax).addScaledVector(d, 0.35).normalize(); addSpray(sk.x[i], sk.y[i], sk.z[i], up, 2.0 + rs() * 1.0, sk.born[i]); }
    for(let i = fork; i < guideN; i++) if(sk.r[i] < 0.20 && E.rho(sk.x[i], sk.y[i], sk.z[i]) > 0.45 && rs() < 0.42){ ax.set(rs() - 0.5, rs() - 0.1, rs() - 0.5).normalize(); addSpray(sk.x[i], sk.y[i], sk.z[i], ax, 2.0 + rs() * 1.0, sk.born[i]); }

    // siatka gęstości listowia → ile nieba i słońca dociera w głąb korony
    const VC = 2.6, gx = Math.ceil(E.Rx * 2.6 / VC), gyN = Math.ceil((E.yt + 16) / VC), gz = Math.ceil(E.Rz * 2.8 / VC), vox = new Float32Array(gx * gyN * gz);
    const vi = (x, y, z) => { const a = Math.floor(x / VC + gx / 2), b = Math.floor((y + 4) / VC), c = Math.floor((z - E.zC) / VC + gz / 2); return (a < 0 || b < 0 || c < 0 || a >= gx || b >= gyN || c >= gz) ? -1 : a + gx * (b + gyN * c); };
    for(const l of leaves){ const k = vi(l.cx, l.cy, l.cz); if(k >= 0) vox[k] += l.s * l.s * 0.34; }
    const vv = VC * VC;
    const march = (x, y, z, ux, uy, uz, len) => { let s = 0; for(let q = VC * 0.9; q < len; q += VC){ const k = vi(x + ux * q, y + uy * q, z + uz * q); if(k >= 0) s += vox[k] / vv; } return s; };
    const dirs = [[0, 1, 0, 1.5], [0.75, 0.6, 0.25, 1], [-0.75, 0.6, 0.25, 1], [0.2, 0.6, 0.75, 1], [0.1, 0.6, -0.78, 1], [0.95, 0.05, 0.3, 0.6], [-0.95, 0.05, 0.3, 0.6], [0, 0.05, 1, 0.8], [0, 0.05, -1, 0.6]];
    const skyAt = (x, y, z) => { let s = 0, w = 0; for(const q of dirs){ s += Math.exp(-0.30 * march(x, y, z, q[0], q[1], q[2], 26)) * q[3]; w += q[3]; } return s / w; };
    const sunAt = (x, y, z) => Math.exp(-0.17 * march(x, y, z, sunDir.x, sunDir.y, sunDir.z, 34));

    leaves.sort((a, b) => a.r - b.r);              // kolejność = kolejność opadania przy przerzedzaniu (mniej rysowania)
    foliageMeta = leaves;
    if(leaves.length){
      const sg = makeSprayGeometry(), g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(sg.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(sg.nr, 3)); g.setAttribute('aUv', new THREE.Float32BufferAttribute(sg.uv, 2)); g.setAttribute('aCell', new THREE.Float32BufferAttribute(sg.cell, 1)); g.setIndex(sg.idx);
      const inf = new Float32Array(leaves.length * 4), inf2 = new Float32Array(leaves.length * 3);
      const lm = makeLeafMaterial(pal);
      foliageInst = new THREE.InstancedMesh(g, lm.m, leaves.length);
      leaves.forEach((l, i) => {
        yA.set(l.dx, l.dy, l.dz);
        // przód blaszki zwrócony na zewnątrz korony, z losowym przekręceniem
        zA.set((l.cx - cx0.x) / E.Rx + (rs() - 0.5) * 0.9, 0.35 + (rs() - 0.5) * 0.6, (l.cz - cx0.z) / E.Rz + (rs() - 0.5) * 0.9 + 0.15);
        zA.addScaledVector(yA, -zA.dot(yA)); if(zA.lengthSq() < 1e-4) zA.set(yA.y, -yA.x, 0.1).addScaledVector(yA, 0); zA.normalize(); ax.crossVectors(yA, zA).normalize();
        M3.makeBasis(ax, yA, zA); qq.setFromRotationMatrix(M3); _tmpPos.set(l.x, l.y, l.z); _tmpScale.setScalar(l.s); foliageInst.setMatrixAt(i, _tmpMat.compose(_tmpPos, qq, _tmpScale));
        inf[i * 4] = l.r; inf[i * 4 + 1] = clamp(0.17 + 1.0 * skyAt(l.cx, l.cy, l.cz), 0, 1); inf[i * 4 + 2] = sunAt(l.cx, l.cy, l.cz); inf[i * 4 + 3] = rs();
        inf2[i * 3] = l.born; inf2[i * 3 + 1] = rs() * 6.28; inf2[i * 3 + 2] = l.fl;
      });
      g.setAttribute('aInf', new THREE.InstancedBufferAttribute(inf, 4)); g.setAttribute('aInf2', new THREE.InstancedBufferAttribute(inf2, 3));
      geometries.push(g);
      foliageInst.customDepthMaterial = lm.dm; foliageInst.castShadow = foliageInst.receiveShadow = true; foliageInst.frustumCulled = false;
      rootGroup.add(foliageInst);
    }

    /* ═══ KORZENIE ═══ */
    const rk = new Skeleton(), rr = mulberry32(seed0 ^ 0x77aa11);
    const rootY = gy - gm(1.1, 1.9), kR = gm(0.34, 1);
    const rb = rk.add(0, gy - gm(0.5, 0.9), TRUNK_Z + 0.1, -1, 0);
    const rc = rk.add(0, rootY, TRUNK_Z + 0.35, rb, 0);
    const below = L.nodes.filter(n => n.gen < 0), rootAng = [];
    const wz = (x, y) => terr.wallZ(x, Math.max(0, hill(x, CUT_Z) - y));
    // a) korzenie rodowe: do kart potomków
    const rAt = new Map([[L.rootNode.id, rc]]);
    const kin = L.edges.filter(e => e.kind === 'root').sort((a, b) => b.gen - a.gen);
    const nodeBy = new Map(); below.forEach(n => { if(n.kind === 'desc') nodeBy.set(n.id, n); });
    const parentOf = e => { const p = API.P[e.id]; for(const q of [p.f, p.m, p.bf, p.bm]) if(q && rAt.has(q)) return rAt.get(q); return rc; };
    for(const e of kin){
      const n = nodeBy.get(e.id); if(!n) continue;
      const from = parentOf(e), fx = rk.x[from], tz = Math.min(n.z - 0.95, wz(n.x, n.y) + 0.35);
      const wide = Math.abs(n.x - fx), dir0 = from === rc ? 0.15 : 0.35;
      const q = rk.grow(from, n.x, n.y + 0.2, tz, { step: 2.0, follow: dir0, lift: wide > 9 ? 0.05 : 0, endUp: -0.18, gnarl: 1.5, seed: hashStr(n.id) % 77, born: yearOf(n.id), freq: 0.24 });
      rAt.set(n.id, q); rk.own[q] += 5;
      for(const s of below) if(s.kind === 'spouse' && Math.abs(s.y - n.y) < 0.01 && s.gen === n.gen && s.x > n.x && s.x - n.x < 12 && (API.P[n.id].sp || []).includes(s.id)) rAt.set(s.id, q);
    }
    // b) potężne korzenie szkieletowe i palowy
    const reach = clamp(E.Rx * 0.86, gm(7.0, 28), 52), nMain = 2 * Math.round(gm(4, 7)) + 1;
    for(let k = 0; k < nMain; k++){
      const sd = k % 2 ? 1 : -1, tier = Math.floor(k / 2) / Math.floor(nMain / 2);
      const tx = sd * (reach * (0.98 - 0.80 * tier) * (0.85 + rr() * 0.3)) + (k === nMain - 1 ? 2 : 0), ty = gy - (5.5 + Math.pow(tier, 1.0) * 24 + rr() * 4.5) * gm(0.30, 1);
            const h0 = rk.add(sd * (0.5 + 0.7 * (1 - tier)) * kR, gy + (1.5 * (1 - tier) - 1.3 * tier) * kR, TRUNK_Z + 0.5 + 1.0 * tier * kR, rc, 0);
      const h = rk.add(sd * (1.1 + 2.5 * (1 - tier) + rr() * 0.4) * kR, gy - 0.55 - 2.6 * tier * kR, TRUNK_Z + 1.0 + 1.0 * tier + rr() * 0.3, h0, 0);
      const sx1 = rk.x[h], sy1 = rk.y[h], mx = sx1 + (tx - sx1) * 0.42, my = sy1 + (ty - sy1) * (0.30 + 0.16 * tier);
      const m = rk.grow(h, mx, my, wz(mx, my) + 0.25, { step: 1.5, follow: 0.65, gnarl: 1.15, seed: k * 11.3, born: 0, freq: 0.3 });
      const e2 = rk.grow(m, tx, ty, wz(tx, ty) + 0.05, { step: 1.5, follow: 0.5, gnarl: 1.35, seed: k * 5.9, born: 0, freq: 0.3, endUp: -0.25 }); rk.own[e2] += 16 + 34 * tier;
      rootAng.push(Math.atan2(0.9, sd * 1.5));
    }
    const pal1 = rk.grow(rc, 1.4 * kR, gy - gm(7, 23), wz(1, gy - gm(7, 23)) + 0.3, { step: 1.8, follow: 0.9, gnarl: 1.3, seed: 2.2, born: 0, freq: 0.25 }); rk.own[pal1] += 190;
    pushBack(rk, L.nodes.filter(n => n.gen < 0));
    // c) korzenie na powierzchni łąki, wychodzące spod nabiegów pnia
    const sf = new Skeleton(), sb = sf.add(0, gy + 0.4, TRUNK_Z, -1, 0), nSf = 9;
    for(let k = 0; k < nSf; k++){
      const a = Math.PI * (0.13 + 0.74 * (k + 0.5 + (rr() - 0.5) * 0.5) / nSf), ux = Math.cos(a), uz = -Math.sin(a), len = (8 + rr() * 9) * kR;
      const at = f => { const x = ux * f * len + Math.sin(f * 5 + k) * 0.9 * f, z = TRUNK_Z - 0.4 + uz * f * len + Math.cos(f * 4 + k * 2) * 0.5 * f; return [x, hill(x, z) + 0.34 * (1 - f * 2.3), z]; };
      let p = sb; for(let s = 1; s <= 9; s++){ const q = at(0.10 + s / 9 * 0.9); p = sf.add(q[0], q[1], q[2], p, 0); if(s === 4 || s === 6){ const b = at(s / 9 + 0.34), o = (s === 4 ? 1 : -1) * 2.4 * kR; sf.grow(p, b[0] - uz * o, hill(b[0], b[2]) - 0.55, Math.min(CUT_Z - 0.8, b[2] + ux * o), { step: 1.2, follow: 0.5, gnarl: 1.1, seed: k + s }); } } sf.own[p] += 2;
      rootAng.push(Math.atan2(uz, ux));
    }
    sf.solve(sb, 0.07 * gm(0.6, 1), 1.5 * gm(0.22, 1), 0.9);
    // d) gęsta sieć korzeni bocznych i włośnikowych
    const spanX = Math.max(reach * 1.15, ...below.map(n => Math.abs(n.x) + 8)), deepY = Math.max(gm(7.5, 24), gy - minCardY + gm(4, 9));
    const rt = [], nR = Math.round(clamp(gm(260, 900) + below.length * 9, gm(260, 900), 2100));
    for(let i = 0, tries = 0; i < nR && tries < nR * 9; tries++){
      const u = (rr() * 2 - 1), x = u * spanX, dd = 0.7 + Math.pow(rr(), 1.15) * deepY * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u), 2.2))), y = hill(x, CUT_Z) - dd;
      if(Math.abs(u) > 0.55 && rr() < 0.35) continue;
      if(below.some(n => Math.abs(n.x - x) < (CARD_W / 2 + 0.4) && Math.abs(n.y - y) < CARD_H / 2 + 0.4)) continue;
      rt.push({ x, y, z: wz(x, y) + (rr() - 0.35) * 0.75, s: rr() * 40, q: Math.hypot(x / spanX, dd / deepY) }); i++;
    }
    rt.sort((a, b) => a.q - b.q);
    attachTwigs(rk, rt, { from: 2, step: 0.95, rings: 10, gnarl: 1.9, outward: (p, v) => v.set(p.x / spanX * 1.2, -0.75, 0).normalize() });
    rk.solve(rb, 0.022, trunkR * 0.80, 0.70);
    taperEnds(rk, 2);
    for(let i = 2; i < rk.n; i++) {
      rk.r[i] = Math.min(rk.r[i], trunkR * 0.42);
      // korzeń leży w ścianie wykopu jak płaskorzeźba – nie znika i nie wynurza się kawałkami
      const lim = hill(rk.x[i], CUT_Z) - 0.12 - rk.r[i] * 0.55; if(Math.abs(rk.x[i]) > 4.2 && rk.y[i] > lim) rk.y[i] += (lim - rk.y[i]) * sstep(4.2, 9, Math.abs(rk.x[i]));
      const far = sstep(2.5, 7, Math.hypot(rk.x[i], rk.y[i] - rootY)), w = wz(rk.x[i], rk.y[i]) + Math.min(0.55, rk.r[i] * 0.45) - 0.015;
      if(hill(rk.x[i], CUT_Z) - rk.y[i] > 0.25) rk.z[i] += (Math.max(w, Math.min(rk.z[i], w + 0.55)) - rk.z[i]) * far;
    }

    /* ═══ SIATKI DREWNA ═══ */
    const crownMat = makeWoodMaterial(pal, gy), rootMat = makeWoodMaterial(pal, gy);
    const accC = newAcc(), accR = newAcc();
    const lobes = (nx, nz) => { let m = 0; const a = Math.atan2(nz, nx); for(const r of rootAng){ let q = Math.abs(a - r); if(q > Math.PI) q = 2 * Math.PI - q; m = Math.max(m, Math.exp(-q * q / 0.050)); } return m; };
    const trunkShape = (r, x, y, z, nx, ny, nz, u, first) => {
      if(!first || y > gy + 9.5) return r;
      if(y < gy + 0.6) r *= 0.15 + 0.85 * sstep(gy - 7.2, gy + 0.6, y);
      const h = y - gy + 0.3, lb = lobes(nx, nz) * sstep(gy - 4.5, gy + 0.6, y), fl = h > 0 ? 1 / (1 + Math.pow(h / 1.7, 1.9)) : 1 / (1 + h * h / 5), fl2 = Math.exp(-Math.max(0, h) / 4.2);
      const fd = 1 - sstep(gy + 5.5, gy + 9.4, y);      // łagodne zejście do zwykłego przekroju – bez uskoku na pniu
      return r * (1 + fd * (fl * (0.13 + 0.36 * lb) + fl2 * (0.03 + 0.13 * lb) - 0.05 * fl2)) * (1 + fd * 0.035 * Math.sin(Math.atan2(nz, nx) * 7 + y * 0.55) * (1 - fl));
    };
    meshSkeleton(accC, sk, baseNode, { shape: trunkShape, ao: (x, y, z) => y < 12 ? 1 : clamp(0.22 + 1.0 * skyAt(x, y, z), 0.2, 1) });
    meshSkeleton(accC, sf, sb, { ao: () => 0.9 });
    meshSkeleton(accR, rk, rb, { ao: (x, y) => clamp(1.05 - 0.28 * Math.exp(-(gy - y) * 0.5), 0.6, 1) });
    for(const m of [finishWood(accC, crownMat), finishWood(accR, rootMat)]) if(m){ rootGroup.add(m); woodMeshes.push(m); }

    /* ═══ ZŁOTE WIĘZY MAŁŻEŃSKIE, LINIE ROZWODÓW I RODZICÓW BIOLOGICZNYCH ═══ */
    const dashedDiv = [], dashedBio = [], rodM = [];
    for(const e of L.edges){
      const p0 = new THREE.Vector3(e.from.x, e.from.y, e.from.z), p1 = new THREE.Vector3(e.to.x, e.to.y, e.to.z);
      if(e.kind === 'mar') rodM.push([p0, p1, e.isMain ? 0.055 : 0.038]);
      else if(e.kind === 'div') dashedDiv.push(p0, p1);
      else if(e.kind === 'bio'){ const my = (p0.y + p1.y) / 2, pts = new THREE.CubicBezierCurve3(p0, new THREE.Vector3(p0.x, my, p0.z + 0.5), new THREE.Vector3(p1.x, my, p1.z + 0.5), p1).getPoints(16); for(let i = 0; i < 16; i++) dashedBio.push(pts[i], pts[i + 1]); }
    }
    if(rodM.length){
      const cg = new THREE.CylinderGeometry(1, 1, 1, 7, 1, true); geometries.push(cg);
      const cm = new THREE.MeshStandardMaterial({ color: lc(pal.goldHex), roughness: 0.38, metalness: 0.55, emissive: lc(pal.goldHex), emissiveIntensity: 0.18 }); materials.push(cm);
      const ci = new THREE.InstancedMesh(cg, cm, rodM.length);
      rodM.forEach(([a, b, r], i) => { d.subVectors(b, a); const len = d.length() || 0.01; qq.setFromUnitVectors(yA.set(0, 1, 0), d.multiplyScalar(1 / len)); _tmpPos.addVectors(a, b).multiplyScalar(0.5); _tmpScale.set(r, len, r); ci.setMatrixAt(i, _tmpMat.compose(_tmpPos, qq, _tmpScale)); });
      rootGroup.add(ci); woodMeshes.push(ci);
    }
    const addDashedBatch = (pairPts, hex) => {
      if(!pairPts.length) return;
      const g = new THREE.BufferGeometry().setFromPoints(pairPts); geometries.push(g);
      const m = new THREE.LineDashedMaterial({ color: lc(hex), dashSize: 0.45, gapSize: 0.30, transparent: true, opacity: 0.95, toneMapped: false }); materials.push(m);
      const ls = new THREE.LineSegments(g, m); ls.computeLineDistances(); rootGroup.add(ls); woodMeshes.push(ls);
    };
    addDashedBatch(dashedDiv, pal.divHex);
    addDashedBatch(dashedBio, pal.bioHex);

    /* ═══ OPADAJĄCE LISTKI ═══ */
    const driftTex = makeSingleDriftLeafTexture(), driftCount = 170;
    const driftGeo = new THREE.PlaneGeometry(0.46, 0.62); geometries.push(driftGeo);
    const driftMat = new THREE.MeshLambertMaterial({ map: driftTex, alphaTest: 0.4, color: 0xffffff, side: THREE.DoubleSide }); materials.push(driftMat);
    driftInst = new THREE.InstancedMesh(driftGeo, driftMat, driftCount); driftInst.frustumCulled = false;
    const dc = ['#8a9a3a', '#b58a35', '#6f8c33', '#a4672c'];
    for(let i = 0; i < driftCount; i++){
      const a = rs() * 6.28, q = Math.sqrt(rs()) * 0.95, topY = E.yb + (E.yt - E.yb) * (0.2 + 0.5 * rs());
      const o = { x: Math.sin(a) * E.Rx * q, y: gy + rs() * (topY - gy), z: Math.min(E.zC + Math.cos(a) * E.Rz * q, 12), speedY: 0.45 + rs() * 0.5, sway: 0.6 + rs() * 1.1, phase: rs() * 6.28, rot: rs() * 6.28, topY };
      driftData.push(o); driftInst.setMatrixAt(i, _tmpMat.makeTranslation(o.x, o.y, o.z)); driftInst.setColorAt(i, lc(dc[i % 4]).multiplyScalar(pal.dark ? 0.6 : 1.2));
    }
    rootGroup.add(driftInst);

    makeSeasonProps(rootGroup, pal, E, hill, gy, driftTex);
    applySeasonNow();

    // 5. WĘZŁY MAŁŻEŃSKIE
    const normalCps = L.couples.filter(c => !c.divorced);
    const divCps    = L.couples.filter(c => c.divorced);
    const dotGeo = new THREE.SphereGeometry(0.17, 14, 10);
    geometries.push(dotGeo);
    if(normalCps.length){
      const dotMat = new THREE.MeshStandardMaterial({ color: lc(pal.goldHex), roughness: 0.3, metalness: 0.5, emissive: lc(pal.goldHex), emissiveIntensity: 0.22 });
      materials.push(dotMat);
      coupleInstMain = new THREE.InstancedMesh(dotGeo, dotMat, normalCps.length);
      normalCps.forEach((cp, i) => { _tmpMat.makeTranslation(cp.x, cp.y, cp.z); coupleInstMain.setMatrixAt(i, _tmpMat); });
      coupleInstMain.instanceMatrix.needsUpdate = true;
      rootGroup.add(coupleInstMain);
    }
    if(divCps.length){
      const divMat = new THREE.MeshLambertMaterial({ color: lc(pal.divHex) });
      materials.push(divMat);
      coupleInstDiv = new THREE.InstancedMesh(dotGeo, divMat, divCps.length);
      divCps.forEach((cp, i) => { _tmpMat.makeTranslation(cp.x, cp.y, cp.z); coupleInstDiv.setMatrixAt(i, _tmpMat); });
      coupleInstDiv.instanceMatrix.needsUpdate = true;
      rootGroup.add(coupleInstDiv);
    }

    // 6. ARCHITEKTONICZNA BRYŁA 3D TABLICZEK KART
    if(L.nodes.length){
      const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
      geometries.push(bodyGeo);
      const bodyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      materials.push(bodyMat);
      bodyInstMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, L.nodes.length);
      bodyInstMesh.castShadow = true; bodyInstMesh.receiveShadow = true;
      rootGroup.add(bodyInstMesh);
    }

    // 7. DWUSTRONNE KARTY 3D (Z PORTRETAMI OFFLINE!)
    const mainGeo     = new THREE.PlaneGeometry(CARD_W, CARD_H);
    const sideGeo     = new THREE.PlaneGeometry(SCARD_W, SCARD_H);
    const mainRingGeo = new THREE.PlaneGeometry(CARD_W + 0.30, CARD_H + 0.30);
    const sideRingGeo = new THREE.PlaneGeometry(SCARD_W + 0.26, SCARD_H + 0.26);
    geometries.push(mainGeo, sideGeo, mainRingGeo, sideRingGeo);

    L.nodes.forEach((n, idx) => {
      const tex = makeCardTexture(n, pal);
      const faceMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 1.0, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
      materials.push(faceMat);

      const grp = new THREE.Group();
      grp.position.set(n.x, n.y, n.z);

      const isWingRot = (!n.isMain && cfg.cardFace === 'wing');
      if(isWingRot) grp.rotation.y = Math.PI / 2;

      const geo = n.isMain ? mainGeo : sideGeo;
      const zFace = n.isMain ? 0.076 : 0.056;

      const front = new THREE.Mesh(geo, faceMat);
      front.position.z = zFace;
      front.userData = { node: n, group: grp };
      grp.add(front);
      pickMeshes.push(front);

      const back = new THREE.Mesh(geo, faceMat);
      back.position.z = -zFace;
      back.rotation.y = Math.PI;
      back.userData = { node: n, group: grp };
      grp.add(back);
      pickMeshes.push(back);

      const ringMat = new THREE.MeshBasicMaterial({
        color: lc(pal.goldBright), transparent: true, opacity: 0.0, toneMapped: false,
        side: THREE.DoubleSide, depthWrite: false
      });
      materials.push(ringMat);
      const ring = new THREE.Mesh(n.isMain ? mainRingGeo : sideRingGeo, ringMat);
      ring.position.z = 0;
      grp.add(ring);

      rootGroup.add(grp);

      const br = API.BRN[n.id] || 'K';
      const baseBodyHex = (n.kind === 'root')
        ? pal.goldHex
        : (n.gen < 0 ? pal.bodyRoot : (n.isMain ? hexToInt(pal.branches[br], pal.bodyMain) : pal.bodySide));
      const baseBodyCol = lc(baseBodyHex);

      if(bodyInstMesh){
        _tmpPos.set(n.x, n.y, n.z);
        _tmpQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), isWingRot ? Math.PI / 2 : 0);
        _tmpScale.set(n.isMain ? CARD_W : SCARD_W, n.isMain ? CARD_H : SCARD_H, n.isMain ? 0.14 : 0.10);
        _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale);
        bodyInstMesh.setMatrixAt(idx, _tmpMat);
        bodyInstMesh.setColorAt(idx, baseBodyCol);
      }

      const entry = { node: n, group: grp, faceMat, ringMat, bodyIdx: idx, baseBodyCol };
      allNodeEntries.push(entry);
      if(!nodeMap.has(n.id)) nodeMap.set(n.id, []);
      nodeMap.get(n.id).push(entry);
    });

    if(bodyInstMesh){
      bodyInstMesh.instanceMatrix.needsUpdate = true;
      if(bodyInstMesh.instanceColor) bodyInstMesh.instanceColor.needsUpdate = true;
    }

    if(statsEl){
      const crownCnt = L.nodes.filter(n => n.gen > 0).length;
      const rootCnt  = L.nodes.filter(n => n.gen < 0).length;
      statsEl.textContent = T3(
        `Korona: ${crownCnt} · Pień: ${L.nodes.length - crownCnt - rootCnt} · Korzenie: ${rootCnt}`,
        `Crown: ${crownCnt} · Trunk: ${L.nodes.length - crownCnt - rootCnt} · Roots: ${rootCnt}`
      );
    }

    selectedId = API.S.sel || API.S.root;
    if(cfg.pathMode && selectedId !== API.S.root){
      buildKinshipPathVisual(selectedId);
    } else {
      applyVisualFilters();
    }

    if(!keepCamera){
      applyCameraPreset(cfg.camPreset, true);
    } else {
      syncAngleUi();
      cam.dirty = true;
    }
  }

  function highlightSelection(id){
    selectedId = id;
    if(cfg.pathMode) buildKinshipPathVisual(id);
    else applyVisualFilters();
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     PRZELOT PO DRZEWIE, KAMERA, PRESETY, SUWAK OBROTU I WINDA POKOLEŃ
     ═══════════════════════════════════════════════════════════════════════════ */
  function startTour(){
    if(!allNodes.length) return;
    if(tl.playing) stopTimelinePlay();
    tour.active = true;
    tour.t = 0;
    const span = Math.max(2, tour.maxGen - tour.minGen);
    tour.duration = Math.max(16, Math.min(34, span * 3.4));
    syncHudButtons();
    updateBanner();
    cam.dirty = true;
  }

  function stopTour(){
    if(!tour.active) return;
    tour.active = false;
    syncHudButtons();
    updateBanner();
  }

  function stepTour(dt){
    if(!tour.active || !lastLayout) return false;
    tour.t += dt;
    const prog = Math.min(1, tour.t / tour.duration);
    const ease = prog < 0.5 ? 2 * prog * prog : 1 - Math.pow(-2 * prog + 2, 2) / 2;
    const curGen = tour.minGen + (tour.maxGen - tour.minGen) * ease;
    const gRound = Math.round(curGen);

    cam.target.set(
      cam.rootPos.x + Math.sin(prog * Math.PI * 2) * 3.5,
      lastLayout.yOfGen(curGen),
      Math.sin(prog * Math.PI) * 2.5
    );
    cam.theta = Math.sin(prog * Math.PI * 2.4) * 0.54;
    cam.phi   = Math.PI / 2 - (0.14 + 0.08 * Math.sin(prog * Math.PI));
    cam.radius = 44 + 10 * Math.sin(prog * Math.PI);

    syncAngleUi();
    updateBanner(null, gRound, prog);
    if(prog >= 1) stopTour();
    return true;
  }

  function fitRadiusForBox(b, pad){
    const w = Math.max(14, b.maxX - b.minX);
    const h = Math.max(12, b.maxY - b.minY);
    const d = Math.max(10, b.maxZ - b.minZ);
    const diag = Math.sqrt(w * w * 0.42 + h * h * 0.65 + d * d * 0.36);
    return Math.max(24, Math.min(185, diag * (pad || 0.90)));
  }

  function clampThetaDeg(rad){
    let deg = Math.round((rad * 180) / Math.PI);
    while(deg > 180) deg -= 360;
    while(deg < -180) deg += 360;
    return deg;
  }

  function syncAngleUi(){
    const deg = clampThetaDeg(cam.theta);
    if(angleSlider){
      const clamped = Math.max(-85, Math.min(85, deg));
      if(document.activeElement !== angleSlider) angleSlider.value = String(clamped);
    }
    if(angleReadout) angleReadout.textContent = (deg > 0 ? '+' : '') + deg + '°';
    syncActiveGenButton();
  }

  function syncActiveGenButton(){
    if(!elevEl || !cam.target || !lastLayout) return;
    let bestG = 0, bestD = Infinity;
    for(const g of availableGens){
      const d = Math.abs(cam.target.y - lastLayout.yOfGen(g));
      if(d < bestD){ bestD = d; bestG = g; }
    }
    elevEl.querySelectorAll('button[data-gen]').forEach(b => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.gen) === bestG));
    });
  }

  /* kadr obejmujący całe drzewo: koronę, pień i korzenie (z kartami potomków) */
  function frameWhole(){
    const b = cam.bounds, asp = Math.max(0.5, camera ? camera.aspect : 1.5), t20 = Math.tan(20 * Math.PI / 180);
    const Rz = lastLayout ? lastLayout.env.Rz : 25, h = (b.maxY - b.minY) + 5, w = (b.maxX - b.minX) + 8;
    cam.radius = Math.min(238, Math.max(h / (2 * t20), w / (2 * t20 * asp)) + Rz * 0.45 + 5);
    cam.target.set((b.minX + b.maxX) / 2, (b.maxY + b.minY) / 2 - 2.5, 0);
  }

  function applyCameraPreset(preset, instant){
    stopTour();
    cfg.camPreset = preset;
    const b = cam.bounds;
    const cb = cam.coreBounds;
    const rx = cam.rootPos.x, ry = cam.rootPos.y;
    const upSpan = Math.max(0, b.maxY - ry);
    const dnSpan = Math.max(0, ry - b.minY);
    const downBias = dnSpan > upSpan * 1.4;
    const yOff = downBias ? -GEN_H * 1.05 : GEN_H * 0.20;

    if(preset === 'front'){
      cam.theta = 0.0;
      cam.phi   = Math.PI / 2 - 0.02;
      cam.radius = (downBias ? 62 : 58) * (lastLayout && lastLayout.mat < 1 ? 0.55 + 0.45 * lastLayout.mat : 1);
      cam.target.set(rx + 0.8, ry + (downBias ? -GEN_H * 1.15 : GEN_H * 0.45), 1.5);
    } else if(preset === 'side'){
      frameWhole();
      cam.theta = 1.02;
      cam.phi   = Math.PI / 2 - 0.10;
      cam.radius = Math.min(238, cam.radius * 1.03);
    } else if(preset === 'top'){
      const E = lastLayout ? lastLayout.env : { Rx: 45, yt: 50 }, asp = camera ? camera.aspect : 1.5, w = E.Rx * 2 + 14;
      cam.theta = 0.0;
      cam.phi   = 0.30;
      cam.target.set(rx, E.yt * 0.55, 0);
      cam.radius = Math.min(238, Math.max(w / (0.728 * asp), (E.Rz || 30) * 2.5 / 0.728) + E.yt * 0.45);
    } else {
      // 'iso': całe drzewo w kadrze
      frameWhole();
      cam.theta = 0.20;
      cam.phi   = Math.PI / 2 - 0.035;
    }

    if(instant){
      cam.curTheta = cam.theta;
      cam.curPhi = cam.phi;
      cam.curRadius = cam.radius;
      cam.curTarget.copy(cam.target);
    }
    syncHudButtons();
    syncAngleUi();
    cam.dirty = true;
  }

  function focusNodeById(id, smartZoom){
    stopTour();
    const entries = nodeMap.get(id);
    if(!entries || !entries.length) return;
    const n = entries[0].node;
    cam.target.set(n.x, n.y, n.z);

    if(smartZoom) cam.radius = Math.min(Math.max(cam.radius, 18), 28);
    else if(cam.radius > 46) cam.radius = 32;

    if(n.gen < 0) cam.phi = Math.max(Math.PI / 2 - 0.05, Math.min(Math.PI / 2 + 0.12, cam.phi));

    if(!n.isMain && cfg.cardFace === 'wing'){
      if(Math.abs(cam.theta) < 0.55) cam.theta = (cam.theta < 0 ? -1.02 : 1.02);
      cam.phi = Math.max(1.15, Math.min(1.52, cam.phi));
    } else if(n.isMain && Math.abs(cam.theta) > 1.15){
      cam.theta = cam.theta > 0 ? 0.28 : -0.28;
    }
    syncAngleUi();
    cam.dirty = true;
  }

  function goToGeneration(g){
    stopTour();
    if(!lastLayout) return;
    cam.target.y = lastLayout.yOfGen(g);
    if(g < 0) cam.phi = Math.PI / 2 + 0.04;
    else if(cam.phi > Math.PI / 2) cam.phi = Math.PI / 2 - 0.09;
    if(cam.radius > 68) cam.radius = 44;
    clampTargetToBounds();
    syncAngleUi();
    cam.dirty = true;
  }

  function stepAngle(deltaDeg){
    stopTour();
    cam.theta += (deltaDeg * Math.PI) / 180;
    if(cam.phi < 0.5) cam.phi = Math.PI / 2 - 0.12;
    syncAngleUi();
    cam.dirty = true;
  }

  function setAngleDeg(deg){
    stopTour();
    cam.theta = (deg * Math.PI) / 180;
    if(cam.phi < 0.5) cam.phi = Math.PI / 2 - 0.12;
    syncAngleUi();
    cam.dirty = true;
  }

  function zoomBy(factor){
    stopTour();
    cam.radius = Math.max(9, Math.min(240, cam.radius / factor));
    cam.dirty = true;
  }

  function fitAll3D(){
    stopTour();
    const b = cam.bounds;
    frameWhole();
    syncAngleUi();
    cam.dirty = true;
  }

  function panScreenSpace(dxPx, dyPx){
    if(!camera) return;
    stopTour();
    const scale = cam.radius * 0.00145;
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();
    cam.target.addScaledVector(right, -dxPx * scale);
    cam.target.addScaledVector(up, dyPx * scale);
    clampTargetToBounds();
    syncActiveGenButton();
    cam.dirty = true;
  }

  function handleKeyboard(dt){
    if(!keysDown.size) return false;
    stopTour();
    const speed = cam.radius * 0.72 * dt;
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    forward.y = 0;
    if(forward.lengthSq() > 0.0001) forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();

    let moved = false;
    if(keysDown.has('KeyA') || keysDown.has('ArrowLeft'))  { cam.target.addScaledVector(right, -speed); moved = true; }
    if(keysDown.has('KeyD') || keysDown.has('ArrowRight')) { cam.target.addScaledVector(right,  speed); moved = true; }
    if(keysDown.has('KeyW') || keysDown.has('ArrowUp'))    { cam.target.y += speed * 0.78; moved = true; }
    if(keysDown.has('KeyS') || keysDown.has('ArrowDown'))  { cam.target.y -= speed * 0.78; moved = true; }
    if(keysDown.has('KeyQ')) { cam.theta -= 1.25 * dt; moved = true; }
    if(keysDown.has('KeyE')) { cam.theta += 1.25 * dt; moved = true; }
    if(moved){ clampTargetToBounds(); syncAngleUi(); cam.dirty = true; }
    return moved;
  }

  function stopTimelinePlay(){ tl.playing = false; syncTimelinePlayBtn(); }

  function stepTimeline(dt){
    if(!tl.open || !tl.playing) return false;
    tl.year += tl.speed * dt;
    if(tl.year >= tl.maxY){ tl.year = tl.maxY; stopTimelinePlay(); }
    const rng = tlEl && tlEl.querySelector('.t3-tl-rng');
    if(rng) rng.value = String(Math.round(tl.year));
    applyVisualFilters();
    return true;
  }

  let idleFrame = false;
  function stepAtmosphere(dt){
    animClock += dt;
    U.uTime.value = animClock;
    U.uWind.value = (quality.level >= 3) ? 0 : 1;
    stepSeason(dt);
    // płynne przerzedzanie / odrastanie liści
    const k = U.uKeep.value, nk = Math.abs(keepTarget - k) < 0.004 ? keepTarget : k + (keepTarget - k) * (1 - Math.exp(-5 * dt));
    if(nk !== k){ U.uKeep.value = nk; cam.dirty = true; if(nk === keepTarget) leafShadowDirty = true; }
    if(foliageInst){ const n = foliageMeta.length; foliageInst.count = Math.min(n, Math.ceil(n * nk + 4 * Math.sqrt(n))); if(nk < 0.002) foliageInst.count = 0; }
    if(leafShadowDirty && sunLight && (nk === keepTarget)){ sunLight.shadow.needsUpdate = true; leafShadowDirty = false; cam.dirty = true; }
    if(!driftInst) return quality.level < 3;
    driftInst.visible = (cfg.leavesMode !== 'off');
    for(let i = 0; i < driftInst.count; i++){
      const d = driftData[i];
      d.y -= d.speedY * dt;
      if(d.y < GROUND_Y + 1.2) d.y = d.topY;
      const x = d.x + Math.sin(animClock * 0.75 + d.phase) * d.sway;
      const z = d.z + Math.cos(animClock * 0.62 + d.phase) * d.sway * 0.7;
      _tmpPos.set(x, d.y, z);
      _tmpEuler.set(animClock * 0.5 + d.phase, animClock * 0.8 + d.rot, Math.sin(animClock + d.phase) * 0.6);
      _tmpQuat.setFromEuler(_tmpEuler);
      _tmpScale.setScalar(1.0);
      driftInst.setMatrixAt(i, _tmpMat.compose(_tmpPos, _tmpQuat, _tmpScale));
    }
    driftInst.instanceMatrix.needsUpdate = true;
    return quality.level < 3;
  }

  function updateCamera(now){
    if(!camera) return false;
    const dt = lastFrameT ? Math.min(0.12, Math.max(0.008, (now - lastFrameT) / 1000)) : 0.016;
    lastFrameT = now || performance.now();

    const keyMoved  = handleKeyboard(dt);
    const tourMoved = stepTour(dt);
    const tlMoved   = stepTimeline(dt);
    const atmoMoved = stepAtmosphere(dt);

    let pulseMoved = false;
    if(pathPulseMesh && pathCurve){
      pathPhase = (pathPhase + dt * 0.28) % 1;
      pathPulseMesh.position.copy(pathCurve.getPointAt(pathPhase));
      pathPulseMesh.scale.setScalar(0.85 + 0.35 * Math.sin(pathPhase * Math.PI * 6));
      pulseMoved = true;
    }

    const lerp = 1 - Math.exp(-(tour.active ? 5.2 : 10.5) * dt);
    cam.curTheta  += (cam.theta  - cam.curTheta)  * lerp;
    cam.curPhi    += (cam.phi    - cam.curPhi)    * lerp;
    cam.curRadius += (cam.radius - cam.curRadius) * lerp;
    cam.curTarget.lerp(cam.target, lerp);

    const sinPhi = Math.sin(cam.curPhi);
    const x = cam.curTarget.x + cam.curRadius * sinPhi * Math.sin(cam.curTheta);
    const y = cam.curTarget.y + cam.curRadius * Math.cos(cam.curPhi);
    const z = cam.curTarget.z + cam.curRadius * sinPhi * Math.cos(cam.curTheta);
    camera.position.set(x, y, z);
    camera.lookAt(cam.curTarget);
    U.uSee.value = tour.active ? 1 : sstep(50, 34, cam.curRadius);
    U.uSeeD.value = cam.curRadius;
    applyCardLod(tour.active ? 1 : sstep(112, 62, cam.curRadius));
    hideOccluders();
    if(sunLight) U.uSunV.value.copy(sunLight.position).sub(sunLight.target.position).normalize().transformDirection(camera.matrixWorldInverse.copy(camera.matrixWorld).invert());
    const near = clamp(cam.curRadius * 0.07, 0.4, 12);
    if(Math.abs(camera.near - near) > camera.near * 0.05){ camera.near = near; camera.updateProjectionMatrix(); }

    return keyMoved || tourMoved || tlMoved || pulseMoved || (atmoMoved ? (idleFrame = true, false) : false) || (
      Math.abs(cam.theta - cam.curTheta) > 0.0008 ||
      Math.abs(cam.phi - cam.curPhi) > 0.0008 ||
      Math.abs(cam.radius - cam.curRadius) > 0.015 ||
      cam.curTarget.distanceTo(cam.target) > 0.015
    );
  }

  function loop(now){
    if(!active){ rafId = 0; lastFrameT = 0; return; }
    rafId = requestAnimationFrame(loop);
    now = now || performance.now();
    idleFrame = false;
    const gap = lastFrameT ? now - lastFrameT : 16;
    const moving = updateCamera(now);
    idleAcc += gap;
    // sam wiatr odświeżamy ok. 30 razy na sekundę; ruch kamery – z pełną płynnością
    if(moving || cam.dirty || (idleFrame && idleAcc > 30)){
      renderer.render(scene, camera);
      cam.dirty = false; idleAcc = 0;
    }
    watchQuality(gap, moving);
  }

  /* słabszy komputer: najpierw niższa rozdzielczość, potem rzadsze liście, na końcu bez wiatru */
  function watchQuality(gap, moving){
    if(window.__T3_FIXED_QUALITY__ || gap > 6000 || document.hidden) return;
    quality.acc += gap; quality.n++;
    if(quality.n < 50 && !(quality.n > 5 && quality.acc > 4000)) return;
    const avg = quality.acc / quality.n; quality.acc = 0; quality.n = 0;
    if(avg > 42 && quality.level < 3){
      quality.level++;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.level >= 1 ? 1 : 2));
      resize(); applyVisualFilters();
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     STEROWANIE MYSZĄ / DOTYKIEM / KLAWIATURĄ + RAYCASTING
     ═══════════════════════════════════════════════════════════════════════════ */
  function attachControls(dom){
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    const activePointers = new Map();
    let dragging = false, actionMode = 'pan', lastX = 0, lastY = 0, moved = 0;
    let pinchDist = 0, pinchMidX = 0, pinchMidY = 0;
    let lastTapTime = 0, lastTapId = null;

    function hitTest(clientX, clientY){
      const rect = dom.getBoundingClientRect();
      mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const visMeshes = pickMeshes.filter(m => m.parent && m.parent.visible);
      const hits = raycaster.intersectObjects(visMeshes, false);
      return hits.length ? hits[0] : null;
    }

    function cursorWorldPoint(clientX, clientY){
      const hit = hitTest(clientX, clientY);
      if(hit) return hit.point.clone();
      const rect = dom.getBoundingClientRect();
      mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const normal = new THREE.Vector3();
      camera.getWorldDirection(normal).negate();
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, cam.target);
      const pt = new THREE.Vector3();
      return raycaster.ray.intersectPlane(plane, pt) ? pt : null;
    }

    dom.addEventListener('contextmenu', e => e.preventDefault());

    dom.addEventListener('pointerdown', e => {
      stopTour();
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      dom.setPointerCapture(e.pointerId);

      if(activePointers.size === 2){
        dragging = false;
        const pts = [...activePointers.values()];
        pinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        pinchMidX = (pts[0].x + pts[1].x) / 2;
        pinchMidY = (pts[0].y + pts[1].y) / 2;
        return;
      }

      if(e.button !== 0 && e.button !== 1 && e.button !== 2) return;
      dragging = true;
      const secondary = (e.button === 2 || e.button === 1 || e.shiftKey || e.altKey || e.ctrlKey);
      actionMode = secondary ? (cfg.dragMode === 'pan' ? 'orbit' : 'pan') : cfg.dragMode;
      lastX = e.clientX; lastY = e.clientY; moved = 0;
      dom.style.cursor = 'grabbing';
    });

    dom.addEventListener('pointermove', e => {
      if(activePointers.has(e.pointerId)) activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if(activePointers.size === 2){
        const pts = [...activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mx = (pts[0].x + pts[1].x) / 2, my = (pts[0].y + pts[1].y) / 2;
        if(pinchDist > 10 && dist > 10) zoomBy(dist / pinchDist);
        panScreenSpace(mx - pinchMidX, my - pinchMidY);
        pinchDist = dist; pinchMidX = mx; pinchMidY = my;
        return;
      }

      if(dragging){
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        lastX = e.clientX; lastY = e.clientY;
        moved += Math.hypot(dx, dy);

        if(actionMode === 'pan'){
          panScreenSpace(dx, dy);
        } else {
          cam.theta -= dx * 0.0055;
          cam.phi = Math.max(0.14, Math.min(Math.PI / 2 + 0.30, cam.phi - dy * 0.0046));
          syncAngleUi();
          cam.dirty = true;
        }
        if(tipEl) tipEl.hidden = true;
        return;
      }

      const hitObj = hitTest(e.clientX, e.clientY);
      const hit = hitObj ? hitObj.object : null;
      if(hit !== hoveredMesh){
        if(hoveredMesh && hoveredMesh.userData.node.id !== selectedId) applyVisualFilters();
        hoveredMesh = hit;
        if(hit && hit.userData.node.id !== selectedId){
          const arr = nodeMap.get(hit.userData.node.id) || [];
          arr.forEach(en => { en.ringMat.opacity = Math.max(en.ringMat.opacity, 0.56); en.ringMat.visible = true; en.group.scale.setScalar(1.03 * lodOf(en.node)); });
        }
        dom.style.cursor = hit ? 'pointer' : (cfg.dragMode === 'pan' ? 'grab' : 'move');
        cam.dirty = true;
      }

      if(hit && tipEl){
        const n = hit.userData.node;
        const rect = host.getBoundingClientRect();
        const rel = (n.id === API.S.root)
          ? T3('Pień rodu (osoba w centrum)', 'Trunk (center person)')
          : (isEN() ? (API.kinEN(API.S.root, n.id) || '') : (API.kin(API.S.root, n.id) || ''));
        const zone = n.gen < 0 ? T3('Korzenie (potomkowie)', 'Roots (descendants)')
          : (n.gen === 0 ? T3('Pień drzewa', 'Main trunk') : (n.isMain ? T3('Korona · główna linia', 'Crown · direct line') : T3('Korona · gałąź boczna', 'Crown · side branch')));
        tipEl.innerHTML =
          `<b>${API.esc(API.nm(n.id))}</b>` +
          `<div class="t3-sub">${API.esc(API.span(n.id))}${rel ? ' · ' + API.esc(rel) : ''}</div>` +
          `<div class="t3-lane">${zone}</div>`;
        tipEl.hidden = false;
        const lx = Math.min(rect.width - 255, Math.max(12, e.clientX - rect.left + 14));
        const ly = Math.min(rect.height - 96, Math.max(12, e.clientY - rect.top - 12));
        tipEl.style.left = lx + 'px';
        tipEl.style.top = ly + 'px';
      } else if(tipEl){
        tipEl.hidden = true;
      }
    });

    const endDrag = e => {
      activePointers.delete(e.pointerId);
      try{ dom.releasePointerCapture(e.pointerId); }catch(_){}
      if(!dragging) return;
      dragging = false;
      dom.style.cursor = hoveredMesh ? 'pointer' : (cfg.dragMode === 'pan' ? 'grab' : 'move');

      if(moved < 6){
        const hitObj = hitTest(e.clientX, e.clientY);
        if(hitObj){
          const id = hitObj.object.userData.node.id;
          const now = Date.now();
          if(now - lastTapTime < 360 && lastTapId === id){
            lastTapTime = 0;
            API.reroot(id);
          } else {
            lastTapTime = now;
            lastTapId = id;
            highlightSelection(id);
            if(!cfg.pathMode) focusNodeById(id, false);
            API.pick(id, { from: '3d' });
          }
        }
      }
    };
    dom.addEventListener('pointerup', endDrag);
    dom.addEventListener('pointercancel', endDrag);

    dom.addEventListener('wheel', e => {
      e.preventDefault();
      stopTour();
      if(e.shiftKey){ stepAngle(e.deltaY > 0 ? 12 : -12); return; }
      const zoomIn = e.deltaY < 0;
      const factor = zoomIn ? 1.16 : (1 / 1.16);
      const nextR = Math.max(9, Math.min(240, cam.radius / factor));
      if(zoomIn && nextR < cam.radius){
        const pt = cursorWorldPoint(e.clientX, e.clientY);
        if(pt){
          cam.target.lerp(pt, 0.22);
          clampTargetToBounds();
          syncActiveGenButton();
        }
      }
      cam.radius = nextR;
      cam.dirty = true;
    }, { passive: false });

    window.addEventListener('keydown', e => {
      if(!active) return;
      const tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
      if(tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)){
        keysDown.add(e.code); cam.dirty = true; e.preventDefault();
      } else if(e.code === 'KeyF'){ focusNodeById(selectedId || API.S.root, true); e.preventDefault(); }
      else if(e.code === 'KeyR'){ applyCameraPreset('iso', false); e.preventDefault(); }
      else if(e.code === 'Escape'){ stopTour(); if(cfg.pathMode){ cfg.pathMode = false; clearPathVisual(); syncHudButtons(); applyVisualFilters(); updateBanner(); } }
      else if(e.code === 'Digit1'){ applyCameraPreset('iso', false); }
      else if(e.code === 'Digit2'){ applyCameraPreset('front', false); }
      else if(e.code === 'Digit3'){ applyCameraPreset('side', false); }
      else if(e.code === 'Digit4'){ applyCameraPreset('top', false); }
    });
    window.addEventListener('keyup', e => { keysDown.delete(e.code); });
    window.addEventListener('blur', () => { keysDown.clear(); });
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     HUD: PRESETY, LIŚCIE, IZOLATOR GAŁĘZI, OŚ CZASU, ŚCIEŻKA, PRZELOT, WINDA
     ═══════════════════════════════════════════════════════════════════════════ */
  function buildHud(){
    bannerEl = document.createElement('div');
    bannerEl.className = 't3-banner';
    bannerEl.hidden = true;
    host.appendChild(bannerEl);

    bannerEl.addEventListener('click', e => {
      if(e.target.closest('[data-bclose]')){
        if(tour.active) stopTour();
        if(cfg.pathMode){
          cfg.pathMode = false;
          clearPathVisual();
          syncHudButtons();
          applyVisualFilters();
          updateBanner();
        }
      }
    });

    hudEl = document.createElement('div');
    hudEl.className = 't3-hud';
    hudEl.innerHTML = `
      <div class="t3-tl" hidden>
        <button type="button" class="t3-tl-play" data-tl="play">▶</button>
        <input type="range" class="t3-tl-rng" min="1700" max="${NOW_Y}" step="1" value="${NOW_Y}" aria-label="Rok na osi czasu">
        <div class="t3-tl-jumps">
          <button type="button" data-yr="1800">1800</button>
          <button type="button" data-yr="1900">1900</button>
          <button type="button" data-yr="1939">1939</button>
          <button type="button" data-yr="${NOW_Y}">${NOW_Y}</button>
        </div>
        <span class="t3-tl-info"></span>
      </div>
      <div class="t3-row">
        <div class="t3-grp" role="group" data-t3grp="cam">
          <button type="button" data-cam="iso"   aria-pressed="true"></button>
          <button type="button" data-cam="front" aria-pressed="false"></button>
          <button type="button" data-cam="side"  aria-pressed="false"></button>
          <button type="button" data-cam="top"   aria-pressed="false"></button>
        </div>
        <div class="t3-grp" role="group" data-t3grp="wing">
          <button type="button" data-wing="both" aria-pressed="true"></button>
          <button type="button" data-wing="back" aria-pressed="false"></button>
        </div>
        <div class="t3-grp" role="group" data-t3grp="leaves">
          <button type="button" data-lv="full"  aria-pressed="true"></button>
          <button type="button" data-lv="light" aria-pressed="false"></button>
          <button type="button" data-lv="off"   aria-pressed="false"></button>
        </div>
        <div class="t3-grp" role="group" data-t3grp="season">
          <button type="button" data-sea="spring" aria-pressed="false"></button>
          <button type="button" data-sea="summer" aria-pressed="true"></button>
          <button type="button" data-sea="autumn" aria-pressed="false"></button>
          <button type="button" data-sea="winter" aria-pressed="false"></button>
        </div>
        <div class="t3-grp" role="group" data-t3grp="exp">
          <button type="button" data-exp="tl"   aria-pressed="false"></button>
          <button type="button" data-exp="tour" aria-pressed="false"></button>
        </div>
      </div>
      <div class="t3-row t3-br-row">
        <div class="t3-grp t3-br" role="group" data-t3grp="branch">
          <button type="button" data-br="ALL" aria-pressed="true"></button>
          <button type="button" data-br="P"   aria-pressed="false"><i style="background:var(--P)"></i><span></span></button>
          <button type="button" data-br="S"   aria-pressed="false"><i style="background:var(--S)"></i><span></span></button>
          <button type="button" data-br="D"   aria-pressed="false"><i style="background:var(--D)"></i><span></span></button>
          <button type="button" data-br="G"   aria-pressed="false"><i style="background:var(--G)"></i><span></span></button>
          <button type="button" data-br="A"   aria-pressed="false"><i style="background:var(--A)"></i><span></span></button>
        </div>
      </div>
      <div class="t3-meta">
        <span class="t3-stat"></span>
        <span class="t3-help"></span>
      </div>
    `;
    statsEl = hudEl.querySelector('.t3-stat');
    tlEl = hudEl.querySelector('.t3-tl');
    host.appendChild(hudEl);

    navEl = document.createElement('div');
    navEl.className = 't3-nav';
    navEl.innerHTML = `
      <div class="t3-grp" role="group" data-t3grp="drag">
        <button type="button" data-drag="pan"   aria-pressed="true"></button>
        <button type="button" data-drag="orbit" aria-pressed="false"></button>
        <button type="button" data-act="path"   aria-pressed="false"></button>
        <button type="button" data-act="focus"></button>
      </div>
      <div class="t3-rot">
        <button type="button" data-rot="-25" aria-label="Obróć w lewo">↺</button>
        <input type="range" class="t3-rng" min="-85" max="85" step="1" value="14" aria-label="Kąt obrotu">
        <span class="t3-deg">+14°</span>
        <button type="button" data-rot="25" aria-label="Obróć w prawo">↻</button>
      </div>
    `;
    angleSlider = navEl.querySelector('.t3-rng');
    angleReadout = navEl.querySelector('.t3-deg');
    host.appendChild(navEl);

    elevEl = document.createElement('div');
    elevEl.className = 't3-elev';
    elevEl.setAttribute('role', 'group');
    host.appendChild(elevEl);

    tipEl = document.createElement('div');
    tipEl.className = 't3-tip';
    tipEl.hidden = true;
    host.appendChild(tipEl);

    hudEl.addEventListener('click', e => {
      const bCam = e.target.closest('[data-cam]');
      if(bCam){ applyCameraPreset(bCam.dataset.cam, false); return; }
      const bWing = e.target.closest('[data-wing]');
      if(bWing){ cfg.wingMode = bWing.dataset.wing; syncHudButtons(); rebuildScene(false); return; }
      const bLv = e.target.closest('[data-lv]');
      if(bLv){ cfg.leavesMode = bLv.dataset.lv; syncHudButtons(); applyVisualFilters(); return; }
      const bSe = e.target.closest('[data-sea]');
      if(bSe){ setSeason(bSe.dataset.sea); return; }
      const bBr = e.target.closest('[data-br]');
      if(bBr){ cfg.branchFilter = bBr.dataset.br; syncHudButtons(); applyVisualFilters(); return; }
      const bExp = e.target.closest('[data-exp]');
      if(bExp){
        if(bExp.dataset.exp === 'tl'){
          tl.open = !tl.open;
          if(!tl.open) stopTimelinePlay();
          else { stopTour(); if(tl.year >= tl.maxY) tl.year = 1939; }
          tlEl.hidden = !tl.open;
          syncTimelineSliderRange();
          syncHudButtons();
          applyVisualFilters();
        } else if(bExp.dataset.exp === 'tour'){
          if(tour.active) stopTour();
          else startTour();
        }
        return;
      }
      const bTlPlay = e.target.closest('[data-tl="play"]');
      if(bTlPlay){
        if(tl.playing) stopTimelinePlay();
        else {
          stopTour();
          if(tl.year >= tl.maxY - 1) tl.year = tl.minY;
          tl.playing = true;
          syncTimelinePlayBtn();
          cam.dirty = true;
        }
        return;
      }
      const bYr = e.target.closest('[data-yr]');
      if(bYr){
        stopTimelinePlay();
        tl.year = Math.max(tl.minY, Math.min(tl.maxY, Number(bYr.dataset.yr)));
        const rng = tlEl.querySelector('.t3-tl-rng');
        if(rng) rng.value = String(tl.year);
        applyVisualFilters();
      }
    });

    const tlRng = tlEl.querySelector('.t3-tl-rng');
    tlRng.addEventListener('input', () => {
      stopTimelinePlay();
      tl.year = Number(tlRng.value);
      applyVisualFilters();
    });

    navEl.addEventListener('click', e => {
      const bDrag = e.target.closest('[data-drag]');
      if(bDrag){
        cfg.dragMode = bDrag.dataset.drag;
        syncHudButtons();
        updateHudTexts();
        if(renderer) renderer.domElement.style.cursor = (cfg.dragMode === 'pan' ? 'grab' : 'move');
        return;
      }
      const bRot = e.target.closest('[data-rot]');
      if(bRot){ stepAngle(Number(bRot.dataset.rot)); return; }
      const bAct = e.target.closest('[data-act]');
      if(bAct){
        if(bAct.dataset.act === 'focus'){
          focusNodeById(selectedId || API.S.root, true);
        } else if(bAct.dataset.act === 'path'){
          cfg.pathMode = !cfg.pathMode;
          if(cfg.pathMode){ stopTour(); buildKinshipPathVisual(selectedId); }
          else { clearPathVisual(); applyVisualFilters(); updateBanner(); }
          syncHudButtons();
        }
      }
    });

    angleSlider.addEventListener('input', () => setAngleDeg(Number(angleSlider.value)));
    angleReadout.style.cursor = 'pointer';
    angleReadout.addEventListener('click', () => setAngleDeg(0));

    elevEl.addEventListener('click', e => {
      const bg = e.target.closest('button[data-gen]');
      if(bg) goToGeneration(Number(bg.dataset.gen));
    });

    updateHudTexts();
    syncHudButtons();
  }

  function syncTimelineSliderRange(){
    if(!tlEl) return;
    const rng = tlEl.querySelector('.t3-tl-rng');
    if(rng){ rng.min = String(tl.minY); rng.max = String(tl.maxY); rng.value = String(Math.round(tl.year)); }
    syncTimelinePlayBtn();
  }

  function syncTimelinePlayBtn(){
    if(!tlEl) return;
    const b = tlEl.querySelector('[data-tl="play"]');
    if(b) b.textContent = tl.playing ? '⏸' : '▶';
  }

  function updateBanner(pathIds, tourGen, tourProg){
    if(!bannerEl) return;
    if(tour.active){
      const g = (tourGen !== undefined) ? tourGen : 0;
      const span = tour.genSpanY.get(g);
      const yrTxt = span ? ` · ${span[0]}–${span[1]}` : '';
      const pct = Math.round((tourProg || 0) * 100);
      bannerEl.innerHTML =
        `<span><b>${T3('Przelot po drzewie', 'Tree Tour')}</b> · ${API.esc(genLabel(g))}${API.esc(yrTxt)} (${pct}%)</span>` +
        `<button type="button" data-bclose="1">${T3('⏹ Zatrzymaj', '⏹ Stop')}</button>`;
      bannerEl.hidden = false;
      return;
    }
    if(cfg.pathMode){
      if(pathIds && pathIds.length >= 2){
        const toId = pathIds[pathIds.length - 1];
        const rel = isEN() ? (API.kinEN(API.S.root, toId) || '') : (API.kin(API.S.root, toId) || '');
        const steps = pathIds.length - 1;
        bannerEl.innerHTML =
          `<span><b>${T3('Ścieżka krwi', 'Bloodline Path')}:</b> ${API.esc(API.nm(API.S.root))} → ${API.esc(API.nm(toId))}` +
          `${rel ? ' · <em>' + API.esc(rel) + '</em>' : ''} (${steps} ${T3('kroków', 'steps')})</span>` +
          `<button type="button" data-bclose="1">×</button>`;
      } else {
        bannerEl.innerHTML =
          `<span><b>${T3('Ścieżka krwi aktywna', 'Bloodline Path active')}:</b> ${T3('kliknij dowolną kartę krewnego', 'click any relative card')}</span>` +
          `<button type="button" data-bclose="1">×</button>`;
      }
      bannerEl.hidden = false;
      return;
    }
    bannerEl.hidden = true;
  }

  function rebuildElevator(){
    if(!elevEl) return;
    elevEl.innerHTML = availableGens.map(g =>
      `<button type="button" data-gen="${g}" title="${API.esc(genLabel(g))}" aria-pressed="false">${API.esc(genShort(g))}</button>`
    ).join('');
    syncActiveGenButton();
  }

  function updateHudTexts(){
    if(!hudEl) return;
    const set = (root, sel, pl, en, titlePl, titleEn) => {
      const el = root && root.querySelector(sel);
      if(!el) return;
      el.textContent = T3(pl, en);
      if(titlePl) el.title = T3(titlePl, titleEn);
    };
    set(hudEl, '[data-cam="iso"]',   'Drzewo',    'Tree',    'Widok 3D na całe drzewo (klawisz 1)', '3D view of the tree (key 1)');
    set(hudEl, '[data-cam="front"]', 'Front',     'Front',   'Na wprost głównej osi (klawisz 2)', 'Straight-on main axis (key 2)');
    set(hudEl, '[data-cam="side"]',  'Z boku',    'Side',    'Widok boczny na konary i gałęzie (klawisz 3)', 'Side view of branches (key 3)');
    set(hudEl, '[data-cam="top"]',   'Z góry',    'Top',     'Widok na koronę z góry (klawisz 4)', 'Top-down crown view (key 4)');
    set(hudEl, '[data-wing="both"]', 'Korona 360°','Crown ±','Okrągła, zrównoważona korona wokół pnia (±Z)', 'Balanced round crown around trunk (±Z)');
    set(hudEl, '[data-wing="back"]', 'W głąb',    'Depth',   'Gałęzie boczne za główną osią (−Z)', 'Side branches behind main axis (−Z)');
    set(hudEl, '[data-lv="full"]',   'Liście',    'Leaves',  'Bujna korona z liśćmi dębu 3D', 'Full 3D oak leaf crown');
    set(hudEl, '[data-lv="light"]',  'Lekkie',    'Light',   'Rzadsze liście – lepiej widać konary i karty', 'Sparser leaves – branches and cards show better');
    set(hudEl, '[data-lv="off"]',    'Konary',    'Bare',    'Same sękate konary bez liści', 'Bare gnarled branches only');
    set(hudEl, '[data-sea="spring"]', 'Wiosna',    'Spring',  'Młode, jasne liście i kwiaty na łące', 'Fresh young leaves and meadow flowers');
    set(hudEl, '[data-sea="summer"]', 'Lato',      'Summer',  'Pełna, zielona korona', 'Full green crown');
    set(hudEl, '[data-sea="autumn"]', 'Jesień',    'Fall',    'Złote i rude liście, dywan liści pod dębem', 'Golden and rust leaves, leaf carpet under the oak');
    set(hudEl, '[data-sea="winter"]', 'Zima',      'Winter',  'Nagie konary w śniegu – najlepiej widać budowę drzewa i wszystkie karty', 'Bare snowy branches – best view of the structure and all cards');
    set(hudEl, '[data-exp="tl"]',    'Oś czasu',  'Timeline','Wzrost drzewa w czasie', 'Tree growth over time');
    set(hudEl, '[data-exp="tour"]',  '▶ Przelot', '▶ Tour',  'Filmowy lot od korzeni przez pień po koronę', 'Guided flight from roots to crown');

    set(hudEl, '[data-br="ALL"]',      'Wszystkie',    'All',       'Pokaż wszystkie gałęzie', 'Show all branches');
    // nazwy gałęzi: z konfiguracji strony (window.__TREE3D_CFG__.branches) albo domyślne
    const brCfg = (window.__TREE3D_CFG__ && window.__TREE3D_CFG__.branches) || {
P: ['Linia dziadka (ojc.)', "Father's father"], S: ['Linia dziadka (mat.)', "Mother's father"], D: ['Linia babci (ojc.)', "Father's mother"], G: ['Linia babci (mat.)', "Mother's mother"], A: ['Gałęzie boczne', 'Side branches']
    };
    for(const k of ['P', 'S', 'D', 'G', 'A']){
      const b = hudEl.querySelector(`[data-br="${k}"]`), n = brCfg[k];
      if(!b) continue;
      b.hidden = !n;
      if(n){ b.querySelector('span').textContent = T3(n[0], n[1]); if(n[2]) b.title = T3(n[2], n[3] || n[2]); }
    }

    set(navEl, '[data-drag="pan"]',   'Przesuwaj', 'Pan',    'LPM przesuwa, PPM/Shift obraca', 'Left-drag pans, Right/Shift orbits');
    set(navEl, '[data-drag="orbit"]', 'Obracaj',   'Orbit',  'LPM obraca, PPM/Shift przesuwa', 'Left-drag orbits, Right/Shift pans');
    set(navEl, '[data-act="path"]',   'Ścieżka',   'Path',   'Złota ścieżka pokrewieństwa', 'Golden kinship path');
    set(navEl, '[data-act="focus"]',  'Skup',      'Focus',  'Przeleć do wybranej osoby (F)', 'Fly to selected person (F)');
    set(navEl, '[data-rot="-25"]',    '↺',         '↺',      'Obróć w lewo o 25° (Q)', 'Rotate left 25° (Q)');
    set(navEl, '[data-rot="25"]',     '↻',         '↻',      'Obróć w prawo o 25° (E)', 'Rotate right 25° (E)');
    if(angleReadout) angleReadout.title = T3('Kliknij, aby wyzerować kąt (0°)', 'Click to reset angle (0°)');

    const help = hudEl.querySelector('.t3-help');
    if(help){
      help.textContent = (cfg.dragMode === 'pan')
        ? T3('LPM: przesuń · PPM/Shift lub suwak: obrót · Kółko: zoom do kursora · WASD',
             'Left-drag: pan · Right/Shift or slider: rotate · Scroll: zoom to cursor · WASD')
        : T3('LPM: obrót · PPM/Shift: przesuń · Kółko: zoom do kursora · WASD',
             'Left-drag: orbit · Right/Shift: pan · Scroll: zoom to cursor · WASD');
    }
    if(elevEl) elevEl.setAttribute('aria-label', T3('Winda pokoleń', 'Generation elevator'));
  }

  function syncHudButtons(){
    if(hudEl){
      hudEl.querySelectorAll('[data-cam]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cam === cfg.camPreset)));
      hudEl.querySelectorAll('[data-wing]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.wing === cfg.wingMode)));
      hudEl.querySelectorAll('[data-lv]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lv === cfg.leavesMode)));
      hudEl.querySelectorAll('[data-br]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.br === cfg.branchFilter)));
      hudEl.querySelectorAll('[data-sea]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sea === cfg.season)));
      const bTl = hudEl.querySelector('[data-exp="tl"]');
      if(bTl) bTl.setAttribute('aria-pressed', String(tl.open));
      const bTr = hudEl.querySelector('[data-exp="tour"]');
      if(bTr) bTr.setAttribute('aria-pressed', String(tour.active));
    }
    if(navEl){
      navEl.querySelectorAll('[data-drag]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.drag === cfg.dragMode)));
      const bP = navEl.querySelector('[data-act="path"]');
      if(bP) bP.setAttribute('aria-pressed', String(cfg.pathMode));
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════════
     INICJALIZACJA I API PUBLICZNE (window.Tree3D)
     ═══════════════════════════════════════════════════════════════════════════ */
  function ensureInit(api){
    API = api;
    if(renderer) return true;
    if(typeof THREE === 'undefined'){
      console.error('Tree3D: Three.js not loaded');
      return false;
    }
    host = document.getElementById('tree3d');
    if(!host) return false;
    host.replaceChildren();   // strona zapisana z włączonym 3D ma tu stary panel

    canvasWrap = document.createElement('div');
    canvasWrap.className = 't3-canvas';
    host.appendChild(canvasWrap);

    const w = Math.max(300, host.clientWidth || 900);
    const h = Math.max(300, host.clientHeight || 600);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    canvasWrap.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(40, w / h, 0.2, 2200);
    cam.target = new THREE.Vector3(0, 6, 0);
    cam.curTarget = new THREE.Vector3(0, 6, 0);

    attachControls(renderer.domElement);
    buildHud();

    if(typeof ResizeObserver !== 'undefined'){
      resizeObs = new ResizeObserver(() => resize());
      resizeObs.observe(host);
    }
    window.addEventListener('resize', resize);
    return true;
  }

  function resize(){
    if(!renderer || !host || !active) return;
    const w = host.clientWidth, h = host.clientHeight;
    if(w < 10 || h < 10) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    cam.dirty = true;
  }

  window.Tree3D = {
    mount(api, keepCam){
      if(!ensureInit(api)) return false;
      active = true;
      host.hidden = false;
      updateHudTexts();                 // nazwy gałęzi mogły się zmienić po edycji lub imporcie
      resize();
      rebuildScene(!!keepCam);
      if(!rafId) loop(performance.now());
      return true;
    },
    pause(){
      active = false;
      stopTour();
      stopTimelinePlay();
      keysDown.clear();
      if(host) host.hidden = true;
      if(tipEl) tipEl.hidden = true;
      if(rafId){ cancelAnimationFrame(rafId); rafId = 0; }
    },
    rebuild(api, keepCam){
      if(api) API = api;
      if(!active || !renderer) return;
      updateHudTexts();
      rebuildScene(!!keepCam);
    },
    select(id, fly){
      if(!active || !renderer) return;
      highlightSelection(id);
      if(fly && !cfg.pathMode) focusNodeById(id, true);
    },
    zoom(factor){ if(active) zoomBy(factor); },
    fitAll(){ if(active) fitAll3D(); },
    frameRoot(){ if(active) applyCameraPreset(cfg.camPreset, false); },
    setPreset(p){ if(active) applyCameraPreset(p, false); },
    setWingMode(m){ if(!active) return; cfg.wingMode = m; syncHudButtons(); rebuildScene(false); },
    setCardFace(f){ if(!active) return; cfg.cardFace = f; syncHudButtons(); rebuildScene(true); },
    setLeavesMode(m){ if(!active) return; cfg.leavesMode = m; syncHudButtons(); applyVisualFilters(); },
    setSeason(name){ setSeason(name); },
    setBranch(br){ if(!active) return; cfg.branchFilter = br || 'ALL'; syncHudButtons(); applyVisualFilters(); },
    setPathMode(on, targetId){
      if(!active) return;
      cfg.pathMode = !!on;
      if(targetId) selectedId = targetId;
      if(cfg.pathMode) buildKinshipPathVisual(selectedId);
      else { clearPathVisual(); applyVisualFilters(); updateBanner(); }
      syncHudButtons();
    },
    setTimeline(open, year){
      if(!active) return;
      tl.open = !!open;
      if(!tl.open) stopTimelinePlay();
      if(year !== undefined) tl.year = Math.max(tl.minY, Math.min(tl.maxY, Number(year)));
      if(tlEl) tlEl.hidden = !tl.open;
      syncTimelineSliderRange();
      syncHudButtons();
      applyVisualFilters();
    },
    startTour(){ if(active) startTour(); },
    stopTour(){ stopTour(); },
    setAngle(deg){ if(active) setAngleDeg(deg); },
    goToGen(g){ if(active) goToGeneration(g); },
    refreshTheme(){ if(active && renderer){ rebuildScene(true); } },
    refreshLang(){ if(renderer){ updateHudTexts(); rebuildElevator(); if(active) rebuildScene(true); } },
    isActive(){ return active; },
    getStats(){
      const info = renderer ? renderer.info : null;
      return {
        count: allNodes.length,
        crown: allNodes.filter(n => n.gen > 0).length,
        trunk: allNodes.filter(n => n.gen === 0).length,
        roots: allNodes.filter(n => n.gen < 0).length,
        depthZSpan: lastLayout ? Math.round(lastLayout.bounds.maxZ - lastLayout.bounds.minZ) : 0,
        minZ: lastLayout ? Math.round(lastLayout.bounds.minZ) : 0,
        maxZ: lastLayout ? Math.round(lastLayout.bounds.maxZ) : 0,
        boughs: foliageMeta.length,
        approxOakLeaves: foliageMeta.length * 3 * 62,
        triangles: info ? info.render.triangles : 0, drawCalls: info ? info.render.calls : 0, quality: quality.level,
        geometries: info ? info.memory.geometries : 0,
        avatarsLoaded: window.__AVATARS_3D__ ? Object.keys(window.__AVATARS_3D__).length : 0
      };
    },
    audit(){
      if(!lastLayout) return { ok: true, nodes: 0, overlaps: 0, dangling: 0 };
      const ns = lastLayout.nodes, es = lastLayout.edges, cps = lastLayout.couples;
      const boxOf = n => {
        const w = n.isMain ? CARD_W : SCARD_W;
        const h = n.isMain ? CARD_H : SCARD_H;
        const sideRot = (!n.isMain && cfg.cardFace === 'wing');
        const hx = sideRot ? 0.15 : (w / 2 - 0.04);
        const hz = sideRot ? (w / 2 - 0.04) : 0.15;
        const hy = h / 2 - 0.04;
        return { x0: n.x - hx, x1: n.x + hx, y0: n.y - hy, y1: n.y + hy, z0: n.z - hz, z1: n.z + hz };
      };
      const boxes = ns.map(boxOf);
      const overlaps = [];
      for(let i = 0; i < ns.length; i++){
        for(let j = i + 1; j < ns.length; j++){
          const a = boxes[i], b = boxes[j];
          if(a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0 && a.z0 < b.z1 && a.z1 > b.z0){
            overlaps.push([ns[i].id, ns[j].id, ns[i].gen, ns[j].gen]);
          }
        }
      }
      const rails = es.filter(e => e.kind === 'wingRail');
      const anchored = pt => {
        for(const c of cps){
          if(Math.hypot(pt.x - c.x, pt.y - c.y, pt.z - c.z) < 0.25) return true;
        }
        for(let i = 0; i < ns.length; i++){
          const n = ns[i], w = n.isMain ? CARD_W : SCARD_W, h = n.isMain ? CARD_H : SCARD_H;
          const sideRot = (!n.isMain && cfg.cardFace === 'wing');
          const hx = (sideRot ? 0.25 : w / 2) + 0.25;
          const hz = (sideRot ? w / 2 : 0.25) + 0.25;
          const hy = h / 2 + 0.25;
          if(Math.abs(pt.x - n.x) <= hx && Math.abs(pt.y - n.y) <= hy && Math.abs(pt.z - n.z) <= hz) return true;
        }
        for(const r of rails){
          const zMin = Math.min(r.mid.z, r.to.z) - 0.25, zMax = Math.max(r.mid.z, r.to.z) + 0.25;
          if(Math.abs(pt.x - r.mid.x) < 0.25 && Math.abs(pt.y - r.mid.y) < 0.25 && pt.z >= zMin && pt.z <= zMax) return true;
        }
        return false;
      };
      const dangling = [];
      for(const e of es){
        if(!anchored(e.from) || !anchored(e.to)){
          dangling.push({ kind: e.kind, fromOk: anchored(e.from), toOk: anchored(e.to) });
        }
      }
      return { nodes: ns.length, edges: es.length, overlaps: overlaps.length, dangling: dangling.length };
    }
  };
})();
