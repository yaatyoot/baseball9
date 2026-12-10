/* 打ったあとの画面（ファミスタ風の2D）：本塁側の斜め上から見た球場の絵に、ドット絵の選手とボールを動かす。
   球場全体を一画面に映す。内部の解像度は高さ224ドットで、拡大はドットのまま。
   データは PlaySim の anim（ball: [t,x,y,z]…, fielders: {位置: [[t,x,z]…]}, runners: [{keys, outT, scoredT}], throws, marks）をそのまま使う。 */
(function (root) {
  "use strict";
  const H = 224;
  const B45 = 19.4;
  const lerp = (a, b, k) => a + (b - a) * k;
  function at(keys, t, n) {
    if (t <= keys[0][0]) return keys[0].slice(1, 1 + n);
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i][0]) {
        const a = keys[i - 1], b = keys[i], k = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 1;
        const o = []; for (let j = 1; j <= n; j++) o.push(lerp(a[j], b[j], k)); return o;
      }
    }
    return keys[keys.length - 1].slice(1, 1 + n);
  }
  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  function create(stage, opts) {
    opts = opts || {};
    const cv = document.createElement("canvas");
    cv.id = "fld2d";
    cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:none;image-rendering:pixelated;z-index:2;background:#000";
    stage.insertBefore(cv, stage.querySelector("#ov") || null);
    const ctx = cv.getContext("2d");
    let W = 448, bg = null, cam = null, parkKey = null;
    const ZOOM = 1.6;   // 球場全体の絵をこの倍率で持ち、打球を追って見える範囲を動かす
    let BW = W * ZOOM, BH = H * ZOOM, off = [0, 0];

    // ---- 斜め上からの見え方（本塁の後ろ上空から、球場全体が収まるように合わせる） ----
    function makeCam(fenceDist) {
      const C = [0, 62, -52], T = [0, 0, 60];
      const f = [T[0] - C[0], T[1] - C[1], T[2] - C[2]], fl = Math.hypot(...f); f[0] /= fl; f[1] /= fl; f[2] /= fl;
      const r = [f[2], 0, -f[0]], rl = Math.hypot(...r); r[0] /= rl; r[2] /= rl;
      const u = [-(r[1] * f[2] - r[2] * f[1]), -(r[2] * f[0] - r[0] * f[2]), -(r[0] * f[1] - r[1] * f[0])];   // 画面の上方向
      const raw = (x, y, z) => { const d = [x - C[0], y - C[1], z - C[2]]; const zc = d[0] * f[0] + d[1] * f[1] + d[2] * f[2]; return [(d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / zc, (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / zc, zc]; };
      // 収める点：本塁の後ろ、両翼のポール、外野スタンドの上
      const pts = [[0, 0, -9], [-75, 0, 70], [75, 0, 70]];
      for (let i = 0; i <= 12; i++) { const a = -Math.PI / 4 + i / 12 * Math.PI / 2, d = fenceDist(a) + 14; pts.push([Math.sin(a) * d, 12, Math.cos(a) * d]); }
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const p of pts) { const q = raw(...p); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
      const sc = Math.min((BW - 8) / (x1 - x0), (BH - 10) / (y1 - y0));
      const ox = BW / 2 - (x0 + x1) / 2 * sc, oy = BH / 2 + (y0 + y1) / 2 * sc;
      return { P: (x, y, z) => { const q = raw(x, y, z); return [ox + q[0] * sc, oy - q[1] * sc, q[2]]; }, sc };
    }

    // ---- 球場の絵（一度だけ描いておく） ----
    function drawBackground(park, night) {
      const fenceDist = park.fenceDist, FH = park.fenceH || 4;
      cam = makeCam(fenceDist);
      const P = cam.P;
      bg = document.createElement("canvas"); bg.width = BW; bg.height = BH;
      const g = bg.getContext("2d");
      g.fillStyle = night ? "#000000" : "#3cbcfc"; g.fillRect(0, 0, BW, BH);
      const poly = (pts, col) => { g.fillStyle = col; g.beginPath(); pts.forEach((p, i) => { const q = P(p[0], p[1] || 0, p[2]); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.closePath(); g.fill(); };
      const arc = (a0, a1, n, fn) => { const o = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push(fn(a)); } return o; };
      // 外野スタンド（フェンスの外に、奥ほど高く）と内野スタンド
      const standOut = (a, d, y) => [Math.sin(a) * d, y, Math.cos(a) * d];
      const A0 = -Math.PI / 4 - 0.02, A1 = Math.PI / 4 + 0.02;
      const inner = arc(A0, A1, 40, a => standOut(a, fenceDist(a) + 1, FH));
      const outer = arc(A1, A0, 40, a => standOut(a, fenceDist(a) + 30, FH + 16));
      poly(inner.concat(outer), "#3a3a3a");
      // 観客（ドット）
      const rnd = rng(5), crowd = ["#fcfcfc", "#f83800", "#f8b800", "#0078f8", "#bcbcbc", "#7c7c7c", "#e45c10"];
      for (let i = 0; i < 2600; i++) {
        const a = A0 + rnd() * (A1 - A0), t = rnd(), d = fenceDist(a) + 2 + t * 27, y = FH + 0.5 + t * 15;
        const q = P(Math.sin(a) * d, y, Math.cos(a) * d); g.fillStyle = crowd[(rnd() * crowd.length) | 0]; g.fillRect(q[0] | 0, q[1] | 0, 1, 1);
      }
      // 内野側のスタンド（ファウルゾーンの外）
      for (const s of [-1, 1]) {
        const pts = [[s * 74, 0, 64], [s * 30, 0, -14], [0, 0, -20], [0, 10, -34], [s * 40, 12, -26], [s * 96, 12, 60]];
        poly(pts, "#2a2a2a");
        for (let i = 0; i < 700; i++) { const t = rnd(), v = rnd(); const x = s * (20 + t * 70), z = -20 + t * 80 + (v - 0.5) * 10 - 14 * (1 - t), y = 3 + v * 9; const q = P(x, y, z - 8); g.fillStyle = crowd[(rnd() * crowd.length) | 0]; g.fillRect(q[0] | 0, q[1] | 0, 1, 1); }
      }
      // グラウンド：芝（縞）
      const fieldPts = [[0, 0, -16], [-60, 0, 44]].concat(arc(A0, A1, 40, a => standOut(a, fenceDist(a), 0))).concat([[60, 0, 44]]);
      poly(fieldPts, "#00a800");
      g.save(); g.beginPath(); fieldPts.forEach((p, i) => { const q = P(p[0], 0, p[2]); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.closePath(); g.clip();
      for (let z = -20, i = 0; z < 140; z += 7, i++) if (i % 2) poly([[-120, 0, z], [120, 0, z], [120, 0, z + 7], [-120, 0, z + 7]], "#00b800");
      g.restore();
      // 内野の土（扇形）と内野の芝（ひし形）
      poly([[0, 0, -4]].concat(arc(-Math.PI / 4 - 0.25, Math.PI / 4 + 0.25, 24, a => [Math.sin(a) * 29 + 0, 0, Math.cos(a) * 29 + 6])), "#ac7c00");
      poly([[0, 0, 3.5], [B45 - 3, 0, B45], [0, 0, 2 * B45 - 3], [-B45 + 3, 0, B45]], "#00a800");
      // 本塁まわりとマウンド
      poly(arc(0, Math.PI * 2, 16, a => [Math.sin(a) * 4, 0, Math.cos(a) * 4]), "#ac7c00");
      poly(arc(0, Math.PI * 2, 14, a => [Math.sin(a) * 2.7, 0, 18.4 + Math.cos(a) * 2.7]), "#ac7c00");
      // 白線（ファウルライン）と塁
      g.strokeStyle = "#fcfcfc"; g.lineWidth = 1;
      for (const s of [-1, 1]) { const a = s * Math.PI / 4, d = fenceDist(a); const p0 = P(0, 0, 0), p1 = P(Math.sin(a) * d, 0, Math.cos(a) * d); g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.stroke(); }
      for (const [x, z] of [[B45, B45], [0, 2 * B45], [-B45, B45]]) { const q = P(x, 0, z); g.fillStyle = "#fcfcfc"; g.fillRect((q[0] | 0) - 1, (q[1] | 0) - 1, 3, 2); }
      { const q = P(0, 0, 0); g.fillStyle = "#fcfcfc"; g.fillRect((q[0] | 0) - 1, (q[1] | 0), 3, 2); }
      // フェンス（濃い緑の壁）とポール
      const wallTop = arc(A0, A1, 40, a => standOut(a, fenceDist(a), FH)), wallBot = arc(A1, A0, 40, a => standOut(a, fenceDist(a), 0));
      poly(wallTop.concat(wallBot), "#005800");
      for (const s of [-1, 1]) { const a = s * Math.PI / 4, d = fenceDist(a); const p0 = P(Math.sin(a) * d, 0, Math.cos(a) * d), p1 = P(Math.sin(a) * d, FH + 14, Math.cos(a) * d); g.strokeStyle = "#f8b800"; g.beginPath(); g.moveTo(p0[0] + 0.5, p0[1]); g.lineTo(p1[0] + 0.5, p1[1]); g.stroke(); }
      // スコアボード（中堅の奥）
      { const d = fenceDist(0) + 32, a = P(-14, FH + 26, d), b = P(14, FH + 16, d); g.fillStyle = "#000"; g.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); g.strokeStyle = "#fcfcfc"; g.strokeRect(a[0] + 0.5, a[1] + 0.5, b[0] - a[0] - 1, b[1] - a[1] - 1); }
    }

    // ---- ドット絵の選手（8×12）。色：帽子・肌・上着・ズボン・くつ ----
    const SKIN = "#fcbcb0";
    function sprite(x, y, u, pose, face, frame, glove) {
      x = Math.round(x) - 4; y = Math.round(y) - 12;
      const px = (cx, cy, c) => { ctx.fillStyle = c; ctx.fillRect(x + (face < 0 ? 7 - cx : cx), y + cy, 1, 1); };
      const row = (cy, x0, x1, c) => { for (let i = x0; i <= x1; i++) px(i, cy, c); };
      // 頭
      row(0, 2, 5, u.cap); row(1, 2, 6, u.cap);
      row(2, 2, 5, SKIN); row(3, 2, 5, SKIN); px(4, 2, "#000");
      // 胴
      for (let cy = 4; cy <= 7; cy++) row(cy, 2, 5, u.body);
      // 腕
      if (pose === "catch") { px(1, 3, u.body); px(1, 2, glove || SKIN); px(0, 1, glove || SKIN); px(6, 4, u.body); px(7, 5, SKIN); }
      else if (pose === "throw") { px(6, 3, u.body); px(7, 2, SKIN); px(7, 1, SKIN); px(1, 4, u.body); px(0, 5, glove || SKIN); }
      else { px(1, 4, u.body); px(1, 5, u.body); px(1, 6, glove || SKIN); px(6, 4, u.body); px(6, 5, u.body); px(6, 6, SKIN); }
      // 脚（走るときは2コマ）
      if (pose === "run") {
        if (frame) { row(8, 2, 5, u.pants); px(1, 9, u.pants); px(2, 9, u.pants); px(5, 9, u.pants); px(6, 9, u.pants); px(0, 10, u.sock); px(1, 10, u.sock); px(6, 10, u.sock); px(7, 10, u.sock); px(0, 11, "#000"); px(7, 11, "#000"); }
        else { row(8, 2, 5, u.pants); row(9, 3, 4, u.pants); row(10, 3, 4, u.sock); row(11, 3, 5, "#000"); }
      } else {
        row(8, 2, 5, u.pants); px(2, 9, u.pants); px(3, 9, u.pants); px(4, 9, u.pants); px(5, 9, u.pants);
        px(2, 10, u.sock); px(5, 10, u.sock); px(1, 11, "#000"); px(2, 11, "#000"); px(5, 11, "#000"); px(6, 11, "#000");
      }
    }
    function text(s, x, y, col) {
      ctx.font = '8px "DotGothic16", monospace'; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = "#000"; for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.fillText(s, x + dx, y + dy);
      ctx.fillStyle = col; ctx.fillText(s, x, y);
    }

    // ---- 打球の再生 ----
    function play(pl, info, opt) {
      opt = opt || {};
      const A = pl.anim;
      // 画面の縦横に合わせて内部の幅を決める
      const r = stage.getBoundingClientRect();
      const W2 = Math.max(256, Math.round(H * (r.width / Math.max(1, r.height))));
      const key = info.park.key + (info.night ? "n" : "d") + W2;
      if (key !== parkKey || !bg) { W = W2; BW = Math.round(W * ZOOM); BH = Math.round(H * ZOOM); cv.width = W; cv.height = H; drawBackground(info.park, info.night); parkKey = key; }
      cv.style.display = "block";
      // 見える範囲：打球（と影の間）を中心に、なめらかに追う。はじめは本塁〜内野
      const clampOff = (x, y) => [Math.max(0, Math.min(BW - W, x)), Math.max(0, Math.min(BH - H, y))];
      { const h = cam.P(0, 0, 14); off = clampOff(h[0] - W / 2, h[1] - H * 0.55); }
      const P = (x, y, z) => { const q = cam.P(x, y, z); return [q[0] - off[0], q[1] - off[1], q[2]]; };
      const fk = Object.keys(A.fielders);
      const lastF = {}, lastR = [];
      let t0 = null, tPrev = 0, frameN = 0;
      const speed = opt.slow ? 0.45 : 1.3;   // ファミスタのようにテンポよく（結果は変わらない）
      const runD = {}, faceOf = {};
      return new Promise(res => {
        const step = now => {
          if (t0 == null) t0 = now;
          const t = Math.min(A.dur, (now - t0) / 1000 * speed);
          frameN++;
          const bq = at(A.ball, t, 3);
          { const g0 = cam.P(bq[0], 0, bq[2]), g1 = cam.P(bq[0], Math.max(0, bq[1]) * 0.5, bq[2]); const tg = clampOff((g0[0] + g1[0]) / 2 - W / 2, (g0[1] + g1[1]) / 2 - H * 0.52); off[0] += (tg[0] - off[0]) * 0.18; off[1] += (tg[1] - off[1]) * 0.18; }
          ctx.drawImage(bg, -Math.round(off[0]), -Math.round(off[1]));
          // 選手（奥から順に描く）
          const items = [];
          // 野手は打球への反応を見た目だけ先取りして動き出す（最初は0.55秒先、2.5秒で0に戻す）。早く着いたら構えて待つ
          const lead = 0.55 * Math.max(0, 1 - t / 2.5);
          for (const k of fk) {
            const q = at(A.fielders[k], t + lead, 2), lq = lastF[k] || q; lastF[k] = q;
            const mv = Math.hypot(q[0] - lq[0], q[1] - lq[1]);
            runD[k] = (runD[k] || 0) + mv;
            if (Math.abs(q[0] - lq[0]) > 0.01) faceOf[k] = q[0] < lq[0] ? -1 : 1;   // 向きは少し動いたときだけ変える
            const near = Math.hypot(q[0] - bq[0], q[1] - bq[2]) < 1.6 && bq[1] < 2.6;
            const thr = A.throws.some(th => t >= th.t0 - 0.12 && t < th.t0 + 0.15 && Math.hypot(th.from[0] - q[0], th.from[1] - q[1]) < 2.5);
            items.push({ x: q[0], z: q[1], u: info.defU, pose: thr ? "throw" : near ? "catch" : mv > 0.004 ? "run" : "stand", face: faceOf[k] || 1, frame: (runD[k] / 1.1 | 0) & 1, glove: "#8b4513" });
          }
          A.runners.forEach((rr, i) => {
            if ((rr.outT != null && t > rr.outT + 1.2) || (rr.scoredT != null && t > rr.scoredT + 0.8)) return;
            const q = at(rr.keys, t, 2), lq = lastR[i] || q; lastR[i] = q;
            const mv = Math.hypot(q[0] - lq[0], q[1] - lq[1]), rk = "r" + i;
            runD[rk] = (runD[rk] || 0) + mv;
            if (Math.abs(q[0] - lq[0]) > 0.01) faceOf[rk] = q[0] < lq[0] ? -1 : 1;
            items.push({ x: q[0], z: q[1], u: info.offU, pose: mv > 0.004 ? "run" : "stand", face: faceOf[rk] || 1, frame: (runD[rk] / 1.1 | 0) & 1 });
          });
          items.sort((a, b) => b.z - a.z);
          // ボールの影
          const sp = P(bq[0], 0, bq[2]);
          ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillRect(Math.round(sp[0]) - 1, Math.round(sp[1]), 3, 1);
          for (const it of items) { const q = P(it.x, 0, it.z); sprite(q[0], q[1], it.u, it.pose, it.face, it.frame, it.glove); }
          // ボール（白・黒の縁取り）
          const bp = P(bq[0], Math.max(0, bq[1]), bq[2]);
          const bx = Math.round(bp[0]), by = Math.round(bp[1]);
          ctx.fillStyle = "#000"; ctx.fillRect(bx - 2, by - 1, 4, 4); ctx.fillRect(bx - 1, by - 2, 2, 6);
          ctx.fillStyle = "#fcfcfc"; ctx.fillRect(bx - 1, by - 1, 2, 2);
          // アウト・セーフ
          for (const m of A.marks) if (t >= m.t && t < m.t + 1.4) { const q = P(m.x, 0, m.z); text(m.out ? "アウト" : "セーフ", q[0], q[1] - 18, m.out ? "#f83800" : "#58d854"); }
          if (t >= A.dur) { res(); return; }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });
    }
    function hide() { cv.style.display = "none"; }
    return { play, hide, canvas: cv };
  }
  root.Field2D = { create };
})(typeof window !== "undefined" ? window : globalThis);
