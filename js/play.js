/* 打球のプレー：打球の物理、9人の守備、走者、送球、塁審の判定を一度に計算する。
   結果（アウト・進塁・得点・記録）と、3Dで見せる動き（ボール・野手・走者の位置の記録）を同時に作る。
   座標：本塁=原点、+z=中堅方向、+x=一塁側、y=上。単位はメートルと秒。 */
(function (root) {
  "use strict";
  const B45 = 19.4, BD = Math.hypot(B45, B45);
  const BASE = [[0, 0], [B45, B45], [0, 2 * B45], [-B45, B45], [0, 0]];
  // 本拠地球場の広さ（両翼・左右中間・中堅・フェンスの高さ）
  const PARKS = {
    hawks: { key: "hawks", name: "みずほPayPayドーム福岡", short: "PayPayドーム", line: 100, gap: 110, center: 122, fenceH: 4.2, dome: true, roofH: 84, ledFence: true, vision: [60, 16] },
    buffaloes: { key: "buffaloes", name: "京セラドーム大阪", short: "京セラドーム", line: 100, gap: 116, center: 122, fenceH: 4.2, dome: true, roofH: 80, ledFence: false, vision: [40, 13] },
    generic: { key: "generic", name: "屋外球場", short: "屋外球場", line: 100, gap: 116, center: 122, fenceH: 4.0, dome: false, ledFence: false, vision: [36, 18] },
  };
  // 左右中間を通る滑らかなフェンスの線（中堅からの角度 a）
  function makeFence(pk) {
    const L = pk.line, G = pk.gap, Cn = pk.center;
    return a => { const u = Math.min(1, Math.abs(a) / (Math.PI / 4)); return Cn * 2 * (u - 0.5) * (u - 1) - G * 4 * u * (u - 1) + L * 2 * u * (u - 0.5); };
  }
  let PARK = PARKS.generic, fenceDist = makeFence(PARK), FENCE_H = PARK.fenceH;
  // 球場ごとの違い：風（m/s、x=一塁側 z=中堅方向）、飛びやすさ（空気の薄さ）、芝の種類（人工芝は速く、天然芝は遅く、土は不規則に跳ねる）、左翼の高い壁
  let WIND = { x: 0, z: 0 }, DRAGF = 1, TURF = "art", WALL_L = 0, FRND = Math.random;
  function setPark(pk) {
    pk = pk || PARKS.generic;
    WIND = pk.windV || { x: 0, z: 0 }; DRAGF = 1 - ((pk.carry || 1) - 1) * 1.4; TURF = pk.turf || (pk.dome ? "art" : "grass"); WALL_L = pk.wallL || 0;
    if (pk === PARK) return; PARK = pk; fenceDist = makeFence(pk); FENCE_H = pk.fenceH;
  }
  // その方向のフェンスの高さ（左翼の巨大な壁は左翼線から左中間まで）
  const fenceHAt = a => WALL_L && a < -0.35 ? WALL_L : FENCE_H;
  // 守備位置（定位置）
  const POS = { P: [0, 18.6], C: [0, -1.0], "1B": [20.5, 24.5], "2B": [10, 35.5], SS: [-10.5, 35.5], "3B": [-19, 23.5], LF: [-33, 80], CF: [0, 94], RF: [33, 80] };
  const KEYS = Object.keys(POS);
  const OFS = ["LF", "CF", "RF"];
  const NUM = { P: 1, C: 2, "1B": 3, "2B": 4, "3B": 5, SS: 6, LF: 7, CF: 8, RF: 9 };
  const NAME = { P: "投", C: "捕", "1B": "一", "2B": "二", "3B": "三", SS: "遊", LF: "左", CF: "中", RF: "右" };
  const DT = 1 / 120;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const angOf = (x, z) => Math.atan2(x, z);
  const tThrow = (ts, d) => d / (ts * (1 - Math.min(d, 120) / 330)) + 0.06 + (d > 65 ? 0.15 : 0);
  const fair = (x, z) => Math.abs(angOf(x, z)) <= Math.PI / 4 + 0.002;

  function mulberry(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // ---- 打球の軌道（空気抵抗・バウンド・転がり・フェンス） ----
  // 調整値（打球の回転と揚力を入れて滞空時間が実際に近くなったので、外野手の出足・走者の判断・クッションの時間を合わせ直した）
  const C = { drag: 0.0063, lift: 0.012, spinK: 1, side: 0.02, spin0: 300, spinLa: 10, spinSl: 120, ofReact: 1.22, ofV: 6.75, xbMargin: 0.3, caromR: 0.7, caromC: 0.3, runV: 7.35, xfer0: 0.6, xferK: 0.003, pReact: 0.45, pReactK: 0.003, pVG: 3.2, pVGK: 0.012, pReach: 0.65, pLiner: 0.25, pLinerK: 0.006 };
  // 打球の回転（rpm）：上がる打球ほど強いバックスピン、ゴロはトップスピン
  const spinOf = la => la >= 4 ? Math.min(3000, C.spin0 + Math.max(0, la - C.spinLa) * C.spinSl) : -600 - (4 - la) * 60;
  // 揚力係数（Sawicki らの近似）：S = 回転の周速 ÷ 球速
  const liftCL = (spin, sp) => { const S = Math.abs(spin) * 2 * Math.PI / 60 * 0.0366 / Math.max(5, sp); return Math.sign(spin) * S / (0.4 + 2.32 * S); };
  function flight(ev, la, ang, start) {
    const v0 = ev / 3.6, lr = la * Math.PI / 180;
    const p = { x: start ? start[0] : 0, y: 0.85, z: start ? start[1] : 0.35 };
    const v = { x: Math.sin(ang) * Math.cos(lr) * v0, y: Math.sin(lr) * v0, z: Math.cos(ang) * Math.cos(lr) * v0 };
    const pts = [];
    let t = 0, land = -1, rolling = false, wall = false, hr = false, grd = false, apex = 0, apexI = 0, bounced = false;
    const spin = spinOf(la), side = clamp(ang / (Math.PI / 4), -1, 1) * clamp((la - 5) / 20, 0, 1);
    for (let n = 0; n < 1600; n++) {
      pts.push([t, p.x, p.y, p.z]);
      if (p.y > apex) { apex = p.y; apexI = pts.length - 1; }
      if (rolling) {
        const sp = Math.hypot(v.x, v.z);
        if (sp < 0.25) break;
        const r = Math.hypot(p.x, p.z);
        const dirtR = r < 28 && (TURF === "dirt" || Math.abs(p.x) + Math.abs(p.z - B45) > 26);
        const dec = dirtR ? 4.2 : TURF === "art" ? 3.0 : 3.9; // 内野の土は止まりやすい。人工芝は転がり、天然芝は止まりやすい
        const ns = Math.max(0, sp - dec * DT); v.x *= ns / sp; v.z *= ns / sp;
      } else {
        // 空気抵抗＋回転による揚力（バックスピンで浮き上がり、頂点のあと急に落ちる）＋ライン際へ切れる横回転
        const sp = Math.hypot(v.x, v.y, v.z), vh = Math.hypot(v.x, v.z) || 1e-6;
        const cl = bounced ? 0 : liftCL(spin * Math.exp(-t / 6), sp) * C.spinK;
        const L = C.lift * cl * sp * sp;
        // 揚力の向き：速度に直交し、上向き（鉛直面内）
        const ux = -v.x * v.y / (sp * vh), uy = vh / sp, uz = -v.z * v.y / (sp * vh);
        // 横回転：水平面で速度に直交、ファウルラインの方へ
        const sl = bounced ? 0 : C.lift * C.side * side * sp * sp, sx = v.z / vh, sz = -v.x / vh;
        // 空気抵抗は風に対する速さで（追い風で伸び、向かい風で失速、横風で流される）
        const rx = v.x - WIND.x, rz = v.z - WIND.z, sr = Math.hypot(rx, v.y, rz), dg = C.drag * DRAGF;
        v.x += (-dg * sr * rx + L * ux + sl * sx) * DT;
        v.y += (-9.8 - dg * sr * v.y + L * uy) * DT;
        v.z += (-dg * sr * rz + L * uz + sl * sz) * DT;
      }
      p.x += v.x * DT; p.y += v.y * DT; p.z += v.z * DT; t += DT;
      const r = Math.hypot(p.x, p.z), a = angOf(p.x, p.z);
      if (hr) { // スタンドに入った後：客席に落ちるまで
        if (p.y < fenceHAt(a) + (r - fenceDist(a)) * 0.5 || t > 9) break;
        continue;
      }
      if (Math.abs(a) <= Math.PI / 4 + 0.004 && r >= fenceDist(a) - 0.2) {
        if (p.y > fenceHAt(a)) { if (land < 0) hr = true; else grd = true; if (grd) { pts.push([t, p.x, p.y, p.z]); break; } continue; }
        if (!wall) { // フェンスに当たって跳ね返る
          const nx = p.x / r, nz = p.z / r, vr = v.x * nx + v.z * nz;
          if (vr > 0) { v.x -= 1.35 * vr * nx; v.z -= 1.35 * vr * nz; }
          wall = true;
        }
      }
      if (Math.abs(a) > Math.PI / 4 && r > 30 && (r > 95 || Math.abs(p.x * Math.SQRT1_2 - p.z * Math.SQRT1_2 * Math.sign(p.x)) > 16)) {
        if (land < 0 && p.y < 3) { land = pts.length; pts.push([t, p.x, p.y, p.z]); break; } // ファウルグラウンドの外（客席）
      }
      if (p.z < -14) { if (land < 0) land = pts.length; pts.push([t, p.x, Math.max(p.y, 0.04), p.z]); break; } // バックネット
      if (p.y <= 0.037 && v.y < 0) {
        if (land < 0) land = pts.length;
        p.y = 0.037;
        if (!rolling) {
          // バウンド：土は高く跳ね、芝は勢いを吸う。何度か小さく弾んでから転がる
          const r0 = Math.hypot(p.x, p.z), nearHome = r0 < 6;
          const dirt = nearHome || (r0 < 28 && (TURF === "dirt" || Math.abs(p.x) + Math.abs(p.z - B45) > 26)) || (r0 >= 28 && r0 < 45 && Math.abs(p.x) < 30 && p.z > 20);
          // 土の内野の球場は、ときどきイレギュラーバウンド
          if (TURF === "dirt" && dirt && !nearHome && FRND() < 0.14) { const da = (FRND() - 0.5) * 0.7, c = Math.cos(da), s2 = Math.sin(da); const vx = v.x * c - v.z * s2; v.z = v.x * s2 + v.z * c; v.x = vx; }
          const steep = Math.abs(v.y) / (Math.hypot(v.x, v.y, v.z) || 1);   // 落ちてくる角度が急なほど前への勢いを失う
          const tk = TURF === "art" ? 0.04 : TURF === "grass" ? -0.04 : 0;   // 人工芝は勢いが落ちにくい
          const e = nearHome ? 0.55 : dirt ? 0.46 : 0.36 + tk, fr = (bounced ? (dirt ? 0.93 : 0.86 + tk) : nearHome ? 0.62 : dirt ? 0.8 : 0.8 + tk) - (nearHome ? 0 : dirt ? 0.15 : 0.35) * steep;
          const vy = -v.y * e; v.x *= fr; v.z *= fr; v.y = vy; bounced = true;
          if (vy < 0.7) { rolling = true; v.y = 0; }
        }
      }
    }
    return { pts, land, hr, grd, apex, apexI, wall };
  }

  // ---- メイン ----
  // inp: { ev, la, ang, bunt, batter, bases[3], outs, fielders{key:player}, running(盗塁・エンドラン), seed, overrides{callIndex:bool} }
  function simulate(inp) {
    setPark(inp.park);
    const rnd = mulberry(Math.imul((inp.seed >>> 0) || 1, 2654435761) ^ 0x5bd1e995);
    FRND = rnd;
    const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const ov = inp.overrides || {};
    const outs0 = inp.outs;
    const bunt = !!inp.bunt;

    // 野手
    const F = {};
    for (const k of KEYS) {
      const p = inp.fielders[k] || {};
      const field = p.field != null ? p.field : 50, ctch = p.catch != null ? p.catch : 50;
      const arm = p.arm != null ? p.arm : (k === "P" ? 55 : 50), speed = p.speed != null ? p.speed : 45;
      const thr = p.thr != null ? p.thr : 55;   // スローイング（送球の正確さ）
      let pos = (inp.posOv && inp.posOv[k] ? inp.posOv[k] : POS[k]).slice();
      if (bunt && k === "1B") pos = [17, 19.5];
      if (bunt && k === "3B") pos = [-17, 19.5];
      F[k] = {
        k, home: pos, field, ctch, arm, thr, name: p.name || "",
        v: k === "P" ? 6.9 : k === "C" ? 6.5 + speed * 0.018 : (OFS.includes(k) ? C.ofV : 6.3) + speed * 0.026,
        ts: k === "P" ? 32 : 25.5 + arm * 0.16,
        transfer: C.xfer0 - field * C.xferK,   // 捕ってから投げるまで（守備50で約0.45秒）
        // 投手は投げ終わりで体勢が崩れているので、反応が遅く横への動きも小さい（守備力で変わる）
        reactG: k === "P" ? C.pReact + (100 - field) * C.pReactK : k === "C" ? 0.3 : 0.2 + (100 - field) * 0.0018,
        vG: k === "P" ? C.pVG + field * C.pVGK : 3.0 + speed * 0.012 + field * 0.014,
        reactA: OFS.includes(k) ? C.ofReact + (100 - field) * 0.0022 : k === "P" ? C.pReact - 0.1 + (100 - field) * C.pReactK : 0.22 + (100 - field) * 0.0016,
        keys: [[0, pos[0], pos[1]]], busyUntil: 0,
      };
      if (bunt && ["P", "C", "1B", "3B"].includes(k)) F[k].reactG = 0.12;
    }
    const travel = (f, d) => d <= 0 ? 0 : d / f.v + 0.22 * Math.min(1, d / 4);
    const lastKey = f => f.keys[f.keys.length - 1];
    function fMove(k, t0, to, minArrive) { // 野手を動かす。到着時刻を返す
      const f = F[k], lk = lastKey(f);
      const from = [lk[1], lk[2]];
      const start = Math.max(t0, lk[0]);
      if (start > lk[0]) {
        // 打球を読んでいる間も、見た目では目標の方へ少しずつ歩き出す（到着時刻は変えない）
        const dd = d2(from, to), wait = start - lk[0];
        if (f.keys.length === 1 && wait > 0.5 && dd > 3) { const m = Math.min(dd * 0.15, wait * 1.2); f.keys.push([start, from[0] + (to[0] - from[0]) / dd * m, from[1] + (to[1] - from[1]) / dd * m]); }
        else f.keys.push([start, from[0], from[1]]);
      }
      const arr = Math.max(start + travel(f, d2(from, to)), minArrive || 0);
      f.keys.push([arr, to[0], to[1]]);
      return arr;
    }
    function fHold(k, t) { const f = F[k], lk = lastKey(f); if (t > lk[0]) f.keys.push([t, lk[1], lk[2]]); }
    const fPos = k => { const lk = lastKey(F[k]); return [lk[1], lk[2]]; };

    // 走者
    const rv = p => C.runV + (p.speed != null ? p.speed : 50) * 0.024;
    const along = (b, s) => { const a = BASE[b], c = BASE[b + 1]; const q = s / BD; return [a[0] + (c[0] - a[0]) * q, a[1] + (c[1] - a[1]) * q]; };
    const run = [];
    const bt = inp.batter;
    const batStart = bunt ? 0.35 : 1.0 - (bt.speed || 50) * 0.0025 - (bt.bats === "左" ? 0.06 : 0);
    run.push({ key: "B", p: bt, base: 0, s: 0, v: rv(bt), keys: [[0, bt.bats === "左" ? 0.8 : -0.8, 0]], forced: true });
    for (let i = 0; i < 3; i++) {
      const p = inp.bases[i]; if (!p) continue;
      const lead = inp.running && i < 2 ? 11 : [3.6, 5.0, 4.0][i];
      const r = { key: i + 1, p, base: i + 1, s: lead, v: rv(p), keys: [] };
      r.keys.push([0, ...along(i + 1, lead)]);
      run.push(r);
    }
    const R = k => run.find(r => r.key === k);
    // 押し出される走者
    for (const r of run) if (r.key !== "B") r.forced = [1, 2, 3].slice(0, r.key).every(b => b === r.key || inp.bases[b - 1]) && true;
    if (R(2)) R(2).forced = !!inp.bases[0];
    if (R(3)) R(3).forced = !!inp.bases[0] && !!inp.bases[1];
    if (R(1)) R(1).forced = true;
    function rArrive(r, tStart, sStart, target) {
      const dist = (target - r.base) * BD - sStart;
      return tStart + Math.max(0, dist) / r.v + 0.2 * Math.max(0, target - r.base - 1);
    }
    function rKeysTo(r, tStart, sStart, target, stopAt) { // stopAt: 途中で止まる時刻（アウト）
      const lk = r.keys[r.keys.length - 1];
      if (tStart > lk[0]) r.keys.push([tStart, ...along(r.base, Math.min(sStart, BD))]);
      let t = tStart, s = sStart;
      for (let b = r.base; b < target; b++) {
        const seg = BD - s;
        const tt = seg / r.v + (b + 1 < target ? 0.2 : 0);
        if (stopAt != null && t + tt > stopAt) { const k = (stopAt - t) / tt; r.keys.push([stopAt, ...along(b, s + seg * k)]); return stopAt; }
        t += tt; s = 0;
        r.keys.push([t, ...BASE[b + 1]]);
      }
      return t;
    }
    function rBack(r, tStart, sFrom) { // 帰塁
      const lk = r.keys[r.keys.length - 1];
      if (tStart > lk[0]) r.keys.push([tStart, ...along(r.base, sFrom)]);
      const t = tStart + 0.2 + sFrom / r.v;
      r.keys.push([t, ...BASE[r.base]]);
      return t;
    }
    function rHoldPos(r, t, s) { r.keys.push([t, ...along(r.base, s)]); }

    // ボールの記録
    const ball = [];
    const calls = [], throws = [], marks = [], events = [];
    let notation = [];
    let errorBy = null, dropPoss = null;
    const errBall = [];   // エラーでこぼれた・それた球の動き（打球・送球の後に足す）
    const res = { type: "", kind: "", fielder: null, hitBases: 0, error: null, fc: false, sf: false, sac: false, dp: false, tp: false, infieldFly: false };

    // 判定（out=true がアウト）。塁審は際どいと間違えることがある
    function judge(rk, base, ta, tb, tag) {
      const m = (ta + gauss() * 0.045) - (tb + gauss() * 0.035 + (tag ? 0.1 : 0));
      const truth = m > 0;
      const idx = calls.length;
      const pWrong = 0.45 * Math.exp(-Math.abs(m) / 0.045);
      const called = ov[idx] != null ? ov[idx] : (rnd() < pWrong ? !truth : truth);
      const t = Math.max(ta, tb) + (tag ? 0.1 : 0);
      calls.push({ i: idx, runner: rk, base, truth, out: called, margin: m, t, tag: !!tag, overridden: ov[idx] != null });
      marks.push({ t, base, out: called, x: BASE[base % 4][0], z: BASE[base % 4][1] });
      return called;
    }
    // 悪送球：受け手の横・上へそれ、受け手は捕れずにボールが転がり、追いかけて拾う
    function wildThrow(th, recvK) {
      if (!th || th.wild) return;
      th.wild = true;
      const dx = th.to[0] - th.from[0], dz = th.to[1] - th.from[1], L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, px = -uz, pz = ux;
      const sd = rnd() < 0.5 ? -1 : 1, wide = 1.3 + rnd() * 1.2;
      th.high = rnd() < 0.4;
      const miss = [th.to[0] + px * wide * sd, th.to[1] + pz * wide * sd];
      th.to = miss;
      const roll = 6 + rnd() * 8;
      const S = [miss[0] + ux * roll + px * sd * roll * 0.35, miss[1] + uz * roll + pz * sd * roll * 0.35];
      const dur = 1.2;
      for (let j = 1; j <= 12; j++) {
        const q = j / 12, e = 1 - (1 - q) * (1 - q);
        errBall.push([th.t1 + dur * q, miss[0] + (S[0] - miss[0]) * e, Math.max(0.05, (th.high ? 2.2 : 1.2) * (1 - q * 3)) + (q > 0.33 && q < 0.6 ? 0.25 * Math.sin((q - 0.33) / 0.27 * Math.PI) : 0), miss[1] + (S[1] - miss[1]) * e]);
      }
      if (recvK && F[recvK]) {
        fHold(recvK, th.t1 + 0.15);
        const tPick = Math.max(fMove(recvK, th.t1 + 0.15, S), th.t1 + dur) + 0.2;
        fHold(recvK, tPick + 0.6);
        errBall.push([tPick + 0.15, S[0], 0.9, S[1]]);
      }
    }
    // 中継：中継の野手が実際に立っている（間に合う）位置へ投げ、その野手が捕ってから次へ投げる。
    // 以前は送球線上の決まった点へ投げていたので、野手がまだ着いていないとボールだけが先に届いてずれて見えた
    function throwBall(fromK, from, toK, to, t0, cutK) {
      const f = F[fromK], d = d2(from, to);
      let tt = tThrow(f.ts, d);
      let via = null;
      if (d > 62 && cutK && cutK !== fromK) {
        const c = F[cutK], lk = lastKey(c);
        const cur = [lk[1], lk[2]];
        // 今いる（向かっている）位置から送球線へいちばん近い点（送球の4〜7割の所）
        const vx = to[0] - from[0], vz = to[1] - from[1];
        const u = clamp(((cur[0] - from[0]) * vx + (cur[1] - from[1]) * vz) / (d * d), 0.4, 0.7);
        const cp = [from[0] + vx * u, from[1] + vz * u];
        const cArr = Math.max(t0, lk[0]) + travel(c, d2(cur, cp));   // 中継の野手がそこに着く時刻
        const tIn = Math.max(t0 + tThrow(f.ts, d2(from, cp)), cArr);
        const t2 = tIn - t0 + 0.38 + tThrow(c.ts, d2(cp, to));
        if (t2 < tt) {
          tt = t2;
          fMove(cutK, t0, cp);
          fHold(cutK, tIn + 0.4);
          via = { k: cutK, p: cp, t: tIn };
        }
      }
      const t1 = t0 + tt;
      if (via) { throws.push({ t0, t1: via.t, from, to: via.p, recv: via.k }); throws.push({ t0: via.t + 0.33, t1, from: via.p, to, by: via.k }); }
      else throws.push({ t0, t1, from, to });
      return { t1, via };
    }
    function ballThrowKeys() { } // 送球のボールは throws から作る

    // ---- 打球 ----
    const fl = flight(inp.ev, inp.la, inp.ang, null);
    const pts = fl.pts;
    const landT = fl.land >= 0 ? pts[fl.land][0] : 99;
    const kindName = bunt ? "バント" : inp.la < 10 ? "ゴロ" : inp.la < 25 ? "ライナー" : inp.la < 52 ? "フライ" : "ポップフライ";
    res.kind = kindName;
    const isAirType = !bunt && inp.la >= 10;

    // 空中で捕れるか
    function airChance(k) {
      const f = F[k];
      let clean = -1, cleanM = -9, best = { i: -1, m: -9 };
      const end = fl.land >= 0 ? fl.land : pts.length;
      for (let i = 2; i < end; i++) {
        const [t, x, y, z] = pts[i];
        if (y < 0.25 || y > 2.6) continue;
        const r = Math.hypot(x, z), a = angOf(x, z);
        if (Math.abs(a) <= Math.PI / 4) { if (r > fenceDist(a) + 0.3) continue; }
        else if (r > 95 || Math.abs(x * Math.SQRT1_2 - z * Math.SQRT1_2 * Math.sign(x)) > 15 || z < -12) continue;
        if (k === "C" && r > 28) continue;
        if (k === "P" && r > 30) continue;
        const need = f.reactA + travel(f, d2(f.home, [x, z]) - 0.9);
        const m = t - need;
        if (m >= 0) { clean = i; cleanM = m; }
        if (m > best.m) best = { i, m };
      }
      return { k, clean, cleanM, best };
    }
    // 地面の打球に追いつく：最初に届く点
    function groundChance(k, from, slow) {
      const f = F[k];
      const react = slow ? f.reactG + 0.25 : (OFS.includes(k) ? f.reactA : f.reactG);
      const reach = OFS.includes(k) ? 1.0 : k === "P" ? C.pReach : 0.75;
      let dive = null;
      for (let i = Math.max(1, from); i < pts.length; i++) {
        const [t, x, y, z] = pts[i];
        if (y > 1.8) continue;
        if (fl.land >= 0 && i < fl.land && y > 1.0) continue;
        const dd = d2(f.home, [x, z]) - reach;
        const pq = pts[i - 1], hv = Math.hypot(x - pq[1], z - pq[3]) / DT;
        const need = OFS.includes(k) ? react + travel(f, dd) : react + (dd <= 0 ? 0 : hv < 15 && Math.hypot(x, z) < Math.hypot(f.home[0], f.home[1]) - 3 ? travel(f, dd) + 0.1 : dd / f.vG + 0.2); // 遅い打球には全力で前進
        const m = t - need;
        if (m >= 0) return { k, i, t, m, dive };
        if (!dive && !OFS.includes(k) && k !== "P" && k !== "C" && m > -0.24 && t < 2.5) dive = { k, i, t, m };
      }
      // 止まった球を拾う
      const e = pts[pts.length - 1];
      return { k, i: pts.length - 1, t: Math.max(e[0], react + travel(f, d2(f.home, [e[1], e[3]]) - reach)), m: 0, stop: true, dive };
    }

    let poss = null;     // { k, t, p:[x,z], i, how }
    let caught = null;   // 空中で捕球
    let foulBall = false;

    // ホームラン・エンタイトル
    if (fl.hr) {
      res.type = "hr"; res.hitBases = 4;
    } else if (fl.grd) {
      res.type = "grd"; res.hitBases = 2;
    }

    if (!res.type) {
      // 空中の打球
      if (!bunt && (fl.land < 0 || pts[fl.land][0] > 0.35)) {
        const ch = KEYS.map(airChance);
        let pick = null, pickScore = -9;
        for (const c of ch) {
          if (c.clean < 0) continue;
          const [, x, , z] = pts[c.clean];
          const r = Math.hypot(x, z);
          let sc = c.cleanM + (OFS.includes(c.k) && r > 45 ? 0.6 : 0) + (c.k === "CF" ? 0.15 : 0) + (c.k === "SS" || c.k === "2B" ? 0.1 : 0) - (c.k === "C" ? 0.2 : 0) - (c.k === "P" ? 0.6 : 0);
          if (sc > pickScore) { pickScore = sc; pick = c; }
        }
        let attempt = pick ? { k: pick.k, i: pick.clean, m: pick.cleanM, clean: true } : null;
        if (!attempt) {
          let b = null;
          for (const c of ch) if (c.best.i > 0 && c.best.m > -0.5 && (!b || c.best.m > b.best.m)) b = c;
          if (b) attempt = { k: b.k, i: b.best.i, m: b.best.m, clean: false };
        }
        if (attempt) {
          const f = F[attempt.k];
          const [t, x, y, z] = pts[attempt.i];
          // インフィールドフライ
          const runnersIF = inp.bases[0] && inp.bases[1] && outs0 < 2;
          if (runnersIF && attempt.clean && attempt.m > 0.6 && !OFS.includes(attempt.k) && fl.apex > 9 && fair(x, z) && Math.hypot(x, z) < 50) {
            res.infieldFly = true;
          }
          let p;
          if (attempt.clean) p = attempt.m > 0.35 ? 0.997 - (55 - f.ctch) * 0.0001 : 0.95 + f.field * 0.0004;
          else p = clamp(0.62 + attempt.m * 1.5 + (f.field - 50) * 0.004, 0, 0.85);
          // 投手へのライナー：投げ終わりで飛んでくる強い打球は、守備力しだいで捕れる（捕れなければ強襲ヒット）
          const pLinerShot = attempt.k === "P" && kindName === "ライナー";
          if (pLinerShot) p = Math.min(p, C.pLiner + f.field * C.pLinerK);
          // 日差し・ガラス壁のまぶしさ：外野のフライを見失うことがある
          if (PARK.glare && kindName !== "ライナー" && OFS.includes(attempt.k)) p *= 1 - PARK.glare;
          // フェンス際の好捕
          const inF = Math.hypot(x, z) > fenceDist(angOf(x, z)) - 1;
          if (inF) p *= 0.6;
          const ok = rnd() < p;
          fMove(attempt.k, f.reactA, [x, z], t - 0.02);
          if (ok) {
            caught = { k: attempt.k, t, p: [x, z], i: attempt.i, dive: !attempt.clean };
            if (!fair(x, z)) { res.type = "foulout"; }
          } else {
            if (attempt.clean && attempt.m > 0 && !pLinerShot) {
              // 落球：グラブに当たって足元へこぼれ、同じ野手が拾い直す
              errorBy = attempt.k;
              const q0 = pts[Math.max(0, attempt.i - 2)];
              let vx = x - q0[1], vz = z - q0[3]; const vl = Math.hypot(vx, vz) || 1; vx /= vl; vz /= vl;
              const sd = rnd() < 0.5 ? -1 : 1, off = 0.7 + rnd() * 0.8;
              const L = [x + vx * off * 0.6 - vz * sd * off * 0.5, z + vz * off * 0.6 + vx * sd * off * 0.5];   // 最初に落ちる所
              const S = [L[0] + (L[0] - x) * 0.9, L[1] + (L[1] - z) * 0.9];                                       // 止まる所
              pts.length = attempt.i + 1;
              const y0 = Math.max(0.9, y), n1 = Math.round(0.42 / DT), n2 = Math.round(0.55 / DT);
              for (let j = 1; j <= n1; j++) { const q = j / n1; pts.push([t + j * DT, x + (L[0] - x) * q, Math.max(0.04, y0 + 0.5 * q - (y0 + 0.5) * q * q), z + (L[1] - z) * q]); }
              const landI = pts.length - 1;
              for (let j = 1; j <= n2; j++) { const q = j / n2, e = 1 - (1 - q) * (1 - q); pts.push([t + (n1 + j) * DT, L[0] + (S[0] - L[0]) * e, 0.04 + 0.25 * Math.sin(Math.PI * Math.min(1, q * 2)) * (q < 0.5 ? 1 : 0), L[1] + (S[1] - L[1]) * e]); }
              fl.land = landI;
              const tPick = Math.max(fMove(attempt.k, t + 0.35, S), pts[pts.length - 1][0]) + 0.2;
              fHold(attempt.k, tPick);
              errBall.push([tPick + 0.15, S[0], 0.9, S[1]]);   // 拾い直す
              dropPoss = { k: attempt.k, t: tPick, p: S, i: pts.length - 1, how: "stop" };
            } else {
              F[attempt.k].busyUntil = t + 1.3;
              fHold(attempt.k, t + 1.3);
            }
          }
        }
      }
      if (caught) {
        poss = { k: caught.k, t: caught.t, p: caught.p, i: caught.i, how: "catch" };
      } else if (dropPoss) {
        poss = dropPoss;
      } else if (!res.type) {
        // 落ちた打球・ゴロ：最初に追いつく野手
        const fromI = bunt ? 1 : (isAirType && fl.land >= 0 ? fl.land : 1);
        const cands = [];
        for (const k of KEYS) {
          if (F[k].busyUntil && k === errorBy) continue;
          if (k === "C" && !bunt && inp.la > -15) continue;
          const g = groundChance(k, fromI, false);
          cands.push(g);
        }
        for (const c of cands) { const q = pts[c.i]; c.useDive = !!(c.dive && !OFS.includes(c.k) && (c.stop || Math.hypot(q[1], q[3]) > 42)); c.tt = c.useDive ? c.dive.t : c.t; }
        cands.sort((a, b) => a.tt - b.tt);
        // 速い打球は内野手の正面以外は難しい
        for (const c of cands) {
          const useDive = c.useDive;
          const ci = useDive ? c.dive.i : c.i;
          const [t, x, , z] = pts[ci];
          if (poss && t <= poss.t) continue;
          if (useDive) {
            const f = F[c.k];
            const pDive = clamp(0.35 + (c.dive.m + 0.24) * 2.2 + (f.field - 50) * 0.006, 0.05, 0.8);
            fMove(c.k, f.reactG, [x, z], t);
            if (rnd() < pDive) { poss = { k: c.k, t, p: [x, z], i: ci, how: "dive" }; break; }
            F[c.k].busyUntil = t + 1.2; fHold(c.k, t + 1.2);
            continue;
          }
          if (!OFS.includes(c.k) && !c.stop && ci > 0) {
            const q = pts[Math.max(0, ci - 1)];
            const hv = Math.hypot(x - q[1], z - q[3]) / DT;
            const lat = d2(F[c.k].home, [x, z]);
            if (hv > 30 && lat > 2.5 && rnd() < 0.25) { fMove(c.k, F[c.k].reactG, [x, z], t); F[c.k].busyUntil = t + 0.8; fHold(c.k, t + 0.8); continue; }
          }
          fMove(c.k, OFS.includes(c.k) ? F[c.k].reactA : F[c.k].reactG, [x, z], t);
          poss = { k: c.k, t, p: [x, z], i: ci, how: c.stop ? "stop" : "ground" };
          break;
        }
        if (!poss) { // 念のため：中堅手が拾う
          const e = pts[pts.length - 1];
          const t = fMove("CF", 0.3, [e[1], e[3]]);
          poss = { k: "CF", t, p: [e[1], e[3]], i: pts.length - 1, how: "stop" };
        }
        // フェア・ファウル（内野で止まった・触れた打球はその位置、それより先は落ちた位置）
        if (!(isAirType && fl.land >= 0 && Math.hypot(pts[fl.land][1], pts[fl.land][3]) > 30)) {
          let judgeI = poss.i;
          for (let i = 1; i < poss.i; i++) { if (Math.hypot(pts[i][1], pts[i][3]) > 28.5) { judgeI = i; break; } }
          if (!fair(pts[judgeI][1], pts[judgeI][3])) foulBall = true;
        } else if (!fair(pts[fl.land][1], pts[fl.land][3])) foulBall = true;
        if (foulBall) { res.type = "foul"; }
      }
    }

    // ボールの軌道を記録（捕球・ゴロ処理まで）
    const endI = poss ? poss.i : pts.length - 1;
    for (let i = 0; i <= endI; i += 2) ball.push(pts[i]);
    if (ball[ball.length - 1] !== pts[endI]) ball.push(pts[endI]);

    if (poss) { res.fielder = poss.k; notation.push(NUM[poss.k]); }
    else if (!res.type) res.fielder = null;

    // ---- 走者と送球 ----
    let outs = outs0;
    const outEv = []; // {key,t,force}
    const scoreEv = []; // {key,t}
    function outRunner(r, t, force) { r.out = true; r.outT = t; outs++; outEv.push({ key: r.key, t, force: !!force }); }
    function scoreRunner(r, t) { r.scored = t; scoreEv.push({ key: r.key, t }); }
    const posT = poss ? poss.t : 0;

    // 他の野手の動き（ベースカバー・中継・バックアップ）
    function supportMoves(kindPlay) {
      const P0 = poss ? poss.p : [0, 60];
      const t0 = 0.25;
      const ch = poss ? poss.k : null;
      const leftSide = P0[0] < 0;
      const deep = Math.hypot(P0[0], P0[1]) > 45;
      const set = (k, to, t) => { if (k !== ch && F[k].keys.length === 1) fMove(k, t != null ? t : t0, to); };
      if (kindPlay === "ground") {
        if (ch === "1B") set("P", [BASE[1][0] - 0.4, BASE[1][1] + 0.3], 0.4); else set("1B", [BASE[1][0] - 0.3, BASE[1][1] + 0.5]);
        if (["SS", "3B", "P", "C"].includes(ch)) set("2B", [BASE[2][0] + 0.6, BASE[2][1] - 0.4]); else set("SS", [BASE[2][0] - 0.6, BASE[2][1] - 0.4]);
        if (ch === "3B") set("SS", [BASE[3][0] + 0.5, BASE[3][1] + 0.4]); else set("3B", [BASE[3][0] + 0.6, BASE[3][1] + 0.6]);
        set("C", [0.6, 0.6]);
        // 前進とバックアップ
        if (P0[0] < -3) set("LF", [P0[0] * 1.6 - 4, Math.min(62, P0[1] * 1.8)]);
        else if (P0[0] > 3) set("RF", [P0[0] * 1.6 + 4, Math.min(62, P0[1] * 1.8)]);
        else set("CF", [P0[0], 64]);
        set("RF", [BASE[1][0] + 10, BASE[1][1] - 4], 0.5); // 一塁への送球の後ろ
        set("P", [P0[0] * 0.4, 20]);
        for (const k of ["LF", "CF", "RF"]) set(k, [F[k].home[0] * 0.92, F[k].home[1] * 0.9]);
        set("2B", [F["2B"].home[0], F["2B"].home[1] - 2]);
      } else {
        // 外野の打球：中継とカバー
        const cut = leftSide ? "SS" : "2B";
        const cover2 = cut === "SS" ? "2B" : "SS";
        if (deep) set(cut, [P0[0] * 0.45, Math.max(40, P0[1] * 0.55)]);
        else set(cut, [BASE[2][0] + (leftSide ? -1 : 1), BASE[2][1] - 1.5]);
        set(cover2, [BASE[2][0] + (leftSide ? 0.6 : -0.6), BASE[2][1] - 0.3]);
        set("1B", [BASE[1][0] - 0.5, BASE[1][1] + 0.6]);
        set("3B", [BASE[3][0] + 0.6, BASE[3][1] + 0.6]);
        set("C", [0.3, 0.5]);
        const homePlay = !!(inp.bases[1] || inp.bases[2]);
        set("P", homePlay ? [0, -9] : [BASE[3][0] - 6, BASE[3][1] - 6], 0.4);
        // 隣の外野手が後ろに回る
        if (OFS.includes(ch)) {
          const nb = ch === "CF" ? (P0[0] < 0 ? "LF" : "RF") : "CF";
          set(nb, [P0[0] + (F[nb].home[0] - P0[0]) * 0.35, P0[1] + 7]);
        }
        for (const k of OFS) set(k, [F[k].home[0] + (P0[0] - F[k].home[0]) * 0.3, F[k].home[1] + (P0[1] - F[k].home[1]) * 0.3]);
      }
    }

    // ベースに入る野手
    function coverer(B, ch) {
      if (B === 1) return ch === "1B" ? (["2B"].includes(ch) ? "P" : "P") : "1B";
      if (B === 2) return ["SS", "3B", "P", "C", "LF"].includes(ch) ? "2B" : "SS";
      if (B === 3) return ch === "3B" ? (ch === "SS" ? "P" : "SS") : "3B";
      return ch === "C" ? "P" : "C";
    }
    // ベースに入る野手と着く時刻。既に動いている野手（打球を追った一塁手など）は今の行き先から数え、
    // 間に合わないときは別の野手（一塁なら投手）が入る。ボールだけが誰もいない塁へ届くのを防ぐ
    function coverArrive(B, ch) {
      const bp = BASE[B % 4];
      const est = k => {
        const f = F[k], lk = lastKey(f), t0 = k === "P" ? 0.45 : 0.25;
        return f.keys.length > 1 && f.busyUntil ? Math.max(t0, lk[0]) + travel(f, d2([lk[1], lk[2]], bp)) : t0 + travel(f, d2(f.home, bp));
      };
      let k = coverer(B, ch), t = est(k);
      const alt = B === 1 ? (k === "P" ? "2B" : "P") : B === 2 ? (k === "SS" ? "2B" : "SS") : B === 3 ? (k === "SS" ? "P" : "SS") : "P";
      if (alt !== ch && alt !== k) { const ta = est(alt); if (ta < t - 0.3) { k = alt; t = ta; } }
      return { k, t };
    }
    // 悪送球の起きやすさ：スローイング（送球の正確さ）が主、肩が弱いと遠投で乱れやすい
    const throwErrP = (f, d) => clamp(0.01 + (55 - f.thr) * 0.00025 + (55 - f.arm) * 0.00005 + (d > 35 ? 0.003 : 0), 0.002, 0.025);
    let throwErr = null;

    if (res.type === "foul") {
      supportMoves("ground");
      for (const r of run) if (r.key !== "B") rBack(r, 0.4, r.s);
      run[0].keys.push([1.2, run[0].keys[0][1] * 0.8 + (bt.bats === "左" ? 0.5 : -0.5), 3]);
    } else if (res.type === "hr") {
      // ダイヤモンドを一周
      let t = 0.9;
      for (const r of [R(3), R(2), R(1), R(0) || null, run[0]].filter(Boolean)) {
        r.v = Math.min(r.v, 6.2);
        const st = r.key === "B" ? 1.3 : 0.6 + (3 - r.key) * 0.6;
        const ta = rKeysTo(r, st, r.key === "B" ? 0 : r.s, 4);
        scoreRunner(r, ta);
        t = Math.max(t, ta);
      }
      for (const k of OFS) fMove(k, 0.3, [F[k].home[0] * 1.08, F[k].home[1] * 1.08]);
    } else if (res.type === "grd") {
      for (const r of run) {
        const tgt = Math.min(4, r.base + 2);
        const st = r.key === "B" ? batStart : 0.2;
        const ta = rKeysTo(r, st, r.key === "B" ? 0 : r.s, tgt);
        if (tgt === 4) scoreRunner(r, ta);
        r.base = tgt === 4 ? 4 : tgt;
      }
      const e = pts[pts.length - 1];
      const near = OFS.slice().sort((a, b) => d2(F[a].home, [e[1], e[3]]) - d2(F[b].home, [e[1], e[3]]))[0];
      fMove(near, F[near].reactA, [e[1] * 0.97, e[3] * 0.97]);
      supportMoves("air");
    } else if (caught) {
      // ---- 空中で捕球：打者アウト。走者は帰塁かタッチアップ ----
      supportMoves("air");
      const tc = caught.t;
      const bOut = res.infieldFly ? Math.min(tc, pts[fl.apexI][0]) : tc;
      run[0].keys.push([batStart, run[0].keys[0][1], 0.5]);
      rKeysTo(run[0], batStart, 0, 1, tc + 0.3);
      outRunner(run[0], bOut, false);
      const pos = caught.p;
      const deepOF = OFS.includes(caught.k);
      if (outs0 === 2) {
        // 2アウトなら打った瞬間に走っている：3アウトで終わり
        for (const r of run) if (r.key !== "B") rKeysTo(r, 0.15, r.s, Math.min(4, r.base + 1), tc);
      } else {
        const f = F[caught.k];
        let tReady = tc + f.transfer * 0.7 + (deepOF ? 0.2 : 0);
        // 捕球までの走者の位置
        const dist = Math.hypot(pos[0], pos[1]);
        const plays = [];
        for (const r of [R(3), R(2), R(1)].filter(Boolean)) {
          const isLiner = kindName === "ライナー";
          let hold;
          if (isLiner) hold = r.s;                              // ライナーは飛び出さない
          // タッチアップの構え：三塁走者は外野へのフライ、二塁走者は深いフライ、一塁走者はフェンス際の大飛球で
          else if (r.key === 3 && (deepOF || dist > 40)) hold = 0;
          else if (r.key === 2 && deepOF && dist > 62) hold = 0;
          else if (r.key === 1 && deepOF && dist > 92) hold = 0;
          else hold = r.key === 1 && deepOF ? 9 : r.key === 2 && deepOF ? 7 : r.s;
          rHoldPos(r, Math.max(0.5, Math.min(tc - 0.2, 0.5 + Math.abs(hold - r.s) / r.v)), hold);
          r.hold = hold;
        }
        // 帰塁の勝負（飛び出した走者）
        for (const r of [R(3), R(2), R(1)].filter(Boolean)) {
          if (r.hold < 1) continue;
          const tRet = tc + 0.25 + r.hold / r.v;
          const tgt = BASE[r.base];
          const near = Object.keys(F).find(k => k !== caught.k && d2(fPos(k), tgt) < 2);
          const tb = tc + f.transfer * 0.6 + tThrow(f.ts, d2(pos, tgt));
          if (tb < tRet + 0.25 && outs < 3) plays.push({ r, kind: "back", tRet, tb, base: r.base });
          else rBack(r, tc + 0.05, r.hold);
        }
        // タッチアップ
        const tagGo = [];
        for (const r of [R(3), R(2), R(1)].filter(Boolean)) {
          if (r.hold !== 0) continue;
          const nb = r.base + 1;
          if (nb <= 3 && run.some(o => o !== r && o.base === nb && !o.tagGo)) continue;
          const ta = tc + 0.12 + BD / r.v;
          const tb = tReady + Math.min(tThrow(f.ts, d2(pos, BASE[nb % 4])), d2(pos, BASE[nb % 4]) > 62 ? tThrow(f.ts, d2(pos, BASE[nb % 4]) * 0.58) + 0.38 + tThrow(34, d2(pos, BASE[nb % 4]) * 0.42) : 99);
          // 際どくても行く：本塁は少し不利でも勝負（タッチの分 0.1 秒を含めて見積もる）。三塁・二塁はやや慎重
          const sl = (tb + 0.1) - ta;   // ＋ならセーフの見込み
          const need = (nb === 4 ? (outs0 === 0 ? -0.1 : -0.25) : nb === 3 ? (outs0 === 1 ? 0.05 : 0.15) : 0.2) + (rnd() - 0.5) * 0.2;
          if (sl > need) { r.tagGo = true; tagGo.push({ r, ta, tb, nb }); }
        }
        // 守備：一番アウトにしやすい所へ投げる
        let best = null;
        for (const pl of plays) { const sl = pl.tRet - pl.tb; if (!best || sl > best.sl) best = { ...pl, sl }; }
        for (const g of tagGo) { const sl = g.ta - (g.tb + 0.1); if (sl > -0.45 && (!best || sl + (g.nb === 4 ? 0.3 : 0) > best.sl)) best = { kind: "tag", r: g.r, ta: g.ta, tb: g.tb, base: g.nb, sl }; }
        for (const g of tagGo) {
          rHoldPos(g.r, tc, 0);
          const out = best && best.r === g.r ? null : false;
          if (out === false) { const ta = rKeysTo(g.r, tc + 0.12, 0, g.nb); if (g.nb === 4) scoreRunner(g.r, ta); g.r.base = g.nb; }
        }
        if (best) {
          const to = BASE[best.base % 4];
          const cut = best.base === 4 ? (pos[0] < 0 ? "3B" : "1B") : (pos[0] < 0 ? "SS" : "2B");
          const th = throwBall(caught.k, pos, null, to, tReady, deepOF ? cut : null);
          if (best.base === 4) fMove("C", 0.3, [0.3, 0.6]);
          else {
            // 塁に入る野手：着く前に球が届かないよう、遅れるときは球の着く時刻を合わせる
            const ca = coverArrive(best.base, caught.k);
            if (ca.k !== caught.k) {
              const arr = fMove(ca.k, 0.3, [to[0] + (to[0] > 0 ? -0.4 : to[0] < 0 ? 0.4 : 0), to[1] - 0.4]);
              if (arr + 0.05 > th.t1) { th.t1 = arr + 0.05; throws[throws.length - 1].t1 = th.t1; }
            }
          }
          notation.push(th.via ? NUM[th.via.k] : null, NUM[best.base === 4 ? "C" : best.base === 1 ? "1B" : best.base === 2 ? (pos[0] < 0 ? "2B" : "SS") : "3B"]);
          if (best.kind === "back") {
            const tRet = rBack(best.r, tc + 0.05, best.r.hold);
            const out = judge(best.r.key, best.r.base, tRet - 0.2 + 0.2, th.t1, false);
            if (out) outRunner(best.r, th.t1, true);
          } else {
            const r = best.r;
            const out = judge(r.key, best.base, best.ta, th.t1, true);
            const ta = rKeysTo(r, tc + 0.12, 0, best.base, out ? th.t1 + 0.1 : null);
            if (out) outRunner(r, th.t1 + 0.1, false);
            else { if (best.base === 4) scoreRunner(r, ta); r.base = best.base; }
          }
        }
        for (const r of [R(3), R(2), R(1)].filter(Boolean)) if (!r.tagGo && r.hold === 0) rHoldPos(r, tc + 0.5, 0);
        res.sf = deepOF || Math.hypot(pos[0], pos[1]) > 40 ? scoreEv.length > 0 : false;
      }
      res.type = res.type || "air";
      if (res.type === "foulout") res.sf = false;
    } else {
      // ---- ゴロ・ヒット ----
      const ch = poss.k;
      let P0 = poss.p;
      const infieldPlay = !OFS.includes(ch) && Math.hypot(P0[0], P0[1]) < 46 && !(isAirType && fl.land >= 0 && poss.how !== "dive" && Math.hypot(pts[fl.land][1], pts[fl.land][3]) > 30);
      // 打った瞬間の走者
      const liner = isAirType;
      const st = {};
      for (const r of run) {
        if (r.key === "B") { st.B = { t: batStart, s: 0 }; continue; }
        if (outs0 === 2 || inp.running) { st[r.key] = { t: 0.12, s: r.s }; continue; }
        if (liner) { // 打球が落ちるまで待つ
          const hs = r.key === 1 ? 9 : r.key === 2 ? 7 : r.s;
          rHoldPos(r, Math.min(landT, 0.5 + Math.abs(hs - r.s) / r.v), Math.min(hs, r.s + landT * r.v * 0.6));
          st[r.key] = { t: landT + 0.25, s: Math.min(hs, r.s + landT * r.v * 0.6) };
          continue;
        }
        if (r.forced) { st[r.key] = { t: 0.12, s: r.s }; continue; }
        // 押し出されない走者：打球が内野を抜けたら走る
        let go = false;
        if (r.key === 2) go = P0[0] > 2;
        if (r.key === 3) go = infieldPlay ? (Math.hypot(P0[0], P0[1]) > 31 && ["SS", "2B"].includes(ch)) : false;
        const ahead = R(r.key + 1);
        if (ahead && !ahead.forced && st[ahead.key] && st[ahead.key].hold) go = false;
        if (infieldPlay && !go) { st[r.key] = { hold: true, t: 99, s: r.s }; continue; }
        let tPass = posT;
        for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i][1], pts[i][3]) > 38) { tPass = pts[i][0]; break; }
        st[r.key] = { t: go ? 0.12 : Math.min(posT, tPass) + 0.2, s: r.s };
      }
      // 守備側：ボールが届く時刻
      const fch = F[ch];
      let bobble = 0;
      let fumble = false;
      if (!(poss === dropPoss)) {
        if (infieldPlay) {
          const pe = clamp(0.03 + (55 - fch.ctch) * 0.0004 + (poss.how === "dive" ? 0.02 : 0), 0.004, 0.05);
          if (rnd() < pe) fumble = true;
        } else if (rnd() < clamp(0.004 + (55 - fch.ctch) * 0.0002, 0.001, 0.012)) fumble = true;
      }
      if (fumble) {
        // ゴロを弾く（前へこぼす）か、トンネル（股の下を抜ける）。野手は追いかけて拾い直す
        errorBy = ch;
        const pp = pts[poss.i], q0 = pts[Math.max(0, poss.i - 3)];
        let vx = pp[1] - q0[1], vz = pp[3] - q0[3]; const vl = Math.hypot(vx, vz) || 1; vx /= vl; vz /= vl;
        const tunnel = rnd() < (infieldPlay ? 0.35 : 0.6);
        const sd = rnd() < 0.5 ? -1 : 1;
        const dist = tunnel ? (infieldPlay ? 2.5 + rnd() * 2 : 6 + rnd() * 6) : 1.0 + rnd() * 0.9;
        const dir = tunnel ? [vx + -vz * sd * 0.15, vz + vx * sd * 0.15] : [-vx * 0.6 - vz * sd * 0.8, -vz * 0.6 + vx * sd * 0.8];
        const S = [P0[0] + dir[0] * dist, P0[1] + dir[1] * dist];
        const dur = tunnel ? 0.5 + dist * 0.08 : 0.45, n = 10;
        for (let j = 1; j <= n; j++) {
          const q = j / n, e = 1 - (1 - q) * (1 - q);
          errBall.push([posT + dur * q, P0[0] + (S[0] - P0[0]) * e, tunnel ? 0.05 : 0.05 + 0.45 * Math.sin(Math.PI * Math.min(1, q * 1.6)) * (q < 0.62 ? 1 : 0), P0[1] + (S[1] - P0[1]) * e]);
        }
        fHold(ch, posT + 0.25);
        const tPick = Math.max(fMove(ch, posT + 0.25, S), posT + dur) + 0.2;
        fHold(ch, tPick);
        errBall.push([tPick + 0.15, S[0], 0.9, S[1]]);   // 拾ってグラブ→手へ
        bobble = tPick - posT;
        P0 = S;
      }
      // フェンスに当たった打球・線際の打球は処理に手間取ることがある
      let carom = 0;
      if (!infieldPlay && (fl.wall || poss.how === "stop")) carom = rnd() * C.caromR + (Math.abs(angOf(P0[0], P0[1])) > 0.6 ? C.caromC : 0);
      const tf = posT + bobble + carom;
      const tRel = tf + fch.transfer + (poss.how === "dive" ? 0.4 : 0) + (OFS.includes(ch) ? 0.1 : 0);
      fHold(ch, tf);
      const arrive = (r, B) => rArrive(r, st[r.key].t, st[r.key].s, B);
      const tbTo = B => {
        const bp = BASE[B % 4];
        const dd = d2(P0, bp);
        if (infieldPlay && dd < 4.5) return { t: tf + 0.2 + travel(fch, dd) * 0.85, self: true };
        let t = tRel + tThrow(fch.ts, dd);
        if (dd > 62) t = Math.min(t, tRel + tThrow(fch.ts, dd * 0.58) + 0.38 + tThrow(34, dd * 0.42));
        if (infieldPlay) t = Math.max(t, coverArrive(B, ch).t + 0.05);
        return { t };
      };

      if (infieldPlay) {
        supportMoves("ground");
        // 走る走者の行き先
        const going = [];
        for (const r of run) {
          if (st[r.key].hold) continue;
          going.push({ r, B: r.key === "B" ? 1 : r.base + 1 });
        }
        // 候補
        const opts = going.map(g => {
          const ta = arrive(g.r, g.B);
          const tb = tbTo(g.B);
          const force = g.r.key === "B" || g.r.forced;
          return { ...g, ta, tb: tb.t, self: tb.self, force, sl: ta - (tb.t + (force ? 0 : 0.1)) };
        });
        const ob = opts.find(o => o.r.key === "B");
        let first = null;
        if (outs0 === 2) {
          const forceOpts = opts.filter(o => o.force);
          first = forceOpts.filter(o => o.sl > 0.12).sort((a, b) => a.tb - b.tb)[0] || opts.slice().sort((a, b) => b.sl - a.sl)[0];
        } else {
          const home = opts.find(o => o.B === 4);
          const lead = opts.filter(o => o.force && o.r.key !== "B").sort((a, b) => b.B - a.B)[0];
          if (home && home.sl > 0.2 && (home.force || rnd() < 0.85)) first = home;
          else if (lead && lead.sl > 0.12) {
            const piv = lead.tb + 0.5 + tThrow(33, d2(BASE[lead.B % 4], BASE[1]));
            const dpSl = ob ? ob.ta - piv : -1;
            first = (dpSl > -0.25 || lead.sl > 0.45 || bunt && lead.sl > 0.2) ? lead : ob;
          } else first = ob;
          if (first && first.sl < -0.6 && first !== ob) first = ob;
        }
        if (first && first.sl < -0.7 && !(bunt)) first = null; // 投げても間に合わない
        // 走者を動かす
        const decided = new Map();
        const doThrow = (from, fromK, o, t0) => {
          const to = BASE[o.B % 4];
          const dd = d2(from, to);
          const cov = coverer(o.B, fromK === ch ? ch : "");
          let t1;
          if (o.self && fromK === ch) { t1 = o.tb; fMove(ch, tf, to); }
          else {
            const ca = coverArrive(o.B, ch);
            fMove(ca.k, 0.25, [to[0] + (o.B === 1 ? -0.3 : 0), to[1] + (o.B === 1 ? 0.4 : 0)]);
            t1 = Math.max(t0 + tThrow(F[fromK].ts, dd), ca.t + 0.05);
            const thE = { t0, t1, from, to };
            throws.push(thE);
            if (rnd() < throwErrP(F[fromK], dd)) { throwErr = { k: fromK, B: o.B, t: t1 }; wildThrow(thE, ca.k); }
          }
          return t1;
        };
        let ordered = [];
        if (first) {
          const t1 = doThrow(P0, ch, first, tRel);
          if (!first.self) notation.push(NUM[coverer(first.B, ch)]);
          let out = false;
          if (throwErr) { out = false; errorBy = errorBy || throwErr.k; }
          else out = judge(first.r.key === "B" ? "B" : first.r.key, first.B, first.ta, t1, !first.force);
          if (out) {
            rKeysTo(first.r, st[first.r.key].t, st[first.r.key].s, first.B, t1 + (first.force ? 0 : 0.1));
            outRunner(first.r, t1, first.force);
          }
          decided.set(first.r, out ? "out" : first.B);
          // 併殺
          if (out && outs < 3 && first.r.key !== "B" && ob && !throwErr) {
            const pivK = coverer(first.B, ch);
            const from = BASE[first.B % 4];
            const tp = t1 + 0.42 + (100 - F[pivK].field) * 0.002;
            const piv = tThrow(F[pivK].ts, d2(from, BASE[1])) + tp;
            if (ob.ta - piv > -0.35) {
              fMove("1B", 0.25, [BASE[1][0] - 0.3, BASE[1][1] + 0.4]);
              const thP = { t0: tp, t1: piv, from, to: BASE[1] };
              throws.push(thP);
              notation.push(NUM["1B"]);
              if (rnd() < throwErrP(F[pivK], 27)) { throwErr = { k: pivK, B: 1, t: piv }; errorBy = errorBy || pivK; decided.set(ob.r, 1); wildThrow(thP, "1B"); }
              else {
                const o2 = judge("B", 1, ob.ta, piv, false);
                if (o2) { rKeysTo(ob.r, st.B.t, 0, 1, piv); outRunner(ob.r, piv, true); decided.set(ob.r, "out"); res.dp = true; }
                else decided.set(ob.r, 1);
              }
            }
          }
          if (outs > outs0 + 1) res.dp = true;
        }
        // 残りの走者
        for (const o of opts) {
          if (decided.has(o.r)) { if (decided.get(o.r) !== "out") { const ta = rKeysTo(o.r, st[o.r.key].t, st[o.r.key].s, o.B); o.r.base = o.B; if (o.B === 4) scoreRunner(o.r, ta); } continue; }
          const ta = rKeysTo(o.r, st[o.r.key].t, st[o.r.key].s, o.B);
          o.r.base = o.B; if (o.B === 4) scoreRunner(o.r, ta);
        }
        for (const r of run) if (st[r.key] && st[r.key].hold) rBack(r, 0.5, r.s);
        // 悪送球：全員さらに1つ進む
        if (throwErr) {
          for (const r of run) {
            if (r.out || r.scored != null || st[r.key] && st[r.key].hold && r.key !== 3) continue;
            const nb = Math.min(4, r.base + 1);
            const ta = rKeysTo(r, Math.max(throwErr.t, r.keys[r.keys.length - 1][0]), 0, nb);
            r.base = nb; if (nb === 4) scoreRunner(r, ta);
          }
        }
        // 記録
        const batSafe = !run[0].out;
        if (batSafe) {
          if (errorBy) { res.error = errorBy; }
          else if (first && first.r.key !== "B") res.fc = true;
          else res.hitBases = 1;
        }
        if (bunt && outs0 < 2 && run[0].out && outs === outs0 + 1 && !errorBy && run.filter(r => r.key !== "B").every(r => r.out !== true)) res.sac = true;
        res.type = bunt ? "bunt" : "ground";
        if (!first && !batSafe) res.type = "ground";
      } else {
        // ---- 外野に抜けた・落ちた打球（ヒット）----
        supportMoves("air");
        const order = [R(3), R(2), R(1), run[0]].filter(Boolean);
        const minT = {};
        minT.B = 1; if (R(1)) minT[1] = 2; if (R(2)) minT[2] = R(1) ? 3 : 2; if (R(3)) minT[3] = R(1) && R(2) ? 4 : 3;
        const tbHit = B => tbTo(B).t;
        let aheadT = 5;
        const plan = new Map();
        const choose = (extraT) => {
          let ah = 5; const pl = new Map();
          for (const r of order) {
            const lo = minT[r.key === "B" ? "B" : r.key];
            const hi = ah >= 5 ? 4 : ah === 4 ? 4 : ah - 1;
            let tg = lo;
            for (let B = lo + 1; B <= hi; B++) {
              const margin = (outs0 === 2 ? 0.0 : C.xbMargin) + (B === 4 ? -0.05 : 0) + (B === 3 && r.key === "B" ? 0.15 : 0) + (rnd() - 0.5) * 0.3;
              if (arrive(r, B) + margin < tbHit(B) + extraT) tg = B; else break;
            }
            tg = Math.max(lo, Math.min(tg, hi));
            pl.set(r, tg); ah = tg;
          }
          return pl;
        };
        const plan0 = choose(-bobble);
        const plan1 = choose(0);
        if (bobble) { let more = false; for (const r of order) if (plan1.get(r) > plan0.get(r)) more = true; if (!more) errorBy = null; }
        // 守備：アウトにできそうな走者に投げる
        let target = null;
        for (const r of order) {
          const B = plan1.get(r);
          if (B <= (r.key === "B" ? 1 : r.base) && r.key !== "B") continue;
          if (r.key === "B" && B === 1) continue;
          const sl = (tbHit(B) + 0.1) - arrive(r, B);
          if (sl > -0.3 && (!target || sl + (B === 4 ? 0.2 : 0) > target.sl)) target = { r, B, sl };
        }
        const cutK = P0[0] < 0 ? "SS" : "2B";
        const homeCut = P0[0] < -10 ? "3B" : "1B";
        if (target) {
          const to = BASE[target.B % 4];
          const th = throwBall(ch, P0, null, to, tRel, target.B === 4 ? homeCut : cutK);
          const recv = target.B === 4 ? "C" : target.B === 1 ? "1B" : target.B === 2 ? (P0[0] < 0 ? "2B" : "SS") : "3B";
          fMove(recv, 0.3, [to[0] + 0.4, to[1] - 0.6]);
          if (th.via) notation.push(NUM[th.via.k]);
          notation.push(NUM[recv]);
          let out;
          if (rnd() < throwErrP(F[ch], d2(P0, to)) * 0.7) { throwErr = { k: ch, B: target.B, t: th.t1 }; errorBy = errorBy || ch; out = false; wildThrow(throws[throws.length - 1], recv); }
          else out = judge(target.r.key, target.B, arrive(target.r, target.B), th.t1, true);
          for (const r of order) {
            const B = plan1.get(r);
            if (r === target.r && out) {
              rKeysTo(r, st[r.key].t, st[r.key].s, B, th.t1 + 0.1); outRunner(r, th.t1 + 0.1, false);
              continue;
            }
            let fb = B;
            // 送球の間に次の塁へ
            if (r !== target.r && order.indexOf(r) > order.indexOf(target.r) && B + 1 < target.B && arrive(r, B + 1) < th.t1 + 0.8) fb = B + 1;
            if (throwErr && !r.out) fb = Math.min(4, fb + 1);
            const ta = rKeysTo(r, st[r.key].t, st[r.key].s, fb);
            if (r.key === "B") r.hitTo = B;
            r.base = fb; if (fb === 4) scoreRunner(r, ta);
          }
        } else {
          // 送る塁がないとき：中継の野手（今いる位置）へ返す。野手が着く前にボールが届かないようにする
          const ck = ch === cutK ? (cutK === "SS" ? "2B" : "SS") : cutK;
          const lk = lastKey(F[ck]), cpos = [lk[1], lk[2]];
          const tIn = Math.max(tRel + tThrow(fch.ts, d2(P0, cpos)), lk[0]);
          fHold(ck, tIn + 0.5);
          throws.push({ t0: tRel, t1: tIn, from: P0, to: cpos, recv: ck });
          for (const r of order) {
            const B = plan1.get(r);
            const ta = rKeysTo(r, st[r.key].t, st[r.key].s, B);
            if (r.key === "B") r.hitTo = B;
            r.base = B; if (B === 4) scoreRunner(r, ta);
          }
        }
        if (errorBy && run[0].hitTo == null) run[0].hitTo = 1;
        // ヒットの種類（悪送球・送球間の進塁は含めない）
        const droppedFly = errorBy && caught == null && isAirType && F[errorBy] && errorBy === res.fielder;
        if (droppedFly && !bobble) { res.error = errorBy; res.hitBases = 0; }
        else {
          res.hitBases = run[0].out ? Math.max(1, Math.min(3, (plan1.get(run[0]) || 1) - 0)) : Math.min(3, run[0].hitTo || plan0.get(run[0]) || 1);
          if (bobble && errorBy) res.hitBases = Math.min(res.hitBases, plan0.get(run[0]) || 1);
          if (errorBy) res.error = errorBy;
        }
        res.type = "hit";
        if (run[0].out) res.hitBases = Math.max(1, plan1.get(run[0]) - 1);
      }
    }

    // ---- 得点の判定：第3アウトがフォースアウト（打者走者の一塁到達前を含む）なら、その前の得点も認めない ----
    outEv.sort((a, b) => a.t - b.t);
    let third = null;
    if (outs0 + outEv.length >= 3) third = outEv[2 - outs0];
    const scoredOk = scoreEv.filter(s => !third || (!third.force && s.t < third.t));
    // 3アウト後の走者は止める
    const outsMade = third ? outEv.slice(0, 3 - outs0) : outEv;

    // ---- 最終の塁 ----
    const final = [null, null, null];
    const tEnd3 = third ? third.t : 1e9;
    if (!third && res.type !== "foul") {
      for (const r of run) {
        if (r.out || r.scored != null) continue;
        let b = r.key === "B" ? (r.base || 0) : r.base;
        if (b < 1) b = r.key === "B" ? 1 : b;
        if (b >= 1 && b <= 3) {
          if (final[b - 1]) { // 同じ塁に2人：前の走者に権利（後ろは戻す）
            const back = Math.max(1, b - 1);
            if (!final[back - 1]) final[back - 1] = r.p;
          } else final[b - 1] = r.p;
        }
      }
    }
    if (res.type === "foul") for (let i = 0; i < 3; i++) final[i] = inp.bases[i];

    // ---- ボールの送球の記録 ----
    let tLast = poss ? Math.max(posT, ...throws.map(t => t.t1)) : (ball.length ? ball[ball.length - 1][0] : 1);
    for (const th of throws) {
      const h = Math.min(5, d2(th.from, th.to) * 0.05);
      for (let i = 0; i <= 12; i++) {
        const q = i / 12;
        ball.push([th.t0 + (th.t1 - th.t0) * q, th.from[0] + (th.to[0] - th.from[0]) * q, 1.6 + 4 * h * q * (1 - q) - 0.4 * q + (th.high ? 1.0 * q : 0), th.from[1] + (th.to[1] - th.from[1]) * q]);
      }
    }
    for (const b of errBall) { ball.push(b); tLast = Math.max(tLast, b[0]); }
    ball.sort((a, b) => a[0] - b[0]);
    for (const r of run) tLast = Math.max(tLast, r.keys[r.keys.length - 1][0]);
    const dur = Math.min(14, tLast + 0.9);

    // ---- まとめ ----
    const dist = fl.land >= 0 ? Math.hypot(pts[fl.land][1], pts[fl.land][3]) : Math.hypot(pts[pts.length - 1][1], pts[pts.length - 1][3]);
    const isOut = run[0].out;
    let text;
    const fn = res.fielder ? NAME[res.fielder] : "";
    const nota = notation.filter(Boolean).join("-");
    if (res.type === "hr") text = `ホームラン！（${Math.round(fl.hr ? Math.hypot(pts[pts.length - 1][1], pts[pts.length - 1][3]) : dist)}m）`;
    else if (res.type === "grd") text = "エンタイトルツーベース";
    else if (res.type === "foul") text = "ファウル";
    else if (res.type === "foulout") text = `${fn}邪飛`;
    else if (res.infieldFly) text = `インフィールドフライ（${fn}飛）`;
    else if (res.type === "air") text = (kindName === "ライナー" ? `${fn}直` : `${fn}飛`) + (res.sf ? "（犠牲フライ）" : "");
    else if (res.error && !isOut) text = `${fn}${res.type === "hit" ? "" : "ゴロ"}の失策`;
    else if (res.sac) text = "送りバント成功";
    else if (res.dp) text = `併殺（${nota}）`;
    else if (res.fc) text = outsMade.length ? `${fn}ゴロ（${notation.filter(Boolean).slice(0, 2).join("-")} フォースアウト）` : `${fn}野選`;
    else if (res.type === "ground" || res.type === "bunt") text = isOut ? `${fn}ゴロ（${nota}）` : `${fn}内野安打`;
    else text = ["", `${fn}安`, `${fn}二塁打`, `${fn}三塁打`][clamp(res.hitBases, 1, 3)];
    if (res.type === "bunt" && !res.sac && !text.includes("バント")) text = "バント " + text;

    return {
      type: res.type, kind: kindName, text, fielder: res.fielder, notation: nota,
      out: isOut, bases: res.type === "hr" ? 4 : res.hitBases, hitBases: res.hitBases,
      error: res.error || null, fc: res.fc, sf: res.sf, sac: res.sac, dp: res.dp || outsMade.length >= 2, tp: outsMade.length >= 3, infieldFly: res.infieldFly,
      outsMade: outsMade.map(o => o.key), scored: scoredOk.map(s => s.key), scoredAll: scoreEv.map(s => s.key),
      final, outsAfter: Math.min(3, outs0 + outsMade.length),
      ev: inp.ev, la: inp.la, dist, foul: res.type === "foul",
      calls,
      anim: {
        ball, throws, marks, dur, hr: res.type === "hr",
        fielders: Object.fromEntries(KEYS.map(k => [k, F[k].keys])),
        runners: run.map(r => ({ key: r.key, name: r.p.name, player: r.p, keys: r.keys, outT: r.out ? r.outT : null, scoredT: r.scored != null ? r.scored : null })),
        third: third ? third.t : null,
      },
    };
  }

  root.PlaySim = { C, simulate, flight, POS, BASE, PARKS, makeFence, setPark, get fenceDist() { return fenceDist; }, NAME, NUM };
  if (typeof module !== "undefined" && module.exports) module.exports = root.PlaySim;
})(typeof window !== "undefined" ? window : globalThis);
