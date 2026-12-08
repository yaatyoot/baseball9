/* 3D表示（Babylon.js）。捕手の後ろからの視点。読み込めない場合は null を返し、2D表示に切り替える。
   座標：本塁=原点、z=投手方向、x=一塁側、y=上。単位はメートル。 */
(function (root) {
  "use strict";
  const ZW = 0.25, ZH = 0.3, ZY = 0.75;  // ゾーン座標→世界座標（半幅・半高・中心高さ）
  const MOUND = 18.44;

  function zoneToWorld(x, y) { return { x: x * ZW, y: ZY + y * ZH }; }

  function create(canvas) {
    if (typeof BABYLON === "undefined") return null;
    let engine;
    try {
      engine = new BABYLON.Engine(canvas, true, { preserveDrawingBuffer: false, stencil: false, antialias: true });
    } catch (e) { return null; }
    const B = BABYLON;
    const scene = new B.Scene(engine);
    scene.clearColor = new B.Color4(0.52, 0.74, 0.95, 1);
    const V = (x, y, z) => new B.Vector3(x, y, z);

    // ---- カメラ ----
    const cam = new B.FreeCamera("cam", V(0, 1.15, -2.7), scene);
    cam.minZ = 0.1; cam.maxZ = 600; cam.fov = 0.62;
    const camHome = { pos: V(0, 1.15, -2.7), target: V(0, 1.0, MOUND) };
    cam.setTarget(camHome.target);

    const hemi = new B.HemisphericLight("h", V(0.2, 1, -0.3), scene);
    hemi.intensity = 0.85; hemi.groundColor = new B.Color3(0.35, 0.4, 0.35);
    const sun = new B.DirectionalLight("s", V(-0.4, -1, 0.6), scene);
    sun.intensity = 0.55;

    const matCache = {};
    const mat = (name, hex, emis) => {
      const key = name + hex + (emis || "");
      if (matCache[key]) return matCache[key];
      const m = new B.StandardMaterial(name, scene);
      matCache[key] = m;
      m.diffuseColor = B.Color3.FromHexString(hex);
      m.specularColor = new B.Color3(0.05, 0.05, 0.05);
      if (emis) m.emissiveColor = B.Color3.FromHexString(hex).scale(emis);
      return m;
    };
    const mGrass = mat("grass", "#3f8f3a"), mGrass2 = mat("grass2", "#479c41"), mDirt = mat("dirt", "#b5835a"), mWhite = mat("white", "#ffffff", 0.4);
    const mFence = mat("fence", "#1f4d3a"), mStand = mat("stand", "#5b6470"), mStand2 = mat("stand2", "#6e7885");

    // ---- 球場 ----
    const ground = B.MeshBuilder.CreateGround("g", { width: 400, height: 400 }, scene);
    ground.position.z = 100; ground.material = mGrass;
    // 芝の縞
    for (let i = 0; i < 12; i++) {
      const s = B.MeshBuilder.CreateGround("st" + i, { width: 260, height: 10 }, scene);
      s.position.set(0, 0.005, 30 + i * 20); s.material = mGrass2;
    }
    // 内野の土（ダイヤモンドを含む扇形）
    const dirt = B.MeshBuilder.CreateGround("dirt", { width: 33, height: 33 }, scene);
    dirt.rotation.y = Math.PI / 4; dirt.position.set(0, 0.012, 19.4); dirt.material = mDirt;
    // 内野の芝
    const inGrass = B.MeshBuilder.CreateGround("ig", { width: 25, height: 25 }, scene);
    inGrass.rotation.y = Math.PI / 4; inGrass.position.set(0, 0.02, 19.4); inGrass.material = mGrass;
    const mound = B.MeshBuilder.CreateCylinder("mound", { diameter: 5.5, height: 0.25, tessellation: 32 }, scene);
    mound.position.set(0, 0.03, MOUND); mound.material = mDirt;
    const homeDirt = B.MeshBuilder.CreateDisc("hd", { radius: 4, tessellation: 32 }, scene);
    homeDirt.rotation.x = Math.PI / 2; homeDirt.position.set(0, 0.025, 0); homeDirt.material = mDirt;
    // ベース
    const base = (x, z) => { const b = B.MeshBuilder.CreateBox("b", { width: 0.38, depth: 0.38, height: 0.08 }, scene); b.rotation.y = Math.PI / 4; b.position.set(x, 0.05, z); b.material = mWhite; };
    base(19.4, 19.4); base(0, 38.8); base(-19.4, 19.4);
    const plate = B.MeshBuilder.CreateBox("plate", { width: 0.43, depth: 0.43, height: 0.03 }, scene);
    plate.position.set(0, 0.035, 0.1); plate.material = mWhite;
    const rubber = B.MeshBuilder.CreateBox("rub", { width: 0.6, depth: 0.15, height: 0.05 }, scene);
    rubber.position.set(0, 0.17, MOUND); rubber.material = mWhite;
    // ファウルライン
    for (const sgn of [1, -1]) {
      const l = B.MeshBuilder.CreateBox("fl", { width: 0.08, depth: 100, height: 0.02 }, scene);
      l.rotation.y = sgn * Math.PI / 4; l.position.set(sgn * 35.4, 0.03, 35.4); l.material = mWhite;
      // バッターボックスの線
      const bx = B.MeshBuilder.CreateBox("bx", { width: 0.05, depth: 1.8, height: 0.02 }, scene);
      bx.position.set(sgn * 0.35, 0.03, 0.1); bx.material = mWhite;
      const bx2 = bx.clone(); bx2.position.x = sgn * 1.25;
    }
    // フェンスとスタンド（両翼100m、中堅122m）
    const fenceDist = a => 100 + (1 - Math.abs(a) / (Math.PI / 4)) * 22;
    const N = 40;
    for (let i = 0; i < N; i++) {
      const a0 = -Math.PI / 4 + (i / N) * Math.PI / 2, a1 = -Math.PI / 4 + ((i + 1) / N) * Math.PI / 2;
      const am = (a0 + a1) / 2, d = fenceDist(am);
      const w = 2 * d * Math.sin((a1 - a0) / 2) + 0.4;
      const f = B.MeshBuilder.CreateBox("f" + i, { width: w, height: 4, depth: 0.4 }, scene);
      f.position.set(Math.sin(am) * d, 2, Math.cos(am) * d); f.rotation.y = am; f.material = mFence;
      const st = B.MeshBuilder.CreateBox("s" + i, { width: w + 2, height: 18, depth: 14 }, scene);
      st.position.set(Math.sin(am) * (d + 9), 9, Math.cos(am) * (d + 9)); st.rotation.y = am; st.material = i % 2 ? mStand : mStand2;
    }
    // 内野スタンド
    for (const sgn of [1, -1]) {
      const st = B.MeshBuilder.CreateBox("is", { width: 6, height: 12, depth: 90 }, scene);
      st.rotation.y = sgn * Math.PI / 4; st.position.set(sgn * (35.4 + 18), 6, 35.4 - 18); st.material = mStand;
    }
    const back = B.MeshBuilder.CreateBox("back", { width: 60, height: 10, depth: 4 }, scene);
    back.position.set(0, 5, -18); back.material = mStand;

    // ---- 人 ----
    function makePerson(color, color2, opts) {
      const root = new B.TransformNode("p", scene);
      const mBody = mat("pb", color), mCap = mat("pc", color2), mSkin = mat("sk", "#e0b48e"), mPants = mat("pp", "#f2f2f2");
      const legs = B.MeshBuilder.CreateCylinder("legs", { diameterTop: 0.34, diameterBottom: 0.26, height: 0.85 }, scene);
      legs.position.y = 0.45; legs.material = mPants; legs.parent = root;
      const body = B.MeshBuilder.CreateCylinder("body", { diameterTop: 0.46, diameterBottom: 0.36, height: 0.65 }, scene);
      body.position.y = 1.2; body.material = mBody; body.parent = root;
      const head = B.MeshBuilder.CreateSphere("head", { diameter: 0.25 }, scene);
      head.position.y = 1.66; head.material = mSkin; head.parent = root;
      const cap = B.MeshBuilder.CreateSphere("cap", { diameter: 0.27, slice: 0.5 }, scene);
      cap.position.y = 1.69; cap.material = mCap; cap.parent = root;
      const armL = B.MeshBuilder.CreateCylinder("al", { diameter: 0.1, height: 0.6 }, scene);
      armL.position.set(-0.28, 1.15, 0); armL.rotation.z = 0.25; armL.material = mBody; armL.parent = root;
      const armR = armL.clone("ar"); armR.position.x = 0.28; armR.rotation.z = -0.25; armR.parent = root;
      let bat = null;
      if (opts && opts.bat) {
        bat = B.MeshBuilder.CreateCylinder("bat", { diameterTop: 0.065, diameterBottom: 0.03, height: 0.85 }, scene);
        bat.material = mat("bat", "#c79a5b");
        bat.setPivotPoint(V(0, -0.42, 0));
        bat.parent = root;
      }
      return { root, body, bat, armL, armR };
    }

    let pitcher = null, batter = null, fielders = [];
    const FIELD = { "1B": [16, 22], "2B": [8, 32], SS: [-8, 32], "3B": [-16, 22], LF: [-28, 70], CF: [0, 82], RF: [28, 70] };

    function setTeams(defColor, defColor2, offColor, offColor2) {
      if (pitcher) pitcher.root.dispose();
      for (const f of fielders) f.root.dispose();
      if (batter) batter.root.dispose();
      pitcher = makePerson(defColor, defColor2);
      pitcher.root.position.set(0, 0.15, MOUND + 0.3); pitcher.root.rotation.y = Math.PI;
      fielders = Object.entries(FIELD).map(([k, [x, z]]) => {
        const p = makePerson(defColor, defColor2); p.root.position.set(x, 0, z); p.root.rotation.y = Math.PI; p.key = k; p.home = { x, z }; return p;
      });
      batter = makePerson(offColor, offColor2, { bat: true });
    }

    function setBatterSide(bats) {
      if (!batter) return;
      const left = bats === "左";
      batter.root.position.set(left ? 0.75 : -0.75, 0, 0.15);
      batter.root.rotation.y = left ? -Math.PI / 2 : Math.PI / 2;
      batter.left = left;
      resetBat();
    }
    function resetBat() {
      if (!batter || !batter.bat) return;
      batter.bat.position.set(0.05, 1.45, -0.1);
      batter.bat.rotation.set(-0.5, 0, 0.6);
    }

    // ---- ボール ----
    const ball = B.MeshBuilder.CreateSphere("ball", { diameter: 0.11, segments: 12 }, scene);
    const mBall = mat("ball", "#ffffff", 0.7); ball.material = mBall; ball.isVisible = false;
    const shadow = B.MeshBuilder.CreateDisc("bs", { radius: 0.12, tessellation: 16 }, scene);
    shadow.rotation.x = Math.PI / 2; shadow.material = mat("sh", "#203020"); shadow.material.alpha = 0.5; shadow.isVisible = false;

    // ---- アニメーション管理 ----
    const tasks = [];
    scene.onBeforeRenderObservable.add(() => {
      const now = performance.now();
      for (let i = tasks.length - 1; i >= 0; i--) {
        const t = tasks[i];
        const k = Math.min(1, (now - t.start) / t.dur);
        t.step(k);
        if (k >= 1) { tasks.splice(i, 1); t.done && t.done(); }
      }
    });
    const anim = (dur, step) => new Promise(res => tasks.push({ start: performance.now(), dur, step, done: res }));
    engine.runRenderLoop(() => scene.render());
    const onResize = () => engine.resize();
    window.addEventListener("resize", onResize);

    // 投球：windup ms の後、flight ms でプレートへ。到達時刻(performance.now基準)を返す
    function throwPitch(pt, throws, windup) {
      const side = throws === "左" ? 1 : -1;
      const rel = V(side * 0.45, 1.85, MOUND - 1.2);
      const end = zoneToWorld(pt.x, pt.y);
      const brk = V(pt.dx * ZW * 1.2, pt.dy * ZH * 1.2, 0);
      const startAt = performance.now() + windup;
      // 投球フォーム
      if (pitcher) {
        const arm = side > 0 ? pitcher.armL : pitcher.armR;
        anim(windup, k => { arm.rotation.x = -Math.sin(k * Math.PI) * 2.2; pitcher.body.rotation.x = Math.sin(k * Math.PI) * 0.3; });
      }
      setTimeout(() => {
        ball.isVisible = true;
        anim(pt.flight, k => {
          const ex = end.x - brk.x, ey = end.y - brk.y;
          ball.position.set(rel.x + (ex - rel.x) * k + brk.x * k * k, rel.y + (ey - rel.y) * k + brk.y * k * k - 0.0 * k, rel.z + (0.05 - rel.z) * k);
        }).then(() => { setTimeout(() => { if (!flying) ball.isVisible = false; }, 250); });
      }, windup);
      return startAt + pt.flight;
    }

    function swing() {
      if (!batter || !batter.bat) return;
      const dir = batter.left ? -1 : 1;
      anim(220, k => { batter.bat.rotation.set(-0.5 + k * 0.4, dir * k * 3.0, 0.6 - k * 1.9); }).then(() => setTimeout(resetBat, 500));
    }

    let flying = false;
    // 打球の軌道
    function hitBall(B_) {
      flying = true;
      const ang = B_.dir * Math.PI / 4 * 0.95;
      const d = Math.min(B_.dist, 160);
      const peak = B_.kind === "ゴロ" ? 0.3 : Math.max(1, Math.tan(Math.max(5, B_.la) * Math.PI / 180) * d / 4);
      const dur = B_.kind === "ゴロ" ? 900 : Math.min(2600, 700 + d * 14);
      ball.isVisible = true; shadow.isVisible = true;
      const tgt = V(Math.sin(ang) * d, 0, Math.cos(ang) * d);
      // 一番近い野手が打球へ向かう
      let near = null, nd = 1e9;
      for (const f of fielders) { const dd = Math.hypot(f.home.x - tgt.x, f.home.z - tgt.z); if (dd < nd) { nd = dd; near = f; } }
      const fStart = near ? { x: near.root.position.x, z: near.root.position.z } : null;
      // カメラを引く
      const cs = cam.position.clone(), ct = camHome.target.clone();
      const ce = V(Math.sin(ang) * 8, 14 + d * 0.12, -14), cte = V(tgt.x * 0.6, 0, tgt.z * 0.6);
      anim(500, k => { cam.position = B.Vector3.Lerp(cs, ce, k); cam.setTarget(B.Vector3.Lerp(ct, cte, k)); });
      return anim(dur, k => {
        const h = B_.kind === "ゴロ" ? Math.abs(Math.sin(k * Math.PI * 4)) * 0.4 * (1 - k) : 4 * peak * k * (1 - k);
        ball.position.set(tgt.x * k, 0.8 * (1 - k) + h + 0.06, 0.2 + (tgt.z - 0.2) * k);
        shadow.position.set(ball.position.x, 0.04, ball.position.z);
        if (near && B_.bases !== 4) {
          const kk = Math.min(1, k * 1.15);
          near.root.position.x = fStart.x + (tgt.x - fStart.x) * kk * 0.9;
          near.root.position.z = fStart.z + (tgt.z - fStart.z) * kk * 0.9;
        }
      }).then(() => new Promise(r => setTimeout(r, 450))).then(() => {
        ball.isVisible = false; shadow.isVisible = false; flying = false;
        if (near) { near.root.position.x = near.home.x; near.root.position.z = near.home.z; }
        const cs2 = cam.position.clone(), ct2 = cte.clone();
        return anim(400, k => { cam.position = B.Vector3.Lerp(cs2, camHome.pos, k); cam.setTarget(B.Vector3.Lerp(ct2, camHome.target, k)); });
      });
    }

    // ゾーン（±1）の画面上の位置
    function zoneRect() {
      const w = engine.getRenderWidth(), h = engine.getRenderHeight();
      const vp = cam.viewport.toGlobal(w, h);
      const m = scene.getTransformMatrix();
      const p = (x, y) => B.Vector3.Project(V(x, y, 0.1), B.Matrix.Identity(), m, vp);
      const a = p(-ZW, ZY - ZH), b = p(ZW, ZY + ZH);
      const sx = canvas.clientWidth / w, sy = canvas.clientHeight / h;
      return { left: Math.min(a.x, b.x) * sx, right: Math.max(a.x, b.x) * sx, top: Math.min(a.y, b.y) * sy, bottom: Math.max(a.y, b.y) * sy };
    }
    // ボールの画面上の位置（ゾーン座標で返す）
    function ballZone() {
      if (!ball.isVisible) return null;
      return { x: ball.position.x / ZW, y: (ball.position.y - ZY) / ZH, z: ball.position.z };
    }

    return {
      kind: "3d", setTeams, setBatterSide, throwPitch, swing, hitBall, zoneRect, ballZone,
      resize: onResize,
      setVisible(v) { canvas.style.visibility = v ? "visible" : "hidden"; if (v) engine.resize(); },
      dispose() { window.removeEventListener("resize", onResize); engine.dispose(); },
    };
  }

  root.View3D = { create, zoneToWorld };
})(window);
