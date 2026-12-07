// E1–E3 experiments on the digital-twin simulator. Writes raw CSVs to ./results
'use strict';
const fs = require('fs');
const { makeSim } = require('./headless');
const DT = 0.04, WARM = 60;
fs.mkdirSync('results', { recursive: true });
const csv = (name, rows) => { const k = Object.keys(rows[0]); fs.writeFileSync('results/' + name, k.join(',') + '\n' + rows.map(r => k.map(x => r[x]).join(',')).join('\n') + '\n'); };
const LEVELS = [['light', 20], ['normal', 45], ['rush', 85]];
const COMMS = { all_on: { v2v: 1, v2i: 1, v2x: 1 }, no_v2x: { v2v: 1, v2i: 1, v2x: 0 }, all_off: { v2v: 0, v2i: 0, v2x: 0 }, v2i_only: { v2v: 0, v2i: 1, v2x: 0 } };
function setComms(S, c) { ['v2v', 'v2i', 'v2x'].forEach(k => S.setComm(k, !!c[k], true)); }
const which = process.argv[2] || 'all';

// ---------- E1: paired ambulance trips ----------
// Each trial: warm up in normal traffic (communication off), then clone the twin at the dispatch moment
// (identical seed and history) and run the same ambulance trip under three communication settings.
if (which === 'all' || which === 'e1') {
  const rows = [];
  for (const [lvl, dens] of LEVELS) for (let trial = 0; trial < 40; trial++) {
    const seed = 1000 * dens + trial;
    for (const cond of ['all_on', 'no_v2x', 'all_off']) {
      const S = makeSim(seed, dens);
      S.autoComm = false;
      for (let i = 0; i < WARM / DT; i++) S.step(DT);
      setComms(S, COMMS[cond]);
      S.dispatch();
      const amb = S.cars.find(c => c.amb);
      let n = 0, stopped = 0, spd = 0, samples = 0;
      while (!S.ambTrips.length && n < 600 / DT) {
        S.step(DT); n++;
        const others = S.cars.filter(c => !c.amb);
        stopped += others.filter(c => c.v < 1).length; spd += others.length ? others.reduce((a, c) => a + c.v, 0) / others.length : 0; samples++;
      }
      const t = S.ambTrips[0];
      rows.push({ level: lvl, vehicles: dens, trial, seed, condition: cond, gate: amb ? amb.a : '', via: amb && amb.via != null ? amb.via : '',
        finished: t ? 1 : 0, travel_time_s: t ? t.time.toFixed(2) : '', stops: t ? t.stops : '', time_stopped_s: t ? t.wait.toFixed(2) : '',
        others_stopped_mean: (stopped / samples).toFixed(3), others_speed_mean_ms: (spd / samples).toFixed(3) });
    }
    if (trial % 10 === 9) console.log('E1', lvl, trial + 1);
  }
  csv('e1_ambulance_trips.csv', rows);
}

// ---------- E2: network performance without ambulances ----------
if (which === 'all' || which === 'e2') {
  const rows = [];
  const CONDS = [['all_off', 'fixed'], ['v2i_only', 'fixed'], ['v2i_only', 'adaptive'], ['all_on', 'adaptive']];
  for (const [lvl, dens] of LEVELS) for (const [cm, sig] of CONDS) for (let run = 0; run < 5; run++) {
    const S = makeSim(500000 + dens * 10 + run, dens);
    S.autoComm = false; S.adaptive = sig === 'adaptive'; setComms(S, COMMS[cm]);
    for (let i = 0; i < WARM / DT; i++) S.step(DT);
    const done0 = S.tripsDone; const tripLog = [];
    let lastLen = S.trips.length, q = 0, sp = 0, ns = 0, acc = 0;
    for (let i = 0; i < 600 / DT; i++) {
      const before = S.tripsDone; S.step(DT);
      const k = S.tripsDone - before; for (let j = 0; j < k; j++) tripLog.push(S.trips[S.trips.length - k + j]);
      acc += DT; if (acc >= 1 - 1e-9) { acc = 0; q += S.cars.filter(c => c.v < 1).length; sp += S.cars.reduce((a, c) => a + c.v, 0) / S.cars.length; ns++; }
    }
    const trips = S.tripsDone - done0;
    rows.push({ level: lvl, vehicles: dens, communication: cm, signals: sig, run,
      trips_completed: trips, throughput_veh_per_min: (trips / 10).toFixed(2),
      mean_wait_per_trip_s: (tripLog.reduce((a, t) => a + t.wait, 0) / tripLog.length).toFixed(3),
      mean_trip_time_s: (tripLog.reduce((a, t) => a + t.time, 0) / tripLog.length).toFixed(3),
      mean_queued_veh: (q / ns).toFixed(3), mean_speed_kmh: (sp / ns * 3.6).toFixed(3) });
    console.log('E2', lvl, cm, sig, run);
  }
  csv('e2_network.csv', rows);
}

