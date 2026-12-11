/* 球場（グラウンド・スタンド・観客・ベンチ・ビジョン・屋根・照明）。本拠地ごとの広さと造りは PlaySim.PARKS。
   座標：本塁=原点、+z=中堅方向、+x=一塁側、y=上。単位はメートル。 */
(function (root) {
  "use strict";
  const MOUND = 18.44, BASE = 27.43, B45 = BASE / Math.SQRT2; // 19.4
  const GENERIC = { key: "generic", line: 100, gap: 116, center: 122, fenceH: 4.0, dome: false, ledFence: false, vision: [36, 18] };
  const makeFence = pk => (root.PlaySim && root.PlaySim.makeFence) ? root.PlaySim.makeFence(pk) : (a => pk.line + (pk.center - pk.line) * Math.max(0, 1 - Math.abs(a) / (Math.PI / 4)));

  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  // ---------- スタンドの外周（フィールドを囲む線） ----------
  const FOUL_OFF = 13; // ファウルラインからスタンドまで
  function wallPath(fenceDist, pk) {
    const pts = [];
    const back = 16, q2 = { x: 26, z: 7 };
    const a0 = -Math.PI / 2, a1 = Math.atan2(q2.z, q2.x);
    for (let i = 0; i <= 12; i++) { const t = i / 12, a = a0 + (a1 - a0) * t, r = back + (Math.hypot(q2.x, q2.z) - back) * t * t; pts.push({ x: Math.cos(a) * r, z: Math.sin(a) * r }); }
    const n = { x: 1 / Math.SQRT2, z: -1 / Math.SQRT2 };
    const pole = { x: pk.line / Math.SQRT2, z: pk.line / Math.SQRT2 };
    const q1 = { x: pole.x + n.x * FOUL_OFF, z: pole.z + n.z * FOUL_OFF };
    for (let i = 1; i <= 10; i++) { const t = i / 10; pts.push({ x: q2.x + (q1.x - q2.x) * t, z: q2.z + (q1.z - q2.z) * t }); }
    pts.push({ x: pole.x + n.x * 0.2, z: pole.z + n.z * 0.2 });
    for (let i = 0; i <= 60; i++) { const a = Math.PI / 4 - (i / 60) * Math.PI / 2; const d = fenceDist(a); pts.push({ x: Math.sin(a) * d, z: Math.cos(a) * d, fence: true }); }
    const right = pts.slice(0, 24).map(p => ({ x: -p.x, z: p.z }));
    right.reverse();
    const all = pts.concat(right.slice(1));
    all.push(Object.assign({}, all[1])); // 本塁の後ろで継ぎ目が出ないよう少し重ねる
    return all;
  }

  // ---------- グラウンドのテクスチャ（真上から見た絵） ----------
  const G = { x0: -92, z0: -30, size: 184, px: 2048 };
  let RETRO = false;   // ファミスタ風の色（ファミコンのパレットで出る色）
  function drawGround(ctx, G, detail, pk, fenceDist, path) {
    const S = G.px / G.size, DEN = detail || 1;
    const rand = rng(7);
    const turf = pk.turf ? pk.turf === "art" : pk.dome;   // 人工芝（土はマウンドとベース周りだけ）か、天然芝・土の内野
    ctx.save();
    ctx.fillStyle = "#5f9f38"; ctx.fillRect(0, 0, G.px, G.px);
    ctx.setTransform(S, 0, 0, -S, -G.x0 * S, G.px + G.z0 * S);
    const fairPath = () => {
      ctx.beginPath(); ctx.moveTo(0, 0);
      for (let i = 0; i <= 80; i++) { const a = -Math.PI / 4 + (i / 80) * Math.PI / 2; const d = fenceDist(a); ctx.lineTo(Math.sin(a) * d, Math.cos(a) * d); }
      ctx.closePath();
    };
    // 9イニングス2013風：少し黄みのある緑で、縞の明暗をはっきり
    const C1 = RETRO ? "#00b800" : turf ? "#74b042" : "#78b445", C2 = RETRO ? "#00a800" : turf ? "#58973a" : "#5a9a37";
    // 外野とファウルゾーンの縞（中堅方向にのびる縦の縞）
    for (let x = -132, i = 0; x < 132; x += 6, i++) { ctx.fillStyle = i % 2 ? C1 : C2; ctx.fillRect(x, -40, 6, 200); }
    // 内野の縞（塁線に沿った斜め）
    ctx.save();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(30, 30); ctx.lineTo(0, 60); ctx.lineTo(-30, 30); ctx.closePath(); ctx.clip();
    ctx.translate(0, B45); ctx.rotate(Math.PI / 4);
    for (let u = -45, i = 0; u < 45; u += 3.4, i++) { ctx.fillStyle = i % 2 ? C1 : C2; ctx.fillRect(u, -45, 3.4, 90); }
    ctx.restore();
    const grains = (n, cols, bounds, sz, alpha) => {
      const vb = [Math.max(bounds[0], G.x0), Math.min(bounds[1], G.x0 + G.size), Math.max(bounds[2], G.z0), Math.min(bounds[3], G.z0 + G.size)];
      if (vb[0] >= vb[1] || vb[2] >= vb[3]) return;
      n = Math.min(60000, Math.round(n * DEN * ((vb[1] - vb[0]) * (vb[3] - vb[2])) / ((bounds[1] - bounds[0]) * (bounds[3] - bounds[2]))));
      sz = (sz || 0.1) / Math.sqrt(DEN);
      ctx.globalAlpha = alpha;
      for (let i = 0; i < n; i++) {
        const x = vb[0] + rand() * (vb[1] - vb[0]), z = vb[2] + rand() * (vb[3] - vb[2]);
        ctx.fillStyle = cols[(rand() * cols.length) | 0];
        const w = sz * (0.8 + rand() * 1.4);
        ctx.fillRect(x, z, w, w * (turf ? 2.2 : 1));
      }
      ctx.globalAlpha = 1;
    };
    const GRASS_COLS = turf ? ["#2c7333", "#56ad58", "#2f6f2f", "#6abb62", "#245f2a"] : ["#2f6f28", "#5aa84b", "#356f2d", "#64b154"];
    if (!RETRO) grains(42000, GRASS_COLS, [-95, 95, -30, 150], 0.12, 0.07);
    // 人工芝のつなぎ目（4.5m間隔のうっすらした線）
    if (turf) {
      ctx.strokeStyle = "rgba(20,60,25,.18)"; ctx.lineWidth = 0.05;
      for (let x = -90; x < 90; x += 4.5) { ctx.beginPath(); ctx.moveTo(x, -30); ctx.lineTo(x, 150); ctx.stroke(); }
    }
    // グラウンドの縁取り（茶色）：外野フェンス沿いは広く、ファウルゾーンのスタンド沿いは細く
    const BROWN = RETRO ? "#ac7c00" : "#c9a172";
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) { const a = -Math.PI / 4 - 0.03 + (i / 80) * (Math.PI / 2 + 0.06); const d = fenceDist(a) + 2; ctx.lineTo(Math.sin(a) * d, Math.cos(a) * d); }
    for (let i = 80; i >= 0; i--) { const a = -Math.PI / 4 - 0.03 + (i / 80) * (Math.PI / 2 + 0.06); const d = fenceDist(a) - 4.6; ctx.lineTo(Math.sin(a) * d, Math.cos(a) * d); }
    ctx.closePath(); ctx.fillStyle = BROWN; ctx.fill();
    ctx.beginPath(); path.forEach((p, i) => i ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z)); ctx.closePath();
    ctx.lineWidth = 5; ctx.strokeStyle = BROWN; ctx.lineJoin = "round"; ctx.stroke();
    ctx.restore();
    if (!RETRO) grains(9000, ["#b38a5c", "#d8b588", "#a98055"], [-95, 95, 50, 130], 0.12, 0.18);
    // 土：マウンドとベース周り（人工芝の球場）／内野全体（天然芝の球場）
    // 土は明るい砂色の柔らかい塗り
    const dirt = RETRO ? "#c8901c" : "#d6b283";
    const DIRT_COLS = ["#c9a272", "#e2c497", "#d0aa7a", "#dcbb8c"];
    const spots = turf
      ? [[B45, B45, 2.9], [-B45, B45, 2.9], [0, 2 * B45, 2.9], [0, MOUND, 2.74], [0, 0, 3.96]]
      : [[B45, B45, 2.9], [-B45, B45, 2.9], [0, 2 * B45, 3.0], [0, MOUND, 2.75], [0, 0, 4]];
    if (!turf) {
      ctx.save(); ctx.beginPath(); ctx.moveTo(-160, 155.76); ctx.lineTo(0, -4.24); ctx.lineTo(160, 155.76); ctx.closePath(); ctx.clip();
      ctx.beginPath(); ctx.arc(0, MOUND, 29, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = dirt; ctx.fillRect(-40, -10, 80, 70); if (!RETRO) grains(30000, DIRT_COLS, [-36, 36, -6, 50], 0.1, 0.25);
      ctx.restore();
      const g = 1.0;
      ctx.save(); ctx.beginPath(); ctx.moveTo(0, 2.2 * Math.SQRT2 + g); ctx.lineTo(B45 - g * 1.4, B45); ctx.lineTo(0, 2 * B45 - 2.2); ctx.lineTo(-B45 + g * 1.4, B45); ctx.closePath(); ctx.clip();
      ctx.translate(0, B45); ctx.rotate(Math.PI / 4);
      for (let u = -30, i = 0; u < 30; u += 3.4, i++) { ctx.fillStyle = i % 2 ? C1 : C2; ctx.fillRect(u, -30, 3.4, 60); }
      ctx.restore();
      ctx.save(); ctx.lineWidth = 1.3; ctx.strokeStyle = dirt;
      for (const sg of [1, -1]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(sg * B45, B45); ctx.stroke(); }
      ctx.restore();
    }
    for (const [x, z, r] of spots) {
      ctx.save(); ctx.beginPath(); ctx.arc(x, z, r, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = dirt; ctx.fillRect(x - r, z - r, 2 * r, 2 * r);
      if (!RETRO) grains(2200, DIRT_COLS, [x - r, x + r, z - r, z + r], 0.1, 0.25);
      // 踏み跡（少し暗い）
      ctx.globalAlpha = 0.06; ctx.fillStyle = "#8a6440";
      for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(x + (rand() - 0.5) * r, z + (rand() - 0.5) * r, r * 0.25, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
      ctx.restore();
      // 縁のふち（芝との境目を少し暗く）
      ctx.strokeStyle = "rgba(90,70,40,.2)"; ctx.lineWidth = 0.06; ctx.beginPath(); ctx.arc(x, z, r, 0, Math.PI * 2); ctx.stroke();
    }
    // ---- 白線 ----
    // 太めの白線（少しにじませる）
    ctx.strokeStyle = "#f7f7f2"; ctx.lineCap = "butt"; ctx.shadowColor = "rgba(255,255,255,.7)"; ctx.shadowBlur = 3;
    ctx.lineWidth = 0.2;
    for (const s of [1, -1]) { ctx.beginPath(); ctx.moveTo(s * 0.3, 0.3); ctx.lineTo(s * pk.line / Math.SQRT2, pk.line / Math.SQRT2); ctx.stroke(); }
    ctx.lineWidth = 0.13;
    for (const s of [1, -1]) ctx.strokeRect(s > 0 ? 0.33 : -1.55, -0.95, 1.22, 1.83);
    ctx.beginPath(); ctx.moveTo(-0.55, -0.95); ctx.lineTo(-0.55, -3.4); ctx.lineTo(0.55, -3.4); ctx.lineTo(0.55, -0.95); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(B45 * 0.5 + 0.65, B45 * 0.5 - 0.65); ctx.lineTo(B45 + 0.65, B45 - 0.65); ctx.stroke();
    for (const s of [1, -1]) ctx.strokeRect(s * (B45 + 5) - 3, B45 - 6.5, 6, 3);
    ctx.lineWidth = 0.1;
    for (const s of [1, -1]) { ctx.beginPath(); ctx.arc(s * 11, -6.5, 1.2, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  }

  // ---------- 観客席のテクスチャ（1席ずつ人を描く。空席も混ぜる） ----------
  function drawCrowd(c, W, H, cols, rows, fill, colors, seed, seatColor) {
    const r = rng(seed);
    const cw = W / cols, rh = H / rows;
    c.fillStyle = "#1b2230"; c.fillRect(0, 0, W, H);
    const skins = ["#f1c9a5", "#e0ac84", "#c98e66", "#f5d6b8"], hairs = ["#1a1410", "#2b2018", "#3b2c20", "#111", "#5a4636"];
    // 空席はまとまって出る（平日の外野・上段など）
    const blockFill = [];
    for (let b = 0; b < Math.ceil(cols / 6); b++) blockFill.push(Math.min(1, fill + (r() - 0.5) * (1 - fill) * 1.6));
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const px = x * cw, py = y * rh;
        // 段差の影
        c.fillStyle = "#121722"; c.fillRect(px, py + rh * 0.82, cw, rh * 0.18);
        c.fillStyle = seatColor; c.fillRect(px + cw * 0.12, py + rh * 0.38, cw * 0.76, rh * 0.46);
        if (r() < blockFill[Math.floor(x / 6)]) {
          const shirt = colors[(r() * colors.length) | 0];
          c.fillStyle = shirt; c.fillRect(px + cw * 0.16, py + rh * 0.42, cw * 0.68, rh * 0.42);
          c.fillStyle = "rgba(0,0,0,.18)"; c.fillRect(px + cw * 0.16, py + rh * 0.7, cw * 0.68, rh * 0.14);
          c.fillStyle = skins[(r() * skins.length) | 0];
          c.beginPath(); c.arc(px + cw * 0.5 + (r() - 0.5) * cw * 0.12, py + rh * 0.3, cw * 0.2, 0, Math.PI * 2); c.fill();
          if (r() < 0.75) { c.fillStyle = hairs[(r() * hairs.length) | 0]; c.beginPath(); c.arc(px + cw * 0.5, py + rh * 0.24, cw * 0.2, Math.PI, 0); c.fill(); }
          else { c.fillStyle = colors[0]; c.fillRect(px + cw * 0.3, py + rh * 0.12, cw * 0.4, rh * 0.1); } // 帽子
        }
      }
    }
    // 9イニングス2013風：落ち着いた紺寄りの色にして、少しぼかす（縮小して戻す）
    c.fillStyle = "rgba(14,24,48,.32)"; c.fillRect(0, 0, W, H);
    try {
      const tmp = document.createElement("canvas"); tmp.width = W / 2; tmp.height = H / 2;
      const t2 = tmp.getContext("2d"); t2.imageSmoothingEnabled = true; t2.drawImage(c.canvas, 0, 0, W / 2, H / 2);
      c.imageSmoothingEnabled = true; c.clearRect(0, 0, W, H); c.drawImage(tmp, 0, 0, W, H);
    } catch (e) { }
  }

  function build(scene, opts) {
    const B = BABYLON, V = (x, y, z) => new B.Vector3(x, y, z);
    const pk = opts.park || GENERIC;
    RETRO = !!opts.retro;
    const dome = !!pk.dome;
    const night = !dome && !!opts.night;
    const fenceDist = makeFence(pk);
    const FH = pk.fenceH;
    const meshes = [];
    const keep = m => { meshes.push(m); return m; };
    const mat = (name, color, o) => {
      const m = new B.StandardMaterial(name, scene);
      m.diffuseColor = B.Color3.FromHexString(color);
      m.specularColor = new B.Color3(0.03, 0.03, 0.03);
      if (o && o.emissive) m.emissiveColor = B.Color3.FromHexString(o.emissive);
      if (o && o.noLight) m.disableLighting = true;
      if (o && o.alpha != null) m.alpha = o.alpha;
      return m;
    };
    const path = wallPath(fenceDist, pk);
    const P = path.map((p, i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
      let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      let nx = tz, nz = -tx;
      if (nx * p.x + nz * (p.z - 45) < 0) { nx = -nx; nz = -nz; }
      return { x: p.x, z: p.z, nx, nz, fence: p.fence };
    });
    const perim = P.reduce((s, p, i) => i ? s + Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z) : 0, 0);

    // ---- 屋根（ドーム）の高さ：中心からの距離 r の位置 ----
    const DC = { x: 0, z: 55 }, DR = 215, DBASE = 38;
    const roofY = (x, z) => { const r = Math.hypot(x - DC.x, z - DC.z) / DR; return DBASE + (pk.roofH - DBASE) * Math.sqrt(Math.max(0, 1 - r * r)); };

    // ---- 空（屋外のみ）・背景 ----
    scene.clearColor = dome ? new B.Color4(0.08, 0.09, 0.11, 1) : new B.Color4(0, 0, 0, 1);
    if (!dome) {
      const sky = keep(B.MeshBuilder.CreateSphere("sky", { diameter: 1400, segments: 16, sideOrientation: B.Mesh.BACKSIDE }, scene));
      sky.position.z = 60;
      // 空：夜は雲のある紺の空と星、昼は青空と白い雲（手描き風）
      const skyTex = new B.DynamicTexture("skyT", { width: 1024, height: 512 }, scene, false);
      const sctx = skyTex.getContext();
      const grad = sctx.createLinearGradient(0, 0, 0, 512);
      if (night) { grad.addColorStop(0, "#02040c"); grad.addColorStop(0.38, "#0a1430"); grad.addColorStop(0.5, "#1b2b4c"); grad.addColorStop(1, "#05070d"); }
      else { grad.addColorStop(0, "#2f6fc6"); grad.addColorStop(0.4, "#7fb3ea"); grad.addColorStop(0.5, "#d2e6f7"); grad.addColorStop(1, "#7aa0c4"); }
      sctx.fillStyle = grad; sctx.fillRect(0, 0, 1024, 512);
      const sr = rng(91);
      if (night) for (let i = 0; i < 260; i++) { sctx.fillStyle = `rgba(255,255,255,${0.3 + sr() * 0.6})`; sctx.fillRect(sr() * 1024, sr() * 190, 1 + sr() * 1.3, 1 + sr() * 1.3); }
      // 雲：地平線の少し上にもくもくした塊（夜は灰紺、昼は白）
      for (let i = 0; i < 46; i++) {
        const cx = sr() * 1024, cy = 150 + sr() * 95, w = 40 + sr() * 90;
        for (let k = 0; k < 6; k++) {
          const x = cx + (sr() - 0.5) * w, y = cy + (sr() - 0.5) * w * 0.25, r = w * (0.25 + sr() * 0.3);
          const g = sctx.createRadialGradient(x, y, 0, x, y, r);
          if (night) { g.addColorStop(0, "rgba(125,135,155,.6)"); g.addColorStop(0.6, "rgba(75,85,110,.38)"); g.addColorStop(1, "rgba(40,50,75,0)"); }
          else { g.addColorStop(0, "rgba(255,255,255,.85)"); g.addColorStop(0.6, "rgba(240,245,252,.5)"); g.addColorStop(1, "rgba(230,240,250,0)"); }
          sctx.fillStyle = g; sctx.fillRect(x - r, y - r, 2 * r, 2 * r);
        }
      }
      skyTex.update(false); skyTex.wrapU = B.Texture.WRAP_ADDRESSMODE;
      const skyM = new B.StandardMaterial("skyM", scene); skyM.emissiveTexture = skyTex; skyM.disableLighting = true; skyM.backFaceCulling = false;
      sky.material = skyM; sky.infiniteDistance = true;
    }

    // ---- 光 ----
    const hemi = new B.HemisphericLight("hemi", V(0, 1, 0), scene);
    const sun = new B.DirectionalLight("sun", dome ? V(0.12, -1, 0.22) : night ? V(0.25, -1, 0.35) : V(0.45, -0.9, 0.55), scene);
    sun.position = V(-30, 160, -40);
    if (dome) {
      hemi.intensity = 0.78; hemi.diffuse = new B.Color3(1, 0.99, 0.96); hemi.groundColor = new B.Color3(0.36, 0.38, 0.36);
      sun.intensity = 0.85; sun.diffuse = new B.Color3(1, 0.98, 0.94);
    } else {
      hemi.intensity = night ? 0.75 : 0.65;
      hemi.diffuse = night ? new B.Color3(0.95, 0.97, 1.0) : new B.Color3(1, 0.98, 0.94);
      hemi.groundColor = night ? new B.Color3(0.25, 0.27, 0.3) : new B.Color3(0.35, 0.38, 0.33);
      sun.intensity = night ? 0.75 : 1.1;
      sun.diffuse = night ? new B.Color3(0.92, 0.95, 1) : new B.Color3(1, 0.96, 0.88);
    }

    // ---- グラウンド ----
    const gtex = new B.DynamicTexture("groundT", { width: G.px, height: G.px }, scene, true);
    drawGround(gtex.getContext(), G, 1, pk, fenceDist, path);
    gtex.update(true); gtex.anisotropicFilteringLevel = 8;
    const gm = new B.StandardMaterial("groundM", scene);
    gm.diffuseTexture = gtex; gm.specularColor = dome ? new B.Color3(0.04, 0.05, 0.04) : new B.Color3(0, 0, 0);
    const ground = keep(B.MeshBuilder.CreateGround("ground", { width: G.size, height: G.size }, scene));
    ground.position.set(G.x0 + G.size / 2, 0, G.z0 + G.size / 2);
    ground.material = gm; ground.receiveShadows = true;
    {
      const HG = { x0: -7, z0: -6, size: 14, px: 1024 };
      const ht = new B.DynamicTexture("homeT", { width: HG.px, height: HG.px }, scene, true);
      drawGround(ht.getContext(), HG, 60, pk, fenceDist, path);
      ht.update(true); ht.anisotropicFilteringLevel = 8;
      const hm = new B.StandardMaterial("homeM", scene); hm.diffuseTexture = ht; hm.specularColor = new B.Color3(0, 0, 0);
      const hg = keep(B.MeshBuilder.CreateGround("homeG", { width: HG.size, height: HG.size }, scene));
      hg.position.set(HG.x0 + HG.size / 2, 0.004, HG.z0 + HG.size / 2); hg.material = hm; hg.receiveShadows = true;
    }
    const outer = keep(B.MeshBuilder.CreateGround("outer", { width: 700, height: 700 }, scene));
    outer.position.set(0, -0.05, 60); outer.material = mat("outerM", dome ? "#2b2f36" : night ? "#24461f" : "#3a7a32");

    const mound = keep(B.MeshBuilder.CreateCylinder("mound", { diameterTop: 1.6, diameterBottom: 5.5, height: 0.25, tessellation: 40 }, scene));
    mound.position.set(0, 0.0, MOUND); mound.material = mat("moundM", RETRO ? "#6e4a0c" : "#a07c52"); mound.receiveShadows = true;
    const white = mat("whiteM", "#ffffff", { emissive: "#3a3a3a" });
    const plate = keep(new B.Mesh("plate", scene));
    {
      const pts = [[-0.216, 0.216], [0.216, 0.216], [0.216, 0], [0, -0.216], [-0.216, 0]];
      const pos = [0, 0, 0.04];
      pts.forEach(([x, z]) => pos.push(x, 0, z + 0.04));
      const idx = [];
      for (let i = 0; i < 5; i++) idx.push(0, 1 + ((i + 1) % 5), 1 + i);
      const vd = new B.VertexData(); vd.positions = pos; vd.indices = idx;
      const nrm = []; B.VertexData.ComputeNormals(pos, idx, nrm); vd.normals = nrm;
      vd.applyToMesh(plate);
    }
    plate.position.y = 0.02; plate.material = white;
    for (const [x, z] of [[B45, B45], [0, 2 * B45], [-B45, B45]]) {
      const b = keep(B.MeshBuilder.CreateBox("base", { width: 0.38, depth: 0.38, height: 0.07 }, scene));
      b.position.set(x, 0.035, z); b.rotation.y = Math.PI / 4; b.material = white;
    }
    const rubber = keep(B.MeshBuilder.CreateBox("rubber", { width: 0.61, depth: 0.15, height: 0.03 }, scene));
    rubber.position.set(0, 0.25, MOUND); rubber.material = white;

    // ---- スタンド：内野は2層（下段・スイート・上段）、外野も2層。屋根まで壁でふさぐ ----
    // 断面：外向き距離 d と高さ h
    // 屋外の球場（9イニングス2013風）：スタンドを低くして空が見えるように。外野は1層の低い席
    const PIN = { wall: [[0, 0], [0, 1.5]], lower: [[1.2, 2.2], [26, 13]], facade: [[26, 13], [26.6, 18]], upper: [[27.4, 18.5], [46, 30]], top: [[46, 30], [46.5, 33]] };
    const PCF = { wall: [[0, 0], [0, FH]], lower: [[1.2, FH + 0.9], [20, 11]], facade: [[20, 11], [20.3, 12.5]], upper: [[20.3, 12.5], [20.4, 12.6]], top: [[20.4, 12.6], [20.5, 13.2]] };
    // 外野：中堅は低い1層、ポール際に近づくほど内野と同じ2層の高いスタンドへ
    const profOut = p => {
      if (!p.fence) return PIN;
      const a = Math.abs(Math.atan2(p.x, p.z)), t0 = Math.min(1, Math.max(0, (a - 0.3) / 0.38)), t = t0 * t0 * (3 - 2 * t0);
      const o = {};
      for (const k in PCF) o[k] = PCF[k].map((q, i) => [q[0] + (PIN[k][i][0] - q[0]) * t, (k === "wall" ? q[1] : q[1] + (PIN[k][i][1] - q[1]) * t)]);
      o.wall = PCF.wall; o.lower[0] = [1.2, FH + 0.9];
      return o;
    };
    const prof = (fence, p) => !dome ? profOut(p) : fence
      ? { wall: [[0, 0], [0, FH]], lower: [[1.2, FH + 0.9], [27, 15.5]], facade: [[27, 15.5], [27.6, 22]], upper: [[28.4, 22.5], [50, 37]], top: [[50, 37], [50.5, 44]] }
      : { wall: [[0, 0], [0, 1.5]], lower: [[1.2, 2.2], [30, 15]], facade: [[30, 15], [30.6, 22]], upper: [[31.4, 22.5], [57, 38]], top: [[57, 38], [57.5, 44]] };
    const ribbon = (name, key, steps, material, fn) => {
      const paths = [];
      for (let s = 0; s <= steps; s++) {
        const row = [];
        for (const p of P) {
          const pr = prof(p.fence, p)[key];
          const t = s / steps;
          const d = pr[0][0] + (pr[1][0] - pr[0][0]) * t;
          let h = pr[0][1] + (pr[1][1] - pr[0][1]) * t;
          const x = p.x + p.nx * d, z = p.z + p.nz * d;
          if (fn) h = fn(x, z, h, t);
          row.push(V(x, h, z));
        }
        paths.push(row);
      }
      const m = keep(B.MeshBuilder.CreateRibbon(name, { pathArray: paths, sideOrientation: B.Mesh.DOUBLESIDE }, scene));
      m.material = material; return m;
    };
    // 観客
    const fill = opts.fill != null ? opts.fill : 0.9;
    const neutral = ["#f2f2f2", "#1d1d1d", "#5b6470", "#2a3c66", "#c9b99a", "#8a1f24", "#3d6b3a", "#e5e0d0", "#2b2b38", "#ffffff"];
    const hc = opts.homeColor || "#f5c400", ac = opts.awayColor || "#1b3f8f";
    const crowdCols = [hc, hc, hc, hc, ac, ...neutral];
    const mkCrowd = (name, seed, seat, rowsPerTile, uMeters) => {
      const t = new B.DynamicTexture(name, { width: 1024, height: 512 }, scene, true);
      drawCrowd(t.getContext(), 1024, 512, 48, rowsPerTile, fill, crowdCols, seed, seat);
      t.update(true); t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE;
      t.uScale = perim / uMeters; t.anisotropicFilteringLevel = 4;
      const m = new B.StandardMaterial(name + "M", scene); m.diffuseTexture = t; m.specularColor = new B.Color3(0, 0, 0);
      m.emissiveColor = dome ? new B.Color3(0.12, 0.12, 0.12) : new B.Color3(0, 0, 0);
      return m;
    };
    const lowerM = mkCrowd("crowdL", 11, "#1f4c8c", 16, 26);
    lowerM.diffuseTexture.vScale = 2.2;
    const upperM = mkCrowd("crowdU", 23, "#24508f", 16, 26);
    upperM.diffuseTexture.vScale = 1.8;
    // 広告（架空の企業）
    const ADS = [["#0b6b3a", "#ffffff", "BASEBALL 9"], ["#1d3f8f", "#ffd34d", "SUNRISE COLA"], ["#c62828", "#ffffff", "KAZE AIRLINES"], ["#222222", "#4fc3f7", "HOMERUN BANK"], ["#f2a900", "#1a1a1a", "MOMIJI FOODS"], ["#5b2a86", "#ffffff", "STAR MOBILE"], ["#006c7a", "#ffffff", "NAMI ENERGY"], ["#ffffff", "#c62828", "DIAMOND TV"]];
    const adTexture = (name, h, led) => {
      const t = new B.DynamicTexture(name, { width: 2048, height: h }, scene, true);
      const c = t.getContext();
      ADS.forEach((a, i) => {
        c.fillStyle = a[0]; c.fillRect(i * 256, 0, 256, h);
        c.fillStyle = a[1]; c.font = `bold ${Math.round(h * 0.34)}px Helvetica, Arial, sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(a[2], i * 256 + 128, h * 0.54);
        c.fillStyle = "rgba(0,0,0,.28)"; c.fillRect(i * 256 + 254, 0, 2, h);
      });
      if (led) { // LEDの粒
        c.fillStyle = "rgba(0,0,0,.35)";
        for (let x = 0; x < 2048; x += 4) c.fillRect(x, 0, 1, h);
        for (let y = 0; y < h; y += 4) c.fillRect(0, y, 2048, 1);
      }
      t.update(true); t.wrapU = B.Texture.WRAP_ADDRESSMODE;
      return t;
    };
    // 外野フェンス：LEDのリボンビジョン（PayPayドーム）／広告入りのクッション
    const wallTex = dome ? adTexture("wallT", 128, pk.ledFence) : (() => {
      // 屋外：濃い緑紺のクッションに控えめな広告
      const t = new B.DynamicTexture("wallT", { width: 2048, height: 128 }, scene, true), c = t.getContext();
      c.fillStyle = pk.ivy ? "#2e5a22" : pk.wallColor || "#1d3a3c"; c.fillRect(0, 0, 2048, 128);
      // ツタ：濃淡の緑の葉をまばらに
      if (pk.ivy) { const r = rng(5); for (let i = 0; i < 2600; i++) { c.fillStyle = ["#3f7a2c", "#24481b", "#4f8a34", "#1c3a15"][i % 4]; c.fillRect(r() * 2048, r() * 128, 3 + r() * 4, 3 + r() * 4); } }
      ADS.forEach((a, i) => { if (i % 3 || pk.ivy) return; c.globalAlpha = 0.55; c.fillStyle = a[0]; c.fillRect(i * 256 + 30, 30, 196, 60); c.fillStyle = a[1]; c.font = "bold 30px Helvetica, Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(a[2], i * 256 + 128, 62); c.globalAlpha = 1; });
      c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(0, 0, 2048, 8);
      t.update(true); t.wrapU = B.Texture.WRAP_ADDRESSMODE; return t;
    })();
    wallTex.level = 0.75;   // LEDは控えめに
    wallTex.uScale = -perim / 64;
    const wallM = new B.StandardMaterial("wallM", scene);
    wallM.diffuseTexture = wallTex; wallM.specularColor = new B.Color3(0, 0, 0);
    if (pk.ledFence) { wallM.emissiveTexture = wallTex; wallM.diffuseColor = new B.Color3(0.3, 0.3, 0.3); }
    else wallM.emissiveColor = dome ? new B.Color3(0.2, 0.2, 0.2) : night ? new B.Color3(0.35, 0.35, 0.35) : new B.Color3(0.1, 0.1, 0.1);
    // 下段と上段の間の帯：LEDの帯（ファサード）とスイートの窓
    const faceTex = new B.DynamicTexture("faceT", { width: 2048, height: 128 }, scene, true);
    {
      const c = faceTex.getContext();
      c.fillStyle = "#1a1f28"; c.fillRect(0, 0, 2048, 128);
      // 上半分：段のふちの照明（白い点の列）と控えめな広告
      c.fillStyle = "#20283a"; c.fillRect(0, 6, 2048, 50);
      ADS.forEach((a, i) => { if (i % 2) return; c.globalAlpha = 0.45; c.fillStyle = a[0]; c.fillRect(i * 256 + 40, 14, 176, 34); c.fillStyle = a[1]; c.font = "bold 20px Helvetica, Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(a[2], i * 256 + 128, 32); c.globalAlpha = 1; });
      for (let x = 4; x < 2048; x += 16) { const g = c.createRadialGradient(x, 8, 0, x, 8, 7); g.addColorStop(0, "rgba(255,255,250,1)"); g.addColorStop(1, "rgba(255,255,250,0)"); c.fillStyle = g; c.fillRect(x - 7, 1, 14, 14); }
      // 下半分：スイートの窓
      for (let x = 0; x < 2048; x += 32) { c.fillStyle = "#3b4a5c"; c.fillRect(x + 3, 66, 26, 52); c.fillStyle = "rgba(255,220,150,.35)"; c.fillRect(x + 5, 70, 22, 18); }
      faceTex.update(true); faceTex.wrapU = B.Texture.WRAP_ADDRESSMODE; faceTex.uScale = -perim / 70;
    }
    const faceM = new B.StandardMaterial("faceM", scene); faceM.diffuseTexture = faceTex; faceM.emissiveTexture = faceTex; faceM.specularColor = new B.Color3(0, 0, 0);
    faceM.diffuseColor = new B.Color3(0.4, 0.4, 0.4);
    const topM = mat("topM", dome ? "#2a3039" : night ? "#252b36" : "#59626f");
    ribbon("wall", "wall", 1, wallM);
    ribbon("lower", "lower", 1, lowerM);
    ribbon("facade", "facade", 1, faceM);
    ribbon("upper", "upper", 1, upperM);
    // いちばん上：屋根までふさぐ壁（ドーム）
    ribbon("top", "top", 1, topM, dome ? ((x, z, h, t) => t > 0.5 ? roofY(x, z) + 1 : h) : null);
    // 外野フェンス上部の黄色い線
    const topLine = [];
    for (const p of P) if (p.fence) topLine.push(V(p.x - p.nx * 0.05, FH + 0.02, p.z - p.nz * 0.05));
    const tl = keep(B.MeshBuilder.CreateTube("fenceTop", { path: topLine, radius: 0.08, tessellation: 6 }, scene));
    tl.material = mat("ylw", "#ffd000", { emissive: "#6a5800" });
    // ポール
    for (const s of [1, -1]) {
      const pole = keep(B.MeshBuilder.CreateCylinder("pole", { diameter: 0.35, height: 32 }, scene));
      pole.position.set(s * pk.line / Math.SQRT2, 16, pk.line / Math.SQRT2); pole.material = tl.material;
    }
    // 防球ネット（バックネットから両翼のポール際まで、高さ21m。屋外の汎用球場はバックネットのみ）
    {
      const netTex = new B.DynamicTexture("netT", { width: 64, height: 64 }, scene, true);
      const c = netTex.getContext(); c.clearRect(0, 0, 64, 64); c.strokeStyle = "rgba(30,30,30,.55)"; c.lineWidth = 1;
      for (let i = 0; i <= 64; i += 8) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 64); c.stroke(); c.beginPath(); c.moveTo(0, i); c.lineTo(64, i); c.stroke(); }
      netTex.hasAlpha = true; netTex.update(true); netTex.wrapU = netTex.wrapV = B.Texture.WRAP_ADDRESSMODE;
      const nm = new B.StandardMaterial("netM", scene); nm.diffuseTexture = netTex; nm.useAlphaFromDiffuseTexture = true; nm.backFaceCulling = false; nm.specularColor = new B.Color3(0, 0, 0);
      const fullNet = pk.key === "hawks" || pk.team === "hawks";
      const top = [], bot = [];
      for (const p of P) {
        if (p.fence) continue;
        if (!fullNet && Math.abs(p.x) > 14) continue;
        top.push(V(p.x + p.nx * 0.3, fullNet ? 21 : 9, p.z + p.nz * 0.3)); bot.push(V(p.x + p.nx * 0.3, 1.5, p.z + p.nz * 0.3));
      }
      // 左右で分かれているので本塁の後ろでつながるよう並べ替え
      const idx = top.map((v, i) => i).sort((a, b) => Math.atan2(top[a].x, -top[a].z) - Math.atan2(top[b].x, -top[b].z));
      const net = keep(B.MeshBuilder.CreateRibbon("net", { pathArray: [idx.map(i => bot[i]), idx.map(i => top[i])], sideOrientation: B.Mesh.DOUBLESIDE }, scene));
      netTex.uScale = 120; netTex.vScale = fullNet ? 12 : 5;
      net.material = nm;
    }
    // ベンチ（一塁側・三塁側。ファウルライン沿い18〜34m）
    {
      const benchM = mat("benchM", "#0b0e13"), roofM = mat("benchRoofM", "#2d3a4a"), railM = mat("railM", "#c9ccd1");
      for (const s of [1, -1]) {
        const u = 26, w = 16;
        const cx = s * (u / Math.SQRT2 + FOUL_OFF / Math.SQRT2), cz = u / Math.SQRT2 - FOUL_OFF / Math.SQRT2;
        const ry = s > 0 ? -Math.PI / 4 : Math.PI / 4;
        const front = keep(B.MeshBuilder.CreateBox("bench", { width: w, height: 1.9, depth: 0.1 }, scene));
        front.position.set(cx - s * 0.08 / Math.SQRT2, 0.95, cz + 0.08 / Math.SQRT2); front.rotation.y = ry; front.material = benchM;
        const roof = keep(B.MeshBuilder.CreateBox("benchRoof", { width: w + 0.4, height: 0.3, depth: 1.4 }, scene));
        roof.position.set(cx - s * 0.5 / Math.SQRT2, 2.0, cz + 0.5 / Math.SQRT2); roof.rotation.y = ry; roof.material = roofM;
        const r1 = keep(B.MeshBuilder.CreateBox("rail", { width: w, height: 0.06, depth: 0.06 }, scene));
        r1.position.set(cx - s * 0.6 / Math.SQRT2, 1.0, cz + 0.6 / Math.SQRT2); r1.rotation.y = ry; r1.material = railM;
        for (let k = -3; k <= 3; k++) {
          const post = keep(B.MeshBuilder.CreateBox("post", { width: 0.06, height: 1.0, depth: 0.06 }, scene));
          post.position.set(r1.position.x + Math.cos(ry) * k * w / 7, 0.5, r1.position.z - Math.sin(ry) * k * w / 7); post.material = railM;
        }
      }
    }

    // ---- ブルペン（両翼のファウルゾーン、ファウルライン沿い） ----
    const bullpens = [];
    {
      const dirtM = mat("bpDirt", RETRO ? "#6e4a0c" : "#a07c52"); dirtM.zOffset = -2;
      for (const sx of [-1, 1]) {
        const d = [sx / Math.SQRT2, 1 / Math.SQRT2], n = [sx / Math.SQRT2, -1 / Math.SQRT2];
        const at = (u, off) => [d[0] * u + n[0] * off, d[1] * u + n[1] * off];
        const m = at(74, 6.5), pl = at(74 - 18.44, 6.5);
        const md = keep(B.MeshBuilder.CreateDisc("bpM", { radius: 2.7, tessellation: 28 }, scene)); md.rotation.x = Math.PI / 2; md.position.set(m[0], 0.012, m[1]); md.material = dirtM; md.receiveShadows = true;
        const bump = keep(B.MeshBuilder.CreateCylinder("bpB", { diameterTop: 1.4, diameterBottom: 4.6, height: 0.22, tessellation: 28 }, scene)); bump.position.set(m[0], 0, m[1]); bump.material = dirtM;
        const pd = keep(B.MeshBuilder.CreateDisc("bpP", { radius: 1.8, tessellation: 24 }, scene)); pd.rotation.x = Math.PI / 2; pd.position.set(pl[0], 0.012, pl[1]); pd.material = dirtM;
        const plate = keep(B.MeshBuilder.CreateBox("bpPl", { width: 0.43, height: 0.02, depth: 0.43 }, scene)); plate.position.set(pl[0], 0.02, pl[1]); plate.rotation.y = Math.atan2(m[0] - pl[0], m[1] - pl[1]); plate.material = white;
        const rub = keep(B.MeshBuilder.CreateBox("bpR", { width: 0.61, depth: 0.15, height: 0.03 }, scene)); rub.position.set(m[0], 0.23, m[1]); rub.rotation.y = plate.rotation.y; rub.material = white;
        bullpens.push({ side: sx, mound: m, plate: pl });
      }
    }

    // ---- 大型ビジョン（中堅の上段） ----
    const [VW, VH] = pk.vision || [36, 18];
    const sbTex = new B.DynamicTexture("sbT", { width: 1024, height: Math.round(1024 * VH / VW) }, scene, true);
    const SBW = 1024, SBH = sbTex.getSize().height;
    const vz = dome ? fenceDist(0) + 46 : fenceDist(0) + 16, vy = dome ? 30 + VH / 2 : 13 + VH / 2;
    const sb = keep(B.MeshBuilder.CreatePlane("sb", { width: VW, height: VH }, scene));
    sb.position.set(0, vy, vz); sb.rotation.x = -0.08;
    const sbM = new B.StandardMaterial("sbM", scene); sbM.diffuseTexture = sbTex; sbM.emissiveTexture = sbTex; sbM.disableLighting = true; sbM.backFaceCulling = false;
    sb.material = sbM;
    const sbFrame = keep(B.MeshBuilder.CreateBox("sbF", { width: VW + 2, height: VH + 2, depth: 1.5 }, scene));
    sbFrame.position.set(0, vy, vz + 1); sbFrame.rotation.x = -0.08; sbFrame.material = mat("sbFrameM", "#151a21");
    let clockTex = null;
    if (!dome) {
      // 中堅の構造物：ビジョンの土台、上に時計、いちばん上に旗のポールの列
      const baseM = mat("cfBaseM", "#24303a");
      const base = keep(B.MeshBuilder.CreateBox("cfBase", { width: VW + 30, height: vy - VH / 2, depth: 6 }, scene));
      base.position.set(0, (vy - VH / 2) / 2, vz + 2); base.material = baseM;
      for (const sx of [-1, 1]) { // 両脇の小さな表示板
        const side = keep(B.MeshBuilder.CreateBox("cfSide", { width: 12, height: 8, depth: 1.5 }, scene));
        side.position.set(sx * (VW / 2 + 9), vy - 2, vz + 1); side.material = mat("cfSideM", "#1a2a24", { emissive: "#0d1a14" });
      }
      clockTex = new B.DynamicTexture("clockT", { width: 256, height: 64 }, scene, true);
      const ck = keep(B.MeshBuilder.CreatePlane("clock", { width: 10, height: 2.5 }, scene));
      ck.position.set(0, vy + VH / 2 + 2.6, vz + 0.6); ck.rotation.x = -0.08;
      const ckM = new B.StandardMaterial("clockM", scene); ckM.diffuseTexture = clockTex; ckM.emissiveTexture = clockTex; ckM.disableLighting = true; ck.material = ckM;
      const ckF = keep(B.MeshBuilder.CreateBox("clockF", { width: 11, height: 3.2, depth: 1 }, scene)); ckF.position.set(0, vy + VH / 2 + 2.6, vz + 1.2); ckF.material = sbFrame.material;
      const drawClock = () => {
        const c = clockTex.getContext(), d = new Date();
        if (!c || scene.isDisposed) { clearInterval(clockTimer); return; }
        c.fillStyle = "#06090d"; c.fillRect(0, 0, 256, 64);
        c.fillStyle = "#f2f2f2"; c.font = "bold 44px Menlo, monospace"; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`, 128, 34);
        clockTex.update(true);
      };
      const clockTimer = setInterval(drawClock, 20000); drawClock();
      const poleM = mat("flagPoleM", "#c9ccd1");
      const flagCols = ["#f5c400", "#1b3f8f", "#c62828", "#2e7d32", "#ffffff", "#ef6c00", "#6a1b9a", "#00838f", "#1a1a1a", "#ad1457", "#558b2f", "#0277bd"];
      for (let i = 0; i < 12; i++) {
        const x = (i - 5.5) * ((VW + 26) / 11);
        const fp = keep(B.MeshBuilder.CreateCylinder("flagPole", { diameter: 0.25, height: 9 }, scene));
        fp.position.set(x, vy + VH / 2 + 5.5, vz + 3); fp.material = poleM;
        const fl = keep(B.MeshBuilder.CreatePlane("flag", { width: 2.6, height: 1.6, sideOrientation: B.Mesh.DOUBLESIDE }, scene));
        fl.position.set(x + 1.3, vy + VH / 2 + 9, vz + 3); fl.material = mat("flagM" + i, flagCols[i], { emissive: night ? "#222222" : null });
      }
    }
    function drawScoreboard(info) {
      const c = sbTex.getContext(), W = SBW, H = SBH;
      c.fillStyle = "#04070b"; c.fillRect(0, 0, W, H);
      if (!info) { sbTex.update(); return; }
      const k = H / 512;
      const fs = n => `bold ${Math.round(n * Math.min(1, k * 1.6))}px Helvetica, Arial, sans-serif`;
      c.textBaseline = "middle";
      // 左：スコア
      const cols = Math.max(9, info.lines[0].length, info.lines[1].length);
      const x0 = 150, cw = Math.min(40, 390 / cols), lh = H / 4.2;
      c.font = fs(30); c.fillStyle = "#9fb3c8"; c.textAlign = "center";
      for (let i = 0; i < cols; i++) c.fillText(String(i + 1), x0 + cw * i + cw / 2, lh * 0.6);
      c.fillText("R", x0 + cw * cols + 30, lh * 0.6); c.fillText("H", x0 + cw * cols + 75, lh * 0.6);
      info.teams.forEach((t, r) => {
        const y = lh * (1.5 + r);
        c.font = fs(30); c.textAlign = "left"; c.fillStyle = "#ffffff"; c.fillText(t.name, 14, y);
        c.textAlign = "center"; c.fillStyle = "#ffd34d";
        for (let i = 0; i < cols; i++) { const v = info.lines[r][i]; if (v !== undefined) c.fillText(String(v), x0 + cw * i + cw / 2, y); }
        c.fillStyle = "#ffffff"; c.fillText(String(t.runs), x0 + cw * cols + 30, y); c.fillText(String(t.hits), x0 + cw * cols + 75, y);
      });
      c.fillStyle = "#48d17a"; c.textAlign = "left"; c.font = fs(30); c.fillText(info.bso || "", 14, lh * 3.6);
      // 右：打者
      const rx = 640;
      c.fillStyle = "#0e1824"; c.fillRect(rx - 10, 10, W - rx, H - 20);
      c.fillStyle = "#4fc3f7"; c.textAlign = "left"; c.font = fs(42); c.fillText(info.batter || "", rx + 8, H * 0.3);
      c.fillStyle = "#ffffff"; c.font = fs(28); c.fillText(info.sub || "", rx + 8, H * 0.55);
      c.fillStyle = "#ffd34d"; c.fillText(info.pitch || "", rx + 8, H * 0.78);
      sbTex.update();
    }
    drawScoreboard(null);

    // ---- 屋根（ドーム）・照明 ----
    let glow = null;
    const lamps = [];
    if (dome) {
      const roofTex = new B.DynamicTexture("roofT", { width: 1024, height: 512 }, scene, true);
      {
        const c = roofTex.getContext();
        const g = c.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, "#c9ced4"); g.addColorStop(1, "#9aa2ac");
        c.fillStyle = g; c.fillRect(0, 0, 1024, 512);
        c.strokeStyle = "rgba(60,66,76,.7)"; c.lineWidth = 3;
        for (let x = 0; x <= 1024; x += 1024 / 48) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 512); c.stroke(); } // 放射状の骨組み
        c.lineWidth = 2;
        for (let y = 0; y <= 512; y += 512 / 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(1024, y); c.stroke(); } // 同心円の骨組み
        c.strokeStyle = "rgba(60,66,76,.25)"; c.lineWidth = 1;
        for (let x = 0; x <= 1024; x += 1024 / 192) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 512); c.stroke(); }
        roofTex.update(true);
      }
      const roof = keep(B.MeshBuilder.CreateSphere("roof", { diameterX: DR * 2, diameterZ: DR * 2, diameterY: (pk.roofH - DBASE) * 2, segments: 48, slice: 0.5, sideOrientation: B.Mesh.BACKSIDE }, scene));
      roof.position.set(DC.x, DBASE, DC.z);
      const rm = new B.StandardMaterial("roofM", scene); rm.diffuseTexture = roofTex; rm.emissiveTexture = roofTex; rm.emissiveColor = new B.Color3(0.45, 0.45, 0.45);
      rm.diffuseColor = new B.Color3(0.5, 0.5, 0.5); rm.specularColor = new B.Color3(0, 0, 0); rm.backFaceCulling = false;
      roof.material = rm;
      // 屋根の照明：輪になって並ぶ明かり
      const lampM = mat("lampM", "#ffffff", { emissive: "#fffbe8" });
      for (const [rr, n] of [[0.55, 36], [0.72, 44]]) {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const x = DC.x + Math.cos(a) * DR * rr, z = DC.z + Math.sin(a) * DR * rr;
          const l = keep(B.MeshBuilder.CreateDisc("lamp", { radius: 1.6, tessellation: 10, sideOrientation: B.Mesh.DOUBLESIDE }, scene));
          l.position.set(x, roofY(x, z) - 1.5, z); l.rotation.x = Math.PI / 2; l.material = lampM; lamps.push(l);
        }
      }
      if (B.GlowLayer && !RETRO) { glow = new B.GlowLayer("glow", scene, { mainTextureSamples: 1, blurKernelSize: 24 }); glow.intensity = 0.55; lamps.forEach(m => glow.addIncludedOnlyMesh(m)); }
    } else {
      const lampM = mat("lampM", night ? "#ffffff" : "#d9dde3", night ? { emissive: "#fffbea" } : null);
      // 照明：内野スタンドの上に並ぶ照明の列（9イニングス2013風）
      const lt = new B.DynamicTexture("lightT", { width: 256, height: 96 }, scene, true);
      { const c = lt.getContext(); c.fillStyle = night ? "#3a4048" : "#6b737d"; c.fillRect(0, 0, 256, 96);
        for (let y = 0; y < 3; y++) for (let x = 0; x < 10; x++) { const cx = 14 + x * 25.5, cy = 16 + y * 32;
          const g = c.createRadialGradient(cx, cy, 0, cx, cy, 12); g.addColorStop(0, night ? "#ffffff" : "#eef1f4"); g.addColorStop(0.55, night ? "rgba(255,250,225,.95)" : "rgba(220,225,230,.9)"); g.addColorStop(1, "rgba(255,250,220,0)");
          c.fillStyle = g; c.fillRect(cx - 12, cy - 12, 24, 24); }
        lt.update(true); }
      const lightM = new B.StandardMaterial("lightBankM", scene); lightM.diffuseTexture = lt; lightM.emissiveTexture = night ? lt : null; lightM.specularColor = new B.Color3(0, 0, 0);
      const frameM = mat("towerM", "#5d6672");
      const high = P.filter(p => prof(p.fence, p).top[1][1] > 26);
      const step = Math.max(1, Math.floor(high.length / 18));
      for (let i = step >> 1; i < high.length; i += step) {
        const p = high[i];
        if (Math.hypot(p.x, p.z) < 25) continue;   // バックネット裏は置かない
        const pt = prof(p.fence, p).top[1];
        const x = p.x + p.nx * (pt[0] - 1), z = p.z + p.nz * (pt[0] - 1);
        const bank = keep(B.MeshBuilder.CreatePlane("lightBank", { width: 13, height: 5, sideOrientation: B.Mesh.DOUBLESIDE }, scene));
        bank.position.set(x, pt[1] + 4.5, z); bank.lookAt(V(0, 0, 45)); bank.rotation.x += 0.35; bank.material = lightM; lamps.push(bank);
        for (const sx of [-1, 1]) { const st = keep(B.MeshBuilder.CreateCylinder("lightStay", { diameter: 0.5, height: 6 }, scene)); st.position.set(x + sx * 4 * Math.cos(Math.atan2(x, z - 45)), pt[1] + 1.2, z - sx * 4 * Math.sin(Math.atan2(x, z - 45))); st.material = frameM; }
      }
      if (night && B.GlowLayer && !RETRO) { glow = new B.GlowLayer("glow", scene, { mainTextureSamples: 1, blurKernelSize: 32 }); glow.intensity = 0.6; lamps.forEach(m => glow.addIncludedOnlyMesh(m)); }
    }

    // ---- 球場ごとの飾り（テーマ） ----
    const deco = decorate(B, scene, pk, { keep, mat, V, night, dome, P, FH, faceM, topM, lowerM, upperM, wallM });

    // ---- LEDの動き（フェンスとファサードの広告が流れる） ----
    let tPrev = performance.now();
    scene.onBeforeRenderObservable.add(() => {
      const now = performance.now(), dt = (now - tPrev) / 1000; tPrev = now;
      if (pk.ledFence) wallTex.uOffset = (wallTex.uOffset + dt * 0.012) % 1;
      faceTex.uOffset = (faceTex.uOffset - dt * 0.006) % 1;
      if (deco && deco.tick) deco.tick(now / 1000, dt);
    });

    // ---- 影 ----
    // ファミコン風の粗い画面では影の計算（毎フレームの影の描画とぼかし）はほとんど見えないので省く（軽くするため）
    let shadows = null;
    if (!RETRO) try {
      shadows = new B.ShadowGenerator(1024, sun);
      shadows.useBlurExponentialShadowMap = true; shadows.blurKernel = dome ? 24 : 16;
      shadows.darkness = dome ? 0.5 : night ? 0.45 : 0.35;
      sun.shadowMinZ = 1; sun.shadowMaxZ = 400;
    } catch (e) { shadows = null; }
    sun.autoUpdateExtends = true;

    return {
      night, dome, park: pk, ground, shadows, drawScoreboard, bullpens,
      addShadowCaster(m) { if (shadows) shadows.addShadowCaster(m, true); },
      fenceDist,
    };
  }

  // 球場ごとの飾り：観覧車・海・街の夜景・電車・森・山・ガラスの壁・左翼の巨大な壁・ネオン・木造スタンド
  function decorate(B, scene, pk, o) {
    const { keep, mat, V, night, dome } = o;
    const k = pk.key || "", ticks = [];
    const box = (name, w, h, d, x, y, z, m, ry) => { const b = keep(B.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene)); b.position.set(x, y, z); if (ry) b.rotation.y = ry; b.material = m; return b; };
    const r = rng(k.length * 31 + 7);
    // 窓の明かりのビル
    const winTex = () => {
      const t = new B.DynamicTexture("winT", { width: 128, height: 256 }, scene, true), c = t.getContext();
      c.fillStyle = night ? "#10151f" : "#7f8b99"; c.fillRect(0, 0, 128, 256);
      for (let y = 6; y < 256; y += 12) for (let x = 6; x < 128; x += 12) { c.fillStyle = night ? (r() < 0.55 ? "#ffe9a8" : "#1c2433") : (r() < 0.5 ? "#a9c4dc" : "#5d6b7a"); c.fillRect(x, y, 7, 7); }
      t.update(true); const m = new B.StandardMaterial("winM", scene); m.diffuseTexture = t; if (night) m.emissiveTexture = t; m.specularColor = new B.Color3(0, 0, 0); return m;
    };
    if (!dome && (k === "p_swallows" || k === "p_baystars" || k === "p_carp")) {
      const m = winTex();
      for (let i = 0; i < 46; i++) {
        const a = -1.1 + r() * 2.2, d = 250 + r() * 220, h = 30 + r() * (k === "p_carp" ? 50 : 110), w = 18 + r() * 26;
        box("bldg", w, h, w, Math.sin(a) * d, h / 2, 45 + Math.cos(a) * d, m, -a);
      }
    }
    if (!dome && (k === "p_marines" || k === "o_sea" || k === "p_baystars")) {
      const sea = keep(B.MeshBuilder.CreateDisc("sea", { radius: 1200, tessellation: 48 }, scene));
      sea.rotation.x = Math.PI / 2; sea.position.y = -0.6;
      sea.material = mat("seaM", night ? "#0a1c33" : "#2a6fa8", { emissive: night ? "#06101e" : "#16466e" });
      const shipM = mat("shipM", "#e8e8e8", night ? { emissive: "#7a7a60" } : null);
      for (let i = 0; i < 4; i++) { const a = -1 + r() * 2, d = 420 + r() * 300; const sh = box("ship", 40, 10, 10, Math.sin(a) * d, 4, 45 + Math.cos(a) * d, shipM, r() * 3); ticks.push((t, dt) => { sh.position.x += dt * 2; if (sh.position.x > 700) sh.position.x = -700; }); }
    }
    if (!dome && k === "p_eagles") {   // 観覧車
      const cx = -170, cz = 250, cy = 55, R = 42;
      const frame = mat("ferrisM", "#f0f0f0", night ? { emissive: "#ffcc66" } : null);
      const wheel = new B.TransformNode("wheel", scene); wheel.position.set(cx, cy, cz); wheel.lookAt(V(0, cy, 45));
      const rim = keep(B.MeshBuilder.CreateTorus("rim", { diameter: R * 2, thickness: 1.4, tessellation: 48 }, scene)); rim.rotation.x = Math.PI / 2; rim.parent = wheel; rim.material = frame;
      const cols = ["#e53935", "#fdd835", "#43a047", "#1e88e5", "#8e24aa", "#fb8c00"];
      const gons = [];
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2;
        const sp = keep(B.MeshBuilder.CreateCylinder("spoke", { diameter: 0.5, height: R }, scene)); sp.parent = wheel; sp.rotation.z = a; sp.position.set(-Math.sin(a) * R / 2, Math.cos(a) * R / 2, 0); sp.material = frame;
        const g = box("gondola", 4, 4, 4, 0, 0, 0, mat("gon" + i, cols[i % 6], night ? { emissive: cols[i % 6] } : null)); g.parent = wheel; gons.push([g, a]);
      }
      box("ferrisLeg", 2, cy, 2, cx - 10, cy / 2, cz, frame); box("ferrisLeg", 2, cy, 2, cx + 10, cy / 2, cz, frame);
      ticks.push(t => gons.forEach(([g, a]) => { const b = a + t * 0.05; g.position.set(Math.cos(b) * R, Math.sin(b) * R, 0); }));
    }
    if (!dome && k === "p_carp") {   // 外野の向こうを走る電車
      const trM = mat("trainM", "#d32f2f", night ? { emissive: "#7a2020" } : null);
      const cars = []; for (let i = 0; i < 5; i++) cars.push(box("train", 20, 5, 4, 0, 6, 205, trM));
      box("rail", 900, 1, 3, 0, 3.2, 205, mat("railM", "#555"));
      ticks.push(t => { const x0 = ((t * 22) % 900) - 450; cars.forEach((c, i) => { c.position.x = x0 - i * 21; }); });
    }
    if (!dome && (k === "p_eagles" || k === "o_high" || k === "o_retro")) {   // 森
      const treeM = mat("treeM", night ? "#10301a" : "#2e6b34");
      for (let i = 0; i < 70; i++) { const a = -1.2 + r() * 2.4, d = 200 + r() * 160, h = 14 + r() * 16; const tr = keep(B.MeshBuilder.CreateCylinder("tree", { diameterTop: 0, diameterBottom: h * 0.6, height: h, tessellation: 6 }, scene)); tr.position.set(Math.sin(a) * d, h / 2, 45 + Math.cos(a) * d); tr.material = treeM; }
    }
    if (!dome && k === "o_high") {   // 山並み（雪をかぶった山）
      const mM = mat("mtM", night ? "#1a2233" : "#6d7f95"), sM = mat("snowM", night ? "#9aa4b5" : "#f4f6f8");
      for (let i = 0; i < 9; i++) { const a = -1.3 + i * 0.33 + r() * 0.1, d = 700 + r() * 150, h = 160 + r() * 140;
        const m1 = keep(B.MeshBuilder.CreateCylinder("mt", { diameterTop: 0, diameterBottom: h * 2.2, height: h, tessellation: 7 }, scene)); m1.position.set(Math.sin(a) * d, h / 2 - 10, 45 + Math.cos(a) * d); m1.material = mM;
        const s1 = keep(B.MeshBuilder.CreateCylinder("snow", { diameterTop: 0, diameterBottom: h * 0.66, height: h * 0.3, tessellation: 7 }, scene)); s1.position.set(m1.position.x, h - 10 - h * 0.15 + 0.5, m1.position.z); s1.material = sM; }
    }
    if (k === "p_fighters" && !dome) {   // 外野の大きなガラスの壁（デーゲームはまぶしい）
      const g = keep(B.MeshBuilder.CreatePlane("glass", { width: 260, height: 70, sideOrientation: B.Mesh.DOUBLESIDE }, scene));
      g.position.set(0, 50, 230); g.material = mat("glassM", night ? "#203040" : "#cfe8ff", { emissive: night ? "#101820" : "#8fb8dd", alpha: 0.55 });
    }
    if (k === "o_brick") {   // 左翼の巨大な壁（緑）とレンガ色のスタンド
      const top = [], bot = [];
      for (const p of o.P) if (p.fence && Math.atan2(p.x, p.z) < -0.33) { bot.push(V(p.x, o.FH - 0.05, p.z)); top.push(V(p.x, pk.wallL || 11, p.z)); }
      if (top.length > 1) { const w = keep(B.MeshBuilder.CreateRibbon("monster", { pathArray: [bot, top], sideOrientation: B.Mesh.DOUBLESIDE }, scene)); w.material = mat("monsterM", "#2f5d3a", { emissive: "#0f2414" }); }
      o.faceM.diffuseColor = new B.Color3(0.6, 0.25, 0.18); o.topM.diffuseColor = B.Color3.FromHexString("#8a3b2a");
    }
    if (k === "o_retro") { o.topM.diffuseColor = B.Color3.FromHexString("#7a5532"); o.faceM.diffuseColor = new B.Color3(0.45, 0.32, 0.2); }
    if (k === "o_future") {   // ネオンの輪
      const cols = ["#00e5ff", "#ff2bd6", "#7cff4f"];
      cols.forEach((c, i) => { const t = keep(B.MeshBuilder.CreateTorus("neon", { diameter: 250 + i * 24, thickness: 1.2, tessellation: 64 }, scene)); t.position.set(0, 40 + i * 6, 55); t.material = mat("neonM" + i, c, { emissive: c, noLight: true }); });
      o.faceM.diffuseColor = new B.Color3(0.2, 0.5, 0.7);
    }
    if (k === "p_buffaloes") o.topM.diffuseColor = B.Color3.FromHexString("#8c939c");   // 銀色のドーム
    if (k === "p_giants") o.topM.diffuseColor = B.Color3.FromHexString("#c9ccd0");      // 白い屋根の老舗ドーム
    return { tick: (t, dt) => ticks.forEach(f => f(t, dt)) };
  }

  root.Stadium = { build, MOUND, B45, BASE };
})(window);
