/* ペナントレース：日程・試合の進行・順位表・成績・チーム管理・セーブ（3つまで）。
   実在12球団（セ・パ各6球団）。同じリーグの各球団と各3試合＋交流戦は他リーグの各球団と各1試合。
   CPU同士の試合は結果だけ自動で決まる（中身は同じ試合の計算を一気に進める）。 */
(function () {
  "use strict";
  const E = window.Engine;
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const A = () => window.App;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  };
  const WD = ["日", "月", "火", "水", "木", "金", "土"];
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parseD = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const label = s => { const d = parseD(s); return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
  const click = () => { if (window.SFX) SFX.click(); };

  // ================= 選手と球団 =================
  // 元のデータ（TEAMS）は書き換えず、セーブごとの変更（能力・所属）は S.pmods / S.rost に持つ
  const BASE = {}; TEAMS.forEach(t => t.players.forEach(p => { BASE[p.id] = p; }));
  const TB = {}; TEAMS.forEach(t => { TB[t.key] = t; });
  let S = null, SLOT = 0;          // 今のペナント（セーブの中身）と、セーブ先
  let PL = {};                      // 選手id → 選手（変更を反映したもの）
  function buildPL() {
    PL = {};
    for (const id in BASE) PL[id] = Object.assign({}, BASE[id], (S.pmods && S.pmods[id]) || {});
    if (S.extra) for (const id in S.extra) PL[id] = Object.assign({}, S.extra[id]);
  }
  const P = id => PL[id];
  function rosterIds(k) { return S.rost[k].ids; }
  function isFarm(k, id) { return S.rost[k].ni.includes(id); }
  // 試合に出る1軍だけの球団（試合の計算に渡す形）
  function gameTeam(k) {
    const t = TB[k] || S.otherTeams[k];
    const ids = rosterIds(k).filter(id => !isFarm(k, id));
    return { key: t.key, name: t.name, short: t.short, color: t.color, color2: t.color2, league: t.league, players: ids.map(P) };
  }
  // 1軍28人（投手12人＋野手16人が目安）を総合力の高い順に決める
  function autoFarm(ids) {
    const ps = ids.map(P);
    const pit = ps.filter(p => p.type === "pitcher").sort((a, b) => b.ovr - a.ovr);
    const bat = ps.filter(p => p.type === "batter").sort((a, b) => b.ovr - a.ovr);
    const nP = Math.min(pit.length, 13), nB = Math.min(bat.length, 28 - nP);
    const up = new Set(pit.slice(0, nP).concat(bat.slice(0, nB)).map(p => p.id));
    // 捕手は1軍に2人以上
    const cs = bat.filter(p => p.pos === "C");
    if (cs.filter(p => up.has(p.id)).length < 2) cs.slice(0, 2).forEach(p => { if (!up.has(p.id)) { const drop = bat.slice(0, nB).reverse().find(q => q.pos !== "C" && up.has(q.id)); if (drop) up.delete(drop.id); up.add(p.id); } });
    return ids.filter(id => !up.has(id));
  }

  // ================= 日程 =================
  // 1リーグの総当たり（円の回し方）。奇数なら毎日1球団が休み
  function roundRobin(keys) {
    const arr = keys.slice(); if (arr.length % 2) arr.push(null);
    const n = arr.length, rounds = [];
    for (let r = 0; r < n - 1; r++) {
      const g = [];
      for (let i = 0; i < n / 2; i++) { const a = arr[i], b = arr[n - 1 - i]; if (a && b) g.push((r + i) % 2 ? [a, b] : [b, a]); }
      rounds.push(g);
      arr.splice(1, 0, arr.pop());
    }
    return rounds;   // [[ [home, away], ... ], ...]
  }
  // 日付を [from, to] の間に count 日、だいたい等間隔に置く（ハッシュ用の飛ばす期間 skip）
  function spread(year, from, to, count, skip) {
    const a = new Date(year, from[0] - 1, from[1]), b = new Date(year, to[0] - 1, to[1]);
    const days = []; for (let d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) { const s = ymd(d); if (!(skip && s >= skip[0] && s <= skip[1])) days.push(s); }
    const out = []; for (let i = 0; i < count; i++) out.push(days[Math.round(count === 1 ? 0 : i * (days.length - 1) / (count - 1))]);
    return out;
  }
  function buildSchedule(year, pa, se) {
    const lg = [pa, se].map(keys => { const rr = roundRobin(keys), out = []; for (let c = 0; c < 3; c++) rr.forEach(g => out.push(g.map(([h, a]) => c % 2 ? [a, h] : [h, a]))); return out; });
    // 交流戦：他リーグの各球団と1試合ずつ
    const nI = Math.max(pa.length, se.length), inter = [];
    for (let r = 0; r < nI; r++) {
      const g = [];
      pa.forEach((k, i) => { const o = se[(i + r) % se.length]; if (o && !g.some(x => x.includes(o))) g.push((i + r) % 2 ? [k, o] : [o, k]); });
      inter.push(g);
    }
    const nL = lg[0].length, pre = Math.ceil(nL * 0.6), post = nL - pre;
    const dPre = spread(year, [3, 26], [5, 27], pre);
    const dInt = spread(year, [6, 1], [6, 22], nI);
    const dPost = spread(year, [7, 2], [9, 28], post, [`${year}-07-13`, `${year}-07-21`]);
    // 主催をならす：主催の少ない方（同じなら前の試合がビジターだった方）を主催に。同じ相手との3試合は2対1に
    const hc = {}, last = {}, pairH = {};
    const balance = rounds => rounds.forEach(g => g.forEach(m => {
      const [x, y] = m, pk = [x, y].sort().join("|"); pairH[pk] = pairH[pk] || {};
      const sc = k => (hc[k] || 0) * 2 + (last[k] === "h" ? 1 : 0) + ((pairH[pk][k] || 0) >= 2 ? 9 : 0);
      const h = sc(x) <= sc(y) ? x : y, a = h === x ? y : x;
      m[0] = h; m[1] = a; hc[h] = (hc[h] || 0) + 1; last[h] = "h"; last[a] = "a"; pairH[pk][h] = (pairH[pk][h] || 0) + 1;
    }));
    const seqL = i => lg[0][i].concat(lg[1][i]);
    balance(Array.from({ length: pre }, (_, i) => seqL(i))); balance(inter); balance(Array.from({ length: post }, (_, i) => seqL(pre + i)));
    const days = [];
    const push = (date, kind, games) => days.push({ date, kind, games: games.map(([h, a]) => ({ h, a, res: null })) });
    for (let i = 0; i < pre; i++) push(dPre[i], "league", lg[0][i].concat(lg[1][i]));
    for (let i = 0; i < nI; i++) push(dInt[i], "inter", inter[i]);
    for (let i = 0; i < post; i++) push(dPost[i], "league", lg[0][pre + i].concat(lg[1][pre + i]));
    days.forEach(d => { d.day = Schedule.isDayGame(parseD(d.date)); });
    return days;
  }

  // ================= 新しいペナント =================
  function create(my, slot, level) {
    const pa = TEAMS.filter(t => t.league === "パ").map(t => t.key), se = TEAMS.filter(t => t.league === "セ").map(t => t.key);
    const year = 2027;
    S = { v: 1, year, my, level, slot, created: Date.now(), leagues: { "パ": pa, "セ": se }, otherTeams: {},
      days: buildSchedule(year, pa, se), di: 0, rec: {}, bat: {}, pit: {}, fat: {}, rost: {}, pmods: {}, order: null, sp: null, news: [], phase: "season", log: [] };
    TEAMS.forEach(t => { S.rec[t.key] = { w: 0, l: 0, t: 0, rs: 0, ra: 0 }; });
    buildPL();
    TEAMS.forEach(t => { const ids = t.players.map(p => p.id); S.rost[t.key] = { ids, ni: autoFarm(ids) }; });
    SLOT = slot;
    S.news.unshift(`${year}年シーズン開幕！ ${TB[my].name}の監督に就任しました`);
    save();
  }
  function save() {
    S.saved = Date.now();
    if (!store.set("b9.slot" + SLOT, S)) alert("保存できませんでした（端末の空き容量を確認してください）");
    store.set("b9.lastSlot", SLOT);
  }
  function load(slot) { const s = store.get("b9.slot" + slot, null); if (!s) return false; S = s; SLOT = slot; buildPL(); return true; }

  // ================= 試合の結果を記録 =================
  const fatRate = p => (p.type === "pitcher" ? 7 : 9) + (p.rec != null ? p.rec : 50) * 0.1;   // 1試合ごとに戻る量（先発は中5試合くらいで回復）
  function record(G, day) {
    const [a, h] = G.side;
    const ra = S.rec[a.team.key], rh = S.rec[h.team.key];
    ra.rs += a.runs; ra.ra += h.runs; rh.rs += h.runs; rh.ra += a.runs;
    if (G.winner === 0) { ra.w++; rh.l++; } else if (G.winner === 1) { rh.w++; ra.l++; } else { ra.t++; rh.t++; }
    // 疲れ：その球団の全員が少し回復してから、出た選手に疲れがたまる
    for (const sd of G.side) {
      for (const id of rosterIds(sd.team.key)) { const f = S.fat[id]; if (f) { const g = f - fatRate(P(id)); if (g > 0.5) S.fat[id] = Math.round(g * 10) / 10; else delete S.fat[id]; } }
      for (const id of sd.used) {
        const p = P(id); if (!p) continue;
        if (p.type === "pitcher") { const ps = G.ps({ id }); S.fat[id] = Math.min(100, (S.fat[id] || 0) + (ps ? ps.pc : 0) * 0.8); }
        else { const isC = sd.order.some(o => o.player.id === id && o.pos === "C"); S.fat[id] = Math.min(100, (S.fat[id] || 0) + (isC ? 20 : 14)); }
      }
    }
    // 打撃成績
    for (const sd of G.side) for (const id of sd.used) {
      const p = P(id); if (!p) continue;
      const t = G.stats.get(id);
      if (p.type === "batter" || t) {
        const b = S.bat[id] || (S.bat[id] = { g: 0, pa: 0, ab: 0, h: 0, d2: 0, d3: 0, hr: 0, rbi: 0, bb: 0, k: 0, sb: 0, r: 0 });
        b.g++; if (t) for (const k in t) b[k] = (b[k] || 0) + t[k];
      }
    }
    // 投手成績と勝ち・負け・セーブ
    const pitchersOf = sd => Array.from(G.pitchStats.keys()).filter(id => sd.team.players.some(p => p.id === id) && (G.pitchStats.get(id).bf || G.pitchStats.get(id).pc));
    const dec = {};
    if (G.winner !== -1) {
      const W = G.side[G.winner], L = G.side[1 - G.winner];
      const wp = pitchersOf(W), lp = pitchersOf(L);
      const need = Math.round(Math.min(9, G.regIn) * 5 / 9) * 3;   // 先発が勝ちになる投球回（9回なら5回）
      const st = wp[0], so = G.pitchStats.get(st).outs;
      const win = so >= need ? st : wp.slice(1).sort((x, y) => G.pitchStats.get(y).outs - G.pitchStats.get(x).outs)[0] || st;
      dec[win] = "w";
      const lose = lp.slice().sort((x, y) => G.pitchStats.get(y).r - G.pitchStats.get(x).r)[0];
      if (lose) dec[lose] = "l";
      const last = wp[wp.length - 1], margin = W.runs - L.runs;
      if (last !== win && margin <= 3 && G.pitchStats.get(last).outs >= 3) dec[last] = "sv";
    }
    for (const sd of G.side) pitchersOf(sd).forEach((id, i) => {
      const t = G.pitchStats.get(id);
      const s = S.pit[id] || (S.pit[id] = { g: 0, gs: 0, outs: 0, h: 0, r: 0, bb: 0, k: 0, hr: 0, w: 0, l: 0, sv: 0 });
      s.g++; if (i === 0) s.gs++;
      for (const k of ["outs", "h", "r", "bb", "k", "hr"]) s[k] += t[k] || 0;
      if (dec[id]) s[dec[id]]++;
    });
    return { h: h.runs, a: a.runs, w: G.winner, inn: G.inning, dec };
  }

  // CPU同士（や、結果だけ見る試合）を一気に計算する
  function simGame(g, day) {
    const home = gameTeam(g.h), away = gameTeam(g.a);
    const park = Parks.forGame(Parks.ofTeam(g.h) || "p_hawks", { roofOpen: Parks.roofOpen(Parks.ofTeam(g.h), day.day), isDay: day.day, month: parseD(day.date).getMonth() + 1 });
    const mine = g.h === S.my ? 1 : g.a === S.my ? 0 : -1;
    const lineups = [null, null], starters = [null, null];
    if (mine >= 0) { const lu = myLineup(mine ? home : away), sp = mySp(mine ? home : away); lineups[mine] = lu; starters[mine] = sp; }
    const G = new E.Game({ away, home, park, fatigue: S.fat, cpuSides: [0, 1], lineups, starters, level: 3 });
    let n = 0; while (!G.over && n++ < 8000) G.autoPitch();
    return G;
  }
  // 自分の球団のオーダー（決めていなければ自動。1軍にいない選手が入っていたら自動に戻す）
  function myLineup(team) {
    if (!S.order) return null;
    const ok = S.order.every(o => team.players.some(p => p.id === o.id)) && S.order.length === 9;
    return ok ? S.order.map(o => ({ player: team.players.find(p => p.id === o.id), pos: o.pos })) : null;
  }
  function mySp(team) {
    const p = S.sp && team.players.find(p => p.id === S.sp && p.type === "pitcher");
    if (p) return p;
    return restedStarter(team);
  }
  function restedStarter(team) {
    const sps = team.players.filter(p => p.type === "pitcher" && p.role === "先発").sort((a, b) => b.ovr - a.ovr);
    return sps.find(p => (S.fat[p.id] || 0) < 25) || sps.slice().sort((a, b) => (S.fat[a.id] || 0) - (S.fat[b.id] || 0))[0];
  }

  // 1日分を進める（自分の試合は userG があればそれを使う）
  function playDay(userG) {
    const day = S.days[S.di];
    for (const g of day.games) {
      if (g.res) continue;
      const G = (userG && (g.h === S.my || g.a === S.my)) ? userG : simGame(g, day);
      g.res = record(G, day);
    }
    const mg = day.games.find(g => g.h === S.my || g.a === S.my);
    if (mg) {
      const vs = mg.h === S.my ? mg.a : mg.h, me = mg.h === S.my ? mg.res.h : mg.res.a, op = mg.h === S.my ? mg.res.a : mg.res.h;
      S.news.unshift(`${label(day.date)} vs ${TB[vs].short} ${me}-${op}で${me > op ? "勝利" : me < op ? "敗戦" : "引き分け"}`);
    }
    S.news = S.news.slice(0, 30);
    S.sp = null;   // 次の試合の先発はまた疲れの残っていない投手から
    S.di++;
    if (S.di >= S.days.length) { S.phase = "done"; S.news.unshift(`${S.year}年のレギュラーシーズンが終了しました`); }
    save();
  }

  // ================= 順位・成績 =================
  function standings(lg) {
    const rows = S.leagues[lg].map(k => Object.assign({ k }, S.rec[k]));
    const pct = r => (r.w + r.l) ? r.w / (r.w + r.l) : 0.5;
    rows.sort((a, b) => pct(b) - pct(a) || (b.rs - b.ra) - (a.rs - a.ra));
    const top = rows[0];
    rows.forEach(r => { r.pct = pct(r); r.gb = ((top.w - r.w) + (r.l - top.l)) / 2; });
    return rows;
  }
  const teamOf = id => { for (const k in S.rost) if (S.rost[k].ids.includes(id)) return k; return null; };
  const teamGames = k => { const r = S.rec[k]; return r.w + r.l + r.t; };
  const avg = b => b.ab ? b.h / b.ab : 0;
  const era = s => s.outs ? s.r * 27 / s.outs : 0;
  const ip = outs => `${Math.floor(outs / 3)}${outs % 3 ? "." + outs % 3 : ""}`;
  const f3 = v => v.toFixed(3).replace(/^0/, "");
  function leaders(lg) {
    const inLg = id => { const k = teamOf(id); return k && S.leagues[lg].includes(k); };
    const bats = Object.entries(S.bat).filter(([id]) => inLg(id)).map(([id, b]) => ({ id, b, k: teamOf(id) }));
    const pits = Object.entries(S.pit).filter(([id]) => inLg(id)).map(([id, s]) => ({ id, s, k: teamOf(id) }));
    const qB = x => x.b.pa >= teamGames(x.k) * 2.5, qP = x => x.s.outs >= teamGames(x.k) * 0.8 * 3;
    const top = (arr, f, desc, n) => arr.slice().sort((x, y) => desc ? f(y) - f(x) : f(x) - f(y)).slice(0, n || 5);
    return {
      avg: top(bats.filter(qB), x => avg(x.b), true), hr: top(bats, x => x.b.hr, true), rbi: top(bats, x => x.b.rbi, true), sb: top(bats, x => x.b.sb, true),
      era: top(pits.filter(qP), x => era(x.s), false), w: top(pits, x => x.s.w, true), k: top(pits, x => x.s.k, true), sv: top(pits, x => x.s.sv, true),
    };
  }

  // ================= 画面 =================
  let tab = "top", subTab = "パ", stTab = "std";
  function ensureScreen() {
    if (!$("#pen")) { const s = document.createElement("section"); s.id = "pen"; s.className = "screen mscr"; document.body.insertBefore(s, $("#msheet")); }
  }
  function open(slot) {
    if (slot && !load(slot)) return;
    ensureScreen(); GameUI.show("pen"); render();
  }
  function myRank() { const lg = TB[S.my].league; return standings(lg).findIndex(r => r.k === S.my) + 1; }
  function nextGame() { const d = S.days[S.di]; if (!d) return null; const g = d.games.find(g => g.h === S.my || g.a === S.my); return g ? { d, g } : { d, g: null }; }
  function render() {
    const t = TB[S.my], r = S.rec[S.my];
    const tabs = [["top", "ホーム"], ["sched", "日程"], ["std", "順位・成績"], ["team", "チーム"], ["more", "補強"]];
    $("#pen").innerHTML = `
      <div class="hdr"><button class="back" id="pBack">‹</button><div style="flex:1"><h2>${esc(t.name)}</h2>
        <div class="note2" style="font-size:13px;color:rgba(255,255,255,.8)">${S.year}年 ${t.league}・リーグ ${myRank()}位　${r.w}勝${r.l}敗${r.t}分</div></div></div>
      <div id="pBody" style="display:flex;flex-direction:column;gap:14px"></div>
      <div style="height:64px;flex:none"></div>
      <nav class="ptabs">${tabs.map(([k, n]) => `<button data-tab="${k}" class="${tab === k ? "sel" : ""}">${n}</button>`).join("")}</nav>`;
    $("#pBack").onclick = () => { click(); A().home(); };
    $$("#pen [data-tab]").forEach(b => b.onclick = () => { click(); tab = b.dataset.tab; render(); $("#pen").scrollTop = 0; });
    ({ top: renderTop, sched: renderSched, std: renderStd, team: renderTeam, more: renderMore })[tab]();
  }
  const logo = k => A().logo(TB[k] || S.otherTeams[k]);
  function renderTop() {
    const ng = nextGame(), body = $("#pBody");
    let h = "";
    if (S.phase === "done" || !ng) {
      h += `<div class="card"><h4>シーズン終了</h4><div style="font-size:18px;font-weight:800">${S.year}年のレギュラーシーズンが終わりました</div>
        <div class="note2">オールスター・クライマックスシリーズ・日本シリーズ、次の年へ進む機能は、あとの段階で作ります</div></div>`;
    } else if (!ng.g) {
      h += `<div class="card"><h4>次の日程</h4><div>${label(ng.d.date)}　試合なし</div><button class="mbtn" id="pSkip">次の日へ</button></div>`;
    } else {
      const { d, g } = ng, home = g.h === S.my, vs = home ? g.a : g.h;
      const myT = gameTeam(S.my), opT = gameTeam(vs);
      const sp = mySp(myT), osp = E.autoStarter(Object.assign({}, opT, { players: opT.players.map(p => E.tiredCopy(p, S.fat[p.id] || 0)) }), null, true);
      const no = S.days.slice(0, S.di).filter(x => x.games.some(y => y.h === S.my || y.a === S.my)).length + 1;
      const tot = S.days.filter(x => x.games.some(y => y.h === S.my || y.a === S.my)).length;
      h += `<div class="card"><h4>次の試合　第${no}戦 / ${tot}</h4>
        <div class="row"><span>${label(d.date)}　${d.day ? "デーゲーム" : "ナイター"}${d.kind === "inter" ? "　交流戦" : ""}</span><span class="v">${home ? "ホーム" : "ビジター"}</span></div>
        <div class="note2">${esc(Parks.name(Parks.ofTeam(g.h)))}</div>
        <div class="vs"><div class="tpick me">${logo(S.my)}<b>${esc(TB[S.my].short)}</b><small>先発 ${esc(sp ? sp.name : "-")}</small></div><span class="vsT">VS</span>
          <div class="tpick">${logo(vs)}<b>${esc(TB[vs].short)}</b><small>先発 ${esc(osp ? osp.name : "-")}</small></div></div>
        ${S.susp && S.susp.di === S.di ? `<button class="mbtn" id="pResume">中断した試合を再開</button>` : `<button class="mbtn" id="pPlay">試合をする</button>`}
        <div class="grid2"><button class="mbtn sub" id="pSim">結果だけ見る</button><button class="mbtn sub" id="pSp">先発・オーダー</button></div></div>`;
    }
    const lg = TB[S.my].league, st = standings(lg).slice(0, 6);
    h += `<div class="card"><div class="row"><h4>${lg}・リーグ順位</h4><button class="linkb" id="pStd">すべて見る</button></div>${stdTable(st)}</div>`;
    h += `<div class="card"><h4>お知らせ</h4>${S.news.slice(0, 5).map(n => `<div class="note2" style="font-size:13px">${esc(n)}</div>`).join("") || `<div class="note2">まだありません</div>`}</div>`;
    body.innerHTML = h;
    if ($("#pPlay")) $("#pPlay").onclick = () => { click(); playMine(); };
    if ($("#pResume")) $("#pResume").onclick = () => { click(); playMine(true); };
    if ($("#pSim")) $("#pSim").onclick = () => { click(); simDayUI(); };
    if ($("#pSp")) $("#pSp").onclick = () => { click(); tab = "team"; render(); };
    if ($("#pSkip")) $("#pSkip").onclick = () => { click(); simDayUI(); };
    $("#pStd").onclick = () => { click(); tab = "std"; stTab = "std"; subTab = lg; render(); };
  }
  function stdTable(rows) {
    return `<table class="mtab"><tr><th>順</th><th style="text-align:left">球団</th><th>勝</th><th>敗</th><th>分</th><th>率</th><th>差</th></tr>${rows.map((r, i) => `<tr class="${r.k === S.my ? "me" : ""}"><td>${i + 1}</td><td style="text-align:left">${esc((TB[r.k] || S.otherTeams[r.k]).short)}</td><td>${r.w}</td><td>${r.l}</td><td>${r.t}</td><td>${f3(r.pct)}</td><td>${i ? (r.gb % 1 ? r.gb.toFixed(1) : r.gb) : "-"}</td></tr>`).join("")}</table>`;
  }
  function busy(text) { const b = $("#pBody"); if (b) b.innerHTML = `<div class="card"><div style="text-align:center;padding:20px">${esc(text)}</div></div>`; }
  function simDayUI() {
    if (S.susp && S.susp.di === S.di) { if (!confirm("中断した試合を捨てて、結果だけ見ますか？")) return; delete S.susp; }
    busy("試合中…");
    setTimeout(() => { playDay(null); render(); }, 30);
  }
  // 自分で試合をする
  function playMine(resume) {
    const { d, g } = nextGame();
    if (resume && !(S.susp && S.susp.di === S.di)) resume = false;
    const home = gameTeam(g.h), away = gameTeam(g.a), userSide = g.h === S.my ? 1 : 0;
    const myT = userSide ? home : away;
    const lineups = [null, null], starters = [null, null];
    lineups[userSide] = myLineup(myT); starters[userSide] = mySp(myT);
    const pk = Parks.ofTeam(g.h);
    const park = Parks.forGame(pk, { roofOpen: Parks.roofOpen(pk, d.day), isDay: d.day, month: parseD(d.date).getMonth() + 1 });
    const no = S.days.slice(0, S.di).filter(x => x.games.some(y => y.h === S.my || y.a === S.my)).length + 1;
    let doneG = null;
    const R = resume ? S.susp.g : null;
    GameUI.startGame({
      away: R ? R.teams[0] : away, home: R ? R.teams[1] : home, userSide, park: R ? R.f.park : park, isDay: d.day, innings: 9, lineups, starters, fatigue: S.fat, label: `第${no}戦 ${label(d.date)}`, level: S.level,
      resume: R,
      season: p => p.type === "pitcher" ? S.pit[p.id] : S.bat[p.id],
      onSuspend: (json, quit) => { S.susp = { di: S.di, g: json }; save(); },
      onEnd: G => { doneG = G; delete S.susp; },
      onLeave: () => {
        ensureScreen(); GameUI.show("pen");
        if (doneG) { busy("ほかの試合の結果を集計中…"); setTimeout(() => { playDay(doneG); tab = "top"; render(); }, 30); }
        else render();
      },
      doneLabel: "ペナントへ",
    });
  }
  function renderSched() {
    const h = S.days.map((d, i) => {
      const g = d.games.find(g => g.h === S.my || g.a === S.my);
      const evt = [];
      if (S.days[i + 1] && d.date < `${S.year}-07-17` && S.days[i + 1].date > `${S.year}-07-17`) evt.push(`<div class="srow ev">7月17日（土）オールスターゲーム</div>`);
      if (S.days[i + 1] && d.date <= `${S.year}-07-31` && S.days[i + 1].date > `${S.year}-07-31`) evt.push(`<div class="srow ev">7月31日　トレード期限</div>`);
      if (!g) return `<div class="srow ${i === S.di ? "cur" : ""}"><span>${label(d.date)}</span><span class="v">試合なし</span></div>` + evt.join("");
      const home = g.h === S.my, vs = home ? g.a : g.h;
      let res = "";
      if (g.res) { const me = home ? g.res.h : g.res.a, op = home ? g.res.a : g.res.h; res = `<b class="${me > op ? "win" : me < op ? "lose" : ""}">${me > op ? "○" : me < op ? "●" : "△"} ${me}-${op}</b>`; }
      return `<div class="srow ${i === S.di ? "cur" : ""}"><span>${label(d.date)}<small>${d.day ? "デーゲーム" : "ナイター"}${d.kind === "inter" ? "・交流戦" : ""}</small></span><span>vs ${esc(TB[vs].short)}<small>${home ? "ホーム" : "ビジター"}</small></span><span class="v">${res}</span></div>` + evt.join("");
    }).join("");
    $("#pBody").innerHTML = `<div class="card">${h}<div class="note2">交流戦は6月、オールスターは7月、トレードは7月末まで。CPU同士の試合は結果だけ自動で決まります</div></div>`;
  }
  function renderStd() {
    const seg = (id, opts, cur) => `<div class="mseg" id="${id}">${opts.map(([v, n]) => `<button data-v="${v}" class="${cur === v ? "sel" : ""}">${n}</button>`).join("")}</div>`;
    let h = seg("stT", [["std", "順位表"], ["bat", "打撃"], ["pit", "投手"]], stTab) + seg("stL", [["パ", "パ・リーグ"], ["セ", "セ・リーグ"]], subTab);
    if (stTab === "std") h += `<div class="card">${stdTable(standings(subTab))}<div class="note2">得点 ${standings(subTab).map(r => esc(TB[r.k].short) + r.rs).join("・")}</div></div>`;
    else {
      const L = leaders(subTab), nm = x => `${esc(P(x.id).name)}<small>（${esc(TB[x.k].short)}）</small>`;
      const blk = (title, arr, f) => `<div class="card"><h4>${title}</h4>${arr.length ? arr.map((x, i) => `<div class="row"><span>${i + 1}. ${nm(x)}</span><span class="v">${f(x)}</span></div>`).join("") : `<div class="note2">対象の選手がまだいません</div>`}</div>`;
      if (stTab === "bat") h += blk("打率（規定打席＝試合数×2.5）", L.avg, x => f3(avg(x.b))) + blk("本塁打", L.hr, x => x.b.hr + "本") + blk("打点", L.rbi, x => x.b.rbi) + blk("盗塁", L.sb, x => x.b.sb);
      else h += blk("防御率（規定投球回＝試合数×0.8）", L.era, x => era(x.s).toFixed(2)) + blk("勝利", L.w, x => x.s.w + "勝") + blk("奪三振", L.k, x => x.s.k) + blk("セーブ", L.sv, x => x.s.sv);
    }
    $("#pBody").innerHTML = h;
    $$("#stT button").forEach(b => b.onclick = () => { stTab = b.dataset.v; render(); });
    $$("#stL button").forEach(b => b.onclick = () => { subTab = b.dataset.v; render(); });
  }

  // ---- チーム管理：オーダー・先発・1軍2軍・選手詳細 ----
  let teamTab = "order";
  const POSN = Object.assign({ OF: "外" }, E.POS_NAME);
  const fatTxt = id => { const f = S.fat[id] || 0; return f >= 45 ? `<b class="lose">疲れ${Math.round(f)}</b>` : f >= 20 ? `やや疲れ${Math.round(f)}` : ""; };
  function renderTeam() {
    const myT = gameTeam(S.my);
    const seg = `<div class="mseg" id="tmT">${[["order", "オーダー"], ["roster", "1軍・2軍"], ["stats", "成績"]].map(([v, n]) => `<button data-v="${v}" class="${teamTab === v ? "sel" : ""}">${n}</button>`).join("")}</div>`;
    let h = seg;
    if (teamTab === "order") {
      const lu = myLineup(myT) || E.autoLineup(myT, false);
      const sp = mySp(myT);
      h += `<div class="card"><div class="row"><h4>スタメン${S.order ? "" : "（自動）"}</h4><button class="linkb" id="tAuto">自動で組む</button></div>
        ${lu.map((o, i) => `<button class="lrow" data-slot="${i}"><span class="n">${i + 1}</span><span class="ps">${POSN[o.pos]}</span><span class="nm">${esc(o.player.name)}</span><span class="v">${fatTxt(o.player.id)}</span></button>`).join("")}
        <div class="note2">番号を押すと、その打順の選手と守備位置を変えられます</div></div>
        <div class="card"><h4>先発投手${S.sp ? "" : "（疲れの残っていない投手）"}</h4>
        <select id="tSp">${myT.players.filter(p => p.type === "pitcher").sort((a, b) => (a.role === "先発" ? 0 : 1) - (b.role === "先発" ? 0 : 1) || b.ovr - a.ovr).map(p => `<option value="${p.id}" ${sp && p.id === sp.id ? "selected" : ""}>${esc(p.name)}（${p.role}・総合${p.ovr}${S.fat[p.id] >= 1 ? "・疲れ" + Math.round(S.fat[p.id]) : ""}）</option>`).join("")}</select></div>`;
    } else if (teamTab === "roster") {
      const ids = rosterIds(S.my), up = ids.filter(id => !isFarm(S.my, id)), dn = ids.filter(id => isFarm(S.my, id));
      const row = id => { const p = P(id); return `<div class="lrow"><span class="ps">${p.type === "pitcher" ? (p.role || "投").slice(0, 2) : POSN[p.pos] || p.pos}</span><button class="nm linkp" data-pd="${id}">${esc(p.name)}</button><span class="v">総合${p.ovr} ${fatTxt(id)}</span><button class="mv" data-mv="${id}">${isFarm(S.my, id) ? "1軍へ" : "2軍へ"}</button></div>`; };
      const sortf = (a, b) => (P(a).type === P(b).type ? 0 : P(a).type === "pitcher" ? -1 : 1) || P(b).ovr - P(a).ovr;
      h += `<div class="card"><h4>1軍 ${up.length} / 28人</h4>${up.sort(sortf).map(row).join("")}</div>
        <div class="card"><h4>2軍 ${dn.length}人</h4>${dn.sort(sortf).map(row).join("") || `<div class="note2">いません</div>`}</div>
        <div class="card"><div class="row"><span>保有</span><span class="v">${ids.length} / 36人</span></div></div>`;
    } else {
      const ids = rosterIds(S.my);
      const bs = ids.filter(id => S.bat[id] && P(id).type === "batter").sort((a, b) => S.bat[b].pa - S.bat[a].pa);
      const ps = ids.filter(id => S.pit[id]).sort((a, b) => S.pit[b].outs - S.pit[a].outs);
      h += `<div class="card"><h4>打撃</h4><table class="mtab"><tr><th style="text-align:left">選手</th><th>試</th><th>率</th><th>本</th><th>点</th><th>盗</th></tr>${bs.map(id => { const b = S.bat[id]; return `<tr><td style="text-align:left"><button class="linkp" data-pd="${id}">${esc(P(id).name)}</button></td><td>${b.g}</td><td>${f3(avg(b))}</td><td>${b.hr}</td><td>${b.rbi}</td><td>${b.sb}</td></tr>`; }).join("")}</table></div>
        <div class="card"><h4>投手</h4><table class="mtab"><tr><th style="text-align:left">選手</th><th>試</th><th>勝</th><th>敗</th><th>S</th><th>回</th><th>防</th></tr>${ps.map(id => { const s = S.pit[id]; return `<tr><td style="text-align:left"><button class="linkp" data-pd="${id}">${esc(P(id).name)}</button></td><td>${s.g}</td><td>${s.w}</td><td>${s.l}</td><td>${s.sv}</td><td>${ip(s.outs)}</td><td>${era(s).toFixed(2)}</td></tr>`; }).join("")}</table></div>`;
    }
    $("#pBody").innerHTML = h;
    $$("#tmT button").forEach(b => b.onclick = () => { teamTab = b.dataset.v; render(); });
    if ($("#tAuto")) $("#tAuto").onclick = () => { S.order = null; save(); render(); };
    if ($("#tSp")) $("#tSp").onchange = e => { S.sp = e.target.value; save(); };
    $$("#pBody [data-slot]").forEach(b => b.onclick = () => editSlot(Number(b.dataset.slot)));
    $$("#pBody [data-mv]").forEach(b => b.onclick = () => moveFarm(b.dataset.mv));
    $$("#pBody [data-pd]").forEach(b => b.onclick = () => playerDetail(b.dataset.pd));
  }
  function moveFarm(id) {
    const r = S.rost[S.my];
    if (r.ni.includes(id)) {
      if (r.ids.length - r.ni.length >= 28) { alert("1軍は28人までです。先にだれかを2軍へ"); return; }
      r.ni = r.ni.filter(x => x !== id);
    } else {
      const p = P(id), up = r.ids.filter(x => !r.ni.includes(x)).map(P);
      if (p.type === "batter" && up.filter(q => q.type === "batter").length <= 10) { alert("1軍の野手が足りなくなります"); return; }
      if (p.type === "pitcher" && up.filter(q => q.type === "pitcher").length <= 8) { alert("1軍の投手が足りなくなります"); return; }
      r.ni.push(id);
      if (S.sp === id) S.sp = null;
    }
    save(); render();
  }
  function editSlot(i) {
    const myT = gameTeam(S.my);
    const lu = (myLineup(myT) || E.autoLineup(myT, false)).map(o => ({ id: o.player.id, pos: o.pos }));
    const cur = lu[i];
    const bats = myT.players.filter(p => p.type === "batter");
    const POSL = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];
    A().sheet(`<h3>${i + 1}番を変える</h3>
      <div class="lg">守備位置</div><div class="mseg" id="esPos" style="flex-wrap:wrap">${POSL.map(p => `<button data-v="${p}" class="${cur.pos === p ? "sel" : ""}" style="flex:1 0 30%">${POSN[p]}</button>`).join("")}</div>
      <div class="lg">選手（スタメンの選手を選ぶと入れ替え）</div>
      ${bats.map(p => { const j = lu.findIndex(o => o.id === p.id); return `<button class="lrow" data-pk="${p.id}"><span class="n">${j >= 0 ? j + 1 : ""}</span><span class="nm">${esc(p.name)}</span><span class="v">${POSN[p.pos] || p.pos} ミ${p.meet} パ${p.power} 走${p.speed} 守${E.fieldAt(p, cur.pos === "DH" ? p.pos : cur.pos)} ${fatTxt(p.id)}</span></button>`; }).join("")}`);
    let pos = cur.pos;
    $$("#esPos button").forEach(b => b.onclick = () => {
      pos = b.dataset.v;
      const j = lu.findIndex(o => o.pos === pos);
      if (j >= 0 && j !== i) lu[j].pos = cur.pos;
      lu[i].pos = pos; S.order = lu; save(); A().closeSheet(); render();
    });
    $$("#msheetIn [data-pk]").forEach(b => b.onclick = () => {
      const id = b.dataset.pk, j = lu.findIndex(o => o.id === id);
      if (j >= 0) { const t = lu[j].id; lu[j].id = lu[i].id; lu[i].id = t; } else lu[i].id = id;
      S.order = lu; save(); A().closeSheet(); render();
    });
  }
  function playerDetail(id) {
    const p = P(id), b = S.bat[id], s = S.pit[id];
    const rk = v => { const R = [[90, "S"], [80, "A"], [70, "B"], [60, "C"], [50, "D"], [40, "E"], [20, "F"], [0, "G"]]; const r = R.find(x => v >= x[0])[1]; return `<span class="rkm rk${r}">${r}</span>${v}`; };
    let ab = "";
    if (p.type === "pitcher") ab = `<div class="abg"><span>球速</span><b>${p.velo}km</b><span>制球</span><b>${rk(p.control)}</b><span>スタミナ</span><b>${rk(p.stamina)}</b><span>守備</span><b>${rk(p.field || 50)}</b><span>回復</span><b>${rk(p.rec || 50)}</b></div><div class="note2">変化球：${(p.pitches || []).map(x => esc(x.name) + x.brk).join("・") || "なし"}</div>`;
    else ab = `<div class="abg"><span>ミート</span><b>${rk(p.meet)}</b><span>パワー</span><b>${rk(p.power)}</b><span>走力</span><b>${rk(p.speed)}</b><span>肩力</span><b>${rk(p.arm)}</b><span>守備</span><b>${rk(E.fieldAt(p, p.pos))}</b><span>捕球</span><b>${rk(p.catch)}</b><span>送球</span><b>${rk(p.throw || 50)}</b><span>回復</span><b>${rk(p.rec || 50)}</b></div>`;
    const sk = (p.skills || []).length ? `<div class="note2">特殊能力：${p.skills.map(esc).join("・")}</div>` : "";
    let st = "";
    if (b && p.type === "batter") st = `<div class="note2">今季：${b.g}試合 打率${f3(avg(b))} ${b.hr}本 ${b.rbi}打点 ${b.sb}盗塁</div>`;
    if (s) st = `<div class="note2">今季：${s.g}試合 ${s.w}勝${s.l}敗${s.sv}S 防御率${era(s).toFixed(2)} ${ip(s.outs)}回 ${s.k}奪三振</div>`;
    A().sheet(`<h3>${esc(p.no != null ? p.no + " " : "")}${esc(p.name)}</h3><div class="note2">${p.age}歳　${esc(p.throws)}投${esc(p.bats)}打　${p.type === "pitcher" ? esc(p.role) : esc(POSN[p.pos] || p.pos)}　総合${p.ovr}${S.fat[id] ? "　疲れ" + Math.round(S.fat[id]) : ""}</div>${ab}${sk}${st}`);
  }
  function renderMore() {
    $("#pBody").innerHTML = `<div class="card"><h4>補強</h4><div class="note2">トレード・スカウト・ミッション・ショップ・練習と経験点は、あとの段階で作ります</div></div>`;
  }

  // ================= 新しくペナント =================
  let np = { team: null, slot: 1, level: 3 };
  function newPennant() {
    ensureScreen(); GameUI.show("pen");
    np.level = Settings.get().level;
    const sl = [1, 2, 3].map(i => store.get("b9.slot" + i, null));
    if (!np.slot || sl[np.slot - 1]) { const e = sl.findIndex(x => !x); np.slot = e >= 0 ? e + 1 : np.slot || 1; }
    const grp = lg => `<div class="lg2">${lg}・リーグ</div><div class="tgrid3">${TEAMS.filter(t => t.league === lg).map(t => `<button data-t="${t.key}" class="${np.team === t.key ? "sel" : ""}">${A().logo(t)}<span>${esc(t.short)}</span></button>`).join("")}</div>`;
    $("#pen").innerHTML = `
      <div class="hdr"><button class="back" id="nBack">‹</button><h2>新しくペナント</h2></div>
      <div class="card" style="opacity:.5"><h4>オリジナル球団で始める</h4><div class="note2">自分の球団を作り、CPUのオリジナル球団と一緒に14球団でリーグ戦（あとの段階で作ります）</div></div>
      <div class="card"><h4>実在球団で始める</h4><div class="note2">セ・パ12球団から1つ選ぶ（12球団でリーグ戦）</div>${grp("パ")}${grp("セ")}</div>
      <div class="card"><div class="row"><span>試合数</span><span class="v">同リーグ各3試合＋交流戦各1試合（21試合）</span></div>
        <h4>セーブ先</h4><div class="mseg" id="nSlot">${[1, 2, 3].map(i => `<button data-v="${i}" class="${np.slot === i ? "sel" : ""}">セーブ${i}${sl[i - 1] ? "（上書き）" : ""}</button>`).join("")}</div>
        <h4>難しさ</h4><div class="mseg" id="nLv">${[1, 2, 3, 4, 5].map(v => `<button data-v="${v}" class="${np.level === v ? "sel" : ""}">${v}</button>`).join("")}</div></div>
      <button class="mbtn" id="nGo" ${np.team ? "" : "disabled style='opacity:.5'"}>${np.team ? esc(TB[np.team].short) + "で始める" : "球団を選んでください"}</button>`;
    $("#nBack").onclick = () => { click(); A().home(); };
    $$("#pen [data-t]").forEach(b => b.onclick = () => { click(); np.team = b.dataset.t; newPennant(); });
    $$("#nSlot button").forEach(b => b.onclick = () => { np.slot = Number(b.dataset.v); newPennant(); });
    $$("#nLv button").forEach(b => b.onclick = () => { np.level = Number(b.dataset.v); Settings.set({ level: np.level }); newPennant(); });
    $("#nGo").onclick = () => {
      if (!np.team) return;
      if (sl[np.slot - 1] && !confirm(`セーブ${np.slot}を上書きします。よろしいですか？`)) return;
      click(); create(np.team, np.slot, np.level); tab = "top"; render();
    };
  }

  // ホーム画面のカード用
  function heroHTML(s, slot) {
    const t = TB[s.my]; const r = s.rec[s.my];
    const prev = S; S = s; let rank = 0, played = 0, tot = 0, vs = "";
    try {
      rank = standings(t.league).findIndex(x => x.k === s.my) + 1;
      tot = s.days.filter(x => x.games.some(y => y.h === s.my || y.a === s.my)).length;
      played = s.days.slice(0, s.di).filter(x => x.games.some(y => y.h === s.my || y.a === s.my)).length;
      const d = s.days[s.di], g = d && d.games.find(y => y.h === s.my || y.a === s.my); if (g) vs = TB[g.h === s.my ? g.a : g.h].short;
    } finally { S = prev; }
    return `<div class="row"><span class="pill">つづきから</span><span style="font-size:12px;color:#d7e6ff">セーブ${slot}</span></div>
      <div class="t">ペナントレース</div><div class="s">${esc(t.name)}　${s.year}年シーズン　第${Math.min(played + 1, tot)}戦 / ${tot}</div>
      <div class="chips"><span>${rank}位</span><span>${r.w}勝${r.l}敗${r.t ? r.t + "分" : ""}</span>${s.phase === "done" ? "<span>シーズン終了</span>" : vs ? `<span>次：vs ${esc(vs)}</span>` : ""}</div>`;
  }
  function slotLabel(s) { const d = s.days[Math.min(s.di, s.days.length - 1)]; return `${TB[s.my].short}・${s.year}年 ${parseD(d.date).getMonth() + 1}月`; }

  window.Pennant = { newPennant, open, heroHTML, slotLabel, _state: () => S, _playDay: playDay, _PL: () => PL };
})();
