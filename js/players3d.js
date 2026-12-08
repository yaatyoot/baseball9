/* 選手の3Dモデル：2013年ごろのスマホ野球ゲームらしい、少しデフォルメした体。
   頭は大きめ、肩幅と胸板はしっかり、手足はやや太め。身長・体重で体格を変える。
   骨組み（hips・spine・head・legs・arms）は view3d.js のアニメーションと共通。 */
(function (root) {
  "use strict";

  // 球団ごとのユニフォーム（実際の配色に近づける。ロゴは使わない）
  const UNIFORMS = {
    hawks: {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#f5c400", text: "#111111", textEdge: "#f5c400", cap: "#151515", capBill: "#151515", under: "#151515", sock: "#151515", belt: "#151515", chest: "HAWKS", chestNo: false },
      away: { body: "#18191c", pants: "#18191c", lines: "#f5c400", text: "#ffffff", textEdge: "#f5c400", cap: "#151515", capBill: "#151515", under: "#151515", sock: "#151515", belt: "#151515", chest: "HAWKS", chestNo: true },
    },
    buffaloes: {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#0d1c3d", lines2: "#c9a227", text: "#0d1c3d", textEdge: "#c9a227", cap: "#0d1c3d", capBill: "#0d1c3d", under: "#0d1c3d", sock: "#0d1c3d", belt: "#0d1c3d", chest: "BUFFALOES", chestNo: false },
      away: { body: "#0f1d3e", pants: "#7d8ea3", lines: "#0d1c3d", lines2: "#c9a227", text: "#ffffff", textEdge: "#c9a227", cap: "#0d1c3d", capBill: "#0d1c3d", under: "#0d1c3d", sock: "#0d1c3d", belt: "#0d1c3d", chest: "ORIX", chestNo: false },
    },
  };
  const DEFAULT_UNI = { home: UNIFORMS.hawks.home, away: { ...UNIFORMS.hawks.away } };
  function uniformOf(team, home) {
    const u = UNIFORMS[team && team.key] || DEFAULT_UNI;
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

    // ---- 選手を1人作る ----
    // opts: { team, home, player, glove, catcherGear }
    function make(opts) {
      const u = uniformOf(opts.team, opts.home);
      const p = opts.player || null;
      const { s, g } = buildOf(p);
      const f = faceOf(p);
      const root = new B.TransformNode("person", scene);
      root.scaling.setAll(s);
      const hips = new B.TransformNode("hips", scene); hips.parent = root; hips.position.y = 0.95;
      const part = (mesh, parent, pos, m) => { mesh.parent = parent; if (pos) mesh.position.set(pos[0], pos[1], pos[2]); mesh.material = m; addShadow && addShadow(mesh); return mesh; };
      const E = (name, dx, dy, dz) => B.MeshBuilder.CreateSphere(name, { diameterX: dx, diameterY: dy, diameterZ: dz, segments: 12 }, scene);
      const body = clothMat(u.body), pants = clothMat(u.pants);
      const skin = mat(SKIN), shoe = mat("#121212"), sole = mat("#e8e8e8");
      // 腰（パンツ）とベルト
      part(E("pelvis", 0.42 + 0.08 * g, 0.28, 0.28 + 0.06 * g), hips, [0, -0.02, 0], pants);
      const belt = part(B.MeshBuilder.CreateTorus("belt", { diameter: 0.4 + 0.08 * g, thickness: 0.045, tessellation: 20 }, scene), hips, [0, 0.09, 0], mat(u.belt));
      belt.scaling.z = (0.28 + 0.06 * g) / (0.42 + 0.08 * g) * 1.05;
      // 脚
      const legs = [];
      for (const sx of [-1, 1]) {
        const thigh = new B.TransformNode("th", scene); thigh.parent = hips; thigh.position.set(sx * (0.12 + 0.02 * g), -0.04, 0);
        part(B.MeshBuilder.CreateCapsule("t", { radius: 0.1 + 0.02 * g, height: 0.52 }, scene), thigh, [0, -0.23, 0], pants);
        const knee = new B.TransformNode("kn", scene); knee.parent = thigh; knee.position.y = -0.46;
        part(B.MeshBuilder.CreateCapsule("s", { radius: 0.078 + 0.012 * g, height: 0.44 }, scene), knee, [0, -0.2, 0], pants);
        part(B.MeshBuilder.CreateCylinder("sock", { diameter: 0.13 + 0.02 * g, height: 0.06 }, scene), knee, [0, -0.42, 0], mat(u.sock));
        const sh = part(B.MeshBuilder.CreateBox("f", { width: 0.13, height: 0.08, depth: 0.3 }, scene), knee, [0, -0.47, 0.05], shoe);
        part(B.MeshBuilder.CreateBox("sole", { width: 0.135, height: 0.025, depth: 0.31 }, scene), knee, [0, -0.505, 0.05], sole);
        legs.push({ thigh, knee });
      }
      // 胴（胸板・腹）
      const spine = new B.TransformNode("sp", scene); spine.parent = hips; spine.position.y = 0.06;
      const chestW = 0.52 + 0.1 * g, chestD = 0.32 + 0.08 * g;
      part(E("chest", chestW, 0.52, chestD), spine, [0, 0.36, 0], body);
      part(E("belly", 0.44 + 0.12 * g, 0.38, 0.29 + 0.1 * g), spine, [0, 0.12, 0.005], body);
      // 首と頭（大きめ）
      part(B.MeshBuilder.CreateCylinder("neck", { diameter: 0.14 + 0.03 * g, height: 0.14 }, scene), spine, [0, 0.64, 0], skin);
      const head = new B.TransformNode("hd", scene); head.parent = spine; head.position.y = 0.84;
      const hd = part(B.MeshBuilder.CreateSphere("h", { diameterX: 0.33, diameterY: 0.36, diameterZ: 0.34, segments: 16 }, scene), head, [0, 0, 0], faceMat(f));
      hd.rotation.y = 0;
      part(B.MeshBuilder.CreateSphere("nose", { diameter: 0.045, segments: 6 }, scene), head, [0, -0.01, 0.165], skin);
      for (const sx of [-1, 1]) part(B.MeshBuilder.CreateSphere("ear", { diameterX: 0.03, diameterY: 0.07, diameterZ: 0.05, segments: 6 }, scene), head, [sx * 0.165, 0, 0], skin);
      // 帽子
      const capM = mat(u.cap);
      if (!opts.catcherGear) {
        part(B.MeshBuilder.CreateSphere("cap", { diameterX: 0.35, diameterY: 0.33, diameterZ: 0.36, segments: 14, slice: 0.5 }, scene), head, [0, 0.05, -0.005], capM);
        const brim = part(B.MeshBuilder.CreateCylinder("brim", { diameter: 0.26, height: 0.016, tessellation: 16 }, scene), head, [0, 0.055, 0.17], mat(u.capBill));
        brim.scaling.z = 0.75; brim.rotation.x = 0.12;
      } else {
        // 捕手：ヘルメットとマスク
        part(B.MeshBuilder.CreateSphere("helm", { diameterX: 0.33, diameterY: 0.32, diameterZ: 0.34, segments: 14, slice: 0.5 }, scene), head, [0, 0.03, -0.01], capM);
        const mask = part(B.MeshBuilder.CreateBox("mask", { width: 0.24, height: 0.26, depth: 0.04 }, scene), head, [0, -0.02, 0.17], mat("#222222"));
        mask.material = mat("#2a2a2a", { emissive: "#050505" });
        part(B.MeshBuilder.CreateBox("chestP", { width: chestW * 0.9, height: 0.5, depth: 0.05 }, scene), spine, [0, 0.3, chestD / 2 + 0.02], mat("#1b1f2a"));
      }
      // 腕（太め）
      const arms = [];
      for (const sx of [-1, 1]) {
        const sh = new B.TransformNode("sh", scene); sh.parent = spine; sh.position.set(sx * (0.28 + 0.05 * g), 0.53, 0);
        part(B.MeshBuilder.CreateSphere("delt", { diameter: 0.17 + 0.03 * g, segments: 10 }, scene), sh, [0, -0.02, 0], body);
        part(B.MeshBuilder.CreateCapsule("u", { radius: 0.072 + 0.016 * g, height: 0.34 }, scene), sh, [0, -0.15, 0], body);
        // 袖のライン（2本）
        const lc = [u.lines, u.lines2 || u.lines];
        for (let i = 0; i < 2; i++) {
          const ring = part(B.MeshBuilder.CreateCylinder("ln", { diameter: 2 * (0.072 + 0.016 * g) + 0.012, height: 0.018, tessellation: 14 }, scene), sh, [0, -0.2 - i * 0.03, 0], mat(lc[i]));
        }
        const el = new B.TransformNode("el", scene); el.parent = sh; el.position.y = -0.3;
        part(B.MeshBuilder.CreateCapsule("a", { radius: 0.06 + 0.012 * g, height: 0.32 }, scene), el, [0, -0.14, 0], mat(u.under));
        const hand = new B.TransformNode("hand", scene); hand.parent = el; hand.position.y = -0.3;
        part(B.MeshBuilder.CreateSphere("hd", { diameterX: 0.09, diameterY: 0.11, diameterZ: 0.07, segments: 8 }, scene), hand, [0, 0, 0], skin);
        arms.push({ sh, el, hand });
      }
      if (opts.glove) {
        const gl = part(B.MeshBuilder.CreateSphere("g", { diameterX: 0.22, diameterY: 0.25, diameterZ: 0.11, segments: 10 }, scene), arms[0].hand, [0, -0.06, 0.03], mat(opts.catcherGear ? "#3a2614" : "#8a5426"));
      }
      // 背中の名前と背番号、胸の球団名
      if (p) {
        const backKey = `${opts.team && opts.team.key}-${opts.home ? 1 : 0}-${p.id}`;
        const back = textDecal("b" + backKey, 256, 256, (c, w, h) => {
          c.textAlign = "center"; c.textBaseline = "middle";
          c.font = "bold 34px Arial Black, Arial, sans-serif"; outlined(c, p.en || "", w / 2, 34, u.text, u.textEdge, 5);
          c.font = "bold 150px Arial Black, Arial, sans-serif"; outlined(c, String(p.no || ""), w / 2, 150, u.text, u.textEdge, 9);
        });
        const bp = part(B.MeshBuilder.CreatePlane("back", { width: chestW * 0.82, height: chestW * 0.82 }, scene), spine, [0, 0.33, -(chestD / 2) - 0.006], back);
        bp.scaling.y = 1.05;
        const front = textDecal("f" + backKey, 256, 128, (c, w, h) => {
          c.textAlign = "center"; c.textBaseline = "middle";
          const txt = u.chest; c.font = `italic bold ${txt.length > 6 ? 40 : 54}px Georgia, serif`;
          outlined(c, txt, w / 2, 46, u.text, u.textEdge, 6);
          if (u.chestNo) { c.font = "bold 36px Arial Black, Arial, sans-serif"; outlined(c, String(p.no || ""), w * 0.3, 102, u.text, u.textEdge, 4); }
        });
        const fp = part(B.MeshBuilder.CreatePlane("front", { width: chestW * 0.86, height: chestW * 0.43 }, scene), spine, [0, 0.4, chestD / 2 + 0.006], front);
        fp.rotation.y = Math.PI;
      }
      return { root, hips, spine, head, legs, arms, name: p ? p.name : "", pid: p ? p.id : null, build: { s, g } };
    }
    return { make };
  }

  root.PlayerModel = { create, uniformOf, faceOf, setFace, FACE_NAMES, HAIR_NAMES, BEARD_NAMES, UNIFORMS };
})(window);
