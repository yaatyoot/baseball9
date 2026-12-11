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
  const T = k => TB[k] || (S && S.otherTeams && S.otherTeams[k]) || (cur && cur.otherTeams && cur.otherTeams[k]);   // 実在球団かオリジナル球団
  let cur = null;
  const parkOf = k => (T(k) && T(k).park) || Parks.ofTeam(k);   // 球団の本拠地   // heroHTML などで、読み込んでいないセーブを見るとき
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
  // ケガ人は出られない。調子で能力が上下した写しを渡す
  function gameTeam(k) {
    const t = T(k);
    let ids = rosterIds(k).filter(id => !isFarm(k, id) && !injured(id));
    // 1軍にケガ人が多くて足りないときは2軍から
    const nb = ids.filter(id => P(id).type === "batter").length, np = ids.length - nb;
    if (nb < 10 || np < 8) ids = ids.concat(rosterIds(k).filter(id => isFarm(k, id) && !injured(id) && (P(id).type === "batter" ? nb < 10 : np < 8)).slice(0, 4));
    return { key: t.key, name: t.name, short: t.short, color: t.color, color2: t.color2, league: t.league, uniform: t.uniform, players: ids.map(id => withCond(P(id))) };
  }
  // ---- 調子（絶好調＋10／好調＋5／普通0／不調−5／絶不調−10。球速はその半分のkm/h） ----
  const COND = ["絶不調", "不調", "普通", "好調", "絶好調"], COND_D = [-10, -5, 0, 5, 10], COND_IC = ["⬇︎⬇︎", "⬇︎", "→", "⬆︎", "⬆︎⬆︎"];
  function condOf(id) {
    if (!S.cond) S.cond = {};
    if (S.cond[id] == null) S.cond[id] = [1, 2, 2, 2, 3][Math.floor(Math.random() * 5)];
    return S.cond[id];
  }
  function withCond(p) {
    const c = COND_D[condOf(p.id)]; if (!c) return p;
    const q = Object.assign({}, p);
    (p.type === "pitcher" ? ["control", "stamina", "field"] : ["meet", "power", "speed", "arm", "field", "catch", "throw"]).forEach(k => { q[k] = Math.max(1, Math.min(100, (p[k] || 50) + c)); });
    if (p.type === "pitcher") q.velo = p.velo + Math.round(c / 2);
    q.cond = condOf(p.id);
    return q;
  }
  // 直近5試合（投手は5登板）の成績から調子を決める
  function updateCond(G) {
    S.recent = S.recent || {}; S.cond = S.cond || {};
    for (const sd of G.side) for (const id of sd.used) {
      const p = P(id); if (!p) continue;
      const r = S.recent[id] || (S.recent[id] = []);
      if (p.type === "pitcher") { const s = G.pitchStats.get(id); if (s) r.push([s.outs, s.r]); }
      else { const s = G.stats.get(id); if (s && s.ab) r.push([s.ab, s.h]); }
      while (r.length > 5) r.shift();
      if (!r.length) continue;
      const a = r.reduce((x, y) => [x[0] + y[0], x[1] + y[1]], [0, 0]);
      let c;
      // 少ない数字では決めない（打者は8打数、投手は3回以上）
      if (p.type === "pitcher") { if (a[0] < 9) continue; const e = a[1] * 27 / a[0]; c = e < 1 ? 4 : e < 2.5 ? 3 : e < 4 ? 2 : e < 6 ? 1 : 0; }
      else { if (a[0] < 8) continue; const v = a[1] / a[0]; c = v >= 0.4 ? 4 : v >= 0.3 ? 3 : v >= 0.2 ? 2 : v >= 0.1 ? 1 : 0; }
      if (S.condUp && S.condUp[id] > 0) { c = Math.min(4, c + 1); if (--S.condUp[id] <= 0) delete S.condUp[id]; }
      S.cond[id] = c;
    }
  }
  // ---- ケガ（1シーズンにチーム3〜5人ほど。軽傷70%・中等度25%・重傷5%。期間は試合数で数える） ----
  const injured = id => !!(S.inj && S.inj[id] > 0);
  function injuries(G) {
    S.inj = S.inj || {};
    const games = myGamesTotal() || 21, rate = 3.3 / games / 13;
    for (const sd of G.side) {
      for (const id of sd.used) {
        const p = P(id); if (!p || injured(id)) continue;
        const f = S.fat[id] || 0;
        if (Math.random() < rate * (f >= 80 ? 2 : 1)) {
          const r = Math.random(), sev = r < 0.7 ? 0 : r < 0.95 ? 1 : 2;
          const n = sev === 0 ? 1 : sev === 1 ? 2 + Math.floor(Math.random() * 2) : 4 + Math.floor(Math.random() * 5);
          const part = p.type === "pitcher" ? ["肩", "ひじ", "腰", "足"][Math.floor(Math.random() * 4)] : ["肩", "足", "腰", "手首"][Math.floor(Math.random() * 4)];
          S.inj[id] = n; S.injInfo = S.injInfo || {}; S.injInfo[id] = { sev, part };
          if (sd.team.key === S.my) S.news.unshift(`ケガ：${p.name}（${part}・${["軽傷", "中等度", "重傷"][sev]}、${n}試合欠場）`);
        }
      }
      // ケガの残りを1試合ずつ減らす（重傷から戻ったら、その部位の能力が少し下がる）
      for (const id of rosterIds(sd.team.key)) {
        if (!(S.inj[id] > 0) || sd.used.has(id)) continue;
        if (--S.inj[id] <= 0) {
          delete S.inj[id];
          const info = (S.injInfo || {})[id];
          if (info && info.sev === 2) {
            const keys = { "肩": ["arm", "velo"], "ひじ": ["control", "velo"], "足": ["speed"], "腰": ["power", "stamina"], "手首": ["meet"] }[info.part] || [];
            let q = P(id); keys.forEach(k => { if (q[k] != null) q = Growth.add(q, k, k === "velo" ? -2 : -(3 + Math.floor(Math.random() * 3))); }); setP(q);
          }
          if (S.injInfo) delete S.injInfo[id];
          if (sd.team.key === S.my) S.news.unshift(`${P(id).name}がケガから復帰`);
        }
      }
    }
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
      days: buildSchedule(year, pa, se), di: 0, rec: {}, bat: {}, pit: {}, fat: {}, rost: {}, pmods: {}, order: null, sp: null, news: [], phase: "season", log: [],
      xp: {}, focus: {}, autoUse: {}, grade: {}, team: { xp: 0, funds: 0 }, boost: { team: 0, p: {} }, daily: null, goals: null, allstar: null, post: null, titles: null };
    TEAMS.forEach(t => { S.rec[t.key] = { w: 0, l: 0, t: 0, rs: 0, ra: 0 }; });
    buildPL();
    TEAMS.forEach(t => { const ids = t.players.map(p => p.id); S.rost[t.key] = { ids, ni: autoFarm(ids) }; });
    SLOT = slot;
    S.news.unshift(`${year}年シーズン開幕！ ${T(my).name}の監督に就任しました`);
    springCamp();
    save();
  }
  function save() {
    S.saved = Date.now();
    if (!store.set("b9.slot" + SLOT, S)) alert("保存できませんでした（端末の空き容量を確認してください）");
    store.set("b9.lastSlot", SLOT);
  }
  function load(slot) {
    const s = store.get("b9.slot" + slot, null); if (!s) return false; S = s; SLOT = slot;
    // 古いセーブに足りない項目
    Object.assign(S, Object.assign({ xp: {}, focus: {}, autoUse: {}, grade: {}, team: { xp: 0, funds: 0 }, boost: { team: 0, p: {} }, daily: null, goals: null, allstar: null, post: null, titles: null }, S));
    buildPL(); return true;
  }

  // ================= 育成（経験点・練習方針・等級） =================
  const ABF = ["meet", "power", "speed", "arm", "field", "catch", "throw", "rec", "traj", "velo", "control", "stamina", "pitches", "ovr", "age", "apt", "skills", "role", "pos", "look", "form", "name", "no", "height", "weight", "throws", "bats"];
  function setP(q) { PL[q.id] = q; const m = {}; ABF.forEach(k => { if (q[k] !== undefined) m[k] = q[k]; }); S.pmods[q.id] = m; }
  const myGamesTotal = () => S.days.filter(x => x.games.some(y => y.h === S.my || y.a === S.my)).length || 21;
  const XPF = () => 72 / myGamesTotal();
  const gi = id => Math.max(S.grade[id] || 0, Growth.gradeIdx(P(id).ovr));
  const focusOf = id => S.focus[id] || Growth.defaultFocus(P(id));
  // 経験点を入れて、自動で使う選手は伸ばす能力に使う
  function giveXp(map, why) {
    let ups = 0;
    for (const id in map) {
      if (!P(id) || !rosterIds(S.my).includes(id)) continue;
      let v = Math.round(map[id] * boostOf(id));
      S.xp[id] = (S.xp[id] || 0) + v;
      ups += spendAuto(id);
    }
    return ups;
  }
  function spendAuto(id) {
    if (S.autoUse[id] === false) return 0;
    const r = Growth.autoSpend(P(id), S.xp[id] || 0, focusOf(id), gi(id));
    if (r.ups) { setP(r.p); S.xp[id] = r.xp; S.grade[id] = gi(id); }
    return r.ups;
  }
  function boostOf(id) { const b = S.boost || {}; return (b.p && b.p[id] > 0 ? 1.5 : 1) * (b.team > 0 ? 1.3 : 1); }
  function tickBoost() { const b = S.boost || (S.boost = { team: 0, p: {} }); if (b.team > 0) b.team--; for (const id in b.p) { if (--b.p[id] <= 0) delete b.p[id]; } }
  function springCamp() {
    const m = {}; rosterIds(S.my).forEach(id => { m[id] = 600; });
    const save0 = S.boost; S.boost = { team: 0, p: {} }; giveXp(m); S.boost = save0 || { team: 0, p: {} };
    S.news.unshift(`春季キャンプ：全選手に経験点600（練習方針で使われました）`);
  }
  // ---- ミッション ----
  const DAILY = {
    prog: [["g3", "3試合進める", 3, "games"], ["g5", "5試合進める", 5, "games"], ["allman", "1試合をすべて手動で遊ぶ", 1, "allman"]],
    man: [["mpa", "手動で5打席", 5, "mpa"], ["mout", "手動で3イニング投げる", 9, "mouts"], ["mhit", "手動で安打3本", 3, "mhits"]],
    res: [["th5", "チームで5安打", 5, "hits"], ["hr1", "本塁打1本", 1, "hr"], ["w1", "1勝する", 1, "win"], ["k5", "奪三振5つ", 5, "k"]],
  };
  const GOALS = { hr: "本塁打を打つ", sb: "盗塁成功", h10: "二桁安打", sho: "完封", noerr: "無失策", sp6: "先発が6回以上", pen0: "救援陣無失点", comeback: "逆転勝ち", walkoff: "サヨナラ勝ち", win3: "3点差以上で勝つ" };
  const today = () => { const d = new Date(); return ymd(d); };
  function daily() {
    if (!S.daily || S.daily.date !== today()) {
      const pick = a => a[Math.floor(Math.random() * a.length)];
      S.daily = { date: today(), list: ["prog", "man", "res"].map(c => { const m = pick(DAILY[c]); return { id: m[0], t: m[1], goal: m[2], key: m[3], prog: 0, done: false }; }), all: false };
    }
    return S.daily;
  }
  function goalsFor(di) {
    if (!S.goals || S.goals.di !== di) { const ks = Object.keys(GOALS).sort(() => Math.random() - 0.5).slice(0, 3); S.goals = { di, list: ks }; }
    return S.goals.list;
  }
  function reward(xp, funds, why) { S.team.xp += xp; S.team.funds += funds || 0; S.news.unshift(`${why}：経験点${xp.toLocaleString()}${funds ? "・資金" + funds.toLocaleString() : ""}`); }
  // 自分の試合が終わったら：経験点、デイリー、試合内の達成目標
  function afterMyGame(G, dec, goalsDi) {
    const side = G.side[0].team.key === S.my ? 0 : 1, me = G.side[side], op = G.side[1 - side];
    const F = XPF();
    const farm = S.rost[S.my].ni;
    const xp = Growth.gameXp(G, side, farm, F), pb = Growth.pitchBonus(G, side, dec || {}, F);
    for (const id in pb) xp[id] = (xp[id] || 0) + pb[id];
    const ups = giveXp(xp);
    tickBoost();
    if (ups) S.news.unshift(`練習と試合で能力が合計${ups}上がりました`);
    // 自分の試合の数字
    let hr = 0, sb = 0, k = 0;
    for (const p of me.team.players) { const s = G.stats.get(p.id); if (s) { hr += s.hr; sb += s.sb; } const q = G.pitchStats.get(p.id); if (q) k += q.k || 0; }
    const won = G.winner === side, M = G._man || { pa: 0, hits: 0, outs: 0, any: false, allManual: false };
    // デイリー
    const D = daily();
    const inc = { games: 1, allman: M.any && M.allManual ? 1 : 0, mpa: M.pa, mouts: M.outs, mhits: M.hits, hits: me.hits, hr, win: won ? 1 : 0, k };
    for (const m of D.list) { if (m.done) continue; m.prog = Math.min(m.goal, m.prog + (inc[m.key] || 0)); if (m.prog >= m.goal) { m.done = true; reward(100, 500, `デイリー達成「${m.t}」`); } }
    if (!D.all && D.list.every(m => m.done)) { D.all = true; reward(300, 0, "デイリー3つすべて達成"); }
    // 試合内の達成目標（一度でも手動で操作した試合だけ）
    if (goalsDi != null && M.any) {
      const pids = Array.from(G.pitchStats.keys()).filter(id => me.team.players.some(p => p.id === id));
      const st = pids[0] && G.pitchStats.get(pids[0]);
      const pen = pids.slice(1).reduce((s, id) => s + G.pitchStats.get(id).r, 0);
      const ls = s => s.lineScore.map(x => x === "X" ? 0 : x);
      let behind = false; { let a = 0, b = 0; const A = ls(G.side[0]), H = ls(G.side[1]); for (let i = 0; i < Math.max(A.length, H.length); i++) { a += A[i] || 0; if ((side === 0 ? a : b) < (side === 0 ? b : a)) behind = true; b += H[i] || 0; if ((side === 0 ? a : b) < (side === 0 ? b : a)) behind = true; } }
      const ok = { hr: hr > 0, sb: sb > 0, h10: me.hits >= 10, sho: won && op.runs === 0, noerr: me.errors === 0, sp6: st && st.outs >= 18, pen0: pids.length > 1 && pen === 0, comeback: won && behind, walkoff: won && side === 1 && G.log.some(l => /サヨナラ/.test(l.text)), win3: won && me.runs - op.runs >= 3 };
      for (const g of goalsFor(goalsDi)) if (ok[g]) reward(30, 200, `達成目標「${GOALS[g]}」`);
    }
  }

  // ================= 試合の結果を記録 =================
  const fatRate = p => (p.type === "pitcher" ? 7 : 9) + (p.rec != null ? p.rec : 50) * 0.1;   // 1試合ごとに戻る量（先発は中5試合くらいで回復）
  function record(G, day) {
    const [a, h] = G.side;
    const ra = S.rec[a.team.key], rh = S.rec[h.team.key];
    ra.rs += a.runs; ra.ra += h.runs; rh.rs += h.runs; rh.ra += a.runs;
    if (G.winner === 0) { ra.w++; rh.l++; } else if (G.winner === 1) { rh.w++; ra.l++; } else { ra.t++; rh.t++; }
    applyFatigue(G); updateCond(G); injuries(G);
    return recordStats(G);
  }
  // 疲れ：その球団の全員が少し回復してから、出た選手に疲れがたまる
  function applyFatigue(G) {
    for (const sd of G.side) {
      if (!S.rost[sd.team.key]) continue;
      for (const id of rosterIds(sd.team.key)) { const f = S.fat[id]; if (f) { const g = f - fatRate(P(id)); if (g > 0.5) S.fat[id] = Math.round(g * 10) / 10; else delete S.fat[id]; } }
      for (const id of sd.used) {
        const p = P(id); if (!p) continue;
        if (p.type === "pitcher") { const ps = G.ps({ id }); S.fat[id] = Math.min(100, (S.fat[id] || 0) + (ps ? ps.pc : 0) * 0.8); }
        else { const isC = sd.order.some(o => o.player.id === id && o.pos === "C"); S.fat[id] = Math.min(100, (S.fat[id] || 0) + (isC ? 20 : 14)); }
      }
    }
  }
  function recordStats(G) {
    const [a, h] = G.side;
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
    const park = Parks.forGame(parkOf(g.h) || "p_hawks", { roofOpen: Parks.roofOpen(parkOf(g.h), day.day), isDay: day.day, month: parseD(day.date).getMonth() + 1 });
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
      const mine = g.h === S.my || g.a === S.my;
      const G = (userG && mine) ? userG : simGame(g, day);
      g.res = record(G, day);
      if (mine) afterMyGame(G, g.res.dec, S.di);
    }
    const mg = day.games.find(g => g.h === S.my || g.a === S.my);
    if (mg) {
      const vs = mg.h === S.my ? mg.a : mg.h, me = mg.h === S.my ? mg.res.h : mg.res.a, op = mg.h === S.my ? mg.res.a : mg.res.h;
      S.news.unshift(`${label(day.date)} vs ${T(vs).short} ${me}-${op}で${me > op ? "勝利" : me < op ? "敗戦" : "引き分け"}`);
    }
    S.news = S.news.slice(0, 30);
    S.sp = null;   // 次の試合の先発はまた疲れの残っていない投手から
    if (window.PennantX) PennantX.onDay();
    S.di++;
    // オールスター（7月17日）をはさむ
    const nd = S.days[S.di];
    if (!S.allstar && nd && nd.date > `${S.year}-07-17` && day.date < `${S.year}-07-17`) S.allstar = { pending: true };
    if (S.di >= S.days.length) seasonEnd();
    save();
  }

  // ================= 個人タイトル・シーズン目標・ポストシーズン =================
  const obp = b => (b.ab + b.bb) ? (b.h + b.bb) / (b.ab + b.bb) : 0;
  function seasonEnd() {
    S.news.unshift(`${S.year}年のレギュラーシーズンが終了しました`);
    // 個人タイトル（両リーグ）
    const TT = S.titles = { "パ": {}, "セ": {} };
    for (const lg of ["パ", "セ"]) {
      const inLg = id => { const k = teamOf(id); return k && S.leagues[lg].includes(k); };
      const bats = Object.entries(S.bat).filter(([id]) => inLg(id) && P(id).type === "batter").map(([id, b]) => ({ id, b, k: teamOf(id) }));
      const pits = Object.entries(S.pit).filter(([id]) => inLg(id)).map(([id, s]) => ({ id, s, k: teamOf(id) }));
      const qB = x => x.b.pa >= teamGames(x.k) * 2.5, qP = x => x.s.outs >= teamGames(x.k) * 0.8 * 3;
      const best = (arr, f, low) => { const a = arr.slice().sort((x, y) => low ? f(x) - f(y) : f(y) - f(x)); return a[0] && f(a[0]) > (low ? -1 : 0) ? a[0] : null; };
      const set = (name, x, v) => { if (x) TT[lg][name] = { id: x.id, k: x.k, v }; };
      let x;
      x = best(bats.filter(qB), y => avg(y.b)); set("首位打者", x, x && f3(avg(x.b)));
      x = best(bats, y => y.b.hr); set("本塁打王", x, x && x.b.hr + "本");
      x = best(bats, y => y.b.rbi); set("打点王", x, x && x.b.rbi + "打点");
      x = best(bats, y => y.b.sb); set("盗塁王", x, x && x.b.sb + "盗塁");
      x = best(bats.filter(qB), y => obp(y.b)); set("最高出塁率", x, x && f3(obp(x.b)));
      x = best(pits, y => y.s.w); set("最多勝", x, x && x.s.w + "勝");
      x = best(pits.filter(qP), y => era(y.s), true); set("最優秀防御率", x, x && era(x.s).toFixed(2));
      x = best(pits, y => y.s.k); set("最多奪三振", x, x && x.s.k + "奪三振");
      x = best(pits, y => y.s.sv); set("最多セーブ", x, x && x.s.sv + "S");
    }
    // 自分の球団の選手のタイトル：本人に経験点600、チームに経験点3,000＋資金5,000
    const lg = T(S.my).league;
    for (const [name, t] of Object.entries(S.titles[lg])) if (t.k === S.my) { giveXp({ [t.id]: 600 / (boostOf(t.id) || 1) }); reward(3000, 5000, `${P(t.id).name}が${name}`); }
    // シーズン目標：順位
    const rank = standings(lg).findIndex(r => r.k === S.my) + 1;
    if (rank === 1) { reward(5000, 20000, "リーグ優勝"); S.news.unshift(`${T(S.my).name}、${lg}・リーグ優勝！`); }
    if (rank <= 3) reward(2000, 10000, "Aクラス入り");
    // ポストシーズン：クライマックスシリーズ（両リーグ）
    S.phase = "post";
    S.post = { stage: "cs1", day: 0, series: ["パ", "セ"].map(l => { const st = standings(l); return mkSeries("cs1", l, st[1].k, st[2].k); }), champ: {} };
  }
  // need：勝ち抜けに必要な勝ち数、maxG：最大試合数、adv：上位に与える1勝
  function mkSeries(stage, lg, hi, lo) {
    const def = { cs1: [2, 3, 0], csf: [4, 6, 1], js: [2, 5, 0] }[stage];
    return { stage, lg, hi, lo, need: def[0], maxG: def[1], w: [def[2], 0], t: 0, g: 0, games: [], done: false, winner: null };
  }
  const STAGE_NAME = { cs1: "CSファーストステージ", csf: "CSファイナルステージ", js: "日本シリーズ" };
  const STAGE_DATE = { cs1: [10, 9], csf: [10, 14], js: [10, 23] };
  function postDate() { const [m, d] = STAGE_DATE[S.post.stage]; return ymd(new Date(S.year, m - 1, d + S.post.day)); }
  function seriesHome(sr) { return sr.stage === "js" ? (sr.g % 2 === 0 ? sr.hi : sr.lo) : sr.hi; }
  function checkSeries(sr) {
    const rem = sr.maxG - sr.g;
    if (sr.w[0] >= sr.need) sr.winner = sr.hi;
    else if (sr.w[1] >= sr.need) sr.winner = sr.lo;
    else if (rem <= 0) sr.winner = sr.w[0] >= sr.w[1] ? sr.hi : sr.lo;   // 引き分けが多いときは上位
    else if (sr.w[1] + rem < sr.need && sr.w[1] + rem <= sr.w[0]) sr.winner = sr.hi;
    if (sr.winner) sr.done = true;
  }
  function activeSeries() { return S.post ? S.post.series.filter(s => !s.done) : []; }
  function myPostGame() { return activeSeries().find(s => s.hi === S.my || s.lo === S.my) || null; }
  function postGameSetup(sr) {
    const h = seriesHome(sr), a = h === sr.hi ? sr.lo : sr.hi;
    return { h, a };
  }
  // ポストシーズンの1日（自分の試合は userG があればそれ）
  function postDay(userG) {
    const date = postDate(), dd = parseD(date);
    const isDay = Schedule.isDayGame(dd) || S.post.stage === "js";
    for (const sr of activeSeries()) {
      const { h, a } = postGameSetup(sr);
      const mine = h === S.my || a === S.my;
      const G = userG && mine ? userG : simGame({ h, a }, { day: isDay, date });
      applyFatigue(G); updateCond(G); injuries(G);
      if (mine) afterMyGame(G, {}, null);
      sr.g++;
      const hiSide = G.side[0].team.key === sr.hi ? 0 : 1;
      if (G.winner === -1) sr.t++; else if (G.winner === hiSide) sr.w[0]++; else sr.w[1]++;
      sr.games.push({ h, a, rh: G.side[1].runs, ra: G.side[0].runs });
      checkSeries(sr);
      if (mine) { const me = G.side[0].team.key === S.my ? G.side[0] : G.side[1], op = G.side[0].team.key === S.my ? G.side[1] : G.side[0];
        S.news.unshift(`${STAGE_NAME[sr.stage]} 第${sr.g}戦 vs ${T(op.team.key).short} ${me.runs}-${op.runs}`); }
      if (sr.done) S.news.unshift(`${STAGE_NAME[sr.stage]}${sr.stage === "js" ? "" : "（" + sr.lg + "）"}：${T(sr.winner).short}の勝ち抜け（${sr.w[0]}勝${sr.w[1]}敗${sr.t ? sr.t + "分" : ""}${sr.stage === "csf" ? "・アドバンテージ含む" : ""}）`);
    }
    S.post.day++;
    S.sp = null;
    if (!activeSeries().length) nextStage();
    save();
  }
  function nextStage() {
    const P2 = S.post;
    if (P2.stage === "cs1") {
      P2.stage = "csf"; P2.day = 0;
      P2.series = ["パ", "セ"].map(l => { const st = standings(l), w = P2.series.find(s => s.lg === l).winner; return mkSeries("csf", l, st[0].k, w); });
    } else if (P2.stage === "csf") {
      const pa = P2.series.find(s => s.lg === "パ").winner, se = P2.series.find(s => s.lg === "セ").winner;
      P2.champ = { "パ": pa, "セ": se };
      if (pa === S.my || se === S.my) reward(10000, 0, "CS突破");
      const pct = k => { const r = S.rec[k]; return (r.w + r.l) ? r.w / (r.w + r.l) : 0.5; };
      const hi = pct(pa) >= pct(se) ? pa : se, lo = hi === pa ? se : pa;
      P2.stage = "js"; P2.day = 0; P2.series = [mkSeries("js", "", hi, lo)];
    } else if (P2.stage === "js") {
      P2.stage = "done"; P2.jsWinner = P2.series[0].winner;
      S.news.unshift(`${S.year}年の日本一は${T(P2.jsWinner).name}！`);
      S.phase = "off";
    }
  }

  // ================= オールスター =================
  // 両リーグの選抜：成績と総合力で、守備位置ごとに選ぶ（28人）
  function allStarTeam(lg) {
    const keys = S.leagues[lg];
    const all = keys.flatMap(k => rosterIds(k).map(P));
    const bScore = p => { const b = S.bat[p.id]; const g = b && b.pa >= 10 ? (avg(b) - 0.25) * 150 + b.hr * 1.5 + b.sb * 0.5 : 0; return p.ovr + g; };
    const pScore = p => { const s = S.pit[p.id]; const g = s && s.outs >= 9 ? s.w * 2 + s.sv * 1.5 - (era(s) - 3.5) * 4 : 0; return p.ovr + g; };
    const bats = all.filter(p => p.type === "batter").sort((a, b) => bScore(b) - bScore(a));
    const pits = all.filter(p => p.type === "pitcher").sort((a, b) => pScore(b) - pScore(a));
    const pick = new Set();
    for (const pos of ["C", "C", "1B", "2B", "3B", "SS", "OF", "OF", "OF", "OF"]) { const p = bats.find(x => !pick.has(x.id) && x.pos === pos); if (p) pick.add(p.id); }
    for (const p of bats) { if (pick.size >= 16) break; pick.add(p.id); }
    const ps = pits.filter(p => p.role === "先発").slice(0, 5).concat(pits.filter(p => p.role !== "先発").slice(0, 8)).slice(0, 12);
    const key = lg === "パ" ? "allstar_pa" : "allstar_se";
    return { key, name: lg === "パ" ? "パ・リーグ選抜" : "セ・リーグ選抜", short: lg === "パ" ? "パ選抜" : "セ選抜", color: lg === "パ" ? "#0b3d91" : "#c62828", color2: "#ffffff", league: lg,
      players: bats.filter(p => pick.has(p.id)).concat(ps).map(p => Object.assign({}, p)) };
  }
  function allStarGame(userG) {
    let G = userG;
    if (!G) {
      const home = allStarTeam(S.year % 2 ? "パ" : "セ"), away = allStarTeam(S.year % 2 ? "セ" : "パ");
      G = new E.Game({ away, home, park: allStarPark(), cpuSides: [0, 1], level: 3 });
      let n = 0; while (!G.over && n++ < 8000) G.autoPitch();
    }
    const a = G.side[0], h = G.side[1];
    S.allstar = { done: true, res: `${a.team.short} ${a.runs}-${h.runs} ${h.team.short}` };
    S.news.unshift(`オールスターゲーム：${S.allstar.res}`);
    save();
  }
  function allStarPark() { const lg = S.year % 2 ? "パ" : "セ", top = standings(lg)[0].k; return Parks.forGame(parkOf(top), { isDay: false, month: 7 }); }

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
  function myRank() { const lg = T(S.my).league; return standings(lg).findIndex(r => r.k === S.my) + 1; }
  function nextGame() { const d = S.days[S.di]; if (!d) return null; const g = d.games.find(g => g.h === S.my || g.a === S.my); return g ? { d, g } : { d, g: null }; }
  function render() {
    const t = T(S.my), r = S.rec[S.my];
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
  const logo = k => A().logo(T(k));
  function renderTop() {
    const ng = S.phase === "season" ? nextGame() : null, body = $("#pBody");
    let h = "";
    const myKey = suspKey();
    const playBtns = `${S.susp && S.susp.key === myKey ? `<button class="mbtn" id="pResume">中断した試合を再開</button>` : `<button class="mbtn" id="pPlay">試合をする</button>`}
        <div class="grid2"><button class="mbtn sub" id="pSim">結果だけ見る</button><button class="mbtn sub" id="pSp">先発・オーダー</button></div>`;
    if (S.allstar && S.allstar.pending && !S.allstar.done) {
      const lg = T(S.my).league;
      h += `<div class="card"><h4>オールスターゲーム　${S.year}年7月17日（土）</h4>
        <div class="note2">両リーグの選抜チームが成績で自動に選ばれます。あなたは${lg}・リーグ選抜を操作します（成績には入りません）</div>
        <div class="vs"><div class="tpick me"><b>${lg}・リーグ</b><small>選抜</small></div><span class="vsT">VS</span><div class="tpick"><b>${lg === "パ" ? "セ" : "パ"}・リーグ</b><small>選抜</small></div></div>
        ${S.susp && S.susp.key === myKey ? `<button class="mbtn" id="pResume">中断した試合を再開</button>` : `<button class="mbtn" id="pAsPlay">試合をする</button>`}<button class="mbtn sub" id="pAsSim">結果だけ見る</button></div>`;
    } else if (S.phase === "post") {
      const P2 = S.post, my = myPostGame();
      const srTxt = sr => `<div class="row"><span>${sr.stage === "js" ? "" : sr.lg + "・"}${esc(T(sr.hi).short)} 対 ${esc(T(sr.lo).short)}</span><span class="v">${sr.w[0]}勝${sr.w[1]}敗${sr.t ? sr.t + "分" : ""}${sr.done ? "　" + esc(T(sr.winner).short) + "勝ち抜け" : ""}</span></div>`;
      h += `<div class="card"><h4>${STAGE_NAME[P2.stage]}　${label(postDate())}</h4>${P2.series.map(srTxt).join("")}
        <div class="note2">${P2.stage === "cs1" ? "2位対3位の3戦2勝制。引き分けが多いと2位が勝ち抜け" : P2.stage === "csf" ? "1位に1勝のアドバンテージ。6戦で先に4勝" : "3戦2勝制（引き分けがあれば最大5試合）"}</div>`;
      if (my) {
        const { h: hk, a: ak } = postGameSetup(my), vs = hk === S.my ? ak : hk;
        h += `<div class="vs"><div class="tpick me">${logo(S.my)}<b>${esc(T(S.my).short)}</b><small>先発 ${esc((mySp(gameTeam(S.my)) || {}).name || "-")}</small></div><span class="vsT">VS</span><div class="tpick">${logo(vs)}<b>${esc(T(vs).short)}</b><small>${hk === S.my ? "ホーム" : "ビジター"}</small></div></div>${playBtns}`;
      } else h += `<button class="mbtn" id="pSim">次の試合へ（結果だけ見る）</button>`;
      h += `</div>`;
    } else if (window.PennantX && PennantX.topCard && (h = PennantX.topCard())) {
      // オフシーズン・ドラフト・オープン戦は PennantX が描く
    } else if (S.phase === "off" || !ng) {
      const P2 = S.post || {};
      h += `<div class="card"><h4>${S.year}年シーズン終了</h4><div style="font-size:18px;font-weight:800">${P2.jsWinner ? "日本一：" + esc(T(P2.jsWinner).name) : "シーズンが終わりました"}</div>
        ${P2.champ ? `<div class="note2">日本シリーズ出場：${esc(T(P2.champ["パ"]).short)}（パ）・${esc(T(P2.champ["セ"]).short)}（セ）</div>` : ""}
        <button class="mbtn" id="pOff">オフシーズンへ（引退・自由契約・新人ドラフト）</button></div>`;
      if (S.titles) h += titlesCard(T(S.my).league);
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
        <div class="note2">${esc(Parks.name(parkOf(g.h)))}</div>
        <div class="vs"><div class="tpick me">${logo(S.my)}<b>${esc(T(S.my).short)}</b><small>先発 ${esc(sp ? sp.name : "-")}</small></div><span class="vsT">VS</span>
          <div class="tpick">${logo(vs)}<b>${esc(T(vs).short)}</b><small>先発 ${esc(osp ? osp.name : "-")}</small></div></div>
        ${playBtns}
        <div class="note2">この試合の達成目標（手動で操作した試合だけ）：${goalsFor(S.di).map(g => GOALS[g]).join("・")}</div></div>`;
    }
    { const D = daily(); h += `<div class="card"><h4>今日のミッション</h4>${D.list.map(m => `<div class="row"><span>${m.done ? "✅" : "⬜"} ${esc(m.t)}</span><span class="v">${m.prog}/${m.goal}</span></div>`).join("")}<div class="note2">1つ達成で経験点100・資金500、3つ全部で経験点300。チーム経験点 ${S.team.xp.toLocaleString()}・資金 ${S.team.funds.toLocaleString()}</div></div>`; }
    const lg = T(S.my).league, st = standings(lg).slice(0, 6);
    h += `<div class="card"><div class="row"><h4>${lg}・リーグ順位</h4><button class="linkb" id="pStd">すべて見る</button></div>${stdTable(st)}</div>`;
    h += `<div class="card"><h4>お知らせ</h4>${S.news.slice(0, 5).map(n => `<div class="note2" style="font-size:13px">${esc(n)}</div>`).join("") || `<div class="note2">まだありません</div>`}</div>`;
    body.innerHTML = h;
    if ($("#pPlay")) $("#pPlay").onclick = () => { click(); playMine(); };
    if ($("#pResume")) $("#pResume").onclick = () => { click(); playMine(true); };
    if ($("#pSim")) $("#pSim").onclick = () => { click(); simDayUI(); };
    if ($("#pOff")) $("#pOff").onclick = () => { click(); PennantX.startOff(); };
    if (window.PennantX && PennantX.bindTop) PennantX.bindTop();
    if ($("#pAsPlay")) $("#pAsPlay").onclick = () => { click(); playMine(); };
    if ($("#pAsSim")) $("#pAsSim").onclick = () => { click(); if (S.susp && S.susp.key === "allstar") delete S.susp; allStarGame(null); render(); };
    if ($("#pSp")) $("#pSp").onclick = () => { click(); tab = "team"; render(); };
    if ($("#pSkip")) $("#pSkip").onclick = () => { click(); simDayUI(); };
    $("#pStd").onclick = () => { click(); tab = "std"; stTab = "std"; subTab = lg; render(); };
  }
  function stdTable(rows) {
    return `<table class="mtab"><tr><th>順</th><th style="text-align:left">球団</th><th>勝</th><th>敗</th><th>分</th><th>率</th><th>差</th></tr>${rows.map((r, i) => `<tr class="${r.k === S.my ? "me" : ""}"><td>${i + 1}</td><td style="text-align:left">${esc((T(r.k)).short)}</td><td>${r.w}</td><td>${r.l}</td><td>${r.t}</td><td>${f3(r.pct)}</td><td>${i ? (r.gb % 1 ? r.gb.toFixed(1) : r.gb) : "-"}</td></tr>`).join("")}</table>`;
  }
  function busy(text) { const b = $("#pBody"); if (b) b.innerHTML = `<div class="card"><div style="text-align:center;padding:20px">${esc(text)}</div></div>`; }
  function simDayUI() {
    if (S.susp && S.susp.key === suspKey()) { if (!confirm("中断した試合を捨てて、結果だけ見ますか？")) return; delete S.susp; }
    busy("試合中…");
    setTimeout(() => { if (S.phase === "post") postDay(null); else playDay(null); render(); }, 30);
  }
  // 自分で試合をする
  // 今の自分の試合を表す鍵（途中保存の照合に使う）
  function suspKey() {
    if (S.allstar && S.allstar.pending && !S.allstar.done) return "allstar";
    if (S.phase === "post" && S.post) return `post-${S.post.stage}-${S.post.day}`;
    return "d" + S.di;
  }
  function playMine(resume) {
    const key = suspKey();
    if (resume && !(S.susp && S.susp.key === key)) resume = false;
    let home, away, userSide, park, isDay, lbl, kind;
    if (key === "allstar") {
      kind = "allstar";
      const myLg = T(S.my).league, homeLg = S.year % 2 ? "パ" : "セ";
      home = allStarTeam(homeLg); away = allStarTeam(homeLg === "パ" ? "セ" : "パ");
      userSide = myLg === homeLg ? 1 : 0; park = allStarPark(); isDay = false; lbl = "オールスターゲーム";
    } else if (S.phase === "post") {
      kind = "post";
      const sr = myPostGame(), { h, a } = postGameSetup(sr), dd = parseD(postDate());
      home = gameTeam(h); away = gameTeam(a); userSide = h === S.my ? 1 : 0;
      isDay = Schedule.isDayGame(dd) || sr.stage === "js";
      const pk = parkOf(h); park = Parks.forGame(pk, { roofOpen: Parks.roofOpen(pk, isDay), isDay, month: 10 });
      lbl = `${STAGE_NAME[sr.stage]} 第${sr.g + 1}戦`;
    } else {
      kind = "season";
      const { d, g } = nextGame();
      home = gameTeam(g.h); away = gameTeam(g.a); userSide = g.h === S.my ? 1 : 0; isDay = d.day;
      const pk = parkOf(g.h);
      park = Parks.forGame(pk, { roofOpen: Parks.roofOpen(pk, d.day), isDay: d.day, month: parseD(d.date).getMonth() + 1 });
      const no = S.days.slice(0, S.di).filter(x => x.games.some(y => y.h === S.my || y.a === S.my)).length + 1;
      lbl = `第${no}戦 ${label(d.date)}`;
    }
    const lineups = [null, null], starters = [null, null];
    if (kind !== "allstar") { const myT = userSide ? home : away; lineups[userSide] = myLineup(myT); starters[userSide] = mySp(myT); }
    let doneG = null;
    const R = resume ? S.susp.g : null;
    GameUI.startGame({
      away: R ? R.teams[0] : away, home: R ? R.teams[1] : home, userSide, park: R ? R.f.park : park, isDay, innings: 9, lineups, starters,
      fatigue: kind === "allstar" ? {} : S.fat, label: lbl, level: S.level, resume: R,
      season: p => p.type === "pitcher" ? S.pit[p.id] : S.bat[p.id],
      onSuspend: json => { S.susp = { key, g: json }; save(); },
      onEnd: G => { doneG = G; delete S.susp; },
      onLeave: () => {
        ensureScreen(); GameUI.show("pen");
        if (!doneG) return render();
        busy("ほかの試合の結果を集計中…");
        setTimeout(() => { if (kind === "allstar") allStarGame(doneG); else if (kind === "post") postDay(doneG); else playDay(doneG); tab = "top"; render(); }, 30);
      },
      doneLabel: "ペナントへ",
    });
  }
  function titlesCard(lg) {
    const TT = S.titles && S.titles[lg]; if (!TT) return "";
    return `<div class="card"><h4>${lg}・リーグの個人タイトル</h4>${Object.entries(TT).map(([n, t]) => `<div class="row"><span>${esc(n)}</span><span class="v ${t.k === S.my ? "win" : ""}">${esc(P(t.id).name)}（${esc(T(t.k).short)}）${esc(t.v)}</span></div>`).join("")}</div>`;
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
      return `<div class="srow ${i === S.di ? "cur" : ""}"><span>${label(d.date)}<small>${d.day ? "デーゲーム" : "ナイター"}${d.kind === "inter" ? "・交流戦" : ""}</small></span><span>vs ${esc(T(vs).short)}<small>${home ? "ホーム" : "ビジター"}</small></span><span class="v">${res}</span></div>` + evt.join("");
    }).join("");
    $("#pBody").innerHTML = `<div class="card">${h}<div class="note2">交流戦は6月、オールスターは7月、トレードは7月末まで。CPU同士の試合は結果だけ自動で決まります</div></div>`;
  }
  function renderStd() {
    const seg = (id, opts, cur) => `<div class="mseg" id="${id}">${opts.map(([v, n]) => `<button data-v="${v}" class="${cur === v ? "sel" : ""}">${n}</button>`).join("")}</div>`;
    let h = seg("stT", [["std", "順位表"], ["bat", "打撃"], ["pit", "投手"]], stTab) + seg("stL", [["パ", "パ・リーグ"], ["セ", "セ・リーグ"]], subTab);
    if (stTab === "std" && S.titles) h += titlesCard(subTab);
    if (stTab === "std") h += `<div class="card">${stdTable(standings(subTab))}<div class="note2">得点 ${standings(subTab).map(r => esc(T(r.k).short) + r.rs).join("・")}</div></div>`;
    else {
      const L = leaders(subTab), nm = x => `${esc(P(x.id).name)}<small>（${esc(T(x.k).short)}）</small>`;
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
  const fatTxt = id => condTxt(id) + fatTxt0(id);
  const condTxt = id => (injured(id) ? `<b class="lose">ケガ残り${S.inj[id]}試合</b> ` : "") + `<span title="調子">${COND_IC[condOf(id)]}</span> `;
  const fatTxt0 = id => { const f = S.fat[id] || 0; return f >= 45 ? `<b class="lose">疲れ${Math.round(f)}</b>` : f >= 20 ? `やや疲れ${Math.round(f)}` : ""; };
  function renderTeam() {
    const myT = gameTeam(S.my);
    const seg = `<div class="mseg" id="tmT">${[["order", "オーダー"], ["roster", "1軍・2軍"], ["train", "練習"], ["stats", "成績"]].map(([v, n]) => `<button data-v="${v}" class="${teamTab === v ? "sel" : ""}">${n}</button>`).join("")}</div>`;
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
    } else if (teamTab === "train") {
      const ids = rosterIds(S.my).slice().sort((a, b) => (P(a).type === P(b).type ? 0 : P(a).type === "pitcher" ? 1 : -1) || P(b).ovr - P(a).ovr);
      h += `<div class="card"><div class="row"><h4>練習方針（伸ばす能力）</h4><span class="v">チーム経験点 ${S.team.xp.toLocaleString()}</span></div>
        <div class="note2">試合や練習で入った経験点は、自動で「伸ばす能力」に使われます。自動をオフにすると貯まるだけになります（自分で能力や等級を買うため）。選手名を押すと詳しく見られます</div>
        ${ids.map(id => { const q = P(id), f = focusOf(id), keys = Growth.keysOf(q); return `<div class="lrow"><button class="nm linkp" data-pd="${id}">${esc(q.name)}<small style="display:block;font-size:11px;color:rgba(255,255,255,.6)">${Growth.GRADES[gi(id)]}・総合${q.ovr}・経験点${(S.xp[id] || 0).toLocaleString()}</small></button>
          <select data-fc="${id}" style="width:auto;padding:6px;font-size:13px">${keys.map(([k, n]) => `<option value="${k}" ${k === f ? "selected" : ""}>${esc(n)} ${Growth.valueOf(q, k)}</option>`).join("")}</select>
          <button class="mv" data-au="${id}">${S.autoUse[id] === false ? "自動オフ" : "自動"}</button></div>`; }).join("")}</div>`;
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
    $$("#pBody [data-fc]").forEach(s => s.onchange = () => { S.focus[s.dataset.fc] = s.value; spendAuto(s.dataset.fc); save(); render(); });
    $$("#pBody [data-au]").forEach(b => b.onclick = () => { const id = b.dataset.au; S.autoUse[id] = S.autoUse[id] === false; if (S.autoUse[id]) spendAuto(id); save(); render(); });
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
    // CPU球団の選手は、スカウトするまでランクだけ（特殊能力と潜在力は隠す）
    const hide = window.PennantX && !PennantX.visible(id);
    const rk = v => { const R = [[90, "S"], [80, "A"], [70, "B"], [60, "C"], [50, "D"], [40, "E"], [20, "F"], [0, "G"]]; const r = R.find(x => v >= x[0])[1]; return `<span class="rkm rk${r}">${r}</span>${hide ? "" : v}`; };
    const veloTxt = hide ? (p.velo >= 152 ? "速い" : p.velo >= 145 ? "ふつう" : "遅め") : p.velo + "km";
    let ab = "";
    if (p.type === "pitcher") ab = `<div class="abg"><span>球速</span><b>${veloTxt}</b><span>制球</span><b>${rk(p.control)}</b><span>スタミナ</span><b>${rk(p.stamina)}</b><span>守備</span><b>${rk(p.field || 50)}</b><span>回復</span><b>${rk(p.rec || 50)}</b></div><div class="note2">変化球：${(p.pitches || []).map(x => esc(x.name) + (hide ? "" : x.brk)).join("・") || "なし"}</div>`;
    else ab = `<div class="abg"><span>ミート</span><b>${rk(p.meet)}</b><span>パワー</span><b>${rk(p.power)}</b><span>走力</span><b>${rk(p.speed)}</b><span>肩力</span><b>${rk(p.arm)}</b><span>守備</span><b>${rk(E.fieldAt(p, p.pos))}</b><span>捕球</span><b>${rk(p.catch)}</b><span>送球</span><b>${rk(p.throw || 50)}</b><span>回復</span><b>${rk(p.rec || 50)}</b></div>`;
    const pot = window.PennantX ? PennantX.potOf(id) : 0;
    const potTxt = hide ? `<div class="note2">潜在力：？（スカウトで分かります）</div>` : pot ? `<div class="note2">潜在力：${"★".repeat(pot)}${"☆".repeat(5 - pot)}</div>` : "";
    const sk = hide ? "" : (p.skills || []).length ? `<div class="note2">特殊能力：${p.skills.map(esc).join("・")}</div>` : "";
    let st = "";
    if (b && p.type === "batter") st = `<div class="note2">今季：${b.g}試合 打率${f3(avg(b))} ${b.hr}本 ${b.rbi}打点 ${b.sb}盗塁</div>`;
    if (s) st = `<div class="note2">今季：${s.g}試合 ${s.w}勝${s.l}敗${s.sv}S 防御率${era(s).toFixed(2)} ${ip(s.outs)}回 ${s.k}奪三振</div>`;
    let buy = "";
    const mine = rosterIds(S.my).includes(id);
    if (mine) {
      const g = gi(id), pool = (S.xp[id] || 0) + S.team.xp;
      buy = `<div class="lg">経験点で上げる（個人 ${(S.xp[id] || 0).toLocaleString()}＋チーム ${S.team.xp.toLocaleString()}）　等級：${Growth.GRADES[g]}（上限${Growth.GRADE_CAP[g]}）</div>
        ${Growth.keysOf(p).map(([k, n]) => { const c = Growth.costUp(p, k), ok = Growth.canUp(p, k, g) && pool >= c; return `<button class="lrow" data-buy="${k}" ${ok ? "" : "disabled style='opacity:.45'"}><span class="nm">${esc(n)} ${Growth.valueOf(p, k)}${k === "velo" ? "km" : ""} → +1</span><span class="v">${isFinite(c) ? c.toLocaleString() : "-"}</span></button>`; }).join("")}
        ${g < 4 ? `<button class="lrow" data-grade="1" ${pool >= Growth.GRADE_BUY[g + 1] ? "" : "disabled style='opacity:.45'"}><span class="nm">等級を${Growth.GRADES[g + 1]}に上げる（上限${Growth.GRADE_CAP[g + 1]}）</span><span class="v">${Growth.GRADE_BUY[g + 1].toLocaleString()}</span></button>` : ""}
        ${p.type === "pitcher" && (p.pitches || []).length < 5 ? `<button class="lrow" data-newp="1" ${pool >= 1000 ? "" : "disabled style='opacity:.45'"}><span class="nm">新しい球種を覚える（変化量1）</span><span class="v">1,000</span></button>` : ""}
        <div class="note2">個人の経験点から先に使い、足りない分はチーム経験点から使います</div>
        <div class="lg">特殊能力（通常300・金特1,500・マイナスの解消200・ランクは1つ上げるごとに100〜500）</div>
        ${skillShop(p, pool)}`;
    }
    A().sheet(`<h3>${esc(p.no != null ? p.no + " " : "")}${esc(p.name)}</h3><div class="note2">${p.age}歳　${esc(p.throws)}投${esc(p.bats)}打　${p.type === "pitcher" ? esc(p.role) : esc(POSN[p.pos] || p.pos)}　総合${hide ? Growth.GRADES[Growth.gradeIdx(p.ovr)] : p.ovr}　${esc(T(teamOf(id)) ? T(teamOf(id)).short : "")}${S.fat[id] ? "　疲れ" + Math.round(S.fat[id]) : ""}</div>${ab}${potTxt}${sk}${st}${buy}`);
    $$("#msheetIn [data-sk]").forEach(b => b.onclick = () => {
      const name = b.dataset.sk, q = P(id), cur = (q.skills || []).slice(), [, kd] = Skills.kind(name);
      const curRank = cur.map(Skills.parse).find(x => x[0] === name);
      const c = Skills.price(name, curRank ? curRank[1] : null);
      if ((S.xp[id] || 0) + S.team.xp < c) return;
      let next;
      if (kd === "minus") next = cur.filter(x => x !== name);
      else if (kd === "rank") { const r = curRank ? curRank[1] : "D"; const nr = Skills.RANK[Skills.RANK.indexOf(r) - 1]; if (!nr) return; next = cur.filter(x => Skills.parse(x)[0] !== name).concat(nr === "D" ? [] : [name + nr]); }
      else next = cur.concat([name]);
      pay(c); setP(Object.assign({}, q, { skills: next })); save(); playerDetail(id);
    });
    const pay = c => { const a = Math.min(S.xp[id] || 0, c); S.xp[id] = (S.xp[id] || 0) - a; S.team.xp -= c - a; };
    $$("#msheetIn [data-buy]").forEach(b => b.onclick = () => { const k = b.dataset.buy, c = Growth.costUp(P(id), k); if ((S.xp[id] || 0) + S.team.xp < c || !Growth.canUp(P(id), k, gi(id))) return; pay(c); setP(Growth.up(P(id), k)); S.grade[id] = gi(id); save(); playerDetail(id); });
    $$("#msheetIn [data-grade]").forEach(b => b.onclick = () => { const g = gi(id), c = Growth.GRADE_BUY[g + 1]; if ((S.xp[id] || 0) + S.team.xp < c) return; pay(c); S.grade[id] = g + 1; save(); playerDetail(id); });
    $$("#msheetIn [data-newp]").forEach(b => b.onclick = () => {
      const q = P(id), have = new Set((q.pitches || []).map(x => x.name)), cand = Growth.PITCH_NAMES.filter(n => !have.has(n) && E.PITCH_TYPES[n]);
      if (!cand.length) return alert("覚えられる球種がありません");
      const name = prompt(`覚える球種（${cand.join("・")}）`, cand[0]); if (!name || !cand.includes(name)) return;
      if ((S.xp[id] || 0) + S.team.xp < 1000) return;
      pay(1000); const r = Object.assign({}, q, { pitches: (q.pitches || []).map(x => Object.assign({}, x)).concat([{ name, brk: 1 }]) }); r.ovr = Growth.ovr(r); setP(r); save(); playerDetail(id);
    });
  }
  // 経験点で買える特殊能力
  function skillShop(p, pool) {
    const L = Skills.L[p.type === "pitcher" ? "pit" : "bat"], cur = p.skills || [];
    const btn = (name, label, c, ok) => `<button class="lrow" data-sk="${esc(name)}" ${ok && pool >= c ? "" : "disabled style='opacity:.45'"}><span class="nm">${esc(label)}</span><span class="v">${isFinite(c) ? c.toLocaleString() : "-"}</span></button>`;
    let h = "";
    for (const name of L.rank) { const r = (cur.map(Skills.parse).find(x => x[0] === name) || [])[1] || "D"; const nr = Skills.RANK[Skills.RANK.indexOf(r) - 1]; h += btn(name, `${name}${r} → ${nr || "-"}`, nr ? Skills.price(name, r) : Infinity, !!nr); }
    for (const name of L.minus) if (cur.includes(name)) h += btn(name, `${name}（マイナス）を消す`, 200, true);
    for (const name of L.plus) if (!cur.includes(name)) h += btn(name, name, 300, true);
    for (const name of L.gold) if (!cur.includes(name)) h += btn(name, `★${name}（金特）`, 1500, true);
    return h;
  }
  function renderMore() {
    const D = daily();
    const G2 = S.goals && S.goals.di === S.di ? S.goals.list : null;
    const item = (id, name, eff, price, dis) => `<button class="lrow" data-shop="${id}" ${S.team.funds >= price && !dis ? "" : "disabled style='opacity:.45'"}><span class="nm">${name}<small style="display:block;font-size:11px;color:rgba(255,255,255,.6)">${eff}</small></span><span class="v">${price.toLocaleString()}</span></button>`;
    $("#pBody").innerHTML = `
      <div class="card"><div class="row"><h4>チームの財布</h4></div>
        <div class="row"><span>チーム経験点</span><b>${S.team.xp.toLocaleString()}</b></div><div class="row"><span>資金</span><b>${S.team.funds.toLocaleString()}</b></div>
        <div class="grid2"><button class="mbtn sub" id="cvF" ${S.team.funds >= 1000 ? "" : "disabled"}>資金1,000→経験点100</button><button class="mbtn sub" id="cvX" ${S.team.xp >= 100 ? "" : "disabled"}>経験点100→資金500</button></div>
        <button class="mbtn sub" id="giveX">チーム経験点を選手に渡す</button></div>
      <div class="card"><h4>ミッション</h4>
        <div class="lg2">今日（${esc(D.date)}）のデイリー</div>${D.list.map(m => `<div class="row"><span>${m.done ? "✅" : "⬜"} ${esc(m.t)}</span><span class="v">${m.prog}/${m.goal}</span></div>`).join("")}
        ${G2 ? `<div class="lg2">次の試合の達成目標（手動で操作した試合だけ）</div>${G2.map(g => `<div class="row"><span>${esc(GOALS[g])}</span><span class="v">経験点30・資金200</span></div>`).join("")}` : ""}
        <div class="lg2">シーズン目標</div>
        <div class="row"><span>Aクラス入り</span><span class="v">経験点2,000・資金10,000</span></div><div class="row"><span>リーグ優勝</span><span class="v">経験点5,000・資金20,000</span></div>
        <div class="row"><span>CS突破</span><span class="v">経験点10,000</span></div><div class="row"><span>個人タイトル1つ</span><span class="v">経験点3,000・資金5,000</span></div></div>
      <div class="card"><h4>ショップ（資金で買う）</h4>
        ${item("trP", "練習（個人）", "選手1人、7試合、経験点×1.5", 3000)}
        ${item("trT", "練習（チーム）", "全員、3試合、経験点×1.3", 8000)}
        ${item("fat", "疲労回復", "選手1人の疲れ-50", 1000)}
        ${item("scP", "スカウト（選手）", "CPU選手か新人候補1人の詳細が分かる（そのシーズン中）", 1000)}
        ${item("scT", "スカウト（球団）", "CPU球団1つの全選手の詳細が分かる（そのシーズン中）", 15000)}
        ${item("scA", "スカウト（候補追加）", "次の新人ドラフトの候補が5人増える", 10000)}
        ${item("heal", "治療", "ケガの残りが半分になる", 5000)}
        ${item("cond", "調子アップ", "選手1人の調子が1段階上がる（次の3試合も上がりやすい）", 2000)}</div>
      `;
    $("#pBody").insertAdjacentHTML("afterbegin", PennantX.offerHTML() + `<div class="card"><h4>トレード</h4><div class="note2">${PennantX.tradeOpen() ? "CPU球団と交渉します。相手にとって得なら受けてくれます（期限は7月31日）" : "トレードの期限（7月31日）を過ぎました。オフシーズンにまたできます"}</div><button class="mbtn sub" id="trOpen" ${PennantX.tradeOpen() ? "" : "disabled"}>トレードを申し込む</button></div>`);
    $("#trOpen").onclick = () => PennantX.tradeUI();
    PennantX.bindOffer();
    $$("#pBody [data-pd]").forEach(b => b.onclick = () => playerDetail(b.dataset.pd));
    $("#cvF").onclick = () => { if (S.team.funds < 1000) return; S.team.funds -= 1000; S.team.xp += 100; save(); render(); };
    $("#cvX").onclick = () => { if (S.team.xp < 100) return; S.team.xp -= 100; S.team.funds += 500; save(); render(); };
    $("#giveX").onclick = () => pickPlayer("経験点を渡す選手", id => { const v = Number(prompt(`${P(id).name}に渡す経験点（チーム ${S.team.xp}）`, Math.min(500, S.team.xp))); if (!(v > 0) || v > S.team.xp) return; S.team.xp -= v; S.xp[id] = (S.xp[id] || 0) + v; spendAuto(id); save(); render(); });
    $$("#pBody [data-shop]").forEach(b => b.onclick = () => {
      const k = b.dataset.shop, price = { trP: 3000, trT: 8000, fat: 1000, scP: 1000, scT: 15000, scA: 10000, heal: 5000, cond: 2000 }[k];
      if (S.team.funds < price) return;
      if (k === "scP") return PennantX.scoutPlayer();
      if (k === "scT") return PennantX.scoutTeam();
      if (k === "scA") return PennantX.scoutAdd();
      if (k === "trT") { S.team.funds -= price; S.boost.team = (S.boost.team || 0) + 3; save(); render(); return; }
      pickPlayer({ trP: "練習する選手", fat: "疲れを取る選手", heal: "治療する選手", cond: "調子を上げる選手" }[k], id => {
        if (k === "heal" && !injured(id)) return alert("その選手はケガをしていません");
        S.team.funds -= price;
        if (k === "trP") S.boost.p[id] = (S.boost.p[id] || 0) + 7;
        else if (k === "heal") S.inj[id] = Math.max(1, Math.ceil(S.inj[id] / 2));
        else if (k === "cond") { S.cond = S.cond || {}; S.cond[id] = Math.min(4, condOf(id) + 1); S.condUp = S.condUp || {}; S.condUp[id] = 3; }
        else { const f = (S.fat[id] || 0) - 50; if (f > 0.5) S.fat[id] = f; else delete S.fat[id]; }
        save(); render();
      });
    });
  }
  function pickPlayer(title, cb) {
    const ids = rosterIds(S.my).slice().sort((a, b) => P(b).ovr - P(a).ovr);
    A().sheet(`<h3>${esc(title)}</h3>${ids.map(id => `<button class="lrow" data-pp="${id}"><span class="nm">${esc(P(id).name)}</span><span class="v">${condTxt(id)}総合${P(id).ovr}${S.fat[id] ? "・疲れ" + Math.round(S.fat[id]) : ""}${S.boost.p[id] ? "・練習中" : ""}</span></button>`).join("")}`);
    $$("#msheetIn [data-pp]").forEach(b => b.onclick = () => { A().closeSheet(); cb(b.dataset.pp); });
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
      <button class="card" id="nOrig" style="text-align:left;color:#fff"><h4>オリジナル球団で始める ›</h4><div class="note2">自分の球団を作り（パ・リーグ）、CPUのオリジナル球団（セ・リーグ）と一緒に14球団でリーグ戦。最初の選手はドラフト（実在選手は1球団3人まで・作った選手は自由）</div></button>
      <div class="card"><h4>実在球団で始める</h4><div class="note2">セ・パ12球団から1つ選ぶ（12球団でリーグ戦）</div>${grp("パ")}${grp("セ")}</div>
      <div class="card"><div class="row"><span>試合数</span><span class="v">同リーグ各3試合＋交流戦各1試合（21試合）</span></div>
        <h4>セーブ先</h4><div class="mseg" id="nSlot">${[1, 2, 3].map(i => `<button data-v="${i}" class="${np.slot === i ? "sel" : ""}">セーブ${i}${sl[i - 1] ? "（上書き）" : ""}</button>`).join("")}</div>
        <h4>難しさ</h4><div class="mseg" id="nLv">${[1, 2, 3, 4, 5].map(v => `<button data-v="${v}" class="${np.level === v ? "sel" : ""}">${v}</button>`).join("")}</div></div>
      <button class="mbtn" id="nGo" ${np.team ? "" : "disabled style='opacity:.5'"}>${np.team ? esc(T(np.team).short) + "で始める" : "球団を選んでください"}</button>`;
    $("#nBack").onclick = () => { click(); A().home(); };
    $("#nOrig").onclick = () => { click(); PennantX.newOriginal(); };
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
    const prev = S; S = s; let rank = 0, played = 0, tot = 0, vs = "", t, r;
    try {
      t = T(s.my); r = s.rec[s.my];
      rank = standings(t.league).findIndex(x => x.k === s.my) + 1;
      tot = s.days.filter(x => x.games.some(y => y.h === s.my || y.a === s.my)).length;
      played = s.days.slice(0, s.di).filter(x => x.games.some(y => y.h === s.my || y.a === s.my)).length;
      const d = s.days[s.di], g = d && d.games.find(y => y.h === s.my || y.a === s.my); if (g) vs = T(g.h === s.my ? g.a : g.h).short;
    } finally { S = prev; }
    const phaseTxt = s.phase === "post" ? "ポストシーズン" : s.phase === "off" ? "オフシーズン" : s.phase === "draft0" ? "開始時ドラフト" : "";
    return `<div class="row"><span class="pill">つづきから</span><span style="font-size:12px;color:#d7e6ff">セーブ${slot}</span></div>
      <div class="t">ペナントレース</div><div class="s">${esc(t.name)}　${s.year}年シーズン　第${Math.min(played + 1, tot)}戦 / ${tot}</div>
      <div class="chips"><span>${rank}位</span><span>${r.w}勝${r.l}敗${r.t ? r.t + "分" : ""}</span>${phaseTxt ? `<span>${phaseTxt}</span>` : vs ? `<span>次：vs ${esc(vs)}</span>` : ""}</div>`;
  }
  function slotLabel(s) { const prev = S; S = s; try { const d = s.days[Math.min(s.di, s.days.length - 1)]; return `${T(s.my).short}・${s.year}年 ${s.phase === "season" ? parseD(d.date).getMonth() + 1 + "月" : s.phase === "post" ? "ポストシーズン" : s.phase === "draft0" ? "開始時ドラフト" : "オフ"}`; } finally { S = prev; } }

  window.PennantCore = {
    get S() { return S; }, set S(v) { S = v; }, set SLOT(v) { SLOT = v; }, get PL() { return PL; },
    P, setP, T, TB, BASE, rosterIds, isFarm, gameTeam, autoFarm, buildSchedule, buildPL, save, standings, teamOf, render, ensureScreen, springCamp, playerDetail, pickPlayer,
    esc, label, parseD, ymd, click, gi, simGame, avg, era, f3, POSN, logo, busy, A, parkOf, reward, giveXp, applyFatigue, setTab: t => { tab = t; }, store,
  };
  // 作った選手を、セーブの自分の球団に入れる
  function addCreated(slot, cp) {
    const prev = S, prevSlot = SLOT;
    if (!load(slot)) return "セーブが見つかりません";
    let msg;
    const r = S.rost[S.my];
    if (r.ids.length >= 40) msg = "保有が40人なので入れられません（自由契約で空きを作ってください）";
    else {
      const id = "c-" + cp.cid + "-" + S.year;
      if (r.ids.includes(id)) msg = "もう入っています";
      else { S.extra = S.extra || {}; S.extra[id] = Object.assign({}, cp, { id }); PL[id] = S.extra[id]; r.ids.push(id); r.ni.push(id); save(); msg = `${cp.name}を${T(S.my).short}の2軍に入れました`; }
    }
    if (prev && prev !== S) { S = prev; SLOT = prevSlot; buildPL(); }
    return msg;
  }
  // 1試合用：セーブの自分の球団（1軍）
  function teamFromSlot(slot) {
    const s = store.get("b9.slot" + slot, null); if (!s) return null;
    const prev = S; S = s;
    try {
      const t = T(s.my), ids = s.rost[s.my].ids.filter(id => !s.rost[s.my].ni.includes(id));
      const pl = id => Object.assign({}, BASE[id] || (s.extra || {})[id], (s.pmods || {})[id] || {});
      return { key: t.key === "orig_me" ? "orig_me" : t.key, name: t.name, short: t.short, color: t.color, color2: t.color2, league: t.league, uniform: t.uniform, park: t.park || Parks.ofTeam(t.key), players: ids.map(pl).filter(p => p && p.id) };
    } finally { S = prev; }
  }
  window.Pennant = { addCreated, teamFromSlot, newPennant, open, heroHTML, slotLabel, _state: () => S, _playDay: playDay, _postDay: postDay, _allStar: allStarGame, _PL: () => PL };
})();
