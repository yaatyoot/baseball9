/* 選手の3Dモデル：2013年ごろのスマホ野球ゲームらしい、少しデフォルメした体。
   頭は大きめ、肩幅と胸板はしっかり、手足はやや太め。身長・体重で体格を変える。
   骨組み（hips・spine・head・legs・arms）は view3d.js のアニメーションと共通。 */
(function (root) {
  "use strict";

  // 球団ごとのユニフォーム（実際の配色に近づける。ロゴは使わない）
  const UNIFORMS = {
    hawks: {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#f5c400", text: "#111111", textEdge: "#f5c400", cap: "#151515", capBill: "#151515", under: "#151515", sock: "#151515", belt: "#151515", chest: "HAWKS", chestNo: false },
      away: { body: "#18191c", pants: "#8a8d93", lines: "#f5c400", text: "#ffffff", textEdge: "#f5c400", cap: "#151515", capBill: "#151515", under: "#151515", sock: "#151515", belt: "#151515", chest: "HAWKS", chestNo: true },
    },
    buffaloes: {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#0d1c3d", lines2: "#c9a227", text: "#0d1c3d", textEdge: "#c9a227", cap: "#0d1c3d", capBill: "#0d1c3d", under: "#0d1c3d", sock: "#0d1c3d", belt: "#0d1c3d", chest: "BUFFALOES", chestNo: false },
      away: { body: "#0f1d3e", pants: "#7d8ea3", lines: "#0d1c3d", lines2: "#c9a227", text: "#ffffff", textEdge: "#c9a227", cap: "#0d1c3d", capBill: "#0d1c3d", under: "#0d1c3d", sock: "#0d1c3d", belt: "#0d1c3d", chest: "ORIX", chestNo: false },
    },
    fighters: {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#003b7f", text: "#003b7f", textEdge: "#7fb2e5", cap: "#003b7f", capBill: "#003b7f", under: "#003b7f", sock: "#003b7f", belt: "#003b7f", chest: "FIGHTERS", chestNo: false },
      away: { body: "#141414", pants: "#141414", lines: "#7fb2e5", text: "#ffffff", textEdge: "#7fb2e5", cap: "#141414", capBill: "#141414", under: "#141414", sock: "#141414", belt: "#141414", chest: "HOKKAIDO", chestNo: false },
    },
    eagles: {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#860010", lines2: "#c9a227", text: "#860010", textEdge: "#c9a227", cap: "#860010", capBill: "#860010", under: "#860010", sock: "#860010", belt: "#860010", chest: "EAGLES", chestNo: false },
      away: { body: "#860010", pants: "#860010", lines: "#c9a227", text: "#ffffff", textEdge: "#c9a227", cap: "#860010", capBill: "#860010", under: "#860010", sock: "#860010", belt: "#860010", chest: "RAKUTEN", chestNo: false },
    },
    lions: {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#0f2c5c", text: "#0f2c5c", textEdge: "#d6001c", cap: "#0f2c5c", capBill: "#0f2c5c", under: "#0f2c5c", sock: "#0f2c5c", belt: "#0f2c5c", chest: "LIONS", chestNo: false },
      away: { body: "#1d4f91", pants: "#1d4f91", lines: "#ffffff", text: "#ffffff", textEdge: "#0f2c5c", cap: "#0f2c5c", capBill: "#0f2c5c", under: "#0f2c5c", sock: "#0f2c5c", belt: "#0f2c5c", chest: "SAITAMA", chestNo: false },
    },
    marines: {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#111111", text: "#111111", textEdge: "#c0c0c0", cap: "#111111", capBill: "#111111", under: "#111111", sock: "#111111", belt: "#111111", chest: "MARINES", chestNo: false },
      away: { body: "#111111", pants: "#111111", lines: "#ffffff", lines2: "#8a8d93", text: "#ffffff", textEdge: "#8a8d93", cap: "#111111", capBill: "#111111", under: "#111111", sock: "#111111", belt: "#111111", chest: "CHIBA", chestNo: false },
    },
    giants: {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#111111", lines2: "#f97709", text: "#111111", textEdge: "#f97709", cap: "#111111", capBill: "#f97709", under: "#111111", sock: "#111111", belt: "#111111", chest: "GIANTS", chestNo: false },
      away: { body: "#9da2a8", pants: "#9da2a8", lines: "#111111", lines2: "#f97709", text: "#111111", textEdge: "#f97709", cap: "#111111", capBill: "#f97709", under: "#111111", sock: "#111111", belt: "#111111", chest: "TOKYO", chestNo: false },
    },
    tigers: {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#111111", lines2: "#ffe100", text: "#111111", textEdge: "#ffe100", cap: "#111111", capBill: "#111111", under: "#111111", sock: "#111111", belt: "#111111", chest: "TIGERS", chestNo: false },
      away: { body: "#9da2a8", pants: "#9da2a8", lines: "#111111", lines2: "#ffe100", text: "#111111", textEdge: "#ffe100", cap: "#111111", capBill: "#111111", under: "#111111", sock: "#111111", belt: "#111111", chest: "HANSHIN", chestNo: false },
    },
    baystars: {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#0055a5", text: "#0055a5", textEdge: "#ffffff", cap: "#0055a5", capBill: "#0055a5", under: "#0055a5", sock: "#0055a5", belt: "#0055a5", chest: "BAYSTARS", chestNo: false },
      away: { body: "#0b2c5f", pants: "#0b2c5f", lines: "#5fc1ea", text: "#ffffff", textEdge: "#5fc1ea", cap: "#0b2c5f", capBill: "#0b2c5f", under: "#0b2c5f", sock: "#0b2c5f", belt: "#0b2c5f", chest: "YOKOHAMA", chestNo: false },
    },
    dragons: {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#002569", text: "#002569", textEdge: "#ffffff", cap: "#002569", capBill: "#002569", under: "#002569", sock: "#002569", belt: "#002569", chest: "DRAGONS", chestNo: false },
      away: { body: "#1d58a8", pants: "#1d58a8", lines: "#ffffff", text: "#ffffff", textEdge: "#002569", cap: "#002569", capBill: "#002569", under: "#002569", sock: "#002569", belt: "#002569", chest: "CHUNICHI", chestNo: false },
    },
    carp: {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#e60012", text: "#e60012", textEdge: "#1a1a1a", cap: "#e60012", capBill: "#e60012", under: "#e60012", sock: "#e60012", belt: "#e60012", chest: "CARP", chestNo: false },
      away: { body: "#d0102a", pants: "#d0102a", lines: "#1b2a4a", text: "#1b2a4a", textEdge: "#ffffff", cap: "#e60012", capBill: "#e60012", under: "#1b2a4a", sock: "#1b2a4a", belt: "#1b2a4a", chest: "HIROSHIMA", chestNo: false },
    },
    swallows: {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#0a2a5e", lines2: "#98c145", text: "#0a2a5e", textEdge: "#98c145", cap: "#0a2a5e", capBill: "#0a2a5e", under: "#0a2a5e", sock: "#0a2a5e", belt: "#0a2a5e", chest: "SWALLOWS", chestNo: false },
      away: { body: "#0a2a5e", pants: "#8a8d93", lines: "#98c145", text: "#ffffff", textEdge: "#98c145", cap: "#0a2a5e", capBill: "#0a2a5e", under: "#0a2a5e", sock: "#0a2a5e", belt: "#0a2a5e", chest: "TOKYO", chestNo: false },
    },
  };
  // オールスター（両リーグの選抜）
  UNIFORMS.allstar_pa = {
    home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#0b3d91", lines2: "#e0b000", text: "#0b3d91", textEdge: "#e0b000", cap: "#0b3d91", capBill: "#0b3d91", under: "#0b3d91", sock: "#0b3d91", belt: "#0b3d91", chest: "PACIFIC", chestNo: false },
    away: { body: "#0b3d91", pants: "#f3f3f0", lines: "#e0b000", text: "#ffffff", textEdge: "#e0b000", cap: "#0b3d91", capBill: "#0b3d91", under: "#0b3d91", sock: "#0b3d91", belt: "#0b3d91", chest: "PACIFIC", chestNo: false },
  };
  UNIFORMS.allstar_se = {
    home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#c62828", lines2: "#1a1a1a", text: "#c62828", textEdge: "#1a1a1a", cap: "#c62828", capBill: "#c62828", under: "#c62828", sock: "#c62828", belt: "#c62828", chest: "CENTRAL", chestNo: false },
    away: { body: "#c62828", pants: "#f3f3f0", lines: "#ffffff", text: "#ffffff", textEdge: "#1a1a1a", cap: "#c62828", capBill: "#c62828", under: "#c62828", sock: "#c62828", belt: "#c62828", chest: "CENTRAL", chestNo: false },
  };
  const DEFAULT_UNI = { home: UNIFORMS.hawks.home, away: { ...UNIFORMS.hawks.away } };
  function uniformOf(team, home) {
    const u = (team && team.uniform) || UNIFORMS[team && team.key] || DEFAULT_UNI;
    return home ? u.home : u.away;
  }

  // 顔：顔つき4種類・髪型4種類・ひげ4種類
  const FACE_NAMES = ["ふつう", "つり目", "たれ目", "太まゆ"];
  const HAIR_NAMES = ["黒の短髪", "茶の短髪", "坊主", "長め"];
  const BEARD_NAMES = ["なし", "無精ひげ", "あごひげ", "口ひげとあごひげ"];
  function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15; return h >>> 0; }
  let faceOverrides = {};
  try { faceOverrides = JSON.parse(localStorage.getItem("b9.faces") || "{}"); } catch (e) { }
  function faceOf(p) {
    if (!p) return { face: 0, hair: 0, beard: 0 };
    const o = faceOverrides[p.id];
    if (o) return o;
    if (p.look) return p.look;   // 作った選手・編集した選手の見た目
    const h = hash(p.id);
    return { face: h % 4, hair: (h >>> 3) % 4, beard: ((h >>> 6) % 10) < 6 ? 0 : 1 + ((h >>> 9) % 3) };
  }
  function setFace(id, f) {
    faceOverrides[id] = f;
    try { localStorage.setItem("b9.faces", JSON.stringify(faceOverrides)); } catch (e) { }
  }

  const SKIN = "#e8b48c";
  const HAIR_COL = ["#17120e", "#4a3020", "#2a211a", "#17120e"];

  // 体格：身長で全体の大きさ、BMIで太さ
  function buildOf(p) {
    const h = (p && p.height) || 180, w = (p && p.weight) || 82;
    const bmi = w / Math.pow(h / 100, 2);
    return { s: h / 180, g: Math.max(-0.4, Math.min(1.3, (bmi - 24) / 6)) };
  }

  function create(scene, addShadow) {
    const B = BABYLON;
    const mats = {};
    const mat = (hex, o) => {
      const key = hex + JSON.stringify(o || {});
      if (mats[key]) return mats[key];
      const m = new B.StandardMaterial("pm" + key, scene);
      m.diffuseColor = B.Color3.FromHexString(hex);
      m.specularColor = new B.Color3(0.12, 0.12, 0.12); m.specularPower = 24;
      if (o && o.emissive) m.emissiveColor = B.Color3.FromHexString(o.emissive);
      return (mats[key] = m);
    };
    // 当時の3Dゲームらしい布の質感：うっすらしたしわと縫い目の模様
    const cloth = {};
    const clothMat = hex => {
      if (cloth[hex]) return cloth[hex];
      const t = new B.DynamicTexture("cl" + hex, { width: 128, height: 128 }, scene, true);
      const c = t.getContext();
      c.fillStyle = hex; c.fillRect(0, 0, 128, 128);
      const light = B.Color3.FromHexString(hex).toLuminance() > 0.5;
      for (let i = 0; i < 26; i++) {
        c.strokeStyle = light ? `rgba(90,95,110,${0.025 + Math.random() * 0.035})` : `rgba(255,255,255,${0.03 + Math.random() * 0.04})`;
        c.lineWidth = 2 + Math.random() * 3; c.beginPath();
        const x = Math.random() * 128; c.moveTo(x, 0); c.bezierCurveTo(x + 10, 40, x - 12, 80, x + 6, 128); c.stroke();
      }
      t.update(true);
      const m = new B.StandardMaterial("clm" + hex, scene);
      m.diffuseTexture = t; m.specularColor = new B.Color3(0.15, 0.15, 0.15); m.specularPower = 18;
      return (cloth[hex] = m);
    };
    // 顔のテクスチャ（球の展開図。u=0.75 が正面）
    const faceCache = {};
    function faceMat(f) {
      const key = `${f.face}-${f.hair}-${f.beard}`;
      if (faceCache[key]) return faceCache[key];
      const W = 512, H = 256, k = 3;
      const t = new B.DynamicTexture("face" + key, { width: W, height: H }, scene, true);
      const c = t.getContext();
      c.setTransform(1, 0, 0, -1, 0, H); // 球の展開図は上下が逆
      c.fillStyle = SKIN; c.fillRect(0, 0, W, H);
      const cx = W * 0.75; // 正面（+z 側）
      // 髪：帽子の下に見える後頭部と横（正面の左右0.13より外側）
      c.fillStyle = HAIR_COL[f.hair];
      const hairTop = H * 0.12, hairBot = f.hair === 3 ? H * 0.93 : f.hair === 2 ? H * 0.8 : H * 0.86;
      c.globalAlpha = f.hair === 2 ? 0.75 : 1;
      const back0 = cx + W * 0.13, back1 = cx - W * 0.13 + W;
      for (const off of [-W, 0]) {
        c.beginPath();
        c.moveTo(back0 + off, hairTop); c.lineTo(back1 + off, hairTop);
        c.lineTo(back1 + off, H * 0.5); c.lineTo(back1 - W * 0.06 + off, hairBot); c.lineTo(back0 + W * 0.06 + off, hairBot); c.lineTo(back0 + off, H * 0.5);
        c.closePath(); c.fill();
      }
      // もみあげ
      for (const sgn of [-1, 1]) c.fillRect(cx + sgn * W * 0.13 - (sgn < 0 ? W * 0.025 : 0), hairTop, W * 0.025, H * 0.33);
      c.globalAlpha = 1;
      // 耳
      c.fillStyle = "rgba(170,90,60,.35)";
      for (const sgn of [-1, 1]) { c.beginPath(); c.ellipse(cx + sgn * W * 0.245, H * 0.5, 5 * k, 9 * k, 0, 0, Math.PI * 2); c.fill(); }
      // ほお
      c.fillStyle = "rgba(230,120,100,.18)";
      for (const sgn of [-1, 1]) { c.beginPath(); c.arc(cx + sgn * 24 * k, H * 0.58, 7 * k, 0, Math.PI * 2); c.fill(); }
      const eyeY = H * 0.47, eyeDX = 13 * k;
      const tilt = f.face === 1 ? -0.28 : f.face === 2 ? 0.28 : 0;
      // まゆ
      c.strokeStyle = "#24180f"; c.lineCap = "round"; c.lineWidth = (f.face === 3 ? 6 : 3.6) * k;
      for (const sgn of [-1, 1]) {
        c.beginPath();
        const yIn = eyeY - 12 * k + (f.face === 1 ? 3 * k : f.face === 2 ? -2 * k : 0), yOut = eyeY - 13 * k + (f.face === 1 ? -3 * k : f.face === 2 ? 2 * k : 0);
        c.moveTo(cx + sgn * 6 * k, yIn); c.lineTo(cx + sgn * 21 * k, yOut); c.stroke();
      }
      // 目（大きめのゲームらしい目）
      for (const sgn of [-1, 1]) {
        const ex = cx + sgn * eyeDX, ry = (f.face === 2 ? 4.5 : 5.5) * k;
        c.fillStyle = "#ffffff"; c.beginPath(); c.ellipse(ex, eyeY, 8 * k, ry, sgn * tilt, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#3b2414"; c.beginPath(); c.arc(ex + sgn * 0.5 * k, eyeY + 0.5 * k, 4.6 * k, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#0d0805"; c.beginPath(); c.arc(ex + sgn * 0.5 * k, eyeY + 0.5 * k, 2.2 * k, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#ffffff"; c.beginPath(); c.arc(ex - 1.6 * k, eyeY - 1.6 * k, 1.3 * k, 0, Math.PI * 2); c.fill();
        c.strokeStyle = "#2a190e"; c.lineWidth = 2.2 * k; c.beginPath(); c.ellipse(ex, eyeY, 8 * k, ry, sgn * tilt, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
      }
      // 鼻
      c.strokeStyle = "rgba(150,85,60,.55)"; c.lineWidth = 2 * k;
      c.beginPath(); c.moveTo(cx - 3 * k, eyeY + 13 * k); c.quadraticCurveTo(cx, eyeY + 16 * k, cx + 3 * k, eyeY + 13 * k); c.stroke();
      // 口
      c.strokeStyle = "#7a3a2c"; c.lineWidth = 2.4 * k;
      c.beginPath(); c.moveTo(cx - 7 * k, eyeY + 24 * k); c.quadraticCurveTo(cx, eyeY + 26 * k, cx + 7 * k, eyeY + 24 * k); c.stroke();
      // ひげ
      if (f.beard === 1) { c.fillStyle = "rgba(40,30,25,.22)"; c.beginPath(); c.ellipse(cx, eyeY + 30 * k, 26 * k, 14 * k, 0, 0, Math.PI * 2); c.fill(); }
      if (f.beard >= 2) { c.fillStyle = "rgba(28,20,14,.9)"; c.beginPath(); c.ellipse(cx, eyeY + 35 * k, 10 * k, 6 * k, 0, 0, Math.PI * 2); c.fill(); }
      if (f.beard === 3) { c.fillStyle = "rgba(28,20,14,.9)"; c.beginPath(); c.ellipse(cx, eyeY + 20.5 * k, 10 * k, 2.6 * k, 0, 0, Math.PI * 2); c.fill(); }
      t.update(true);
      const m = new B.StandardMaterial("fm" + key, scene);
      m.diffuseTexture = t; m.specularColor = new B.Color3(0.08, 0.08, 0.08);
      return (faceCache[key] = m);
    }
    // 背中（名前と背番号）・胸（球団名）の貼り紙
    const decalCache = {};
    function textDecal(key, w, h, draw) {
      if (decalCache[key]) return decalCache[key];
      const t = new B.DynamicTexture("dc" + key, { width: w, height: h }, scene, true);
      const c = t.getContext(); c.clearRect(0, 0, w, h); draw(c, w, h);
      t.hasAlpha = true; t.update(true);
      const m = new B.StandardMaterial("dm" + key, scene);
      m.diffuseTexture = t; m.useAlphaFromDiffuseTexture = true; m.specularColor = new B.Color3(0.1, 0.1, 0.1); m.backFaceCulling = true;
      return (decalCache[key] = m);
    }
    const outlined = (c, txt, x, y, fill, edge, lw) => { c.lineJoin = "round"; if (edge) { c.strokeStyle = edge; c.lineWidth = lw; c.strokeText(txt, x, y); } c.fillStyle = fill; c.fillText(txt, x, y); };

    // ---- 顔（平面に描く。肌色の顔に目・まゆ・鼻・口・ひげ） ----
    const flatFaceCache = {};
    function flatFaceMat(f) {
      const key = `${f.face}-${f.beard}`;
      if (flatFaceCache[key]) return flatFaceCache[key];
      const W = 256, H = 192, k = 2.4;
      const t = new B.DynamicTexture("ff" + key, { width: W, height: H }, scene, true);
      const c = t.getContext(); c.clearRect(0, 0, W, H);
      const cx = W / 2, eyeY = H * 0.36, eyeDX = 17 * k;
      const tilt = f.face === 1 ? -0.28 : f.face === 2 ? 0.28 : 0;
      c.fillStyle = "rgba(230,120,100,.2)";
      for (const sgn of [-1, 1]) { c.beginPath(); c.arc(cx + sgn * 30 * k, eyeY + 18 * k, 8 * k, 0, Math.PI * 2); c.fill(); }
      c.strokeStyle = "#24180f"; c.lineCap = "round"; c.lineWidth = (f.face === 3 ? 6 : 3.6) * k;
      for (const sgn of [-1, 1]) {
        const yIn = eyeY - 14 * k + (f.face === 1 ? 3 * k : f.face === 2 ? -2 * k : 0), yOut = eyeY - 15 * k + (f.face === 1 ? -3 * k : f.face === 2 ? 2 * k : 0);
        c.beginPath(); c.moveTo(cx + sgn * 8 * k, yIn); c.lineTo(cx + sgn * 26 * k, yOut); c.stroke();
      }
      for (const sgn of [-1, 1]) {
        const ex = cx + sgn * eyeDX, ry = (f.face === 2 ? 5.5 : 7) * k;
        c.fillStyle = "#ffffff"; c.beginPath(); c.ellipse(ex, eyeY, 9 * k, ry, sgn * tilt, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#3b2414"; c.beginPath(); c.arc(ex, eyeY + 0.5 * k, 5.4 * k, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#0d0805"; c.beginPath(); c.arc(ex, eyeY + 0.5 * k, 2.6 * k, 0, Math.PI * 2); c.fill();
        c.fillStyle = "#ffffff"; c.beginPath(); c.arc(ex - 2 * k, eyeY - 2 * k, 1.5 * k, 0, Math.PI * 2); c.fill();
        c.strokeStyle = "#2a190e"; c.lineWidth = 2.4 * k; c.beginPath(); c.ellipse(ex, eyeY, 9 * k, ry, sgn * tilt, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
      }
      c.strokeStyle = "rgba(150,85,60,.6)"; c.lineWidth = 2 * k;
      c.beginPath(); c.moveTo(cx - 3.5 * k, eyeY + 15 * k); c.quadraticCurveTo(cx, eyeY + 18 * k, cx + 3.5 * k, eyeY + 15 * k); c.stroke();
      c.strokeStyle = "#7a3a2c"; c.lineWidth = 2.6 * k;
      c.beginPath(); c.moveTo(cx - 9 * k, eyeY + 27 * k); c.quadraticCurveTo(cx, eyeY + 30 * k, cx + 9 * k, eyeY + 27 * k); c.stroke();
      if (f.beard === 1) { c.fillStyle = "rgba(40,30,25,.22)"; c.beginPath(); c.ellipse(cx, eyeY + 33 * k, 30 * k, 15 * k, 0, 0, Math.PI * 2); c.fill(); }
      if (f.beard >= 2) { c.fillStyle = "rgba(28,20,14,.9)"; c.beginPath(); c.ellipse(cx, eyeY + 38 * k, 11 * k, 6.5 * k, 0, 0, Math.PI * 2); c.fill(); }
      if (f.beard === 3) { c.fillStyle = "rgba(28,20,14,.9)"; c.beginPath(); c.ellipse(cx, eyeY + 22.5 * k, 11 * k, 2.8 * k, 0, 0, Math.PI * 2); c.fill(); }
      t.hasAlpha = true; t.update(true);
      const m = new B.StandardMaterial("ffm" + key, scene);
      m.diffuseTexture = t; m.useAlphaFromDiffuseTexture = true; m.specularColor = new B.Color3(0, 0, 0);
      m.zOffset = -2;
      return (flatFaceCache[key] = m);
    }

    // ---- 体：Quaternius の BaseCharacter（2頭身）を部位ごとに組む ----
    const BODY = root.PLAYER_BODY;
    const vcMat = (() => { const m = new B.StandardMaterial("vcM", scene); m.diffuseColor = new B.Color3(1, 1, 1); m.specularColor = new B.Color3(0, 0, 0);
      // 塗り絵らしく：自発光で暗部を持ち上げ、陰影の幅を小さくする（頂点色が掛かる）
      m.emissiveColor = new B.Color3(0.34, 0.34, 0.34); m.diffuseColor = new B.Color3(0.78, 0.78, 0.78); return m; })();
    const hexRGB = h => { const c = B.Color3.FromHexString(h); return [c.r, c.g, c.b]; };
    // 部位のメッシュ：頂点ごとの色を colorAt(絶対位置y, 相対位置) で決める
    function piece(name, parent, colorAt, girth, sy) {
      sy = sy || 1;
      const d = BODY.pieces[name], pv = BODY.pivots[name];
      // 三角形ごとに色を決める（ローポリらしいくっきりした色分け）
      const nt = d.i.length / 3;
      const pos = new Float32Array(nt * 9), nor = new Float32Array(nt * 9), col = new Float32Array(nt * 12), idx = new Uint32Array(nt * 3);
      for (let t = 0; t < nt; t++) {
        let cy = 0, cx = 0, cz = 0;
        for (let k = 0; k < 3; k++) { const v = d.i[t * 3 + k]; cx += d.p[v * 3]; cy += d.p[v * 3 + 1]; cz += d.p[v * 3 + 2]; }
        const rgb = colorAt(cy / 3 + pv[1], cx / 3, cy / 3, cz / 3);
        for (let k = 0; k < 3; k++) {
          const v = d.i[t * 3 + k], o = t * 3 + k;
          pos[o * 3] = d.p[v * 3] * girth; pos[o * 3 + 1] = d.p[v * 3 + 1] * sy; pos[o * 3 + 2] = d.p[v * 3 + 2] * girth;
          nor[o * 3] = d.n[v * 3]; nor[o * 3 + 1] = d.n[v * 3 + 1]; nor[o * 3 + 2] = d.n[v * 3 + 2];
          col[o * 4] = rgb[0]; col[o * 4 + 1] = rgb[1]; col[o * 4 + 2] = rgb[2]; col[o * 4 + 3] = 1;
          idx[o] = o;
        }
      }
      const m = new B.Mesh(name, scene);
      const vd = new B.VertexData(); vd.positions = pos; vd.normals = nor; vd.indices = idx; vd.colors = col;
      vd.applyToMesh(m);
      m.parent = parent; m.material = vcMat;
      return m;
    }
    const rel = (a, b) => { const A = BODY.pivots[a], Bp = b ? BODY.pivots[b] : [0, 0, 0]; return new B.Vector3(A[0] - Bp[0], A[1] - Bp[1], A[2] - Bp[2]); };

    // ---- 選手を1人作る ----
    // opts: { team, home, player, glove, catcherGear }
    function make(opts) {
      const u = uniformOf(opts.team, opts.home);
      const p = opts.player || null;
      const { s, g } = buildOf(p);
      const f = faceOf(p);
      const root = new B.TransformNode("person", scene);
      root.scaling.setAll(s);
      const add = m => { addShadow && addShadow(m); return m; };
      const C = { body: hexRGB(u.body), pants: hexRGB(u.pants), under: hexRGB(u.under), sock: hexRGB(u.sock), shoe: [0.08, 0.08, 0.08], sole: [0.9, 0.9, 0.9], skin: hexRGB(SKIN), belt: hexRGB(u.belt), line: hexRGB(u.lines), line2: hexRGB(u.lines2 || u.lines) };
      const gw = 1 + 0.14 * g, gl = 1 + 0.1 * g;
      const node = (name, parent, pos, sy) => { const t = new B.TransformNode(name, scene); t.parent = parent; t.position.copyFrom(pos); t.position.y *= (sy || 1); return t; };
      // 5頭身にする：頭を小さく、脚・腕を長く、胴は少し短く
      const P5 = { leg: 1.53, torso: 0.88, arm: 1.2, head: 0.6, hand: 0.8 };
      const hips = node("hips", root, rel("hips"), P5.leg);
      add(piece("hips", hips, y => y > 0.725 ? C.body : y > 0.68 ? C.belt : C.pants, gw));
      const legs = [];
      for (const [sd, sfx] of [[0, "L"], [1, "R"]]) {
        const thigh = node("th", hips, rel("thigh" + sfx, "hips"));
        thigh.position.x *= gw;
        add(piece("thigh" + sfx, thigh, () => C.pants, gl, P5.leg));
        const knee = node("kn", thigh, rel("knee" + sfx, "thigh" + sfx), P5.leg);
        add(piece("knee" + sfx, knee, y => y < 0.035 ? C.sole : y < 0.085 ? C.shoe : y < 0.15 ? C.sock : C.pants, gl, P5.leg));
        legs.push({ thigh, knee });
      }
      const spine = node("sp", hips, rel("spine", "hips"));
      add(piece("spine", spine, y => y > 1.17 ? C.skin : C.body, gw, P5.torso));
      const head = node("hd", spine, rel("head", "spine"), P5.torso);
      head.scaling.setAll(P5.head);
      add(piece("head", head, () => C.skin, 1));
      const H0 = BODY.pivots.head[1];
      // 顔
      const face = B.MeshBuilder.CreatePlane("face", { width: 0.46, height: 0.345 }, scene);
      face.parent = head; face.position.set(0, 1.47 - H0, 0.292); face.rotation.y = Math.PI; face.material = flatFaceMat(f);
      // 髪（帽子の下の後ろと横）
      const hairBot = f.hair === 3 ? 1.27 : f.hair === 2 ? 1.42 : 1.34;
      const hair = add(B.MeshBuilder.CreateCylinder("hair", { diameter: 0.66, height: 1.6 - hairBot, tessellation: 10, arc: 0.66, enclose: false, sideOrientation: B.Mesh.DOUBLESIDE }, scene));
      hair.parent = head; hair.position.set(0, (1.6 + hairBot) / 2 - H0, -0.005); hair.rotation.y = -Math.PI * 0.16;
      hair.material = mat(f.hair === 2 ? "#3a2c22" : HAIR_COL[f.hair]);
      // 帽子・ヘルメット
      const capM = mat(u.cap);
      if (!opts.catcherGear) {
        const cap = add(B.MeshBuilder.CreateSphere("cap", { diameterX: 0.7, diameterY: 0.62, diameterZ: 0.7, segments: 10, slice: 0.5 }, scene));
        cap.parent = head; cap.position.set(0, 1.56 - H0, -0.01); cap.material = capM;
        const brim = add(B.MeshBuilder.CreateCylinder("brim", { diameter: 0.5, height: 0.03, tessellation: 12 }, scene));
        brim.parent = head; brim.position.set(0, 1.585 - H0, 0.3); brim.scaling.z = 0.7; brim.rotation.x = 0.14; brim.material = mat(u.capBill);
      } else {
        const helm = add(B.MeshBuilder.CreateSphere("helm", { diameterX: 0.72, diameterY: 0.66, diameterZ: 0.72, segments: 10, slice: 0.5 }, scene));
        helm.parent = head; helm.position.set(0, 1.54 - H0, -0.02); helm.material = capM;
        const mask = B.MeshBuilder.CreateBox("mask", { width: 0.5, height: 0.36, depth: 0.05 }, scene);
        mask.parent = head; mask.position.set(0, 1.45 - H0, 0.33); mask.material = mat("#2a2a2a", { emissive: "#050505" }); mask.visibility = 0.85;
        const cp = add(B.MeshBuilder.CreateBox("chestP", { width: 0.44 * gw, height: 0.42, depth: 0.05 }, scene));
        cp.parent = spine; cp.position.set(0, 0.24 * P5.torso, 0.17 * gw); cp.material = mat("#1b1f2a");
      }
      // 腕
      const arms = [];
      for (const sfx of ["L", "R"]) {
        const sh = node("sh", spine, rel("sh" + sfx, "spine"), P5.torso); sh.position.x *= gw;
        const shY = BODY.pivots["sh" + sfx][1];
        add(piece("sh" + sfx, sh, y => { const d = shY - y; return d > 0.2 && d < 0.225 ? C.line : d > 0.235 && d < 0.26 ? C.line2 : d > 0.26 ? C.under : C.body; }, gl, P5.arm));
        const el = node("el", sh, rel("el" + sfx, "sh" + sfx), P5.arm);
        add(piece("el" + sfx, el, () => C.under, gl, P5.arm));
        const hand = node("hand", el, rel("hand" + sfx, "el" + sfx), P5.arm);
        const hm = add(piece("hand" + sfx, hand, () => C.skin, 1));
        hm.scaling.setAll(P5.hand);
        arms.push({ sh, el, hand });
      }
      if (opts.glove) {
        const gv = add(B.MeshBuilder.CreateSphere("g", { diameterX: 0.26, diameterY: 0.3, diameterZ: 0.14, segments: 8 }, scene));
        gv.parent = arms[0].hand; gv.position.set(0, -0.08, 0.04); gv.material = mat(opts.catcherGear ? "#3a2614" : "#8a5426");
      }
      // 背中の名前と背番号、胸の球団名
      if (p) {
        const backKey = `${opts.team && opts.team.key}-${opts.home ? 1 : 0}-${p.id}`;
        const back = textDecal("b" + backKey, 256, 256, (c, w, h) => {
          c.textAlign = "center"; c.textBaseline = "middle";
          c.font = "bold 34px Arial Black, Arial, sans-serif"; outlined(c, p.en || "", w / 2, 34, u.text, u.textEdge, 5);
          c.font = "bold 150px Arial Black, Arial, sans-serif"; outlined(c, String(p.no || ""), w / 2, 150, u.text, u.textEdge, 9);
        });
        const bp = B.MeshBuilder.CreatePlane("back", { width: 0.36 * gw, height: 0.36 }, scene);
        bp.parent = spine; bp.position.set(0, 0.25 * P5.torso, -0.093 * gw); bp.material = back;
        const front = textDecal("f" + backKey, 256, 128, (c, w, h) => {
          c.textAlign = "center"; c.textBaseline = "middle";
          const txt = u.chest; c.font = `italic bold ${txt.length > 6 ? 40 : 54}px Georgia, serif`;
          outlined(c, txt, w / 2, 46, u.text, u.textEdge, 6);
          if (u.chestNo) { c.font = "bold 36px Arial Black, Arial, sans-serif"; outlined(c, String(p.no || ""), w * 0.3, 102, u.text, u.textEdge, 4); }
        });
        const fp = B.MeshBuilder.CreatePlane("front", { width: 0.4 * gw, height: 0.2 }, scene);
        fp.parent = spine; fp.position.set(0, 0.3 * P5.torso, 0.157 * gw); fp.rotation.y = Math.PI; fp.material = front;
      }
      const hipY = hips.position.y, legLen = BODY.pivots.hipsL0 || (BODY.pivots.thighL[1] - 0.0);
      return { root, hips, spine, head, legs, arms, name: p ? p.name : "", pid: p ? p.id : null, build: { s, g }, hipY, hipX: Math.abs(legs[0].thigh.position.x), legK: hipY / 0.95 };
    }
    // ---- 人の比率の体（Quaternius の男性キャラ Male_LongSleeve）----
    const BODY2 = root.PLAYER_BODY2;
    function piece2(name, parent, colorOf, girth) {
      const d = BODY2.pieces[name], pv = BODY2.pivots[name];
      const nt = d.m.length;
      const pos = new Float32Array(nt * 9), col = new Float32Array(nt * 12), idx = new Uint32Array(nt * 3);
      for (let t = 0; t < nt; t++) {
        let cx = 0, cy = 0, cz = 0;
        for (let k = 0; k < 3; k++) { cx += d.p[t * 9 + k * 3]; cy += d.p[t * 9 + k * 3 + 1]; cz += d.p[t * 9 + k * 3 + 2]; }
        const rgb = colorOf(BODY2.mats[d.m[t]], cy / 3 + pv[1], cx / 3 + pv[0], cz / 3 + pv[2]);
        for (let k = 0; k < 3; k++) {
          const o = t * 3 + k;
          pos[o * 3] = d.p[o * 3] * girth; pos[o * 3 + 1] = d.p[o * 3 + 1]; pos[o * 3 + 2] = d.p[o * 3 + 2] * girth;
          col[o * 4] = rgb[0]; col[o * 4 + 1] = rgb[1]; col[o * 4 + 2] = rgb[2]; col[o * 4 + 3] = 1;
          idx[o] = o;
        }
      }
      const m = new B.Mesh(name, scene);
      const vd = new B.VertexData(); vd.positions = pos; vd.indices = idx; vd.colors = col;
      const nrm = []; B.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm;
      vd.applyToMesh(m);
      m.parent = parent; m.material = vcMat;
      return m;
    }
    const rel2 = (a, b) => { const A = BODY2.pivots[a], Bp = b ? BODY2.pivots[b] : [0, 0, 0]; return new B.Vector3(A[0] - Bp[0], A[1] - Bp[1], A[2] - Bp[2]); };
    const darker = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
    function make2(opts) {
      const u = uniformOf(opts.team, opts.home);
      const p = opts.player || null;
      const { s, g } = buildOf(p);
      const f = faceOf(p);
      const root = new B.TransformNode("person", scene);
      root.scaling.setAll(s);
      const add = m => { addShadow && addShadow(m); return m; };
      const C = { body: hexRGB(u.body), pants: hexRGB(u.pants), under: hexRGB(u.under), sock: hexRGB(u.sock), shoe: [0.07, 0.07, 0.07], skin: hexRGB(SKIN), belt: hexRGB(u.belt), line: hexRGB(u.lines), line2: hexRGB(u.lines2 || u.lines), hair: hexRGB(f.hair === 2 ? "#3a2c22" : HAIR_COL[f.hair]), eye: [0.05, 0.04, 0.04], beard: [0.13, 0.1, 0.08] };
      const gw = 1 + 0.16 * g, gl = 1 + 0.12 * g;
      const node = (name, parent, pos) => { const t = new B.TransformNode(name, scene); t.parent = parent; t.position.copyFrom(pos); return t; };
      const pantsCol = (m, y) => m === "Eyes" ? C.shoe : m === "Pants" ? (y > 0.93 ? C.belt : y < 0.24 ? C.sock : C.pants) : m === "Shirt" ? C.body : m === "Hair" ? C.hair : C.skin;
      const hips = node("hips", root, rel2("hips"));
      if (BODY2.pieces.hips) add(piece2("hips", hips, pantsCol, gw));
      const legs = [];
      for (const sfx of ["L", "R"]) {
        const thigh = node("th", hips, rel2("thigh" + sfx, "hips")); thigh.position.x *= gw;
        add(piece2("thigh" + sfx, thigh, pantsCol, gl));
        const knee = node("kn", thigh, rel2("knee" + sfx, "thigh" + sfx));
        add(piece2("knee" + sfx, knee, pantsCol, gl));
        legs.push({ thigh, knee });
      }
      const spine = node("sp", hips, rel2("spine", "hips"));
      add(piece2("spine", spine, (m, y) => m === "Shirt" ? C.body : m === "Pants" ? (y > 0.93 ? C.belt : C.pants) : C.skin, gw));
      const head = node("hd", spine, rel2("head", "spine"));
      // 顔：ひげは肌の一部を塗る
      const beardCol = (y, x, z) => {
        if (!f.beard || z < 0.06) return null;
        if (f.beard === 1 && y < 1.62) return darker(C.skin, 0.82);
        if (f.beard >= 2 && y < 1.57 && Math.abs(x) < 0.045) return C.beard;
        if (f.beard === 3 && y > 1.6 && y < 1.62 && Math.abs(x) < 0.04 && z > 0.12) return C.beard;
        return null;
      };
      add(piece2("head", head, (m, y, x, z) => m === "Eyes" ? C.eye : m === "Hair" ? C.hair : (beardCol(y, x, z) || C.skin), 1));
      const H0 = BODY2.pivots.head[1], Z0 = BODY2.pivots.head[2];
      // まゆ（顔つき：ふつう・つり目・たれ目・太まゆ）
      for (const sx of [-1, 1]) {
        const br = B.MeshBuilder.CreateBox("brow", { width: 0.034, height: f.face === 3 ? 0.011 : 0.006, depth: 0.01 }, scene);
        br.parent = head; br.position.set(sx * 0.041, 1.692 - H0, 0.146 - Z0);
        br.rotation.z = sx * (f.face === 1 ? -0.3 : f.face === 2 ? 0.3 : 0.05);
        br.material = mat("#2a1c12");
      }
      // 帽子・ヘルメット
      const capM = mat(u.cap);
      if (!opts.catcherGear) {
        const cap = add(B.MeshBuilder.CreateSphere("cap", { diameterX: 0.24, diameterY: 0.24, diameterZ: 0.26, segments: 12, slice: 0.5 }, scene));
        cap.parent = head; cap.position.set(0, 1.705 - H0, 0.0); cap.material = capM;
        const brim = add(B.MeshBuilder.CreateCylinder("brim", { diameter: 0.2, height: 0.012, tessellation: 14 }, scene));
        brim.parent = head; brim.position.set(0, 1.712 - H0, 0.12); brim.scaling.z = 0.75; brim.rotation.x = 0.12; brim.material = mat(u.capBill);
      } else {
        const helm = add(B.MeshBuilder.CreateSphere("helm", { diameterX: 0.26, diameterY: 0.26, diameterZ: 0.28, segments: 12, slice: 0.5 }, scene));
        helm.parent = head; helm.position.set(0, 1.69 - H0, -0.005); helm.material = capM;
        const mask = B.MeshBuilder.CreateBox("mask", { width: 0.2, height: 0.22, depth: 0.03 }, scene);
        mask.parent = head; mask.position.set(0, 1.63 - H0, 0.2 - Z0); mask.material = mat("#2a2a2a", { emissive: "#050505" }); mask.visibility = 0.85;
        const cp = add(B.MeshBuilder.CreateBox("chestP", { width: 0.34 * gw, height: 0.42, depth: 0.05 }, scene));
        cp.parent = spine; cp.position.set(0, 0.26, 0.13 * gw); cp.material = mat("#1b1f2a");
      }
      // 腕
      const arms = [];
      for (const sfx of ["L", "R"]) {
        const sh = node("sh", spine, rel2("sh" + sfx, "spine")); sh.position.x *= gw;
        add(piece2("sh" + sfx, sh, (m, y) => m !== "Shirt" ? C.skin : y > 1.16 ? C.body : C.under, gl));
        // 袖のライン（2本）
        [u.lines, u.lines2 || u.lines].forEach((lc, i) => {
          const ring = add(B.MeshBuilder.CreateCylinder("ln", { diameter: 0.105 * gl, height: 0.014, tessellation: 12 }, scene));
          ring.parent = sh; ring.position.set(0, 1.205 - i * 0.024 - BODY2.pivots["sh" + sfx][1], 0); ring.material = mat(lc);
        });
        const el = node("el", sh, rel2("el" + sfx, "sh" + sfx));
        add(piece2("el" + sfx, el, m => m === "Shirt" ? C.under : C.skin, gl));
        const hand = node("hand", el, rel2("hand" + sfx, "el" + sfx));
        // 握りこぶし：指を縮めて厚みを出す（手首を支点）
        const hm2 = add(piece2("hand" + sfx, hand, m => m === "Shirt" ? C.under : C.skin, 1));
        hm2.scaling.set(1.12, 0.58, 1.25);
        arms.push({ sh, el, hand });
      }
      if (opts.glove) {
        const gv = add(B.MeshBuilder.CreateSphere("g", { diameterX: 0.15, diameterY: 0.19, diameterZ: 0.08, segments: 8 }, scene));
        // 左投げは右手にグラブ
        gv.parent = arms[opts.player && opts.player.throws === "左" ? 1 : 0].hand; gv.position.set(0, -0.07, 0.03); gv.material = mat(opts.catcherGear ? "#3a2614" : "#8a5426");
      }
      // 背中の名前と背番号、胸の球団名
      if (p) {
        const backKey = `${opts.team && opts.team.key}-${opts.home ? 1 : 0}-${p.id}`;
        const back = textDecal("b" + backKey, 256, 256, (c, w, h) => {
          c.textAlign = "center"; c.textBaseline = "middle";
          c.font = "bold 34px Arial Black, Arial, sans-serif"; outlined(c, p.en || "", w / 2, 34, u.text, u.textEdge, 5);
          c.font = "bold 150px Arial Black, Arial, sans-serif"; outlined(c, String(p.no || ""), w / 2, 150, u.text, u.textEdge, 9);
        });
        const bp = B.MeshBuilder.CreatePlane("back", { width: 0.27 * gw, height: 0.27 }, scene);
        bp.parent = spine; bp.position.set(0, 0.27, -0.112 * gw); bp.material = back;
        const front = textDecal("f" + backKey, 256, 128, (c, w, h) => {
          c.textAlign = "center"; c.textBaseline = "middle";
          const txt = u.chest; c.font = `italic bold ${txt.length > 6 ? 40 : 54}px Georgia, serif`;
          outlined(c, txt, w / 2, 46, u.text, u.textEdge, 6);
          if (u.chestNo) { c.font = "bold 36px Arial Black, Arial, sans-serif"; outlined(c, String(p.no || ""), w * 0.3, 102, u.text, u.textEdge, 4); }
        });
        const fp = B.MeshBuilder.CreatePlane("front", { width: 0.28 * gw, height: 0.14 }, scene);
        fp.parent = spine; fp.position.set(0, 0.31, 0.122 * gw); fp.rotation.y = Math.PI; fp.material = front;
      }
      const hipY = hips.position.y;
      return { root, hips, spine, head, legs, arms, name: p ? p.name : "", pid: p ? p.id : null, build: { s, g }, hipY, hipX: Math.abs(legs[0].thigh.position.x), legK: hipY / 0.95 };
    }
    // ---- 骨入りの体（Quaternius Male_LongSleeve の FBX から）：関節で表面が伸び縮みするので継ぎ目が出ない ----
    const BODY3 = root.PLAYER_BODY3;
    const ARMNODE = /^(sh|el|hand|mid|fing|thA|thB)[LR]$/, HANDNODE = /^(hand|mid|fing|thA|thB)[LR]$/;
    let skelN = 0;
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    function make3(opts) {
      const u = uniformOf(opts.team, opts.home);
      const p = opts.player || null;
      const { s, g } = buildOf(p);
      const f = faceOf(p);
      const root = new B.TransformNode("person", scene);
      root.scaling.setAll(s);
      const add = m => { addShadow && addShadow(m); return m; };
      const C = { body: hexRGB(u.body), pants: hexRGB(u.pants), under: hexRGB(u.under), sock: hexRGB(u.sock), shoe: [0.93, 0.93, 0.91], skin: hexRGB(SKIN), belt: hexRGB(u.belt), hair: hexRGB(f.hair === 2 ? "#3a2c22" : HAIR_COL[f.hair]), eye: [0.05, 0.04, 0.04], beard: [0.13, 0.1, 0.08], bglove: [0.08, 0.08, 0.09] };
      const batter = !!opts.batter;   // 打者・走者：ヘルメットと打撃用手袋
      const gw = 1 + 0.16 * g, gl = 1 + 0.12 * g;
      const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
      // 体格：胴は gw、脚は gl、頭はそのまま（なめらかにつなぐ）
      const kOf = y => (gl + (gw - gl) * sm(0.6, 0.85, y)) * (1 - sm(1.45, 1.58, y)) + sm(1.45, 1.58, y);
      const girth = (x, y, z) => { const k = kOf(y); return [x * k, y, (z - 0.02) * k + 0.02]; };
      // ---- ファミスタ風の2〜3頭身：脚と胴を縮め、頭と腕は骨の拡大縮小で ----
      const PV = {}; for (const nd of BODY3.nodes) PV[nd.n] = nd.p;
      const hJ = PV.thighL[1];
      const TY = y => y < hJ ? y * CHIBI.leg : hJ * CHIBI.leg + (y - hJ) * CHIBI.torso;
      const groupOf = n => /^(thigh|knee|foot)/.test(n) ? "leg" : n === "head" ? "head" : /^(sh|el|hand|mid|fing|thA|thB)[LR]$/.test(n) ? "arm" + n.slice(-1) : "torso";
      const chibiN = (n, q) => {
        if (!CHIBI.on) return q;
        const gname = groupOf(n);
        if (gname === "leg") return [q[0], q[1] * CHIBI.leg, q[2]];
        if (gname === "torso") return [q[0], TY(q[1]), q[2]];
        const pv = gname === "head" ? PV.head : PV["sh" + gname.slice(-1)];
        return [q[0], q[1] + TY(pv[1]) - pv[1], q[2]];
      };
      // 頂点：骨の重みで各グループの変形を混ぜる（つなぎ目がなめらか）
      const chibiV = v => {
        const q = [BODY3.v[v * 3], BODY3.v[v * 3 + 1], BODY3.v[v * 3 + 2]];
        if (!CHIBI.on) return q;
        const o = [0, 0, 0];
        for (let j = 0; j < 4; j++) { const w = BODY3.jw[v * 4 + j]; if (!w) continue; const r = chibiN(BODY3.nodes[BODY3.ji[v * 4 + j]].n, q); o[0] += r[0] * w; o[1] += r[1] * w; o[2] += r[2] * w; }
        return o;
      };
      // 骨（変換ノード）：基準姿勢では回転なし。位置だけ持つ
      const N = {}, MP = {};
      const bonesList = [];
      const skel = new B.Skeleton("sk", "sk" + (skelN++), scene);
      for (const nd of BODY3.nodes) {
        const cp = chibiN(nd.n, nd.p), wp = girth(cp[0], cp[1], cp[2]);
        MP[nd.n] = wp;
        const pp = nd.parent ? MP[nd.parent] : [0, 0, 0];
        const t = new B.TransformNode(nd.n, scene);
        t.parent = nd.parent ? N[nd.parent] : root;
        t.position.set(wp[0] - pp[0], wp[1] - pp[1], wp[2] - pp[2]);
        N[nd.n] = t;
        const local = B.Matrix.Translation(t.position.x, t.position.y, t.position.z);
        const bone = new B.Bone(nd.n, skel, nd.parent ? bonesList[BODY3.nodes.findIndex(q => q.n === nd.parent)] : null, local, null, local);
        bone.linkTransformNode(t);
        bonesList.push(bone);
      }
      root.onDisposeObservable.add(() => skel.dispose());
      if (CHIBI.on) { N.head.scaling.setAll(CHIBI.head); N.shL.scaling.setAll(CHIBI.arm); N.shR.scaling.setAll(CHIBI.arm); }
      // 面ごとの色（基準姿勢での位置で塗り分け）
      const V = BODY3.v, T = BODY3.t, JI = BODY3.ji, JW = BODY3.jw;
      const nodeName = i => BODY3.nodes[i].n;
      const beardCol = (y, x, z) => {
        if (!f.beard || z < 0.06) return null;
        if (f.beard === 1 && y < 1.62) return darker(C.skin, 0.82);
        if (f.beard >= 2 && y < 1.57 && Math.abs(x) < 0.045) return C.beard;
        if (f.beard === 3 && y > 1.6 && y < 1.62 && Math.abs(x) < 0.04 && z > 0.12) return C.beard;
        return null;
      };
      const colorOf = (m, y, x, z, nn) => {
        if (m === "Eyes") return y < 0.4 ? C.shoe : C.eye;
        if (m === "Hair") return C.hair;
        if (m === "Pants") return y > 0.93 ? C.belt : y < 0.4 ? C.sock : C.pants;   // 膝下は濃い色のストッキング
        if (m === "Shirt") return ARMNODE.test(nn) && y < 1.16 ? C.under : C.body;
        if (batter && HANDNODE.test(nn)) return C.bglove;
        return (y > 1.5 && beardCol(y, x, z)) || C.skin;
      };
      const nt = T.length / 3;
      const pos = new Float32Array(nt * 9), col = new Float32Array(nt * 12), idx = new Uint32Array(nt * 3);
      const mi = new Float32Array(nt * 12), mw = new Float32Array(nt * 12);
      for (let t = 0; t < nt; t++) {
        let cx = 0, cy = 0, cz = 0;
        for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; cx += V[v * 3]; cy += V[v * 3 + 1]; cz += V[v * 3 + 2]; }
        const v0 = T[t * 3];
        const rgb = colorOf(BODY3.mats[BODY3.m[t]], cy / 3, cx / 3, cz / 3, nodeName(JI[v0 * 4]));
        for (let k = 0; k < 3; k++) {
          const o = t * 3 + k, v = T[o];
          const cv = chibiV(v), q = girth(cv[0], cv[1], cv[2]);
          pos[o * 3] = q[0]; pos[o * 3 + 1] = q[1]; pos[o * 3 + 2] = q[2];
          col[o * 4] = rgb[0]; col[o * 4 + 1] = rgb[1]; col[o * 4 + 2] = rgb[2]; col[o * 4 + 3] = 1;
          for (let j = 0; j < 4; j++) { mi[o * 4 + j] = JI[v * 4 + j]; mw[o * 4 + j] = JW[v * 4 + j]; }
          idx[o] = o;
        }
      }
      const body = new B.Mesh("body", scene);
      const vd = new B.VertexData(); vd.positions = pos; vd.indices = idx; vd.colors = col;
      vd.matricesIndices = mi; vd.matricesWeights = mw;
      // なめらかな陰影：元の頂点（共有点）ごとに法線を平均する
      const nrm = new Float32Array(nt * 9), acc = new Float32Array(V.length);
      for (let t = 0; t < nt; t++) {
        const o = t * 9;
        const ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2];
        const bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        for (let k = 0; k < 3; k++) { const v = T[t * 3 + k]; acc[v * 3] += nx; acc[v * 3 + 1] += ny; acc[v * 3 + 2] += nz; }
      }
      const flat = []; B.VertexData.ComputeNormals(pos, idx, flat);
      for (let o = 0; o < nt * 3; o++) {
        const v = T[o]; let x = acc[v * 3], y = acc[v * 3 + 1], z = acc[v * 3 + 2]; const l = Math.hypot(x, y, z) || 1;
        x /= l; y /= l; z /= l;
        // 向きを面の法線にそろえる（左右反転した座標でも裏返らないように）
        if (x * flat[o * 3] + y * flat[o * 3 + 1] + z * flat[o * 3 + 2] < 0) { x = -x; y = -y; z = -z; }
        nrm[o * 3] = x; nrm[o * 3 + 1] = y; nrm[o * 3 + 2] = z;
      }
      vd.normals = nrm;
      vd.applyToMesh(body);
      body.parent = root; body.material = vcMat; body.skeleton = skel; body.numBoneInfluencers = 4;
      body.alwaysSelectAsActiveMesh = true;
      add(body);
      // 細い輪郭線
      body.renderOutline = true; body.outlineColor = OUTLINE; body.outlineWidth = 0.006;
      // 足元の丸いぼかし影
      const blob = B.MeshBuilder.CreateGround("blob", { width: 0.9, height: 0.9 }, scene);
      blob.parent = root; blob.position.y = 0.012; blob.material = blobMat(); blob.isPickable = false;
      // 小物は骨（ノード）に付ける。位置はモデル座標で指定してノードからの相対に直す
      const at = (m, nn, x, y, z) => { const c = chibiN(nn, [x, y, z]), q = girth(c[0], c[1], c[2]), b = MP[nn]; m.parent = N[nn]; m.position.set(q[0] - b[0], q[1] - b[1], q[2] - b[2]); return m; };
      const head = N.head, spine = N.spine, chest = N.chest;
      // まゆ（顔つき：ふつう・つり目・たれ目・太まゆ）
      for (const sx of [-1, 1]) {
        const br = B.MeshBuilder.CreateBox("brow", { width: 0.034, height: f.face === 3 ? 0.011 : 0.006, depth: 0.01 }, scene);
        at(br, "head", sx * BROW.x, BROW.y, BROW.z);
        br.rotation.z = sx * (f.face === 1 ? -0.3 : f.face === 2 ? 0.3 : 0.05);
        br.material = mat("#2a1c12");
      }
      const capM = mat(u.cap);
      if (batter) {
        // つやのあるヘルメット（投手側の耳にフラップ）
        const hm = helmetMat(u.cap);
        const helm = add(B.MeshBuilder.CreateSphere("helm", { diameterX: 0.27, diameterY: 0.27, diameterZ: 0.3, segments: 14, slice: 0.56 }, scene));
        at(helm, "head", 0, CAP.y + 0.012, CAP.z - 0.012); helm.rotation.x = -0.28; helm.material = hm;   // 前は眉の上、後ろは首まで
        helm.renderOutline = true; helm.outlineColor = OUTLINE; helm.outlineWidth = 0.005;
        const bill = add(B.MeshBuilder.CreateCylinder("hbill", { diameter: 0.17, height: 0.01, tessellation: 14, arc: 0.5 }, scene));
        at(bill, "head", 0, CAP.y + 0.012, CAP.z + 0.128); bill.rotation.y = Math.PI / 2 + Math.PI; bill.scaling.x = 0.55; bill.rotation.x = 0.1; bill.material = hm;
        const fx = (opts.player && opts.player.bats === "左") ? -1 : 1;   // 右打者は左耳（-x 側が左）
        const flap = add(B.MeshBuilder.CreateSphere("flap", { diameterX: 0.05, diameterY: 0.1, diameterZ: 0.1, segments: 8 }, scene));
        at(flap, "head", -fx * 0.122, CAP.y - 0.055, CAP.z + 0.005); flap.material = hm;
      } else if (!opts.catcherGear) {
        const cap = add(B.MeshBuilder.CreateSphere("cap", { diameterX: 0.24, diameterY: 0.24, diameterZ: 0.26, segments: 12, slice: 0.5 }, scene));
        at(cap, "head", 0, CAP.y, CAP.z); cap.material = capM; cap.renderOutline = true; cap.outlineColor = OUTLINE; cap.outlineWidth = 0.005;
        const bm = add(B.MeshBuilder.CreateCylinder("brim", { diameter: 0.2, height: 0.012, tessellation: 14 }, scene));
        at(bm, "head", 0, CAP.y + 0.007, CAP.z + 0.12); bm.scaling.z = 0.75; bm.rotation.x = 0.12; bm.material = mat(u.capBill);
      } else {
        const helm = add(B.MeshBuilder.CreateSphere("helm", { diameterX: 0.26, diameterY: 0.26, diameterZ: 0.28, segments: 12, slice: 0.5 }, scene));
        at(helm, "head", 0, CAP.y - 0.015, CAP.z - 0.005); helm.material = capM;
        const mask = B.MeshBuilder.CreateBox("mask", { width: 0.2, height: 0.22, depth: 0.03 }, scene);
        at(mask, "head", 0, CAP.y - 0.075, CAP.z + 0.15); mask.material = mat("#2a2a2a", { emissive: "#050505" }); mask.visibility = 0.85;
        const cp = add(B.MeshBuilder.CreateBox("chestP", { width: 0.34, height: 0.42, depth: 0.05 }, scene));
        at(cp, "chest", 0, 1.22, 0.15); cp.material = mat("#1b1f2a");
      }
      // 袖のライン（2本）：上腕の向きに合わせた輪
      const arms = [];
      for (const sfx of ["L", "R"]) {
        const a = BODY3.nodes.find(q => q.n === "sh" + sfx).p, b = BODY3.nodes.find(q => q.n === "el" + sfx).p;
        const dir = new B.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
        [u.lines, u.lines2 || u.lines].forEach((lc, i) => {
          const y = 1.215 - i * 0.026, t = (y - a[1]) / (b[1] - a[1]);
          const ring = add(B.MeshBuilder.CreateCylinder("ln", { diameter: 0.1 * gl, height: 0.014, tessellation: 12 }, scene));
          at(ring, "sh" + sfx, a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t);
          ring.rotationQuaternion = B.Quaternion.FromUnitVectorsToRef(new B.Vector3(0, 1, 0), dir, new B.Quaternion());
          ring.material = mat(lc);
        });
        arms.push({ sh: N["sh" + sfx], el: N["el" + sfx], hand: N["hand" + sfx], fing: N["fing" + sfx], mid: N["mid" + sfx], thA: N["thA" + sfx], thB: N["thB" + sfx], sfx });
      }
      // パンツの脇のパイピング（太もも・すねの外側に沿う細い線）
      const dark = c => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 < 0.35;
      const pipeM = mat(dark(C.body) ? u.lines : u.under);
      for (const sfx of ["L", "R"]) {
        const side = sfx === "L" ? -1 : 1;
        const outer = y => { let best = null; for (let v = 0; v < V.length / 3; v++) { const vy = V[v * 3 + 1], vx = V[v * 3] * side; if (/^(thigh|knee)/.test(BODY3.nodes[JI[v * 4]].n) && Math.abs(vy - y) < 0.035 && vx > 0.03 && vx < 0.25 && Math.abs(V[v * 3 + 2]) < 0.12 && (!best || vx > best[0] * side)) best = [V[v * 3], vy, V[v * 3 + 2]]; } return best; };
        const seg = (nn, ys) => {
          const pts = ys.map(outer).filter(Boolean).map(q => { const c2 = chibiN(nn, [q[0] + side * 0.012, q[1], q[2]]), g2 = girth(c2[0], c2[1], c2[2]); const b = MP[nn]; return new B.Vector3(g2[0] - b[0], g2[1] - b[1], g2[2] - b[2]); });
          if (pts.length < 2) return;
          const tb = B.MeshBuilder.CreateTube("pipe", { path: pts, radius: 0.007, tessellation: 5 }, scene);
          tb.parent = N[nn]; tb.material = pipeM;
        };
        seg("thigh" + sfx, [0.9, 0.8, 0.7, 0.6, 0.52]);
        seg("knee" + sfx, [0.5, 0.45, 0.41]);
      }
      // 手を握る（指を手のひら側へ曲げる）
      const fist = (arm, k) => {
        const sg = arm.sfx === "L" ? 1 : -1;
        arm.mid.rotation.set(0, 0, sg * FIST.mid * k); arm.fing.rotation.set(0, 0, sg * FIST.fing * k);
        arm.thA.rotation.set(0, 0, sg * FIST.th * k); arm.thB.rotation.set(0, 0, sg * FIST.th * k);
      };
      for (const a of arms) fist(a, 1);
      const gloveArm = opts.player && opts.player.throws === "左" ? 1 : 0;
      let gloveNode = null;
      if (opts.glove) {
        // グラブ：手の大きさの約1.5倍。手のひら（ポケット）＋指4本＋親指＋網。捕手は丸いミット、一塁手は長めのミット
        const sfx = arms[gloveArm].sfx, hp = PV["hand" + sfx], fp = PV["fing" + sfx];
        gloveNode = new B.TransformNode("glove", scene);
        at(gloveNode, "hand" + sfx, (hp[0] + fp[0]) / 2, (hp[1] + fp[1]) / 2 - 0.02, hp[2] + 0.015);
        const gm = mat(opts.catcherGear ? "#5a3418" : "#9a5a24"), dk = mat("#4a2a12");
        const inward = sfx === "L" ? 1 : -1;   // 手のひらの向き（体の内側）
        const part = (name, d, x, y, z, m) => { const e = add(B.MeshBuilder.CreateSphere(name, { diameterX: d[0], diameterY: d[1], diameterZ: d[2], segments: 8 }, scene)); e.parent = gloveNode; e.position.set(x * inward, y, z); e.material = m || gm; e.renderOutline = true; e.outlineColor = OUTLINE; e.outlineWidth = 0.004; return e; };
        if (opts.catcherGear) {
          part("mitt", [0.1, 0.27, 0.27], 0, -0.03, 0.01); part("mittRim", [0.05, 0.29, 0.29], -0.03, -0.03, 0.01, dk);
        } else {
          const first = opts.firstBase, L = first ? 0.31 : 0.27;
          part("pocket", [0.07, L, 0.17], 0, -0.03, 0);
          if (!first) for (let i = 0; i < 4; i++) part("gf", [0.05, 0.1, 0.05], 0, -0.03 - L * 0.42, -0.06 + i * 0.04);
          part("thumb", [0.05, 0.13, 0.05], 0, -0.02, 0.1);
          part("web", [0.03, 0.08, 0.07], 0.01, -0.1, 0.07, dk);
        }
        fist(arms[gloveArm], 0.3);
      }
      // 背中の名前と背番号、胸の球団名
      if (p) {
        const backKey = `${opts.team && opts.team.key}-${opts.home ? 1 : 0}-${p.id}`;
        const back = textDecal("b" + backKey, 256, 256, (c, w, h) => {
          c.textAlign = "center"; c.textBaseline = "middle";
          c.font = "bold 34px Arial Black, Arial, sans-serif"; outlined(c, p.en || "", w / 2, 34, u.text, u.textEdge, 5);
          c.font = "bold 150px Arial Black, Arial, sans-serif"; outlined(c, String(p.no || ""), w / 2, 150, u.text, u.textEdge, 9);
        });
        const bp = B.MeshBuilder.CreatePlane("back", { width: 0.27 * gw, height: 0.27 }, scene);
        at(bp, "chest", 0, DECAL.backY, DECAL.backZ); bp.material = back;
        const front = textDecal("f" + backKey, 256, 128, (c, w, h) => {
          c.textAlign = "center"; c.textBaseline = "middle";
          const txt = u.chest; c.font = `italic bold ${txt.length > 6 ? 40 : 54}px Georgia, serif`;
          outlined(c, txt, w / 2, 46, u.text, u.textEdge, 6);
          if (u.chestNo) { c.font = "bold 36px Arial Black, Arial, sans-serif"; outlined(c, String(p.no || ""), w * 0.3, 102, u.text, u.textEdge, 4); }
        });
        const fp = B.MeshBuilder.CreatePlane("front", { width: 0.28 * gw, height: 0.14 }, scene);
        at(fp, "chest", 0, DECAL.frontY, DECAL.frontZ); fp.rotation.y = Math.PI; fp.material = front;
      }
      const hips = N.hips, hipY = hips.position.y;
      const legs = ["L", "R"].map(sfx => ({ thigh: N["thigh" + sfx], knee: N["knee" + sfx], foot: N["foot" + sfx] }));
      const shY = MP.shR[1];
      return { root, blob, hips, spine, chest, head, legs, arms, gloveArm: opts.glove ? gloveArm : -1, throwArm: gloveArm === 0 ? 1 : 0, lefty: gloveArm === 1, fist: (i, k) => fist(arms[i], k), bodyK: { y: shY / 1.434, a: CHIBI.on ? CHIBI.arm : 1 }, name: p ? p.name : "", en: p ? p.en || "" : "", pid: p ? p.id : null, build: { s, g }, hipY, hipX: Math.abs(legs[0].thigh.position.x), legK: hipY / 0.95 };
    }
    // ファミスタ風の体型（on=false で実際の比率）
    const CHIBI = { on: true, leg: 0.6, torso: 0.78, head: 1.75, arm: 0.8 };
    const OUTLINE = new B.Color3(0.06, 0.06, 0.07);
    let _blobMat = null;
    function blobMat() {
      if (_blobMat) return _blobMat;
      const t = new B.DynamicTexture("blobT", { width: 64, height: 64 }, scene, false);
      const c = t.getContext(); const gr = c.createRadialGradient(32, 32, 2, 32, 32, 31);
      gr.addColorStop(0, "rgba(0,0,0,0.55)"); gr.addColorStop(0.6, "rgba(0,0,0,0.3)"); gr.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = gr; c.fillRect(0, 0, 64, 64); t.update(); t.hasAlpha = true;
      const m = new B.StandardMaterial("blobM", scene); m.diffuseTexture = t; m.useAlphaFromDiffuseTexture = true; m.disableLighting = true; m.emissiveColor = new B.Color3(0, 0, 0); m.zOffset = -2;
      return (_blobMat = m);
    }
    const helmetMats = {};
    function helmetMat(hex) {
      if (helmetMats[hex]) return helmetMats[hex];
      const m = new B.StandardMaterial("helmM" + hex, scene); m.diffuseColor = B.Color3.FromHexString(hex);
      m.specularColor = new B.Color3(0.3, 0.3, 0.3); m.specularPower = 64;
      return (helmetMats[hex] = m);
    }
    const BROW = { x: 0.036, y: 1.7, z: 0.148 }, CAP = { y: 1.7, z: 0.035 }, FIST = { mid: 0.5, fing: 1.5, th: 0.6 };
    const DECAL = { backY: 1.2, backZ: -0.115, frontY: 1.25, frontZ: 0.165 };
    return { make: o => (BODY3 ? make3(o) : BODY2 ? make2(o) : make(o)), uniformOf };
  }

  root.PlayerModel = { create, uniformOf, faceOf, setFace, FACE_NAMES, HAIR_NAMES, BEARD_NAMES, UNIFORMS };
})(window);
