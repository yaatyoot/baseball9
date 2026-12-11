/* 育成：総合力・等級、経験点で能力を上げる費用、試合で入る経験点。
   能力の変更は選手のコピー（ペナントのセーブの pmods）に入れ、元のデータは変えない。 */
(function (root) {
  "use strict";
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const interp = (x, pts) => { if (x <= pts[0][0]) return pts[0][1]; if (x >= pts[pts.length - 1][0]) return pts[pts.length - 1][1]; for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0); } };
  const veloScore = v => v >= 140 ? interp(v, [[140, 55], [145, 62], [150, 70], [155, 80], [160, 90]]) : 55 - (140 - v) * 2;
  const brkScore = t => t >= 3 ? interp(t, [[3, 30], [6, 50], [9, 70], [12, 85], [15, 100]]) : t * 10;
  // 総合力（データを作ったときと同じ式）
  function ovr(p) {
    let v;
    if (p.type === "batter") {
      const bat = (p.meet + p.power) / 2, dfn = (p.field + p.arm + p.catch) / 3;
      const w = { "1B": [70, 10, 20], OF: [70, 10, 20], DH: [70, 10, 20], "3B": [60, 10, 30] }[p.pos] || [50, 15, 35];
      v = (bat * w[0] + p.speed * w[1] + dfn * w[2]) / 100;
    } else {
      const brk = brkScore((p.pitches || []).reduce((s, x) => s + x.brk, 0));
      v = p.role === "先発" ? (veloScore(p.velo) * 25 + p.control * 25 + brk * 25 + p.stamina * 25) / 100 : (veloScore(p.velo) * 35 + p.control * 30 + brk * 30 + p.stamina * 5) / 100;
    }
    return clamp(Math.round(v), 1, 100);
  }
  const GRADES = ["ノーマル", "ブロンズ", "シルバー", "ゴールド", "レジェンド"];
  const GRADE_MIN = [0, 30, 50, 70, 90], GRADE_CAP = [60, 70, 80, 90, 100], GRADE_BUY = [0, 300, 1000, 3000, 10000];
  const gradeIdx = o => o >= 90 ? 4 : o >= 70 ? 3 : o >= 50 ? 2 : o >= 30 ? 1 : 0;

  // 伸ばせる能力
  const BAT_KEYS = [["meet", "ミート"], ["power", "パワー"], ["speed", "走力"], ["arm", "肩力"], ["field", "守備"], ["catch", "捕球"], ["throw", "送球"], ["rec", "回復"]];
  const PIT_KEYS = [["control", "制球"], ["stamina", "スタミナ"], ["velo", "球速"], ["field", "守備"], ["rec", "回復"]];
  const keysOf = p => p.type === "pitcher" ? PIT_KEYS.concat((p.pitches || []).map((x, i) => ["brk" + i, x.name])) : BAT_KEYS;
  const PITCH_NAMES = ["スライダー", "カーブ", "フォーク", "チェンジアップ", "シュート", "カットボール", "シンカー", "スプリット"];
  // 能力を1上げる費用
  function costUp(p, key) {
    if (key === "velo") return p.velo < 145 ? 200 : p.velo < 150 ? 300 : p.velo < 155 ? 500 : 800;
    if (key.startsWith("brk")) { const b = p.pitches[+key.slice(3)].brk; return b >= 7 ? Infinity : b <= 3 ? 600 : b <= 5 ? 1200 : 2000; }
    const v = p[key] == null ? 50 : p[key];
    return v < 50 ? 100 : v < 60 ? 150 : v < 70 ? 250 : v < 80 ? 400 : v < 90 ? 700 : 1200;
  }
  function valueOf(p, key) { return key.startsWith("brk") ? p.pitches[+key.slice(3)].brk : p[key] == null ? 50 : p[key]; }
  // 上げられるか（等級の上限。初期データで上限を超えている能力はそのまま。球速と変化量は上限なし）
  function canUp(p, key, gi) {
    if (key === "velo") return p.velo < 165;
    if (key.startsWith("brk")) return valueOf(p, key) < 7;
    return valueOf(p, key) < Math.min(100, GRADE_CAP[gi]);
  }
  // 1上げる（コピーした選手を返す）
  function up(p, key) {
    const q = Object.assign({}, p);
    if (key.startsWith("brk")) { q.pitches = p.pitches.map(x => Object.assign({}, x)); q.pitches[+key.slice(3)].brk++; }
    else q[key] = valueOf(p, key) + 1;
    if (key === "power") q.traj = q.power >= 80 ? 4 : q.power >= 65 ? 3 : q.power >= 45 ? 2 : 1;   // 弾道はパワーに合わせて変わる
    q.ovr = ovr(q);
    return q;
  }
  // 能力を下げる・上げる（年齢による変動。下限1）
  function add(p, key, d) {
    const q = Object.assign({}, p);
    if (key.startsWith("brk")) { q.pitches = p.pitches.map(x => Object.assign({}, x)); const x = q.pitches[+key.slice(3)]; x.brk = clamp(x.brk + d, 1, 7); }
    else if (key === "velo") q.velo = clamp(q.velo + d, 110, 165);
    else q[key] = clamp(valueOf(p, key) + d, 1, 100);
    q.ovr = ovr(q);
    return q;
  }
  // 練習方針（伸ばす能力）の初期値：野手は打撃のうち低い方、投手は制球
  const defaultFocus = p => p.type === "pitcher" ? "control" : (p.meet <= p.power ? "meet" : "power");

  // 1試合で入る経験点（自分の球団の選手）。F は試合数による倍率（72試合÷1球団の試合数）
  function gameXp(G, sideIdx, farmIds, F) {
    const sd = G.side[sideIdx], out = {};
    const add = (id, v) => { out[id] = (out[id] || 0) + v; };
    const starters = new Set(sd.startIds || []);
    for (const id of sd.used) {
      const st = G.stats.get(id), ps = G.pitchStats.get(id);
      add(id, (starters.has(id) ? 15 : 8) * F);
      if (st) {
        const singles = st.h - st.d2 - st.d3 - st.hr;
        add(id, (singles * 3 + (st.d2 + st.d3) * 5 + st.hr * 10 + st.rbi * 2 + st.bb * 2 + st.sb * 3 + (st.h >= 3 ? 10 : 0)) * F);
      }
      if (ps && (ps.bf || ps.pc)) add(id, (ps.k || 0) * F);
    }
    // 1軍で出なかった選手（ベンチ入り）
    for (const p of sd.team.players) if (!sd.used.has(p.id)) add(p.id, 3 * F);
    for (const id of farmIds || []) add(id, 5 * F);
    return out;
  }
  // 投手の勝ち・セーブ・QS・完投・完封の経験点
  function pitchBonus(G, sideIdx, dec, F) {
    const sd = G.side[sideIdx], out = {};
    const ids = Array.from(G.pitchStats.keys()).filter(id => sd.team.players.some(p => p.id === id));
    if (!ids.length) return out;
    const st = ids[0], s = G.pitchStats.get(st), oppRuns = G.side[1 - sideIdx].runs;
    let v = 0;
    if (s.outs >= 18 && s.r <= 3) v += 10;
    if (ids.length === 1) v += oppRuns === 0 ? 30 : 20;
    out[st] = v * F;
    for (const id of ids) { const d = dec[id]; if (d === "w") out[id] = (out[id] || 0) + 15 * F; if (d === "sv") out[id] = (out[id] || 0) + 10 * F; }
    return out;
  }
  // 経験点を自動で使う：伸ばす能力に、上がる限り使う（上限なら貯めておく）
  function autoSpend(p, xp, focus, gi) {
    let q = p, left = xp, n = 0;
    while (canUp(q, focus, gi)) { const c = costUp(q, focus); if (left < c) break; left -= c; q = up(q, focus); n++; }
    return { p: q, xp: left, ups: n };
  }
  // 年をまたぐときの自然な成長・衰え（潜在力の倍率 mul）
  function yearChange(p, rnd, mul) {
    mul = mul || 1;
    const age = p.age;
    const keys = keysOf(p).map(k => k[0]).filter(k => k !== "rec");
    let q = p;
    const r = (a, b) => a + Math.floor(rnd() * (b - a + 1));
    for (const k of keys) {
      let d = 0;
      if (k === "velo") d = age <= 25 ? r(0, 2) : age <= 30 ? r(0, 1) : age <= 34 ? -r(0, 1) : age <= 37 ? -r(1, 2) : -r(2, 3);
      else if (k.startsWith("brk")) d = age <= 27 && rnd() < 0.25 ? 1 : age >= 35 && rnd() < 0.3 ? -1 : 0;
      else d = age <= 25 ? r(4, 5) : age <= 30 ? r(1, 3) : age <= 34 ? -r(1, 2) : age <= 37 ? -r(2, 4) : -r(4, 7);
      d = d > 0 ? Math.round(d * mul) : Math.round(d / mul);
      if (d) q = add(q, k, d);
    }
    q = Object.assign({}, q, { age: age + 1 });
    q.ovr = ovr(q);
    return q;
  }

  root.Growth = { ovr, GRADES, GRADE_MIN, GRADE_CAP, GRADE_BUY, gradeIdx, BAT_KEYS, PIT_KEYS, keysOf, costUp, valueOf, canUp, up, add, defaultFocus, gameXp, pitchBonus, autoSpend, yearChange, PITCH_NAMES };
})(window);
