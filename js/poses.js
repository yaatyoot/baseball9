/* 姿勢（ポーズ）のキーフレーム：打者・投手の動きを、関節の角度の組で書いてなめらかにつなぐ。
   角度はラジアン。右打ち・右投げの向きで書き、左は左右を入れ替えて使う。
   キー：
     wd      足幅（0で基準、1で倍）
     ry      体全体の向き（ヨー）に足す角度
     hy      腰の高さの変化（m、マイナスで沈む）  hx,hz 体全体のずれ（m、基準の向き：zが前、xが右）
     sp,ch,hd  背骨・胸・頭 [x前屈, yひねり, z横倒し]
     shR,shL 肩 [x前後に振る（マイナスで前へ上げる）, yひねり, z横に開く]
     elR,elL ひじ（マイナスで曲げる）  hnR,hnL 手首 [x,y,z]
     hr      腰のひねり（上半身ごと回り、足先は残る）
     thR,thL 太もも [x前後（マイナスで前へ上げる）, z横に開く, yひざ・つま先の向き（腰のひねりに関係なく、立ち位置から見た向き）]  knR,knL ひざ（プラスで曲げる）  ftR,ftL 足首
*/
(function (root) {
  "use strict";
  const KEYS3 = ["sp", "ch", "hd", "shR", "shL", "hnR", "hnL"];
  const KEYS2 = ["thR", "thL"];
  const KEYS1 = ["ry", "hr", "hy", "hx", "hz", "wd", "elR", "elL", "knR", "knL", "ftR", "ftL"];
  const z3 = [0, 0, 0];
  // 左右反転：R と L を入れ替え、ひねり（y）と横倒し（z）、左右のずれ（hx）、向き（ry）の符号を変える
  function mirror(p) {
    const o = {};
    const sw = k => k.endsWith("R") ? k.slice(0, -1) + "L" : k.endsWith("L") ? k.slice(0, -1) + "R" : k;
    for (const k in p) {
      const v = p[k], k2 = sw(k);
      if (Array.isArray(v)) o[k2] = (k === "thR" || k === "thL") ? [v[0], -v[1], -(v[2] || 0)] : v.length === 3 ? [v[0], -v[1], -v[2]] : [v[0], -v[1]];
      else o[k2] = (k === "ry" || k === "hx" || k === "hr") ? -v : v;
    }
    return o;
  }
  const get3 = (p, k) => p[k] || z3;
  function lerp(a, b, t) {
    const o = {};
    for (const k of KEYS3) { const x = get3(a, k), y = get3(b, k); o[k] = [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]; }
    for (const k of KEYS2) { const x = a[k] || [0, 0, 0], y = b[k] || [0, 0, 0]; o[k] = [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, (x[2] || 0) + ((y[2] || 0) - (x[2] || 0)) * t]; }
    for (const k of KEYS1) { const x = a[k] || 0, y = b[k] || 0; o[k] = x + (y - x) * t; }
    return o;
  }
  const smooth = t => t * t * (3 - 2 * t);
  // 4つの姿勢の重み付き和（スプライン用）
  function mix4(ps, ws) {
    const o = {};
    for (const k of KEYS3) { const v = [0, 0, 0]; ps.forEach((q, j) => { const x = get3(q, k); v[0] += x[0] * ws[j]; v[1] += x[1] * ws[j]; v[2] += x[2] * ws[j]; }); o[k] = v; }
    for (const k of KEYS2) { const v = [0, 0, 0]; ps.forEach((q, j) => { const x = q[k] || [0, 0, 0]; v[0] += x[0] * ws[j]; v[1] += x[1] * ws[j]; v[2] += (x[2] || 0) * ws[j]; }); o[k] = v; }
    for (const k of KEYS1) { let v = 0; ps.forEach((q, j) => { v += (q[k] || 0) * ws[j]; }); o[k] = v; }
    return o;
  }
  // キーフレーム列 [[時刻, 姿勢], ...] から時刻 t の姿勢。
  // 形と形の間で一度止まらないよう、前後のキーを見て速さがつながる曲線（エルミート補間）で結ぶ。同じ形が続く所（静止）はそのまま止める
  function sample(keys, t) {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i][0]) {
        const [t0, a] = keys[i - 1], [t1, b] = keys[i];
        if (a === b) return a;
        const h = Math.max(1e-6, t1 - t0), u = (t - t0) / h;
        const prev = keys[i - 2], next = keys[i + 1];
        // 各キーでの傾き（静止の前後・端は0：そこで止まる）
        const tanA = prev && prev[1] !== a ? h / (t1 - prev[0]) : 0;   // (b - prev) の係数
        const tanB = next && next[1] !== b ? h / (next[0] - t0) : 0;   // (next - a) の係数
        const u2 = u * u, u3 = u2 * u;
        const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
        // P(u) = h00 a + h01 b + h10 tanA (b - prev) + h11 tanB (next - a)
        const ps = [a, b], ws = [h00, h01];
        if (tanA) { ps.push(b, prev[1]); ws.push(h10 * tanA, -h10 * tanA); }
        if (tanB) { ps.push(next[1], a); ws.push(h11 * tanB, -h11 * tanB); }
        return mix4(ps, ws);
      }
    }
    return keys[keys.length - 1][1];
  }
  // 人物に姿勢を当てる。base = { ry: 基準の向き, x, z: 足元の位置 }
  function apply(person, pose, lefty, base) {
    const p = lefty ? mirror(pose) : pose;
    const b = base || {};
    const set3 = (node, v) => { if (node) { node.rotationQuaternion = null; node.rotation.set(v[0], v[1], v[2]); } };
    if (b.ry != null) person.root.rotation.y = b.ry + (p.ry || 0);
    if (b.x != null) {
      // 腰のずれは基準の向き（b.ry）で回して足元に足す（体をひねっても踏み出す方向は変わらない）
      const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0), hx = p.hx || 0, hz = p.hz || 0;
      person.root.position.x = b.x + hx * c + hz * s;
      person.root.position.z = b.z - hx * s + hz * c;
    }
    person.hips.position.y = (person.hipY || 0.95) + (p.hy || 0) * (person.legK || 1);
    set3(person.spine, get3(p, "sp"));
    set3(person.chest, get3(p, "ch"));
    set3(person.head, get3(p, "hd"));
    const [L, R] = person.arms;
    set3(R.sh, get3(p, "shR")); set3(L.sh, get3(p, "shL"));
    set3(R.el, [p.elR || 0, 0, 0]); set3(L.el, [p.elL || 0, 0, 0]);
    set3(R.hand, get3(p, "hnR")); set3(L.hand, get3(p, "hnL"));
    const [LL, RL] = person.legs;
    // 腰（hr）だけ回し、太ももは逆に回して足先を残す（thX[2] でひざを内へ向ける）
    const hr = p.hr || 0;
    person.hips.rotationQuaternion = null; person.hips.rotation.set(0, hr, 0);
    const th = (leg, v) => set3(leg.thigh, [v ? v[0] : 0, -hr + (v && v[2] ? v[2] : 0), v ? v[1] : 0]);
    // 足幅（wd：0で基準、1で倍）
    const hx = person.hipX || 0.09, w = 1 + (p.wd || 0);
    LL.thigh.position.x = -hx * w; RL.thigh.position.x = hx * w;
    th(RL, p.thR); th(LL, p.thL);
    set3(RL.knee, [p.knR || 0, 0, 0]); set3(LL.knee, [p.knL || 0, 0, 0]);
    if (RL.foot) set3(RL.foot, [p.ftR || 0, 0, 0]);
    if (LL.foot) set3(LL.foot, [p.ftL || 0, 0, 0]);
  }
  // ---- 打者（右打ち。左は反転）：基準の向きは本塁の方。-x が投手側、+x が捕手側 ----
  const BAT = {
    // 足は肩幅より少し広く、太ももを外へ開いて足を置く（腰の付け根は広げない＝がに股にならない）
    stance: { wd: 0.15, hy: -0.07, sp: [0.28, 0.05, 0], hd: [0.05, -1.2, 0], thR: [-0.25, 0.16], knR: 0.5, thL: [-0.25, -0.16], knL: 0.5 },
    load: { hx: 0.05, wd: 0.1, hy: -0.06, hr: 0.12, sp: [0.28, 0.2, 0], ch: [0, 0.08, 0], hd: [0.05, -1.4, 0], thR: [-0.25, 0.14], knR: 0.55, thL: [-0.75, 0.0], knL: 1.15, ftL: 0.3 },
    stride: { hx: -0.1, wd: 0.15, hy: -0.1, hr: 0.1, sp: [0.3, 0.2, 0], ch: [0, 0.08, 0], hd: [0.05, -1.45, 0], thR: [-0.2, 0.18], knR: 0.55, thL: [-0.2, -0.22], knL: 0.4 },
    // スイング：足は踏ん張ったまま、腰→肩の順に回す（体ごとは回さない）。後ろひざは内へ入れてかかとを返す
    // 下半身→上半身の順に回る（運動連鎖）。インパクト直前まで骨盤が先に開き、上半身は約20度遅れてついていく
    launch: { hx: -0.12, wd: 0.15, hy: -0.12, hr: -0.3, sp: [0.3, 0.42, -0.05], ch: [0, 0.05, 0], hd: [0.1, -1.15, 0], thR: [-0.2, 0.18, -0.2], knR: 0.75, ftR: -0.3, thL: [-0.15, -0.22, -0.1], knL: 0.45 },
    preContact: { hx: -0.13, wd: 0.15, hy: -0.12, hr: -0.7, sp: [0.32, 0.38, -0.1], hd: [0.3, -0.1, 0], thR: [-0.2, 0.17, -0.55], knR: 0.85, ftR: -0.55, thL: [-0.05, -0.2, -0.28], knL: 0.2 },
    // インパクト：前ひざは伸びて壁になり、後ろひざは曲げて内へ（L字）、かかとは返る。上半身はやや後ろへ傾き、顔は残す
    contact: { hx: -0.14, wd: 0.15, hy: -0.12, hr: -1.0, sp: [0.3, 0.05, -0.12], ch: [0, -0.03, 0], hd: [0.4, 0.95, 0], thR: [-0.15, 0.15, -0.85], knR: 0.95, ftR: -0.8, thL: [0.05, -0.2, -0.4], knL: 0.03 },
    extend: { hx: -0.15, wd: 0.15, hy: -0.11, hr: -1.15, sp: [0.26, -0.4, -0.05], ch: [0, -0.12, 0], hd: [0.35, 1.3, 0], thR: [-0.25, 0.14, -1.0], knR: 1.0, ftR: -1.0, thL: [0.06, -0.2, -0.45], knL: 0.03 },
    finish: { hx: -0.15, wd: 0.15, hy: -0.08, hr: -1.25, sp: [0.1, -0.8, 0.05], ch: [0, -0.28, 0], hd: [0.1, 1.55, 0], thR: [-0.35, 0.12, -1.15], knR: 1.05, ftR: -1.15, thL: [0.06, -0.2, -0.5], knL: 0.05 },
    // 振り終わり：バットを下ろし、体を戻しながら構え直す
    relax: { hx: -0.05, wd: 0.1, hy: -0.04, hr: -0.3, sp: [0.15, -0.1, 0], hd: [0, -0.8, 0], thR: [-0.15, 0.15, -0.3], knR: 0.3, thL: [-0.15, -0.15, -0.1], knL: 0.3 },
  };
  // ---- 投手（右投げ。左は反転）：基準の向きは本塁の方。+z が本塁側 ----
  const PITCH = {
    rest: { wd: 0.1, sp: [0.05, 0, 0], shR: [-0.15, 0, 0.1], elR: -0.4, shL: [-0.4, 0, -0.1], elL: -1.2 },
    // ワインドアップ：横向きで両手を胸の前に
    set: { ry: 1.57, sp: [0.05, 0, 0], hd: [0, -1.4, 0], shR: [-0.55, 0, -0.35], elR: -1.9, shL: [-0.55, 0, 0.35], elL: -1.9, thR: [0, 0.04], knR: 0.1, thL: [0, -0.04], knL: 0.1 },
    // 足を最も高く上げた形（体はやや二塁側へひねる）
    lift: { ry: 1.8, sp: [-0.05, 0.12, 0.05], hd: [0, -1.65, 0], shR: [-0.6, 0, -0.35], elR: -1.95, shL: [-0.6, 0, 0.35], elL: -1.95, thL: [-1.95, 0.05], knL: 2.05, thR: [0.05, 0.04], knR: 0.22, hy: -0.04 },
    // 踏み出し：重心を本塁方向へ移し、手を割る（ボールは下から後ろへ、グラブは本塁へ）
    stride: { ry: 1.6, hz: 0.3, hy: -0.1, sp: [0.02, 0.05, 0.05], hd: [0, -1.5, 0], shR: [0.5, 0, 0.9], elR: -0.4, shL: [-1.0, 0, -0.5], elL: -0.8, thL: [-0.65, -0.15, -0.9], knL: 1.1, thR: [0, 0.15], knR: 0.45 },
    // 着地（歩幅は身長の約8割）：前ひざ約45度、骨盤は少し本塁へ開き、上半身はまだ横向き。肩は約90度上げ、ひじ90度、前腕は少し立つ
    footContact: { ry: 1.57, hz: 0.6, hy: -0.2, hr: -0.35, sp: [0.05, 0.35, 0.1], hd: [0, -1.55, 0], shR: [-1.05, 0.35, 1.55], elR: -1.57, shL: [0, 0, -1.5], elL: -0.4, thL: [-0.8, 0, -1.45], knL: 0.79, thR: [0.15, 0.3], knR: 0.6, ftR: -0.4 },
    // しなり（肩の外旋が最大）：前ひざを伸ばし始め、骨盤→上半身の順に回る。前腕は後ろへ倒れる
    layback: { ry: 1.57, hz: 0.75, hy: -0.24, hr: -1.1, sp: [0.25, -0.1, 0.3], hd: [-0.1, -0.3, 0], shR: [-2.6, 0.2, 1.6], elR: -1.5, shL: [-0.4, 0, -0.7], elL: -1.5, thL: [-0.85, 0, -1.5], knL: 0.65, thR: [0.35, 0.25, -0.6], knR: 0.6, ftR: -0.7 },
    // リリース：前ひざ約30度で突っ張り、上半身は前へ約35度・グラブ側へ傾く。ひじはほぼ伸び、グラブは胸に引きつける
    release: { ry: 1.57, hz: 0.9, hy: -0.26, hr: -1.3, sp: [0.6, -0.3, 0.68], ch: [0.1, 0, 0], hd: [-0.3, 0.1, -0.2], shR: [-0.75, -0.5, 1.95], elR: -0.25, shL: [-0.1, 0, -0.35], elL: -1.7, thL: [-0.95, 0, -1.55], knL: 0.5, thR: [0.6, 0.15, -0.9], knR: 0.5, ftR: -0.9 },
    // フォロースルー：腕は体の前を通って反対側のひざの外へ、後ろ足が前へ振り出される
    // フォロースルー：上半身を深く前へ倒し、腕は体の前を通って反対側のひざの外へ。後ろ足は後ろへ高く跳ね上がる
    follow: { ry: 1.0, hz: 1.05, hy: -0.32, hr: -1.0, sp: [1.2, -0.3, 0.25], hd: [-0.9, 0.2, 0], shR: [0.25, -1.3, 0.45], elR: -0.5, shL: [-0.1, 0, -0.3], elL: -1.6, thL: [-1.0, 0, -1.0], knL: 0.45, thR: [1.55, 0.15, -0.6], knR: 0.45, ftR: 0.5 },
    // 後ろ足を上げたまま少し止まる
    followHold: { ry: 0.85, hz: 1.1, hy: -0.3, hr: -0.85, sp: [1.05, -0.25, 0.2], hd: [-0.75, 0.15, 0], shR: [0.2, -1.2, 0.5], elR: -0.6, shL: [-0.15, 0, -0.35], elL: -1.6, thL: [-0.9, 0, -0.9], knL: 0.5, thR: [1.35, 0.15, -0.5], knR: 0.6, ftR: 0.4 },
    field: { ry: 0, hz: 1.1, hy: -0.13, wd: 0.7, sp: [0.35, 0, 0], hd: [-0.3, 0, 0], shR: [-0.45, 0, 0.15], elR: -1.1, shL: [-0.8, 0, -0.2], elL: -1.2, thL: [-0.3, -0.1], knL: 0.55, thR: [-0.3, 0.1], knR: 0.55 },
  };
  // ---- 野手（右投げ。左は反転）：基準の向きは投げる方向 ----
  const FIELD = {
    grounder: { hy: -0.32, wd: 0.35, sp: [0.85, 0, 0], hd: [-0.5, 0, 0], thR: [-0.9, 0.3], knR: 1.3, thL: [-0.9, -0.3], knL: 1.3 },
    gather: { ry: 1.2, hy: -0.12, wd: 0.25, sp: [0.25, 0, 0], hd: [0, -1.1, 0], shR: [-0.8, 0, -0.3], elR: -1.6, shL: [-0.8, 0, 0.3], elL: -1.6, thR: [-0.2, 0.2], knR: 0.5, thL: [-0.2, -0.2], knL: 0.5 },
    cock: { ry: 1.3, hz: 0.15, hy: -0.15, wd: 0.3, sp: [0.05, 0.25, 0.1], hd: [0, -1.3, 0], shR: [-1.3, 0.6, 1.45], elR: -1.6, shL: [0, 0, -1.4], elL: -0.3, thL: [-0.5, 0, -1.2], knL: 0.5, thR: [0.1, 0.25], knR: 0.5 },
    release: { ry: 1.3, hz: 0.35, hy: -0.18, hr: -1.0, sp: [0.45, -0.2, 0.3], hd: [-0.2, -0.1, 0], shR: [-0.6, -0.5, 1.75], elR: -0.3, shL: [-0.1, 0, -0.4], elL: -1.6, thL: [-0.7, 0, -1.4], knL: 0.5, thR: [0.4, 0.15, -0.8], knR: 0.5, ftR: -0.7 },
    follow: { ry: 0.5, hz: 0.45, hy: -0.15, hr: -0.5, sp: [0.6, -0.2, 0.1], hd: [-0.3, 0.2, 0], shR: [0.1, -1.2, 0.5], elR: -0.6, shL: [-0.1, 0, -0.3], elL: -1.5, thL: [-0.6, 0, -0.6], knL: 0.5, thR: [-0.3, 0.2, -0.5], knR: 0.8 },
  };
  root.Poses = { apply, lerp, sample, mirror, BAT, PITCH, FIELD };
})(typeof window !== "undefined" ? window : globalThis);
