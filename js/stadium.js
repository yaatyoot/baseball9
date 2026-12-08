/* 球場（グラウンド・スタンド・スコアボード・照明）。
   座標：本塁=原点、+z=中堅方向、+x=一塁側、y=上。単位はメートル。 */
(function (root) {
  "use strict";
  const MOUND = 18.44, BASE = 27.43, B45 = BASE / Math.SQRT2; // 19.4
  const FENCE_LINE = 100, FENCE_CENTER = 122;
  // 中堅方向からの角度 a（ラジアン、+が一塁側）でのフェンス距離
  const fenceDist = a => FENCE_LINE + (FENCE_CENTER - FENCE_LINE) * Math.pow(Math.max(0, 1 - Math.abs(a) / (Math.PI / 4)), 1.15);

  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  // ---------- グラウンドのテクスチャ（真上から見た絵を描く） ----------
  const G = { x0: -88, z0: -26, size: 176, px: 2048 };
  function drawGround(ctx, G, detail) {
    const S = G.px / G.size;
    const DEN = detail || 1;
    const W = (x, z) => [(x - G.x0) * S, G.px - (z - G.z0) * S]; // 世界→画素
    const rand = rng(7);
    ctx.save();
    // 基本の芝
    ctx.fillStyle = "#3f8a36"; ctx.fillRect(0, 0, G.px, G.px);
    // ワールド座標で描くための変換
    ctx.setTransform(S, 0, 0, -S, -G.x0 * S, G.px + G.z0 * S);

    const fairPath = () => {
      ctx.beginPath(); ctx.moveTo(0, 0);
      for (let i = 0; i <= 60; i++) { const a = -Math.PI / 4 + (i / 60) * Math.PI / 2; const d = fenceDist(a); ctx.lineTo(Math.sin(a) * d, Math.cos(a) * d); }
      ctx.closePath();
    };
    // 外野の縞（中堅方向に対して横向きの帯）
    ctx.save(); fairPath(); ctx.clip();
    for (let z = -10, i = 0; z < 140; z += 6, i++) {
      ctx.fillStyle = i % 2 ? "#4c9b3f" : "#3c8634";
      ctx.fillRect(-120, z, 240, 6);
    }
    ctx.restore();
    // ファウルゾーンの芝（やや暗い縞）
    ctx.save();
    ctx.beginPath(); ctx.rect(-120, -40, 240, 200); fairPath(); ctx.clip("evenodd");
    for (let z = -40, i = 0; z < 160; z += 6, i++) { ctx.fillStyle = i % 2 ? "#428f39" : "#387f30"; ctx.fillRect(-120, z, 240, 6); }
    ctx.restore();

    // 外野の警告ゾーン（土）
    ctx.save(); fairPath(); ctx.clip();
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) { const a = -Math.PI / 4 - 0.02 + (i / 60) * (Math.PI / 2 + 0.04); const d = fenceDist(a) + 1; ctx.lineTo(Math.sin(a) * d, Math.cos(a) * d); }
    for (let i = 60; i >= 0; i--) { const a = -Math.PI / 4 - 0.02 + (i / 60) * (Math.PI / 2 + 0.04); const d = fenceDist(a) - 4.6; ctx.lineTo(Math.sin(a) * d, Math.cos(a) * d); }
    ctx.closePath(); ctx.fillStyle = "#b58a5c"; ctx.fill();
    ctx.restore();

    const dirt = "#c79a68", dirt2 = "#bb8c5c";
    const cz = MOUND, R = 29, g = 1.0;
    const grains = (n, cols, bounds, sz) => {
      const vb = [Math.max(bounds[0], G.x0), Math.min(bounds[1], G.x0 + G.size), Math.max(bounds[2], G.z0), Math.min(bounds[3], G.z0 + G.size)];
      if (vb[0] >= vb[1] || vb[2] >= vb[3]) return;
      n = Math.min(60000, Math.round(n * DEN * ((vb[1] - vb[0]) * (vb[3] - vb[2])) / ((bounds[1] - bounds[0]) * (bounds[3] - bounds[2]))));
      bounds = vb; sz = (sz || 0.1) / Math.sqrt(DEN);
      for (let i = 0; i < n; i++) {
        const x = bounds[0] + rand() * (bounds[1] - bounds[0]), z = bounds[2] + rand() * (bounds[3] - bounds[2]);
        ctx.fillStyle = cols[(rand() * cols.length) | 0];
        const w = sz * (0.8 + rand() * 1.4);
        ctx.fillRect(x, z, w, w);
      }
    };
    const DIRT_COLS = ["#a97b4d", "#d6ad7d", "#bf9162", "#9e7044", "#e0bb8e", "#b48455"];
    const GRASS_COLS = ["#2f6f28", "#5aa84b", "#356f2d", "#64b154"];
    // 芝全体の質感
    ctx.globalAlpha = 0.18; grains(36000, GRASS_COLS, [-80, 80, -20, 140], 0.14); ctx.globalAlpha = 1;
    // 内野の土：投手板を中心に半径29mの円を、ファウルラインの少し外までで切り取る
    const infieldWedge = () => { ctx.beginPath(); ctx.moveTo(-160, 155.76); ctx.lineTo(0, -4.24); ctx.lineTo(160, 155.76); ctx.closePath(); };
    const infieldGrass = () => {
      ctx.beginPath();
      ctx.moveTo(0, 2.2 * Math.SQRT2 + g); ctx.lineTo(B45 - g * 1.4, B45); ctx.lineTo(0, 2 * B45 - 2.2); ctx.lineTo(-B45 + g * 1.4, B45); ctx.closePath();
    };
    ctx.save(); infieldWedge(); ctx.clip();
    ctx.beginPath(); ctx.arc(0, cz, R, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = dirt; ctx.fillRect(-40, -10, 80, 70);
    ctx.globalAlpha = 0.55; grains(30000, DIRT_COLS, [-36, 36, -6, 50]); ctx.globalAlpha = 1;
    ctx.restore();
    // 内野の芝（塁線に沿った斜めの縞）
    ctx.save(); infieldGrass(); ctx.clip();
    ctx.translate(0, B45); ctx.rotate(Math.PI / 4);
    for (let u = -30, i = 0; u < 30; u += 3.4, i++) { ctx.fillStyle = i % 2 ? "#4c9b3f" : "#3c8634"; ctx.fillRect(u, -30, 3.4, 60); }
    ctx.rotate(-Math.PI / 4); ctx.translate(0, -B45);
    ctx.globalAlpha = 0.18; grains(6000, GRASS_COLS, [-20, 20, 0, 40], 0.14); ctx.globalAlpha = 1;
    ctx.restore();
    // 本塁から一塁・三塁への走路
    ctx.save(); ctx.lineWidth = 1.3; ctx.strokeStyle = dirt;
    for (const sg of [1, -1]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(sg * B45, B45); ctx.stroke(); }
    ctx.restore();
    // 本塁・各塁・マウンドの土
    for (const [x, z, r, c] of [[B45, B45, 2.9], [-B45, B45, 2.9], [0, 2 * B45, 3.0], [0, MOUND, 2.75, dirt2], [0, 0, 4]]) {
      ctx.save(); ctx.beginPath(); ctx.arc(x, z, r, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = c || dirt; ctx.fillRect(x - r, z - r, 2 * r, 2 * r);
      ctx.globalAlpha = 0.55; grains(1800, DIRT_COLS, [x - r, x + r, z - r, z + r]); ctx.globalAlpha = 1;
      ctx.restore();
    }
    // 外野の警告ゾーンにも粒
    ctx.save(); fairPath(); ctx.clip();
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) { const a = -Math.PI / 4 - 0.02 + (i / 60) * (Math.PI / 2 + 0.04); const d = fenceDist(a) + 1; ctx.lineTo(Math.sin(a) * d, Math.cos(a) * d); }
    for (let i = 60; i >= 0; i--) { const a = -Math.PI / 4 - 0.02 + (i / 60) * (Math.PI / 2 + 0.04); const d = fenceDist(a) - 4.6; ctx.lineTo(Math.sin(a) * d, Math.cos(a) * d); }
    ctx.closePath(); ctx.clip();
    ctx.globalAlpha = 0.5; grains(9000, ["#9e7044", "#c79a68", "#8a613a"], [-80, 80, 60, 125]); ctx.globalAlpha = 1;
    ctx.restore();

    // ---- 白線 ----
    ctx.strokeStyle = "#f4f4ef"; ctx.lineCap = "butt";
    // ファウルライン
    ctx.lineWidth = 0.12;
    for (const s of [1, -1]) { ctx.beginPath(); ctx.moveTo(s * 0.3, 0.3); ctx.lineTo(s * 71.5, 71.5); ctx.stroke(); }
    // バッターボックス
    ctx.lineWidth = 0.08;
    for (const s of [1, -1]) ctx.strokeRect(s > 0 ? 0.33 : -1.55, -0.95, 1.22, 1.83);
    // キャッチャーボックス
    ctx.beginPath(); ctx.moveTo(-0.55, -0.95); ctx.lineTo(-0.55, -3.4); ctx.lineTo(0.55, -3.4); ctx.lineTo(0.55, -0.95); ctx.stroke();
    // 一塁へのスリーフットライン
    ctx.beginPath(); ctx.moveTo(B45 * 0.5 + 0.65, B45 * 0.5 - 0.65); ctx.lineTo(B45 + 0.65, B45 - 0.65); ctx.stroke();
    // コーチャーズボックス
    for (const s of [1, -1]) ctx.strokeRect(s * (B45 + 5) - 3, B45 - 6.5, 6, 3);
    // ネクストバッターズサークル
    ctx.lineWidth = 0.1;
    for (const s of [1, -1]) { ctx.beginPath(); ctx.arc(s * 11, -6.5, 1.2, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  }

  // ---------- スタンドの外周（フィールドを囲む線） ----------
  function wallPath() {
    const pts = [];
    // 右側：本塁後方 → 一塁側 → 右翼ポール
    const back = 16, q2 = { x: 26, z: 7 };
    const a0 = -Math.PI / 2, a1 = Math.atan2(q2.z, q2.x);
    for (let i = 0; i <= 10; i++) { const t = i / 10, a = a0 + (a1 - a0) * t, r = back + (Math.hypot(q2.x, q2.z) - back) * t * t; pts.push({ x: Math.cos(a) * r, z: Math.sin(a) * r }); }
    const off = 13, n = { x: 1 / Math.SQRT2, z: -1 / Math.SQRT2 };
    const pole = { x: FENCE_LINE / Math.SQRT2, z: FENCE_LINE / Math.SQRT2 };
    const q1 = { x: pole.x + n.x * off, z: pole.z + n.z * off };
    for (let i = 1; i <= 8; i++) { const t = i / 8; pts.push({ x: q2.x + (q1.x - q2.x) * t, z: q2.z + (q1.z - q2.z) * t }); }
    pts.push({ x: pole.x + n.x * 0.2, z: pole.z + n.z * 0.2 });
    // 外野フェンス
    for (let i = 0; i <= 48; i++) { const a = Math.PI / 4 - (i / 48) * Math.PI / 2; const d = fenceDist(a); pts.push({ x: Math.sin(a) * d, z: Math.cos(a) * d, fence: true }); }
    // 左側（右側の鏡写し）
    const right = pts.slice(0, 20).map(p => ({ x: -p.x, z: p.z }));
    right.reverse();
    return pts.concat(right.slice(1));
  }

  function build(scene, opts) {
    const B = BABYLON, V = (x, y, z) => new B.Vector3(x, y, z);
    const night = !!opts.night;
    const meshes = [];
    const keep = m => { meshes.push(m); return m; };
    const mat = (name, color, o) => {
      const m = new B.StandardMaterial(name, scene);
      m.diffuseColor = B.Color3.FromHexString(color);
      m.specularColor = new B.Color3(0.03, 0.03, 0.03);
      if (o && o.emissive) m.emissiveColor = B.Color3.FromHexString(o.emissive);
      if (o && o.noLight) m.disableLighting = true;
      return m;
    };

    // ---- 空 ----
    const sky = keep(B.MeshBuilder.CreateSphere("sky", { diameter: 1400, segments: 16, sideOrientation: B.Mesh.BACKSIDE }, scene));
    sky.position.z = 60;
    const skyTex = new B.DynamicTexture("skyT", { width: 16, height: 256 }, scene, false);
    const sctx = skyTex.getContext();
    const grad = sctx.createLinearGradient(0, 0, 0, 256);
    if (night) { grad.addColorStop(0, "#03060f"); grad.addColorStop(0.45, "#0b1630"); grad.addColorStop(0.5, "#1a2a48"); grad.addColorStop(1, "#05070d"); }
    else { grad.addColorStop(0, "#3f7fd0"); grad.addColorStop(0.42, "#86b9ec"); grad.addColorStop(0.5, "#cfe3f5"); grad.addColorStop(1, "#7aa0c4"); }
    sctx.fillStyle = grad; sctx.fillRect(0, 0, 16, 256);
    if (night) { // 星
      const r = rng(3); sctx.fillStyle = "#ffffff";
      for (let i = 0; i < 40; i++) sctx.fillRect(r() * 16, r() * 110, 0.6, 0.6);
    }
    skyTex.update();
    const skyM = new B.StandardMaterial("skyM", scene); skyM.emissiveTexture = skyTex; skyM.disableLighting = true; skyM.backFaceCulling = false; skyM.fogEnabled = false;
    sky.material = skyM; sky.infiniteDistance = true; sky.isPickable = false;

    // ---- 光 ----
    const hemi = new B.HemisphericLight("hemi", V(0, 1, 0), scene);
    hemi.intensity = night ? 0.75 : 0.65;
    hemi.diffuse = night ? new B.Color3(0.95, 0.97, 1.0) : new B.Color3(1, 0.98, 0.94);
    hemi.groundColor = night ? new B.Color3(0.25, 0.27, 0.3) : new B.Color3(0.35, 0.38, 0.33);
    const sun = new B.DirectionalLight("sun", night ? V(0.25, -1, 0.35) : V(0.45, -0.9, 0.55), scene);
    sun.position = V(-60, 120, -80);
    sun.intensity = night ? 0.75 : 1.1;
    sun.diffuse = night ? new B.Color3(0.92, 0.95, 1) : new B.Color3(1, 0.96, 0.88);

    // ---- グラウンド ----
    const gtex = new B.DynamicTexture("groundT", { width: G.px, height: G.px }, scene, true);
    drawGround(gtex.getContext(), G, 1);
    gtex.update(true);
    gtex.anisotropicFilteringLevel = 8;
    const gm = new B.StandardMaterial("groundM", scene);
    gm.diffuseTexture = gtex; gm.specularColor = new B.Color3(0, 0, 0);
    const ground = keep(B.MeshBuilder.CreateGround("ground", { width: G.size, height: G.size }, scene));
    ground.position.set(G.x0 + G.size / 2, 0, G.z0 + G.size / 2);
    ground.material = gm; ground.receiveShadows = true;
    // 本塁周りは近くで見るので、同じ絵を高解像度で描いて重ねる
    {
      const HG = { x0: -7, z0: -6, size: 14, px: 1024 };
      const ht = new B.DynamicTexture("homeT", { width: HG.px, height: HG.px }, scene, true);
      drawGround(ht.getContext(), HG, 60);
      ht.update(true); ht.anisotropicFilteringLevel = 8;
      const hm = new B.StandardMaterial("homeM", scene); hm.diffuseTexture = ht; hm.specularColor = new B.Color3(0, 0, 0);
      const hg = keep(B.MeshBuilder.CreateGround("homeG", { width: HG.size, height: HG.size }, scene));
      hg.position.set(HG.x0 + HG.size / 2, 0.004, HG.z0 + HG.size / 2); hg.material = hm; hg.receiveShadows = true;
    }
    const outer = keep(B.MeshBuilder.CreateGround("outer", { width: 600, height: 600 }, scene));
    outer.position.set(0, -0.05, 60); outer.material = mat("outerM", night ? "#24461f" : "#3a7a32");

    // マウンド（なだらかな盛り上がり）
    const mound = keep(B.MeshBuilder.CreateCylinder("mound", { diameterTop: 1.6, diameterBottom: 5.5, height: 0.25, tessellation: 40 }, scene));
    mound.position.set(0, 0.0, MOUND); mound.material = mat("moundM", "#b8895a"); mound.receiveShadows = true;
    // ベース・本塁・投手板
    const white = mat("whiteM", "#ffffff", { emissive: "#3a3a3a" });
    // 本塁（五角形）を頂点から作る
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

    // ---- スタンド ----
    const path = wallPath();
    // 外向きの法線
    const P = path.map((p, i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
      let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      let nx = tz, nz = -tx;
      const cx = p.x - 0, cz = p.z - 45;
      if (nx * cx + nz * cz < 0) { nx = -nx; nz = -nz; }
      return { x: p.x, z: p.z, nx, nz, fence: p.fence };
    });
    // 断面（外向き距離 d, 高さ h）
    const profile = (fence) => fence
      ? { wall: [[0, 0], [0, 4.0]], lower: [[1.5, 4.6], [24, 14]], mid: [[24, 14], [24.5, 17.5]], upper: [[25, 17.5], [40, 27]] }
      : { wall: [[0, 0], [0, 1.6]], lower: [[1.2, 2.0], [26, 13]], mid: [[26, 13], [26.5, 17]], upper: [[27.5, 17], [48, 32]] };
    const ribbon = (name, key, steps, material) => {
      const paths = [];
      for (let s = 0; s <= steps; s++) {
        const row = [];
        for (const p of P) {
          const pr = profile(p.fence)[key];
          const t = s / steps;
          const d = pr[0][0] + (pr[1][0] - pr[0][0]) * t, h = pr[0][1] + (pr[1][1] - pr[0][1]) * t;
          row.push(V(p.x + p.nx * d, h, p.z + p.nz * d));
        }
        paths.push(row);
      }
      const m = keep(B.MeshBuilder.CreateRibbon(name, { pathArray: paths, sideOrientation: B.Mesh.DOUBLESIDE }, scene));
      m.material = material; return m;
    };
    // 客席のテクスチャ（座席の列）
    const seatTex = new B.DynamicTexture("seatT", { width: 256, height: 256 }, scene, true);
    {
      const c = seatTex.getContext();
      c.fillStyle = night ? "#2a3242" : "#3e4a5c"; c.fillRect(0, 0, 256, 256);
      const rows = 16, cols = 16;
      for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
        c.fillStyle = (r + k) % 7 === 0 ? "#22579c" : "#1f4c8c";
        c.fillRect(k * 16 + 2, r * 16 + 5, 12, 9);
        c.fillStyle = "#132e57"; c.fillRect(k * 16 + 2, r * 16 + 12, 12, 2);
      }
      seatTex.update(true);
    }
    const perim = P.reduce((s, p, i) => i ? s + Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z) : 0, 0);
    const seatM = new B.StandardMaterial("seatM", scene);
    seatM.diffuseTexture = seatTex; seatM.specularColor = new B.Color3(0, 0, 0);
    seatTex.uScale = perim / 8; seatTex.vScale = 12;
    seatTex.wrapU = seatTex.wrapV = B.Texture.WRAP_ADDRESSMODE;
    const seatM2 = seatM.clone("seatM2"); seatM2.diffuseTexture = seatTex.clone(); seatM2.diffuseTexture.vScale = 10;
    // フェンス・壁の広告
    const adTex = new B.DynamicTexture("adT", { width: 2048, height: 128 }, scene, true);
    {
      const c = adTex.getContext();
      const ads = [["#0b6b3a", "#ffffff", "BASEBALL 9"], ["#1d3f8f", "#ffd34d", "SUNRISE COLA"], ["#c62828", "#ffffff", "KAZE AIRLINES"], ["#222222", "#4fc3f7", "HOMERUN BANK"], ["#f2a900", "#1a1a1a", "MOMIJI FOODS"], ["#5b2a86", "#ffffff", "STAR MOBILE"], ["#006c7a", "#ffffff", "NAMI ENERGY"], ["#ffffff", "#c62828", "DIAMOND TV"]];
      ads.forEach((a, i) => {
        c.fillStyle = a[0]; c.fillRect(i * 256, 0, 256, 128);
        c.fillStyle = a[1]; c.font = "bold 28px Helvetica, Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(a[2], i * 256 + 128, 66);
        c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(i * 256 + 254, 0, 2, 128);
      });
      adTex.update(true);
    }
    const adM = new B.StandardMaterial("adM", scene);
    adM.diffuseTexture = adTex; adM.specularColor = new B.Color3(0, 0, 0);
    adM.emissiveColor = night ? new B.Color3(0.35, 0.35, 0.35) : new B.Color3(0.1, 0.1, 0.1);
    adTex.uScale = -perim / 64; adTex.wrapU = B.Texture.WRAP_ADDRESSMODE;
    const midM = mat("midM", night ? "#252b36" : "#59626f");
    ribbon("wall", "wall", 1, adM);
    ribbon("lower", "lower", 1, seatM);
    ribbon("mid", "mid", 1, midM);
    ribbon("upper", "upper", 1, seatM2);
    // 外野フェンス上部の黄色い線
    const topLine = [];
    for (const p of P) if (p.fence) topLine.push(V(p.x - p.nx * 0.05, 4.02, p.z - p.nz * 0.05));
    const tl = keep(B.MeshBuilder.CreateTube("fenceTop", { path: topLine, radius: 0.08, tessellation: 6 }, scene));
    tl.material = mat("ylw", "#ffd000", { emissive: "#6a5800" });
    // ポール
    for (const s of [1, -1]) {
      const pole = keep(B.MeshBuilder.CreateCylinder("pole", { diameter: 0.3, height: 26 }, scene));
      pole.position.set(s * FENCE_LINE / Math.SQRT2, 13, FENCE_LINE / Math.SQRT2); pole.material = tl.material;
    }
    // バックネット
    const net = keep(B.MeshBuilder.CreatePlane("net", { width: 22, height: 9 }, scene));
    net.position.set(0, 4.5, -15.2);
    const netM = new B.StandardMaterial("netM", scene); netM.diffuseColor = new B.Color3(0.15, 0.15, 0.15); netM.alpha = 0.25; netM.backFaceCulling = false;
    net.material = netM;

    // ---- スコアボード ----
    const sbTex = new B.DynamicTexture("sbT", { width: 1024, height: 512 }, scene, true);
    const sb = keep(B.MeshBuilder.CreatePlane("sb", { width: 36, height: 18 }, scene));
    sb.position.set(0, 27, FENCE_CENTER + 26); sb.rotation.x = -0.05;
    const sbM = new B.StandardMaterial("sbM", scene); sbM.diffuseTexture = sbTex; sbM.emissiveTexture = sbTex; sbM.disableLighting = true; sbM.backFaceCulling = false;
    sb.material = sbM;
    const sbFrame = keep(B.MeshBuilder.CreateBox("sbF", { width: 38, height: 20, depth: 1.5 }, scene));
    sbFrame.position.set(0, 27, FENCE_CENTER + 27); sbFrame.material = mat("sbFrameM", "#1b1f26");
    const sbLeg = keep(B.MeshBuilder.CreateBox("sbL", { width: 30, height: 22, depth: 3 }, scene));
    sbLeg.position.set(0, 11, FENCE_CENTER + 28); sbLeg.material = midM;
    function drawScoreboard(info) {
      const c = sbTex.getContext();
      c.fillStyle = "#06090d"; c.fillRect(0, 0, 1024, 512);
      c.strokeStyle = "#2a3440"; c.lineWidth = 6; c.strokeRect(8, 8, 1008, 496);
      if (!info) { sbTex.update(); return; }
      c.font = "bold 40px Helvetica, Arial, sans-serif"; c.textBaseline = "middle";
      const cols = Math.max(9, info.lines[0].length, info.lines[1].length);
      const x0 = 230, cw = Math.min(62, 560 / cols);
      c.fillStyle = "#9fb3c8"; c.textAlign = "center";
      for (let i = 0; i < cols; i++) c.fillText(String(i + 1), x0 + cw * i + cw / 2, 60);
      c.fillText("R", x0 + cw * cols + 50, 60); c.fillText("H", x0 + cw * cols + 120, 60);
      info.teams.forEach((t, r) => {
        const y = 130 + r * 80;
        c.textAlign = "left"; c.fillStyle = "#ffffff"; c.fillText(t.name, 30, y);
        c.textAlign = "center"; c.fillStyle = "#ffd34d";
        for (let i = 0; i < cols; i++) { const v = info.lines[r][i]; if (v !== undefined) c.fillText(String(v), x0 + cw * i + cw / 2, y); }
        c.fillStyle = "#ffffff"; c.fillText(String(t.runs), x0 + cw * cols + 50, y); c.fillText(String(t.hits), x0 + cw * cols + 120, y);
      });
      c.fillStyle = "#4fc3f7"; c.textAlign = "left"; c.font = "bold 46px Helvetica, Arial, sans-serif";
      c.fillText(info.batter || "", 30, 340);
      c.fillStyle = "#ffffff"; c.font = "36px Helvetica, Arial, sans-serif";
      c.fillText(info.sub || "", 30, 400);
      c.textAlign = "right"; c.fillStyle = "#48d17a"; c.fillText(info.bso || "", 990, 400);
      c.fillStyle = "#ffd34d"; c.fillText(info.pitch || "", 990, 340);
      sbTex.update();
    }
    drawScoreboard(null);

    // ---- 照明塔（夜は光る） ----
    const lampM = mat("lampM", night ? "#ffffff" : "#d9dde3", night ? { emissive: "#fffbea" } : null);
    const towerM = mat("towerM", "#7d8794");
    const towers = [[-0.62, 0.58], [0.62, 0.58], [-0.95, 0.12], [0.95, 0.12], [-0.3, 1.0], [0.3, 1.0]];
    for (const [ax, az] of towers) {
      const a = Math.atan2(ax, az);
      const d = (Math.abs(a) <= Math.PI / 4 ? fenceDist(a) + 40 : 90);
      const x = Math.sin(a) * d, z = Math.cos(a) * d;
      const pole = keep(B.MeshBuilder.CreateCylinder("lt", { diameter: 1.2, height: 50 }, scene));
      pole.position.set(x, 25, z); pole.material = towerM;
      const panel = keep(B.MeshBuilder.CreateBox("lp", { width: 14, height: 7, depth: 0.6 }, scene));
      panel.position.set(x, 52, z); panel.lookAt(V(0, 0, 40)); panel.material = lampM;
    }
    let glow = null;
    if (night && B.GlowLayer) { glow = new B.GlowLayer("glow", scene, { mainTextureSamples: 1, blurKernelSize: 32 }); glow.intensity = 0.6; glow.addIncludedOnlyMesh && meshes.filter(m => m.name === "lp").forEach(m => glow.addIncludedOnlyMesh(m)); }

    // ---- 影 ----
    let shadows = null;
    try {
      shadows = new B.ShadowGenerator(1024, sun);
      shadows.useBlurExponentialShadowMap = true; shadows.blurKernel = 16; shadows.darkness = night ? 0.45 : 0.35;
      sun.shadowMinZ = 1; sun.shadowMaxZ = 300;
    } catch (e) { shadows = null; }
    sun.autoUpdateExtends = true;

    return {
      night, ground, shadows, drawScoreboard,
      addShadowCaster(m) { if (shadows) shadows.addShadowCaster(m, true); },
      fenceDist,
    };
  }

  root.Stadium = { build, fenceDist, MOUND, B45, BASE };
})(window);
