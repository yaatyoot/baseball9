/* 試合エンジン：能力値から一球ごとの結果を決める。ブラウザとNode両方で動く。 */
(function (root) {
  "use strict";

  const R = {
    rand: Math.random,
    n() { // 標準正規乱数
      let u = 0, v = 0;
      while (u === 0) u = R.rand();
      while (v === 0) v = R.rand();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    },
    pick(arr, w) {
      let s = 0; for (const x of w) s += x;
      let r = R.rand() * s;
      for (let i = 0; i < arr.length; i++) { r -= w[i]; if (r <= 0) return arr[i]; }
      return arr[arr.length - 1];
    },
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // 打球の強さと角度の係数（NPBの成績に合うよう調整）
  const SK = (typeof window !== "undefined" && window.Skills) || (typeof globalThis !== "undefined" && globalThis.Skills) || null;
  const K = { pcZ: 0.865, pcO: 0.565, pcV: 0.0045, pcB: 0.022, sw0: 0.572, ctl0: 0.1, ctlK: 0.004, missSd: 1.0, laBase: 13, laK: 33, ev0: 123, evQ: 50, evP: 0.22, evMiss: 16, sbMin: 40, sbRate: 0.3, calmK: 0.85, visitMax: 3 };

  // ---- 球種 ----
  // dx,dy: 変化の向き（右投手・捕手視点。左投手は dx を反転）。spd: ストレートとの球速差
  const PITCH_TYPES = {
    "ストレート": { dx: 0.0, dy: 0.15, spd: 0, short: "直" },
    "スライダー": { dx: -1.0, dy: -0.2, spd: -12, short: "ス" },
    "カーブ": { dx: -0.5, dy: -1.0, spd: -26, short: "カ" },
    "フォーク": { dx: 0.0, dy: -1.0, spd: -9, short: "フ" },
    "チェンジアップ": { dx: 0.5, dy: -0.7, spd: -15, short: "チ" },
    "シュート": { dx: 0.9, dy: -0.2, spd: -6, short: "シ" },
    "カットボール": { dx: -0.6, dy: 0.0, spd: -5, short: "カッ" },
    "シンカー": { dx: 0.8, dy: -0.8, spd: -10, short: "シン" },
  };

  // ---- 盗塁の時間モデル（秒、投手が動き出した瞬間が0） ----
  // 守備：投手のクイック＋球の飛ぶ時間＋捕手が捕ってから塁に届くまで（肩力・守備力、捕った位置）＋タッチ
  // 走者：走力で決まる時間＋スタートのばらつき。走者の方が早ければセーフ。塁審は際どいと間違えることがある
  const STEAL = { q: { "クイック◎": 0.78, "クイック〇": 0.83, "": 0.88, "クイック×": 0.98 }, run0: 3.43, runK: 0.0048, jumpSd: 0.18, pop0: 1.98, popArm: 0.0045, popField: 0.002, accSd: 0.05, tag: 0.08, b3pop: -0.32, b3run: -0.3 };
  const skillOf = (p, base) => (p && p.skills || []).find(x => x.startsWith(base)) || "";
  function stealModel({ runner, catcher, pitcher, pt, from, rand }) {
    const n = rand || R.n;
    const S = STEAL;
    const arm = catcher ? catcher.arm : 55, field = catcher ? catcher.field : 50;
    const qrel = S.q[skillOf(pitcher, "クイック")] != null ? S.q[skillOf(pitcher, "クイック")] : S.q[""];
    const flight = (pt && pt.flight ? pt.flight : 460) / 1000;
    const tCatch = qrel + flight;
    // 捕った位置：低め・外れた球、変化球は送球が遅れる
    const x = pt ? Math.abs(pt.x) : 0, y = pt ? pt.y : 0;
    const posPen = 0.10 * clamp(-y - 0.6, 0, 1.2) + 0.05 * clamp(x - 0.8, 0, 1) + (pt && pt.type !== "ストレート" && (pt.brk || 0) >= 3 ? 0.03 : 0);
    const pop = S.pop0 - (arm - 50) * S.popArm - (field - 50) * S.popField + (from === 1 ? S.b3pop : 0);
    const throwV = 27 + (arm - 50) * 0.16;   // 送球の速さ m/s
    const dist = from === 1 ? 31 : 38.6;
    const throwT = dist / throwV, transfer = Math.max(0.5, pop - throwT);
    const acc = Math.abs(n()) * (S.accSd + (60 - field) * 0.0015);   // 送球のそれ（守備力が低いほど大きい）
    const tBall = tCatch + posPen + transfer + throwT;   // 球が塁に届く
    const tTag = tBall + acc + S.tag;
    const jump = n() * S.jumpSd;
    const tRun = S.run0 - ((runner ? runner.speed : 50) - 50) * S.runK + (from === 1 ? S.b3run : 0) + jump;
    const margin = (tRun + n() * 0.03) - tTag;   // +ならアウト
    const truth = margin > 0;
    const pWrong = 0.45 * Math.exp(-Math.abs(margin) / 0.045);
    const out = R.rand() < pWrong ? !truth : truth;
    return { tCatch, posPen, transfer, throwT, tBall, tTag, tRun, react: 0.12 + Math.max(0, jump), margin, truth, out, acc };
  }

  // 狙うコース：5×5（内側3×3がストライク）
  const GRID = [-1.4, -0.67, 0, 0.67, 1.4];
  const ZONE_R = 1.0;      // ストライクゾーンの半幅（ゾーン座標）
  const BALL_R = 0.12;     // ボールの半径（ゾーン座標）
  const FENCE = { L: 100, C: 122, R: 100 };

  const POS_NAME = { P: "投", C: "捕", "1B": "一", "2B": "二", "3B": "三", SS: "遊", LF: "左", CF: "中", RF: "右", DH: "指" };
  const FIELD_POS = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"];

  function courseName(x, y, batterBats) {
    const v = y > 0.33 ? "高め" : y < -0.33 ? "低め" : "真ん中";
    // 捕手視点で x<0 が三塁側。右打者なら三塁側が内角
    const rightyBox = batterBats !== "左";
    let h;
    if (Math.abs(x) <= 0.33) h = "";
    else if ((x < 0) === rightyBox) h = "内角";
    else h = "外角";
    if (!h && v === "真ん中") return "真ん中";
    return (h + v).replace("真ん中", h ? "" : "真ん中") || "真ん中";
  }

  // ---------------- 守備適性・連戦の疲れ ----------------
  // 守備位置ごとの守備適性（LF/CF/RF は外野）。投手は「守備」
  const aptKey = pos => pos === "LF" || pos === "CF" || pos === "RF" ? "OF" : pos;
  function fieldAt(p, pos) {
    if (!p) return 50;
    if (p.type === "pitcher" || pos === "P") return p.field != null ? p.field : 50;
    if (pos === "DH") return p.field;
    return p.apt && p.apt[aptKey(pos)] != null ? p.apt[aptKey(pos)] : p.field;
  }
  // 疲れ（0〜100）を能力に反映した選手の写しを作る。投手は球速・制球・スタミナ、野手は全能力が少し下がる
  const FATIGUE = { pVelo: 0.05, pCtl: 0.12, pSta: 0.3, bAll: 0.1 };
  function tiredCopy(p, f) {
    f = Math.max(0, Math.min(100, f || 0));
    const q = Object.assign({}, p, { fatigue: f, base: p });
    if (!f) return q;
    if (p.type === "pitcher") {
      q.velo = Math.round(p.velo - f * FATIGUE.pVelo);
      q.control = Math.round(p.control - f * FATIGUE.pCtl);
      q.stamina = Math.round(p.stamina - f * FATIGUE.pSta);
    } else {
      const d = f * FATIGUE.bAll;
      for (const k of ["meet", "power", "speed", "arm", "field", "catch", "throw"]) if (q[k] != null) q[k] = Math.round(q[k] - d);
      if (p.apt) { q.apt = {}; for (const k in p.apt) q.apt[k] = Math.round(p.apt[k] - d); }
    }
    return q;
  }
  function tiredTeam(team, fat) {
    if (!fat) return team;
    return Object.assign({}, team, { players: team.players.map(p => tiredCopy(p, fat[p.id] || 0)) });
  }

  // ---------------- チーム・オーダー ----------------
  function batScore(p) { return p.meet * 0.5 + p.power * 0.5; }

  function autoLineup(team, rest) {
    // rest：疲れている野手（疲れ45以上）は控えに回す（CPUのチーム）
    let bats = team.players.filter(p => p.type === "batter");
    if (rest) { const fresh = bats.filter(p => (p.fatigue || 0) < 45); if (fresh.length >= 10) bats = fresh; }
    const used = new Set();
    const choose = (cands, scoreFn) => {
      const c = cands.filter(p => !used.has(p.id)).sort((a, b) => scoreFn(b) - scoreFn(a))[0];
      if (c) used.add(c.id);
      return c;
    };
    const fit = (p, pos) => p.pos === pos || (p.subPos || []).includes(pos) || fieldAt(p, pos) >= 45;
    const defAt = pos => p => batScore(p) * 0.7 + (fieldAt(p, pos) + p.arm + p.catch) / 3 * 0.3;
    const lineup = [];
    const posOrder = ["C", "SS", "2B", "3B", "1B"];
    for (const pos of posOrder) {
      let p = choose(bats.filter(x => fit(x, pos)), defAt(pos));
      if (!p) p = choose(bats, defAt(pos));
      lineup.push({ player: p, pos });
    }
    const ofs = [];
    for (let i = 0; i < 3; i++) {
      let p = choose(bats.filter(x => fit(x, "OF")), defAt("OF"));
      if (!p) p = choose(bats, defAt("OF"));
      ofs.push(p);
    }
    ofs.sort((a, b) => (b.speed + fieldAt(b, "OF")) - (a.speed + fieldAt(a, "OF")));
    lineup.push({ player: ofs[0], pos: "CF" });
    ofs.slice(1).sort((a, b) => b.arm - a.arm).forEach((p, i) => lineup.push({ player: p, pos: i === 0 ? "RF" : "LF" }));
    lineup.push({ player: choose(bats, batScore), pos: "DH" });

    // 打順：1番=出塁と足、4番=長打、3番=総合、2番=ミート、5番=長打2位、以降は打力順
    const pool = lineup.slice();
    const take = fn => { pool.sort((a, b) => fn(b.player) - fn(a.player)); return pool.shift(); };
    const o4 = take(p => p.power * 0.8 + p.meet * 0.2);
    const o3 = take(p => batScore(p));
    const o1 = take(p => p.meet * 0.5 + p.speed * 0.5);
    const o5 = take(p => p.power * 0.7 + p.meet * 0.3);
    const o2 = take(p => p.meet * 0.7 + p.speed * 0.3);
    pool.sort((a, b) => batScore(b.player) - batScore(a.player));
    const order = [o1, o2, o3, o4, o5, ...pool];
    return order;
  }

  function autoStarter(team, exclude, rest) {
    // rest：疲れの残っている先発（疲れ25以上）は避ける（CPUのローテーション）
    let c = team.players.filter(p => p.type === "pitcher" && p.role === "先発" && p.id !== exclude);
    if (rest) { const fresh = c.filter(p => (p.fatigue || 0) < 25); if (fresh.length) c = fresh; else c = c.slice().sort((a, b) => (a.fatigue || 0) - (b.fatigue || 0)).slice(0, 1); }
    return c.sort((a, b) => b.ovr - a.ovr)[0];
  }

  // ---------------- 試合 ----------------
  class Game {
    constructor(opts) {
      // 連戦の疲れ（opts.fatigue：選手id→疲れ）を能力に反映した写しで試合をする。opts.cpuSides のチームは疲れた選手を自動で休ませる
      this.teams = [tiredTeam(opts.away, opts.fatigue), tiredTeam(opts.home, opts.fatigue)]; // 0=先攻(ビジター), 1=後攻(ホーム)
      const byId = (t, p) => p ? (t.players.find(x => x.id === p.id) || p) : p;
      this.side = [0, 1].map(i => {
        const t = this.teams[i];
        const rest = !!(opts.cpuSides && opts.cpuSides.includes(i));
        const order = ((opts.lineups && opts.lineups[i]) || autoLineup(t, rest)).map(o => ({ player: byId(t, o.player), pos: o.pos }));
        const sp = byId(t, (opts.starters && opts.starters[i]) || autoStarter(t, null, rest));
        const inGame = new Set(order.map(o => o.player.id).concat([sp.id]));
        return {
          team: t,
          order: order.map(o => ({ player: o.player, pos: o.pos })),
          pitcher: sp,
          used: new Set(inGame),
          bench: t.players.filter(p => p.type === "batter" && !inGame.has(p.id)),
          bullpen: t.players.filter(p => p.type === "pitcher" && p.id !== sp.id),
          bat: 0, startIds: order.map(o => o.player.id).concat([sp.id]),
          runs: 0, hits: 0, errors: 0,
          lineScore: [],
        };
      });
      this.inning = 1; this.half = 0; // 0=表 1=裏
      this.outs = 0; this.balls = 0; this.strikes = 0;
      this.bases = [null, null, null];
      this.over = false;
      this.log = [];
      this.pa = 0;
      this.stats = new Map();
      this.pitchStats = new Map();
      this.paPitch = 0;
      this.runsThisHalf = 0;
      this.strategy = null; // 次の一球の作戦（攻撃側）
      this.regIn = opts.innings || 9;
      // 難しさ（1〜5、3が標準）：CPUの打撃（当てる上手さ・選球眼）と投球（制球）が変わる。自分の操作の助けは変えない
      this.cpuSides = opts.cpuSides || [];
      this.lvl = opts.level || 3;
      this.maxInning = opts.maxInning || (this.regIn >= 9 ? 12 : this.regIn);
      this.park = opts.park || null;
      for (const s of this.side) this.initPitcher(s.pitcher);
      this.side[0].lineScore.push(0);   // 後攻の回は裏が始まるときに足す
      this.emit(`試合開始 ${this.teams[0].short} 対 ${this.teams[1].short}`, "info");
      this.startHalf();
    }

    // --- 参照 ---
    get off() { return this.side[this.half]; }
    get def() { return this.side[1 - this.half]; }
    get batter() { return this.off.order[this.off.bat].player; }
    get pitcher() { return this.def.pitcher; }
    fielder(pos) {
      if (pos === "P") return this.def.pitcher;
      const o = this.def.order.find(x => x.pos === pos);
      return o ? o.player : null;
    }
    st(p) { if (!this.stats.has(p.id)) this.stats.set(p.id, { pa: 0, ab: 0, h: 0, d2: 0, d3: 0, hr: 0, rbi: 0, bb: 0, k: 0, sb: 0, r: 0 }); return this.stats.get(p.id); }
    ps(p) { return this.pitchStats.get(p.id); }
    initPitcher(p) {
      if (!this.pitchStats.has(p.id)) this.pitchStats.set(p.id, { outs: 0, h: 0, r: 0, bb: 0, k: 0, hr: 0, pc: 0, bf: 0, entered: this.inning });
    }
    emit(text, kind) { this.log.push({ text, kind: kind || "pitch", inning: this.inning, half: this.half }); }

    // 投手の疲れ：球数が限界を超えると球速と制球が落ちる
    pitchLimit(p) { return p.role === "先発" ? 40 + p.stamina * 0.9 : 10 + p.stamina * 0.5; }
    tiredness(p) {
      const s = this.ps(p); const over = s.pc - this.pitchLimit(p);
      return over > 0 ? over : 0;
    }

    startHalf() {
      this.outs = 0; this.balls = 0; this.strikes = 0; this.bases = [null, null, null];
      this.runsThisHalf = 0;
      this.emit(`${this.inning}回${this.half ? "裏" : "表"} ${this.off.team.short}の攻撃`, "inning");
      this.startPA();
    }
    startPA() {
      this.balls = 0; this.strikes = 0; this.paPitch = 0; this.strategy = null;
      // マウンドへ行った効果（落ち着く）は、その打者を含めて3人まで
      if (this.calm) { this.calm.left--; if (this.calm.left <= 0 || this.calm.pid !== this.pitcher.id) this.calm = null; }
      const b = this.batter;
      this.emit(`${this.off.bat + 1}番 ${POS_NAME[this.off.order[this.off.bat].pos]} ${b.name}`, "batter");
    }

    // --- CPUの作戦と采配 ---
    cpuOffense() {
      if (this.strategy) return;
      const b = this.batter, r1 = this.bases[0], r2 = this.bases[1];
      // 盗塁：足の速い走者ほどよく走る（二盗。三盗はまれ）。成功しそうな見込みが低い走者は走らない
      {
        const from = r1 && !r2 ? 0 : r2 && !this.bases[2] && !r1 ? 1 : -1;
        const rn = from >= 0 ? this.bases[from] : null;
        const lead = Math.abs(this.side[0].runs - this.side[1].runs);
        if (rn && rn.speed >= K.sbMin && !(this.outs === 2 && from === 1) && lead <= 5 && !(this.strikes === 2 && this.outs === 2)) {
          const p = K.sbRate * Math.pow((rn.speed - K.sbMin) / (100 - K.sbMin), 1.3) * (from === 1 ? 0.18 : 1);
          if (R.rand() < p) { this.strategy = "steal"; return; }
        }
      }
      const close = Math.abs(this.side[0].runs - this.side[1].runs) <= 1;
      if (r1 && !r2 && this.outs === 0 && this.inning >= 7 && close && batScore(b) < 50 && this.paPitch === 0 && R.rand() < 0.6) {
        this.strategy = "bunt";
      }
    }
    cpuDefense() {
      const d = this.def, p = d.pitcher, s = this.ps(p);
      const lead = (this.half === 0 ? this.side[1].runs - this.side[0].runs : this.side[0].runs - this.side[1].runs);
      let change = false;
      if (s.pc > this.pitchLimit(p) + 8) change = true;
      if (p.role === "先発" && this.runsThisHalf >= 4 && s.pc > 50) change = true;
      if (p.role !== "先発" && s.pc > this.pitchLimit(p)) change = true;
      // 9回のセーブ機会は抑え
      const closer = d.bullpen.find(x => x.role === "抑え" && !d.used.has(x.id) && (x.fatigue || 0) < 40);
      if (this.inning >= 9 && lead >= 1 && lead <= 3 && closer && p.role !== "抑え" && this.outs === 0 && this.balls === 0 && this.strikes === 0 && this.bases.every(x => !x)) change = true;
      if (this.inning === 8 && lead >= 0 && lead <= 3 && p.role === "先発" && s.pc > 85 && this.outs === 0) change = true;
      if (!change) return;
      let avail = d.bullpen.filter(x => !d.used.has(x.id));
      if (!avail.length) return;
      { const fresh = avail.filter(x => (x.fatigue || 0) < 40); if (fresh.length) avail = fresh; }   // 疲れている救援は使わない
      let next;
      if (this.inning >= 9 && lead >= 1 && lead <= 3 && closer) next = closer;
      else next = avail.filter(x => x.role !== "抑え").sort((a, b) => b.ovr - a.ovr)[lead >= 0 ? 0 : avail.length > 3 ? 3 : 0] || avail[0];
      this.changePitcher(next);
    }

    // --- 采配（ユーザー・CPU共通） ---
    changePitcher(np) {
      const d = this.def;
      if (d.used.has(np.id) && np !== d.pitcher) return false;
      d.pitcher = np; d.used.add(np.id); this.initPitcher(np);
      this.emit(`${d.team.short} 投手交代：${np.name}`, "sub");
      return true;
    }
    substitute(sideIdx, slot, np, newPos) {
      const s = this.side[sideIdx];
      if (s.used.has(np.id)) return false;
      const old = s.order[slot].player;
      const pos = newPos || s.order[slot].pos;
      s.order[slot] = { player: np, pos };
      s.used.add(np.id);
      s.bench = s.bench.filter(p => p.id !== np.id);
      // 走者として塁にいる場合は代走
      for (let i = 0; i < 3; i++) if (this.bases[i] === old) this.bases[i] = np;
      const kind = this.half === sideIdx ? (this.bases.includes(np) ? "代走" : "代打") : "守備交代";
      this.emit(`${s.team.short} ${kind}：${old.name} → ${np.name}`, "sub");
      return true;
    }
    setStrategy(st) { this.strategy = st; }
    intentionalWalk() {
      this.emit(`敬遠`, "result");
      this.walk(true);
      this.afterPA();
    }

    // --- 一球 ---
    // CPUの配球
    cpuPitchChoice() {
      const p = this.pitcher;
      const types = ["ストレート", ...p.pitches.map(x => x.name)];
      const w = [0.48, ...p.pitches.map((x, i) => (0.52 / p.pitches.length) * (1 + (x.brk - 3) * 0.12) * (i === 0 ? 1.2 : 1))];
      if (this.strikes === 2) { w[0] *= 0.7; }
      if (this.balls >= 3 || (this.balls === 2 && this.strikes === 0)) w[0] *= 1.8;
      const type = R.pick(types, w);
      let ix, iy;
      const aheadR = this.strikes - this.balls;
      if (this.balls === 3) { ix = R.pick([1, 2, 3], [1, 2, 1]); iy = R.pick([1, 2, 3], [1, 2, 1]); }
      else if (aheadR >= 2) { ix = R.pick([0, 1, 3, 4], [1, 1, 1, 1]); iy = R.pick([0, 1, 2], [2, 1, 0.5]); }
      else {
        ix = R.pick([0, 1, 2, 3, 4], [0.5, 2, 1, 2, 0.5]); iy = R.pick([0, 1, 2, 3, 4], [0.7, 2, 1, 1.5, 0.3]);
      }
      if (type !== "ストレート" && PITCH_TYPES[type].dy < -0.5 && iy > 1) iy = R.pick([0, 1], [1, 2]);
      return { type, tx: GRID[ix], ty: GRID[iy] };
    }

    // 投げる球を確定（実際のコース・球速・変化）
    preparePitch(sel, gauge) {
      const p = this.effP();
      const tired = this.tiredness(p);
      const ptype = PITCH_TYPES[sel.type];
      const brk = sel.type === "ストレート" ? 0 : (p.pitches.find(x => x.name === sel.type) || { brk: 2 }).brk;
      const g = gauge == null ? 1 : gauge; // 1=普通。小さいほど狙い通り
      // 狙いからのずれ（ゾーンの半分の幅が1）。自分で投げるとき（gauge あり）は狙いどおりに行きやすく（制球力50で約0.3、80で約0.18）
      // CPUの投球は、四球や三振の数を実際に合わせた従来のずれ（制球力50で約0.58）
      const calm = this.calm && this.calm.pid === p.id ? K.calmK : 1;   // マウンドへ行った後は少し制球が良くなる
      let x, y;
      if (gauge != null) {
        // 自分で投げるとき：狙いの枠（aimHalf、制球力で大きさが変わる）のほぼ中に行く
        const h = this.aimHalf(p) * g;
        const lim = v => Math.max(-h * 1.1, Math.min(h * 1.1, v));
        x = sel.tx + lim(R.n() * h * 0.5);
        y = sel.ty + lim(R.n() * h * 0.5);
      } else {
        const sd = (0.2 + (100 - p.control) * 0.0075 + tired * 0.012) * calm * (1 - this.lvAdj(1 - this.half) * 0.06);
        x = sel.tx + R.n() * sd;
        y = sel.ty + R.n() * sd;
      }
      const sign = p.throws === "左" ? -1 : 1;
      const speed = Math.round(p.velo + ptype.spd - tired * 0.12 + R.n() * 1.2);
      return {
        type: sel.type, brk, tx: sel.tx, ty: sel.ty, x, y, speed,
        dx: ptype.dx * sign * (0.25 + brk * 0.08), dy: (ptype.dy) * (0.25 + brk * 0.08) + (sel.type === "ストレート" ? 0.1 : 0),
        // 本塁まで届く時間（ミリ秒）：手から離れるのはプレートの約1.7m前、球は届くまでに少し遅くなる（平均で初速の95%）
        flight: (18.44 - 1.7) / (speed / 3.6 * 0.95) * 1000,
      };
    }

    // ---- 守備シフト（守っている側ごと） ----
    // inf：normal 定位置／in 前進／mid 中間／dp ゲッツー、of：normal／in 前進／deep 後退（長打警戒）、bunt：バントへの備え、pull：引っ張り対策
    getShift(sideIdx) { this.shift = this.shift || [{}, {}]; return Object.assign({ inf: "normal", of: "normal", bunt: false, pull: false }, this.shift[sideIdx]); }
    setShift(sideIdx, v) { this.shift = this.shift || [{}, {}]; this.shift[sideIdx] = Object.assign(this.getShift(sideIdx), v); }
    shiftPos(sideIdx) {
      const sh = this.getShift(sideIdx == null ? 1 - this.half : sideIdx);
      if (sh.inf === "normal" && sh.of === "normal" && !sh.bunt && !sh.pull) return null;
      const P = root.PlaySim || (typeof require !== "undefined" ? require("./play.js") : null);
      const pos = {}; for (const k in P.POS) pos[k] = P.POS[k].slice();
      const IF = ["1B", "2B", "SS", "3B"], OF = ["LF", "CF", "RF"];
      if (sh.inf === "in") IF.forEach(k => { pos[k][1] -= 7; });
      if (sh.inf === "mid") IF.forEach(k => { pos[k][1] -= 3.5; });
      if (sh.inf === "dp") { pos["2B"] = [6.5, 34]; pos.SS = [-7, 34]; }
      if (sh.of === "in") OF.forEach(k => { pos[k][1] -= 12; });
      if (sh.of === "deep") OF.forEach(k => { pos[k][1] += 7; });
      if (sh.bunt) { pos["1B"] = [17, 19.5]; pos["3B"] = [-17, 19.5]; }
      if (sh.pull && this.batter) {
        const sgn = this.batter.bats === "左" ? 1 : -1;   // 右打者は三塁側へ、左打者は一塁側へ寄せる
        ["2B", "SS", "3B"].forEach(k => { pos[k][0] += sgn * 4.5; });
        if (sgn > 0) pos["1B"][0] += 1.5;
        OF.forEach(k => { pos[k][0] += sgn * 7; });
      }
      return pos;
    }

    // ---- 途中保存：試合の状態を JSON にして、あとで続きから再開する ----
    toJSON() {
      const id = p => p ? p.id : null;
      const strip = t => Object.assign({}, t, { players: t.players.map(p => { const q = Object.assign({}, p); delete q.base; return q; }) });
      return {
        v: 1, teams: this.teams.map(strip),
        side: this.side.map(sd => ({ order: sd.order.map(o => ({ id: o.player.id, pos: o.pos })), pitcher: sd.pitcher.id, used: Array.from(sd.used), bench: sd.bench.map(id), bullpen: sd.bullpen.map(id), bat: sd.bat, startIds: sd.startIds, runs: sd.runs, hits: sd.hits, errors: sd.errors, lineScore: sd.lineScore.slice() })),
        bases: this.bases.map(id), stats: Array.from(this.stats.entries()), pitchStats: Array.from(this.pitchStats.entries()), log: this.log.slice(-400),
        f: { inning: this.inning, half: this.half, outs: this.outs, balls: this.balls, strikes: this.strikes, over: this.over, winner: this.winner, pa: this.pa, paPitch: this.paPitch, runsThisHalf: this.runsThisHalf, strategy: this.strategy, calm: this.calm, visits: this.visits, regIn: this.regIn, maxInning: this.maxInning, lvl: this.lvl, cpuSides: this.cpuSides, park: this.park, shift: this.shift },
      };
    }
    static fromJSON(d) {
      const g = Object.create(Game.prototype);
      g.teams = d.teams;
      const all = {}; d.teams.forEach(t => t.players.forEach(p => { all[p.id] = p; }));
      const P = id => id == null ? null : all[id];
      g.side = d.side.map((s, i) => ({ team: d.teams[i], order: s.order.map(o => ({ player: P(o.id), pos: o.pos })), pitcher: P(s.pitcher), used: new Set(s.used), bench: s.bench.map(P), bullpen: s.bullpen.map(P), bat: s.bat, startIds: s.startIds || [], runs: s.runs, hits: s.hits, errors: s.errors, lineScore: s.lineScore }));
      g.bases = d.bases.map(P); g.stats = new Map(d.stats); g.pitchStats = new Map(d.pitchStats); g.log = d.log;
      Object.assign(g, d.f);
      g.stealPlan = null;
      return g;
    }

    // 特殊能力：その場の状況で能力値を足し引きした写し（打者・投手）
    effB() { const b = this.batter; if (!SK || !b) return b; return SK.view(b, SK.batterMods(b, this.pitcher, this)); }
    effP() {
      const p = this.pitcher; if (!SK || !p) return p;
      const c = this.fielder("C");
      const q = SK.view(p, SK.pitcherMods(p, this.batter, this, c));
      if (SK.has(p, "魔球")) { const r = q === p ? Object.create(p) : q; r.pitches = SK.pitchesOf(p); return r; }
      return q;
    }

    // 難しさの補正：そのチームがCPUなら（難しさ−3）、自分のチームなら0
    lvAdj(sideIdx) { return this.cpuSides.includes(sideIdx) ? this.lvl - 3 : 0; }

    inZone(pt) { return Math.abs(pt.x) <= ZONE_R + BALL_R * 0.5 && Math.abs(pt.y) <= ZONE_R + BALL_R * 0.5; }

    // swing: null=自動判断, {swing:false} 見送り, {swing:true, cx, cy, timing(ms, +が遅い)} 手動
    resolvePitch(pt, swing) {
      if (this.over) return null;
      const p = this.effP(), b = this.effB(), ps = this.ps(p);
      ps.pc++; this.paPitch++;
      const inZ = this.inZone(pt);
      const res = { pitch: pt, inZone: inZ, call: null, batted: null, text: "" };
      const head = `${pt.type} ${pt.speed}km ${courseName(pt.x, pt.y, b.bats)}`;

      // ボーク：走者がいるときの不正な投球動作。投球は無効で走者が1つ進む
      if (this.bases.some(x => x) && R.rand() < 0.00045) {
        ps.pc--; this.paPitch--;
        res.call = "balk"; res.text = `${p.name} ボーク`;
        this.emit(res.text, "result");
        this.advanceAll(1, "ボーク");
        if (this.checkWalkoff()) res.paEnd = true;
        return res;
      }
      // 盗塁
      if (this.strategy === "steal" || this.strategy === "hitrun") this.tryStealOnPitch(res);

      if (this.strategy === "bunt") return this.finishPitch(this.bunt(pt, res, head));

      let swung, quality = null, manual = false;
      if (swing && swing.swing !== undefined) {
        manual = swing.swing;
        swung = swing.swing;
      } else {
        swung = this.autoSwing(pt, inZ);
      }
      if (this.strategy === "hitrun" && !swung && !(swing && swing.swing === false)) swung = true;

      if (!swung) {
        if (inZ) { res.call = "strike"; this.strikes++; res.text = `${head} 見逃し`; }
        else if (!inZ && R.rand() < 0.004 && Math.abs(pt.x) > 1.3) { res.call = "hbp"; res.text = `${head} 死球`; }
        else { res.call = "ball"; this.balls++; res.text = `${head} ボール`; }
        return this.finishPitch(res);
      }

      // スイング
      let contact, sweet = 0, la = null, spray = 0;
      if (manual && swing.mode === "tap") {
        // 9 Innings風：タイミングとスワイプの種類で打つ
        const t = Math.abs(swing.timing);
        const win = 40 + b.meet * 0.5;                       // ちょうど良いタイミングの幅（ms）
        const tf = t <= win ? 1 : t >= 150 ? 0 : 1 - (t - win) / (150 - win);
        let pc = (inZ ? 0.84 : 0.55) + (b.meet - 50) * 0.0042 - (pt.speed - 140) * 0.0045 - pt.brk * 0.022 - (Math.hypot(pt.x, pt.y) > 1.6 ? 0.15 : 0);
        if (swing.power) pc *= 0.8;
        contact = R.rand() < clamp(pc, 0.3, 0.97) * tf;
        if (contact) {
          if (R.rand() < (inZ ? 0.36 : 0.5) + (t > win ? 0.22 : 0)) res.call = "foul";
          sweet = clamp(0.5 + R.n() * 0.22 + (b.meet - 50) * 0.004 + (1 - Math.min(1, t / win)) * 0.25 - pt.brk * 0.012 - (inZ ? 0 : 0.15), 0, 1.15);
          const pullSign = b.bats === "左" ? 1 : -1;            // 引っ張る方向（-1=三塁線側）
          spray = pullSign * clamp(-swing.timing / 90, -1.2, 1.2);
          if (swing.type === "pull") spray += pullSign * 0.6;
          if (swing.type === "oppo") spray -= pullSign * 0.6;
          la = swing.type === "upper" ? 0.45 : swing.type === "down" ? -0.45 : 0; // 打ち上げ・たたきつけ
          res.power = !!swing.power;
        }
      } else if (manual) {
        const r = 0.28 + b.meet * 0.0042;             // ミートカーソルの半径（旧方式）
        const d = Math.hypot(swing.cx - pt.x, swing.cy - pt.y);
        const t = Math.abs(swing.timing);
        if (d > r + BALL_R || t > 160) contact = false;
        else {
          contact = true;
          const spot = 1 - d / (r + BALL_R);
          const tf = t < 30 ? 1 : t < 90 ? 1 - (t - 30) / 120 : 0.5 - (t - 90) / 140;
          sweet = clamp(spot * 0.75 + tf * 0.45, 0, 1.15);
          if (t > 95 || spot < 0.12) { res.call = "foul"; }
          la = clamp((pt.y - swing.cy) / r, -1, 1) * 0.6;
          spray = clamp(-swing.timing / 90, -1.2, 1.2) * (b.bats === "左" ? -1 : 1);
        }
      } else {
        const velo = pt.speed;
        let pc = (inZ ? K.pcZ : K.pcO) + this.lvAdj(this.half) * 0.03 + (b.meet - 50) * 0.0042 - (velo - 140) * K.pcV - pt.brk * K.pcB;
        pc -= (Math.hypot(pt.x, pt.y) > 1.6 ? 0.15 : 0);
        contact = R.rand() < clamp(pc, 0.35, 0.97);
        if (contact) {
          if (R.rand() < (inZ ? 0.45 : 0.55)) res.call = "foul";
          sweet = clamp(K.sw0 + R.n() * 0.28 + (b.meet - 50) * 0.004 - (p.control - 50) * 0.0015 - pt.brk * 0.015 - (inZ ? 0 : 0.15), 0, 1.15);
          la = 0; spray = R.n() * 0.6;
        }
      }
      if (!contact) {
        res.call = "swstrike"; this.strikes++; res.text = `${head} 空振り`;
        return this.finishPitch(res);
      }
      if (res.call === "foul") {
        res.text = `${head} ファウル`;
        if (this.strikes < 2) this.strikes++;
        return this.finishPitch(res);
      }
      // 打撃妨害（捕手のミットにバットが当たる）
      if (R.rand() < 0.0007) {
        res.call = "ci"; res.text = `${head} 打撃妨害`;
        return this.finishPitch(res);
      }
      res.call = "inplay";
      res.batted = this.battedBall(b, sweet, la, spray, pt, res.power);
      if (res.batted.foul) {
        res.foulPlay = res.batted; res.batted = null;
        res.call = "foul"; res.text = `${head} ファウル`;
        if (this.strikes < 2) this.strikes++;
        return this.finishPitch(res);
      }
      res.text = `${head} → ${res.batted.text}`;
      return this.finishPitch(res);
    }

    autoSwing(pt, inZ) {
      const b = this.effB();
      const eye = SK && SK.has(b, "選球眼") ? 0.03 : 0;
      let ps;
      if (inZ) {
        ps = 0.66 + (Math.hypot(pt.x, pt.y) < 0.5 ? 0.12 : 0);
        if (this.strikes === 2) ps = 0.88;
        if (this.balls === 3 && this.strikes === 0) ps = 0.25;
      } else {
        ps = 0.19 - eye - this.lvAdj(this.half) * 0.025 + pt.brk * 0.02 - (b.meet - 50) * 0.003 - (Math.hypot(pt.x, pt.y) > 1.7 ? 0.18 : 0);
        if (this.strikes === 2) ps += 0.12;
        if (this.balls === 3) ps -= 0.1;
      }
      return R.rand() < clamp(ps, 0.02, 0.95);
    }

    // 打球の結果：打球速度・角度・方向を決め、守備と走塁は PlaySim で物理的に計算する
    battedBall(b, sweet, laAdj, spray, pt, power) {
      // 芯からのずれ：下を打つと上がり、上を打つとゴロ。ずれるほど打球は弱い
      const q = clamp(sweet, 0, 1.15);
      const miss = R.n() * (1.2 - Math.min(q, 1.05)) * K.missSd + (laAdj || 0) + (pt.y < -0.5 ? -0.12 : pt.y > 0.5 ? 0.1 : 0) + (b.traj - 2.5) * 0.08;
      const la = clamp(K.laBase + miss * K.laK + R.n() * 5, -40, 85);
      const ev = K.ev0 + q * K.evQ + (b.power - 50) * K.evP - Math.abs(miss) * K.evMiss + R.n() * 5 + (power ? 7 : 0);     // 打球速度 km/h
      const dir = clamp(spray + R.n() * 0.25, -1.45, 1.45); // -1=三塁線 +1=一塁線（±1.1より外はファウル）
      return this.runPlay({ ev, la, ang: dir * 0.71 });
    }
    playInput(o) {
      const fielders = {};
      // その守備位置の守備適性を守備力として渡す（本来の位置でなければ下がる）。スローイングは送球の正確さ
      for (const k of ["P", "C", "1B", "2B", "3B", "SS", "LF", "CF", "RF"]) { const f = this.fielder(k); if (!f) { fielders[k] = f; continue; } const md = SK ? SK.fielderMods(f) : {}; fielders[k] = Object.assign({}, f, { field: clamp(fieldAt(f, k) + (md.field || 0), 1, 100), thr: clamp((f.throw || 50) + (md.throw || 0), 1, 100), arm: clamp(f.arm + (md.arm || 0), 1, 100), catch: clamp(f.catch + (md.catch || 0), 1, 100) }); }
      return Object.assign({
        batter: this.batter, bases: this.bases.slice(), outs: this.outs, fielders, park: this.park, posOv: this.shiftPos(),
        running: this.strategy === "steal" || this.strategy === "hitrun",
        seed: Math.floor(R.rand() * 2147483647),
      }, o);
    }
    runPlay(o, overrides) {
      const inp = this.playInput(o);
      const P = root.PlaySim || (typeof require !== "undefined" ? require("./play.js") : null);
      const pl = P.simulate(Object.assign({}, inp, { overrides }));
      pl.input = inp;
      return pl;
    }

    bunt(pt, res, head) {
      res.call = "bunt";
      const inZ = res.inZone;
      if (!inZ && R.rand() < 0.7) { res.call = "ball"; this.balls++; res.text = `${head} バント見送り ボール`; return res; }
      if (R.rand() < 0.2) { res.call = "foul"; this.strikes++; res.text = `${head} バントファウル`; if (this.strikes >= 3) res.text += "（スリーバント失敗）"; return res; }
      const b = this.batter;
      const side = R.rand() < 0.62 ? -1 : 1;
      const pl = this.runPlay({ bunt: true, ev: 42 + R.rand() * 26 - (b.meet - 50) * 0.08, la: -22 + R.rand() * 16, ang: side * (0.25 + R.rand() * 0.42) });
      if (pl.foul) { res.call = "foul"; this.strikes++; res.text = `${head} バントファウル`; if (this.strikes >= 3) res.text += "（スリーバント失敗）"; return res; }
      res.call = "inplay";
      res.batted = pl;
      res.text = `${head} → ${pl.text}`;
      return res;
    }

    // 自分で投げるときの狙いの枠の半分の大きさ（ゾーンの半幅＝1）。
    // 制球 S（95）で9分割した1枠の面積の4分の1（一辺1/3）、G（10）でゾーンがほぼ埋まる（一辺1.8）。疲れると広がり、マウンドへ行った後は狭まる
    aimHalf(p) {
      p = p || this.pitcher;
      const c = Math.max(0, Math.min(100, p.control));
      let h = 0.9 - (c - 10) / 85 * (0.9 - 1 / 6);
      h = Math.max(0.15, Math.min(0.92, h));
      h *= 1 + this.tiredness(p) * 0.012;
      if (this.calm && this.calm.pid === p.id) h *= K.calmK;
      return h;
    }
    // マウンドへ行く（タイム）：1試合 K.visitMax 回まで。投手は次の3人の間、少し落ち着く（制球が良くなる）
    visitsLeft(side) { this.visits = this.visits || [0, 0]; return K.visitMax - this.visits[side]; }
    moundVisit(side) {
      if (this.visitsLeft(side) <= 0) return false;
      this.visits[side]++;
      this.calm = { pid: this.pitcher.id, left: 3 };
      this.emit(`タイム：${this.side[side].team.short}の投手コーチがマウンドへ（残り${this.visitsLeft(side)}回）`, "info");
      return true;
    }
    // 盗塁の計画：投げる前に（コースが決まった時点で）走者と守備の時間をすべて決めておく。画面の動きもこの時間で動かす
    planSteal(pt) {
      this.stealPlan = null;
      if (!(this.strategy === "steal" || this.strategy === "hitrun")) return null;
      const r = this.bases[0] && !this.bases[1] ? 0 : this.bases[1] && !this.bases[2] ? 1 : -1;
      if (r < 0) return null;
      const runner = this.bases[r], c = this.fielder("C");
      const m = stealModel({ runner, catcher: c, pitcher: this.pitcher, pt, from: r });
      const cover = r === 1 ? "3B" : (this.batter && this.batter.bats === "左" ? "SS" : "2B");   // 右打者なら二塁手、左打者なら遊撃手が二塁に入る
      return (this.stealPlan = Object.assign(m, { from: r, runner, cover, pt }));
    }
    tryStealOnPitch(res) {
      let s = this.stealPlan;
      if (!s || s.pt !== res.pitch) s = this.planSteal(res.pitch);
      this.stealPlan = null;
      if (!s) return;
      res.steal = { from: s.from, runner: s.runner, ok: !s.out, out: s.out, truth: s.truth, margin: s.margin, plan: s };
    }

    // 一球の後処理（カウント・アウト・走者）
    finishPitch(res) {
      const b = this.batter, p = this.pitcher, ps = this.ps(p), sb = this.st(b);
      const pt = res.pitch;
      // 盗塁（打球がなかった場合のみ有効。ファウルは戻る。四球で押し出される走者は盗塁にならない）
      if (res.steal) {
        const s = res.steal;
        const forced = this.balls >= 4 && (s.from === 0 || this.bases[0]);
        if (res.call === "inplay" || res.call === "hbp" || res.call === "ci" || res.call === "foul" || forced) {
          s.void = true;
        } else {
          s.applied = true;
          if (!res.stealBefore) { res.stealBefore = this.snapshot(); res.textBase = res.text; }
          if (!s.out) {
            this.bases[s.from + 1] = s.runner; this.bases[s.from] = null; this.st(s.runner).sb++;
            res.text += `／${s.runner.name} 盗塁成功`;
          } else {
            this.bases[s.from] = null; this.outs++; ps.outs++;
            res.text += `／${s.runner.name} 盗塁失敗`;
          }
        }
        if (this.strategy === "steal" || this.strategy === "hitrun") this.strategy = null;
      }
      this.emit(res.text, res.call === "inplay" ? "result" : "pitch");
      if (this.checkThirdOut(res)) return res;

      if (res.call === "ci") {
        sb.pa++; ps.bf++; this.def.errors++;
        this.emit(`${b.name} 打撃妨害で出塁`, "result");
        this.walk(false, true); this.afterPA(); res.paEnd = true; return res;
      }
      if (res.call === "hbp") { this.emit(`${b.name} 死球`, "result"); this.walk(false); this.afterPA(); res.paEnd = true; return res; }
      if (this.balls >= 4) { this.emit(`${b.name} 四球`, "result"); this.walk(false); this.afterPA(); res.paEnd = true; return res; }
      if (this.strikes >= 3) {
        sb.pa++; sb.ab++; sb.k++; ps.k++; ps.bf++;
        // 振り逃げ：一塁が空いているか2アウトで、捕手が第3ストライクを捕れなかったとき
        const c = this.fielder("C");
        const canRun = !this.bases[0] || this.outs === 2;
        const pDrop = 0.006 + (pt && pt.y < -1.1 ? 0.07 : 0) * (pt && pt.brk >= 3 ? 1 : 0.4) + (c ? (55 - c.catch) * 0.0002 : 0);
        if (res.call !== "bunt" && canRun && R.rand() < pDrop) {
          res.dropped = true;
          const safe = R.rand() < 0.3;
          if (safe) {
            this.emit(`${b.name} 三振（振り逃げで一塁へ）`, "result");
            res.paEnd = true;
            this.walk(false, true, true);
            this.afterPA(); return res;
          }
          this.emit(`${b.name} 振り逃げ失敗（捕手から一塁へ送球）`, "result");
        } else this.emit(`${b.name} 三振`, "result");
        this.outs++; ps.outs++;
        res.paEnd = true;
        if (!this.checkThirdOut(res)) this.afterPA();
        return res;
      }
      if (res.call === "inplay") { this.applyBatted(res); res.paEnd = true; return res; }
      // 暴投・捕逸：走者が1つ進む
      if (this.bases.some(x => x) && (res.call === "ball" || res.call === "strike" || res.call === "swstrike")) {
        const c = this.fielder("C");
        const low = pt && pt.y < -1.15, wide = pt && Math.abs(pt.x) > 1.5;
        const pWP = 0.0022 + (low ? 0.028 * (pt.brk >= 3 ? 1 : 0.35) : 0) + (wide ? 0.006 : 0);
        const pPB = 0.0006 + (c ? (55 - c.catch) * 0.00002 : 0);
        const r = R.rand();
        if (r < pWP + pPB) {
          const kind = r < pWP ? "暴投" : "捕逸";
          res.wp = kind;
          this.emit(`${kind}`, "result");
          res.text += `／${kind}`;
          this.advanceAll(1, kind);
          if (this.checkWalkoff()) res.paEnd = true;
        }
      }
      return res;
    }

    // 全走者が n 個進む（ボーク・暴投など。打者は動かない）
    advanceAll(n, why) {
      for (let i = 2; i >= 0; i--) {
        const r = this.bases[i]; if (!r) continue;
        const nb = i + n;
        this.bases[i] = null;
        if (nb >= 3) this.score(r, null, true);
        else this.bases[nb] = r;
      }
    }

    checkThirdOut(res) {
      if (this.outs >= 3) { this.endHalf(); res.paEnd = true; return true; }
      return false;
    }

    walk(intentional, notBB, already) {
      const b = this.batter, ps = this.ps(this.pitcher), sb = this.st(b);
      if (!notBB) { sb.pa++; sb.bb++; ps.bb++; ps.bf++; }
      // 押し出し
      if (this.bases[0]) {
        if (this.bases[1]) {
          if (this.bases[2]) this.score(this.bases[2], b);
          this.bases[2] = this.bases[1];
        }
        this.bases[1] = this.bases[0];
      }
      this.bases[0] = b;
    }

    score(runner, batter, noRbi) {
      this.off.runs++;
      this.off.lineScore[this.off.lineScore.length - 1]++;
      this.runsThisHalf++;
      this.ps(this.pitcher).r++;
      this.st(runner).r++;
      if (batter && !noRbi) this.st(batter).rbi++;
      this.emit(`${runner.name} ホームイン（${this.side[0].runs}-${this.side[1].runs}）`, "score");
    }

    // 状態の保存と復元（リクエストで判定が覆ったときに使う）
    snapshot() {
      return {
        outs: this.outs, balls: this.balls, strikes: this.strikes, bases: this.bases.slice(),
        inning: this.inning, half: this.half, over: this.over, winner: this.winner, runsThisHalf: this.runsThisHalf,
        side: this.side.map(x => ({ bat: x.bat, runs: x.runs, hits: x.hits, errors: x.errors, lineScore: x.lineScore.slice() })),
        stats: [...this.stats].map(([k, v]) => [k, Object.assign({}, v)]),
        pitchStats: [...this.pitchStats].map(([k, v]) => [k, Object.assign({}, v)]),
        logLen: this.log.length, strategy: this.strategy,
      };
    }
    restore(sn) {
      Object.assign(this, { outs: sn.outs, balls: sn.balls, strikes: sn.strikes, bases: sn.bases.slice(), inning: sn.inning, half: sn.half, over: sn.over, winner: sn.winner, runsThisHalf: sn.runsThisHalf, strategy: sn.strategy });
      sn.side.forEach((x, i) => Object.assign(this.side[i], { bat: x.bat, runs: x.runs, hits: x.hits, errors: x.errors, lineScore: x.lineScore.slice() }));
      this.stats = new Map(sn.stats.map(([k, v]) => [k, Object.assign({}, v)]));
      this.pitchStats = new Map(sn.pitchStats.map(([k, v]) => [k, Object.assign({}, v)]));
      this.log.length = sn.logLen;
    }

    applyBatted(res) {
      const B = res.batted;
      res.before = this.snapshot();
      res.requestable = (B.calls || []).filter(c => Math.abs(c.margin) < 0.2);
      this.applyPlay(B);
    }

    applyPlay(B) {
      const b = this.batter, ps = this.ps(this.pitcher), sb = this.st(b), off = this.off;
      sb.pa++; ps.bf++;
      const byKey = k => k === "B" ? b : this.bases[k - 1];
      const noAB = B.sf || B.sac;
      if (!noAB) sb.ab++;
      if (B.sf) this.emit("犠牲フライ", "result");
      if (B.dp && B.type === "ground") this.emit("併殺打", "result");
      if (B.infieldFly) this.emit("インフィールドフライ（打者アウト）", "result");
      // 得点（サヨナラは勝ち越した時点で終わり）
      const walkoffInning = this.half === 1 && this.inning >= this.regIn;
      let winner = null;
      const scored = [];
      for (const k of B.scored) {
        if (B.type !== "hr" && winner) break;
        const r = byKey(k);
        scored.push(k);
        const rbi = !(B.dp && B.type === "ground") && !(B.error && !B.hitBases && k !== "B" && B.outsMade.length === 0);
        this.score(r, b, !rbi);
        if (walkoffInning && !winner && this.side[1].runs > this.side[0].runs) winner = k;
      }
      // 安打
      let hb = B.hitBases || 0;
      if (B.error && !B.hitBases) { this.def.errors++; }
      else if (B.error) this.def.errors++;
      if (winner && B.type !== "hr" && hb > 0) {
        const wb = winner === "B" ? 0 : winner;
        hb = Math.max(1, Math.min(hb, 4 - wb));
      }
      if (hb > 0 && !B.sac) {
        sb.h++; ps.h++; off.hits++;
        if (hb === 2) sb.d2++; if (hb === 3) sb.d3++;
        if (hb === 4) { sb.hr++; ps.hr++; }
      }
      // アウト
      const nOut = B.outsMade.length;
      this.outs += nOut; ps.outs += nOut;
      // 塁
      if (winner && B.type !== "hr") {
        // 試合終了：走者の位置はそのまま
      } else if (this.outs < 3) this.bases = B.final.slice();
      if (this.outs >= 3) { this.endHalf(); return; }
      if (this.checkWalkoff()) return;
      this.afterPA();
    }

    // リクエスト：判定 callIdx を見直す。覆れば結果をやり直す
    review(res, callIdx) {
      const c = res.batted.calls[callIdx];
      if (!c) return null;
      const overturn = c.out !== c.truth;
      if (!overturn) return { overturned: false, call: c };
      const ov = {};
      for (let i = 0; i < callIdx; i++) ov[i] = res.batted.calls[i].out;
      ov[callIdx] = c.truth;
      this.restore(res.before);
      const inp = res.batted.input;
      const P = root.PlaySim || require("./play.js");
      const nb = P.simulate(Object.assign({}, inp, { overrides: ov }));
      nb.input = inp;
      this.emit(`リクエスト：判定が覆り${c.truth ? "アウト" : "セーフ"}（${nb.text}）`, "result");
      res.batted = nb;
      this.applyPlay(nb);
      return { overturned: true, call: c, play: nb };
    }

    // 盗塁のリクエスト：判定が覆れば、盗塁を処理する前に戻してやり直す
    reviewSteal(res) {
      const s = res.steal;
      if (!s || !s.applied || !res.stealBefore) return null;
      if (s.out === s.truth) return { overturned: false };
      this.restore(res.stealBefore);
      res.text = res.textBase; s.out = s.truth; s.ok = !s.out; s.reviewed = true;
      this.finishPitch(res);
      this.emit(`リクエスト：判定が覆り${s.out ? "アウト" : "セーフ"}`, "result");
      return { overturned: true };
    }

    checkWalkoff() {
      if (this.half === 1 && this.inning >= this.regIn && this.side[1].runs > this.side[0].runs) {
        this.endGame("サヨナラ");
        return true;
      }
      return false;
    }

    afterPA() {
      if (this.over) return;
      if (this.checkWalkoff()) return;
      this.off.bat = (this.off.bat + 1) % 9;
      this.startPA();
    }

    endHalf() {
      this.emit(`チェンジ`, "info");
      const [a, h] = [this.side[0].runs, this.side[1].runs];
      if (this.half === 0 && this.inning >= this.regIn && h > a) { this.side[1].lineScore.push("X"); this.endGame(); return; }
      if (this.half === 1 && this.inning >= this.regIn && a !== h) { this.endGame(); return; }
      if (this.half === 1 && this.inning >= this.maxInning) { this.endGame("引き分け"); return; }
      this.off.bat = (this.off.bat + 1) % 9;
      if (this.half === 0) { this.half = 1; this.side[1].lineScore.push(0); }
      else { this.half = 0; this.inning++; this.side[0].lineScore.push(0); }
      this.startHalf();
    }

    endGame(kind) {
      this.over = true;
      const [a, h] = [this.side[0].runs, this.side[1].runs];
      const w = a > h ? 0 : h > a ? 1 : -1;
      this.winner = w;
      this.emit(`試合終了 ${this.teams[0].short} ${a} - ${h} ${this.teams[1].short}${kind ? "（" + kind + "）" : ""}`, "end");
    }

    // CPUが判断する一球（攻守とも自動）
    autoPitch() {
      if (this.over) return null;
      this.cpuDefense();
      this.cpuOffense();
      const sel = this.cpuPitchChoice();
      const pt = this.preparePitch(sel);
      return this.resolvePitch(pt, null);
    }
  }

  const api = { K, STEAL, stealModel, skillOf, fieldAt, aptKey, tiredCopy, FATIGUE, Game, autoLineup, autoStarter, PITCH_TYPES, GRID, ZONE_R, BALL_R, POS_NAME, FIELD_POS, R, courseName };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Engine = api;
})(typeof window !== "undefined" ? window : globalThis);
