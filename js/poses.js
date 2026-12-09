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
     thR,thL 太もも [x前後（マイナスで前へ上げる）, z横に開く, yひざの向き]  knR,knL ひざ（プラスで曲げる）  ftR,ftL 足首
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
  // キーフレーム列 [[時刻, 姿勢], ...] から時刻 t の姿勢（区間ごとになめらかに）
  function sample(keys, t) {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i][0]) {
        const [t0, a] = keys[i - 1], [t1, b] = keys[i];
        return lerp(a, b, smooth((t - t0) / Math.max(1e-6, t1 - t0)));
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
    stride: { hx: -0.1, wd: 0.15, hy: -0.1, hr: 0.1, sp: [0.3, 0.2, 0], ch: [0, 0.08, 0], hd: [0.05, -1.45, 0], thR: [-0.2, 0.2], knR: 0.55, thL: [-0.2, -0.3], knL: 0.4 },
    // スイング：足は踏ん張ったまま、腰→肩の順に回す（体ごとは回さない）。後ろひざは内へ入れてかかとを返す
    launch: { hx: -0.12, wd: 0.15, hy: -0.11, hr: -0.25, sp: [0.3, 0.3, 0], ch: [0, 0.05, 0], hd: [0.1, -1.1, 0], thR: [-0.2, 0.2, 0.15], knR: 0.7, ftR: -0.3, thL: [-0.1, -0.3], knL: 0.25 },
    preContact: { hx: -0.13, wd: 0.15, hy: -0.11, hr: -0.55, sp: [0.32, -0.05, 0.05], hd: [0.3, 0.4, 0], thR: [-0.2, 0.18, 0.3], knR: 0.8, ftR: -0.55, thL: [0, -0.28], knL: 0.1 },
    contact: { hx: -0.14, wd: 0.15, hy: -0.11, hr: -0.75, sp: [0.32, -0.45, 0.1], ch: [0, -0.12, 0], hd: [0.4, 1.1, 0], thR: [-0.15, 0.16, 0.45], knR: 0.85, ftR: -0.75, thL: [0.04, -0.28], knL: 0.04 },
    extend: { hx: -0.15, wd: 0.15, hy: -0.1, hr: -0.85, sp: [0.28, -0.7, 0.08], ch: [0, -0.2, 0], hd: [0.35, 1.3, 0], thR: [-0.25, 0.15, 0.55], knR: 0.9, ftR: -0.95, thL: [0.05, -0.28], knL: 0.05 },
    finish: { hx: -0.15, wd: 0.15, hy: -0.08, hr: -0.95, sp: [0.1, -1.0, 0.05], ch: [0, -0.35, 0], hd: [0.1, 1.4, 0], thR: [-0.35, 0.12, 0.6], knR: 1.0, ftR: -1.15, thL: [0.05, -0.28], knL: 0.05 },
    // 振り終わり：バットを下ろし、体を戻しながら構え直す
    relax: { hx: -0.05, wd: 0.1, hy: -0.04, hr: -0.3, sp: [0.15, -0.1, 0], hd: [0, -0.8, 0], thR: [-0.15, 0.15], knR: 0.3, thL: [-0.15, -0.15], knL: 0.3 },
  };
  // ---- 投手（右投げ。左は反転）：基準の向きは本塁の方。+z が本塁側 ----
  const PITCH = {
    rest: { wd: 0.1, sp: [0.05, 0, 0], shR: [-0.15, 0, 0.1], elR: -0.4, shL: [-0.4, 0, -0.1], elL: -1.2 },
    set: { ry: 1.57, wd: -0.2, sp: [0.05, 0, 0], hd: [0, -1.4, 0], shR: [-0.55, 0, -0.35], elR: -1.9, shL: [-0.55, 0, 0.35], elL: -1.9, knR: 0.1, knL: 0.1 },
    lift: { ry: 1.75, wd: -0.3, sp: [0, 0.1, 0.05], hd: [0, -1.55, 0], shR: [-0.7, 0, -0.35], elR: -1.9, shL: [-0.7, 0, 0.35], elL: -1.9, thL: [-1.5, 0.1], knL: 1.8, knR: 0.2, hy: -0.03 },
    cock: { ry: 1.3, hz: 0.45, hy: -0.12, wd: 0.2, sp: [0.05, 0.15, 0.15], hd: [0, -1.3, 0], shR: [-1.3, 0.6, 1.45], elR: -1.6, shL: [0, 0, -1.45], elL: -0.3, thL: [-0.3, -0.9], knL: 0.6, thR: [0, 0.35], knR: 0.55 },
    release: { ry: 0.15, hz: 0.85, hy: -0.2, wd: 0.3, sp: [0.5, -0.1, 0.3], hd: [-0.3, -0.15, 0], shR: [-0.7, -0.55, 1.95], elR: -0.2, shL: [-0.2, 0, -0.4], elL: -1.7, thL: [-0.9, 0], knL: 0.55, thR: [0.55, 0.1], knR: 0.6, ftR: -0.6 },
    follow: { ry: -0.3, hz: 1.05, hy: -0.25, sp: [0.9, -0.3, 0.1], hd: [-0.6, 0.2, 0], shR: [0, -1.4, 0.6], elR: -0.7, shL: [-0.1, 0, -0.3], elL: -1.5, thL: [-0.7, 0], knL: 0.7, thR: [-0.4, 0.25], knR: 1.1, ftR: -0.3 },
    field: { ry: 0, hz: 1.1, hy: -0.13, wd: 0.7, sp: [0.35, 0, 0], hd: [-0.3, 0, 0], shR: [-0.45, 0, 0.15], elR: -1.1, shL: [-0.8, 0, -0.2], elL: -1.2, thL: [-0.3, -0.1], knL: 0.55, thR: [-0.3, 0.1], knR: 0.55 },
  };
  root.Poses = { apply, lerp, sample, mirror, BAT, PITCH };
})(typeof window !== "undefined" ? window : globalThis);
