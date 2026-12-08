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

  // ---------------- チーム・オーダー ----------------
  function batScore(p) { return p.meet * 0.5 + p.power * 0.5; }

  function autoLineup(team) {
    const bats = team.players.filter(p => p.type === "batter");
    const used = new Set();
    const choose = (cands, scoreFn) => {
      const c = cands.filter(p => !used.has(p.id)).sort((a, b) => scoreFn(b) - scoreFn(a))[0];
      if (c) used.add(c.id);
      return c;
    };
    const fit = (p, pos) => p.pos === pos || (p.subPos || []).includes(pos);
    const defScore = p => batScore(p) * 0.7 + (p.field + p.arm + p.catch) / 3 * 0.3;
    const lineup = [];
    const posOrder = ["C", "SS", "2B", "3B", "1B"];
    for (const pos of posOrder) {
      let p = choose(bats.filter(x => fit(x, pos)), defScore);
      if (!p) p = choose(bats, defScore);
      lineup.push({ player: p, pos });
    }
    const ofs = [];
    for (let i = 0; i < 3; i++) {
      let p = choose(bats.filter(x => fit(x, "OF")), defScore);
      if (!p) p = choose(bats, defScore);
      ofs.push(p);
    }
    ofs.sort((a, b) => (b.speed + b.field) - (a.speed + a.field));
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

  function autoStarter(team, exclude) {
    return team.players.filter(p => p.type === "pitcher" && p.role === "先発" && p.id !== exclude)
      .sort((a, b) => b.ovr - a.ovr)[0];
  }

  // ---------------- 試合 ----------------
  class Game {
    constructor(opts) {
      this.teams = [opts.away, opts.home]; // 0=先攻(ビジター), 1=後攻(ホーム)
      this.side = [0, 1].map(i => {
        const t = this.teams[i];
        const order = (opts.lineups && opts.lineups[i]) || autoLineup(t);
        const sp = (opts.starters && opts.starters[i]) || autoStarter(t);
        const inGame = new Set(order.map(o => o.player.id).concat([sp.id]));
        return {
          team: t,
          order: order.map(o => ({ player: o.player, pos: o.pos })),
          pitcher: sp,
          used: new Set(inGame),
          bench: t.players.filter(p => p.type === "batter" && !inGame.has(p.id)),
          bullpen: t.players.filter(p => p.type === "pitcher" && p.id !== sp.id),
          bat: 0,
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
      this.maxInning = opts.maxInning || 12;
      for (const s of this.side) this.initPitcher(s.pitcher);
      this.side.forEach(s => s.lineScore.push(0));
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
      const b = this.batter;
      this.emit(`${this.off.bat + 1}番 ${POS_NAME[this.off.order[this.off.bat].pos]} ${b.name}`, "batter");
    }

    // --- CPUの作戦と采配 ---
    cpuOffense() {
      if (this.strategy) return;
      const b = this.batter, r1 = this.bases[0], r2 = this.bases[1];
      if (r1 && !r2 && !this.bases[2] && this.paPitch === 0 && r1.speed >= 75 && this.outs < 2 && R.rand() < 0.25) {
        this.strategy = "steal"; return;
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
      const closer = d.bullpen.find(x => x.role === "抑え" && !d.used.has(x.id));
      if (this.inning >= 9 && lead >= 1 && lead <= 3 && closer && p.role !== "抑え" && this.outs === 0 && this.balls === 0 && this.strikes === 0 && this.bases.every(x => !x)) change = true;
      if (this.inning === 8 && lead >= 0 && lead <= 3 && p.role === "先発" && s.pc > 85 && this.outs === 0) change = true;
      if (!change) return;
      const avail = d.bullpen.filter(x => !d.used.has(x.id));
      if (!avail.length) return;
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
      const p = this.pitcher;
      const tired = this.tiredness(p);
      const ptype = PITCH_TYPES[sel.type];
      const brk = sel.type === "ストレート" ? 0 : (p.pitches.find(x => x.name === sel.type) || { brk: 2 }).brk;
      const g = gauge == null ? 1 : gauge; // 1=普通。小さいほど狙い通り
      const sd = (0.2 + (100 - p.control) * 0.0075 + tired * 0.012) * g;
      const x = sel.tx + R.n() * sd;
      const y = sel.ty + R.n() * sd;
      const sign = p.throws === "左" ? -1 : 1;
      const speed = Math.round(p.velo + ptype.spd - tired * 0.12 + R.n() * 1.2);
      return {
        type: sel.type, brk, tx: sel.tx, ty: sel.ty, x, y, speed,
        dx: ptype.dx * sign * (0.25 + brk * 0.08), dy: (ptype.dy) * (0.25 + brk * 0.08) + (sel.type === "ストレート" ? 0.1 : 0),
        flight: 18.44 / (speed / 3.6) * 1000, // ミリ秒
      };
    }

    inZone(pt) { return Math.abs(pt.x) <= ZONE_R + BALL_R * 0.5 && Math.abs(pt.y) <= ZONE_R + BALL_R * 0.5; }

    // swing: null=自動判断, {swing:false} 見送り, {swing:true, cx, cy, timing(ms, +が遅い)} 手動
    resolvePitch(pt, swing) {
      if (this.over) return null;
      const p = this.pitcher, b = this.batter, ps = this.ps(p);
      ps.pc++; this.paPitch++;
      const inZ = this.inZone(pt);
      const res = { pitch: pt, inZone: inZ, call: null, batted: null, text: "" };
      const head = `${pt.type} ${pt.speed}km ${courseName(pt.x, pt.y, b.bats)}`;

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
          la = 3 + b.traj * 4 + R.n() * 22 + (pt.y < -0.5 ? -5 : pt.y > 0.5 ? 4 : 0) + (swing.type === "upper" ? 13 : swing.type === "down" ? -13 : 0);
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
          la = 12 + (pt.y - swing.cy) / r * 28 + R.n() * 6;
          spray = clamp(-swing.timing / 90, -1.2, 1.2) * (b.bats === "左" ? -1 : 1);
        }
      } else {
        const velo = pt.speed;
        let pc = (inZ ? 0.82 : 0.52) + (b.meet - 50) * 0.0042 - (velo - 140) * 0.0045 - pt.brk * 0.022 + (p.type ? 0 : 0);
        pc -= (Math.hypot(pt.x, pt.y) > 1.6 ? 0.15 : 0);
        contact = R.rand() < clamp(pc, 0.35, 0.97);
        if (contact) {
          if (R.rand() < (inZ ? 0.45 : 0.55)) res.call = "foul";
          sweet = clamp(0.55 + R.n() * 0.28 + (b.meet - 50) * 0.004 - (p.control - 50) * 0.0015 - pt.brk * 0.015 - (inZ ? 0 : 0.15), 0, 1.15);
          la = null; spray = R.n() * 0.6;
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
      res.call = "inplay";
      res.batted = this.battedBall(b, sweet, la, spray, pt, res.power);
      res.text = `${head} → ${res.batted.text}`;
      return this.finishPitch(res);
    }

    autoSwing(pt, inZ) {
      const b = this.batter;
      let ps;
      if (inZ) {
        ps = 0.66 + (Math.hypot(pt.x, pt.y) < 0.5 ? 0.12 : 0);
        if (this.strikes === 2) ps = 0.88;
        if (this.balls === 3 && this.strikes === 0) ps = 0.25;
      } else {
        ps = 0.19 + pt.brk * 0.02 - (b.meet - 50) * 0.003 - (Math.hypot(pt.x, pt.y) > 1.7 ? 0.18 : 0);
        if (this.strikes === 2) ps += 0.12;
        if (this.balls === 3) ps -= 0.1;
      }
      return R.rand() < clamp(ps, 0.02, 0.95);
    }

    // 打球の結果
    battedBall(b, sweet, la, spray, pt, power) {
      const ev = 125 + sweet * 40 + (b.power - 50) * 0.32 + R.n() * 5 + (power ? 9 : 0);     // 打球速度 km/h
      if (la == null) la = 3 + b.traj * 4 + R.n() * 24 + (pt.y < -0.5 ? -5 : pt.y > 0.5 ? 4 : 0);
      la = clamp(la, -30, 80);
      const dir = clamp(spray + R.n() * 0.25, -1.3, 1.3); // -1=三塁線 +1=一塁線
      const kind = la < 10 ? "ゴロ" : la < 25 ? "ライナー" : la < 50 ? "フライ" : "ポップフライ";
      const rad = la * Math.PI / 180;
      const dist = Math.max(5, (ev - 100) * 1.76 * Math.sqrt(Math.max(0.05, Math.sin(2 * Math.max(rad, 0.05)))) * (la < 10 ? 0.45 : 1));
      const field = dir < -0.33 ? "L" : dir > 0.33 ? "R" : "C";
      const fence = FENCE[field] + Math.abs(dir) * 0; // 左右は100m、中堅122m（中間は補間）
      const fenceD = 100 + (1 - Math.min(1, Math.abs(dir))) * 22;
      const defAvg = pos => { const f = this.fielder(pos); return f ? (f.field + f.catch) / 2 : 50; };
      const B = { ev, la, dir, dist, kind, field };
      let out = false, bases = 0, fielderPos;

      const ofPos = field === "L" ? "LF" : field === "R" ? "RF" : "CF";
      const ifPos = dir < -0.55 ? "3B" : dir < 0 ? "SS" : dir < 0.55 ? "2B" : "1B";

      if (kind === "ゴロ") {
        fielderPos = ifPos;
        const df = defAvg(ifPos);
        let ph = 0.19 + (ev - 140) * 0.0065 + (b.speed - 50) * 0.002 - (df - 55) * 0.003;
        if (R.rand() < clamp(ph, 0.05, 0.6)) { bases = (Math.abs(dir) > 0.8 && ev > 145 && R.rand() < 0.4) ? 2 : 1; fielderPos = ofPos; }
        else out = true;
      } else if (kind === "ライナー") {
        fielderPos = dist > 55 ? ofPos : ifPos;
        const df = defAvg(fielderPos);
        const ph = 0.55 + (ev - 140) * 0.006 - (df - 55) * 0.003;
        if (R.rand() < clamp(ph, 0.25, 0.85)) {
          bases = dist > 50 ? (R.rand() < 0.38 + (b.speed > 75 ? 0.15 : 0) ? 2 : 1) : 1;
          if (bases === 2 && b.speed >= 70 && R.rand() < 0.08) bases = 3;
        } else out = true;
      } else if (kind === "フライ") {
        fielderPos = dist > 45 ? ofPos : ifPos;
        if (dist >= fenceD) { bases = 4; }
        else {
          const df = defAvg(fielderPos);
          const ph = dist > fenceD - 12 ? 0.42 : dist > 70 ? 0.14 : 0.05;
          if (R.rand() < clamp(ph - (df - 55) * 0.003, 0.02, 0.6)) {
            bases = dist > fenceD - 12 ? (b.speed >= 70 && R.rand() < 0.2 ? 3 : 2) : 1;
          } else out = true;
        }
      } else { fielderPos = ifPos; out = R.rand() < 0.985; if (!out) bases = 1; }

      // 失策
      let error = false;
      if (out) {
        const f = this.fielder(fielderPos);
        const pe = 0.012 + (f ? (55 - f.catch) * 0.0004 : 0);
        if (R.rand() < clamp(pe, 0.002, 0.04)) { error = true; out = false; bases = 1; }
      }
      B.out = out; B.bases = bases; B.error = error; B.fielder = fielderPos;
      const fn = POS_NAME[fielderPos];
      if (error) B.text = `${fn}${kind === "ゴロ" ? "ゴロ" : "飛"}の失策`;
      else if (bases === 4) B.text = `ホームラン！（${Math.round(dist)}m）`;
      else if (out) B.text = kind === "ゴロ" ? `${fn}ゴロ` : kind === "ライナー" ? `${fn}直` : `${fn}飛`;
      else B.text = ["", `${fn}安`, `${fn}二塁打`, `${fn}三塁打`][bases];
      return B;
    }

    bunt(pt, res, head) {
      const b = this.batter;
      res.call = "bunt";
      const inZ = res.inZone;
      if (!inZ && R.rand() < 0.7) { res.call = "ball"; this.balls++; res.text = `${head} バント見送り ボール`; this.strategy = this.strategy; return res; }
      const r = R.rand();
      if (r < 0.22) { res.call = "foul"; if (this.strikes < 2) this.strikes++; else { this.strikes++; } res.text = `${head} バントファウル`; if (this.strikes >= 3) res.text += "（スリーバント失敗）"; return res; }
      res.call = "inplay";
      if (r < 0.86) res.batted = { kind: "バント", out: true, bases: 0, sac: true, text: "送りバント成功", fielder: "P" };
      else if (r < 0.95) res.batted = { kind: "バント", out: true, bases: 0, lead: true, text: "バント失敗（先の走者アウト）", fielder: "P" };
      else res.batted = { kind: "バント", out: false, bases: 1, text: "バントヒット", fielder: "3B" };
      res.text = `${head} → ${res.batted.text}`;
      return res;
    }

    tryStealOnPitch(res) {
      const r = this.bases[0] && !this.bases[1] ? 0 : this.bases[1] && !this.bases[2] ? 1 : -1;
      if (r < 0) return;
      const runner = this.bases[r];
      const c = this.fielder("C");
      const ps = clamp(0.6 + (runner.speed - 50) * 0.011 - ((c ? c.arm : 55) - 55) * 0.008 - (r === 1 ? 0.08 : 0), 0.2, 0.95);
      res.steal = { from: r, runner, ok: R.rand() < ps };
    }

    // 一球の後処理（カウント・アウト・走者）
    finishPitch(res) {
      const b = this.batter, p = this.pitcher, ps = this.ps(p), sb = this.st(b);
      // 盗塁（打球がなかった場合のみ有効）
      if (res.steal && res.call !== "inplay" && res.call !== "hbp") {
        const s = res.steal;
        if (s.ok) {
          this.bases[s.from + 1] = s.runner; this.bases[s.from] = null; this.st(s.runner).sb++;
          res.text += `／${s.runner.name} 盗塁成功`;
        } else {
          this.bases[s.from] = null; this.outs++; ps.outs++;
          res.text += `／${s.runner.name} 盗塁失敗`;
        }
        if (this.strategy === "steal" || this.strategy === "hitrun") this.strategy = null;
      }
      this.emit(res.text, res.call === "inplay" ? "result" : "pitch");
      if (this.checkThirdOut(res)) return res;

      if (res.call === "hbp") { this.emit(`${b.name} 死球`, "result"); this.walk(false); this.afterPA(); res.paEnd = true; return res; }
      if (this.balls >= 4) { this.emit(`${b.name} 四球`, "result"); this.walk(false); this.afterPA(); res.paEnd = true; return res; }
      if (this.strikes >= 3) {
        sb.pa++; sb.ab++; sb.k++; ps.k++; ps.bf++;
        this.outs++; ps.outs++;
        this.emit(`${b.name} 三振`, "result");
        res.paEnd = true;
        if (!this.checkThirdOut(res)) this.afterPA();
        return res;
      }
      if (res.call === "inplay") { this.applyBatted(res); res.paEnd = true; }
      return res;
    }

    checkThirdOut(res) {
      if (this.outs >= 3) { this.endHalf(); res.paEnd = true; return true; }
      return false;
    }

    walk(intentional) {
      const b = this.batter, ps = this.ps(this.pitcher), sb = this.st(b);
      sb.pa++; sb.bb++; ps.bb++; ps.bf++;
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

    applyBatted(res) {
      const B = res.batted, b = this.batter, ps = this.ps(this.pitcher), sb = this.st(b);
      sb.pa++; ps.bf++;
      const [r1, r2, r3] = this.bases;
      const spd = r => (r ? r.speed : 50);
      if (B.sac) {
        this.outs++; ps.outs++;
        if (this.outs < 3) { if (r3) this.score(r3, b); this.bases = [null, r1, r2]; }
      } else if (B.lead) {
        sb.ab++; this.outs++; ps.outs++;
        this.bases = [b, r1 && r2 ? r1 : null, r3];
        if (r2 && !r1) this.bases[1] = r2;
      } else if (B.bases === 4) {
        sb.ab++; sb.h++; sb.hr++; ps.h++; ps.hr++; this.off.hits++;
        for (const r of [r3, r2, r1]) if (r) this.score(r, b);
        this.score(b, b);
        this.bases = [null, null, null];
      } else if (!B.out) {
        sb.ab++;
        if (!B.error) { sb.h++; ps.h++; this.off.hits++; if (B.bases === 2) sb.d2++; if (B.bases === 3) sb.d3++; }
        else this.def.errors++;
        const nb = [null, null, null];
        if (B.bases === 3) { for (const r of [r3, r2, r1]) if (r) this.score(r, b, B.error); nb[2] = b; }
        else if (B.bases === 2) {
          for (const r of [r3, r2]) if (r) this.score(r, b, B.error);
          if (r1) { if (R.rand() < 0.35 + (spd(r1) - 50) * 0.01) this.score(r1, b, B.error); else nb[2] = r1; }
          nb[1] = b;
        } else {
          if (r3) this.score(r3, b, B.error);
          if (r2) { if (B.kind !== "ゴロ" && R.rand() < 0.55 + (spd(r2) - 50) * 0.012 || (B.kind === "ゴロ" && R.rand() < 0.35)) this.score(r2, b, B.error); else nb[2] = r2; }
          if (r1) { if (!nb[2] && B.kind !== "ゴロ" && R.rand() < 0.2 + (spd(r1) - 50) * 0.01) nb[2] = r1; else nb[1] = r1; }
          nb[0] = b;
        }
        this.bases = nb;
      } else {
        // アウト
        sb.ab++;
        if (B.kind === "ゴロ") {
          if (r1 && this.outs < 2 && R.rand() < clamp(0.5 - (b.speed - 50) * 0.008, 0.15, 0.7)) {
            this.outs += 2; ps.outs += 2;
            this.emit(`併殺打`, "result");
            if (this.outs < 3) { if (r3) this.score(r3, b, true); this.bases = [null, null, r2 ? r2 : null]; if (r2) this.bases = [null, null, r2]; }
          } else {
            this.outs++; ps.outs++;
            if (this.outs < 3) {
              const nb = [null, null, null];
              if (r3) { if ((r1 && r2) || R.rand() < 0.5) this.score(r3, b); else nb[2] = r3; }
              if (r2) { if (r1 || R.rand() < 0.6) nb[2] = nb[2] || r2; else nb[1] = r2; }
              if (r1) nb[1] = r1;
              this.bases = nb;
            }
          }
        } else {
          this.outs++; ps.outs++;
          if (this.outs < 3 && B.kind === "フライ" && B.dist > 60) {
            if (r3 && R.rand() < clamp(0.55 + (B.dist - 70) * 0.012 + (spd(r3) - 50) * 0.008, 0.2, 0.97)) {
              this.score(r3, b); this.bases[2] = null; this.emit("犠牲フライ", "result");
            }
            if (r2 && !this.bases[2] && B.dist > 80 && R.rand() < 0.5) { this.bases[2] = r2; this.bases[1] = null; }
          }
        }
      }
      if (this.outs >= 3) { this.endHalf(); return; }
      if (this.checkWalkoff()) return;
      this.afterPA();
    }

    checkWalkoff() {
      if (this.half === 1 && this.inning >= 9 && this.side[1].runs > this.side[0].runs) {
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
      if (this.half === 0 && this.inning >= 9 && h > a) { this.side[1].lineScore.push("X"); this.endGame(); return; }
      if (this.half === 1 && this.inning >= 9 && a !== h) { this.endGame(); return; }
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

  const api = { Game, autoLineup, autoStarter, PITCH_TYPES, GRID, ZONE_R, BALL_R, POS_NAME, FIELD_POS, R, courseName };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Engine = api;
})(typeof window !== "undefined" ? window : globalThis);
