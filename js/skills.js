/* 特殊能力：一覧、実在選手への自動の付与（2026年成績から）、試合での効き方。
   ランク制はDが効果なしで1ランクごとに±3（Aで+9、Gで-9）。通常の特能は±5、金特は+15。 */
(function (root) {
  "use strict";
  const RANK = ["A", "B", "C", "D", "E", "F", "G"], RANK_D = { A: 9, B: 6, C: 3, D: 0, E: -3, F: -6, G: -9 };
  const L = {
    bat: {
      rank: ["チャンス", "対左投手", "盗塁", "走塁", "送球", "捕手"],
      plus: ["パワーヒッター", "アベレージヒッター", "広角打法", "プルヒッター", "流し打ち", "固め打ち", "初球○", "代打○", "サヨナラ男", "満塁男", "内野安打○", "バント職人", "選球眼", "カット打法", "ヘッドスライディング", "本塁突入", "守備職人", "高速チャージ", "球際の強さ", "ホーム死守"],
      minus: ["三振", "併殺", "エラー"],
      gold: ["フルスイング", "安打製造機", "勝負師", "左殺し", "韋駄天", "鉄壁", "キャノン砲", "扇の要"],
    },
    pit: {
      rank: ["対ピンチ", "対左打者", "打たれ強さ", "ノビ", "クイック", "回復"],
      plus: ["重い球", "奪三振", "尻上がり", "低め○", "球持ち○", "逃げ球", "緩急○", "牽制○", "リリース○", "勝ち運", "内角攻め", "根性"],
      minus: ["軽い球", "一発", "乱調", "スロースターター", "四球", "負け運"],
      gold: ["至宝の決め球", "ビタビタ", "豪腕", "鋼の身体", "火消し", "魔球", "不屈の心", "スタミナお化け"],
    },
  };
  const ALL_RANK = L.bat.rank.concat(L.pit.rank);
  // 特能の文字から（名前, ランク）を取り出す。例：「チャンスB」→ ["チャンス", "B"]
  function parse(s) { const m = /^(.*?)([A-G])$/.exec(s); if (m && ALL_RANK.includes(m[1])) return [m[1], m[2]]; return [s, null]; }
  // 選手の特能を調べる：rank(p, "チャンス") → -9〜+9、has(p, "パワーヒッター") → true/false
  function rank(p, base) { const s = (p && p.skills || []).find(x => x.startsWith(base)); if (!s) return 0; const r = parse(s)[1]; return r ? RANK_D[r] : 0; }
  const has = (p, name) => !!(p && p.skills && p.skills.includes(name));
  const kind = name => { for (const t of ["bat", "pit"]) for (const k of ["rank", "plus", "minus", "gold"]) if (L[t][k].includes(name)) return [t, k]; return [null, null]; };

  // 実在選手に成績から自動で付ける（手で付けた選手はそのまま）
  function autoAssign(p) {
    if (p.skills && p.skills.length) return;
    const s = p.stats || {}, k = [];
    if (p.type === "batter") {
      if ((s.pa || 0) >= 200) {
        if (s.hr >= 25) k.push("パワーヒッター");
        if (s.avg >= 0.300) k.push("アベレージヒッター");
        if (s.obp - s.avg >= 0.09) k.push("選球眼");
        if (s.sb >= 30) k.push("盗塁A"); else if (s.sb >= 20) k.push("盗塁B"); else if (s.sb >= 12) k.push("盗塁C");
        if (s.avg >= 0.290 && s.slg >= 0.480) k.push("チャンスB");
      }
      if (p.field >= 75) k.push("守備職人");
    } else {
      if ((s.ip || 0) >= 40 || (s.g || 0) >= 30) {
        if (s.k9 >= 10) k.push("奪三振");
        if (s.bb9 != null && s.bb9 <= 1.8) k.push("低め○");
        if (s.bb9 >= 4.5) k.push("四球");
        if (s.sv >= 20) k.push("対ピンチB");
        if (s.era <= 2.0 && (s.ip || 0) >= 100) k.push("打たれ強さB");
      }
    }
    p.skills = k;
  }

  // ---- 試合での効き方：その場の状況で能力値を足し引きした「写し」を作る ----
  // g：試合（Engine.Game）。打者側の補正
  function batterMods(b, p, g) {
    const d = {};
    const add = (k, v) => { d[k] = (d[k] || 0) + v; };
    const risp = !!(g.bases[1] || g.bases[2]), loaded = g.bases.every(x => x), lhp = p && p.throws === "左";
    const c = rank(b, "チャンス"); if (risp && c) { add("meet", c); add("power", c); }
    const vl = rank(b, "対左投手"); if (lhp && vl) add("meet", vl);
    if (has(b, "パワーヒッター")) add("power", 5);
    if (has(b, "アベレージヒッター")) add("meet", 5);
    if (has(b, "広角打法") || has(b, "プルヒッター") || has(b, "流し打ち")) add("power", 2);
    if (has(b, "固め打ち")) { const st = g.stats.get(b.id); if (st && st.h >= 1) add("meet", 5); }
    if (has(b, "初球○") && g.balls === 0 && g.strikes === 0) add("meet", 5);
    if (has(b, "代打○") && !(g.off.startIds || []).includes(b.id)) add("meet", 5);
    if (has(b, "サヨナラ男") && g.half === 1 && g.inning >= (g.regIn || 9) && g.side[1].runs <= g.side[0].runs) { add("meet", 5); add("power", 5); }
    if (has(b, "満塁男") && loaded) { add("meet", 5); add("power", 5); }
    if (has(b, "内野安打○")) add("speed", 5);
    if (has(b, "カット打法") && g.strikes === 2) add("meet", 5);
    if (has(b, "三振") && g.strikes === 2) add("meet", -5);
    if (has(b, "併殺") && g.bases[0]) add("speed", -5);
    if (has(b, "フルスイング")) add("power", 15);
    if (has(b, "安打製造機")) add("meet", 15);
    if (has(b, "勝負師") && risp) { add("meet", 15); add("power", 15); }
    if (has(b, "左殺し") && lhp) { add("meet", 15); add("power", 15); }
    if (has(b, "韋駄天")) add("speed", 15);
    // 投手の特能が打者に効くもの
    if (p) {
      if (has(p, "重い球")) add("power", -5);
      if (has(p, "軽い球")) add("power", 5);
      if (has(p, "一発")) add("power", 5);
      if (has(p, "逃げ球")) add("power", -3);
      if (has(p, "内角攻め")) add("power", -2);
      if (has(p, "球持ち○") || has(p, "緩急○")) add("meet", -3);
      if (has(p, "奪三振") && g.strikes === 2) add("meet", -5);
      if (has(p, "至宝の決め球") && g.strikes === 2) add("meet", -15);
    }
    return d;
  }
  function pitcherMods(p, b, g, catcher) {
    const d = {};
    const add = (k, v) => { d[k] = (d[k] || 0) + v; };
    const risp = !!(g.bases[1] || g.bases[2]), lhb = b && b.bats === "左";
    const pin = rank(p, "対ピンチ"); if (risp && pin) { add("control", pin); add("velo", Math.round(pin / 3)); }
    const vl = rank(p, "対左打者"); if (lhb && vl) { add("control", vl); add("velo", Math.round(vl / 3)); }
    const ps = g.ps(p), tough = rank(p, "打たれ強さ");
    if (ps && ps.r >= 2 && !has(p, "不屈の心")) add("control", Math.min(0, tough - 3));
    const nobi = rank(p, "ノビ"); if (nobi) add("velo", Math.round(nobi / 3));
    if (has(p, "低め○")) add("control", 3);
    if (has(p, "リリース○")) add("velo", 1);
    if (has(p, "根性")) add("stamina", 5);
    if (has(p, "尻上がり") && g.inning >= 7) add("control", 5);
    if (has(p, "スロースターター") && g.inning <= 2) add("control", -5);
    if (has(p, "四球")) add("control", -5);
    if (has(p, "乱調") && Math.random() < 0.25) add("control", -10);
    if (has(p, "奪三振") && g.strikes === 2) add("velo", 2);
    if (has(p, "ビタビタ")) add("control", 15);
    if (has(p, "豪腕")) add("velo", 5);
    if (has(p, "火消し") && risp) { add("control", 15); add("velo", 3); }
    if (has(p, "スタミナお化け")) add("stamina", 15);
    if (has(p, "至宝の決め球") && g.strikes === 2) add("control", 10);
    // 捕手のリード
    if (catcher) { const cr = rank(catcher, "捕手"); if (cr) add("control", cr); if (has(catcher, "扇の要")) add("control", 15); }
    return d;
  }
  // 守備側の補正（打球の処理）
  function fielderMods(f) {
    const d = {};
    const add = (k, v) => { d[k] = (d[k] || 0) + v; };
    const th = rank(f, "送球"); if (th) add("throw", th);
    if (has(f, "守備職人")) add("field", 5);
    if (has(f, "高速チャージ")) add("field", 3);
    if (has(f, "球際の強さ")) add("catch", 5);
    if (has(f, "エラー")) add("catch", -5);
    if (has(f, "鉄壁")) add("field", 15);
    if (has(f, "キャノン砲")) { add("arm", 15); add("throw", 10); }
    return d;
  }
  // d を足した写し（元の選手を親にするので、id や名前はそのまま見える）
  function view(p, d) {
    if (!p || !d) return p;
    let any = false; for (const k in d) if (d[k]) { any = true; break; }
    if (!any) return p;
    const q = Object.create(p);
    for (const k in d) q[k] = (p[k] || 0) + d[k];
    if (d.velo == null && d.brk == null) return q;
    return q;
  }
  // 魔球：変化球の変化量+2
  function pitchesOf(p) { return has(p, "魔球") ? (p.pitches || []).map(x => Object.assign({}, x, { brk: Math.min(9, x.brk + 2) })) : p.pitches; }

  // 価格（経験点）：通常300、金特1,500、マイナスの解消200、ランク：G→Dの各1ランク100、D→C 200、C→B 300、B→A 500
  function price(name, cur) {
    const [, k] = kind(name);
    if (k === "gold") return 1500;
    if (k === "minus") return 200;
    if (k === "rank") { const i = RANK.indexOf(cur || "D"); return i >= 4 ? 100 : i === 3 ? 200 : i === 2 ? 300 : i === 1 ? 500 : Infinity; }   // 今のランク → 1つ上
    return 300;
  }

  root.Skills = { L, RANK, RANK_D, parse, rank, has, kind, autoAssign, batterMods, pitcherMods, fielderMods, view, pitchesOf, price };
})(typeof window !== "undefined" ? window : globalThis);
// 読み込んだ時点で、実在選手（と控え選手）に特殊能力を自動で付ける
(function (root) {
  if (!root.Skills) return;
  if (root.TEAMS) root.TEAMS.forEach(t => t.players.forEach(p => root.Skills.autoAssign(p)));
  if (root.RESERVES) Object.values(root.RESERVES).forEach(a => a.forEach(p => root.Skills.autoAssign(p)));
})(typeof window !== "undefined" ? window : globalThis);