// ---------- E3: junction reservation ablation with an overlap check ----------
function corners(c) { const hl = Math.hypot(c.hx, c.hz) || 1, fx = c.hx / hl, fz = c.hz / hl, rx = fz, rz = -fx, L = c.len / 2, W = c.wid / 2;
  return [[c.x + fx * L + rx * W, c.z + fz * L + rz * W], [c.x + fx * L - rx * W, c.z + fz * L - rz * W], [c.x - fx * L - rx * W, c.z - fz * L - rz * W], [c.x - fx * L + rx * W, c.z - fz * L + rz * W]]; }
function sat(A, B) { // separating-axis test for two convex quadrilaterals
  for (const P of [A, B]) for (let i = 0; i < 4; i++) { const p = P[i], q = P[(i + 1) % 4], ax = -(q[1] - p[1]), az = q[0] - p[0];
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const v of A) { const d = v[0] * ax + v[1] * az; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const v of B) { const d = v[0] * ax + v[1] * az; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 < b0 || b1 < a0) return false; }
  return true; }
if (which === 'all' || which === 'e3') {
  const rows = [];
  for (const [lvl, dens] of [['normal', 45], ['rush', 85]]) for (const cm of ['all_on', 'all_off']) for (const res of [1, 0]) for (let run = 0; run < 3; run++) {
    const S = makeSim(900000 + dens * 10 + run, dens, { noReservation: !res });
    S.autoComm = false; setComms(S, COMMS[cm]); S.autoD = true;
    for (let i = 0; i < WARM / DT; i++) S.step(DT);
    const done0 = S.tripsDone, amb0 = S.ambTrips.length, pairs = new Map();
    for (let i = 0; i < 900 / DT; i++) {
      S.step(DT);
      if (i % 2) continue; // every 0.08 s
      S.cars.forEach(S.place);
      const C = S.cars, K = C.map(corners);
      for (let a = 0; a < C.length; a++) for (let b = a + 1; b < C.length; b++) {
        const A = C[a], B = C[b]; if ((A.x - B.x) ** 2 + (A.z - B.z) ** 2 > 64) continue;
        if (sat(K[a], K[b])) { const key = A.id < B.id ? A.id + '|' + B.id : B.id + '|' + A.id;
          if (!pairs.has(key)) pairs.set(key, { amb: A.amb || B.amb, junction: A.mode === 'turn' || B.mode === 'turn' }); }
      }
    }
    const P = [...pairs.values()], at = S.ambTrips.slice(amb0);
    rows.push({ level: lvl, vehicles: dens, communication: cm, reservation: res ? 'on' : 'off', run,
      overlapping_pairs: P.length, pairs_in_junction: P.filter(p => p.junction).length, pairs_with_ambulance: P.filter(p => p.amb).length,
      trips_completed: S.tripsDone - done0, ambulance_trips: at.length,
      ambulance_mean_time_s: at.length ? (at.reduce((a, t) => a + t.time, 0) / at.length).toFixed(2) : '' });
    console.log('E3', lvl, cm, res ? 'on' : 'off', run, P.length);
  }
  csv('e3_reservation.csv', rows);
}
