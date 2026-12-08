/* 画面と操作。試合の流れ（手動・自動）をまとめて管理する。 */
(function () {
  "use strict";
  const E = window.Engine;
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ================= タイトル =================
  const setup = { team: 0, side: 1, mode: "manual", sp: null };
  function initTitle() {
    const ts = $("#teamSel");
    ts.innerHTML = "";
    TEAMS.forEach((t, i) => {
      const b = document.createElement("button");
      b.className = "teamBtn" + (i === setup.team ? " sel" : "");
      b.innerHTML = `<i class="chip" style="background:${t.color}"></i>${t.short}`;
      b.onclick = () => { setup.team = i; initTitle(); };
      ts.appendChild(b);
    });
    const sp = $("#spSel");
    const team = TEAMS[setup.team];
    const sps = team.players.filter(p => p.type === "pitcher" && p.role === "先発").sort((a, b) => b.ovr - a.ovr);
    sp.innerHTML = sps.map(p => `<option value="${p.id}">${p.name}（総合${p.ovr}・${p.velo}km・制球${p.control}・スタミナ${p.stamina}）</option>`).join("");
    setup.sp = sps[0] && sps[0].id;
    sp.onchange = () => { setup.sp = sp.value; };
  }
  function segBind(id, key, conv) {
    $$(`#${id} button`).forEach(b => b.onclick = () => {
      $$(`#${id} button`).forEach(x => x.classList.remove("sel")); b.classList.add("sel");
      setup[key] = conv ? conv(b.dataset.v) : b.dataset.v;
    });
  }
  segBind("sideSel", "side", Number);
  segBind("modeSel", "mode");
  initTitle();
  $("#startBtn").onclick = () => startGame();

  function show(id) { $$(".screen").forEach(s => s.classList.toggle("on", s.id === id)); }

  // ================= 試合 =================
  let G = null, view = null, userSide = 1, mode = "manual", busy = false, autoSpeed = 1, runToken = 0;
  const ov = $("#ov"), ctx = ov.getContext("2d");
  const ui = {
    cursor: { x: 0, y: 0 }, showCursor: false,
    target: null, pitchSel: null, showGrid: false,
    ball2d: null, // 3Dが使えない時の球
    lastPitch: null, lastPitchUntil: 0,
  };

  function startGame() {
    const my = TEAMS[setup.team], op = TEAMS[1 - setup.team];
    userSide = setup.side;
    const myStarter = my.players.find(p => p.id === setup.sp) || E.autoStarter(my);
    const teams = userSide === 1 ? { away: op, home: my } : { away: my, home: op };
    const starters = [null, null]; starters[userSide] = myStarter;
    G = new E.Game({ away: teams.away, home: teams.home, starters });
    mode = setup.mode;
    show("game");
    if (!view) {
      if (!window.__noBabylon && window.View3D) view = View3D.create($("#c3d"));
      if (!view) view = null;
    }
    resizeOv();
    lastHalfKey = null;
    setTeamsIn3D(true);
    renderScore();
    renderFeed();
    loop();
  }

  let lastHalfKey = null;
  function setTeamsIn3D(force) {
    if (!view || !G || G.over) return;
    const key = G.inning + "-" + G.half;
    if (force || key !== lastHalfKey) {
      const d = G.def.team, o = G.off.team;
      view.setTeams(d.color, d.color2, o.color, o.color2);
      lastHalfKey = key;
    }
    view.setBatterSide(G.batter.bats);
  }

  // ---------------- スコア表示 ----------------
  function renderScore() {
    const a = G.side[0], h = G.side[1];
    const setTm = (el, s) => { el.querySelector(".c").style.background = s.team.color; el.querySelector(".nm").textContent = s.team.short; el.querySelector(".r").textContent = s.runs; };
    setTm($("#tmA"), a); setTm($("#tmH"), h);
    $("#inn").textContent = G.over ? "試合終了" : `${G.inning}回${G.half ? "裏" : "表"}`;
    $$(".dot.b").forEach((d, i) => d.classList.toggle("on", i < G.balls));
    $$(".dot.s").forEach((d, i) => d.classList.toggle("on", i < G.strikes));
    $$(".dot.o").forEach((d, i) => d.classList.toggle("on", i < G.outs));
    const bs = $$(".bases i"); // 0=二塁 1=三塁 2=一塁
    bs[2].classList.toggle("on", !!G.bases[0]); bs[0].classList.toggle("on", !!G.bases[1]); bs[1].classList.toggle("on", !!G.bases[2]);
    if (!G.over) {
      const b = G.batter, p = G.pitcher, s = G.st(b), ps = G.ps(p);
      const slot = G.off.order[G.off.bat];
      $("#info").innerHTML = `${G.off.bat + 1}番 ${E.POS_NAME[slot.pos]} <b>${b.name}</b><br>打率${b.stats ? b.stats.avg.toFixed(3).replace(/^0/, "") : "-"} ミ${b.meet} パ${b.power} 走${b.speed}<br>今日 ${s.ab}打数${s.h}安打`;
      $("#info2").innerHTML = `投手 <b>${p.name}</b><br>${p.velo}km 制${p.control} ス${p.stamina}<br>${ps.pc}球`;
    }
    $("#modeBtn").textContent = mode === "manual" ? "手動 ▶ 自動" : "自動 ▶ 手動";
    $("#modeBtn").classList.toggle("on", mode === "auto");
  }

  // ---------------- 一球速報 ----------------
  let feedShown = 0;
  function renderFeed(force) {
    const f = $("#feed");
    if (!force && feedShown === G.log.length) return;
    const items = G.log.slice(-250).reverse();
    f.innerHTML = items.map(l => `<div class="fl ${l.kind}">${escapeHtml(l.text)}</div>`).join("");
    feedShown = G.log.length;
  }
  function escapeHtml(s) { return s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
  function setFeed(on) {
    $("#feed").classList.toggle("on", on);
    $("#feedBtn").classList.toggle("on", on);
    if (view) view.setVisible(!on);
  }

  // ---------------- メッセージ ----------------
  let msgTimer = 0;
  function flash(text, sub, ms) {
    const m = $("#msg");
    m.innerHTML = escapeHtml(text) + (sub ? `<small>${escapeHtml(sub)}</small>` : "");
    m.classList.add("on");
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => m.classList.remove("on"), ms || 1100);
  }

  // ================= オーバーレイ（ゾーン・カーソル） =================
  function resizeOv() {
    const r = $("#stage").getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    ov.width = r.width * dpr; ov.height = r.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (view) view.resize();
  }
  window.addEventListener("resize", () => setTimeout(resizeOv, 50));

  function zoneRect() {
    const r = $("#stage").getBoundingClientRect();
    if (view) {
      const z = view.zoneRect();
      if (z && isFinite(z.left) && z.right - z.left > 20) return z;
    }
    const w = r.width * 0.36, h = w * 1.2, cx = r.width / 2, cy = r.height * 0.6;
    return { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 };
  }
  function z2s(x, y) {
    const z = zoneRect();
    return { x: (z.left + z.right) / 2 + x * (z.right - z.left) / 2, y: (z.top + z.bottom) / 2 - y * (z.bottom - z.top) / 2, sx: (z.right - z.left) / 2, sy: (z.bottom - z.top) / 2 };
  }

  function drawOverlay() {
    const r = $("#stage").getBoundingClientRect();
    ctx.clearRect(0, 0, r.width, r.height);
    if (!G || $("#feed").classList.contains("on")) { requestAnimationFrame(drawOverlay); return; }
    const c = z2s(0, 0);
    // 2D時の簡易背景
    if (!view) {
      ctx.fillStyle = "#b5835a"; ctx.beginPath(); ctx.ellipse(r.width / 2, r.height * 0.28, 28, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillRect(r.width / 2 - 6, r.height * 0.22, 12, 22);
    }
    // ストライクゾーン
    const showZone = mode === "manual";
    if (showZone) {
      ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 2;
      ctx.strokeRect(c.x - c.sx, c.y - c.sy, c.sx * 2, c.sy * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.lineWidth = 1;
      for (const t of [-1 / 3, 1 / 3]) {
        ctx.beginPath(); ctx.moveTo(c.x + t * c.sx, c.y - c.sy); ctx.lineTo(c.x + t * c.sx, c.y + c.sy); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(c.x - c.sx, c.y + t * c.sy); ctx.lineTo(c.x + c.sx, c.y + t * c.sy); ctx.stroke();
      }
    }
    // 投球：狙うコースの格子
    if (ui.showGrid) {
      const G5 = E.GRID;
      for (let ix = 0; ix < 5; ix++) for (let iy = 0; iy < 5; iy++) {
        const p = z2s(G5[ix], G5[iy]);
        const inner = ix > 0 && ix < 4 && iy > 0 && iy < 4;
        ctx.fillStyle = inner ? "rgba(255,255,255,0.10)" : "rgba(79,195,247,0.10)";
        ctx.fillRect(p.x - c.sx * 0.3, p.y - c.sy * 0.3, c.sx * 0.6, c.sy * 0.6);
      }
      if (ui.target) {
        const p = z2s(ui.target.x, ui.target.y);
        ctx.strokeStyle = "#ffcc33"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(p.x, p.y, c.sx * 0.28, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(p.x - 8, p.y); ctx.lineTo(p.x + 8, p.y); ctx.moveTo(p.x, p.y - 8); ctx.lineTo(p.x, p.y + 8); ctx.stroke();
      }
    }
    // ミートカーソル
    if (ui.showCursor && G && !G.over) {
      const b = G.batter, rr = 0.28 + b.meet * 0.0042;
      const p = z2s(ui.cursor.x, ui.cursor.y);
      ctx.fillStyle = "rgba(255,230,80,0.28)"; ctx.strokeStyle = "rgba(255,230,80,0.95)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, rr * c.sx, rr * c.sy, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "rgba(255,120,40,0.95)";
      ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill();
    }
    // 2D時のボール
    if (!view && ui.ball2d) {
      const bb = ui.ball2d, now = performance.now();
      const k = clamp((now - bb.start) / bb.flight, 0, 1);
      if (now >= bb.start && now < bb.start + bb.flight + 200) {
        const sx = r.width / 2, sy = r.height * 0.25;
        const bx = bb.pt.x - bb.pt.dx + bb.pt.dx * k * k, by = bb.pt.y - bb.pt.dy + bb.pt.dy * k * k;
        const e = z2s(bx, by);
        const x = sx + (e.x - sx) * k, y = sy + (e.y - sy) * k;
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(x, y, 3 + 9 * k, 0, Math.PI * 2); ctx.fill();
      }
    }
    // 直前の球の到達点
    if (ui.lastPitch && performance.now() < ui.lastPitchUntil && mode === "manual") {
      const p = z2s(ui.lastPitch.x, ui.lastPitch.y);
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; ctx.fillStyle = "rgba(255,255,255,.35)";
      ctx.beginPath(); ctx.arc(p.x, p.y, E.BALL_R * c.sx * 1.1, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    requestAnimationFrame(drawOverlay);
  }
  requestAnimationFrame(drawOverlay);

  // ================= 入力（打撃） =================
  const touch = { active: false, lastX: 0, lastY: 0, releasedAt: null };
  const stage = $("#stage");
  stage.addEventListener("pointerdown", e => {
    if (!ui.showCursor && !ui.showGrid) return;
    if (ui.showGrid) { pickTarget(e); return; }
    touch.active = true; touch.lastX = e.clientX; touch.lastY = e.clientY;
    stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  stage.addEventListener("pointermove", e => {
    if (!touch.active || !ui.showCursor) return;
    const c = z2s(0, 0);
    ui.cursor.x = clamp(ui.cursor.x + (e.clientX - touch.lastX) / c.sx * 1.15, -2, 2);
    ui.cursor.y = clamp(ui.cursor.y - (e.clientY - touch.lastY) / c.sy * 1.15, -2, 2);
    touch.lastX = e.clientX; touch.lastY = e.clientY;
    e.preventDefault();
  });
  const release = e => {
    if (!touch.active) return;
    touch.active = false;
    if (swingWaiter) swingWaiter(performance.now());
  };
  stage.addEventListener("pointerup", release);
  stage.addEventListener("pointercancel", () => { touch.active = false; });
  let swingWaiter = null;

  function pickTarget(e) {
    const r = stage.getBoundingClientRect();
    const c = z2s(0, 0);
    const zx = ((e.clientX - r.left) - c.x) / c.sx, zy = -((e.clientY - r.top) - c.y) / c.sy;
    const G5 = E.GRID;
    const nx = G5.reduce((a, b) => Math.abs(b - zx) < Math.abs(a - zx) ? b : a);
    const ny = G5.reduce((a, b) => Math.abs(b - zy) < Math.abs(a - zy) ? b : a);
    ui.target = { x: nx, y: ny };
    if (pitchUIRefresh) pitchUIRefresh();
  }

  // ================= メインループ =================
  async function loop() {
    const token = ++runToken;
    while (G && !G.over && token === runToken) {
      renderScore();
      if (mode === "auto") {
        await autoStep(token);
      } else {
        const userBatting = G.half === userSide;
        if (userBatting) await manualBat(token); else await manualPitch(token);
      }
      if (token !== runToken) return;
      renderFeed();
    }
    if (G && G.over && token === runToken) { renderScore(); renderFeed(); await sleep(1200); showResult(); }
  }

  function restartLoop() { loop(); }

  // ---- 自動 ----
  async function autoStep(token) {
    setFeed(true);
    $("#hint").textContent = "";
    ui.showCursor = false; ui.showGrid = false;
    renderPanelAuto();
    const before = G.half;
    const n = autoSpeed === 3 ? 400 : 1;
    for (let i = 0; i < n && !G.over; i++) G.autoPitch();
    renderScore(); renderFeed();
    if (G.half !== before) setTeamsIn3D();
    await sleep(autoSpeed === 1 ? 700 : autoSpeed === 2 ? 120 : 0);
  }
  function renderPanelAuto() {
    const sp = ["", "普通", "速い", "一気に"];
    $("#panel").innerHTML = `<div class="ptitle"><span>自動で進行中（一球速報）</span><span>速さ</span></div>
      <div class="prow">${[1, 2, 3].map(v => `<button class="pbtn ${autoSpeed === v ? "sel" : ""}" data-sp="${v}">${sp[v]}</button>`).join("")}
      <button class="pbtn go" id="toManual">手動にする</button></div>`;
    $$("#panel [data-sp]").forEach(b => b.onclick = () => { autoSpeed = Number(b.dataset.sp); renderPanelAuto(); });
    $("#toManual").onclick = () => switchMode("manual");
  }

  // ---- 手動：打撃 ----
  async function manualBat(token) {
    setFeed(false);
    ui.showGrid = false; ui.showCursor = true;
    $("#hint").textContent = "指を置いて動かす → 離すとスイング（置いたままなら見送り）";
    renderPanelBat();
    G.cpuDefense();
    renderScore();
    if (G.over) return;
    if (G.strategy === "steal" || G.strategy === "bunt" || G.strategy === "hitrun") { /* 作戦はそのまま */ }
    const sel = G.cpuPitchChoice();
    const pt = G.preparePitch(sel);
    await sleep(500);
    if (token !== runToken) return;
    const windup = 900;
    const arrive = view ? view.throwPitch(pt, G.pitcher.throws, windup) : performance.now() + windup + pt.flight;
    if (!view) ui.ball2d = { pt, start: performance.now() + windup, flight: pt.flight };
    // スイング待ち
    const released = await new Promise(res => {
      let done = false;
      const finish = v => { if (!done) { done = true; swingWaiter = null; res(v); } };
      swingWaiter = t => {
        if (t < arrive - pt.flight - 50) return; // 投球前に離した→スイングしない（構え直し）
        finish(t);
      };
      const wait = () => { if (performance.now() > arrive + 170) finish(null); else if (!done) requestAnimationFrame(wait); };
      requestAnimationFrame(wait);
    });
    if (token !== runToken) return;
    // 早いスイングは到達まで待つ
    const now = performance.now();
    if (now < arrive) await sleep(arrive - now);
    let swing;
    if (G.strategy === "bunt") swing = null;
    else if (released == null) swing = { swing: false };
    else {
      swing = { swing: true, cx: ui.cursor.x, cy: ui.cursor.y, timing: released - arrive };
      if (view) view.swing();
    }
    const hk = G.inning + "-" + G.half;
    const res = G.resolvePitch(pt, swing);
    await showPitchResult(res, swing && swing.swing ? swing.timing : null, hk);
  }

  function renderPanelBat() {
    const st = G.strategy;
    const nm = { bunt: "バント", steal: "盗塁", hitrun: "エンドラン" };
    $("#panel").innerHTML = `<div class="ptitle"><span>攻撃中 ${st ? "／作戦：" + nm[st] : ""}</span><span>${G.off.team.short}</span></div>
      <div class="prow">
        <button class="pbtn ${st === "bunt" ? "sel" : ""}" data-st="bunt">バント</button>
        <button class="pbtn ${st === "steal" ? "sel" : ""}" data-st="steal" ${G.bases[0] || G.bases[1] ? "" : "disabled"}>盗塁</button>
        <button class="pbtn ${st === "hitrun" ? "sel" : ""}" data-st="hitrun" ${G.bases[0] ? "" : "disabled"}>エンドラン</button>
        <button class="pbtn" data-st="">作戦なし</button>
      </div>`;
    $$("#panel [data-st]").forEach(b => b.onclick = () => { G.setStrategy(b.dataset.st || null); renderPanelBat(); });
  }

  // ---- 手動：投球 ----
  let pitchUIRefresh = null;
  async function manualPitch(token) {
    setFeed(false);
    ui.showCursor = false;
    G.cpuOffense();
    renderScore();
    if (G.over) return;
    if (!ui.pitchSel || !(ui.pitchSel === "ストレート" || G.pitcher.pitches.some(x => x.name === ui.pitchSel))) ui.pitchSel = "ストレート";
    ui.target = ui.target || { x: 0, y: 0 };
    ui.showGrid = true;
    $("#hint").textContent = "球種を選び、ゾーンをタップしてコースを決める";
    // 球種・コース選択 → 投げる
    const gauge = await new Promise(res => {
      pitchUIRefresh = () => renderPanelPitch(res);
      pitchUIRefresh();
    });
    pitchUIRefresh = null;
    if (token !== runToken || gauge == null) return;
    ui.showGrid = false;
    $("#hint").textContent = "";
    const pt = G.preparePitch({ type: ui.pitchSel, tx: ui.target.x, ty: ui.target.y }, gauge);
    const windup = 700;
    const arrive = view ? view.throwPitch(pt, G.pitcher.throws, windup) : performance.now() + windup + pt.flight;
    if (!view) ui.ball2d = { pt, start: performance.now() + windup, flight: pt.flight };
    await sleep(arrive - performance.now());
    if (token !== runToken) return;
    const hk = G.inning + "-" + G.half;
    const res = G.resolvePitch(pt, null);
    if (view && res && (res.call === "swstrike" || res.call === "foul" || res.call === "inplay")) view.swing();
    await showPitchResult(res, null, hk);
  }

  function renderPanelPitch(resolve) {
    const p = G.pitcher;
    const types = [{ name: "ストレート", brk: 0 }, ...p.pitches];
    const ps = G.ps(p);
    $("#panel").innerHTML = `<div class="ptitle"><span>守備中：${p.name}　${ps.pc}球</span><span>${E.courseName(ui.target.x, ui.target.y, G.batter.bats)}</span></div>
      <div class="prow" id="ptypes">${types.map(t => `<button class="pbtn ${ui.pitchSel === t.name ? "sel" : ""}" data-t="${t.name}">${t.name}<small>${t.brk ? "変化" + t.brk : p.velo + "km"}</small></button>`).join("")}</div>
      <div class="prow" style="margin-top:6px"><button class="pbtn go" id="throwBtn">投げる</button></div>`;
    $$("#ptypes [data-t]").forEach(b => b.onclick = () => { ui.pitchSel = b.dataset.t; renderPanelPitch(resolve); });
    $("#throwBtn").onclick = () => runGauge(resolve);
  }

  function runGauge(resolve) {
    $("#panel").innerHTML = `<div class="ptitle"><span>${ui.pitchSel}／${E.courseName(ui.target.x, ui.target.y, G.batter.bats)}</span><span>中央で止めると狙い通り</span></div>
      <div class="gauge" id="gauge"><i id="gm"></i></div>
      <div class="prow"><button class="pbtn go" id="stopBtn">止める</button></div>`;
    const t0 = performance.now();
    const speed = 1.25 + (100 - G.pitcher.control) * 0.012; // 制球が悪いほど速い
    let raf, pos = 0;
    const tick = () => {
      const t = (performance.now() - t0) / 1000 * speed;
      pos = (Math.sin(t * Math.PI - Math.PI / 2) + 1) / 2;
      const m = $("#gm"); if (m) m.style.left = (pos * 100) + "%";
      raf = requestAnimationFrame(tick);
    };
    tick();
    const stop = () => {
      cancelAnimationFrame(raf);
      const a = Math.abs(pos - 0.5) * 2; // 0=中央
      const g = 0.45 + a * 1.5;
      flash(a < 0.16 ? "ナイスボール！" : a < 0.5 ? "" : "失投…", "", 700);
      resolve(g);
    };
    $("#stopBtn").onclick = stop;
    $("#gauge").onclick = stop;
  }

  // ---- 一球の結果表示 ----
  async function showPitchResult(res, timing, hk) {
    if (!res) return;
    ui.ball2d = null;
    ui.lastPitch = { x: res.pitch.x, y: res.pitch.y }; ui.lastPitchUntil = performance.now() + 1400;
    const pt = res.pitch;
    const sub = `${pt.type} ${pt.speed}km`;
    let main = { ball: "ボール", strike: "ストライク", swstrike: "空振り", foul: "ファウル", hbp: "死球", bunt: "バント" }[res.call] || "";
    if (timing != null && res.call === "swstrike") main += Math.abs(timing) > 160 ? "" : timing < -60 ? "（早い）" : timing > 60 ? "（遅い）" : "";
    if (res.call === "inplay" && res.batted) {
      main = res.batted.text;
      if (view && res.batted.kind !== "バント") { flash(sub, "", 600); await view.hitBall(res.batted); }
    }
    // 打席の結果（三振・四球など）
    if (res.paEnd && res.call !== "inplay") {
      if (res.call === "swstrike") main = "空振り三振";
      else if (res.call === "strike") main = "見逃し三振";
      else if (res.call === "foul") main = "三振";
      else if (res.call === "ball") main = "フォアボール";
      else if (res.call === "hbp") main = "デッドボール";
    }
    if (res.steal && res.call !== "inplay" && res.call !== "hbp") main += res.steal.ok ? "　盗塁成功" : "　盗塁失敗";
    flash(main, sub, 1200);
    renderScore(); renderFeed();
    await sleep(res.call === "inplay" ? 1100 : 900);
    if (!G.over && hk && hk !== G.inning + "-" + G.half) {
      // 攻守交代の直後
      const lastInning = G.log.slice().reverse().find(l => l.kind === "inning");
      if (lastInning) { flash("チェンジ", lastInning.text, 1000); await sleep(1000); }
    }
    setTeamsIn3D();
  }

  // ================= モード切替・采配 =================
  function switchMode(m) {
    mode = m;
    renderScore();
    runToken++;
    if (swingWaiter) swingWaiter = null;
    setTimeout(() => loop(), 50);
  }
  $("#modeBtn").onclick = () => switchMode(mode === "manual" ? "auto" : "manual");
  $("#feedBtn").onclick = () => { if (mode === "auto") return; setFeed(!$("#feed").classList.contains("on")); renderFeed(true); };
  $("#menuBtn").onclick = () => openMenu();
  $("#tacticBtn").onclick = () => openTactics();

  function sheet(html) { $("#sheetIn").innerHTML = html + `<button class="close" id="sheetClose">閉じる</button>`; $("#sheet").classList.add("on"); $("#sheetClose").onclick = closeSheet; }
  function closeSheet() { $("#sheet").classList.remove("on"); }
  $("#sheet").addEventListener("click", e => { if (e.target.id === "sheet") closeSheet(); });

  function openMenu() {
    sheet(`<h3>メニュー</h3>
      <button class="li" id="mLineup">両チームのオーダー</button>
      <button class="li" id="mQuit">試合をやめてタイトルへ</button>`);
    $("#mLineup").onclick = () => openLineups();
    $("#mQuit").onclick = () => { closeSheet(); runToken++; G = null; show("title"); };
  }

  function openLineups() {
    const block = s => `<div class="grp">${s.team.name}</div>` + s.order.map((o, i) => `<div class="li"><span>${i + 1}. ${E.POS_NAME[o.pos]} ${o.player.name}</span><small>ミ${o.player.meet} パ${o.player.power} 走${o.player.speed}</small></div>`).join("") +
      `<div class="li"><span>投 ${s.pitcher.name}</span><small>${G.ps(s.pitcher).pc}球</small></div>`;
    sheet(`<h3>オーダー</h3>${block(G.side[0])}${block(G.side[1])}`);
  }

  function openTactics() {
    if (!G || G.over) return;
    const me = G.side[userSide];
    const offense = G.half === userSide;
    let html = `<h3>采配（${offense ? "攻撃" : "守備"}）</h3>`;
    if (offense) {
      html += `<div class="grp">作戦（次の球）</div><div class="prow">
        <button class="pbtn" data-st="bunt">バント</button><button class="pbtn" data-st="steal" ${G.bases[0] || G.bases[1] ? "" : "disabled"}>盗塁</button>
        <button class="pbtn" data-st="hitrun" ${G.bases[0] ? "" : "disabled"}>エンドラン</button><button class="pbtn" data-st="">なし</button></div>`;
      html += `<div class="grp">代打（打者：${G.batter.name}）</div>`;
      html += me.bench.map(p => `<button class="li" data-ph="${p.id}"><span>${p.name}<small>　${p.pos}</small></span><small>ミ${p.meet} パ${p.power} 走${p.speed}</small></button>`).join("") || `<div class="note">控え野手がいません</div>`;
      const runners = G.bases.map((r, i) => r ? { r, i } : null).filter(Boolean);
      if (runners.length) {
        html += `<div class="grp">代走</div>`;
        for (const { r, i } of runners) {
          html += `<div class="note" style="margin:6px 2px">${i + 1}塁：${r.name}（走${r.speed}）→</div>`;
          html += me.bench.map(p => `<button class="li" data-pr="${p.id}" data-who="${r.id}"><span>${p.name}</span><small>走${p.speed}</small></button>`).join("");
        }
      }
    } else {
      const ps = G.ps(G.pitcher);
      html += `<div class="grp">継投（いまの投手：${G.pitcher.name} ${ps.pc}球）</div>`;
      html += me.bullpen.map(p => {
        const used = me.used.has(p.id);
        return `<button class="li" data-rp="${p.id}" ${used ? "disabled" : ""}><span>${p.name}<small>　${p.role}</small></span><small>${p.velo}km 制${p.control} 総${p.ovr}${used ? "（登板済）" : ""}</small></button>`;
      }).join("");
      html += `<div class="grp">その他</div><button class="li" id="ibb"><span>敬遠（${G.batter.name}）</span></button>`;
      html += `<div class="grp">守備交代</div>`;
      html += me.order.map((o, i) => o.pos === "DH" ? "" : `<div class="note" style="margin:6px 2px">${E.POS_NAME[o.pos]} ${o.player.name}（守${o.player.field}）→</div>` +
        me.bench.filter(p => p.pos === o.pos || (o.pos.match(/F$/) && p.pos === "OF") || (p.subPos || []).includes(o.pos)).map(p => `<button class="li" data-df="${p.id}" data-slot="${i}"><span>${p.name}</span><small>守${p.field} 肩${p.arm}</small></button>`).join("")).join("");
    }
    sheet(html);
    $$("#sheetIn [data-st]").forEach(b => b.onclick = () => { G.setStrategy(b.dataset.st || null); closeSheet(); if (mode === "manual" && G.half === userSide) renderPanelBat(); });
    $$("#sheetIn [data-ph]").forEach(b => b.onclick = () => { const p = me.bench.find(x => x.id === b.dataset.ph); G.substitute(userSide, G.off.bat, p); afterSub(); });
    $$("#sheetIn [data-pr]").forEach(b => b.onclick = () => {
      const p = me.bench.find(x => x.id === b.dataset.pr);
      const slot = me.order.findIndex(o => o.player.id === b.dataset.who);
      if (slot >= 0) G.substitute(userSide, slot, p); afterSub();
    });
    $$("#sheetIn [data-rp]").forEach(b => b.onclick = () => { const p = me.bullpen.find(x => x.id === b.dataset.rp); G.changePitcher(p); afterSub(); });
    $$("#sheetIn [data-df]").forEach(b => b.onclick = () => { const p = me.bench.find(x => x.id === b.dataset.df); G.substitute(userSide, Number(b.dataset.slot), p); afterSub(); });
    const ibb = $("#ibb"); if (ibb) ibb.onclick = () => { closeSheet(); G.intentionalWalk(); flash("敬遠", "", 900); renderScore(); renderFeed(); runToken++; setTimeout(loop, 400); };
  }
  function afterSub() {
    closeSheet(); renderScore(); renderFeed(); setTeamsIn3D();
    if (mode === "manual") { if (G.half !== userSide && pitchUIRefresh) pitchUIRefresh(); }
  }

  // ================= 結果画面 =================
  function showResult() {
    const a = G.side[0], h = G.side[1];
    const me = G.side[userSide];
    const win = G.winner === userSide ? "勝利！" : G.winner === -1 ? "引き分け" : "敗戦";
    const inn = Math.max(a.lineScore.length, h.lineScore.length);
    const row = s => `<tr><td class="n">${s.team.short}</td>${Array.from({ length: inn }, (_, i) => `<td>${s.lineScore[i] ?? ""}</td>`).join("")}<td><b>${s.runs}</b></td><td>${s.hits}</td><td>${s.errors}</td></tr>`;
    const bat = s => `<table><tr><th class="n" style="text-align:left">${s.team.short} 打撃</th><th>打</th><th>安</th><th>本</th><th>点</th><th>四</th><th>三</th></tr>` +
      s.order.map(o => o.player).concat(s.bench.filter(p => G.stats.has(p.id) && !s.order.some(o => o.player === p))).map(p => { const t = G.stats.get(p.id); if (!t) return ""; return `<tr><td class="n">${p.name}</td><td>${t.ab}</td><td>${t.h}</td><td>${t.hr}</td><td>${t.rbi}</td><td>${t.bb}</td><td>${t.k}</td></tr>`; }).join("") + `</table>`;
    const pit = s => {
      const ids = s.team.players.filter(p => p.type === "pitcher" && G.pitchStats.has(p.id));
      return `<table><tr><th class="n" style="text-align:left">${s.team.short} 投手</th><th>回</th><th>球</th><th>安</th><th>失</th><th>四</th><th>三</th></tr>` +
        ids.map(p => { const t = G.pitchStats.get(p.id); if (!t.bf && !t.pc) return ""; return `<tr><td class="n">${p.name}</td><td>${Math.floor(t.outs / 3)}${t.outs % 3 ? "." + t.outs % 3 : ""}</td><td>${t.pc}</td><td>${t.h}</td><td>${t.r}</td><td>${t.bb}</td><td>${t.k}</td></tr>`; }).join("") + `</table>`;
    };
    $("#result").innerHTML = `<h2>${win}</h2>
      <div style="text-align:center;color:var(--dim)">${a.team.short} ${a.runs} - ${h.runs} ${h.team.short}</div>
      <table><tr><th class="n"></th>${Array.from({ length: inn }, (_, i) => `<th>${i + 1}</th>`).join("")}<th>計</th><th>安</th><th>失</th></tr>${row(a)}${row(h)}</table>
      ${bat(me)}${pit(me)}${bat(G.side[1 - userSide])}${pit(G.side[1 - userSide])}
      <button class="big" id="againBtn">もう一度</button>`;
    $("#againBtn").onclick = () => { G = null; show("title"); initTitle(); };
    show("result");
  }

  // デバッグ用（自動テストから操作するため）
  window.__game = () => G;
  window.__ui = ui;
})();
