/* 球場：実在12球団の本拠地（実際に近い架空の名前）と、オリジナル球団用の5種類。
   試合への影響は分かりやすく少し大げさにしてある。
   line/gap/center：両翼・左右中間・中堅（m）、fenceH：フェンスの高さ（m）
   roof：dome（屋根あり・無風）／open（屋外）／retract（開閉屋根）
   turf：art（人工芝：ゴロが速い）／grass（天然芝：ゴロが遅い）／dirt（土の内野＋天然芝）
   wind：屋外での風の強さの目安（m/s の最大）、carry：打球の飛びやすさ（1=ふつう） */
(function (root) {
  "use strict";
  const LIST = [
    { key: "p_fighters", team: "fighters", name: "エスポワールフィールド北海道", short: "エスポワールF", line: 97, gap: 111, center: 121, fenceH: 2.9, roof: "retract", turf: "grass", wind: 3, carry: 1.0, theme: "最新メジャー風。低いフェンス、狭いファウルゾーン。デーゲームはガラス壁がまぶしい" },
    { key: "p_eagles", team: "eagles", name: "杜の都パーク宮城", short: "杜の都パーク", line: 101, gap: 116, center: 122, fenceH: 3.3, roof: "open", turf: "grass", wind: 5, carry: 0.98, theme: "遊園地風（観覧車）。春先は寒く打球が飛びにくい" },
    { key: "p_lions", team: "lions", name: "狭山の森ドーム", short: "狭山の森D", line: 100, gap: 116, center: 122, fenceH: 4.0, roof: "dome", turf: "art", wind: 0, carry: 1.02, theme: "森の中の屋根だけのドーム。夏は暑くよく飛ぶ" },
    { key: "p_marines", team: "marines", name: "幕張マリンスタジアム", short: "幕張マリン", line: 99, gap: 112, center: 122, fenceH: 3.3, roof: "open", turf: "art", wind: 9, carry: 1.0, theme: "海辺。試合ごとに強い海風、せり出した本塁打席" },
    { key: "p_buffaloes", team: "buffaloes", name: "大阪ベイドーム", short: "大阪ベイD", line: 100, gap: 116, center: 122, fenceH: 4.8, roof: "dome", turf: "art", wind: 0, carry: 1.0, theme: "銀色の近未来ドーム。高いフェンス", roofH: 80, vision: [40, 13] },
    { key: "p_hawks", team: "hawks", name: "福岡シーサイドドーム", short: "シーサイドD", line: 100, gap: 110, center: 122, fenceH: 5.8, roof: "retract", turf: "art", wind: 2, carry: 1.0, theme: "巨大ビジョンのライブ会場風。高いフェンスと本塁打テラス", roofH: 84, ledFence: true, vision: [60, 16] },
    { key: "p_giants", team: "giants", name: "東京ビッグエッグ", short: "ビッグエッグ", line: 100, gap: 110, center: 122, fenceH: 4.0, roof: "dome", turf: "art", wind: 0, carry: 1.05, theme: "白い屋根の老舗ドーム。よく飛ぶ" },
    { key: "p_swallows", team: "swallows", name: "外苑スタジアム", short: "外苑S", line: 97, gap: 110, center: 120, fenceH: 3.3, roof: "open", turf: "art", wind: 4, carry: 1.0, theme: "都会のレトロ球場。ビルの夜景、狭い" },
    { key: "p_tigers", team: "tigers", name: "甲子ヶ浜球場", short: "甲子ヶ浜", line: 96, gap: 120, center: 118, fenceH: 2.6, roof: "open", turf: "dirt", wind: 6, carry: 1.0, hamakaze: true, theme: "伝統とツタ。土の内野、左右中間が広い。浜風で左打者の右翼本塁打が出にくい" },
    { key: "p_carp", team: "carp", name: "広島ボールパーク", short: "広島BP", line: 101, gap: 116, center: 122, fenceH: 3.6, roof: "open", turf: "dirt", wind: 4, carry: 1.0, theme: "下町のメジャー風。外野の向こうを電車、左右非対称" },
    { key: "p_dragons", team: "dragons", name: "名古屋グランドーム", short: "グランドーム", line: 100, gap: 118, center: 122, fenceH: 4.8, roof: "dome", turf: "art", wind: 0, carry: 0.97, theme: "巨大ドーム。ウイング席つきでもまだ投手有利" },
    { key: "p_baystars", team: "baystars", name: "港のスタジアム横浜", short: "港のS横浜", line: 94, gap: 110, center: 118, fenceH: 5.5, roof: "open", turf: "art", wind: 4, carry: 1.0, theme: "港町と夜景。狭くフェンスが高い" },
    // オリジナル球団用（CPUの2球団は近未来・レンガに固定。自分の球団は残りの3種類から）
    { key: "o_future", orig: true, name: "ネオンスフィア", short: "ネオンスフィア", line: 100, gap: 116, center: 122, fenceH: 4.0, roof: "dome", turf: "art", wind: 0, carry: 1.0, theme: "近未来。透明な屋根とネオン" },
    { key: "o_brick", orig: true, name: "レッドブリック・パーク", short: "レッドブリック", line: 94, gap: 114, center: 122, fenceH: 3.5, wallL: 11, roof: "open", turf: "grass", wind: 4, carry: 1.0, theme: "レンガのメジャー風。左翼に巨大な壁" },
    { key: "o_retro", orig: true, name: "木漏れ日スタヂアム", short: "木漏れ日S", line: 92, gap: 108, center: 116, fenceH: 3.0, roof: "open", turf: "dirt", wind: 4, carry: 1.0, theme: "レトロな木造スタンド。外野が狭い" },
    { key: "o_sea", orig: true, name: "オーシャンフロート", short: "オーシャンF", line: 100, gap: 116, center: 122, fenceH: 3.5, roof: "open", turf: "art", wind: 11, carry: 1.0, theme: "海上スタジアム。風が強い" },
    { key: "o_high", orig: true, name: "スカイハイランド球場", short: "スカイハイランド", line: 100, gap: 116, center: 122, fenceH: 4.0, roof: "open", turf: "grass", wind: 5, carry: 1.07, theme: "高原。空気が薄くよく飛ぶ" },
  ];
  const BY = {}; LIST.forEach(p => { p.dome = p.roof === "dome"; if (p.dome && !p.roofH) p.roofH = 80; BY[p.key] = p; });
  const OF_TEAM = {}; LIST.forEach(p => { if (p.team) OF_TEAM[p.team] = p.key; });

  // 設定で変えた名前
  function names() { try { return JSON.parse(localStorage.getItem("b9.parkNames") || "{}"); } catch (e) { return {}; } }
  function name(key) { const n = names()[key]; return n || (BY[key] && BY[key].name) || ""; }
  function setName(key, v) { const n = names(); if (v && v.trim() && v.trim() !== BY[key].name) n[key] = v.trim(); else delete n[key]; try { localStorage.setItem("b9.parkNames", JSON.stringify(n)); } catch (e) { } }

  // 試合で使う形（PlaySim の球場として登録する）。開閉屋根は日によって開け閉め
  function forGame(key, opts) {
    const p = BY[key]; if (!p) return null;
    const o = Object.assign({}, p, { name: name(key), short: names()[key] || p.short });
    if (p.roof === "retract") o.dome = !(opts && opts.roofOpen);
    if (!o.dome && !o.roofH) o.roofH = 80;
    return o;
  }
  // 開閉屋根を開ける日（晴れのデーゲームを想定して、デーゲームの4割）
  function roofOpen(key, isDay, rnd) { const p = BY[key]; return !!(p && p.roof === "retract" && isDay && (rnd == null ? Math.random() : rnd) < 0.4); }

  root.Parks = { LIST, BY, OF_TEAM, name, setName, names, forGame, roofOpen, ofTeam: k => OF_TEAM[k] };
})(window);
