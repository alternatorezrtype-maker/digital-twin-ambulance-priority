// Headless runner for the digital-twin simulator (index.html).
// Runs the page's own simulation code unchanged, except for: rendering stubs,
// a seeded random generator, an optional switch that turns junction reservation off,
// and an export of the simulation internals.
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');

const HTML = fs.readFileSync(process.env.SIM_HTML || path.join(__dirname, 'index.html'), 'utf8');
let SRC = HTML.slice(HTML.lastIndexOf('<script>') + 8, HTML.lastIndexOf('</script>'));
const must = (from, to) => { if (!SRC.includes(from)) throw new Error('patch target missing: ' + from.slice(0, 60)); SRC = SRC.replace(from, to); };
// initial vehicle count must be known before the page prefills the network
must('density=45', 'density=(globalThis.__DENS||45)');
// junction reservation off (E3 ablation): keep only the same-approach queue rule
must('function junctionFree(c){', 'function junctionFree(c){if(globalThis.__NORES){const from=sk(c.a,c.b);if(Math.abs(c.tlat-c.lat)>.05)return false;for(const o of segMap[from]||[])if(o!==c&&o.mode===\'road\'&&(o.s>c.s||(o.s===c.s&&o.id<c.id))&&o.s<c.s+(o.len+c.len)/2+1&&atLat(c.lat,c.wid,o,.3))return false;return true;}');
// export internals
const EXPORT = `
globalThis.SIM={step,dispatch,setComm,place,cars,nodes,ambTrips,trips,comm,hosp,
 get simT(){return simT}, get tripsDone(){return tripsDone},
 set density(v){density=v}, set adaptive(v){adaptive=v}, get adaptive(){return adaptive},
 set autoComm(v){autoComm=v}, set autoD(v){autoD=v}};`;
const close = SRC.lastIndexOf('}');
SRC = SRC.slice(0, close) + EXPORT + SRC.slice(close);

// universal stub for three.js and DOM objects
function stub() {
  const f = function () {};
  const p = new Proxy(f, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then') return undefined;
      if (k in t && typeof k === 'string' && k !== 'name' && k !== 'length' && k !== 'prototype') return t[k];
      return p;
    },
    set(t, k, v) { t[k] = v; return true; },
    apply() { return p; },
    construct() { return p; },
  });
  return p;
}
function element() {
  const e = { style: {}, children: [], checked: false, value: '', textContent: '', innerHTML: '', hidden: false, dataset: {},
    addEventListener() {}, setAttribute() {}, appendChild() {}, querySelector() { return element(); }, querySelectorAll() { return []; },
    getContext() { return stub(); }, getBoundingClientRect() { return { left: 0, top: 0, width: 1, height: 1 }; },
    clientWidth: 0, clientHeight: 0 };
  return e;
}

function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const script = new vm.Script(SRC, { filename: 'sim.js' });

// create a fresh, independent twin; same seed + same actions => identical state (used for cloning)
function makeSim(seed, density, opts = {}) {
  const els = {};
  const sb = {
    console, THREE: stub(), window: { devicePixelRatio: 1 }, navigator: {},
    performance: { now: () => 0 }, requestAnimationFrame() {},
    ResizeObserver: class { observe() {} },
    document: { getElementById: id => els[id] || (els[id] = element()), createElement: () => element(), querySelectorAll: () => [] },
    __DENS: density, __NORES: !!opts.noReservation,
  };
  sb.globalThis = sb;
  const ctx = vm.createContext(sb);
  vm.runInContext('Math.random=(' + mulberry32.toString() + ')(' + (seed >>> 0) + ');', ctx);
  script.runInContext(ctx);
  return sb.SIM;
}

module.exports = { makeSim };
