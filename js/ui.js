/* 画面と操作。試合の流れ（手動・自動）をまとめて管理する。 */
(function () {
  "use strict";
  const E = window.Engine;
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // 能力値のランク（パワプロ式：S 90〜／A 80〜／B 70〜／C 60〜／D 50〜／E 40〜／F 20〜／G 0〜19）
  const RANKS = [[90, "S"], [80, "A"], [70, "B"], [60, "C"], [50, "D"], [40, "E"], [20, "F"], [0, "G"]];
  const rankOf = v => RANKS.find(r => v >= r[0])[1];
  const rk = (label, v) => `${label}<span class="rk rk${rankOf(v)}">${rankOf(v)}</span>${v}`;
  const rkt = (label, v) => `${label}${rankOf(v)}${v}`; // 色を使えない所（選択肢）用

  // ファミコン風の表示（ドット文字・角ばった枠）。タイトルやメニューの画面にも使う
  const RETRO_UI = true;
    const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } },
  };

  // 投手の守備力（データにないので当面は全員50。値を入れれば打球処理に効く）
  TEAMS.forEach(t => t.players.forEach(p => { if (p.type === "pitcher" && p.field == null) p.field = 50; }));
  // 疲れの表示（疲れていなければ何も出さない）
  function fatigueTag(f) { f = f || 0; return f >= 45 ? ` <span class="ft hi">疲れ${Math.round(f)}</span>` : f >= 20 ? ` <span class="ft">やや疲れ${Math.round(f)}</span>` : ""; }
  // 試合中の疲れ（試合を始めるときに渡されたもの）
  let curFatigue = {};

  function show(id) {
    $$(".screen").forEach(s => s.classList.toggle("on", s.id === id));
    // ファミコン風は試合と結果の画面だけ（メニューは今風）
    document.body.classList.toggle("retro", RETRO_UI && (id === "game" || id === "result"));
  }

  // ================= 試合 =================
  let G = null, view = null, userSide = 1, mode = "manual", autoSpeed = 1, runToken = 0, gameInfo = null;
  const ov = $("#ov"), ctx = ov.getContext("2d");
  const ui = {
    aim: { x: 0, y: 0 }, showAim: false, pitchSel: "ストレート",
    ball2d: null, power: false, lastPitch: null, lastPitchUntil: 0, lastSpeed: "",
  };

  // 試合を始める。cfg：{ away, home, userSide, park（Parks の球場）, isDay, innings, mode, starters:[先攻,後攻], lineups, fatigue, label, onEnd(G) }
  let cfg = null;
  function startGame(c) {
    cfg = c;
    userSide = c.userSide;
    gameInfo = { label: c.label || "" };
    curFatigue = c.fatigue || {};
    const park = c.park || null;
    const isDay = !!c.isDay;
    const S = window.Settings ? Settings.get() : {};
    autoSpeed = S.speed || 2;
    G = c.resume ? E.Game.fromJSON(c.resume) : new E.Game({ away: c.away, home: c.home, starters: c.starters || [null, null], lineups: c.lineups, park, fatigue: curFatigue, cpuSides: c.cpuSides || [1 - userSide], innings: c.innings || 9, level: c.level || S.level || 3 });
    G._fatigueSaved = false;
    if (!c.resume) G.log.unshift({ text: `${gameInfo.label} ${park ? park.name + " " : ""}${isDay ? "デーゲーム" : "ナイター"}${park && park.roof === "retract" ? (park.dome ? "（屋根を閉めて）" : "（屋根を開けて）") : ""}${c.innings && c.innings < 9 ? `（${c.innings}回まで）` : ""}${park && park.windText ? "　" + park.windText : ""}`, kind: "info" });
    mode = c.mode || "manual";
    show("game");
    $("#game").classList.toggle("retro", RETRO_UI);
    if (view) { view.dispose(); view = null; }
    if (!window.__noBabylon && window.View3D) view = View3D.create($("#c3d"), { night: !isDay, park, fill: isDay ? 0.95 : 0.76, homeColor: c.home.color, awayColor: c.away.color });
    resizeOv();
    ui.paused = false; ui.timeReq = false;
    if (view && view.setManager) view.setManager(G.side[userSide].team, userSide === 1, mgrRect());
    lastHalfKey = null;
    setTeamsIn3D(true);
    renderScore();
    renderFeed(true);
    if (park && !c.resume) setTimeout(() => flash(park.name, [park.roof === "retract" ? (park.dome ? "屋根を閉めて" : "屋根を開けて") : "", park.windText || ""].filter(Boolean).join("　"), 2200), 300);
    loop();
  }
  function leaveGame(suspended) { runToken++; $("#tsheet").classList.remove("on"); $("#ticker").classList.remove("on"); hideBatUI(); G = null; if (view) { view.dispose(); view = null; } const c = cfg; cfg = null; if (c && c.onLeave) c.onLeave(); else if (window.App) App.home(); }

  let lastHalfKey = null;
  function setTeamsIn3D(force) {
    if (!view || !G || G.over) return;
    const key = G.inning + "-" + G.half + "-" + G.def.pitcher.id;
    if (force || key !== lastHalfKey) {
      const players = {};
      for (const o of G.def.order) if (o.pos !== "DH") players[o.pos] = o.player;
      players.P = G.def.pitcher;
      const relOf = side => side.bullpen.find(x => !side.used.has(x.id)) || side.bullpen[0];
      view.setTeams({ team: G.def.team, home: G.half === 0, players, reliever: relOf(G.def) }, { team: G.off.team, home: G.half === 1, reliever: relOf(G.off) });
      lastHalfKey = key;
    }
    view.setBatter(G.batter);
    if (view.setHomes) view.setHomes(G.shiftPos());
    updateBoard();
  }
  function updateBoard() {
    if (!view || !G) return;
    const b = G.over ? null : G.batter;
    view.updateScoreboard({
      teams: G.side.map(s => ({ name: s.team.key === "hawks" ? "HAWKS" : s.team.key === "buffaloes" ? "ORIX" : s.team.short, runs: s.runs, hits: s.hits })),
      lines: G.side.map(s => s.lineScore),
      batter: b ? b.name : "", sub: b ? `${E.POS_NAME[G.off.order[G.off.bat].pos]}　打率${b.stats && b.stats.avg != null ? b.stats.avg.toFixed(3).replace(/^0/, "") : "-"}　${(b.stats && b.stats.hr) || 0}本` : "",
      bso: G.over ? "" : `B${G.balls} S${G.strikes} O${G.outs}`, pitch: ui.lastSpeed,
    });
  }

  // 特殊能力（クイック◎〇× など）。〇◎は青、×は赤
  function skillsHTML(p) { const k = (p && p.skills) || []; return k.length ? " " + k.map(x => `<span class="sk ${/×/.test(x) ? "bad" : ""}">${x}</span>`).join(" ") : ""; }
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
      $("#info").innerHTML = `${G.off.bat + 1}番 ${E.POS_NAME[slot.pos]} <b>${b.name}</b><br>打率${b.stats && b.stats.avg != null ? b.stats.avg.toFixed(3).replace(/^0/, "") : "-"} ${rk("ミ", b.meet)} ${rk("パ", b.power)} ${rk("走", b.speed)}<br>今日 ${s.ab}打数${s.h}安打`;
      $("#info2").innerHTML = `投手 <b>${p.name}</b><br>${p.velo}km ${rk("制", p.control)} ${rk("ス", p.stamina)}${skillsHTML(p)}<br>${ps.pc}球`;
      // 打者・投手の情報は打席の最初だけ数秒出す
      const abKey = `${G.inning}-${G.half}-${b.id}-${p.id}-${G.outs}`;
      if (abKey !== ui.abKey) {
        ui.abKey = abKey;
        $("#info").classList.add("show"); $("#info2").classList.add("show");
        clearTimeout(ui.infoTimer);
        ui.infoTimer = setTimeout(() => { $("#info").classList.remove("show"); $("#info2").classList.remove("show"); }, 3500);
      }
    }
    renderPanels();
    $("#modeBtn").textContent = mode === "manual" ? "手動 ▶ 自動" : "自動 ▶ 手動";
    $("#modeBtn").classList.toggle("on", mode === "auto");
    // 9 Innings風のスコア表示
    const ABBR = { hawks: "SB", buffaloes: "ORX" };
    const setRow = (el, sd, i) => { el.querySelector(".ab").textContent = ABBR[sd.team.key] || sd.team.short; el.querySelector(".rn").textContent = sd.runs; el.classList.toggle("bat", !G.over && G.half === i); };
    setRow($("#sbA"), a, 0); setRow($("#sbH"), h, 1);
    $("#sbInn").textContent = G.over ? "終了" : `${G.inning}${G.half ? "▼" : "▲"}`;
    $("#sbB").textContent = G.balls; $("#sbS").textContent = G.strikes; $("#sbO").textContent = G.outs;
    document.querySelector(".sbBases .b1").classList.toggle("on", !!G.bases[0]);
    document.querySelector(".sbBases .b2").classList.toggle("on", !!G.bases[1]);
    document.querySelector(".sbBases .b3").classList.toggle("on", !!G.bases[2]);
    $("#game").classList.toggle("manual", mode === "manual");
  }

  // 下のパネル：投手と打者の名前・成績・能力（常に出す）
  function bar(lbl, v, txt) { return `<div class="bar"><span>${lbl}</span><i><b style="width:${Math.max(2, Math.min(100, v))}%"></b></i><em>${txt != null ? txt : rankOf(v) + v}</em></div>`; }
  function seasonOf(p) { return (cfg && cfg.season && cfg.season(p)) || null; }
  function renderPanels() {
    if (!G || G.over) { $("#ppanels").style.display = "none"; return; }
    $("#ppanels").style.display = "";
    const b = G.batter, p = G.pitcher, ps = G.ps(p), slot = G.off.order[G.off.bat];
    const sb = seasonOf(b), sp = seasonOf(p);
    const f3 = v => v.toFixed(3).replace(/^0/, "");
    const bLine = sb ? `${sb.ab ? f3(sb.h / sb.ab) : "-"} ${sb.hr}本 ${sb.rbi}打点` : b.stats ? `${b.stats.avg != null ? f3(b.stats.avg) : "-"} ${b.stats.hr || 0}本` : "";
    const pLine = sp ? `防御率${sp.outs ? (sp.r * 27 / sp.outs).toFixed(2) : "-"} ` : p.stats && p.stats.era != null ? `防御率${p.stats.era.toFixed(2)} ` : "";
    const today = G.st(b);
    $("#ppP").innerHTML = `<div class="h">投手 ${G.def.team.short}</div><div class="nm">${escapeHtml(p.name)}</div><div class="sub">${pLine}${ps ? ps.pc : 0}球</div>` +
      bar("球速", (p.velo - 120) * 2.5, p.velo + "km") + bar("制球", p.control) + bar("スタミナ", p.stamina);
    $("#ppB").innerHTML = `<div class="h">打者 ${G.off.bat + 1}番 ${E.POS_NAME[slot.pos]}</div><div class="nm">${escapeHtml(b.name)}</div><div class="sub">${bLine}　今日${today.ab}-${today.h}</div>` +
      bar("ミート", b.meet) + bar("パワー", b.power) + bar("走力", b.speed);
  }

  // ---------------- 一球速報 ----------------
  let feedShown = 0;
  function renderFeed(force) {
    const f = $("#feed");
    if (!force && feedShown === G.log.length) return;
    f.innerHTML = G.log.slice(-250).reverse().map(l => `<div class="fl ${l.kind}">${escapeHtml(l.text)}</div>`).join("");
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
  function flash(text, sub, ms, big) {
    const m = $("#msg");
    m.classList.toggle("big", !!big);
    m.innerHTML = escapeHtml(text) + (sub ? `<small>${escapeHtml(sub)}</small>` : "");
    m.classList.add("on");
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => m.classList.remove("on"), ms || 1100);
  }

  // ================= オーバーレイ（ゾーン・狙い・選手名） =================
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
      if (z && isFinite(z.left) && z.right - z.left > 8) return z;
    }
    const w = r.width * 0.2, h = w * 1.2, cx = r.width / 2, cy = r.height * 0.66;
    return { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 };
  }
  function z2s(x, y) {
    const z = zoneRect();
    return { x: (z.left + z.right) / 2 + x * (z.right - z.left) / 2, y: (z.top + z.bottom) / 2 - y * (z.bottom - z.top) / 2, sx: (z.right - z.left) / 2, sy: (z.bottom - z.top) / 2 };
  }

  function drawOverlay() {
    const r = $("#stage").getBoundingClientRect();
    // 画面の大きさが変わったら（横向き・パネルの表示切替など）重ね描きのキャンバスも合わせる
    { const dpr = window.devicePixelRatio || 1; if (Math.abs(ov.width - r.width * dpr) > 1 || Math.abs(ov.height - r.height * dpr) > 1) resizeOv(); }
    ctx.clearRect(0, 0, r.width, r.height);
    if (!G || $("#feed").classList.contains("on")) { requestAnimationFrame(drawOverlay); return; }
    const c = z2s(0, 0);
    if (!view) {
      ctx.fillStyle = "#b5835a"; ctx.beginPath(); ctx.ellipse(r.width / 2, r.height * 0.3, 28, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillRect(r.width / 2 - 6, r.height * 0.24, 12, 22);
    }
    layoutPitchMenu();
    // ストライクゾーン：打撃・投球の画面では出しっぱなし（打球の画面では隠す）
    const inPlay = view && view.busy && view.busy();
    if (!inPlay) {
      ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 1.5;
      ctx.strokeRect(c.x - c.sx, c.y - c.sy, c.sx * 2, c.sy * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.lineWidth = 1;
      for (const t of [-1 / 3, 1 / 3]) {
        ctx.beginPath(); ctx.moveTo(c.x + t * c.sx, c.y - c.sy); ctx.lineTo(c.x + t * c.sx, c.y + c.sy); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(c.x - c.sx, c.y + t * c.sy); ctx.lineTo(c.x + c.sx, c.y + t * c.sy); ctx.stroke();
      }
    }
    // 投球の狙い：変化球は手元から狙い（最終着地点）まで曲がっていく道筋を点線で、狙いはボールの絵
    if (ui.showAim) {
      if (ui.pitchSel !== "ストレート" && view && view.previewPath && G && G.pitcher) {
        const pp = (G.pitcher.pitches || []).find(x => x.name === ui.pitchSel);
        const pts = view.previewPath({ type: ui.pitchSel, x: ui.aim.x, y: ui.aim.y, brk: pp ? pp.brk : 3 }, G.pitcher.throws);
        if (pts.length > 1) {
          ctx.save(); ctx.setLineDash([4, 4]); ctx.lineWidth = 2; ctx.strokeStyle = "rgba(248,216,120,.95)";
          ctx.beginPath(); pts.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.stroke(); ctx.restore();
        }
      }
      // 狙いのボール：制球力が高いほど小さい（投げた球はほぼこのボールの範囲に行く）
      const p = z2s(ui.aim.x, ui.aim.y);
      let br = Math.max(7, E.BALL_R * c.sx * 1.15);
      if (G && G.aimHalf) { const h = G.aimHalf(); br = Math.max(4, h * Math.min(c.sx, c.sy)); }
      drawBallIcon(p.x, p.y, br, br > 14 ? 0.8 : 1);   // 大きいボールは少し透かしてゾーンが見えるように
    }
    // 打つとき：相手の変化球が最後に来る場所（黄色い輪、だんだん濃く）
    if (ui.incoming && !inPlay) {
      const now = performance.now(), ic = ui.incoming;
      if (now >= ic.from && now < ic.until) {
        const p = z2s(ic.x, ic.y), a = Math.min(1, (now - ic.from) / 180), rr = Math.max(6, E.BALL_R * c.sx * 1.1);
        ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = "#f8d878"; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, rr, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(p.x - rr - 4, p.y); ctx.lineTo(p.x - rr + 3, p.y); ctx.moveTo(p.x + rr - 3, p.y); ctx.lineTo(p.x + rr + 4, p.y); ctx.stroke();
        ctx.restore();
      }
    }
    // 3Dが使えない時のボール
    if (!view && ui.ball2d) {
      const bb = ui.ball2d, now = performance.now();
      const k = clamp((now - bb.start) / bb.flight, 0, 1);
      if (now >= bb.start && now < bb.start + bb.flight + 200) {
        const sx = r.width / 2, sy = r.height * 0.28;
        const e = z2s(bb.pt.x - bb.pt.dx + bb.pt.dx * k * k, bb.pt.y - bb.pt.dy + bb.pt.dy * k * k);
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(sx + (e.x - sx) * k, sy + (e.y - sy) * k, 2 + 6 * k, 0, Math.PI * 2); ctx.fill();
      }
    }
    // 直前の球の到達点：ボールの絵を大きめに出し、黄色い輪を広げて知らせる。約2.5秒でだんだん消す
    if (ui.lastPitch && !inPlay) {
      const age = performance.now() - ui.lastPitchAt;
      if (age >= 0 && age < 2500) {
        const p = z2s(ui.lastPitch.x, ui.lastPitch.y), rb = Math.max(7, E.BALL_R * c.sx * 1.2), a = age < 1800 ? 1 : 1 - (age - 1800) / 700;
        if (age < 600) { ctx.save(); ctx.globalAlpha = 1 - age / 600; ctx.strokeStyle = "#f8d878"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, rb + age / 600 * rb * 2.2, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
        drawBallIcon(p.x, p.y, rb, a);
      }
    }
    // 打球中の選手名
    if (view) {
      ctx.font = FONT(11); ctx.textAlign = "center";
      for (const l of view.nameLabels()) {
        ctx.font = l.big ? FONT(18, 900) : FONT(11);
        ctx.lineWidth = l.big ? 4 : 3; ctx.strokeStyle = "rgba(0,0,0,.75)"; ctx.strokeText(l.text, l.x, l.y);
        ctx.fillStyle = l.side === "def" ? "#ffffff" : l.side === "out" ? "#ff5252" : l.side === "safe" ? "#69f0ae" : "#ffd34d"; ctx.fillText(l.text, l.x, l.y);
      }
    }
    // 打球中：右上（スコアの下）に小さな地図（走者・打球・OUTランプ）
    const ms = view && view.miniState && view.miniState();
    if (ms) drawMini(ctx, ms);
    requestAnimationFrame(drawOverlay);
  }
  requestAnimationFrame(drawOverlay);
  // ボールの絵（白い球、黒い縁、赤い縫い目）
  function drawBallIcon(x, y, r, alpha) {
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.fillStyle = "#fcfcfc"; ctx.strokeStyle = "#000"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "#f83800"; ctx.lineWidth = Math.max(1, r * 0.16);
    ctx.beginPath(); ctx.arc(x - r * 1.25, y, r * 0.95, -0.75, 0.75); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + r * 1.25, y, r * 0.95, Math.PI - 0.75, Math.PI + 0.75); ctx.stroke();
    ctx.restore();
  }
  function FONT(px, w) { return RETRO_UI ? `${px + 2}px "DotGothic16", monospace` : `${w || "bold"} ${px}px -apple-system, sans-serif`; }
  function drawMini(ctx, ms) {
    const B45 = 19.4;
    const W = ctx.canvas.clientWidth || ctx.canvas.width;
    const sb = $("#sbox").getBoundingClientRect(), st = $("#stage").getBoundingClientRect();
    const S = 36, cx = W - 16 - 34, cy = sb.bottom - st.top + 14 + S * 0.75;
    const k = S / 27.4;   // 塁間 19.4m の対角が地図で S
    const map = (x, z) => ({ x: cx + x * k, y: cy - (z - B45) * k });
    // 内野の菱形
    ctx.save();
    const P = [[0, 0], [B45, B45], [0, 2 * B45], [-B45, B45]].map(([x, z]) => map(x, z));
    ctx.fillStyle = "rgba(40,90,40,.55)"; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.5;
    ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ffffff"; for (const p of P) { ctx.beginPath(); ctx.rect(p.x - 3, p.y - 3, 6, 6); ctx.fill(); }
    // 走者と打球
    ctx.fillStyle = "#ffd34d"; for (const [x, z] of ms.runners) { const p = map(x, z); if (Math.abs(p.x - cx) < S * 1.4 && Math.abs(p.y - cy) < S * 1.4) { ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fill(); } }
    if (ms.ball) { const p = map(ms.ball[0], ms.ball[1]); if (Math.abs(p.x - cx) < S * 1.4 && Math.abs(p.y - cy) < S * 1.4) { ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2); ctx.fill(); } }
    // OUT ランプ
    const outs = Math.min(3, (ui.outs0 || 0) + ms.outs);
    const ox = cx - 31, oy = cy + S * 0.72 + 6;
    ctx.fillStyle = "#000"; ctx.fillRect(ox, oy, 62, 16); if (RETRO_UI) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.strokeRect(ox, oy, 62, 16); }
    ctx.font = FONT(10); ctx.textAlign = "left"; ctx.fillStyle = "#ffffff"; ctx.fillText("OUT", ox + 6, oy + 12);
    for (let i = 0; i < 2; i++) { ctx.fillStyle = i < outs ? "#f83800" : "#555b63"; if (RETRO_UI) ctx.fillRect(ox + 32 + i * 11, oy + 4, 8, 8); else { ctx.beginPath(); ctx.arc(ox + 36 + i * 11, oy + 8, 4, 0, Math.PI * 2); ctx.fill(); } }
    ctx.restore();
  }

  // ================= 入力 =================
  const stage = $("#stage");
  const inp = { mode: null, down: false, x0: 0, y0: 0, t0: 0, lastX: 0, lastY: 0, resolved: false };
  let swingWaiter = null, throwWaiter = null;
  stage.addEventListener("pointerdown", e => {
    if (!inp.mode) return;
    inp.down = true; inp.x0 = inp.lastX = e.clientX; inp.y0 = inp.lastY = e.clientY; inp.t0 = performance.now(); inp.resolved = false;
    stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  stage.addEventListener("pointermove", e => {
    if (!inp.down) return;
    if (inp.mode === "pitch") {
      const c = z2s(0, 0);
      ui.aim.x = clamp(ui.aim.x + (e.clientX - inp.lastX) / c.sx * 0.5, -2, 2);
      ui.aim.y = clamp(ui.aim.y - (e.clientY - inp.lastY) / c.sy * 0.5, -2, 2);
      renderPitchTitle();
    } else if (inp.mode === "bat" && !inp.resolved) {
      const dx = e.clientX - inp.x0, dy = e.clientY - inp.y0;
      if (Math.hypot(dx, dy) > 24) { inp.resolved = true; batGesture(dx, dy); }
    }
    inp.lastX = e.clientX; inp.lastY = e.clientY;
    e.preventDefault();
  });
  const up = e => {
    if (!inp.down) return;
    inp.down = false;
    if (inp.mode === "bat" && !inp.resolved) { inp.resolved = true; batGesture(e.clientX - inp.x0, e.clientY - inp.y0); }
    else if (inp.mode === "pitch" && throwWaiter) throwWaiter();
  };
  stage.addEventListener("pointerup", up);
  stage.addEventListener("pointercancel", () => { inp.down = false; });

  // スワイプの向き→スイングの種類（指が触れた時刻をスイングの時刻とする）
  function batGesture(dx, dy) {
    let type = "normal";
    if (Math.hypot(dx, dy) > 24) {
      if (Math.abs(dy) > Math.abs(dx)) type = dy < 0 ? "upper" : "down";
      else {
        const left = G.batter.bats === "左";
        type = (dx < 0) !== left ? "pull" : "oppo"; // 右打者は左（三塁側）へのスワイプが引っ張り
      }
    }
    if (swingWaiter) swingWaiter({ t: inp.t0, type });
  }

  // ================= メインループ =================
  async function loop() {
    const token = ++runToken;
    while (G && !G.over && token === runToken) {
      renderScore();
      if (ui.timeReq) await runTime();
      if (token !== runToken) return;
      if (mode === "auto") await autoStep(token);
      else {
        // 手動で遊んだ量（ミッション用）：打席・安打・投げたアウト
        const M = G._man || (G._man = { pa: 0, hits: 0, outs: 0, any: false, allManual: true });
        const outsAbs = () => ((G.inning - 1) * 2 + G.half) * 3 + G.outs;
        const myPA = () => { let n = 0; for (const p of G.side[userSide].team.players) { const s = G.stats.get(p.id); if (s) n += s.pa; } return n; };
        const bat = G.half === userSide, pa0 = myPA(), h0 = G.side[userSide].hits, o0 = outsAbs();
        if (bat) await manualBat(token); else await manualPitch(token);
        if (G) { M.any = true; if (bat) { M.pa += myPA() - pa0; M.hits += G.side[userSide].hits - h0; } else M.outs += Math.max(0, outsAbs() - o0); }
      }
      if (token !== runToken) return;
      renderFeed();
    }
    if (G && G.over && token === runToken) {
      if (!G._fatigueSaved) { G._fatigueSaved = true; if (cfg && cfg.onEnd) cfg.onEnd(G); }
      renderScore(); renderFeed(); updateBoard();
      await sleep(1200); showResult();
    }
  }

  // ---- 自動 ----
  async function autoStep(token) {
    if (G) (G._man || (G._man = { pa: 0, hits: 0, outs: 0, any: false, allManual: true })).allManual = false;
    setFeed(false); hideBatUI();
    $("#hint").textContent = ""; inp.mode = null; ui.showAim = false;
    $("#ticker").classList.add("on");
    const before = G.half;
    G.autoPitch();
    renderScore(); renderFeed(); renderTicker();
    if (G.half !== before) setTeamsIn3D(); else setTeamsIn3D();
    await sleep(SPEED_MS[autoSpeed] || 700);
  }
  // 演出の速さ（自動進行）：ゆっくり・ふつう・速い・とても速い（設定で選び、試合中も変えられる）
  const SPEED_MS = [0, 1100, 700, 250, 60];
  function renderPanelAuto() {
    const sp = ["", "ゆっくり", "ふつう", "速い", "とても速い"];
    $("#panel").innerHTML = `<div class="ptitle"><span>自動で進行中（一球速報）</span><span>速さ</span></div>
      <div class="prow">${[1, 2, 3, 4].map(v => `<button class="pbtn ${autoSpeed === v ? "sel" : ""}" data-sp="${v}">${sp[v]}</button>`).join("")}
      <button class="pbtn go" id="toManual">手動</button></div>`;
    $$("#panel [data-sp]").forEach(b => b.onclick = () => { autoSpeed = Number(b.dataset.sp); if (window.Settings) Settings.set({ speed: autoSpeed }); renderPanelAuto(); });
    $("#toManual").onclick = () => switchMode("manual");
  }

  // 自動進行の一球速報：球場の映像のまま、下に文字で最近の数球を流す
  function renderTicker() {
    const L = G.log.filter(l => l.kind !== "batter").slice(-3);
    $("#ticker").innerHTML = L.map((l, i) => `<div class="${l.kind} ${i < L.length - 1 ? "old" : ""}">${escapeHtml(l.text)}</div>`).join("");
  }

  // ---- 手動：打撃（タップでスイング、スワイプで打ち分け） ----
  async function manualBat(token) {
    setFeed(false); closePitchMenu(true); $("#ticker").classList.remove("on");
    ui.showAim = false; inp.mode = "bat";
    $("#hint").textContent = "タップでスイング／上下左右にスワイプで打ち分け";
    renderPanelBat();
    G.cpuDefense();
    renderScore(); updateBoard();
    if (G.over) return;
    const sel = G.cpuPitchChoice();
    ui.idle = true;
    await sleep(600);
    await waitResume();
    ui.idle = false;
    if (token !== runToken) return;
    const pt = G.preparePitch(sel);
    const windup = 1250;   // 投球動作（足を上げてから投げるまで）。参考動画の実際の投球に合わせて長め
    const arrive = view ? view.throwPitch(pt, G.pitcher.throws, windup) : performance.now() + windup + pt.flight;
    if (window.SFX) setTimeout(() => SFX.pitch(), Math.max(0, arrive - pt.flight - performance.now() - 60));
    startStealView(pt, windup);
    if (view && view.squareBunt && G.strategy === "bunt") setTimeout(() => { if (token === runToken) view.squareBunt(); }, windup * 0.4);
    if (!view) ui.ball2d = { pt, start: performance.now() + windup, flight: pt.flight };
    const releaseAt = arrive - pt.flight;
    // 変化球の到達点：投げた瞬間から、球が最後に来る場所に印を出す
    ui.incoming = pt.type !== "ストレート" ? { x: pt.x, y: pt.y, from: releaseAt, until: arrive + 120 } : null;
    window.__arrive = arrive;
    const sw = await new Promise(res => {
      let done = false;
      const finish = v => { if (!done) { done = true; swingWaiter = null; res(v); } };
      swingWaiter = g => { if (g.t < releaseAt - 80) return; finish(g); };  // 投げる前のタップは無視
      const tick = () => { if (done) return; if (performance.now() > arrive + 170) finish(null); else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    inp.mode = null;
    if (token !== runToken) return;
    let swing, contactAt = 0;
    if (G.strategy === "bunt") swing = null;
    else if (!sw) swing = { swing: false };
    else {
      swing = { swing: true, mode: "tap", timing: sw.t - arrive, type: sw.type, power: ui.power };
      // バットが球に届く瞬間：球が本塁に来る時刻に合わせる（早すぎ・遅すぎのときはタップから決まった速さで振る）
      contactAt = clamp(arrive, sw.t + 40, sw.t + 260);
      if (view) view.swing(sw.type, { contactAt });
      if (window.SFX) SFX.swing();
    }
    const now = performance.now();
    // 打球が飛び出すのは、球が本塁に来て、かつバットが届いてから
    const goAt = Math.max(arrive, contactAt || 0);
    if (now < goAt) await sleep(goAt - now);
    await resolveAndShow(pt, swing, sw ? sw.t - arrive : null);
  }

  function renderPanelBat() {
    // 画面に出すのは「強振」と「バント」だけ。盗塁・エンドランはタイムメニューの「作戦」から
    const f = $("#powerFab"), bt = $("#buntFab");
    const bunt = G && G.strategy === "bunt";
    f.classList.add("show"); f.classList.toggle("sel", !!ui.power && !bunt);
    f.textContent = ui.power && !bunt ? "強振\nON" : "強振";
    f.onclick = e => { e.stopPropagation(); ui.power = !ui.power; if (ui.power && G.strategy === "bunt") G.setStrategy(null); renderPanelBat(); };
    f.onpointerdown = e => e.stopPropagation();
    bt.classList.add("show"); bt.classList.toggle("sel", bunt);
    bt.textContent = bunt ? "バント\nON" : "バント";
    bt.onclick = e => { e.stopPropagation(); if (!G || G.over || G.half !== userSide) return; G.setStrategy(bunt ? null : "bunt"); if (!bunt) ui.power = false; renderPanelBat(); };
    bt.onpointerdown = e => e.stopPropagation();
  }
  function hideBatUI() { $("#powerFab").classList.remove("show"); $("#buntFab").classList.remove("show"); }

  // ---- 手動：投球（球種を選び、指を置いて狙い、離すと投げる） ----
  let pitchUIRefresh = null;
  function renderPitchTitle() {
    const el = $("#ptCourse"); if (el && G && !G.over) el.textContent = E.courseName(ui.aim.x, ui.aim.y, G.batter.bats);
  }
  async function manualPitch(token) {
    setFeed(false); hideBatUI(); $("#ticker").classList.remove("on");
    G.cpuOffense();
    renderScore(); updateBoard();
    if (G.over) return;
    if (!(ui.pitchSel === "ストレート" || G.pitcher.pitches.some(x => x.name === ui.pitchSel))) ui.pitchSel = "ストレート";
    // まず球種を選ぶ（円形メニュー）→ 指を置いて狙い、離すと投げる
    ui.showAim = false; inp.mode = null;
    $("#hint").textContent = "球種を選んでください";
    ui.idle = true;
    await new Promise(res => {
      throwWaiter = () => { if (ui.paused) return; throwWaiter = null; res(); };
      pitchUIRefresh = () => renderPanelPitch();
      openPitchMenu();
    });
    ui.idle = false;
    pitchUIRefresh = null; inp.mode = null;
    closePitchMenu(true);
    if (token !== runToken) return;
    ui.showAim = false;
    $("#hint").textContent = "";
    const pt = G.preparePitch({ type: ui.pitchSel, tx: ui.aim.x, ty: ui.aim.y }, 1);
    const windup = 1150;
    const arrive = view ? view.throwPitch(pt, G.pitcher.throws, windup) : performance.now() + windup + pt.flight;
    if (window.SFX) setTimeout(() => SFX.pitch(), Math.max(0, arrive - pt.flight - performance.now() - 60));
    startStealView(pt, windup);
    if (view && view.squareBunt && G.strategy === "bunt") setTimeout(() => { if (token === runToken) view.squareBunt(); }, windup * 0.4);
    if (!view) ui.ball2d = { pt, start: performance.now() + windup, flight: pt.flight };
    await sleep(Math.max(0, arrive - performance.now()));
    if (token !== runToken) return;
    await resolveAndShow(pt, null, null, true);
  }
  // 円形の球種メニュー：中央に直球、上・左・右・下に変化球。ゲージは変化量（直球は球速）
  function gaugeHTML(n) { n = clamp(Math.round(n), 0, 10); let h = ""; for (let i = 0; i < 10; i++) h += `<i class="${i < n ? "on" : ""}"></i>`; return `<span class="pg">${h}</span>`; }
  // 球種メニューの大きさと位置をストライクゾーンに合わせる（カメラが動いても毎フレーム合わせ直す）
  // 中央のストレートはゾーンの中、ほかの球種はゾーンの上下左右の縁に少しはみ出して置く
  function layoutPitchMenu() {
    const m = $("#pmenu"); if (!m.classList.contains("on")) return;
    const c = z2s(0, 0), sx = Math.max(34, c.sx), sy = Math.max(30, c.sy);
    const key = [c.x | 0, c.y | 0, sx | 0, sy | 0].join(); if (m.dataset.k === key) return; m.dataset.k = key;
    m.style.left = c.x + "px"; m.style.top = c.y + "px";
    const cw = Math.round(Math.max(58, Math.min(sx, sy) * 1.5)), ow = Math.round(Math.max(72, sx * 1.35)), oh = Math.round(Math.max(28, sy * 0.42));
    const fs = Math.max(10, Math.min(14, Math.round(oh * 0.42)));
    const slots = [[0, -Math.max(sy, cw / 2) - oh * 0.5 - 2], [-Math.max(sx, cw / 2) - ow * 0.5 + 6, 0], [Math.max(sx, cw / 2) + ow * 0.5 - 6, 0], [0, Math.max(sy, cw / 2) + oh * 0.5 + 2]];
    const ring = m.querySelector(".ring"); if (ring) Object.assign(ring.style, { left: -sx + "px", top: -sy + "px", width: sx * 2 + "px", height: sy * 2 + "px" });
    const ctr = m.querySelector(".ctr"); if (ctr) Object.assign(ctr.style, { width: cw + "px", height: cw + "px", fontSize: Math.max(9, Math.min(fs, Math.floor((cw - 8) / 5.4))) + "px", padding: "0" });
    m.querySelectorAll(".opt").forEach((b, i) => Object.assign(b.style, { left: slots[i][0] + "px", top: slots[i][1] + "px", width: ow + "px", height: oh + "px", fontSize: fs + "px", padding: "1px 3px 0" }));
  }
  function openPitchMenu() {
    const p = G.pitcher, m = $("#pmenu");
    let html = `<div class="ring"></div><button class="ctr ${ui.pitchSel === "ストレート" ? "sel" : ""}" data-t="ストレート" style="left:0;top:0">ストレート${gaugeHTML((p.velo - 128) / 3)}<small style="display:block;font-size:.8em">${p.velo}km</small></button>`;
    p.pitches.slice(0, 4).forEach((t, i) => {
      html += `<button class="opt ${ui.pitchSel === t.name ? "sel" : ""}" data-t="${t.name}">${t.name}${gaugeHTML(t.brk / 7 * 10)}</button>`;
    });
    m.innerHTML = html; m.classList.add("on"); m.dataset.k = ""; layoutPitchMenu();
    $("#pchip").classList.remove("on");
    inp.mode = null; ui.showAim = false;
    m.querySelectorAll("button").forEach(b => {
      b.onpointerdown = e => e.stopPropagation();
      b.onclick = e => { e.stopPropagation(); ui.pitchSel = b.dataset.t; closePitchMenu(); };
    });
  }
  function closePitchMenu(all) {
    $("#pmenu").classList.remove("on");
    const chip = $("#pchip");
    if (all) { chip.classList.remove("on"); return; }
    chip.textContent = `${ui.pitchSel} ▲ 球種を変える`;
    chip.classList.add("on");
    chip.onpointerdown = e => e.stopPropagation();
    chip.onclick = e => { e.stopPropagation(); openPitchMenu(); };
    ui.showAim = true; inp.mode = "pitch";
    $("#hint").textContent = "指を置いて狙いを動かし、離すと投球";
  }
  function renderPanelPitch() { if ($("#pmenu").classList.contains("on")) openPitchMenu(); }

  // ---- タイム：左上の監督の小窓をタップ。投球の合間ならすぐ、プレー中なら次の合間に止める ----
  function mgrRect() {
    const b = $("#mgrBox").getBoundingClientRect(), c = $("#c3d").getBoundingClientRect();
    return { x: b.left - c.left + 2, y: b.top - c.top + 2, w: b.width - 4, h: b.height - 4 - 12 };
  }
  window.addEventListener("resize", () => { if (view && view.layoutManager) setTimeout(() => view.layoutManager(mgrRect()), 50); });
  $("#mgrBox").onpointerdown = e => e.stopPropagation();
  $("#mgrBox").onclick = e => {
    e.stopPropagation();
    if (!G || G.over || ui.paused || ui.timeReq) return;
    ui.timeReq = true; $("#mgrBox").classList.add("req");
    if (view && view.managerAct) view.managerAct("time");
    if (ui.idle) runTime();
    else $("#hint").textContent = "タイムを要求しました（プレーが切れたら止まります）";
  };
  let resumeTime = null;
  function waitResume() { return ui.paused ? new Promise(r => { const t = setInterval(() => { if (!ui.paused) { clearInterval(t); r(); } }, 80); }) : Promise.resolve(); }
  async function runTime() {
    if (ui.paused) return waitResume();
    ui.timeReq = false; ui.paused = true;
    // 投球の操作は止める（球種メニュー・狙いを一旦しまう）
    const menuWas = $("#pmenu").classList.contains("on"), aimWas = inp.mode === "pitch", hint = $("#hint").textContent;
    $("#pmenu").classList.remove("on"); $("#pchip").classList.remove("on");
    inp.mode = null; ui.showAim = false; inp.down = false;
    $("#hint").textContent = "";
    if (view && view.managerAct) view.managerAct("time");
    flash("タイム", "", 900, true);
    if (window.SFX) SFX.call("タイム");
    openTimeMenu();
    await new Promise(r => { resumeTime = r; });
    resumeTime = null;
    $("#timeBar").classList.remove("on"); $("#tsheet").classList.remove("on"); $("#mgrBox").classList.remove("req");
    if (view && view.managerAct) view.managerAct("idle");
    ui.paused = false;
    if (G && !G.over && throwWaiter) { if (menuWas) openPitchMenu(); else if (aimWas) closePitchMenu(); }
    $("#hint").textContent = hint;
    renderScore();
  }
  // ---- タイムメニュー：画面の下から出る1列（その場で使えない項目は薄く表示して押せない） ----
  function tsheet(html) { $("#tsheetIn").innerHTML = html; $("#tsheet").classList.add("on"); $$("#tsheetIn button").forEach(b => b.onpointerdown = e => e.stopPropagation()); }
  function resumeFromTime() { $("#tsheet").classList.remove("on"); closeSheet(); if (resumeTime) resumeTime(); }
  function openTimeMenu() {
    if (!G || G.over) return resumeFromTime();
    const offense = G.half === userSide, left = G.visitsLeft(userSide);
    const it = (id, t, sub, dis, cls) => `<button class="ti ${cls || ""}" id="${id}" ${dis ? "disabled" : ""}><b>${t}</b><small>${sub}</small></button>`;
    tsheet(`<div class="th"><b>タイム</b><button id="tmBack">試合に戻る</button></div>
      ${it("tmStr", "作戦", "盗塁・エンドラン・スクイズ（攻撃中だけ）", !offense)}
      ${it("tmSub", "選手交代", "代打・代走・継投・守備交代")}
      ${it("tmShift", "守備シフト", "内野：前進・中間・ゲッツー／外野：前進・後退（長打警戒）／バント／引っ張り対策", offense)}
      ${it("tmCoach", "コーチ", `マウンドへ行く（残り${left}回）`, offense || left <= 0)}
      ${it("tmIbb", "申告敬遠", "打者を一塁へ歩かせる", offense)}
      ${it("tmMode", "手動・自動", `いまは${mode === "manual" ? "手動" : "自動"}（押すと${mode === "manual" ? "自動" : "手動"}に）`)}
      ${it("tmSave", "セーブ", "続けながら保存", !(cfg && cfg.onSuspend))}
      ${it("tmQuit", "試合中断", cfg && cfg.onSuspend ? "保存してホームへ戻る" : "やめてもどる（この試合は保存されません）", false, "red")}`);
    $("#tmBack").onclick = resumeFromTime;
    $("#tmStr").onclick = openStrategy;
    $("#tmSub").onclick = () => { $("#tsheet").classList.remove("on"); openTactics(true); };
    $("#tmShift").onclick = openShift;
    $("#tmCoach").onclick = async () => {
      if (G.visitsLeft(userSide) <= 0) return;
      $("#tsheet").classList.remove("on");
      G.moundVisit(userSide);
      renderFeed();
      if (view && view.moundVisit) await view.moundVisit(G.def.team, userSide === 1);
      else await sleep(1500);
      flash("マウンドで一息", `${G.pitcher.name}が少し落ち着いた（次の3人）`, 1600);
      if (G && !G.over) resumeFromTime();
    };
    $("#tmIbb").onclick = () => {
      $("#tsheet").classList.remove("on");
      G.intentionalWalk(); flash("申告敬遠", "", 900); if (window.SFX) SFX.call("ボール");
      renderScore(); renderFeed(); setTeamsIn3D();
      runToken++; swingWaiter = null; throwWaiter = null; inp.mode = null;
      if (resumeTime) resumeTime();
      setTimeout(loop, 400);
    };
    $("#tmMode").onclick = () => { const m = mode === "manual" ? "auto" : "manual"; $("#tsheet").classList.remove("on"); if (resumeTime) resumeTime(); switchMode(m); };
    $("#tmSave").onclick = () => { if (cfg && cfg.onSuspend) { cfg.onSuspend(G.toJSON(), false); flash("セーブしました", "", 900); } };
    $("#tmQuit").onclick = () => {
      if (cfg && cfg.onSuspend) { cfg.onSuspend(G.toJSON(), true); $("#tsheet").classList.remove("on"); leaveGame(true); }
      else if (confirm("試合をやめますか？（この試合は保存されません）")) { $("#tsheet").classList.remove("on"); leaveGame(); }
    };
  }
  function openStrategy() {
    const st = G.strategy, r1 = !!G.bases[0], r2 = !!G.bases[1], r3 = !!G.bases[2];
    const b = (v, t, sub, dis) => `<button class="ti ${st === v ? "sel" : ""}" data-st="${v}" ${dis ? "disabled" : ""}><b>${t}</b><small>${sub}</small></button>`;
    tsheet(`<div class="th"><b>作戦（次の球）</b><button id="tmBack2">もどる</button></div>
      ${b("steal", "盗塁", "走者がスタートを切る", !(r1 || r2))}
      ${b("hitrun", "エンドラン", "走者が走り、打者は必ず打つ", !r1)}
      ${b("bunt", r3 ? "スクイズ・バント" : "バント", "次の球をバントする")}
      ${b("", "作戦なし", "打者にまかせる")}`);
    $("#tmBack2").onclick = openTimeMenu;
    $$("#tsheetIn [data-st]").forEach(x => x.onclick = () => { G.setStrategy(x.dataset.st || null); if (x.dataset.st === "bunt") ui.power = false; resumeFromTime(); if (mode === "manual" && G.half === userSide) renderPanelBat(); });
  }
  function openShift() {
    const sh = G.getShift(1 - G.half);
    const opt = (k, v, t) => `<button class="ti ${sh[k] === v ? "sel" : ""}" data-k="${k}" data-v="${v}"><b>${t}</b></button>`;
    tsheet(`<div class="th"><b>守備シフト</b><button id="tmBack2">もどる</button></div>
      <div class="grp2">内野</div><div class="row2">${opt("inf", "normal", "定位置")}${opt("inf", "mid", "中間")}${opt("inf", "in", "前進")}${opt("inf", "dp", "ゲッツー")}</div>
      <div class="grp2">外野</div><div class="row2">${opt("of", "normal", "定位置")}${opt("of", "in", "前進")}${opt("of", "deep", "後退（長打警戒）")}</div>
      <div class="grp2">そのほか</div><div class="row2">${opt("bunt", true, "バントへの備え")}${opt("pull", true, "引っ張り対策")}</div>
      <div class="grp2">引っ張り対策は打者に合わせて左右に寄せます（右打者は三塁側、左打者は一塁側）</div>
      <button class="ti" id="tmShReset"><b>すべて定位置に戻す</b></button>`);
    $("#tmBack2").onclick = openTimeMenu;
    $$("#tsheetIn [data-k]").forEach(x => x.onclick = () => {
      const k = x.dataset.k, v = x.dataset.v === "true" ? !sh[k] : x.dataset.v;
      G.setShift(1 - G.half, { [k]: v }); setTeamsIn3D(); openShift();
    });
    $("#tmShReset").onclick = () => { G.setShift(1 - G.half, { inf: "normal", of: "normal", bunt: false, pull: false }); setTeamsIn3D(); openShift(); };
  }

  // ---- 盗塁：投げる前に計画を決め、走者のスタートから見せる ----
  function startStealView(pt, windup) {
    const sp = G.planSteal(pt);
    if (sp && view && view.stealStart) view.stealStart(sp, windup, pt.flight);
  }
  // 盗塁の判定が出るまで見せ、際どければリクエスト
  async function showSteal(res, before) {
    const s = res.steal;
    if (!s || !view || !view.stealFinish) return;
    if (!s.applied) { view.stealCancel(res.call === "foul" ? "back" : "clear"); return; }
    await view.stealFinish();
    flash(s.out ? "アウト" : "セーフ", `${s.runner.name} ${s.from === 0 ? "二盗" : "三盗"}`, 1000, true);
    if (window.SFX) SFX.call(s.out ? "アウト" : "セーフ");
    await sleep(1000);
    await maybeRequestSteal(res, before);
    view.stealClear();
  }
  async function maybeRequestSteal(res, before) {
    const s = res.steal;
    if (!s || !s.applied || Math.abs(s.margin) >= 0.2) return;
    if (!G.requests) G.requests = [2, 2];
    const offSide = before.half;
    const side = s.out ? offSide : 1 - offSide;   // 判定で損をした側
    if (G.requests[side] <= 0) return;
    const c = { base: s.from + 2, out: s.out, truth: s.truth };
    let go;
    if (side === userSide && mode === "manual") go = await askRequest(c);
    else go = Math.random() < (s.out !== s.truth ? 0.8 : 0.12);
    if (!go) return;
    const who = side === userSide && mode === "manual" ? "リクエスト" : `${G.side[side].team.short}がリクエスト`;
    flash(who, "リプレイで検証中…", 1500);
    await sleep(1500);
    view.stealStart(s.plan, 800, res.pitch.flight, { replay: true });
    await view.stealFinish();
    const r = G.reviewSteal(res);
    if (r && r.overturned) flash(`判定変更：${s.out ? "アウト" : "セーフ"}`, `${s.runner.name} ${s.out ? "盗塁失敗" : "盗塁成功"}`, 1800);
    else { G.requests[side]--; flash(`判定どおり：${s.out ? "アウト" : "セーフ"}`, `残りのリクエスト ${G.requests[side]}回`, 1800); }
    renderScore(); renderFeed(); updateBoard();
    await sleep(1800);
  }

  // ---- 効果音：一球の結果の音（ミット・打球音・審判の声・歓声） ----
  function playPitchSounds(res, cpuBat) {
    if (!window.SFX) return;
    const X = SFX, b = res.batted;
    if (res.call === "inplay") X.bat(b ? clamp((b.ev - 110) / 55, 0, 1) : 0.6);
    else if (res.call === "foul") X.foul();
    else if (res.call === "swstrike") { if (cpuBat) X.swing(); X.mitt(true); }
    else if (res.call === "strike") X.mitt(true);
    else if (res.call === "ball") X.mitt(false);
    else if (res.call === "hbp") X.glove();
    if (res.call === "strike" || res.call === "swstrike" || res.call === "foul" && res.paEnd) X.call(res.paEnd ? "ストライク、バッターアウト" : "ストライク");
    else if (res.call === "ball" && res.paEnd) X.call("フォアボール");
    else if (res.call === "hbp") X.call("デッドボール");
    if (res.call === "inplay" && b) {
      if (b.type === "hr") { setTimeout(() => X.cheer(1), 350); setTimeout(() => X.fanfare(), 1800); }
      else if (b.hitBases > 0 && !b.out) setTimeout(() => X.cheer(0.35 + 0.15 * b.hitBases), 450);
      else if (b.type === "air" && b.dist > 85) setTimeout(() => X.ooh(), 1100);
    }
  }
  // ボタンを押した音
  document.addEventListener("click", e => { if (window.SFX && e.target.closest && e.target.closest("button")) SFX.click(); }, true);

  // ---- 一球の結果：エンジンで決めて、3Dで見せる ----
  async function resolveAndShow(pt, swing, timing, cpuBat) {
    const hk = G.inning + "-" + G.half;
    const before = { bases: G.bases.slice(), batter: G.batter, logLen: G.log.length, half: G.half };
    const runs0 = [G.side[0].runs, G.side[1].runs];
    const res = G.resolvePitch(pt, swing);
    if (!res) return;
    setTimeout(() => {
      if (!view || !view.managerAct || !G) return;
      const my = G.side[userSide].runs - runs0[userSide], their = G.side[1 - userSide].runs - runs0[1 - userSide];
      if (my > 0) view.managerAct("clap"); else if (their > 0) view.managerAct("sad");
    }, 1500);
    if (cpuBat && view && (res.call === "swstrike" || res.call === "foul" || res.call === "inplay")) view.swing("normal", { atImpact: true });
    ui.ball2d = null;
    ui.lastPitch = { x: pt.x, y: pt.y }; ui.lastPitchAt = performance.now();
    ui.lastSpeed = `${pt.speed}km`;
    const sub = `${pt.type} ${pt.speed}km`;
    playPitchSounds(res, cpuBat);
    await showSteal(res, before);
    let main = { ball: "ボール", strike: "ストライク", swstrike: "空振り", foul: "ファウル", hbp: "死球", bunt: "バント" }[res.call] || "";
    if (timing != null && res.call === "swstrike" && Math.abs(timing) < 170) main += timing < -60 ? "（早い）" : timing > 60 ? "（遅い）" : "";
    if (view && (res.call === "foul" || res.call === "inplay")) view.contactFx(res.batted ? clamp((res.batted.ev - 120) / 40, 0.4, 1.3) : 0.5);
    // ファウル：打球がどこへ飛んだかを見せて、「ファウル」を大きく出す
    if (res.call === "foul" && view && view.foulFx && !res.paEnd) { flash("ファウル", sub, 1300, true); await view.foulFx({ play: res.foulPlay, timing }); main = ""; }
    if (res.call === "inplay" && res.batted) {
      main = res.batted.text;
      if (res.batted.type === "hr") flash("HOME RUN!", res.batted.text.replace("ホームラン！", ""), 3200, true);
      ui.outs0 = res.before ? res.before.outs : G.outs;
      if (view && res.batted.anim) await view.playPlay(res.batted);
      if (window.SFX) {
        const b = res.batted;
        if (b.type !== "hr" && b.out && b.type !== "foul") SFX.call("アウト");
        if (b.type !== "hr" && G.side[0].runs + G.side[1].runs > runs0[0] + runs0[1]) SFX.fanfare();
      }
      // リクエスト（ビデオ判定）
      const rq = await maybeRequest(res, before);
      if (rq) main = rq;
      else if (res.batted.text) main = res.batted.text;
    }
    if (res.paEnd && res.call !== "inplay") {
      if (res.call === "swstrike") main = "空振り三振";
      else if (res.call === "strike") main = "見逃し三振";
      else if (res.call === "foul") main = "三振";
      else if (res.call === "ball") main = "フォアボール";
      else if (res.call === "hbp") main = "デッドボール";
    }
    if (res.steal && res.steal.applied) main += res.steal.ok ? "　盗塁成功" : "　盗塁失敗";
    if (!(res.batted && res.batted.bases === 4) && main) flash(main, sub, 1200);
    renderScore(); renderFeed(); updateBoard();
    await sleep(res.call === "inplay" ? 900 : 800);
    if (!G.over && hk !== G.inning + "-" + G.half) {
      const lastInning = G.log.slice().reverse().find(l => l.kind === "inning");
      if (lastInning) { flash("チェンジ", lastInning.text, 1000); await sleep(1000); }
    }
    setTeamsIn3D();
  }

  // ---- リクエスト：際どい判定を映像で見直す（1試合2回まで。覆れば回数は減らない） ----
  async function maybeRequest(res, before) {
    const B = res.batted;
    if (!B || !B.calls || !B.calls.length || G.over && !res.requestable) return null;
    const offSide = before.half, defSide = 1 - before.half;
    if (!G.requests) G.requests = [2, 2];
    // 各チームにとって不利な際どい判定（最後のもの）
    const against = side => {
      const list = (res.requestable || []).filter(c => side === offSide ? c.out : !c.out);
      return list.length ? list[list.length - 1] : null;
    };
    let side = null, call = null;
    for (const s of [userSide, 1 - userSide]) {
      const c = against(s);
      if (!c || G.requests[s] <= 0) continue;
      if (s === userSide && mode === "manual") {
        const ok = await askRequest(c);
        if (ok) { side = s; call = c; break; }
      } else {
        const wrong = c.out !== c.truth;
        if (Math.random() < (wrong ? 0.8 : 0.12)) { side = s; call = c; break; }
      }
    }
    if (call == null) return null;
    const who = side === userSide && mode === "manual" ? "リクエスト" : `${G.side[side].team.short}がリクエスト`;
    flash(who, "リプレイで検証中…", 1500);
    await sleep(1500);
    ui.outs0 = res.before ? res.before.outs : G.outs;
    if (view && B.anim) await view.playPlay(B, { slow: true, focus: call });
    const r = G.review(res, call.i);
    if (!r) return null;
    if (r.overturned) {
      flash(`判定変更：${call.truth ? "アウト" : "セーフ"}`, r.play.text, 1800);
    } else {
      G.requests[side]--;
      flash(`判定どおり：${call.out ? "アウト" : "セーフ"}`, `残りのリクエスト ${G.requests[side]}回`, 1800);
    }
    renderScore(); renderFeed(); updateBoard();
    await sleep(1800);
    return null;
  }
  function askRequest(c) {
    return new Promise(res => {
      const btn = $("#reqBtn");
      btn.innerHTML = `リクエスト<small>${["本塁", "一塁", "二塁", "三塁", "本塁"][c.base]}の${c.out ? "アウト" : "セーフ"}　残り${G.requests[userSide]}回</small>`;
      btn.classList.add("on");
      const done = v => { clearTimeout(tm); btn.classList.remove("on"); btn.onclick = null; res(v); };
      btn.onclick = e => { e.stopPropagation(); done(true); };
      const tm = setTimeout(() => done(false), 4000);
    });
  }

  // ================= モード切替・采配 =================
  function switchMode(m) {
    mode = m; renderScore(); runToken++;
    swingWaiter = null; throwWaiter = null; inp.mode = null;
    setTimeout(() => loop(), 50);
  }
  $("#modeBtn").onclick = () => switchMode(mode === "manual" ? "auto" : "manual");
  $("#feedBtn").onclick = () => { if (mode === "auto") return; setFeed(!$("#feed").classList.contains("on")); renderFeed(true); };
  $("#menuBtn").onclick = () => openMenu();
  $("#feed").addEventListener("click", () => { if (mode === "manual") setFeed(false); });
  $("#menuFab").onpointerdown = e => e.stopPropagation();
  $("#changeFab").onpointerdown = e => e.stopPropagation();
  $("#menuFab").onclick = e => { e.stopPropagation(); openMenu(); };
  $("#changeFab").onclick = e => { e.stopPropagation(); openTactics(); };
  $("#tacticBtn").onclick = () => openTactics();

  function sheet(html) { $("#sheetIn").innerHTML = html + `<button class="close" id="sheetClose">閉じる</button>`; $("#sheet").classList.add("on"); $("#sheetClose").onclick = closeSheet; }
  function closeSheet() { const was = $("#sheet").classList.contains("on"); $("#sheet").classList.remove("on"); if (was && tacticsFromTime && ui.paused && !$("#tsheet").classList.contains("on")) { tacticsFromTime = false; openTimeMenu(); } }
  $("#sheet").addEventListener("click", e => { if (e.target.id === "sheet") closeSheet(); });

  function openMenu() {
    if (!G) return;
    const offense = !G.over && G.half === userSide && mode === "manual";
    const st = G.strategy;
    const stBtns = offense ? `<div class="grp">作戦（次の球）</div><div class="prow">
        <button class="pbtn ${st === "bunt" ? "sel" : ""}" data-st="bunt">バント</button>
        <button class="pbtn ${st === "steal" ? "sel" : ""}" data-st="steal" ${G.bases[0] || G.bases[1] ? "" : "disabled"}>盗塁</button>
        <button class="pbtn ${st === "hitrun" ? "sel" : ""}" data-st="hitrun" ${G.bases[0] ? "" : "disabled"}>エンドラン</button></div>` : "";
    sheet(`<h3>メニュー</h3>${stBtns}
      <button class="li" id="mMode">${mode === "manual" ? "自動で進める（一球速報）" : "手動に戻す"}</button>
      <button class="li" id="mSound">効果音：${window.SFX && SFX.on ? "ON（押すとOFF）" : "OFF（押すとON）"}</button>
      <button class="li" id="mFeed">一球速報を見る</button>
      <button class="li" id="mTactic">采配・選手交代</button>
      <button class="li" id="mLineup">両チームのオーダー</button>
      <button class="li" id="mFace">選手の顔</button>
      <button class="li" id="mQuit">試合をやめる</button>`);
    $$("#sheetIn [data-st]").forEach(b => b.onclick = () => { G.setStrategy(G.strategy === b.dataset.st ? null : b.dataset.st); closeSheet(); });
    $("#mMode").onclick = () => { closeSheet(); switchMode(mode === "manual" ? "auto" : "manual"); };
    $("#mFeed").onclick = () => { closeSheet(); setFeed(true); renderFeed(true); };
    $("#mSound").onclick = () => { if (window.SFX) SFX.setOn(!SFX.on); openMenu(); };
    $("#mTactic").onclick = () => openTactics();
    $("#mLineup").onclick = () => openLineups();
    $("#mFace").onclick = () => openFaces(userSide);
    $("#mQuit").onclick = () => { closeSheet(); leaveGame(); };
  }
  // 選手の顔：顔つき・髪型・ひげを選ぶ（ボタンを押すたびに次の種類へ）
  function openFaces(sideIdx) {
    if (!window.PlayerModel) return;
    const PM = window.PlayerModel;
    const team = G.side[sideIdx].team;
    const row = p => {
      const f = PM.faceOf(p);
      return `<div class="li faceRow"><span>${p.no} ${p.name}</span><span class="faceBtns">
        <button class="pbtn" data-fid="${p.id}" data-k="face">${PM.FACE_NAMES[f.face]}</button>
        <button class="pbtn" data-fid="${p.id}" data-k="hair">${PM.HAIR_NAMES[f.hair]}</button>
        <button class="pbtn" data-fid="${p.id}" data-k="beard">${PM.BEARD_NAMES[f.beard]}</button></span></div>`;
    };
    sheet(`<h3>選手の顔</h3><div class="prow"><button class="pbtn ${sideIdx === 0 ? "sel" : ""}" id="fs0">${G.side[0].team.short}</button><button class="pbtn ${sideIdx === 1 ? "sel" : ""}" id="fs1">${G.side[1].team.short}</button></div>
      <div class="note">顔つき・髪型・ひげ（押すと次の種類に変わります）</div>${team.players.map(row).join("")}`);
    $("#fs0").onclick = () => openFaces(0); $("#fs1").onclick = () => openFaces(1);
    $$("#sheetIn [data-fid]").forEach(b => b.onclick = () => {
      const p = team.players.find(x => x.id === b.dataset.fid);
      const f = Object.assign({}, PM.faceOf(p));
      f[b.dataset.k] = (f[b.dataset.k] + 1) % 4;
      PM.setFace(p.id, f);
      const st = document.getElementById("sheetIn").scrollTop;
      openFaces(sideIdx);
      document.getElementById("sheetIn").scrollTop = st;
      lastHalfKey = null;
      setTeamsIn3D(true);
    });
  }
  function aptLine(p) { const a = p.apt || {}; return ["C", "1B", "2B", "3B", "SS", "OF"].map(k => `${{ C: "捕", "1B": "一", "2B": "二", "3B": "三", SS: "遊", OF: "外" }[k]}${a[k] != null ? a[k] : "-"}`).join(" "); }
  function openLineups() {
    const block = s => `<div class="grp">${s.team.name}</div>` + s.order.map((o, i) => `<div class="li li2"><span>${i + 1}. ${E.POS_NAME[o.pos]} ${o.player.name}${fatigueTag(o.player.fatigue)}</span><small>${rk("パ", o.player.power)} ${rk("ミ", o.player.meet)} ${rk("走", o.player.speed)} ${rk("肩", o.player.arm)} ${rk("送", o.player.throw)} ${rk("捕", o.player.catch)} ${rk("守", E.fieldAt(o.player, o.pos))} ${rk("回", o.player.rec)}</small><small>守備適性 ${aptLine(o.player)}</small></div>`).join("") +
      `<div class="li li2"><span>投 ${s.pitcher.name}${fatigueTag(s.pitcher.fatigue)}</span><small>${s.pitcher.velo}km ${rk("制", s.pitcher.control)} ${rk("ス", s.pitcher.stamina)} ${rk("回", s.pitcher.rec)} ${rk("守", s.pitcher.field)}${skillsHTML(s.pitcher)} ${G.ps(s.pitcher).pc}球</small><small>変化 ${(s.pitcher.pitches || []).map(x => x.name + x.brk).join(" ")}</small></div>`;
    sheet(`<h3>オーダー</h3>${block(G.side[0])}${block(G.side[1])}`);
  }

  function openTactics(fromTime) {
    if (!G || G.over) return;
    tacticsFromTime = !!fromTime;
    const me = G.side[userSide];
    const offense = G.half === userSide;
    let html = `<h3>選手交代（${offense ? "攻撃" : "守備"}）</h3>`;
    if (offense) {
      html += `<div class="grp">代打（打者：${G.batter.name}）</div>`;
      html += me.bench.map(p => `<button class="li" data-ph="${p.id}"><span>${p.name}<small>　${p.pos}</small>${fatigueTag(p.fatigue)}</span><small>${rk("ミ", p.meet)} ${rk("パ", p.power)} ${rk("走", p.speed)}</small></button>`).join("") || `<div class="note">控え野手がいません</div>`;
      const runners = G.bases.map((r, i) => r ? { r, i } : null).filter(Boolean);
      if (runners.length) {
        html += `<div class="grp">代走</div>`;
        for (const { r, i } of runners) {
          html += `<div class="note" style="margin:6px 2px">${i + 1}塁：${r.name}（${rk("走", r.speed)}）→</div>`;
          html += me.bench.map(p => `<button class="li" data-pr="${p.id}" data-who="${r.id}"><span>${p.name}</span><small>${rk("走", p.speed)}</small></button>`).join("");
        }
      }
    } else {
      const ps = G.ps(G.pitcher);
      html += `<div class="grp">継投（いまの投手：${G.pitcher.name} ${ps.pc}球）</div>`;
      html += me.bullpen.map(p => {
        const used = me.used.has(p.id);
        return `<button class="li" data-rp="${p.id}" ${used ? "disabled" : ""}><span>${p.name}<small>　${p.role}</small>${fatigueTag(p.fatigue)}</span><small>${p.velo}km ${rk("制", p.control)} ${rk("総", p.ovr)}${skillsHTML(p)}${used ? "（登板済）" : ""}</small></button>`;
      }).join("");
      html += `<div class="grp">守備交代</div>`;
      html += me.order.map((o, i) => o.pos === "DH" ? "" : `<div class="note" style="margin:6px 2px">${E.POS_NAME[o.pos]} ${o.player.name}（${rk("守", E.fieldAt(o.player, o.pos))}）→</div>` +
        me.bench.filter(p => E.fieldAt(p, o.pos) >= 30).sort((a, b) => E.fieldAt(b, o.pos) - E.fieldAt(a, o.pos)).map(p => `<button class="li" data-df="${p.id}" data-slot="${i}"><span>${p.name}${fatigueTag(p.fatigue)}</span><small>${rk("守", E.fieldAt(p, o.pos))} ${rk("肩", p.arm)} ${rk("送", p.throw)} ${rk("捕", p.catch)}</small></button>`).join("")).join("");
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
  let tacticsFromTime = false;
  function afterSub() {
    closeSheet(); renderScore(); renderFeed(); setTeamsIn3D(true);
    if (mode === "manual" && G.half !== userSide && pitchUIRefresh) pitchUIRefresh();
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
      <div style="text-align:center;color:var(--dim)">${gameInfo.label}　${a.team.short} ${a.runs} - ${h.runs} ${h.team.short}</div>
      <table><tr><th class="n"></th>${Array.from({ length: inn }, (_, i) => `<th>${i + 1}</th>`).join("")}<th>計</th><th>安</th><th>失</th></tr>${row(a)}${row(h)}</table>
      ${bat(me)}${pit(me)}${bat(G.side[1 - userSide])}${pit(G.side[1 - userSide])}
      <button class="big" id="againBtn">${(cfg && cfg.doneLabel) || "ホームへ"}</button>`;
    $("#againBtn").onclick = () => leaveGame();
    show("result");
  }

  window.GameUI = { startGame, show, leave: leaveGame, fatigueTag };
  // 自動テスト用
  window.__game = () => G;
  window.__view = () => view;
  window.__ui = ui;
  window.__inp = inp;
})();
