/* ペナント（続き）：オフシーズン（引退・自由契約・新人ドラフト・CPU球団の補充・加齢）、オープン戦、
   トレード、スカウト、潜在力、オリジナル球団と開始時ドラフト。中身は PennantCore を通して pennant.js と共有する。 */
(function () {
  "use strict";
  const C = window.PennantCore, E = window.Engine;
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  const esc = C.esc, click = C.click;
  const S = () => C.S, P = id => C.P(id), T = k => C.T(k);
  const ROSTER_MAX = 40, ICHI = 28;
  const rnd = Math.random;
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = a => a[Math.floor(rnd() * a.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const RANKS = [[90, "S"], [80, "A"], [70, "B"], [60, "C"], [50, "D"], [40, "E"], [20, "F"], [0, "G"]];
  const rankOf = v => RANKS.find(r => v >= r[0])[1];
  const rkm = v => `<span class="rkm rk${rankOf(v)}">${rankOf(v)}</span>`;
  const hash = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };

  // ================= 潜在力（★1〜5） =================
  // 実在選手は年齢と能力から自動で決める（若くて能力が高いほど高い）。新人は生まれたときに決まる
  function potOf(id) {
    const s = S(); if (!s) return 0;
    s.pot = s.pot || {};
    if (s.pot[id] == null) { const p = P(id); if (!p) return 0; const base = p.age <= 22 ? 3.4 : p.age <= 25 ? 3 : p.age <= 29 ? 2.6 : 2.2; s.pot[id] = clamp(Math.round(base + (p.ovr - 55) / 18 + (hash(id) - 0.5) * 1.6), 1, 5); }
    return s.pot[id];
  }
  const POT_MUL = [1, 0.7, 0.85, 1.0, 1.2, 1.5];

  // ================= スカウト（見えるかどうか） =================
  function scoutState() { const s = S(); if (!s.scout || s.scout.year !== s.year) s.scout = { year: s.year, ids: [], teams: [] }; return s.scout; }
  function visible(id) {
    const s = S(); if (!s) return true;
    if (C.rosterIds(s.my).includes(id)) return true;
    const sc = scoutState();
    return sc.ids.includes(id) || sc.teams.includes(C.teamOf(id));
  }

  // ================= 架空の選手（新人・2軍の若手） =================
  const SUR = ["佐藤", "鈴木", "高橋", "田中", "伊藤", "渡辺", "山本", "中村", "小林", "加藤", "吉田", "山田", "佐々木", "山口", "松本", "井上", "木村", "林", "斎藤", "清水", "山崎", "森", "池田", "橋本", "阿部", "石川", "山下", "中島", "石井", "小川", "前田", "岡田", "長谷川", "藤田", "後藤", "近藤", "村上", "遠藤", "青木", "坂本", "斉藤", "福田", "太田", "西村", "藤井", "金子", "岡本", "藤原", "中野", "三浦", "原田", "松田", "竹内", "中山", "和田", "石田", "上田", "森田", "小島", "柴田", "原", "宮崎", "酒井", "工藤", "横山", "宮本", "内田", "高木", "安藤", "島田"];
  const GIV = ["翔太", "大輝", "拓海", "蓮", "陽斗", "悠真", "颯太", "大和", "湊", "陸", "海斗", "健太", "優斗", "翼", "直樹", "竜也", "和也", "雄大", "隼人", "康介", "大地", "誠", "亮", "駿", "航", "樹", "涼", "智也", "晴人", "蒼", "瑛太", "陽向", "壮真", "朝陽", "大翔", "悠人", "一真", "健斗", "龍之介", "光", "慎吾", "達也", "啓太", "裕貴", "勇気", "拓真", "将太", "雅人", "友哉", "春樹"];
  let seq = 0;
  function newId(tag) { const s = S(); s.idSeq = (s.idSeq || 0) + 1; return `${tag}-${s.year}-${s.idSeq}-${(seq++).toString(36)}`; }
  // kind：hs 高校生（18歳）／col 大学生（22歳）／ind 社会人（24〜26歳）／young 2軍の若手
  function genPlayer(kind, type, target) {
    const age = kind === "hs" ? 18 : kind === "col" ? 22 : kind === "ind" ? ri(24, 26) : ri(19, 23);
    const id = newId(kind === "young" ? "y" : "d");
    const name = pick(SUR) + " " + pick(GIV);
    const th = rnd() < 0.28 ? "左" : "右";
    const v = () => clamp(Math.round(target + (rnd() - 0.5) * 24), 5, 80);
    let p;
    if (type === "pitcher") {
      const role = rnd() < 0.45 ? "先発" : "中継ぎ";
      const names = Growth.PITCH_NAMES.filter(n => E.PITCH_TYPES[n]);
      const np = ri(1, 3), pitches = [];
      while (pitches.length < np) { const n = pick(names); if (!pitches.some(x => x.name === n)) pitches.push({ name: n, brk: clamp(Math.round(1 + target / 22 + (rnd() - 0.5) * 2), 1, 5) }); }
      p = { id, name, no: String(ri(40, 99)), age, throws: th, bats: rnd() < 0.3 ? "左" : th, type, role, velo: clamp(Math.round(132 + target * 0.3 + (rnd() - 0.5) * 8), 125, 158), control: v(), stamina: role === "先発" ? v() + 8 : v() - 5, pitches, field: v(), rec: ri(45, 70), stats: {} };
    } else {
      const pos = pick(["C", "C", "1B", "2B", "3B", "SS", "SS", "OF", "OF", "OF", "OF"]);
      p = { id, name, no: String(ri(40, 99)), age, throws: th, bats: rnd() < 0.35 ? "左" : rnd() < 0.05 ? "両" : th, type, pos, subPos: [], meet: v(), power: v(), speed: v(), arm: v(), field: v(), catch: v(), throw: v(), rec: ri(45, 70), stats: {} };
      p.traj = p.power >= 80 ? 4 : p.power >= 65 ? 3 : p.power >= 45 ? 2 : 1;
      p.apt = { C: 10, "1B": 25, "2B": 15, "3B": 20, SS: 10, OF: 25 }; p.apt[pos] = p.field;
    }
    p.ovr = Growth.ovr(p); p.grade = Growth.GRADES[Growth.gradeIdx(p.ovr)];
    p.height = ri(170, 190); p.weight = ri(68, 95); p.en = ""; p.form = { bat: "kick", pitch: type === "pitcher" ? "over" : null, src: "既定" };
    p.fictional = kind;
    const s = S(); s.extra = s.extra || {}; s.extra[id] = p; C.PL[id] = p;
    // 潜在力：★1：15%／★2：30%／★3：35%／★4：15%／★5：5%（2軍の若手は★1〜3）
    const r = rnd(); s.pot = s.pot || {}; s.pot[id] = kind === "young" ? (r < 0.4 ? 1 : r < 0.8 ? 2 : 3) : r < 0.15 ? 1 : r < 0.45 ? 2 : r < 0.8 ? 3 : r < 0.95 ? 4 : 5;
    return p;
  }

  // ================= 選手の価値（トレード・CPUの判断） =================
  function value(id) {
    const p = P(id); if (!p) return 0;
    const ageF = p.age <= 24 ? 1.2 : p.age <= 28 ? 1.05 : p.age <= 31 ? 0.9 : p.age <= 34 ? 0.7 : 0.45;
    return Math.pow(Math.max(5, p.ovr) / 50, 2.2) * 100 * ageF * (0.85 + potOf(id) * 0.06);
  }
  // CPUの見立て（難しさが低いほど見る目が甘い）
  function cpuView(id) { const lv = S().level || 3; return value(id) * (1 + (hash(id + S().year) - 0.5) * (6 - lv) * 0.12); }

  // ================= オフシーズン =================
  // 流れ：引退 → 自由契約 → 新人ドラフト → CPU球団の補充 → 加齢・能力変動 → 次の年（キャンプ・オープン戦）
  function startOff() {
    const s = S();
    if (s.phase !== "off") return;
    // 引退
    const ret = [];
    for (const k in s.rost) {
      for (const id of s.rost[k].ids.slice()) {
        const p = P(id); if (!p || p.age < 35) continue;
        const forced = clamp(40 + Math.floor((p.ovr - 40) / 10), 40, 45);
        let pr = p.age >= forced ? 1 : [0.12, 0.18, 0.26, 0.36, 0.5][Math.min(4, p.age - 35)] * (p.ovr < 50 ? 1.7 : p.ovr < 60 ? 1 : 0.45);
        if (rnd() < pr) { ret.push({ id, k }); removeFrom(k, id); }
      }
    }
    s.retired = ret.map(r => ({ name: P(r.id).name, k: r.k, age: P(r.id).age }));
    const mine = ret.filter(r => r.k === s.my);
    s.news.unshift(`引退：${ret.length}人${mine.length ? "（" + mine.map(r => P(r.id).name).join("・") + "）" : ""}`);
    // CPU球団は自由契約で空きを作る（ドラフト5人分）
    s.fa = s.fa || [];
    for (const k in s.rost) if (k !== s.my) {
      while (s.rost[k].ids.length > ROSTER_MAX - 5) { const w = s.rost[k].ids.slice().sort((a, b) => cpuView(a) - cpuView(b))[0]; removeFrom(k, w); s.fa.push(w); }
    }
    s.phase = "release";
    C.save(); C.render();
  }
  function removeFrom(k, id) { const r = S().rost[k]; r.ids = r.ids.filter(x => x !== id); r.ni = r.ni.filter(x => x !== id); if (S().order) S().order = S().order.filter(o => o.id !== id).length === 9 ? S().order : null; }
  function addTo(k, id, farm) { const r = S().rost[k]; if (!r.ids.includes(id)) r.ids.push(id); if (farm && !r.ni.includes(id)) r.ni.push(id); }

  // ---- 新人ドラフト：候補50人（スカウトで5人ずつ増やせる）。毎巡すべての球団が入札し、重なったら抽選、外れたらその巡で再入札 ----
  function makeDraft() {
    const s = S();
    const cands = [];
    const n = 50 + (s.extraCands || 0) * 5;
    for (let i = 0; i < n; i++) {
      const r = rnd(), kind = r < 0.4 ? "hs" : r < 0.75 ? "col" : "ind";
      const target = kind === "hs" ? ri(22, 42) : kind === "col" ? ri(30, 52) : ri(38, 58);
      cands.push(genPlayer(kind, rnd() < 0.47 ? "pitcher" : "batter", target).id);
    }
    // 作った選手（選手一覧の「ドラフト候補に混ぜる」）
    for (const cp of createdForDraft()) { const q = Object.assign({}, cp, { id: newId("c"), created: true }); s.extra[q.id] = q; C.PL[q.id] = q; cands.push(q.id); }
    s.extraCands = 0;
    s.draft = { cands, round: 1, picks: {}, log: [], done: false, myPass: false };
    Object.keys(s.rost).forEach(k => { s.draft.picks[k] = []; });
  }
  function createdForDraft() { try { const L = JSON.parse(localStorage.getItem("b9.created") || "[]"); return L.filter(p => p.inDraft && !(S().usedCreated || []).includes(p.cid)); } catch (e) { return []; } }
  const kindName = p => ({ hs: "高校生", col: "大学生", ind: "社会人" }[p.fictional] || (p.created ? "作った選手" : ""));
  function roomOf(k) { const d = S().draft; return ROSTER_MAX - S().rost[k].ids.length - (d && d.picks[k] ? d.picks[k].length : 0); }
  function wantsPick(k) { const d = S().draft; return d.picks[k].length < 5 && roomOf(k) > 0 && !(k === S().my && d.myPass); }
  // CPUの入札：足りない種類を優先しつつ、見立ての良い候補
  function cpuBid(k, avail) {
    const ids = S().rost[k].ids.map(P);
    const nP = ids.filter(p => p.type === "pitcher").length;
    const needP = nP < 15, needB = ids.length - nP < 18;
    let best = null, bv = -1;
    for (const id of avail) { const p = P(id); let v = cpuView(id) * (0.8 + potOf(id) * 0.08); if (needP && p.type === "pitcher") v *= 1.2; if (needB && p.type === "batter") v *= 1.2; if (v > bv) { bv = v; best = id; } }
    return best;
  }
  // 1巡を解決する（自分の入札 myBid。外れたら null を返して、もう一度選ばせる）
  function resolveRound(myBid) {
    const s = S(), d = s.draft;
    let avail = d.cands.filter(id => !Object.values(d.picks).some(a => a.includes(id)));
    let bidders = Object.keys(s.rost).filter(wantsPick);
    const bids = {};
    for (const k of bidders) bids[k] = k === s.my ? myBid : cpuBid(k, avail);
    const lost = [];
    let guard = 0;
    while (Object.keys(bids).length && guard++ < 30) {
      const by = {};
      for (const [k, id] of Object.entries(bids)) if (id) (by[id] = by[id] || []).push(k);
      for (const k in bids) if (!bids[k]) delete bids[k];
      const rebid = [];
      for (const [id, ks] of Object.entries(by)) {
        const win = ks.length > 1 ? pick(ks) : ks[0];
        d.picks[win].push(id);
        if (ks.length > 1) d.log.push(`${d.round}巡：${P(id).name}に${ks.length}球団が重複 → ${T(win).short}が抽選で獲得`);
        if (win === s.my) d.log.push(`${d.round}巡：あなたは${P(id).name}（${kindName(P(id))}）を獲得`);
        for (const k of ks) if (k !== win) { rebid.push(k); if (k === s.my) lost.push(id); }
      }
      for (const k in bids) delete bids[k];
      avail = d.cands.filter(id => !Object.values(d.picks).some(a => a.includes(id)));
      for (const k of rebid) { if (k === s.my) return { myLost: lost[0], pending: rebid.filter(x => x !== s.my) }; bids[k] = cpuBid(k, avail); }
    }
    d.round++;
    if (d.round > 5 || !Object.keys(s.rost).some(wantsPick)) finishDraft();
    return { ok: true };
  }
  // 自分が外れたあと、ほかの外れ球団と一緒に再入札
  function resolveRebid(myBid, pendingKs) {
    const s = S(), d = s.draft;
    const bids = { [s.my]: myBid };
    let avail = d.cands.filter(id => !Object.values(d.picks).some(a => a.includes(id)));
    for (const k of pendingKs) bids[k] = cpuBid(k, avail.filter(x => x !== myBid) .concat([]));
    // 同じ流れで解決（自分も含めて）
    const save = d.round;
    const by = {};
    for (const [k, id] of Object.entries(bids)) if (id) (by[id] = by[id] || []).push(k);
    const rebid = [];
    for (const [id, ks] of Object.entries(by)) {
      const win = ks.length > 1 ? pick(ks) : ks[0];
      d.picks[win].push(id);
      if (ks.length > 1) d.log.push(`${save}巡（再入札）：${P(id).name}に${ks.length}球団が重複 → ${T(win).short}が抽選で獲得`);
      if (win === s.my) d.log.push(`${save}巡：あなたは${P(id).name}（${kindName(P(id))}）を獲得`);
      for (const k of ks) if (k !== win) rebid.push(k);
    }
    if (rebid.includes(s.my)) return { myLost: myBid, pending: rebid.filter(x => x !== s.my) };
    // CPUだけの再入札は自動で
    let left = rebid;
    while (left.length) { avail = d.cands.filter(id => !Object.values(d.picks).some(a => a.includes(id))); const k = left.shift(); const id = cpuBid(k, avail); if (id) d.picks[k].push(id); }
    d.round++;
    if (d.round > 5 || !Object.keys(s.rost).some(wantsPick)) finishDraft();
    return { ok: true };
  }
  function finishDraft() {
    const s = S(), d = s.draft;
    d.done = true;
    for (const [k, ids] of Object.entries(d.picks)) for (const id of ids) addTo(k, id, true);
    // 指名されなかった候補は消す（作った選手は選手一覧に残っている）
    const taken = new Set(Object.values(d.picks).flat());
    for (const id of d.cands) if (!taken.has(id)) { delete s.extra[id]; delete s.pot[id]; }
    s.usedCreated = (s.usedCreated || []).concat(d.cands.filter(id => taken.has(id) && P(id).created).map(id => P(id).cid));
    const mine = d.picks[s.my].map(id => P(id).name);
    s.news.unshift(`新人ドラフト：${mine.length ? mine.join("・") + "を獲得" : "指名なし"}`);
    cpuFill();
    yearEnd();
  }
  // CPU球団の補充：36人に足りない球団は、自由契約の選手か架空の若手で埋める（投手13人・捕手2人以上）
  function cpuFill() {
    const s = S();
    for (const k in s.rost) {
      if (k === s.my) continue;
      const need = () => { const ps = s.rost[k].ids.map(P); return { n: ps.length, p: ps.filter(x => x.type === "pitcher").length, c: ps.filter(x => x.type === "batter" && x.pos === "C").length }; };
      let g = 0;
      while (need().n < 36 && g++ < 20) {
        const nd = need(), wantP = nd.p < 13, wantC = nd.c < 2;
        const fa = (s.fa || []).filter(id => P(id) && (wantP ? P(id).type === "pitcher" : wantC ? P(id).pos === "C" : true)).sort((a, b) => cpuView(b) - cpuView(a))[0];
        if (fa && P(fa).age < 38) { s.fa = s.fa.filter(x => x !== fa); addTo(k, fa); s.news.unshift(`${T(k).short}が${P(fa).name}を獲得（自由契約から）`); }
        else { const q = genPlayer("young", wantP ? "pitcher" : "batter", ri(28, 42)); if (wantC && q.type === "batter") { q.pos = "C"; q.apt.C = q.field; } addTo(k, q.id, true); }
      }
      s.rost[k].ni = C.autoFarm(s.rost[k].ids);
    }
  }
  // 年をまたぐ：加齢と能力の変動（潜在力の倍率）、次の年の日程、春季キャンプ、オープン戦
  function yearEnd() {
    const s = S();
    for (const k in s.rost) for (const id of s.rost[k].ids) { const p = P(id); if (!p) continue; C.setP(Growth.yearChange(p, rnd, POT_MUL[potOf(id)])); }
    s.history = s.history || [];
    s.history.push({ year: s.year, champ: s.post && s.post.jsWinner, rec: s.rec[s.my], rank: C.standings(T(s.my).league).findIndex(r => r.k === s.my) + 1, titles: s.titles });
    s.year++;
    s.rec = {}; Object.keys(s.rost).forEach(k => { s.rec[k] = { w: 0, l: 0, t: 0, rs: 0, ra: 0 }; });
    s.bat = {}; s.pit = {}; s.fat = {}; s.inj = {}; s.injInfo = {}; s.recent = {}; s.cond = {};
    s.days = C.buildSchedule(s.year, s.leagues["パ"], s.leagues["セ"]);
    s.di = 0; s.post = null; s.allstar = null; s.titles = null; s.susp = null; s.goals = null; s.draft = null; s.fa = (s.fa || []).filter(id => P(id) && P(id).age < 38).slice(-60);
    // 自分の1軍は28人まで（あふれた分は2軍へ）
    const r = s.rost[s.my]; const up = r.ids.filter(id => !r.ni.includes(id));
    if (up.length > ICHI) up.sort((a, b) => P(a).ovr - P(b).ovr).slice(0, up.length - ICHI).forEach(id => r.ni.push(id));
    s.order = null; s.sp = null;
    s.news.unshift(`${s.year}年シーズンへ。年齢を重ねて能力が変わりました`);
    C.springCamp();
    s.phase = "open"; s.openLeft = 2;
    C.save(); C.setTab("top"); C.render();
  }

  // ================= オープン戦（2試合、成績に残らない） =================
  function openGame(userG) {
    const s = S();
    const lg = T(s.my).league, opp = s.leagues[lg === "パ" ? "セ" : "パ"][(2 - s.openLeft + s.year) % s.leagues[lg === "パ" ? "セ" : "パ"].length];
    let G = userG;
    if (!G) { G = C.simGame({ h: s.my, a: opp }, { day: true, date: `${s.year}-03-14` }); }
    const me = G.side[0].team.key === s.my ? G.side[0] : G.side[1], op = me === G.side[0] ? G.side[1] : G.side[0];
    s.news.unshift(`オープン戦 vs ${T(op.team.key).short} ${me.runs}-${op.runs}`);
    s.openLeft--;
    if (s.openLeft <= 0) { s.phase = "season"; s.news.unshift(`${s.year}年のレギュラーシーズン開幕！`); }
    C.save(); C.render();
  }
  function openOpponent() { const s = S(), lg = T(s.my).league, other = s.leagues[lg === "パ" ? "セ" : "パ"]; return other[(2 - s.openLeft + s.year) % other.length]; }

  // ================= トップ画面のカード =================
  function topCard() {
    const s = S();
    if (s.phase === "release") {
      const r = s.rost[s.my], room = ROSTER_MAX - r.ids.length;
      const ret = (s.retired || []).filter(x => x.k === s.my);
      return `<div class="card"><h4>オフシーズン：自由契約</h4>
        <div class="note2">引退：${ret.length ? ret.map(x => esc(x.name) + "（" + x.age + "歳）").join("・") : "なし"}（全体で${(s.retired || []).length}人）</div>
        <div class="row"><span>保有</span><b>${r.ids.length} / ${ROSTER_MAX}人</b></div>
        <div class="note2">新人ドラフトでは最大5人まで指名できます（空きは今${room}人）。空きを作るなら、下の一覧から自由契約にしてください</div>
        <button class="mbtn" id="oDraft">新人ドラフトへ</button></div>
        <div class="card"><h4>自由契約にする</h4>${r.ids.slice().sort((a, b) => value(a) - value(b)).map(id => { const p = P(id); return `<div class="lrow"><button class="nm linkp" data-pd="${id}">${esc(p.name)}<small style="display:block;font-size:11px;color:rgba(255,255,255,.6)">${p.age}歳・${p.type === "pitcher" ? esc(p.role) : esc(C.POSN[p.pos] || p.pos)}・総合${p.ovr}</small></button><button class="mv" data-rel="${id}">自由契約</button></div>`; }).join("")}</div>`;
    }
    if (s.phase === "draft") {
      const d = s.draft, mine = d.picks[s.my], room = roomOf(s.my);
      const taken = new Set(Object.values(d.picks).flat());
      const avail = d.cands.filter(id => !taken.has(id)).sort((a, b) => (visible(b) ? P(b).ovr : 0) - (visible(a) ? P(a).ovr : 0));
      const can = wantsPick(s.my);
      const row = id => { const p = P(id), vis = visible(id); const ab = p.type === "pitcher" ? `球速${vis ? p.velo : rkm(clamp((p.velo - 120) * 2.5, 0, 100))} 制${vis ? p.control : rkm(p.control)} ス${vis ? p.stamina : rkm(p.stamina)}` : `ミ${vis ? p.meet : rkm(p.meet)} パ${vis ? p.power : rkm(p.power)} 走${vis ? p.speed : rkm(p.speed)} 守${vis ? p.field : rkm(p.field)}`;
        return `<button class="lrow" data-dc="${id}" ${can ? "" : "disabled"}><span class="nm">${esc(p.name)}<small style="display:block;font-size:11px;color:rgba(255,255,255,.6)">${kindName(p)} ${p.age}歳 ${p.type === "pitcher" ? esc(p.role) : esc(C.POSN[p.pos] || p.pos)} ${p.throws}投${p.bats}打${vis ? "・総合" + p.ovr + "・" + "★".repeat(potOf(id)) : ""}</small></span><span class="v">${ab}</span></button>`; };
      return `<div class="card"><h4>新人ドラフト　第${Math.min(5, d.round)}巡${d.myLost ? "（再入札）" : ""}</h4>
        <div class="note2">毎巡すべての球団が入札し、重なったら抽選。外れたらその巡で選び直します。候補はランクだけ見え、スカウトすると数値と潜在力が分かります</div>
        <div class="row"><span>あなたの指名</span><span class="v">${mine.map(id => esc(P(id).name)).join("・") || "まだなし"}（${mine.length}/5・空き${room}）</span></div>
        ${d.myLost ? `<div class="note2" style="color:#ffd54f">${esc(P(d.myLost).name)}は抽選で外れました。もう一度選んでください</div>` : ""}
        ${can ? `<div class="grid2"><button class="mbtn sub" id="oAuto">おまかせで指名</button><button class="mbtn sub" id="oPass">指名を終える</button></div>` : `<button class="mbtn" id="oNext">ドラフトを進める</button>`}
        ${d.log.slice(-6).reverse().map(l => `<div class="note2">${esc(l)}</div>`).join("")}</div>
        <div class="card"><h4>候補 ${avail.length}人</h4>${avail.map(row).join("")}</div>`;
    }
    if (s.phase === "open") {
      const opp = openOpponent();
      return `<div class="card"><h4>オープン戦（あと${s.openLeft}試合・成績に残らない）</h4>
        <div class="vs"><div class="tpick me">${C.logo(s.my)}<b>${esc(T(s.my).short)}</b></div><span class="vsT">VS</span><div class="tpick">${C.logo(opp)}<b>${esc(T(opp).short)}</b></div></div>
        <button class="mbtn" id="oPlay">試合をする</button><div class="grid2"><button class="mbtn sub" id="oSim">結果だけ見る</button><button class="mbtn sub" id="oSkip">開幕へ進む</button></div></div>`;
    }
    if (s.phase === "draft0") return initialDraftCard();
    return null;
  }
  function bindTop() {
    const s = S();
    $$("#pBody [data-pd]").forEach(b => b.onclick = () => C.playerDetail(b.dataset.pd));
    $$("#pBody [data-rel]").forEach(b => b.onclick = () => { const id = b.dataset.rel; if (!confirm(`${P(id).name}を自由契約にしますか？`)) return; removeFrom(s.my, id); s.fa = (s.fa || []).concat([id]); C.save(); C.render(); });
    if ($("#oDraft")) $("#oDraft").onclick = () => { click(); makeDraft(); s.phase = "draft"; C.save(); C.render(); };
    $$("#pBody [data-dc]").forEach(b => b.onclick = () => { const id = b.dataset.dc; if (!confirm(`${P(id).name}を${s.draft.round}巡目で指名しますか？`)) return; myBid(id); });
    if ($("#oAuto")) $("#oAuto").onclick = () => { const d = s.draft, taken = new Set(Object.values(d.picks).flat()); myBid(cpuBid(s.my, d.cands.filter(id => !taken.has(id)))); };
    if ($("#oPass")) $("#oPass").onclick = () => { s.draft.myPass = true; s.draft.myLost = null; runCpuRounds(); };
    if ($("#oNext")) $("#oNext").onclick = () => runCpuRounds();
    if ($("#oPlay")) $("#oPlay").onclick = () => { click(); playOpen(); };
    if ($("#oSim")) $("#oSim").onclick = () => { click(); openGame(null); };
    if ($("#oSkip")) $("#oSkip").onclick = () => { click(); s.openLeft = 0; s.phase = "season"; s.news.unshift(`${s.year}年のレギュラーシーズン開幕！`); C.save(); C.render(); };
    if (s.phase === "draft0") bindInitialDraft();
  }
  function myBid(id) {
    const s = S(), d = s.draft;
    const r = d.myLost ? resolveRebid(id, d.pendingKs || []) : resolveRound(id);
    d.myLost = r.myLost || null; d.pendingKs = r.pending || null;
    C.save(); C.render();
  }
  function runCpuRounds() {
    const s = S(), d = s.draft;
    let g = 0;
    while (!d.done && g++ < 10) { if (wantsPick(s.my)) break; resolveRound(null); }
    C.save(); C.render();
  }
  function playOpen() {
    const s = S(), opp = openOpponent();
    const home = C.gameTeam(s.my), away = C.gameTeam(opp);
    const park = Parks.forGame(C.parkOf(s.my), { isDay: true, month: 3 });
    let doneG = null;
    GameUI.startGame({ away, home, userSide: 1, park, isDay: true, innings: 9, label: "オープン戦", level: s.level,
      onEnd: G => { doneG = G; }, onLeave: () => { C.ensureScreen(); GameUI.show("pen"); if (doneG) openGame(doneG); else C.render(); }, doneLabel: "ペナントへ" });
  }

  // ================= トレード（期限は7月末。オフシーズンとオープン戦の間もできる） =================
  function tradeOpen() { const s = S(); if (s.phase === "off" || s.phase === "open" || s.phase === "release") return true; if (s.phase !== "season") return false; const d = s.days[s.di]; return !d || d.date <= `${s.year}-07-31`; }
  // 相手が受けるか：渡す価値の合計が、もらう価値の合計×（1＋難しさの分）以上なら受ける
  function tradeEval(k, give, get) {
    const s = S(), lv = s.level || 3;
    const vg = give.reduce((a, id) => a + cpuView(id), 0), vt = get.reduce((a, id) => a + cpuView(id), 0);
    const need = vt * (1 + (lv - 1) * 0.06);
    const after = id => s.rost[id].ids.length;
    const theirN = after(k) - get.length + give.length, myN = after(s.my) - give.length + get.length;
    const theirP = s.rost[k].ids.filter(id => !get.includes(id)).concat(give).map(P).filter(p => p.type === "pitcher").length;
    let why = "";
    if (!give.length || !get.length) why = "選手を選んでください";
    else if (theirN > ROSTER_MAX) why = `${T(k).short}の保有が${ROSTER_MAX}人を超えます`;
    else if (myN > ROSTER_MAX) why = `あなたの保有が${ROSTER_MAX}人を超えます`;
    else if (theirP < 10 || theirN - theirP < 14) why = `${T(k).short}の投手か野手が足りなくなります`;
    return { ok: !why && vg >= need, ratio: need ? vg / need : 0, why };
  }
  function doTrade(k, give, get, note) {
    const s = S();
    give.forEach(id => { removeFrom(s.my, id); addTo(k, id); });
    get.forEach(id => { removeFrom(k, id); addTo(s.my, id, s.rost[s.my].ids.length - s.rost[s.my].ni.length >= ICHI); });
    s.rost[k].ni = C.autoFarm(s.rost[k].ids);
    s.news.unshift(`トレード成立${note ? "（" + note + "）" : ""}：${give.map(id => P(id).name).join("・")} ⇔ ${get.map(id => P(id).name).join("・")}（${T(k).short}）`);
    s.order = null; s.sp = null;
    C.save();
  }
  let tr = { k: null, give: [], get: [] };
  function tradeUI() {
    const s = S();
    if (!tradeOpen()) return C.A().sheet(`<h3>トレード</h3><div class="note2">トレードの期限（7月31日）を過ぎました。オフシーズンにまたできます</div>`);
    const others = Object.keys(s.rost).filter(k => k !== s.my);
    if (!tr.k || !others.includes(tr.k)) tr = { k: others[0], give: [], get: [] };
    const ev = tradeEval(tr.k, tr.give, tr.get);
    const lst = (k, sel, attr) => s.rost[k].ids.slice().sort((a, b) => P(b).ovr - P(a).ovr).map(id => { const p = P(id), vis = visible(id); return `<button class="lrow" ${attr}="${id}" style="${sel.includes(id) ? "outline:2px solid #ffcc33" : ""}"><span class="nm">${esc(p.name)}<small style="display:block;font-size:11px;color:rgba(255,255,255,.6)">${p.age}歳 ${p.type === "pitcher" ? esc(p.role) : esc(C.POSN[p.pos] || p.pos)}</small></span><span class="v">${vis ? "総合" + p.ovr : esc(Growth.GRADES[Growth.gradeIdx(p.ovr)])}</span></button>`; }).join("");
    C.A().sheet(`<h3>トレード</h3>
      <div class="lg">相手の球団</div><select id="trK">${others.map(k => `<option value="${k}" ${k === tr.k ? "selected" : ""}>${esc(T(k).name)}</option>`).join("")}</select>
      <div class="row" style="font-size:14px"><span>出す：${tr.give.map(id => esc(P(id).name)).join("・") || "-"}</span></div>
      <div class="row" style="font-size:14px"><span>もらう：${tr.get.map(id => esc(P(id).name)).join("・") || "-"}</span></div>
      <div class="note2" style="color:${ev.ok ? "#7ee0a1" : "#ffd54f"}">${ev.why || (ev.ok ? "相手は受けてくれそうです" : ev.ratio > 0.85 ? "もう少しで受けてくれそうです" : "相手にとって損な内容です")}</div>
      <button class="close" id="trGo" ${ev.ok ? "" : "disabled style='opacity:.45'"}>申し込む</button>
      <div class="lg">${esc(T(tr.k).short)}の選手（もらう）</div>${lst(tr.k, tr.get, "data-tg")}
      <div class="lg">あなたの選手（出す）</div>${lst(s.my, tr.give, "data-tm")}`);
    $("#trK").onchange = e => { tr = { k: e.target.value, give: tr.give, get: [] }; tradeUI(); };
    $$("#msheetIn [data-tg]").forEach(b => b.onclick = () => { const id = b.dataset.tg; tr.get = tr.get.includes(id) ? tr.get.filter(x => x !== id) : tr.get.concat([id]); tradeUI(); });
    $$("#msheetIn [data-tm]").forEach(b => b.onclick = () => { const id = b.dataset.tm; tr.give = tr.give.includes(id) ? tr.give.filter(x => x !== id) : tr.give.concat([id]); tradeUI(); });
    $("#trGo").onclick = () => { if (!tradeEval(tr.k, tr.give, tr.get).ok) return; doTrade(tr.k, tr.give, tr.get); tr = { k: tr.k, give: [], get: [] }; C.A().closeSheet(); C.render(); };
  }
  // 毎日：CPUからの申し込み（ときどき）、CPU同士のトレード（まれ）
  function onDay() {
    const s = S();
    if (!tradeOpen()) { s.offer = null; return; }
    const cpu = Object.keys(s.rost).filter(k => k !== s.my);
    if (!s.offer && rnd() < 0.1) {
      const k = pick(cpu), want = pick(s.rost[s.my].ids.slice().sort((a, b) => value(b) - value(a)).slice(0, 20));
      const vw = value(want), cand = s.rost[k].ids.filter(id => P(id).type === P(want).type && value(id) > vw * 0.8 && value(id) < vw * 1.1);
      if (cand.length) { s.offer = { k, give: [want], get: [pick(cand)] }; s.news.unshift(`${T(k).short}からトレードの申し込みが届いています（補強の画面）`); }
    }
    if (rnd() < 0.04 && cpu.length >= 2) {
      const a = pick(cpu), b = pick(cpu.filter(x => x !== a));
      const x = pick(s.rost[a].ids), vx = value(x);
      const y = s.rost[b].ids.find(id => P(id).type === P(x).type && Math.abs(value(id) - vx) < vx * 0.1);
      if (y) { removeFrom(a, x); addTo(b, x); removeFrom(b, y); addTo(a, y); s.rost[a].ni = C.autoFarm(s.rost[a].ids); s.rost[b].ni = C.autoFarm(s.rost[b].ids); s.news.unshift(`トレード：${P(x).name}（${T(a).short}→${T(b).short}）⇔ ${P(y).name}`); }
    }
  }
  function offerHTML() {
    const s = S(), o = s.offer; if (!o) return "";
    if (!o.give.every(id => s.rost[s.my].ids.includes(id)) || !o.get.every(id => s.rost[o.k].ids.includes(id))) { s.offer = null; return ""; }
    return `<div class="card"><h4>トレードの申し込み（${esc(T(o.k).short)}から）</h4>
      <div class="row"><span>相手が欲しい</span><button class="linkp" data-pd="${o.give[0]}">${esc(P(o.give[0]).name)}</button></div>
      <div class="row"><span>代わりにくれる</span><button class="linkp" data-pd="${o.get[0]}">${esc(P(o.get[0]).name)}</button></div>
      <div class="grid2"><button class="mbtn sub" id="ofYes">受ける</button><button class="mbtn sub" id="ofNo">断る</button></div></div>`;
  }
  function bindOffer() {
    const s = S();
    if ($("#ofYes")) $("#ofYes").onclick = () => { const o = s.offer; s.offer = null; doTrade(o.k, o.give, o.get, "申し込みを受けて"); C.render(); };
    if ($("#ofNo")) $("#ofNo").onclick = () => { s.offer = null; C.save(); C.render(); };
  }

  // ================= スカウト（ショップで買う） =================
  function scoutPlayer() {
    const s = S();
    const ids = [];
    if (s.draft && !s.draft.done) { const taken = new Set(Object.values(s.draft.picks).flat()); s.draft.cands.filter(id => !taken.has(id)).forEach(id => ids.push(id)); }
    Object.keys(s.rost).filter(k => k !== s.my).forEach(k => s.rost[k].ids.forEach(id => ids.push(id)));
    const list = ids.filter(id => !visible(id)).sort((a, b) => P(b).ovr - P(a).ovr).slice(0, 150);
    C.A().sheet(`<h3>スカウトする選手（資金1,000）</h3>${list.map(id => `<button class="lrow" data-sc="${id}"><span class="nm">${esc(P(id).name)}</span><span class="v">${esc(T(C.teamOf(id)) ? T(C.teamOf(id)).short : "新人候補")} ${esc(Growth.GRADES[Growth.gradeIdx(P(id).ovr)])}</span></button>`).join("")}`);
    $$("#msheetIn [data-sc]").forEach(b => b.onclick = () => { if (s.team.funds < 1000) return; s.team.funds -= 1000; scoutState().ids.push(b.dataset.sc); C.save(); C.A().closeSheet(); C.playerDetail(b.dataset.sc); C.render(); });
  }
  function scoutTeam() {
    const s = S(), ks = Object.keys(s.rost).filter(k => k !== s.my && !scoutState().teams.includes(k));
    C.A().sheet(`<h3>スカウトする球団（資金15,000）</h3>${ks.map(k => `<button class="lrow" data-st="${k}"><span class="nm">${esc(T(k).name)}</span></button>`).join("")}`);
    $$("#msheetIn [data-st]").forEach(b => b.onclick = () => { if (s.team.funds < 15000) return; s.team.funds -= 15000; scoutState().teams.push(b.dataset.st); C.save(); C.A().closeSheet(); C.render(); });
  }
  function scoutAdd() {
    const s = S();
    if (s.draft && !s.draft.done) { if (s.draft.round > 1) return alert("ドラフトが始まったあとは増やせません"); for (let i = 0; i < 5; i++) { const r = rnd(), kind = r < 0.4 ? "hs" : r < 0.75 ? "col" : "ind"; s.draft.cands.push(genPlayer(kind, rnd() < 0.47 ? "pitcher" : "batter", ri(35, 58)).id); } }
    else s.extraCands = (s.extraCands || 0) + 1;
    s.team.funds -= 10000; C.save(); C.render();
  }

  // ================= オリジナル球団と開始時ドラフト =================
  const COLORS = ["#c62828", "#ad1457", "#6a1b9a", "#283593", "#1565c0", "#00838f", "#2e7d32", "#9e9d24", "#f9a825", "#ef6c00", "#4e342e", "#212121", "#546e7a", "#ffffff"];
  function uniformFor(c1, c2, chest) {
    const light = h => { const n = parseInt(h.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150; };
    const dark = light(c1) ? c2 : c1, acc = light(c1) ? c1 : c2;
    return {
      home: { body: "#f3f3f0", pants: "#f3f3f0", lines: dark, lines2: acc, text: dark, textEdge: acc, cap: dark, capBill: dark, under: dark, sock: dark, belt: dark, chest, chestNo: false },
      away: { body: dark, pants: "#8a8d93", lines: acc, text: light(acc) ? acc : "#ffffff", textEdge: "#ffffff", cap: dark, capBill: dark, under: dark, sock: dark, belt: dark, chest, chestNo: false },
    };
  }
  const CPU_ORIG = [["神戸シーガルズ", "神戸", "#00838f", "#ffffff", "SEAGULLS"], ["新潟アルバトロス", "新潟", "#283593", "#f9a825", "ALBATROSS"], ["静岡フジヤマズ", "静岡", "#2e7d32", "#ffffff", "FUJIYAMAS"], ["四国オーシャンズ", "四国", "#1565c0", "#ef6c00", "OCEANS"]];
  let no = { name: "", short: "", c1: "#c62828", c2: "#212121", chest: "", park: "o_retro", slot: 1, level: 3 };
  function newOriginal() {
    C.ensureScreen(); GameUI.show("pen");
    const sl = [1, 2, 3].map(i => C.store.get("b9.slot" + i, null));
    no.level = Settings.get().level;
    if (sl[no.slot - 1]) { const e = sl.findIndex(x => !x); if (e >= 0) no.slot = e + 1; }
    const sw = (id, cur) => `<div class="chips" id="${id}">${COLORS.map(c => `<button data-c="${c}" style="width:30px;height:30px;border-radius:50%;background:${c};border:${c === cur ? "3px solid #ffcc33" : "1px solid rgba(255,255,255,.4)"}"></button>`).join("")}</div>`;
    $("#pen").innerHTML = `
      <div class="hdr"><button class="back" id="nBack">‹</button><h2>オリジナル球団を作る</h2></div>
      <div class="card"><h4>球団名</h4><input id="oName" value="${esc(no.name)}" placeholder="例：東京ブレイブス" style="font-size:16px;padding:11px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.25);color:#fff">
        <h4>略称（2〜5文字）</h4><input id="oShort" value="${esc(no.short)}" maxlength="5" placeholder="例：東京" style="font-size:16px;padding:11px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.25);color:#fff">
        <h4>胸の文字（英字）</h4><input id="oChest" value="${esc(no.chest)}" maxlength="10" placeholder="例：BRAVES" style="font-size:16px;padding:11px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.25);color:#fff;text-transform:uppercase"></div>
      <div class="card"><h4>メインの色</h4>${sw("oC1", no.c1)}<h4>サブの色</h4>${sw("oC2", no.c2)}</div>
      <div class="card"><h4>本拠地（パ・リーグに入ります）</h4>
        <div class="mseg" id="oPark" style="flex-direction:column">${["o_retro", "o_sea", "o_high"].map(k => `<button data-v="${k}" class="${no.park === k ? "sel" : ""}" style="text-align:left;padding:10px">${esc(Parks.name(k))}<small style="display:block;font-weight:400">${esc(Parks.BY[k].theme)}</small></button>`).join("")}</div>
        <div class="note2">CPUのオリジナル球団（セ・リーグ）は、近未来かレンガのメジャー風の球場を使います</div></div>
      <div class="card"><h4>セーブ先</h4><div class="mseg" id="oSlot">${[1, 2, 3].map(i => `<button data-v="${i}" class="${no.slot === i ? "sel" : ""}">セーブ${i}${sl[i - 1] ? "（上書き）" : ""}</button>`).join("")}</div>
        <h4>難しさ</h4><div class="mseg" id="oLv">${[1, 2, 3, 4, 5].map(v => `<button data-v="${v}" class="${no.level === v ? "sel" : ""}">${v}</button>`).join("")}</div>
        <div class="note2">次の開始時ドラフトで、実在選手（1球団3人まで）と作った選手から28人を指名します。2軍は架空の若手12人が入ります。全14球団（各リーグ7球団）で25試合</div></div>
      <button class="mbtn" id="oGo">ドラフトへ進む</button>`;
    const keep = () => { no.name = $("#oName").value.trim(); no.short = $("#oShort").value.trim(); no.chest = $("#oChest").value.trim().toUpperCase(); };
    $("#nBack").onclick = () => { click(); C.A().home(); };
    $$("#oC1 [data-c]").forEach(b => b.onclick = () => { keep(); no.c1 = b.dataset.c; newOriginal(); });
    $$("#oC2 [data-c]").forEach(b => b.onclick = () => { keep(); no.c2 = b.dataset.c; newOriginal(); });
    $$("#oPark button").forEach(b => b.onclick = () => { keep(); no.park = b.dataset.v; newOriginal(); });
    $$("#oSlot button").forEach(b => b.onclick = () => { keep(); no.slot = Number(b.dataset.v); newOriginal(); });
    $$("#oLv button").forEach(b => b.onclick = () => { keep(); no.level = Number(b.dataset.v); Settings.set({ level: no.level }); newOriginal(); });
    $("#oGo").onclick = () => {
      keep();
      if (!no.name || !no.short) return alert("球団名と略称を入れてください");
      if (no.c1 === no.c2) return alert("メインとサブは違う色にしてください");
      if (sl[no.slot - 1] && !confirm(`セーブ${no.slot}を上書きします。よろしいですか？`)) return;
      createOriginal();
    };
  }
  function createOriginal() {
    const pa = TEAMS.filter(t => t.league === "パ").map(t => t.key).concat(["orig_me"]), se = TEAMS.filter(t => t.league === "セ").map(t => t.key).concat(["orig_cpu"]);
    const year = 2027, cp = pick(CPU_ORIG), cpPark = rnd() < 0.5 ? "o_future" : "o_brick";
    const me = { key: "orig_me", name: no.name, short: no.short, color: no.c1, color2: no.c2, league: "パ", park: no.park, orig: true, uniform: uniformFor(no.c1, no.c2, no.chest || "ORIGINAL") };
    const cpu = { key: "orig_cpu", name: cp[0], short: cp[1], color: cp[2], color2: cp[3], league: "セ", park: cpPark, orig: true, uniform: uniformFor(cp[2], cp[3], cp[4]) };
    const s = { v: 1, year, my: "orig_me", level: no.level, slot: no.slot, created: Date.now(), leagues: { "パ": pa, "セ": se }, otherTeams: { orig_me: me, orig_cpu: cpu },
      days: C.buildSchedule(year, pa, se), di: 0, rec: {}, bat: {}, pit: {}, fat: {}, rost: {}, pmods: {}, extra: {}, pot: {}, order: null, sp: null, news: [], phase: "draft0", log: [],
      xp: {}, focus: {}, autoUse: {}, grade: {}, team: { xp: 0, funds: 0 }, boost: { team: 0, p: {} }, daily: null, goals: null, allstar: null, post: null, titles: null };
    C.S = s; C.SLOT = no.slot;
    pa.concat(se).forEach(k => { s.rec[k] = { w: 0, l: 0, t: 0, rs: 0, ra: 0 }; });
    C.buildPL();
    TEAMS.forEach(t => { const ids = t.players.map(p => p.id); s.rost[t.key] = { ids, ni: C.autoFarm(ids) }; });
    s.rost.orig_me = { ids: [], ni: [] }; s.rost.orig_cpu = { ids: [], ni: [] };
    // 作った選手（選手一覧）も指名できる
    const created = (() => { try { return JSON.parse(localStorage.getItem("b9.created") || "[]"); } catch (e) { return []; } })();
    const cids = created.map(cp2 => { const q = Object.assign({}, cp2, { id: newId("c"), created: true }); s.extra[q.id] = q; C.PL[q.id] = q; return q.id; });
    s.d0 = { round: 1, picks: { orig_me: [], orig_cpu: [] }, created: cids, log: [], myLost: null, filter: "all" };
    s.news.unshift(`${year}年：${me.name}の監督に就任しました。開始時ドラフトで28人を集めます`);
    C.save(); C.setTab("top"); C.render();
  }
  // 開始時ドラフト：1巡目だけ入札（重なったら抽選）、2巡目からは毎巡あなたが先に指名。実在選手は1球団3人まで
  const D0_ROUNDS = 28;
  function d0Taken() { const d = S().d0; return new Set(d.picks.orig_me.concat(d.picks.orig_cpu)); }
  function d0Pool(forK) {
    const s = S(), d = s.d0, taken = d0Taken();
    const cnt = {}; d.picks[forK].forEach(id => { const k = (s.d0from || {})[id]; if (k) cnt[k] = (cnt[k] || 0) + 1; });
    const ids = [];
    TEAMS.forEach(t => { if ((cnt[t.key] || 0) >= 3) return; s.rost[t.key].ids.forEach(id => { if (!taken.has(id)) ids.push(id); }); });
    d.created.forEach(id => { if (!taken.has(id)) ids.push(id); });
    return ids;
  }
  function d0CpuPick() {
    const s = S(), d = s.d0, mine = d.picks.orig_cpu.map(P);
    const nP = mine.filter(p => p.type === "pitcher").length, nB = mine.length - nP;
    const nSP = mine.filter(p => p.role === "先発").length, nC = mine.filter(p => p.pos === "C").length;
    const pool = d0Pool("orig_cpu");
    let best = null, bv = -1;
    for (const id of pool) {
      const p = P(id); let v = cpuView(id);
      if (p.type === "pitcher") v *= nP >= 13 ? 0.2 : nSP < 5 && p.role === "先発" ? 1.25 : 1;
      else v *= nB >= 15 ? 0.2 : nC < 2 && p.pos === "C" ? 1.3 : 1;
      if (v > bv) { bv = v; best = id; }
    }
    return best;
  }
  function d0Take(k, id) {
    const s = S(); s.d0from = s.d0from || {};
    const from = C.teamOf(id); if (from) { s.d0from[id] = from; removeFrom(from, id); }
    s.d0.picks[k].push(id); addTo(k, id);
  }
  function d0MyPick(id) {
    const s = S(), d = s.d0;
    if (d.round === 1) {
      const cpuBid = d0CpuPick();
      if (cpuBid === id) {
        const win = rnd() < 0.5 ? "orig_me" : "orig_cpu";
        d.log.push(`1巡目：${P(id).name}に両球団が入札 → ${T(win).short}が抽選で獲得`);
        d0Take(win, id);
        if (win === "orig_me") { const c2 = d0CpuPick(); d0Take("orig_cpu", c2); d.log.push(`1巡目：${T("orig_cpu").short}は${P(c2).name}を指名`); d.round++; }
        else { d.myLost = id; C.save(); C.render(); return; }
      } else {
        d0Take("orig_me", id); d0Take("orig_cpu", cpuBid);
        d.log.push(`1巡目：あなたは${P(id).name}、${T("orig_cpu").short}は${P(cpuBid).name}`);
        d.round++;
      }
      d.myLost = null;
    } else {
      d0Take("orig_me", id);
      const c = d0CpuPick(); if (c) d0Take("orig_cpu", c);
      d.log.push(`${d.round}巡目：あなたは${P(id).name}、${T("orig_cpu").short}は${c ? P(c).name : "-"}`);
      d.round++;
    }
    if (d.round > D0_ROUNDS) d0Finish();
    C.save(); C.render();
  }
  // 1巡目で外れたあとの指名（CPUはもう決まっている）
  function d0MyRepick(id) { const d = S().d0; d0Take("orig_me", id); d.log.push(`1巡目（外れ1位）：あなたは${P(id).name}`); d.myLost = null; d.round++; C.save(); C.render(); }
  function d0Finish() {
    const s = S();
    // 実在球団の補充：取られた選手と同じ種類の控え選手を名簿から
    const R = window.RESERVES || {};
    for (const t of TEAMS) {
      const lost = (s.d0.picks.orig_me.concat(s.d0.picks.orig_cpu)).filter(id => (s.d0from || {})[id] === t.key).map(P);
      const res = (R[t.key] || []).slice().sort((a, b) => b.ovr - a.ovr);
      for (const lp of lost) {
        const i = res.findIndex(q => q.type === lp.type && (lp.type === "pitcher" || lp.pos !== "C" || q.pos === "C"));
        const q = i >= 0 ? res.splice(i, 1)[0] : genPlayer("young", lp.type, ri(35, 48));
        if (i >= 0) { s.extra[q.id] = Object.assign({}, q); C.PL[q.id] = s.extra[q.id]; }
        addTo(t.key, q.id);
        s.news.unshift(`${t.short}は${q.name}を補充`);
      }
      s.rost[t.key].ni = C.autoFarm(s.rost[t.key].ids);
    }
    // オリジナル2球団の2軍：架空の若手12人
    for (const k of ["orig_me", "orig_cpu"]) {
      for (let i = 0; i < 12; i++) { const q = genPlayer("young", i < 5 ? "pitcher" : "batter", ri(20, 38)); if (i === 5) { q.pos = "C"; q.apt.C = q.field; } addTo(k, q.id, true); }
      s.rost[k].ni = C.autoFarm(s.rost[k].ids);
    }
    s.news.unshift(`開始時ドラフト終了：${s.d0.picks.orig_me.length}人を獲得。2軍に若手12人が入りました`);
    s.d0 = null;
    C.springCamp();
    s.phase = "open"; s.openLeft = 2;
  }
  function initialDraftCard() {
    const s = S(), d = s.d0, mine = d.picks.orig_me.map(P);
    const nP = mine.filter(p => p.type === "pitcher").length;
    const posCnt = {}; mine.forEach(p => { const k = p.type === "pitcher" ? (p.role === "先発" ? "先発" : "救援") : (C.POSN[p.pos] || p.pos); posCnt[k] = (posCnt[k] || 0) + 1; });
    const F = d.filter || "all";
    const fit = p => F === "all" || (F === "P" ? p.type === "pitcher" : F === "C" ? p.pos === "C" : F === "IF" ? ["1B", "2B", "3B", "SS"].includes(p.pos) : F === "OF" ? p.pos === "OF" : F === "made" ? p.created : true);
    const pool = d0Pool("orig_me").filter(id => fit(P(id))).sort((a, b) => P(b).ovr - P(a).ovr).slice(0, 120);
    const row = id => { const p = P(id), from = C.teamOf(id); const ab = p.type === "pitcher" ? `${p.velo}km 制${p.control} ス${p.stamina}` : `ミ${p.meet} パ${p.power} 走${p.speed} 守${p.field}`;
      return `<button class="lrow" data-d0="${id}"><span class="nm">${esc(p.name)}<small style="display:block;font-size:11px;color:rgba(255,255,255,.6)">${from ? esc(T(from).short) : "作った選手"} ${p.age}歳 ${p.type === "pitcher" ? esc(p.role) : esc(C.POSN[p.pos] || p.pos)}・総合${p.ovr}</small></span><span class="v">${ab}</span></button>`; };
    return `<div class="card"><h4>開始時ドラフト　第${d.round}巡 / ${D0_ROUNDS}${d.myLost ? "（外れ1位）" : ""}</h4>
      <div class="note2">${d.round === 1 ? "1巡目は入札：相手と重なったら抽選" : "2巡目からは、毎巡あなたが先に指名"}。実在選手は1球団3人まで。目安は投手13人・野手15人（捕手2人以上）</div>
      ${d.myLost ? `<div class="note2" style="color:#ffd54f">${esc(P(d.myLost).name)}は抽選で外れました。もう一度選んでください</div>` : ""}
      <div class="row"><span>指名済み ${mine.length}人（投手${nP}・野手${mine.length - nP}）</span></div>
      <div class="note2">${Object.entries(posCnt).map(([k, v]) => esc(k) + v).join("・") || "まだなし"}</div>
      <button class="mbtn sub" id="d0Auto">おまかせで残りを全部指名</button>
      ${d.log.slice(-4).reverse().map(l => `<div class="note2">${esc(l)}</div>`).join("")}</div>
      <div class="mseg" id="d0F">${[["all", "全員"], ["P", "投手"], ["C", "捕手"], ["IF", "内野"], ["OF", "外野"], ["made", "作った"]].map(([v, n]) => `<button data-v="${v}" class="${F === v ? "sel" : ""}">${n}</button>`).join("")}</div>
      <div class="card">${pool.map(row).join("") || `<div class="note2">いません</div>`}</div>`;
  }
  function bindInitialDraft() {
    const s = S(), d = s.d0;
    $$("#pBody [data-d0]").forEach(b => b.onclick = () => { const id = b.dataset.d0; if (!confirm(`${P(id).name}を指名しますか？`)) return; if (d.myLost) d0MyRepick(id); else d0MyPick(id); });
    $$("#d0F button").forEach(b => b.onclick = () => { d.filter = b.dataset.v; C.render(); });
    $("#d0Auto").onclick = () => {
      if (!confirm("残りをおまかせで指名しますか？")) return;
      let g = 0;
      while (S().d0 && g++ < 60) {
        // 自分の分もCPUと同じ考え方で選ぶ
        const mine = S().d0.picks.orig_me.map(P), nP = mine.filter(p => p.type === "pitcher").length, nB = mine.length - nP, nC = mine.filter(p => p.pos === "C").length, nSP = mine.filter(p => p.role === "先発").length;
        const pool = d0Pool("orig_me"); let best = null, bv = -1;
        for (const id of pool) { const p = P(id); let v = value(id); if (p.type === "pitcher") v *= nP >= 13 ? 0.2 : nSP < 5 && p.role === "先発" ? 1.25 : 1; else v *= nB >= 15 ? 0.2 : nC < 2 && p.pos === "C" ? 1.3 : 1; if (v > bv) { bv = v; best = id; } }
        if (!best) break;
        if (S().d0.myLost) d0MyRepick(best); else d0MyPick(best);
      }
    };
  }

  window.PennantX = { onDay, topCard, bindTop, startOff, visible, potOf, tradeUI, tradeOpen, offerHTML, bindOffer, scoutPlayer, scoutTeam, scoutAdd, newOriginal, value, genPlayer };
})();
