/* 3D表示：選手・ボール・バット・カメラ・守備と走塁の演出。球場は stadium.js。
   座標：本塁=原点、+z=中堅方向、+x=一塁側、y=上。単位はメートル。 */
(function (root) {
  "use strict";
  // 球種ごとの変化量（右投手、捕手から見て。h：腕の側＋、v：ホップ＋／落ち－。単位m、重力の落ちは含まない）
  // n：曲がり方（2＝ふつうの放物線、大きいほど手元で鋭く、小さいほど早くから大きく曲がる）
  const MOVE = {
    "ストレート": { h: 0.18, v: 0.40, n: 2 },        // 落ちにくい（ホップ）
    "シュート": { h: 0.35, v: 0.18, n: 2.2 },        // 腕の側へ食い込む
    "シンカー": { h: 0.38, v: 0.0, n: 2.8 },         // 腕の側へ曲がりながら手元で沈む
    "チェンジアップ": { h: 0.30, v: 0.05, n: 2.5 },  // 遅く来て、腕の側へ抜けながら落ちる
    "フォーク": { h: 0.06, v: -0.12, n: 3.4 },       // まっすぐ来て、手元でストンと落ちる
    "カットボール": { h: -0.09, v: 0.2, n: 3.8 },    // ほぼまっすぐ、最後に少しだけ横へ
    "スライダー": { h: -0.2, v: 0.0, n: 2.9 },       // 手元で鋭く横へ滑る
    "カーブ": { h: -0.2, v: -0.38, n: 1.7 },         // 早くから大きな弧を描いて落ちる
  };
  const BALL_S = 1.7;   // 球の大きさ（実物の1.7倍）
  const ZW = 0.25, ZH = 0.24, ZY = 0.56;  // ゾーン座標→世界座標（半幅・半高・中心高さ）。2〜3頭身の打者のひざ〜胸
  const MOUND = 18.44, B45 = 19.4;
  const BASES = [[0, 0], [B45, B45], [0, 2 * B45], [-B45, B45], [0, 0]]; // 本塁,一,二,三,本塁
  const FIELD_HOME = (root.PlaySim && root.PlaySim.POS) || { P: [0, 18.6], C: [0, -1.0], "1B": [20.5, 24.5], "2B": [10, 35.5], SS: [-10.5, 35.5], "3B": [-19, 23.5], LF: [-33, 80], CF: [0, 94], RF: [33, 80] };
  // ファミコン風の描き方（on=false で通常の解像度）
  const RETRO = { on: true, w: 256, h: 224, plX: 2 };
  const MGR_LAYER = 0x20000000;   // 左上の小窓（監督）だけに映すもの   // plX：選手だけ球場の何倍の細かさで描くか
  const NES = [0x7C7C7C, 0x0000FC, 0x0000BC, 0x4428BC, 0x940084, 0xA80020, 0xA81000, 0x881400, 0x503000, 0x007800, 0x006800, 0x005800, 0x004058, 0x000000,
    0xBCBCBC, 0x0078F8, 0x0058F8, 0x6844FC, 0xD800CC, 0xE40058, 0xF83800, 0xE45C10, 0xAC7C00, 0x00B800, 0x00A800, 0x00A844, 0x008888,
    0xF8F8F8, 0x3CBCFC, 0x6888FC, 0x9878F8, 0xF878F8, 0xF85898, 0xF87858, 0xFCA044, 0xF8B800, 0xB8F818, 0x58D854, 0x58F898, 0x00E8D8, 0x787878,
    0xA4E4FC, 0xB8B8F8, 0xD8B8F8, 0xF8B8F8, 0xF8A4C0, 0xF0D0B0, 0xFCE0A8, 0xF8D878, 0xD8F878, 0xB8F8B8, 0xB8F8D8, 0x00FCFC, 0xF8D8F8]
    .flatMap(c => [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255]);
  const zoneToWorld = (x, y) => ({ x: x * ZW, y: ZY + y * ZH });
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

  function create(canvas, opts) {
    if (typeof BABYLON === "undefined" || typeof Stadium === "undefined") return null;
    opts = opts || {};
    const B = BABYLON, V = (x, y, z) => new B.Vector3(x, y, z);
    let engine;
    try { engine = new B.Engine(canvas, !RETRO.on, { preserveDrawingBuffer: false, stencil: true, antialias: !RETRO.on }, !RETRO.on); }
    catch (e) { return null; }
    // 画面がカクつくとき（1秒あたりのコマ数が少ないとき）は、描く細かさを自動で少し下げる（戻せるときは戻す）
    const quality = { level: 1, low: 0, high: 0 };
    // ファミコン風：内部の解像度を約256×224まで落として描き、拡大はドットのまま（CSS の pixelated）
    const setScale = () => {
      if (!RETRO.on) { engine.setHardwareScalingLevel(1 / Math.min(2, window.devicePixelRatio || 1)); return; }
      // 選手は球場の2倍の細かさで描くので、画面は 512×448 相当で作り、球場だけ半分の粗さに落とす
      const w = canvas.clientWidth || 256, h = canvas.clientHeight || 224, k = RETRO.plX || 1;
      engine.setHardwareScalingLevel(Math.max(1 / k, Math.min(w / RETRO.w, h / RETRO.h) / k) * quality.level);
    };
    setScale();
    if (RETRO.on) canvas.style.imageRendering = "pixelated";
    const scene = new B.Scene(engine);
    scene.clearColor = new B.Color4(0, 0, 0, 1);
    const stadium = Stadium.build(scene, { retro: RETRO.on, night: !!opts.night, park: opts.park, fill: opts.fill, homeColor: opts.homeColor, awayColor: opts.awayColor });
    // 球場を軽く：動かないものは同じ材質ごとに1つにまとめ（描く回数を減らす）、位置の計算も止める。見た目は変わらない
    (function bakeStadium() {
      const groups = new Map();
      for (const m of scene.meshes.slice()) {
        if (!m.material || m.skeleton || m === stadium.ground || m.getClassName() !== "Mesh" || !m.getTotalVertices() || m.isAnInstance) continue;
        if (m.material.getClassName && m.material.getClassName() === "MultiMaterial") continue;
        const key = m.material.uniqueId + "|" + (m.isVisible ? 1 : 0) + "|" + m.isEnabled() + "|" + (m.receiveShadows ? 1 : 0) + "|" + (m.renderingGroupId || 0);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(m);
      }
      for (const list of groups.values()) {
        if (list.length < 2) continue;
        try {
          const kinds = list.map(m => m.getVerticesDataKinds().sort().join(","));
          if (kinds.some(k => k !== kinds[0])) continue;   // 頂点の情報の種類が違うものはまとめない
          const mm = B.Mesh.MergeMeshes(list, true, true, undefined, false, false);
          if (mm) { mm.isPickable = false; mm.freezeWorldMatrix(); }
        } catch (e) { }
      }
      for (const m of scene.meshes) { if (!m.skeleton) { m.isPickable = false; if (m !== stadium.ground) m.freezeWorldMatrix(); } m.doNotSyncBoundingInfo = true; }
      scene.skipPointerMovePicking = true;
    })();

    // ---- カメラ ----
    const cam = new B.FreeCamera("cam", V(0, 2.4, -5.6), scene);
    cam.minZ = 0.05; cam.maxZ = 2000; cam.fov = 0.82;
    // ファミコンの色数：画面の色をファミコンのパレット（約54色）のいちばん近い色に置き換える
    if (RETRO.on && B.PostProcess && B.Effect) {
      B.Effect.ShadersStore.nesPalFragmentShader = `precision highp float;
varying vec2 vUV; uniform sampler2D textureSampler; uniform vec3 pal[${NES.length / 3}];
void main(void) {
  vec3 c = texture2D(textureSampler, vUV).rgb;
  // 明るさ（Y）と色み（U,V）に分けて比べ、色みのずれを重く見る（砂色が灰色にならないように）
  mat3 yuv = mat3(0.299, -0.147, 0.615, 0.587, -0.289, -0.515, 0.114, 0.436, -0.100);
  vec3 a = yuv * c;
  float best = 1e9; vec3 bc = c;
  for (int i = 0; i < ${NES.length / 3}; i++) { vec3 d = a - yuv * pal[i]; float e = d.x * d.x + 2.5 * (d.y * d.y + d.z * d.z); if (e < best) { best = e; bc = pal[i]; } }
  gl_FragColor = vec4(bc, 1.0);
}`;
      // 球場：画面の 1/plX の大きさで描いてパレットに合わせる（ここで粗いドットになる）
      const pp = new B.PostProcess("nesPal", "nesPal", ["pal"], null, 1 / RETRO.plX, cam, B.Texture.NEAREST_SAMPLINGMODE, engine);
      pp.onApply = e => e.setArray3("pal", NES);
      // 選手（とボール・バット）：別のカメラで画面いっぱいの細かさで描き、上に重ねる
      if (RETRO.plX > 1) {
        const PL = 0x10000000;
        const camPl = new B.FreeCamera("camPl", cam.position.clone(), scene);
        camPl.layerMask = PL;
        let plRT = null;
        const makeRT = () => {
          if (plRT) { scene.customRenderTargets.splice(scene.customRenderTargets.indexOf(plRT), 1); plRT.dispose(); }
          plRT = new B.RenderTargetTexture("plRT", { width: engine.getRenderWidth(), height: engine.getRenderHeight() }, scene, false, true, B.Constants.TEXTURETYPE_UNSIGNED_BYTE, false, B.Texture.NEAREST_SAMPLINGMODE);
          plRT.activeCamera = camPl;
          plRT.clearColor = new B.Color4(0, 0, 0, 0);
          plRT.renderListPredicate = m => m.layerMask === PL;
          scene.customRenderTargets.push(plRT);
        };
        makeRT();
        engine.onResizeObservable.add(() => makeRT());
        // どのメッシュが選手か：選手の根元（_plRoot）につながっているもの、ボールとバット
        const maskOf = m => { for (let n = m; n; n = n.parent) { if (n._mgrRoot) return MGR_LAYER; if (n._plRoot) return PL; } return 0x0FFFFFFF; };
        scene.onBeforeRenderObservable.add(() => {
          // 親が変わったメッシュだけ調べ直す（毎フレーム全部をたどらない）
          for (const m of scene.meshes) { if (m._maskP === m.parent && m._maskC != null) continue; m._maskP = m.parent; m._maskC = maskOf(m); if (m.layerMask !== m._maskC) m.layerMask = m._maskC; }
          camPl.position.copyFrom(cam.position); camPl.rotation.copyFrom(cam.rotation);
          if (cam.rotationQuaternion) { camPl.rotationQuaternion = cam.rotationQuaternion.clone(); }
          camPl.fov = cam.fov; camPl.minZ = cam.minZ; camPl.maxZ = cam.maxZ;
        });
        B.Effect.ShadersStore.plMixFragmentShader = `precision highp float;
varying vec2 vUV; uniform sampler2D textureSampler; uniform sampler2D plSampler; uniform vec3 pal[${NES.length / 3}];
void main(void) {
  vec4 bg = texture2D(textureSampler, vUV);
  vec4 p = texture2D(plSampler, vUV);
  if (p.a < 0.02) { gl_FragColor = vec4(bg.rgb, 1.0); return; }
  vec3 c = p.rgb / max(p.a, 0.001);
  mat3 yuv = mat3(0.299, -0.147, 0.615, 0.587, -0.289, -0.515, 0.114, 0.436, -0.100);
  vec3 a = yuv * c; float best = 1e9; vec3 bc = c;
  for (int i = 0; i < ${NES.length / 3}; i++) { vec3 d = a - yuv * pal[i]; float e = d.x * d.x + 2.5 * (d.y * d.y + d.z * d.z); if (e < best) { best = e; bc = pal[i]; } }
  gl_FragColor = vec4(mix(bg.rgb, bc, p.a > 0.6 ? 1.0 : p.a), 1.0);
}`;
        const mixPP = new B.PostProcess("plMix", "plMix", ["pal"], ["plSampler"], 1.0, cam, B.Texture.NEAREST_SAMPLINGMODE, engine);
        mixPP.onApply = e => { e.setArray3("pal", NES); e.setTexture("plSampler", plRT); };
      }
      // テクスチャもぼかさずドットのまま（芝の縞の境目に中間色の線が出ないように）
      const crisp = () => scene.textures.forEach(t => { if (t.updateSamplingMode && t.samplingMode !== B.Texture.NEAREST_SAMPLINGMODE) t.updateSamplingMode(B.Texture.NEAREST_SAMPLINGMODE); });
      setTimeout(crisp, 500); setTimeout(crisp, 3000);
    }
    // 打撃・投球のカメラ：本塁の後ろやや上から（打者が手前に大きく映る）
    const BAT_CAM = { pos: V(0, 1.05, -3.7), target: V(0, 0.72, 18.4), fov: 0.64 };  // 打者のすぐ後ろの低い位置（9イニングス2013風）
    const FOV = 0.82;
    cam.position.copyFrom(BAT_CAM.pos); cam.setTarget(BAT_CAM.target);
    let camMode = "bat", shake = 0;
    const camGoal = { pos: BAT_CAM.pos.clone(), target: BAT_CAM.target.clone(), speed: 1, fov: BAT_CAM.fov };
    cam.fov = BAT_CAM.fov;
    let camTarget = BAT_CAM.target.clone();

    // ---- 素材 ----
    const mats = {};
    const mat = (hex, o) => {
      const key = hex + JSON.stringify(o || {});
      if (mats[key]) return mats[key];
      const m = new B.StandardMaterial("m" + key, scene);
      m.diffuseColor = B.Color3.FromHexString(hex);
      m.specularColor = new B.Color3(0.06, 0.06, 0.06);
      if (o && o.emissive) m.emissiveColor = B.Color3.FromHexString(o.emissive);
      if (o && o.alpha != null) m.alpha = o.alpha;
      return (mats[key] = m);
    };

    // ---- 人：players3d.js の選手モデル ----
    const model = PlayerModel.create(scene, null);   // 選手は影を落とさず、足元の丸い影で表す
    function makePerson(team, home, player, o) { const p = model.make(Object.assign({ team, home, player }, o || {})); if (p && p.root) { p.root._plRoot = true; bakePerson(p); } return p; }
    // 選手を軽く：同じ骨（ノード）に付いた同じ材質の小物（ぼうし・まゆ・グラブの部品など）を1つにまとめる。見た目と動きは変わらない
    function bakePerson(p) {
      const groups = new Map();
      for (const m of p.root.getChildMeshes(false)) {
        if (m.skeleton || m === p.blob || !m.material || !m.parent || m.isAnInstance || m.getClassName() !== "Mesh" || !m.getTotalVertices()) continue;
        if (m.getChildren().length) continue;
        const key = m.parent.uniqueId + "|" + m.material.uniqueId + "|" + (m.renderOutline ? 1 : 0) + "|" + (m.outlineWidth || 0) + "|" + m.getVerticesDataKinds().sort().join(",") + "|" + m.isEnabled() + "|" + m.isVisible;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(m);
      }
      for (const list of groups.values()) {
        if (list.length < 2) continue;
        const P = list[0].parent, f = list[0];
        const props = { renderOutline: f.renderOutline, outlineColor: f.outlineColor, outlineWidth: f.outlineWidth, isPickable: false };
        try {
          list.forEach(m => { m.parent = null; m.computeWorldMatrix(true); });   // 骨から外すと、骨から見た位置がそのまま残る
          const mm = B.Mesh.MergeMeshes(list, true, true, undefined, false, false);
          if (mm) { mm.parent = P; Object.assign(mm, props); }
          else list.forEach(m => { m.parent = P; });
        } catch (e) { list.forEach(m => { if (!m.isDisposed()) m.parent = P; }); }
      }
    }

    // ---- バット（グリップエンド→細いグリップ→太い打球部） ----
    function makeBat(color) {
      const prof = [[0.0, 0.0], [0.028, 0.0], [0.03, 0.012], [0.016, 0.03], [0.0135, 0.06], [0.0135, 0.3], [0.019, 0.46], [0.029, 0.6], [0.0335, 0.7], [0.034, 0.82], [0.031, 0.845], [0.0, 0.85]];
      const shape = prof.map(([r, y]) => V(r, y, 0));
      const bmesh = B.MeshBuilder.CreateLathe("bat", { shape, tessellation: 20, sideOrientation: B.Mesh.DOUBLESIDE }, scene); bmesh._plRoot = true;
      const tex = new B.DynamicTexture("batT", { width: 64, height: 256 }, scene, true);
      const c = tex.getContext();
      c.fillStyle = color; c.fillRect(0, 0, 64, 256);
      for (let i = 0; i < 40; i++) { c.strokeStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.08})`; c.lineWidth = 1; c.beginPath(); const x = Math.random() * 64; c.moveTo(x, 0); c.bezierCurveTo(x + 4, 80, x - 4, 170, x + 2, 256); c.stroke(); }
      c.fillStyle = "#111"; c.fillRect(0, 200, 64, 56); // グリップテープ
      tex.update();
      const m = new B.StandardMaterial("batM", scene); m.diffuseTexture = tex; m.specularColor = new B.Color3(0.35, 0.3, 0.25); m.specularPower = 48;
      bmesh.material = m;
      stadium.addShadowCaster(bmesh);
      const tip = new B.TransformNode("batTip", scene); tip.parent = bmesh; tip.position.y = 0.8;
      return { mesh: bmesh, tip };
    }

    // ---- ボール（縫い目つき） ----
    const ballTex = new B.DynamicTexture("ballT", { width: 256, height: 128 }, scene, true);
    {
      const c = ballTex.getContext(); c.fillStyle = "#f7f5ee"; c.fillRect(0, 0, 256, 128);
      for (const off of [0, 128]) {
        const sg = off ? -1 : 1;
        c.strokeStyle = "#c62828"; c.lineWidth = 3; c.beginPath();
        for (let x = 0; x <= 128; x += 2) { const y = 64 + Math.sin((x / 128) * Math.PI * 2) * 34 * sg; x ? c.lineTo(off + x, y) : c.moveTo(off + x, y); }
        c.stroke();
        c.lineWidth = 1.5;
        for (let x = 4; x < 128; x += 7) { const y = 64 + Math.sin((x / 128) * Math.PI * 2) * 34 * sg; c.beginPath(); c.moveTo(off + x - 3, y - 4); c.lineTo(off + x + 3, y + 4); c.stroke(); }
      }
      ballTex.update();
    }
    const ball = B.MeshBuilder.CreateSphere("ball", { diameter: 0.075 * BALL_S, segments: 14 }, scene); ball._plRoot = true;   // ドットの画面でも見えるよう大きめ
    const ballM = new B.StandardMaterial("ballM", scene); ballM.diffuseTexture = ballTex; ballM.emissiveColor = new B.Color3(0.35, 0.35, 0.35); ballM.specularColor = new B.Color3(0.2, 0.2, 0.2);
    ball.material = ballM; ball.isVisible = false;
    stadium.addShadowCaster(ball);
    const ballShadow = B.MeshBuilder.CreateDisc("bsh", { radius: 0.09, tessellation: 16 }, scene);
    ballShadow.rotation.x = Math.PI / 2; ballShadow.material = mat("#000000", { alpha: 0.55 }); ballShadow.isVisible = false;
    const trailM = new B.StandardMaterial("trailM", scene);
    trailM.emissiveColor = new B.Color3(1, 1, 1); trailM.diffuseColor = new B.Color3(1, 1, 1); trailM.alpha = 0.45; trailM.disableLighting = true; trailM.backFaceCulling = false;
    let trail = null;
    function startTrail(len, dia) {
      stopTrail();
      if (!B.TrailMesh) return;
      trail = new B.TrailMesh("trail", ball, scene, dia || 0.06, len || 40, true);
      trail.material = trailM;
    }
    function stopTrail() { if (trail) { trail.dispose(); trail = null; } }

    // ---- 選手 ----
    let pitcher = null, batter = null, bat = null, batTrail = null, handBall = null, dbgPitchPose = null, dbgK = null, pitchPoseToken = 0;
    let fielders = {}; let runners = [];
    let offUni = "#9aa4b5", offCap = "#333", defTeam = null, defHome = false;
    // 打ったあとの画面（ファミスタ風の2D）
    const USE_2D = false;   // 打ったあとはパワプロのような3D（本塁の後ろ上空から打球を追う）
    const field2d = USE_2D && root.Field2D && canvas.parentElement ? Field2D.create(canvas.parentElement) : null;
    const park2d = (() => { const pk = opts.park || (root.PlaySim && PlaySim.PARKS.generic); return pk && root.PlaySim && PlaySim.makeFence ? { key: pk.key, fenceDist: PlaySim.makeFence(pk), fenceH: pk.fenceH } : null; })();
    const disposePerson = p => { if (p) p.root.dispose(false, false); };
    const HOME_UNI = "#f2f2ee", AWAY_UNI = "#9aa4b5";

    // def/off: { team, home(bool), players: { P, C, 1B, ... } }
    let offTeam = null, offHome = false, batterPlayer = null, bullpenGuys = [];
    function setTeams(def, off) {
      offTeam = off.team; offHome = off.home; defTeam = def.team; defHome = def.home;
      for (const k in fielders) disposePerson(fielders[k]);
      fielders = {}; homesKey = "";
      for (const [k, [x, z]] of Object.entries(FIELD_HOME)) {
        const pl = def.players ? def.players[k] : null;
        const f = makePerson(def.team, def.home, pl, { glove: true, catcherGear: k === "C", firstBase: k === "1B" });
        f.key = k; f.home = { x, z }; f.name = pl ? pl.name : "";
        fielders[k] = f;
      }
      pitcher = fielders.P;
      resetFielders();
      // ブルペンで投げる救援投手（守備側は三塁側、攻撃側は一塁側）
      for (const bp of bullpenGuys) { disposePerson(bp.p); disposePerson(bp.c); }
      bullpenGuys = [];
      (stadium.bullpens || []).forEach(b => {
        const isDef = b.side < 0;
        const team = isDef ? def.team : off.team, home = isDef ? def.home : off.home;
        const rel = isDef ? def.reliever : off.reliever;
        const p = makePerson(team, home, rel || null, { glove: true });
        p.root.position.set(b.mound[0], 0.22, b.mound[1]);
        p.root.rotation.y = Math.atan2(b.plate[0] - b.mound[0], b.plate[1] - b.mound[1]);
        const c = makePerson(team, home, null, { glove: true, catcherGear: true });
        c.root.position.set(b.plate[0], 0, b.plate[1]);
        c.root.rotation.y = p.root.rotation.y + Math.PI; crouch(c, 1);
        bullpenGuys.push({ p, c, t0: Math.random() * 4000 });
      });
      if (camMode === "bat") fielders.C.root.setEnabled(false);
      batterPlayer = null;
      if (!bat) { bat = makeBat(["#c9a06a", "#5a3620", "#1a1a1a"][Math.floor(Math.random() * 3)]); bat.mesh.scaling.set(BAT_W, BAT_S, BAT_W); }
    }
    function setBatter(player) {
      if (batter && batterPlayer === player) { layoutBatter(); return; }
      batterPlayer = player;
      batterLeft = player && player.bats === "左";
      if (bat) bat.mesh.parent = null;
      disposePerson(batter);
      batter = makePerson(offTeam, offHome, player, { batter: true });
      layoutBatter();
    }
    // 守備シフト：野手の立ち位置を変える（map が null なら定位置）
    let homesKey = "";
    function setHomes(map) {
      const key = map ? JSON.stringify(map) : "";
      if (key === homesKey || flying) return;
      homesKey = key;
      for (const [k, f] of Object.entries(fielders)) { const src = (map && map[k]) || FIELD_HOME[k]; if (src) f.home = { x: src[0], z: src[1] }; }
      resetFielders();
    }
    function resetFielders() {
      for (const f of Object.values(fielders)) {
        standStill(f);
        f.root.position.set(f.home.x, f.key === "P" ? 0.24 : 0, f.home.z);
        f.root.rotation.y = f.key === "C" ? 0 : f.key === "P" ? Math.PI : Math.atan2(-f.home.x, -f.home.z);
        if (f.key === "C") crouch(f, 1); else if (f.key !== "P") crouch(f, 0.35);
      }
    }
    function crouch(p, k) {
      p.hips.position.y = (p.hipY || 0.95) - 0.38 * k * (p.legK || 1);
      for (const l of p.legs) { l.thigh.rotation.x = -1.2 * k; l.knee.rotation.x = 1.9 * k; }
      p.spine.rotation.x = 0.25 * k;
    }
    let batterLeft = false;
    // 構え
    // 打者の姿勢：構え→（投手の足上げで）足を上げて引く→踏み出し→スイング／見送り
    const batBase = () => { const s = batterLeft ? 1 : -1; return { ry: -s * Math.PI / 2, x: s * 0.82, z: 0.1 }; };
    let batLoad = 0;   // 0..1：トップ（手を捕手側へ引く）
    function batterPose(pose) { if (batter) Poses.apply(batter, pose, batterLeft, batBase()); }
    function layoutBatter() {
      if (!batter) return;
      batter.root.position.y = 0;
      batterPose(Poses.BAT.stance);
      batMode = "swing"; buntK = 0; batLoad = 0;
      if (bat) setBatPose(0);
      batterHold = true;
    }
    // 投球に合わせた打者の準備動作（投手の足上げ→踏み出し）。windup: リリースまでの時間（ms）
    let batterPrepToken = 0;
    function batterPrep(windup) {
      if (!batter || batMode === "bunt") return;
      const tok = ++batterPrepToken, t0 = performance.now();
      const P = Poses.BAT;
      const keys = [[0, P.stance], [0.35, P.stance], [0.62, P.load], [0.95, P.stride]];
      const step = () => {
        if (tok !== batterPrepToken || batMode !== "swing" || swinging) return;
        const k = (performance.now() - t0) / windup;
        batterPose(Poses.sample(keys, Math.min(k, 0.95)));
        batLoad = k < 0.35 ? 0 : k < 0.62 ? (k - 0.35) / 0.27 : 1;
        if (bat) setBatPose(0);
        if (k < 0.95) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
    // 見送ったとき：踏み出したまま少し止まってから構えに戻る
    function batterRelax(delay) {
      const tok = batterPrepToken;
      setTimeout(() => {
        if (tok !== batterPrepToken || swinging || batMode !== "swing") return;
        const t0 = performance.now(), P = Poses.BAT;
        const step = () => {
          if (tok !== batterPrepToken || swinging) return;
          const k = Math.min(1, (performance.now() - t0) / 450);
          batterPose(Poses.lerp(P.stride, P.stance, k * k * (3 - 2 * k)));
          batLoad = 1 - k; if (bat) setBatPose(0);
          if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }, delay || 0);
    }
    let swinging = false;
    // ---- バットを両手で握る：バットの位置を決め、腕は両手がグリップに届くよう計算する（2関節のIK） ----
    let batterHold = false;
    const Q = B.Quaternion;
    // スイングのキー（打者の立ち位置から見たワールド座標。+z が投手、px が本塁の方向）
    // バットは水平に回る：捕手側を向く→本塁の方→投手の方→体の後ろへ巻きつく
    let batAim = null;   // 今の投球の到達点（芯をここに合わせる）
    const BAT_S = 1.1, BAT_W = 1.6;  // ファミスタ風：長さ1.1倍・太さ1.6倍の大きなバット
    const SWEET = 0.66 * BAT_S;  // グリップから芯までの距離（m）
    // スイングの軌道（時刻 r と、打者の立ち位置から見た手元の位置 k・バットの向き d）。右打ち：+x が本塁、+z が投手、-z が捕手
    // 0 トップ → 0.2 ヘッドを残して手元が先に出る（バットは寝て捕手を向く）→ 0.35 ヘッドが回り始める → 0.5 インパクト
    // → 0.65 両腕を投手の方へ伸ばす → 0.8 手首を返す → 1 前の肩の上で振り切る → 1.35 その形で止まる → 1.65 バットを下ろす → 2 構えに戻る
    const STANCE_KEY = px => ({ k: V(px * 0.16, 1.38, -0.2), d: V(-px * 0.15, 1, -0.45) });
    const TOP_KEY = px => ({ k: V(px * 0.12, 1.41, -0.32), d: V(-px * 0.15, 0.8, -0.75) });
    function batKeys() {
      const px = batterLeft ? -1 : 1;
      const st = STANCE_KEY(px), top = TOP_KEY(px);
      const ks = [
        { r: 0, k: B.Vector3.Lerp(st.k, top.k, batLoad), d: B.Vector3.Lerp(st.d, top.d, batLoad) },
        { r: 0.2, k: V(px * 0.14, 1.08, -0.06), d: V(px * 0.05, 0.3, -1) },
        { r: 0.35, k: V(px * 0.24, 0.99, 0.14), d: V(px * 0.8, 0.05, -0.6) },
        { r: 0.5, k: V(px * 0.3, 1.0, 0.28), d: V(px * 1, -0.08, 0.12) },
        { r: 0.65, k: V(px * 0.2, 1.02, 0.46), d: V(px * 0.3, 0.05, 0.95) },
        { r: 0.8, k: V(-px * 0.02, 1.2, 0.36), d: V(-px * 0.7, 0.25, 0.65) },
        { r: 1, k: V(-px * 0.12, 1.46, 0.06), d: V(-px * 0.35, -0.45, -0.82) },
        { r: 1.35, k: V(-px * 0.12, 1.44, 0.06), d: V(-px * 0.3, -0.5, -0.8) },
        { r: 1.65, k: V(px * 0.06, 1.0, 0.18), d: V(px * 0.55, -0.7, 0.35) },
        { r: 2, k: st.k, d: st.d },
      ];
      // 体の大きさ（2〜3頭身なら肩が低く腕が短い）に合わせて手元の位置を縮める
      const bk = batter && batter.bodyK;
      if (bk) for (const q of ks) q.k = V(q.k.x * bk.a, q.k.y * bk.y, q.k.z * bk.a);
      if (batAim && batter) {
        // インパクト：バットの芯が球の通る位置に来るよう、手元の位置を逆算する（低めはヘッドを下げる）
        const tilt = clamp((1.0 - batAim.y) * 0.9, -0.25, 0.6);
        const d = V(px, -tilt, 0.12).normalize();
        const ball = V(batAim.x, batAim.y, 0.25);
        const hands = ball.subtract(d.scale(SWEET)).subtract(batter.root.position);
        ks[3].k = hands; ks[3].d = d;
        ks[2].k = B.Vector3.Lerp(ks[2].k, hands, 0.5); ks[2].d = V(px * 0.8, -tilt * 0.6, -0.6);
      }
      return ks;
    }
    const BUNT_KEY = px => ({ k: V(px * 0.38, 1.12, 0.32), d: V(px * 1, 0.25, 0.05) });
    let batMode = "swing", buntK = 0;
    // 手元はなめらかな曲線（Catmull-Rom）、バットの向きは回転の補間
    const cr = (p0, p1, p2, p3, t) => {
      const t2 = t * t, t3 = t2 * t;
      return p1.scale(2).add(p2.subtract(p0).scale(t)).add(p0.scale(2).subtract(p1.scale(5)).add(p2.scale(4)).subtract(p3).scale(t2)).add(p1.scale(3).subtract(p0).subtract(p2.scale(3)).add(p3).scale(t3)).scale(0.5);
    };
    function setBatPose(r, lift) {
      if (!bat || !batter) return;
      bat.mesh.parent = null;
      let pos, qd;
      if (batMode === "bunt") {
        const px = batterLeft ? -1 : 1, A = STANCE_KEY(px), Bk = BUNT_KEY(px);
        const bk = batter.bodyK || { a: 1, y: 1 }, sc = v => V(v.x * bk.a, v.y * bk.y, v.z * bk.a);
        pos = B.Vector3.Lerp(sc(A.k), sc(Bk.k), buntK);
        const qa = Q.Identity(), qb = Q.Identity();
        Q.FromUnitVectorsToRef(V(0, 1, 0), A.d.normalizeToNew(), qa); Q.FromUnitVectorsToRef(V(0, 1, 0), Bk.d.normalizeToNew(), qb);
        qd = Q.Slerp(qa, qb, buntK);
      } else {
        const ks = batKeys(); r = clamp(r, 0, 2);
        let i = 0; while (i < ks.length - 2 && r > ks[i + 1].r) i++;
        const A = ks[i], Bk = ks[i + 1], f = clamp((r - A.r) / (Bk.r - A.r), 0, 1);
        pos = cr(ks[Math.max(0, i - 1)].k, A.k, Bk.k, ks[Math.min(ks.length - 1, i + 2)].k, f);
        if (lift && r <= 1) pos.y += lift * Math.sin(r * Math.PI) * 0.12;
        const qa = Q.Identity(), qb = Q.Identity();
        Q.FromUnitVectorsToRef(V(0, 1, 0), A.d.normalizeToNew(), qa); Q.FromUnitVectorsToRef(V(0, 1, 0), Bk.d.normalizeToNew(), qb);
        qd = Q.Slerp(qa, qb, f);
      }
      bat.mesh.position = batter.root.position.add(pos);
      bat.mesh.rotationQuaternion = qd;
    }
    const GRIP_LOW = 0.05, GRIP_HIGH = 0.135, PALM = 0.05;
    function solveArm(person, arm, targetW, pole) {
      const sp = arm.sh.parent;
      sp.computeWorldMatrix(true);
      const inv = sp.getWorldMatrix().clone().invert();
      const T = B.Vector3.TransformCoordinates(targetW, inv);   // 背骨から見た目標
      const S = arm.sh.position;
      const r1 = arm.el.position, r2 = arm.hand.position;
      const sc = arm.sh.scaling.x, L1 = r1.length() * sc, L2 = (r2.length() + PALM) * sc;
      let D = T.subtract(S); let d = D.length();
      d = clamp(d, Math.abs(L1 - L2) + 0.01, L1 + L2 - 0.005);
      const u = D.normalize();
      let v = pole.subtract(u.scale(B.Vector3.Dot(pole, u)));
      if (v.length() < 1e-4) v = V(0, -1, 0); v.normalize();
      const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
      const E = S.add(u.scale(a)).add(v.scale(h));
      const Hp = S.add(u.scale(d));
      const q1 = Q.Identity();
      Q.FromUnitVectorsToRef(r1.normalizeToNew(), E.subtract(S).normalize(), q1);
      arm.sh.rotationQuaternion = q1;
      // 前腕：肩の回転を戻した座標で向きを合わせる
      const fw = Hp.subtract(E).normalize();
      const fl = B.Vector3.Zero(); fw.rotateByQuaternionToRef(Q.Inverse(q1), fl);
      const q2 = Q.Identity();
      Q.FromUnitVectorsToRef(r2.normalizeToNew(), fl.normalize(), q2);
      arm.el.rotationQuaternion = q2;
    }
    function holdBat() {
      if (!batterHold || !batter || !bat || !batter.root.isEnabled()) return;
      const rr = batterLeft ? -1 : 1;
      const wm = bat.mesh.computeWorldMatrix(true);
      const low = B.Vector3.TransformCoordinates(V(0, GRIP_LOW, 0), wm), high = B.Vector3.TransformCoordinates(V(0, GRIP_HIGH + (batMode === "bunt" ? buntK * 0.33 : 0), 0), wm);
      // 下の手（投手側の手）＝右打者は左手
      const bottom = batter.arms[rr > 0 ? 0 : 1], top = batter.arms[rr > 0 ? 1 : 0];
      solveArm(batter, bottom, low, V(-rr * 0.3, -1, 0.1));
      solveArm(batter, top, high, V(rr * 0.9, -0.8, -0.1));
    }
    // ---- アニメーション管理 ----
    let timeScale = 1;
    const tasks = [];
    scene.onBeforeRenderObservable.add(() => {
      const now = performance.now();
      for (let i = tasks.length - 1; i >= 0; i--) {
        const t = tasks[i];
        t.elapsed = (t.elapsed || 0) + (now - (t.last || now)) * (t.scaled ? timeScale : 1);
        t.last = now;
        const k = clamp(t.elapsed / t.dur, 0, 1);
        t.step(k);
        if (k >= 1) { tasks.splice(i, 1); t.done && t.done(); }
      }
      holdBat();
      // ブルペンの投球（約5秒ごと）
      for (const g of bullpenGuys) {
        const k = ((now + g.t0) % 5000) / 1100;
        const a = g.p.arms[1];
        if (k < 1) {
          const up = k < 0.45 ? ease(k / 0.45) : 1 - ease((k - 0.45) / 0.55);
          g.p.legs[0].thigh.rotation.x = -1.3 * up; g.p.legs[0].knee.rotation.x = 1.4 * up;
          a.sh.rotation.x = k < 0.6 ? 1.2 * ease(k / 0.6) : 1.2 - 3.4 * ease((k - 0.6) / 0.4);
          g.p.spine.rotation.x = k > 0.6 ? 0.45 * ease((k - 0.6) / 0.4) : 0;
        } else if (k < 1.6) { const r = (k - 1) / 0.6; a.sh.rotation.x = -2.2 * (1 - r); g.p.spine.rotation.x = 0.45 * (1 - r); }
      }
      const sp = camGoal.speed;
      cam.position = B.Vector3.Lerp(cam.position, camGoal.pos, clamp(0.12 * sp, 0, 1));
      camTarget = B.Vector3.Lerp(camTarget, camGoal.target, clamp(0.14 * sp, 0, 1));
      cam.fov += (camGoal.fov - cam.fov) * clamp(0.12 * sp, 0, 1);
      if (shake > 0.001) { cam.position.x += (Math.random() - 0.5) * shake; cam.position.y += (Math.random() - 0.5) * shake; shake *= 0.85; }
      cam.setTarget(camTarget);
    });
    const anim = (dur, step, scaled) => new Promise(res => tasks.push({ dur, step, done: res, scaled: scaled !== false }));
    const wait = ms => anim(ms, () => { });
    engine.runRenderLoop(() => scene.render());
    setInterval(() => {
      if (document.hidden || !canvas.clientWidth) return;
      const fps = engine.getFps();
      if (fps < 45 && quality.level < 1.6) { if (++quality.low >= 2) { quality.level = Math.min(1.6, quality.level + 0.2); quality.low = 0; setScale(); engine.resize(); } }
      else quality.low = 0;
      if (fps > 58 && quality.level > 1) { if (++quality.high >= 6) { quality.level = Math.max(1, quality.level - 0.2); quality.high = 0; setScale(); engine.resize(); } }
      else quality.high = 0;
    }, 1000);
    const onResize = () => { setScale(); engine.resize(); layoutMgrCam(); };
    window.addEventListener("resize", onResize);

    let camLock = false;   // 確認用：debugCam で固定したカメラを動かさない
    function setCam(mode, pos, target, speed, fov) { if (camLock && mode !== "dbg") return; camMode = mode; camGoal.pos = pos; camGoal.target = target; camGoal.speed = speed || 1; camGoal.fov = fov || FOV; }
    // 縦持ちのときは打者が画面に収まるよう広角にする
    const batFov = () => engine.getAspectRatio(cam) < 1 ? 1.1 : BAT_CAM.fov;
    const DEF_BALL_K = 2.6 / BALL_S;   // 守備の画面のボール：実際の2.6倍（以前は5.4倍。1.3倍では遠くで見えなくなる）
    function battingCam(instant) {
      ball.scaling.setAll(1);
      setCam("bat", BAT_CAM.pos.clone(), BAT_CAM.target.clone(), 1, batFov());
      if (fielders.C) fielders.C.root.setEnabled(false); // 打撃・投球中は捕手を隠して球を見やすく
      if (instant) { cam.position.copyFrom(BAT_CAM.pos); camTarget = BAT_CAM.target.clone(); cam.fov = batFov(); }
    }

    // ---- 投球：重力＋変化（マグヌス力）。終点はエンジンが決めたコース ----
    function pitchPath(pt, throws, R0) {
      const side = throws === "左" ? 1 : -1;
      const R = R0 || V(side * 0.55, 1.85, MOUND - 1.3);
      const end = zoneToWorld(pt.x, pt.y);
      const E = V(end.x, end.y, 0.2);
      const T = pt.flight / 1000;
      // 球種ごとの変化：量（MOVE、回転による変化）と曲がり方（n：大きいほど打者の手元で鋭く曲がる）
      const M = MOVE[pt.type] || MOVE["ストレート"];
      const k = (pt.type === "ストレート" ? 1 : 0.75 + (pt.brk || 3) * 0.08) * (pt.type === "ストレート" ? 1 : 1.25);
      const armDir = side;   // 腕の側＝リリースの側（右投手は捕手から見て左）
      // 回転による変化の総量（約0.42秒で M になる力を、この球の飛行時間で受けた分）
      const D = V(armDir * M.h * k, M.v * k, 0).scale(T * T / (0.42 * 0.42));
      const n = M.n || 2;
      // 本塁までの直線＋重力の弧（両端で0）＋回転の変化（u^n − u：はじめは小さく、手元で大きく）
      return { R, T, at: t => {
        const u = Math.max(0, t / T), f = Math.pow(u, n) - u;
        return R.add(E.subtract(R).scale(u)).add(D.scale(f)).add(V(0, -4.9 * (t * t - t * T), 0));
      } };
    }
    // 狙いのときに見せる変化球の道筋（画面の座標の点の列）
    function previewPath(pt, throws) {
      const fl = pt.type === "カーブ" ? 560 : pt.type === "ストレート" ? 420 : 470;
      const path = pitchPath(Object.assign({ flight: fl }, pt), throws);
      const out = [];
      for (let i = 0; i <= 16; i++) { const q = path.at(path.T * (0.25 + 0.75 * i / 16)); const p = project(q.x, q.y, q.z); if (!p.behind) out.push(p); }
      return out;
    }
    function throwPitch(pt, throws, windup) {
      battingCam(false);
      const path = pitchPath(pt, throws);
      { const e = zoneToWorld(pt.x, pt.y); batAim = { x: e.x, y: e.y }; }
      const side = throws === "左" ? 1 : -1;
      // 投球フォーム：セット（横向きで両手を胸の前）→足を上げる→踏み出してテイクバック（ひじを上げ、前腕を立てる）
      // →腰・肩の順に回してリリース（体を前に倒し、グラブ側へ傾ける）→腕を体の前へ振り下ろし、後ろ足が前へ→守備の構え
      if (pitcher) {
        const lefty = side > 0, P = Poses.PITCH;
        const base = { ry: Math.PI, x: pitcher.home ? pitcher.home.x : 0, z: pitcher.home ? pitcher.home.z : MOUND };
        // 着地からリリースまでは一瞬（実際は約0.15秒）
        // 参考動画（実際の投球）に合わせて：足を高く上げて一瞬止まり、大きく踏み出して、頭の上から投げる
        const keys = [[0, P.rest], [0.1, P.set], [0.24, P.set], [0.48, P.lift], [0.62, P.lift], [0.8, P.stride], [0.9, P.footContact], [0.955, P.layback], [1, P.release]];
        const follow = [[0, P.release], [0.16, P.follow], [0.45, P.followHold], [0.75, P.field]];
        const tok = ++pitchPoseToken;
        const pose = k => { if (tok !== pitchPoseToken) return; if (dbgK != null) k = dbgK; if (k > 1) { Poses.apply(pitcher, Poses.sample(follow, k - 1), lefty, base); return; } Poses.apply(pitcher, Poses.sample(keys, k), lefty, base); };
        dbgPitchPose = pose;
        anim(windup, pose, false)
          .then(() => anim(1050, k => { if (tok === pitchPoseToken && !flying) Poses.apply(pitcher, Poses.sample(follow, k * 0.75), lefty, base); }, false))
          .then(() => wait(600))
          .then(() => anim(500, k => { if (tok === pitchPoseToken && !flying) Poses.apply(pitcher, Poses.lerp(P.field, P.rest, k), lefty, base); }, false));
      }
      batterPrep(windup);
      if (batter && batMode === "swing") batterRelax(windup + pt.flight + 650);
      // 投げる手に球を持たせ、離した瞬間の手の位置から投げる
      let path2 = path;
      if (pitcher) {
        const arm = side > 0 ? pitcher.arms[0] : pitcher.arms[1];
        if (!handBall) { handBall = B.MeshBuilder.CreateSphere("hb", { diameter: 0.075 * BALL_S, segments: 8 }, scene); handBall._plRoot = true; handBall.material = ball.material; }
        handBall.parent = arm.hand; handBall.position.set(0, -0.075, 0.03); handBall.setEnabled(true);
      }
      const startAt = performance.now() + windup;
      setTimeout(() => {
        if (pitcher && handBall) {
          handBall.computeWorldMatrix(true);
          const H = handBall.getAbsolutePosition().clone();
          handBall.setEnabled(false);
          if (H.z > MOUND - 2.5 && H.y > 1.2) path2 = pitchPath(pt, throws, H);
        }
        const path = path2;
        // 球を見やすく：少し大きく黒い縁取り、軌跡を長く。変化球の軌跡は黄色
        ball.isVisible = true; ball.position.copyFrom(path.R); ball.scaling.setAll(1.3); ball.renderOutline = true; ball.outlineColor = new B.Color3(0.05, 0.05, 0.05); ball.outlineWidth = 0.01;
        trailM.emissiveColor = pt.type === "ストレート" ? new B.Color3(1, 1, 1) : new B.Color3(1, 0.85, 0.35); trailM.alpha = 0.7;
        startTrail(60, 0.075);
        const spin = pt.type === "ストレート" ? 0.9 : pt.type === "カーブ" ? -0.7 : 0.6;
        anim(pt.flight, k => {
          ball.position.copyFrom(path.at(k * path.T));
          ball.rotation.x += spin; ball.rotation.z += pt.dx * 0.4;
        }, false).then(() => setTimeout(() => { if (!flying) { ball.isVisible = false; stopTrail(); ball.scaling.setAll(1); ball.renderOutline = false; } trailM.emissiveColor = new B.Color3(1, 1, 1); trailM.alpha = 0.45; }, 300));   // 遅めに振ったときもバットが届くまで球を本塁上に残す
      }, windup);
      return startAt + pt.flight;
    }

    // ---- スイング：足を上げる→踏み込み→腰の回転→フォロースルー ----
    // タップした瞬間がほぼインパクト：振り出しは素早く（約60ms）、そのあと振り抜く
    const swingBody = () => { const P = Poses.BAT; return [[0, P.stride], [0.2, P.launch], [0.35, P.preContact], [0.5, P.contact], [0.65, P.extend], [1, P.finish], [1.35, P.finish], [1.65, P.relax], [2, P.stance]]; };
    function swing(kind, opt) {
      opt = opt || {};
      if (!batter || !bat) return Promise.resolve();
      const s = batterLeft ? -1 : 1;
      if (batTrail) { batTrail.dispose(); batTrail = null; }
      if (B.TrailMesh) { batTrail = new B.TrailMesh("batTrail", bat.tip, scene, 0.05, 22, true); batTrail.material = mat("#ffffff", { emissive: "#ffffff", alpha: 0.3 }); }
      batMode = "swing"; swinging = true; batterPrepToken++; batLoad = 1;   // トップの形から振り出す
      const lift = kind === "upper" ? -0.6 : kind === "down" ? 0.6 : 0;
      // 時間の割り当て：インパクトの瞬間（opt.contactAt）にバットの芯が球に届くよう、振り出しの速さを合わせる
      // （早く振り出したときはゆっくり、遅いときは素早く）。そのあと約0.25秒で振り切り、少し止まってから構えに戻る
      const BODY = swingBody();
      const tC = clamp((opt.contactAt || performance.now() + 70) - performance.now(), 40, 260);
      const D1 = tC + 230, D2 = 1200, kc = tC / D1;
      return anim(D1, k => {
        const t0 = opt.atImpact ? kc * 0.93 : 0, t = t0 + (1 - t0) * k;   // CPUはインパクト直前の形から
        // インパクトまでは加速しながら（ヘッドが走る）、そのあとはだんだん遅く
        const r = t < kc ? 0.5 * Math.pow(t / kc, 1.6) : 0.5 + 0.5 * (1 - Math.pow(1 - (t - kc) / (1 - kc), 2.2));
        batterPose(Poses.sample(BODY, r));
        setBatPose(r, lift);
      }, false).then(() => {
        setTimeout(() => { if (batTrail) { batTrail.dispose(); batTrail = null; } }, 200);
        if (!batter || !batter.root.isEnabled()) return;
        return anim(D2, k => { if (!batter.root.isEnabled()) return; const r = 1 + k; batterPose(Poses.sample(BODY, r)); setBatPose(r); }, false);
      }).then(() => { swinging = false; layoutBatter(); });
    }

    // ---- バントの構え：体を投手に向け、上の手をバットの芯の方へ滑らせる ----
    function squareBunt() {
      if (!batter || !bat) return;
      const s = batterLeft ? -1 : 1;
      batMode = "bunt";
      return anim(380, k => {
        buntK = ease(k);
        batter.root.rotation.y = s * Math.PI / 2 * (1 - 0.75 * buntK);
        batter.hips.position.y = (batter.hipY || 0.95) - (0.07 + 0.1 * buntK) * (batter.legK || 1);
        for (const l of batter.legs) { l.thigh.rotation.x = -0.25 - 0.35 * buntK; l.knee.rotation.x = 0.45 + 0.5 * buntK; }
        setBatPose(0);
      }, false);
    }
    // ---- 当たった瞬間の演出：光・火花・画面の揺れ ----
    let sparkTex = null;
    // ---- ファウル：打球がどこへ飛んだか見せる（約1.2秒）。打者の後ろのカメラのまま球を目で追う ----
    function foulFx(info) {
      info = info || {};
      const A = info.play && info.play.anim;
      const st = batAim ? V(batAim.x, batAim.y, 0.25) : V(0, 0.9, 0.3);
      let at;
      if (A && A.ball && A.ball.length > 2) {
        // 打球の計算がある（ライン際などの打球）：その軌道を見せる
        const b0 = A.ball[0];
        at = t => { const q = at3(A.ball, t); const w = Math.max(0, 1 - t / 0.25); return V(q[0] + (st.x - b0[1]) * w, Math.max(0.04, q[1] + (st.y - b0[2]) * w), q[2] + (st.z - b0[3]) * w); };
      } else {
        // タイミングから向きを決める：早いと引っ張り方向のライン外、遅いと逆方向、ほぼ合っていると真後ろへ高く
        const px = batterLeft ? -1 : 1, tm = info.timing || 0;
        let dir;
        if (Math.abs(tm) < 35) dir = V((Math.random() - 0.5) * 0.4, 1.3 + Math.random() * 0.6, -1);
        else if (tm < 0) dir = V(-px * (1 + Math.random() * 0.5), 0.5 + Math.random() * 0.5, 0.6 + Math.random() * 0.3);
        else dir = V(px * (1 + Math.random() * 0.5), 0.4 + Math.random() * 0.6, 0.3 + Math.random() * 0.5);
        const v0 = dir.normalize().scale(26 + Math.random() * 10);
        at = t => { const p = st.add(v0.scale(t)).add(V(0, -4.9 * t * t, 0)); if (p.z < -12) p.z = -12; return p.y < 0.04 ? new B.Vector3(p.x, 0.04, p.z) : p; };
      }
      flying = true;
      ball.isVisible = true; ball.scaling.setAll(2.2); ball.renderOutline = true; ball.outlineColor = new B.Color3(0.05, 0.05, 0.05); ball.outlineWidth = 0.012;
      trailM.emissiveColor = new B.Color3(1, 1, 1); trailM.alpha = 0.7; startTrail(40, 0.05);
      const tgt0 = BAT_CAM.target.clone();
      return anim(1200, k => {
        const t = k * 1.2, p = at(t);
        ball.position.copyFrom(p);
        // カメラは打者の後ろのまま、球の方へ少し向ける
        setCam("bat", BAT_CAM.pos.clone(), B.Vector3.Lerp(tgt0, p, 0.35), 2, BAT_CAM.fov * 1.25);
      }, false).then(() => {
        stopTrail(); ball.isVisible = false; ball.scaling.setAll(1); ball.renderOutline = false;
        flying = false; battingCam(false);
      });
    }
    function contactFx(strength) {
      const p = ball.position.clone();
      const fl = B.MeshBuilder.CreateSphere("fl", { diameter: 0.25 }, scene);
      fl.material = mat("#fff6c0", { emissive: "#fff6c0", alpha: 0.9 }); fl.position.copyFrom(p);
      anim(160, k => { fl.scaling.setAll(1 + k * 3 * strength); fl.visibility = 1 - k; }, false).then(() => fl.dispose());
      shake = 0.06 * strength;
      if (!sparkTex) {
        sparkTex = new B.DynamicTexture("spT", { width: 32, height: 32 }, scene, false);
        const c = sparkTex.getContext(); const g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, "rgba(255,255,230,1)"); g.addColorStop(1, "rgba(255,200,80,0)"); c.fillStyle = g; c.fillRect(0, 0, 32, 32); sparkTex.hasAlpha = true; sparkTex.update();
      }
      const ps = new B.ParticleSystem("sp", 60, scene);
      ps.particleTexture = sparkTex; ps.emitter = p; ps.minSize = 0.03; ps.maxSize = 0.08; ps.minLifeTime = 0.1; ps.maxLifeTime = 0.25;
      ps.emitRate = 600; ps.minEmitPower = 2; ps.maxEmitPower = 6; ps.direction1 = V(-1, -0.5, 1); ps.direction2 = V(1, 1, 3);
      ps.blendMode = B.ParticleSystem.BLENDMODE_ADD; ps.targetStopDuration = 0.08; ps.disposeOnStop = true; ps.start();
    }

    // ---- 打球のプレー：PlaySim が計算した動きをそのまま再生する ----
    let flying = false;
    function personTo(p, x, z, dur) {
      const sx = p.root.position.x, sz = p.root.position.z;
      p.root.rotation.y = Math.atan2(x - sx, z - sz);
      for (const l of p.legs) l.knee.rotation.x = 0;
      p.spine.rotation.x = 0.15;
      return anim(dur, k => {
        p.root.position.x = lerp(sx, x, k); p.root.position.z = lerp(sz, z, k);
        const ph = Math.sin(k * dur / 1000 * 14);
        p.legs[0].thigh.rotation.x = ph * 0.8; p.legs[1].thigh.rotation.x = -ph * 0.8;
        p.legs[0].knee.rotation.x = 0.6 + ph * 0.4; p.legs[1].knee.rotation.x = 0.6 - ph * 0.4;
        p.arms[0].sh.rotation.x = -ph * 0.7; p.arms[1].sh.rotation.x = ph * 0.7;
        p.hips.position.y = (p.hipY || 0.95) + Math.abs(ph) * 0.04 * (p.legK || 1);
      });
    }
    function standStill(p) { Poses.apply(p, {}, false); }   // 全部の関節をまっすぐに（向きと位置はそのまま）

    const throwLines = [];
    function drawThrowLine(from, to) {
      const pts = [], d = Math.hypot(to[0] - from[0], to[1] - from[1]), h = Math.min(5, d * 0.05);
      for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(V(lerp(from[0], to[0], t), 1.6 + 4 * h * t * (1 - t) - 0.4 * t, lerp(from[1], to[1], t))); }
      const line = B.MeshBuilder.CreateDashedLines("tl", { points: pts, dashNb: 40, dashSize: 3, gapSize: 2 }, scene);
      line.color = new B.Color3(1, 0.85, 0.2);
      throwLines.push(line);
    }
    function clearThrowLines() { while (throwLines.length) throwLines.pop().dispose(); }
    function clearRunners() { for (const r of runners) r.root.dispose(); runners = []; }

    // 記録 keys=[[t,x,z],...] の時刻 t の位置
    function at2(keys, t) {
      if (t <= keys[0][0]) return [keys[0][1], keys[0][2]];
      for (let i = 1; i < keys.length; i++) {
        if (t <= keys[i][0]) {
          const a = keys[i - 1], b = keys[i], k = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 1;
          return [lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
        }
      }
      const l = keys[keys.length - 1]; return [l[1], l[2]];
    }
    // 野手・走者の位置：止まっている所から動き出すときは加速、止まる所の手前では減速（到着の時刻は同じ）
    function at2s(keys, t) {
      if (t <= keys[0][0]) return [keys[0][1], keys[0][2]];
      const still = (a, b) => !a || !b || (Math.abs(a[1] - b[1]) < 0.05 && Math.abs(a[2] - b[2]) < 0.05);
      for (let i = 1; i < keys.length; i++) {
        if (t <= keys[i][0]) {
          const a = keys[i - 1], b = keys[i];
          let k = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 1;
          if (!still(a, b)) {
            const ein = still(keys[i - 2], a), eout = still(b, keys[i + 1]);
            if (ein && eout) k = k * k * (3 - 2 * k);
            else if (ein) k = k * k * (2 - k);
            else if (eout) k = k * (1 + k - k * k);
          }
          return [lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
        }
      }
      const l = keys[keys.length - 1]; return [l[1], l[2]];
    }
    // 関節の動きをなめらかに：前のフレームの形から今の形へ少しずつ寄せる（急に形が変わるつなぎ目のカクつきを消す）
    const SM_TAU = 0.045;
    function smoothPerson(p, rdt) {
      const a = 1 - Math.exp(-Math.max(0.001, rdt) / SM_TAU);
      const st = p._sm || (p._sm = new Map());
      const nodes = [p.root, p.hips, p.spine, p.chest, p.head];
      for (const l of p.legs) nodes.push(l.thigh, l.knee, l.foot);
      for (const ar of p.arms) nodes.push(ar.sh, ar.el, ar.hand);
      for (const n of nodes) {
        if (!n) continue;
        const prev = st.get(n);
        const isRoot = n === p.root;
        if (n.rotationQuaternion) {
          const cur = n.rotationQuaternion.clone();
          if (prev && prev.q) { B.Quaternion.SlerpToRef(prev.q, cur, a, n.rotationQuaternion); }
          st.set(n, { q: n.rotationQuaternion.clone() });
        } else {
          const r = n.rotation;
          if (prev && prev.r) {
            if (isRoot) { let d = r.y - prev.r.y; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; r.y = prev.r.y + d * Math.min(1, a * 0.8); }
            else { r.x = prev.r.x + (r.x - prev.r.x) * a; r.y = prev.r.y + (r.y - prev.r.y) * a; r.z = prev.r.z + (r.z - prev.r.z) * a; }
          }
          st.set(n, { r: r.clone() });
        }
        if (n === p.hips) { const py = prev && prev.py != null ? prev.py : n.position.y; n.position.y = py + (n.position.y - py) * a; st.get(n).py = n.position.y; }
      }
    }
    function at3(keys, t) {
      if (t <= keys[0][0]) return keys[0].slice(1);
      for (let i = 1; i < keys.length; i++) {
        if (t <= keys[i][0]) {
          const a = keys[i - 1], b = keys[i], k = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 1;
          return [lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)];
        }
      }
      return keys[keys.length - 1].slice(1);
    }
    // 走る・止まる姿勢
    function pose(p, dx, dz, dt, faceTo) {
      const sp = Math.hypot(dx, dz) / Math.max(dt, 1e-3);
      for (const a of p.arms) { a.sh.rotationQuaternion = null; a.el.rotationQuaternion = null; }
      if (sp > 0.8) {
        p.root.rotation.y = Math.atan2(dx, dz);   // 向きは smoothPerson で少しずつ回る
        p.phase = (p.phase || 0) + Math.hypot(dx, dz) * 1.9;
        const ph = Math.sin(p.phase), amp = Math.min(1, sp / 7);
        p.legs[0].thigh.rotation.x = ph * 0.9 * amp; p.legs[1].thigh.rotation.x = -ph * 0.9 * amp;
        p.legs[0].knee.rotation.x = 0.5 + ph * 0.5 * amp; p.legs[1].knee.rotation.x = 0.5 - ph * 0.5 * amp;
        p.arms[0].sh.rotation.x = -ph * 0.8 * amp; p.arms[1].sh.rotation.x = ph * 0.8 * amp;
        p.arms[0].el.rotation.x = -0.9; p.arms[1].el.rotation.x = -0.9;
        p.spine.rotation.x = 0.18 * amp;
        p.hips.position.y = (p.hipY || 0.95) + Math.abs(ph) * 0.05 * amp * (p.legK || 1);
      } else {
        standStill(p);
        if (p.key && p.key !== "P") crouch(p, 0.25);
        if (faceTo) p.root.rotation.y = Math.atan2(faceTo[0] - p.root.position.x, faceTo[1] - p.root.position.z);
      }
    }

    // ---- 捕球・送球の動き ----
    // 送球：投げる方を向き、腕をしならせて投げる。捕球：打球が近づいたらグラブを球へ伸ばす（低い球は腰を落とす）。捕ったらグラブを胸へ
    // 捕球・送球：
    //  フライ・ライナー（地面に落ちる前の球）はグラブを顔の前に構えて捕る。ゴロは腰を落として足の前でグラブを地面に付けて捕る。
    //  捕ったらグラブを胸の前へ引き、投げる方へ体を向けて、グラブから投げる手へ持ち替えて投げる（球は手の中を移る）
    function fielderAct(o, t, q, bq, A, air) {
      const p = o.f; if (p.gloveArm < 0) return;
      const th = A.throws.find(th => t >= th.t0 - 0.3 && t < th.t0 + 0.32 && Math.hypot(th.from[0] - q[0], th.from[1] - q[1]) < 3);
      const arm = p.arms[p.gloveArm], side = p.gloveArm === 0 ? -1 : 1, K = p.bodyK ? p.bodyK.a : 1;
      const upd = (...ns) => { for (const n of ns) n.computeWorldMatrix(true); };
      if (th) {
        const k = (t - (th.t0 - 0.3)) / 0.62, F = Poses.FIELD;
        const face = Math.atan2(th.to[0] - q[0], th.to[1] - q[1]);
        Poses.apply(p, Poses.sample([[0, F.gather], [0.42, F.cock], [0.48, F.release], [1, F.follow]], k), p.lefty, { ry: face });
        o.hold = k < 0.48 ? (k < 0.18 ? "glove" : "hand") : null;   // 持ち替え：はじめはグラブ、途中から投げる手
        o.hadBall = k < 0.48;
        return;
      }
      const dx = bq[0] - q[0], dz = bq[2] - q[1], d = Math.hypot(dx, dz);
      const prev = o.dBall == null ? d : o.dBall; o.dBall = d;
      const coming = d < 3.4 && bq[1] < 2.9 && (d < prev - 0.002 || d < 0.9);
      if (coming && !o.hadBall) {
        p.root.rotation.y = Math.atan2(dx, dz);
        const fw = V(Math.sin(p.root.rotation.y), 0, Math.cos(p.root.rotation.y));
        let tgt;
        if (air && bq[1] > 0.45) {
          // フライ・ライナー：顔の前
          upd(p.root, p.hips, p.spine, p.chest, p.head);
          tgt = p.head.getAbsolutePosition().add(fw.scale(0.24 * K)).add(V(side * 0.03, 0.03, 0));
        } else {
          // ゴロ：腰を落とし、足の前の地面にグラブ
          Poses.apply(p, Poses.FIELD.grounder, p.lefty);
          upd(p.root);
          tgt = p.root.getAbsolutePosition().add(fw.scale(0.34 * (p.legK || 1) + 0.12)).add(V(0, 0.1, 0));
        }
        upd(p.root, p.hips, p.spine, p.chest, arm.sh.parent, arm.sh);
        const sh = arm.sh.getAbsolutePosition(), v = tgt.subtract(sh), reach = 0.62 * K;
        if (v.length() > reach) v.scaleInPlace(reach / v.length());
        solveArm(p, arm, sh.add(v), V(side * 0.6, -1, 0.2));
        o.hold = null;
        if (d < 0.6) {
          o.hadBall = true; o.hold = "glove";
          if (window.SFX && !o.f._sfxT) { SFX.glove(); o.f._sfxT = 1; setTimeout(() => { o.f._sfxT = 0; }, 600); }   // グラブに収まる音
        }
      } else if (o.hadBall && d < 1.5 && bq[1] < 2.6) {
        // 捕ったあと：グラブを胸の前へ引き、次に投げる方へ向く
        const next = A.throws.find(x => x.t0 >= t - 0.05 && x.t0 < t + 1.5 && Math.hypot(x.from[0] - q[0], x.from[1] - q[1]) < 3);
        if (next) p.root.rotation.y = Math.atan2(next.to[0] - q[0], next.to[1] - q[1]);
        upd(p.root, p.hips, p.spine, p.chest, arm.sh.parent, arm.sh);
        const fw = V(Math.sin(p.root.rotation.y), 0, Math.cos(p.root.rotation.y));
        solveArm(p, arm, p.chest.getAbsolutePosition().add(fw.scale(0.22)).add(V(0, -0.05, 0)), V(side * 0.6, -1, 0.2));
        o.hold = "glove";
      } else { o.hadBall = false; o.hold = null; }
    }
    // 見える球の位置：捕る野手に近づいたらグラブへ吸い込み、持っている間はグラブ（持ち替え後は投げる手）に、投げた直後は手から計算の軌道へつなぐ
    function ballDisplay(bq, fl) {
      let best = null;
      for (const o of fl) if (o.hold || (o.f.gloveArm >= 0 && o.dBall != null && o.dBall < 1.4 && !o.hadBall && o.dBall < (o.dPrev2 == null ? 9 : o.dPrev2))) { if (!best || (o.dBall || 0) < (best.dBall || 0) || o.hold) best = o; }
      for (const o of fl) o.dPrev2 = o.dBall;
      if (!best) return bq;
      const p = best.f, arm = best.hold === "hand" ? p.arms[p.throwArm] : p.arms[p.gloveArm];
      arm.hand.computeWorldMatrix(true);
      const hp = arm.hand.getAbsolutePosition();
      const w = best.hold ? 1 : Math.max(0, Math.min(1, (1.4 - best.dBall) / 0.9));
      const out = [bq[0] + (hp.x - bq[0]) * w, bq[1] + (hp.y - bq[1]) * w, bq[2] + (hp.z - bq[2]) * w];
      if (best.hold) lastHandBall = { p: out.slice(), t: performance.now() };
      return out;
    }
    let lastHandBall = null, dbgPlayT = null;

    let callMarks = [];
    // ---- グラブの目印 ----
    let gloveMarks = [], gloveMat = null, play = null;
    function gloveMaterial() {
      if (gloveMat) return gloveMat;
      const t = new B.DynamicTexture("gloveT", { width: 128, height: 128 }, scene, true), c = t.getContext();
      c.clearRect(0, 0, 128, 128);
      c.fillStyle = "rgba(120,90,60,.35)"; c.beginPath(); c.arc(64, 64, 60, 0, Math.PI * 2); c.fill();
      c.fillStyle = "rgba(245,225,190,.85)"; c.strokeStyle = "rgba(150,110,70,.9)"; c.lineWidth = 3;
      // 手のひらと指4本・親指
      c.beginPath(); c.ellipse(64, 78, 30, 26, 0, 0, Math.PI * 2); c.fill(); c.stroke();
      for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse(42 + i * 14, 44, 7, 20, (i - 1.5) * 0.12, 0, Math.PI * 2); c.fill(); c.stroke(); }
      c.beginPath(); c.ellipse(98, 76, 8, 16, 0.6, 0, Math.PI * 2); c.fill(); c.stroke();
      c.strokeStyle = "rgba(150,110,70,.7)"; c.beginPath(); c.moveTo(44, 80); c.lineTo(84, 80); c.moveTo(48, 92); c.lineTo(80, 92); c.stroke();
      t.hasAlpha = true; t.update();
      const m = new B.StandardMaterial("gloveM", scene); m.diffuseTexture = t; m.useAlphaFromDiffuseTexture = true; m.disableLighting = true; m.emissiveColor = new B.Color3(1, 1, 1); m.zOffset = -3; m.backFaceCulling = false;
      return (gloveMat = m);
    }
    function addGlove(x, z) {
      const g = B.MeshBuilder.CreateGround("glove", { width: 3.2, height: 3.2 }, scene);
      g.position.set(x, 0.03, z); g.material = gloveMaterial(); g.isPickable = false; gloveMarks.push(g);
    }
    function clearGloves() { for (const g of gloveMarks) g.dispose(); gloveMarks = []; }
    // 右上の小さな地図に出すもの（走者・打球・この打球で増えたアウト）
    function miniState() {
      if (!play) return null;
      const t = play.t;
      return {
        ball: play.ball,
        runners: play.rs.filter(r => !((r.outT != null && t > r.outT + 0.3) || (r.scoredT != null && t > r.scoredT))).map(r => [r.p.root.position.x, r.p.root.position.z]),
        outs: play.rs.filter(r => r.outT != null && t > r.outT).length,
      };
    }
    // 英字名：Y.MATSUMOTO → Y.Matsumoto
    const enName = s => s ? s.split(".").map(w => w.length > 1 ? w[0] + w.slice(1).toLowerCase() : w).join(".") : "";
    async function playPlay(pl, opt) {
      opt = opt || {};
      const A = pl.anim;
      ball.scaling.setAll(DEF_BALL_K);
      if (field2d && park2d) {
        // ファミスタ風の2D：本塁側の斜め上から球場全体を映し、ドット絵の選手を動かす
        flying = true; batter.root.setEnabled(false); callMarks = [];
        const uf = (team, home) => { const u = model.uniformOf(team, home); return { cap: u.cap, body: u.body, pants: u.pants, sock: u.sock }; };
        await field2d.play(pl, { park: park2d, night: !!opts.night, defU: uf(defTeam, defHome), offU: uf(offTeam, offHome) }, opt);
        field2d.hide();
        resetFielders(); batter.root.setEnabled(true); layoutBatter(); flying = false; battingCam(true);
        return;
      }
      flying = true; clearThrowLines(); clearRunners(); callMarks = [];
      const hr = A.hr;
      batter.root.setEnabled(false);
      // 打者はバットを置いて走る：本塁の脇に転がしておく
      if (bat) { bat.mesh.position.set(batter.root.position.x * 0.7, 0.035, 0.45); bat.mesh.rotationQuaternion = Q.RotationYawPitchRoll(batterLeft ? -2.2 : 2.2, Math.PI / 2, 0); }
      if (fielders.C) fielders.C.root.setEnabled(true);
      const rs = A.runners.map(r => { const p = makePerson(offTeam, offHome, r.player, { batter: true }); p.name = r.name; const q = at2(r.keys, 0); p.root.position.set(q[0], 0, q[1]); runners.push(p); return { ...r, p, last: q }; });
      const fl = Object.entries(fielders).map(([k, f]) => { const q = at2(A.fielders[k], 0); f.root.position.set(q[0], k === "P" ? 0.24 : 0, q[1]); return { k, f, keys: A.fielders[k], last: q }; });
      const drawn = new Set();
      ball.isVisible = true; ballShadow.isVisible = true; startTrail(hr ? 60 : 36, 0.07);
      // 上から見ても分かるよう、打球は大きめに描き、輪郭と濃い影を付ける
      ball.scaling.setAll(DEF_BALL_K); ball.renderOutline = true; ball.outlineColor = new B.Color3(0.1, 0.1, 0.1); ball.outlineWidth = 0.012;
      ballShadow.scaling.setAll(1.6);
      timeScale = opt.slow ? 0.45 : hr ? 0.6 : 1.25;   // テンポよく（結果は変わらない）
      // 9イニングス2013風：真上寄り（約70度）から寄って打球を追う
      const followCam = (x, z, hgt, y) => { y = y || 0; setCam("top", V(x, hgt + y, z - hgt * 0.36), V(x, y, z), 1.1, 0.82); };   // 高い打球は球の高さに合わせて見る
      setCam("top", V(0, 13, -16), V(0, 0.5, 30), 2, 0.95);
      // 捕球・カバーに向かう地点に半透明のグラブの目印
      clearGloves();
      // 打球の最初の落下地点（カメラが先回りして見る）
      let landQ = null;
      for (const b of A.ball) if (b[0] > 0.25 && b[2] < 0.4) { landQ = b; break; }
      play = { rs, t: 0 };
      const b0 = A.ball[0];
      const contact0 = (batAim && !opt.focus && b0) ? [batAim.x - b0[1], batAim.y - b0[2], 0.25 - b0[3]] : null;
      let tPrev = 0, fw = false, maxD = 0;
      await anim(A.dur * 1000, k => {
        if (dbgPlayT != null) k = Math.min(1, dbgPlayT / A.dur);
        const t = k * A.dur, dt = t - tPrev; tPrev = t;
        const bq = at3(A.ball, t);
        // 打球はバットに当たった位置（投球の到達点）から飛び出す：最初の0.3秒で計算上の軌道へなめらかに寄せる
        if (contact0 && t < 0.3) { const w = 1 - t / 0.3, ww = w * w * (3 - 2 * w); bq[0] += contact0[0] * ww; bq[1] += contact0[1] * ww; bq[2] += contact0[2] * ww; }
        const airNow = !!(landQ && t < landQ[0]);
        ballShadow.position.set(bq[0], 0.03, bq[2]);
        const bd = Math.hypot(bq[0], bq[2]); maxD = Math.max(maxD, bd);
        // 野手は打球への反応を見た目だけ先取りして動き出す（最初0.55秒先→2.5秒で0）
        const lead = opt.focus ? 0 : 0.55 * Math.max(0, 1 - t / 2.5);
        const nowR = performance.now(), rdt = (nowR - (play.lastR || nowR)) / 1000; play.lastR = nowR;
        for (const o of fl) {
          const q = at2s(o.keys, t + lead);
          o.f.root.position.x = q[0]; o.f.root.position.z = q[1];
          pose(o.f, q[0] - o.last[0], q[1] - o.last[1], dt, [bq[0], bq[2]]);
          fielderAct(o, t, q, bq, A, airNow);
          smoothPerson(o.f, rdt);
          o.last = q;
        }
        {
          // 球を見える位置へ（グラブ・手と一致させる）。手から離れた直後は 0.12 秒かけて軌道へ
          let vb = ballDisplay(bq, fl);
          if (vb === bq && lastHandBall) { const e = (performance.now() - lastHandBall.t) / 120; if (e < 1) { const w = 1 - e; vb = [bq[0] + (lastHandBall.p[0] - bq[0]) * w, bq[1] + (lastHandBall.p[1] - bq[1]) * w, bq[2] + (lastHandBall.p[2] - bq[2]) * w]; } else lastHandBall = null; }
          ball.position.set(vb[0], Math.max(0.04, vb[1]), vb[2]); ball.rotation.x += 0.4;
        }
        for (const r of rs) {
          const q = at2s(r.keys, t);
          r.p.root.position.x = q[0]; r.p.root.position.z = q[1];
          pose(r.p, q[0] - r.last[0], q[1] - r.last[1], dt, null);
          smoothPerson(r.p, rdt);
          r.last = q;
          const gone = (r.outT != null && t > r.outT + 1.2) || (r.scoredT != null && t > r.scoredT + 0.8);
          r.p.root.setEnabled(!gone);
        }
        A.throws.forEach((th, i) => { if (t >= th.t0 && !drawn.has(i)) { drawn.add(i); drawThrowLine(th.from, th.to); } });
        callMarks = A.marks.filter(m => t >= m.t && t < m.t + 1.4);
        if (hr && !fw && bd > 95) { fw = true; fireworks({ x: bq[0], z: bq[2] }); timeScale = 2.2; }
        // パワプロ風：本塁の後ろ上空から打球を追う。飛んでいる間は落下地点を先回りして見て、遠いほど望遠に
        if (opt.focus && t > opt.focus.t - 1.6) {
          // リプレイ：判定した塁のそばから見る
          const fb = [[0, 0], [19.4, 19.4], [0, 38.8], [-19.4, 19.4], [0, 0]][opt.focus.base];
          setCam("replay", V(fb[0] * 1.25 + (fb[0] >= 0 ? 6 : -6), 3.2, fb[1] - 7), V(fb[0], 0.6, fb[1]), 1.2);
          if (t > opt.focus.t - 0.4 && t < opt.focus.t + 0.3) timeScale = 0.2; else timeScale = 0.45;
        } else if (!hr || !fw) {
          const air = landQ && t < landQ[0];
          const w = air ? Math.min(1, t / Math.max(0.3, landQ[0]) * 1.4) : 0;
          const tx = air ? lerp(bq[0], landQ[1], w * 0.7) : bq[0], tz = air ? lerp(bq[2], landQ[3], w * 0.7) : bq[2];
          const ty = air ? Math.max(0, bq[1]) * 0.35 : 0.5;
          const d = Math.hypot(tx, tz);
          setCam("top", V(tx * 0.22, 13 + d * 0.06, -16 + tz * 0.12), V(tx, ty, tz), 1.3, clamp(0.95 - d * 0.0062, 0.34, 0.95));
        }
        play.t = t; play.ball = [bq[0], bq[2]];
      });
      // 後片付け
      clearGloves(); play = null;
      callMarks = [];
      timeScale = 1; stopTrail(); ball.isVisible = false; ballShadow.isVisible = false; ball.scaling.setAll(1); ball.renderOutline = false; ballShadow.scaling.setAll(1); clearThrowLines(); clearRunners();
      resetFielders();
      batter.root.setEnabled(true);
      layoutBatter();
      flying = false;
      battingCam(false);
    }

    function fireworks(at) {
      const t = new B.DynamicTexture("fwT", { width: 32, height: 32 }, scene, false);
      const c = t.getContext(); const g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.4, "rgba(255,220,120,0.8)"); g.addColorStop(1, "rgba(255,120,40,0)"); c.fillStyle = g; c.fillRect(0, 0, 32, 32); t.hasAlpha = true; t.update();
      const colorsF = [[1, 0.3, 0.3], [0.3, 0.8, 1], [1, 0.9, 0.3], [0.5, 1, 0.5]];
      for (let i = 0; i < 4; i++) {
        setTimeout(() => {
          const ps = new B.ParticleSystem("fw", 400, scene);
          ps.particleTexture = t; ps.emitter = V(-40 + i * 27, 45 + Math.random() * 10, 130);
          ps.minSize = 0.8; ps.maxSize = 1.8; ps.minLifeTime = 0.6; ps.maxLifeTime = 1.2;
          ps.emitRate = 4000; ps.createSphereEmitter(1); ps.minEmitPower = 12; ps.maxEmitPower = 22;
          const cc = colorsF[i % 4]; ps.color1 = new B.Color4(cc[0], cc[1], cc[2], 1); ps.color2 = new B.Color4(1, 1, 1, 1); ps.colorDead = new B.Color4(0, 0, 0, 0);
          ps.gravity = V(0, -6, 0); ps.blendMode = B.ParticleSystem.BLENDMODE_ADD; ps.targetStopDuration = 0.12; ps.disposeOnStop = true; ps.start();
        }, i * 280);
      }
      setCam("hr", V(0, 22, -26), V(at.x * 0.5, 22, Math.max(70, at.z)), 0.6);
    }

    // ---- 画面上の位置（2D重ね描き用） ----
    function project(x, y, z) {
      const w = engine.getRenderWidth(), h = engine.getRenderHeight();
      const p = B.Vector3.Project(V(x, y, z), B.Matrix.Identity(), cam.getViewMatrix().multiply(cam.getProjectionMatrix()), cam.viewport.toGlobal(w, h));
      return { x: p.x * canvas.clientWidth / w, y: p.y * canvas.clientHeight / h, behind: p.z > 1 || p.z < 0 };
    }
    function zoneRect() {
      const a = project(-ZW, ZY - ZH, 0.1), b = project(ZW, ZY + ZH, 0.1);
      return { left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y) };
    }
    function nameLabels() {
      if (field2d && field2d.canvas.style.display !== "none") return [];   // 2Dの画面では名前を出さない
      if (camMode === "bat") return [];
      const out = [];
      for (const f of Object.values(fielders)) if (f.name) { const p = project(f.root.position.x, 2.1, f.root.position.z); if (!p.behind) out.push({ text: enName(f.en) || f.name, x: p.x, y: p.y, side: "def" }); }
      for (const r of runners) if (r.name && r.root.isEnabled()) { const p = project(r.root.position.x, 2.1, r.root.position.z); if (!p.behind) out.push({ text: enName(r.en) || r.name, x: p.x, y: p.y, side: "off" }); }
      for (const m of callMarks) { const p = project(m.x, 3.2, m.z); if (!p.behind) out.push({ text: m.out ? "アウト" : "セーフ", x: p.x, y: p.y - 14, side: m.out ? "out" : "safe", big: true }); }
      const W = canvas.clientWidth, H = canvas.clientHeight;
      return out.filter(l => l.x > 0 && l.x < W && l.y > 12 && l.y < H - 8);
    }
    // ---- 左上の小窓：ベンチの監督（自分のチーム）。球場から離れた所に小さなベンチを作り、別のカメラで映す ----
    const MGR_AT = V(600, 0, 600);
    let mgr = null, mgrCam = null, mgrSet = null, mgrAct = { kind: "idle", t0: 0 }, mgrRect = null;
    function mgrBox(name, w, h, d, x, y, z, col) {
      const m = B.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
      const mt = new B.StandardMaterial(name + "M", scene); mt.diffuseColor = B.Color3.FromHexString(col); mt.emissiveColor = B.Color3.FromHexString(col).scale(0.45); mt.specularColor = new B.Color3(0, 0, 0);
      m.material = mt; m.parent = mgrSet; m.position.set(x, y, z); return m;
    }
    function setManager(team, home, rect) {
      mgrRect = rect || mgrRect;
      if (!mgrSet) {
        mgrSet = new B.TransformNode("mgrSet", scene); mgrSet.position.copyFrom(MGR_AT); mgrSet._mgrRoot = true;
        mgrBox("mgrWall", 8, 3.2, 0.2, 0, 1.6, 1.4, "#1c2a5c");     // ベンチの奥の壁
        mgrBox("mgrBench", 6, 0.45, 0.5, 0, 0.22, 1.05, "#7a5a2a"); // ベンチ
        mgrBox("mgrRoof", 8, 0.25, 2.6, 0, 3.0, 0.2, "#101018");   // 屋根
        mgrBox("mgrFloor", 8, 0.1, 3.0, 0, -0.05, 0.1, "#4a4a52");  // 床
        mgrBox("mgrRail", 8, 0.06, 0.06, 0, 0.62, -0.9, "#d8d8d8"); // 手すり（腰より下）
        mgrCam = new B.FreeCamera("mgrCam", MGR_AT.add(V(0.25, 1.12, -2.35)), scene);
        mgrCam.setTarget(MGR_AT.add(V(0, 0.93, 0)));
        mgrCam.fov = 0.42; mgrCam.layerMask = MGR_LAYER; mgrCam.minZ = 0.05;
        scene.activeCameras = [cam, mgrCam];
        scene.cameraToUseForPointers = cam;
      }
      if (mgr) mgr.root.dispose();
      mgr = makePerson(team, home, { name: "MANAGER", id: "mgr_" + (team && team.key), no: "" });
      mgr.root._plRoot = false; mgr.root._mgrRoot = true;
      mgr.root.parent = mgrSet; mgr.root.position.set(0, 0, 0); mgr.root.rotation.y = Math.PI;
      layoutMgrCam();
    }
    function layoutMgrCam() {
      if (!mgrCam || !mgrRect) return;
      const W = canvas.clientWidth || 1, H = canvas.clientHeight || 1, r = mgrRect;
      mgrCam.viewport = new B.Viewport(r.x / W, 1 - (r.y + r.h) / H, r.w / W, r.h / H);
    }
    // 監督の動き：ふだんは腕を組んで少し揺れる。タイムは右手を上げる。喜ぶ（拍手）・がっかり（頭に手）
    const MGR_POSE = {
      idle: { sp: [0.05, 0, 0], shR: [-0.45, 0, -0.25], elR: -1.6, shL: [-0.45, 0, 0.25], elL: -1.6, hd: [0.05, 0, 0] },
      time: { sp: [-0.05, 0, 0], shR: [-2.9, 0, 0.25], elR: -0.15, shL: [-0.3, 0, -0.15], elL: -0.3, hd: [-0.1, 0, 0] },
      clapA: { shR: [-1.2, 0, 0.6], elR: -1.4, shL: [-1.2, 0, -0.6], elL: -1.4, hd: [-0.15, 0, 0] },
      clapB: { shR: [-1.25, 0, 0.25], elR: -1.25, shL: [-1.25, 0, -0.25], elL: -1.25, hd: [-0.15, 0, 0] },
      sad: { sp: [0.25, 0, 0], shR: [-2.6, 0, 0.9], elR: -2.2, shL: [-2.6, 0, -0.9], elL: -2.2, hd: [0.35, 0, 0] },
    };
    function managerAct(kind) { mgrAct = { kind: kind || "idle", t0: performance.now() }; }
    scene.onBeforeRenderObservable.add(() => {
      if (!mgr) return;
      const now = performance.now(), t = now - mgrAct.t0;
      let q = MGR_POSE.idle;
      if (mgrAct.kind === "time") q = Poses.lerp(MGR_POSE.idle, MGR_POSE.time, Math.min(1, t / 250));
      else if (mgrAct.kind === "clap") { q = Math.floor(t / 160) % 2 ? MGR_POSE.clapA : MGR_POSE.clapB; if (t > 1800) managerAct("idle"); }
      else if (mgrAct.kind === "sad") { q = Poses.lerp(MGR_POSE.idle, MGR_POSE.sad, Math.min(1, t / 300)); if (t > 1800) managerAct("idle"); }
      Poses.apply(mgr, q, false, { ry: Math.PI + Math.sin(now / 1700) * 0.08 });
      mgr.hips.position.y = (mgr.hipY || 0.95) + Math.sin(now / 900) * 0.005;
    });

    // ---- マウンドへ行く：投手コーチと捕手・内野手が投手のまわりに集まり、少し話して戻る ----
    function moundVisit(team, home) {
      return new Promise(done => {
        const coach = makePerson(team, home, { name: "COACH", id: "coach_" + (team && team.key), no: "" });
        const dug = [home ? 21 : -21, -2];
        coach.root.position.set(dug[0], 0, dug[1]);
        const P = fielders.P, M = [0, MOUND];
        const who = ["C", "1B", "2B", "SS", "3B"].map(k => fielders[k]).filter(Boolean);
        if (fielders.C) fielders.C.root.setEnabled(true);
        // 集まる位置（投手を囲む）
        const ring = [[0, -1.5], [1.4, -0.4], [1.0, 1.2], [-1.0, 1.2], [-1.4, -0.4]];
        const spots = who.map((f, i) => [M[0] + ring[i][0], M[1] + ring[i][1]]);
        const cSpot = [M[0] + 0.6, M[1] - 1.3];
        const starts = who.map(f => [f.root.position.x, f.root.position.z]);
        const T0 = performance.now(), walk = 2200, talk = 2600, back = 1800;
        setCam("visit", V(-6, 4.5, M[1] - 11), V(0, 1.0, M[1]), 1.4, 0.55);
        const last = new Map();
        const step = (p, x, z, faceTo, moving) => {
          const pr = last.get(p) || [x, z]; last.set(p, [x, z]);
          p.root.position.x = x; p.root.position.z = z; p.root.position.y = 0;
          if (moving) pose(p, x - pr[0], z - pr[1], 1 / 60, null);
          else { standStill(p); p.root.rotation.y = Math.atan2(faceTo[0] - x, faceTo[1] - z); }
        };
        const ob = scene.onBeforeRenderObservable.add(() => {
          const t = performance.now() - T0;
          const k1 = Math.min(1, t / walk), k3 = Math.max(0, Math.min(1, (t - walk - talk) / back));
          const goBack = t > walk + talk;
          who.forEach((f, i) => {
            const a = goBack ? spots[i] : starts[i], b = goBack ? starts[i] : spots[i], k = goBack ? k3 : k1;
            const e = k * k * (3 - 2 * k);
            step(f, a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, M, k > 0 && k < 1);
          });
          const ca = goBack ? cSpot : dug, cb = goBack ? dug : cSpot, ck = goBack ? k3 : k1, ce = ck * ck * (3 - 2 * ck);
          step(coach, ca[0] + (cb[0] - ca[0]) * ce, ca[1] + (cb[1] - ca[1]) * ce, M, ck > 0 && ck < 1);
          if (P) { standStill(P); P.root.position.set(M[0], 0.24, M[1]); P.root.rotation.y = Math.atan2(cSpot[0] - M[0], cSpot[1] - M[1]); if (!goBack && t > walk) P.head.rotation.x = 0.15 + Math.sin(t / 300) * 0.08; }
          // 話している間：コーチはうなずいて投手の肩をたたく
          if (!goBack && t > walk) { coach.head.rotation.x = 0.1 + Math.sin(t / 260) * 0.12; Poses.apply(coach, { shR: [-1.3, 0, 0.1], elR: -0.4 }, false, { ry: coach.root.rotation.y }); }
          if (t > walk + talk + back) {
            scene.onBeforeRenderObservable.remove(ob);
            coach.root.dispose();
            resetFielders(); battingCam(false);
            done();
          }
        });
      });
    }

    // ---- 盗塁：走者のリードとスタート→スライディング、捕手の送球、ベースカバーの野手の捕球とタッチ ----
    // 時間は試合エンジンが決めた計画（plan：投手が動き出した瞬間を0とする秒）をそのまま使う。捕手が捕る瞬間を画面の到達時刻に合わせる
    const BASE_XZ = [[0, 0], [B45, B45], [0, B45 * 2], [-B45, B45]];
    const LEAD_POSE = { wd: 0.55, hy: -0.2, sp: [0.35, 0, 0], hd: [-0.3, 0, 0], thR: [-0.45, 0.25], knR: 0.7, thL: [-0.45, -0.25], knL: 0.7, shR: [-0.4, 0, 0.35], shL: [-0.4, 0, -0.35], elR: -0.5, elL: -0.5 };
    const SLIDE_POSE = { hy: 0, sp: [0.55, 0, 0], hd: [0.5, 0, 0], thL: [-1.05, 0], knL: 0, thR: [-0.25, 0.12], knR: 2.0, shR: [-2.3, 0, 0.5], shL: [-2.3, 0, -0.5], elR: -0.4, elL: -0.4 };
    const TAG_POSE = { wd: 0.6, hy: -0.32, sp: [0.9, 0, 0], hd: [-0.6, 0, 0], thR: [-0.9, 0.35], knR: 1.25, thL: [-0.9, -0.35], knL: 1.25 };
    let steal = null, sBall = null;
    function stealClear(keepCam) {
      if (!steal) return;
      const st = steal; steal = null;
      st.p.root.dispose();
      if (sBall) sBall.setEnabled(false);
      st.p.root.rotation.x = 0;
      resetFielders();
      if (!keepCam) battingCam(false);
    }
    // windup：リリースまでの時間（ms）、flight：球が本塁に届くまで（ms）。opt.replay：捕る少し前からスローで見せる
    function stealStart(plan, windup, flight, opt) {
      opt = opt || {};
      if (steal) stealClear(true);
      const from = plan.from, A = BASE_XZ[from + 1], Bt = BASE_XZ[from + 2];
      const dx = Bt[0] - A[0], dz = Bt[1] - A[1], L = Math.hypot(dx, dz), dir = [dx / L, dz / L];
      const p = makePerson(offTeam, offHome, plan.runner, { batter: true });
      p.name = plan.runner ? plan.runner.name : "";
      const lead = from === 0 ? 3.4 : 5.2;
      const catchT = windup + flight;
      const vis = e => catchT + (e - plan.tCatch) * 1000;   // エンジンの時刻（秒）→ 画面の時刻（ms、投球動作の始まりが0）
      const cover = fielders[plan.cover];
      // 走者の正面（内野の方）
      const face = Math.atan2(-dir[1], dir[0]) + (from === 0 ? 0 : Math.PI);
      steal = {
        p, plan, from, A, Bt, dir, L, lead, cover, face,
        T0: performance.now(), catchT,
        startV: Math.max(80, vis(plan.react)), arriveV: vis(plan.tRun), throwV: vis(plan.tCatch + plan.posPen + plan.transfer), ballV: vis(plan.tBall), tagV: vis(plan.tTag),
        go: opt.replay ? true : null, replay: !!opt.replay, vStart: opt.replay ? catchT - 1300 : 0, last: null, done: null, tEnd: null,
      };
      steal.tEnd = Math.max(steal.arriveV, steal.tagV) + 1100;
      if (!sBall) { sBall = B.MeshBuilder.CreateSphere("sball", { diameter: 0.075 * BALL_S * 1.6, segments: 8 }, scene); sBall._plRoot = true; sBall.material = ball.material; sBall.renderOutline = true; sBall.outlineColor = new B.Color3(0.05, 0.05, 0.05); sBall.outlineWidth = 0.012; }
      sBall.setEnabled(false);
      stealTick();
      return steal;
    }
    // 打球が飛ばなかったとき：守備の動きを始め、タッチの判定が見えるまで待つ
    function stealFinish() {
      if (!steal) return Promise.resolve();
      steal.go = true;
      return new Promise(res => { steal.done = res; });
    }
    // 打球が飛んだ・ファウル：走者を戻す／消す
    function stealCancel(kind) {
      if (!steal) return;
      if (kind === "back" && !steal.replay) { steal.back = steal.vNow; setTimeout(() => stealClear(false), 1100); }
      else stealClear(true);
    }
    const stealRate = v => { const st = steal; if (!st.replay) return 1; const d = Math.abs(v - st.tagV); return d < 350 ? 0.18 : d < 900 ? 0.4 : 0.7; };
    function stealTick() {
      const st = steal; if (!st) return;
      const now = performance.now();
      if (st.lastNow == null) { st.lastNow = now; st.vNow = st.vStart; }
      if (!st.freeze) st.vNow += (now - st.lastNow) * stealRate(st.vNow); st.lastNow = now;
      const v = st.vNow, p = st.p, { A, Bt, dir, L, lead } = st;
      const smooth = k => k * k * (3 - 2 * k);
      // --- 走者 ---
      const S = [A[0] + dir[0] * lead, A[1] + dir[1] * lead];
      const runD = L - lead - 0.3;   // 足先がベースに届くところまで
      let pos, phase;
      if (st.back != null) {
        const k = clamp((v - st.back) / 1000, 0, 1), cur = st.backFrom || (st.backFrom = [p.root.position.x, p.root.position.z]);
        pos = [lerp(cur[0], S[0], k), lerp(cur[1], S[1], k)]; phase = "back";
      } else if (v < st.startV) { pos = S; phase = "lead"; }
      else {
        const u = clamp((v - st.startV) / Math.max(300, st.arriveV - st.startV), 0, 1);
        const a = 0.22, f = u < a ? u * u / (2 * a * (1 - a / 2)) : (u - a / 2) / (1 - a / 2);
        pos = [S[0] + dir[0] * runD * f, S[1] + dir[1] * runD * f];
        phase = runD * (1 - f) < 2.6 ? (u >= 1 ? "down" : "slide") : "run";
      }
      const prev = st.last || pos;
      p.root.position.x = pos[0]; p.root.position.z = pos[1];
      if (phase === "lead") {
        p.root.rotation.x = 0; p.root.position.y = 0;
        Poses.apply(p, LEAD_POSE, false, { ry: st.face });
        // 投手が足を上げる前に小さく横へ（シャッフル）
        const sh = Math.sin(v / 140) * 0.05; p.root.position.x += dir[0] * sh; p.root.position.z += dir[1] * sh;
      } else if (phase === "run" || phase === "back") {
        p.root.rotation.x = 0; p.root.position.y = 0;
        pose(p, pos[0] - prev[0] + (phase === "run" && pos[0] === prev[0] && pos[1] === prev[1] ? dir[0] * 1e-3 : 0), pos[1] - prev[1], 1 / 60, null);
        if (phase === "run" && v - st.startV < 160) { p.root.rotation.y = Math.atan2(dir[0], dir[1]); p.spine.rotation.x = 0.5; }   // 一歩目：低い姿勢で踏み出す
      } else {
        // 足からスライディング：体を後ろへ倒し、前の足を伸ばして、後ろの足は折りたたむ
        const into = clamp((Math.hypot(pos[0] - Bt[0], pos[1] - Bt[1]) - 0.3) / 2.3, 0, 1);
        const kk = smooth(1 - into);
        Poses.apply(p, Poses.lerp(Poses.RUN0 || {}, SLIDE_POSE, kk), false, { ry: Math.atan2(dir[0], dir[1]) });
        p.root.rotation.x = -1.3 * kk;
        p.root.position.y = 0.03 * kk;
        if (p.blob) p.blob.rotation.x = 1.3 * kk;   // 影は地面に平らなまま
        if (phase === "down" && st.outShown == null && v > Math.max(st.arriveV, st.tagV) + 450 && !(st.plan.truth)) {
          // セーフ：立ち上がる
          const k2 = smooth(clamp((v - Math.max(st.arriveV, st.tagV) - 450) / 400, 0, 1));
          p.root.rotation.x = -1.3 * (1 - k2); if (p.blob) p.blob.rotation.x = 1.3 * (1 - k2); Poses.apply(p, Poses.lerp(SLIDE_POSE, {}, k2), false, { ry: Math.atan2(dir[0], dir[1]) });
        }
      }
      st.last = pos;
      // --- 守備 ---
      const C = fielders.C, cv = st.cover;
      if (C && st.go && v >= st.catchT - 60 && st.back == null) {
        C.root.setEnabled(true);
        const face = Math.atan2(Bt[0] - C.home.x, Bt[1] - C.home.z), F = Poses.FIELD;
        C.root.position.set(C.home.x, 0, C.home.z);
        const t0 = st.catchT + st.plan.posPen * 1000, tr = st.throwV;
        if (v < t0 + 60) { standStill(C); C.root.rotation.y = 0; crouch(C, 1); }
        else {
          const k = clamp((v - t0) / Math.max(200, tr + 200 - t0), 0, 1);
          // 立ち上がりながら耳の後ろへ持ち替え→投げる→振り抜く（投げる瞬間が tr）
          const kr = (tr - t0) / Math.max(200, tr + 200 - t0);
          const q = k < kr ? Poses.sample([[0, F.gather], [1, F.cock]], k / kr) : Poses.sample([[0, F.cock], [0.2, F.release], [1, F.follow]], (k - kr) / (1 - kr));
          Poses.apply(C, q, C.lefty, { ry: face });
          if (k < kr * 0.5) C.hips.position.y -= 0.3 * (1 - k / (kr * 0.5)) * (C.legK || 1);
        }
      }
      if (cv && st.back == null) {
        // ベースカバー：投球が本塁を通るころ走り出し、ベースをまたいで捕手の方を向く
        const tgt = st.from === 0 ? [Bt[0] - 0.15, Bt[1] + 0.35] : [Bt[0] - 0.35, Bt[1] - 0.05];
        const t1 = st.catchT - 150, t2 = Math.min(st.ballV - 200, t1 + 1400);
        const k = smooth(clamp((v - t1) / Math.max(300, t2 - t1), 0, 1));
        const hx = cv.home.x, hz = cv.home.z;
        const cx = lerp(hx, tgt[0], k), cz = lerp(hz, tgt[1], k);
        const pr = cv._sl || [hx, hz];
        cv.root.position.set(cx, 0, cz);
        const faceHome = Math.atan2(-cx, -cz);
        if (v < t1) { /* 構えのまま */ }
        else if (k < 1) pose(cv, cx - pr[0], cz - pr[1], 1 / 60, null);
        cv._sl = [cx, cz];
        if (k >= 1 && st.go) {
          const arm = cv.arms[cv.gloveArm], side = cv.gloveArm === 0 ? -1 : 1;
          if (v < st.ballV) {
            standStill(cv); crouch(cv, 0.3); cv.root.rotation.y = faceHome;
            for (const n of [cv.root, cv.hips, cv.spine, cv.chest, arm.sh.parent, arm.sh]) n.computeWorldMatrix(true);
            const ch = cv.chest.getAbsolutePosition();
            solveArm(cv, arm, ch.add(V(-Math.sin(faceHome) * -0.35, 0.05, Math.cos(faceHome) * 0.35)), V(side * 0.6, -1, 0.2));
          } else {
            // 捕って、走者の足が来るベースの前へグラブを下ろす
            const kt = smooth(clamp((v - st.ballV) / Math.max(120, st.tagV - st.ballV), 0, 1));
            const toR = Math.atan2(-dir[0], -dir[1]);
            cv.root.rotation.y = lerp(faceHome, toR, kt * 0.6);
            Poses.apply(cv, Poses.lerp({}, TAG_POSE, kt), cv.lefty, { ry: cv.root.rotation.y });
            for (const n of [cv.root, cv.hips, cv.spine, cv.chest, arm.sh.parent, arm.sh]) n.computeWorldMatrix(true);
            const hiT = V(cx, 1.15, cz).add(V(Math.sin(faceHome) * 0.45, 0, Math.cos(faceHome) * 0.45));
            const loT = V(Bt[0] - dir[0] * 0.5, 0.14, Bt[1] - dir[1] * 0.5);
            const sh = arm.sh.getAbsolutePosition();
            let tg = B.Vector3.Lerp(hiT, loT, kt), vv = tg.subtract(sh); const reach = 0.62 * (cv.bodyK ? cv.bodyK.a : 1);
            if (vv.length() > reach) { vv.scaleInPlace(reach / vv.length()); tg = sh.add(vv); }
            solveArm(cv, arm, tg, V(side * 0.6, -1, 0.2));
          }
        }
      }
      // --- 送球の球 ---
      if (st.go && st.back == null && C && v >= st.throwV && v < st.ballV + 40) {
        const k = clamp((v - st.throwV) / Math.max(150, st.ballV - st.throwV), 0, 1);
        const from = V(C.home.x, 1.75, C.home.z + 0.3);
        const tgt = cv ? V(cv.root.position.x + Math.sin(cv.root.rotation.y) * 0.45, 1.1, cv.root.position.z + Math.cos(cv.root.rotation.y) * 0.45) : V(Bt[0], 1.1, Bt[1]);
        const P = B.Vector3.Lerp(from, tgt, k); P.y += 1.2 * 4 * k * (1 - k) * (st.L > 30 ? 1 : 0.7);
        sBall.position.copyFrom(P); sBall.setEnabled(true);
      } else if (sBall && v >= st.ballV + 40 && cv && st.go) {
        // グラブの中
        const arm = cv.arms[cv.gloveArm]; arm.hand.computeWorldMatrix(true);
        sBall.position.copyFrom(arm.hand.getAbsolutePosition()); sBall.setEnabled(true);
      }
      // --- カメラ：捕手が捕ったら塁の方へ寄り、送球を追ってタッチを見せる ---
      if (st.go && st.back == null && v >= st.catchT - 40) {
        // 走路の真横（内野側）から見る
        const perp = [-dir[1], dir[0]];
        const near = V(Bt[0] + perp[0] * 9.5 - dir[0] * 1.5, 3.4, Bt[1] + perp[1] * 9.5 - dir[1] * 1.5);
        if (st.replay) setCam("steal", V(Bt[0] + perp[0] * 4.2 - dir[0] * 0.6, 1.3, Bt[1] + perp[1] * 4.2 - dir[1] * 0.6), V(Bt[0] - dir[0] * 0.5, 0.35, Bt[1] - dir[1] * 0.5), 2.2, 0.62);
        else if (v < st.throwV) setCam("steal", V(Bt[0] * 0.25, 6.5, -8), V(lerp(0, Bt[0], 0.75), 0.8, lerp(0, Bt[1], 0.75)), 1.2, 0.62);
        else {
          const k = clamp((v - st.throwV) / Math.max(200, st.ballV - st.throwV), 0, 1);
          const tg = sBall && sBall.isEnabled() && v < st.ballV ? B.Vector3.Lerp(sBall.position, V(Bt[0], 0.6, Bt[1]), 0.5 + 0.5 * k) : V(Bt[0] - dir[0] * 0.8, 0.5, Bt[1] - dir[1] * 0.8);
          setCam("steal", B.Vector3.Lerp(V(Bt[0] * 0.25, 6.5, -8), near, smooth(k)), tg, 1.6, lerp(0.62, 0.55, k));
        }
      }
      // --- 終わり ---
      if (st.go && v > st.tEnd + (st.replay ? 400 : 0)) {
        const d = st.done; st.done = null;
        if (d) d();
      }
    }
    scene.onBeforeRenderObservable.add(() => { if (steal) stealTick(); });

    function setFielderNames(map) { for (const k in fielders) fielders[k].name = map[k] || ""; }

    battingCam(true);
    return {
      kind: "3d", busy: () => flying, foulFx, setManager, managerAct, moundVisit, layoutManager(rect) { mgrRect = rect; layoutMgrCam(); }, stealStart, stealFinish, stealCancel, stealClear, debugSteal(v) { if (steal) { steal.vNow = v; steal.lastNow = performance.now(); steal.freeze = true; } }, previewPath, setTeams, setHomes, setBatter, throwPitch, swing, contactFx, playPlay, zoneRect, nameLabels, setFielderNames, miniState,
      updateScoreboard: info => stadium.drawScoreboard(info),
      resize: onResize, isFlying: () => flying,
      squareBunt,
      debugPitch(k) { dbgK = k; },
      debugPlayT(t) { dbgPlayT = t; timeScale = 1e-6; },
      debugAim(x, y, r) { const e = zoneToWorld(x, y); batAim = { x: e.x, y: e.y }; ball.isVisible = true; ball.position.set(e.x, e.y, 0.25); batLoad = 1; batterPose(Poses.sample(swingBody(), r)); setBatPose(r); },
      debugStance(name) { batterPose(Poses.BAT[name]); batLoad = name === "load" || name === "stride" ? 1 : 0; setBatPose(0); },
      debugBunt() { squareBunt(); },
      debugBat(r) { if (!batter || !bat) return; batLoad = 1; batterPose(Poses.sample(swingBody(), r)); setBatPose(r); },
      debugGrip() { holdBat(); const wm = bat.mesh.computeWorldMatrix(true); const f = n => { n.computeWorldMatrix(true); const p = n.getAbsolutePosition(); return [p.x, p.y, p.z].map(v => +v.toFixed(3)); };
        const g = y => { const p = B.Vector3.TransformCoordinates(V(0, y, 0), wm); return [p.x, p.y, p.z].map(v => +v.toFixed(3)); };
        return { root: f(batter.root), hL: f(batter.arms[0].hand), hR: f(batter.arms[1].hand), eL: f(batter.arms[0].el), eR: f(batter.arms[1].el), low: g(GRIP_LOW), high: g(GRIP_HIGH), tip: g(0.85) }; },
      debugCam(c, lock) { camLock = !!lock; fielders.C && fielders.C.root.setEnabled(true); setCam("dbg", V(c[0], c[1], c[2]), V(c[3], c[4], c[5]), 5); },
      setVisible(v) { canvas.style.visibility = v ? "visible" : "hidden"; if (v) engine.resize(); },
      dispose() { window.removeEventListener("resize", onResize); engine.stopRenderLoop(); scene.dispose(); engine.dispose(); },
    };
  }

  root.View3D = { create, zoneToWorld };
})(window);
