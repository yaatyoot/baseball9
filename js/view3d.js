/* 3D表示：選手・ボール・バット・カメラ・守備と走塁の演出。球場は stadium.js。
   座標：本塁=原点、+z=中堅方向、+x=一塁側、y=上。単位はメートル。 */
(function (root) {
  "use strict";
  const ZW = 0.25, ZH = 0.3, ZY = 0.78;  // ゾーン座標→世界座標（半幅・半高・中心高さ）
  const MOUND = 18.44, B45 = 19.4;
  const BASES = [[0, 0], [B45, B45], [0, 2 * B45], [-B45, B45], [0, 0]]; // 本塁,一,二,三,本塁
  const FIELD_HOME = (root.PlaySim && root.PlaySim.POS) || { P: [0, 18.6], C: [0, -1.0], "1B": [20.5, 24.5], "2B": [10, 35.5], SS: [-10.5, 35.5], "3B": [-19, 23.5], LF: [-33, 80], CF: [0, 94], RF: [33, 80] };
  const zoneToWorld = (x, y) => ({ x: x * ZW, y: ZY + y * ZH });
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

  function create(canvas, opts) {
    if (typeof BABYLON === "undefined" || typeof Stadium === "undefined") return null;
    opts = opts || {};
    const B = BABYLON, V = (x, y, z) => new B.Vector3(x, y, z);
    let engine;
    try { engine = new B.Engine(canvas, true, { preserveDrawingBuffer: false, stencil: true, antialias: true }, true); }
    catch (e) { return null; }
    engine.setHardwareScalingLevel(1 / Math.min(2, window.devicePixelRatio || 1));
    const scene = new B.Scene(engine);
    scene.clearColor = new B.Color4(0, 0, 0, 1);
    const stadium = Stadium.build(scene, { night: !!opts.night, park: opts.park, fill: opts.fill, homeColor: opts.homeColor, awayColor: opts.awayColor });

    // ---- カメラ ----
    const cam = new B.FreeCamera("cam", V(0, 2.4, -5.6), scene);
    cam.minZ = 0.1; cam.maxZ = 2000; cam.fov = 0.78;
    const BAT_CAM = { pos: V(0.35, 2.15, -5.4), target: V(0, 1.35, 16) };
    cam.position.copyFrom(BAT_CAM.pos); cam.setTarget(BAT_CAM.target);
    let camMode = "bat", shake = 0;
    const camGoal = { pos: BAT_CAM.pos.clone(), target: BAT_CAM.target.clone(), speed: 1 };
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

    // ---- 人（仮の人型。Quaternius のモデルが届いたら差し替える） ----
    function makePerson(uni, cap, opts2) {
      const root = new B.TransformNode("person", scene);
      const hips = new B.TransformNode("hips", scene); hips.parent = root; hips.position.y = 0.95;
      const legM = mat("#f3f3f1"), skin = mat("#d9a982"), uniM = mat(uni), capM = mat(cap), shoe = mat("#1d1d1d");
      const part = (mesh, parent, pos) => { mesh.parent = parent; if (pos) mesh.position.set(pos[0], pos[1], pos[2]); stadium.addShadowCaster(mesh); return mesh; };
      const legs = [];
      for (const sx of [-0.11, 0.11]) {
        const thigh = new B.TransformNode("th", scene); thigh.parent = hips; thigh.position.set(sx, -0.02, 0);
        part(B.MeshBuilder.CreateCapsule("t", { radius: 0.085, height: 0.5 }, scene), thigh, [0, -0.24, 0]).material = legM;
        const knee = new B.TransformNode("kn", scene); knee.parent = thigh; knee.position.y = -0.47;
        part(B.MeshBuilder.CreateCapsule("s", { radius: 0.065, height: 0.48 }, scene), knee, [0, -0.22, 0]).material = mat("#1b2a4a");
        part(B.MeshBuilder.CreateBox("f", { width: 0.11, height: 0.07, depth: 0.27 }, scene), knee, [0, -0.47, 0.05]).material = shoe;
        legs.push({ thigh, knee });
      }
      const spine = new B.TransformNode("sp", scene); spine.parent = hips; spine.position.y = 0.04;
      part(B.MeshBuilder.CreateCapsule("tor", { radius: 0.18, height: 0.62 }, scene), spine, [0, 0.27, 0]).material = uniM;
      const head = new B.TransformNode("hd", scene); head.parent = spine; head.position.y = 0.68;
      part(B.MeshBuilder.CreateSphere("h", { diameter: 0.23, segments: 12 }, scene), head, [0, 0, 0]).material = skin;
      part(B.MeshBuilder.CreateSphere("c", { diameter: 0.25, segments: 12, slice: 0.55 }, scene), head, [0, 0.025, 0]).material = capM;
      const brim = part(B.MeshBuilder.CreateCylinder("b", { diameter: 0.2, height: 0.015 }, scene), head, [0, 0.03, 0.12]); brim.scaling.z = 0.9; brim.material = capM;
      const arms = [];
      for (const sx of [-1, 1]) {
        const sh = new B.TransformNode("sh", scene); sh.parent = spine; sh.position.set(sx * 0.24, 0.5, 0);
        part(B.MeshBuilder.CreateCapsule("u", { radius: 0.06, height: 0.34 }, scene), sh, [0, -0.15, 0]).material = uniM;
        const el = new B.TransformNode("el", scene); el.parent = sh; el.position.y = -0.3;
        part(B.MeshBuilder.CreateCapsule("a", { radius: 0.05, height: 0.32 }, scene), el, [0, -0.14, 0]).material = skin;
        const hand = new B.TransformNode("hand", scene); hand.parent = el; hand.position.y = -0.3;
        arms.push({ sh, el, hand });
      }
      const p = { root, hips, spine, head, legs, arms, uni, name: "" };
      if (opts2 && opts2.glove) {
        const g = part(B.MeshBuilder.CreateSphere("g", { diameterX: 0.2, diameterY: 0.22, diameterZ: 0.1 }, scene), arms[0].hand, [0, -0.05, 0.03]);
        g.material = mat("#7a4a22");
      }
      return p;
    }

    // ---- バット（グリップエンド→細いグリップ→太い打球部） ----
    function makeBat(color) {
      const prof = [[0.0, 0.0], [0.028, 0.0], [0.03, 0.012], [0.016, 0.03], [0.0135, 0.06], [0.0135, 0.3], [0.019, 0.46], [0.029, 0.6], [0.0335, 0.7], [0.034, 0.82], [0.031, 0.845], [0.0, 0.85]];
      const shape = prof.map(([r, y]) => V(r, y, 0));
      const bmesh = B.MeshBuilder.CreateLathe("bat", { shape, tessellation: 20, sideOrientation: B.Mesh.DOUBLESIDE }, scene);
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
    const ball = B.MeshBuilder.CreateSphere("ball", { diameter: 0.075, segments: 14 }, scene);
    const ballM = new B.StandardMaterial("ballM", scene); ballM.diffuseTexture = ballTex; ballM.emissiveColor = new B.Color3(0.35, 0.35, 0.35); ballM.specularColor = new B.Color3(0.2, 0.2, 0.2);
    ball.material = ballM; ball.isVisible = false;
    stadium.addShadowCaster(ball);
    const ballShadow = B.MeshBuilder.CreateDisc("bsh", { radius: 0.09, tessellation: 16 }, scene);
    ballShadow.rotation.x = Math.PI / 2; ballShadow.material = mat("#000000", { alpha: 0.35 }); ballShadow.isVisible = false;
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
    let pitcher = null, batter = null, bat = null, batTrail = null;
    let fielders = {}; let runners = [];
    let offUni = "#9aa4b5", offCap = "#333";
    const disposePerson = p => { if (p) p.root.dispose(false, false); };
    const HOME_UNI = "#f2f2ee", AWAY_UNI = "#9aa4b5";

    // def/off: { team, home(bool) }
    function setTeams(def, off) {
      const defUni = def.home ? HOME_UNI : AWAY_UNI;
      offUni = off.home ? HOME_UNI : AWAY_UNI; offCap = off.team.color;
      for (const k in fielders) disposePerson(fielders[k]);
      fielders = {};
      for (const [k, [x, z]] of Object.entries(FIELD_HOME)) {
        const f = makePerson(defUni, k === "C" ? "#222222" : def.team.color, { glove: true });
        f.key = k; f.home = { x, z };
        fielders[k] = f;
      }
      pitcher = fielders.P;
      resetFielders();
      if (camMode === "bat") fielders.C.root.setEnabled(false);
      disposePerson(batter);
      batter = makePerson(offUni, offCap);
      if (bat) bat.mesh.dispose();
      bat = makeBat(["#c9a06a", "#5a3620", "#1a1a1a"][Math.floor(Math.random() * 3)]);
      layoutBatter();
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
      p.hips.position.y = 0.95 - 0.38 * k;
      for (const l of p.legs) { l.thigh.rotation.x = -1.2 * k; l.knee.rotation.x = 1.9 * k; }
      p.spine.rotation.x = 0.25 * k;
    }
    let batterLeft = false;
    function setBatterSide(bats) { batterLeft = bats === "左"; layoutBatter(); }
    // 構え
    function layoutBatter() {
      if (!batter) return;
      const s = batterLeft ? 1 : -1; // 右打者は三塁側（-x）に立つ
      batter.root.position.set(s * 0.82, 0, 0.1);
      batter.root.rotation.set(0, -s * Math.PI / 2, 0); // 本塁の方を向く
      batter.hips.position.y = 0.88;
      for (const l of batter.legs) { l.thigh.rotation.set(-0.25, 0, 0); l.knee.rotation.set(0.45, 0, 0); }
      batter.legs[0].thigh.position.x = -0.2; batter.legs[1].thigh.position.x = 0.2;
      batter.spine.rotation.set(0.25, 0, 0);
      const [L, Rr] = batter.arms;
      L.sh.rotation.set(-0.9, 0, 0.5); L.el.rotation.set(-1.0, 0, 0);
      Rr.sh.rotation.set(-1.1, 0, -0.3); Rr.el.rotation.set(-1.3, 0, 0);
      if (bat) {
        bat.mesh.parent = batter.spine;
        bat.mesh.position.set(0, 0.6, -0.12);
        bat.mesh.rotation.set(-0.35, 0, -0.55 * (batterLeft ? -1 : 1));
      }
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
      const sp = camGoal.speed;
      cam.position = B.Vector3.Lerp(cam.position, camGoal.pos, clamp(0.12 * sp, 0, 1));
      camTarget = B.Vector3.Lerp(camTarget, camGoal.target, clamp(0.14 * sp, 0, 1));
      if (shake > 0.001) { cam.position.x += (Math.random() - 0.5) * shake; cam.position.y += (Math.random() - 0.5) * shake; shake *= 0.85; }
      cam.setTarget(camTarget);
    });
    const anim = (dur, step, scaled) => new Promise(res => tasks.push({ dur, step, done: res, scaled: scaled !== false }));
    const wait = ms => anim(ms, () => { });
    engine.runRenderLoop(() => scene.render());
    const onResize = () => engine.resize();
    window.addEventListener("resize", onResize);

    function setCam(mode, pos, target, speed) { camMode = mode; camGoal.pos = pos; camGoal.target = target; camGoal.speed = speed || 1; }
    function battingCam(instant) {
      setCam("bat", BAT_CAM.pos.clone(), BAT_CAM.target.clone(), 1);
      if (fielders.C) fielders.C.root.setEnabled(false); // 打撃・投球中は捕手を隠して球を見やすく
      if (instant) { cam.position.copyFrom(BAT_CAM.pos); camTarget = BAT_CAM.target.clone(); }
    }

    // ---- 投球：重力＋変化（マグヌス力）。終点はエンジンが決めたコース ----
    function pitchPath(pt, throws) {
      const side = throws === "左" ? 1 : -1;
      const R = V(side * 0.55, 1.85, MOUND - 1.3);
      const end = zoneToWorld(pt.x, pt.y);
      const E = V(end.x, end.y, 0.2);
      const T = pt.flight / 1000;
      const brk = V(pt.dx * ZW * 2.2, pt.dy * ZH * 2.2 + (pt.type === "ストレート" ? 0.35 : 0), 0);
      const a = V(2 * brk.x / (T * T), -9.8 + 2 * brk.y / (T * T), 0);
      const v0 = E.subtract(R).subtract(a.scale(0.5 * T * T)).scale(1 / T);
      return { R, T, at: t => R.add(v0.scale(t)).add(a.scale(0.5 * t * t)) };
    }
    function throwPitch(pt, throws, windup) {
      battingCam(false);
      const path = pitchPath(pt, throws);
      const side = throws === "左" ? 1 : -1;
      // 投球フォーム（仮）：足を上げる→踏み出す→腕を振る
      if (pitcher) {
        const arm = side > 0 ? pitcher.arms[0] : pitcher.arms[1];
        const lead = side > 0 ? pitcher.legs[1] : pitcher.legs[0];
        anim(windup, k => {
          const up = k < 0.45 ? ease(k / 0.45) : 1 - ease((k - 0.45) / 0.55);
          lead.thigh.rotation.x = -1.4 * up; lead.knee.rotation.x = 1.5 * up;
          pitcher.spine.rotation.x = k > 0.6 ? 0.5 * ease((k - 0.6) / 0.4) : -0.1 * up;
          arm.sh.rotation.x = k < 0.6 ? 1.2 * ease(k / 0.6) : 1.2 - 3.6 * ease((k - 0.6) / 0.4);
          arm.el.rotation.x = k < 0.6 ? -1.2 * ease(k / 0.6) : -1.2 + 1.2 * ease((k - 0.6) / 0.4);
        }, false).then(() => anim(500, k => { pitcher.spine.rotation.x = 0.5 * (1 - k); arm.sh.rotation.x = -2.4 * (1 - k); }, false));
      }
      const startAt = performance.now() + windup;
      setTimeout(() => {
        ball.isVisible = true; ball.position.copyFrom(path.R); startTrail(26, 0.05);
        const spin = pt.type === "ストレート" ? 0.9 : pt.type === "カーブ" ? -0.7 : 0.6;
        anim(pt.flight, k => {
          ball.position.copyFrom(path.at(k * path.T));
          ball.rotation.x += spin; ball.rotation.z += pt.dx * 0.4;
        }, false).then(() => setTimeout(() => { if (!flying) { ball.isVisible = false; stopTrail(); } }, 160));
      }, windup);
      return startAt + pt.flight;
    }

    // ---- スイング：足を上げる→踏み込み→腰の回転→フォロースルー ----
    function swing(kind) {
      if (!batter || !bat) return Promise.resolve();
      const s = batterLeft ? -1 : 1;
      if (batTrail) { batTrail.dispose(); batTrail = null; }
      if (B.TrailMesh) { batTrail = new B.TrailMesh("batTrail", bat.tip, scene, 0.05, 22, true); batTrail.material = mat("#ffffff", { emissive: "#ffffff", alpha: 0.3 }); }
      const lift = kind === "upper" ? 0.35 : kind === "down" ? -0.3 : 0;
      const sx0 = batter.spine.rotation.x;
      return anim(330, k => {
        const r = ease(k);
        batter.root.rotation.y = s * Math.PI / 2 - s * r * 1.5;
        batter.spine.rotation.set(sx0 - lift * r * 0.5, -s * r * 1.2, 0);
        bat.mesh.rotation.set(-0.35 + r * (1.25 + lift), 0, (-0.55 + r * 2.6) * (batterLeft ? -1 : 1));
        batter.legs[batterLeft ? 0 : 1].thigh.rotation.x = -0.25 - Math.sin(r * Math.PI) * 0.5;
      }, false).then(() => {
        setTimeout(() => { if (batTrail) { batTrail.dispose(); batTrail = null; } }, 200);
        return wait(500);
      }).then(() => layoutBatter());
    }

    // ---- 当たった瞬間の演出：光・火花・画面の揺れ ----
    let sparkTex = null;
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
        p.hips.position.y = 0.95 + Math.abs(ph) * 0.04;
      });
    }
    function standStill(p) {
      for (const l of p.legs) { l.thigh.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); }
      for (const a of p.arms) { a.sh.rotation.set(0, 0, 0); a.el.rotation.set(0, 0, 0); }
      p.hips.position.y = 0.95; p.spine.rotation.set(0, 0, 0);
    }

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
      if (sp > 0.8) {
        p.root.rotation.y = Math.atan2(dx, dz);
        p.phase = (p.phase || 0) + Math.hypot(dx, dz) * 1.9;
        const ph = Math.sin(p.phase), amp = Math.min(1, sp / 7);
        p.legs[0].thigh.rotation.x = ph * 0.9 * amp; p.legs[1].thigh.rotation.x = -ph * 0.9 * amp;
        p.legs[0].knee.rotation.x = 0.5 + ph * 0.5 * amp; p.legs[1].knee.rotation.x = 0.5 - ph * 0.5 * amp;
        p.arms[0].sh.rotation.x = -ph * 0.8 * amp; p.arms[1].sh.rotation.x = ph * 0.8 * amp;
        p.arms[0].el.rotation.x = -0.9; p.arms[1].el.rotation.x = -0.9;
        p.spine.rotation.x = 0.18 * amp;
        p.hips.position.y = 0.95 + Math.abs(ph) * 0.05 * amp;
      } else {
        standStill(p);
        if (p.key && p.key !== "P") crouch(p, 0.25);
        if (faceTo) p.root.rotation.y = Math.atan2(faceTo[0] - p.root.position.x, faceTo[1] - p.root.position.z);
      }
    }

    let callMarks = [];
    async function playPlay(pl, opt) {
      opt = opt || {};
      const A = pl.anim;
      flying = true; clearThrowLines(); clearRunners(); callMarks = [];
      const hr = A.hr;
      batter.root.setEnabled(false);
      if (fielders.C) fielders.C.root.setEnabled(true);
      const rs = A.runners.map(r => { const p = makePerson(offUni, offCap); p.name = r.name; const q = at2(r.keys, 0); p.root.position.set(q[0], 0, q[1]); runners.push(p); return { ...r, p, last: q }; });
      const fl = Object.entries(fielders).map(([k, f]) => { const q = at2(A.fielders[k], 0); f.root.position.set(q[0], k === "P" ? 0.24 : 0, q[1]); return { k, f, keys: A.fielders[k], last: q }; });
      const drawn = new Set();
      ball.isVisible = true; ballShadow.isVisible = true; startTrail(hr ? 60 : 36, 0.07);
      timeScale = opt.slow ? 0.45 : hr ? 0.6 : 1;
      const followCam = (x, z, hgt) => setCam("top", V(x * 0.7, hgt, z * 0.7 - 20), V(x * 0.85, 0, z * 0.85 + 4), 0.9);
      followCam(0, 20, 40);
      let tPrev = 0, fw = false, maxD = 0;
      await anim(A.dur * 1000, k => {
        const t = k * A.dur, dt = t - tPrev; tPrev = t;
        const bq = at3(A.ball, t);
        ball.position.set(bq[0], Math.max(0.04, bq[1]), bq[2]); ball.rotation.x += 0.4;
        ballShadow.position.set(bq[0], 0.03, bq[2]);
        const bd = Math.hypot(bq[0], bq[2]); maxD = Math.max(maxD, bd);
        for (const o of fl) {
          const q = at2(o.keys, t);
          o.f.root.position.x = q[0]; o.f.root.position.z = q[1];
          pose(o.f, q[0] - o.last[0], q[1] - o.last[1], dt, [bq[0], bq[2]]);
          o.last = q;
        }
        for (const r of rs) {
          const q = at2(r.keys, t);
          r.p.root.position.x = q[0]; r.p.root.position.z = q[1];
          pose(r.p, q[0] - r.last[0], q[1] - r.last[1], dt, null);
          r.last = q;
          const gone = (r.outT != null && t > r.outT + 1.2) || (r.scoredT != null && t > r.scoredT + 0.8);
          r.p.root.setEnabled(!gone);
        }
        A.throws.forEach((th, i) => { if (t >= th.t0 && !drawn.has(i)) { drawn.add(i); drawThrowLine(th.from, th.to); } });
        callMarks = A.marks.filter(m => t >= m.t && t < m.t + 1.4);
        if (hr && !fw && bd > 95) { fw = true; fireworks({ x: bq[0], z: bq[2] }); timeScale = 2.2; }
        if (opt.focus && t > opt.focus.t - 1.6) {
          // リプレイ：判定した塁のそばから見る
          const fb = [[0, 0], [19.4, 19.4], [0, 38.8], [-19.4, 19.4], [0, 0]][opt.focus.base];
          setCam("replay", V(fb[0] * 1.25 + (fb[0] >= 0 ? 6 : -6), 3.2, fb[1] - 7), V(fb[0], 0.6, fb[1]), 1.2);
          if (t > opt.focus.t - 0.4 && t < opt.focus.t + 0.3) timeScale = 0.2; else timeScale = 0.45;
        } else if (!hr || !fw) {
          const hgt = 24 + Math.min(55, maxD * 0.32);
          followCam(bq[0], bq[2], hgt);
        }
      });
      // 後片付け
      callMarks = [];
      timeScale = 1; stopTrail(); ball.isVisible = false; ballShadow.isVisible = false; clearThrowLines(); clearRunners();
      resetFielders();
      batter.root.setEnabled(true);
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
      const p = B.Vector3.Project(V(x, y, z), B.Matrix.Identity(), scene.getTransformMatrix(), cam.viewport.toGlobal(w, h));
      return { x: p.x * canvas.clientWidth / w, y: p.y * canvas.clientHeight / h, behind: p.z > 1 || p.z < 0 };
    }
    function zoneRect() {
      const a = project(-ZW, ZY - ZH, 0.1), b = project(ZW, ZY + ZH, 0.1);
      return { left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y) };
    }
    function nameLabels() {
      if (camMode === "bat") return [];
      const out = [];
      for (const f of Object.values(fielders)) if (f.name) { const p = project(f.root.position.x, 2.1, f.root.position.z); if (!p.behind) out.push({ text: f.name, x: p.x, y: p.y, side: "def" }); }
      for (const r of runners) if (r.name && r.root.isEnabled()) { const p = project(r.root.position.x, 2.1, r.root.position.z); if (!p.behind) out.push({ text: r.name, x: p.x, y: p.y, side: "off" }); }
      for (const m of callMarks) { const p = project(m.x, 3.2, m.z); if (!p.behind) out.push({ text: m.out ? "アウト" : "セーフ", x: p.x, y: p.y - 14, side: m.out ? "out" : "safe", big: true }); }
      const W = canvas.clientWidth, H = canvas.clientHeight;
      return out.filter(l => l.x > 0 && l.x < W && l.y > 12 && l.y < H - 8);
    }
    function setFielderNames(map) { for (const k in fielders) fielders[k].name = map[k] || ""; }

    battingCam(true);
    return {
      kind: "3d", setTeams, setBatterSide, throwPitch, swing, contactFx, playPlay, zoneRect, nameLabels, setFielderNames,
      updateScoreboard: info => stadium.drawScoreboard(info),
      resize: onResize, isFlying: () => flying,
      debugCam(c) { fielders.C && fielders.C.root.setEnabled(true); setCam("dbg", V(c[0], c[1], c[2]), V(c[3], c[4], c[5]), 5); },
      setVisible(v) { canvas.style.visibility = v ? "visible" : "hidden"; if (v) engine.resize(); },
      dispose() { window.removeEventListener("resize", onResize); engine.stopRenderLoop(); scene.dispose(); engine.dispose(); },
    };
  }

  root.View3D = { create, zoneToWorld };
})(window);
