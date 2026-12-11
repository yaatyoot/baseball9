/* 選手作成：自由に作る、育成モード、既存の選手を編集、選手一覧。背景は灰色。 */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  const A = () => window.App, E = window.Engine;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { alert("保存できませんでした"); } } };
  const click = () => { if (window.SFX) SFX.click(); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const POSN = { C: "捕手", "1B": "一塁手", "2B": "二塁手", "3B": "三塁手", SS: "遊撃手", OF: "外野手" };
  const BUILD = [["細身", 176, 70], ["ふつう", 180, 82], ["がっしり", 182, 92], ["大柄", 188, 100]];
  const BAT_FORM = [["slide", "すり足"], ["kick", "足上げ"], ["oneleg", "一本足"]];
  const PIT_FORM = [["over", "上手"], ["tq", "スリークォーター"], ["side", "横手"], ["under", "下手"]];
  const list = () => store.get("b9.created", []);
  const saveList = L => store.set("b9.created", L);
  const PM = () => window.PlayerModel;

  function screen(html) { GameUI.show("create"); $("#create").innerHTML = html; $("#create").scrollTop = 0; }
  const hdr = (t, back) => `<div class="hdr"><button class="back" id="cBack">‹</button><h2>${t}</h2></div>`;
  function bindBack(fn) { $("#cBack").onclick = () => { click(); fn(); }; }

  // ================= メニュー =================
  function menu() {
    const L = list();
    screen(`${hdr("選手作成")}
      <div class="grid2">
        <button class="tile" id="cFree"><span class="ic">✏️</span><b>自由に作る</b><small>能力を好きな値に</small></button>
        <button class="tile" id="cGrow"><span class="ic">💪</span><b>育成モード</b><small>練習でポイントを貯めて伸ばす（総合力70まで）</small></button>
        <button class="tile" id="cEdit"><span class="ic">🛠️</span><b>既存の選手を編集</b><small>実在12球団の選手</small></button>
        <button class="tile" id="cList"><span class="ic">📋</span><b>選手一覧</b><small>作った選手 ${L.length}人</small></button>
      </div>
      <div class="card"><div class="note2">作った選手は「選手一覧」に保存され、自分の球団や好きな実在球団に入れたり、新人ドラフトの候補に混ぜたり、1試合で「作った選手のチーム」として使えます</div></div>`);
    bindBack(() => A().home());
    $("#cFree").onclick = () => { click(); editor(blank("batter"), { mode: "free" }); };
    $("#cGrow").onclick = () => { click(); growStart(); };
    $("#cEdit").onclick = () => { click(); pickExisting(); };
    $("#cList").onclick = () => { click(); playerList(); };
  }

  // ================= 選手の雛形 =================
  function blank(type) {
    const base = { cid: "c" + Date.now().toString(36) + Math.floor(Math.random() * 1000), name: "", no: "99", age: 22, throws: "右", bats: "右", type, stats: {}, skills: [], look: { face: 0, hair: 0, beard: 0 }, height: 180, weight: 82, form: { bat: "kick", pitch: type === "pitcher" ? "over" : null, src: "作成" }, created: true };
    if (type === "pitcher") Object.assign(base, { role: "先発", velo: 145, control: 50, stamina: 50, field: 50, rec: 50, pitches: [{ name: "スライダー", brk: 3 }] });
    else Object.assign(base, { pos: "OF", subPos: [], meet: 50, power: 50, speed: 50, arm: 50, field: 50, catch: 50, throw: 50, rec: 50 });
    return finish(base);
  }
  function finish(p) {
    if (p.type === "batter") {
      p.traj = p.power >= 80 ? 4 : p.power >= 65 ? 3 : p.power >= 45 ? 2 : 1;
      const apt = { C: 10, "1B": 30, "2B": 20, "3B": 25, SS: 15, OF: 30 }; apt[p.pos] = p.field; p.apt = Object.assign(apt, p.aptKeep || {}); p.apt[p.pos] = p.field;
    }
    p.ovr = Growth.ovr(p); p.grade = Growth.GRADES[Growth.gradeIdx(p.ovr)];
    return p;
  }

  // ================= 編集画面（自由作成・既存の編集・一覧からの編集） =================
  // opts.mode：free（作る）／edit（既存選手）／list（一覧の選手）
  function editor(p, opts) {
    const isP = p.type === "pitcher";
    const seg = (id, items, cur) => `<div class="mseg" id="${id}" style="flex-wrap:wrap">${items.map(([v, n]) => `<button data-v="${esc(v)}" class="${String(cur) === String(v) ? "sel" : ""}">${esc(n)}</button>`).join("")}</div>`;
    const slider = (k, n, min, max) => `<div class="row" style="font-size:14px"><span>${n}</span><span class="v"><b id="v_${k}">${p[k]}</b></span></div><input type="range" data-ab="${k}" min="${min}" max="${max}" value="${p[k]}">`;
    const bk = PM() ? PM() : null;
    const look = p.look || (bk ? bk.faceOf(p) : { face: 0, hair: 0, beard: 0 });
    const buildIdx = BUILD.reduce((bi, b, i) => Math.abs(b[2] - (p.weight || 82)) < Math.abs(BUILD[bi][2] - (p.weight || 82)) ? i : bi, 1);
    const skills = Skills.L[isP ? "pit" : "bat"];
    const curRank = name => ((p.skills || []).map(Skills.parse).find(x => x[0] === name) || [])[1] || "D";
    const pitchNames = Object.keys(E.PITCH_TYPES).filter(n => n !== "ストレート");
    screen(`${hdr(opts.mode === "edit" ? "既存の選手を編集" : opts.mode === "list" ? "作った選手を編集" : "自由に作る")}
      <div class="card"><h4>名前</h4><input id="eName" value="${esc(p.name)}" placeholder="例：山田 太郎" style="font-size:16px;padding:11px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.25);color:#fff">
        <div class="grid2"><div><h4>背番号</h4><input id="eNo" value="${esc(p.no)}" maxlength="3" inputmode="numeric" style="width:100%;font-size:16px;padding:11px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.25);color:#fff"></div>
        <div><h4>年齢</h4><select id="eAge">${Array.from({ length: 28 }, (_, i) => 18 + i).map(a => `<option ${a === p.age ? "selected" : ""}>${a}</option>`).join("")}</select></div></div>
        ${opts.mode === "free" ? `<h4>種類</h4>${seg("eType", [["batter", "野手"], ["pitcher", "投手"]], p.type)}` : ""}
        <h4>投げ</h4>${seg("eTh", [["右", "右投げ"], ["左", "左投げ"]], p.throws)}
        <h4>打ち</h4>${seg("eBt", [["右", "右打ち"], ["左", "左打ち"], ["両", "両打ち"]], p.bats)}
        ${isP ? `<h4>役割</h4>${seg("eRole", [["先発", "先発"], ["中継ぎ", "中継ぎ"], ["抑え", "抑え"]], p.role)}` : `<h4>守備位置</h4>${seg("ePos", Object.entries(POSN), p.pos)}`}</div>
      <div class="card"><h4>見た目</h4>
        <div class="lg2">顔つき</div>${seg("eFace", (bk ? bk.FACE_NAMES : ["1", "2", "3", "4"]).map((n, i) => [i, n]), look.face)}
        <div class="lg2">髪型</div>${seg("eHair", (bk ? bk.HAIR_NAMES : ["1", "2", "3", "4"]).map((n, i) => [i, n]), look.hair)}
        <div class="lg2">ひげ</div>${seg("eBeard", (bk ? bk.BEARD_NAMES : ["1", "2", "3", "4"]).map((n, i) => [i, n]), look.beard)}
        <div class="lg2">体格</div>${seg("eBuild", BUILD.map((b, i) => [i, b[0]]), buildIdx)}</div>
      <div class="card"><h4>フォーム</h4>
        <div class="lg2">打撃</div>${seg("eFB", BAT_FORM, (p.form || {}).bat || "kick")}
        ${isP ? `<div class="lg2">投球</div>${seg("eFP", PIT_FORM, (p.form || {}).pitch || "over")}` : ""}</div>
      <div class="card"><div class="row"><h4>能力</h4><span class="v" id="eOvr">総合${p.ovr}</span></div>
        ${isP ? slider("velo", "球速（km/h）", 110, 165) + slider("control", "コントロール", 1, 100) + slider("stamina", "スタミナ", 1, 100) + slider("field", "守備", 1, 100) + slider("rec", "回復", 1, 100)
          : slider("meet", "ミート", 1, 100) + slider("power", "パワー", 1, 100) + slider("speed", "走力", 1, 100) + slider("arm", "肩力", 1, 100) + slider("field", "守備", 1, 100) + slider("catch", "捕球", 1, 100) + slider("throw", "送球", 1, 100) + slider("rec", "回復", 1, 100)}</div>
      ${isP ? `<div class="card"><h4>持ち球（変化量1〜7、5種類まで）</h4>${(p.pitches || []).map((x, i) => `<div class="row"><span>${esc(x.name)}</span><span><button class="mv" data-pm="${i}">−</button> <b>${x.brk}</b> <button class="mv" data-pp="${i}">＋</button> <button class="mv" data-pd="${i}">外す</button></span></div>`).join("")}
        ${(p.pitches || []).length < 5 ? `<select id="eNewP"><option value="">球種を足す…</option>${pitchNames.filter(n => !(p.pitches || []).some(x => x.name === n)).map(n => `<option>${esc(n)}</option>`).join("")}</select>` : ""}</div>` : ""}
      <div class="card"><h4>特殊能力</h4>
        ${skills.rank.map(n => `<div class="row"><span>${esc(n)}</span><select data-rk="${esc(n)}" style="width:auto;padding:6px">${Skills.RANK.map(r => `<option ${r === curRank(n) ? "selected" : ""}>${r}</option>`).join("")}</select></div>`).join("")}
        <div class="lg2">プラス・マイナス・金特（押して付け外し）</div>
        <div class="chips">${skills.plus.concat(skills.minus).concat(skills.gold).map(n => `<button class="pill" data-sk="${esc(n)}" style="border:0;${(p.skills || []).includes(n) ? "background:#ffcc33;color:#111" : ""}">${skills.gold.includes(n) ? "★" : ""}${esc(n)}</button>`).join("")}</div></div>
      <button class="mbtn" id="eSave">${opts.mode === "edit" ? "編集を保存" : "選手一覧に保存"}</button>
      ${opts.mode === "edit" ? `<button class="mbtn sub" id="eReset">元のデータに戻す</button>` : ""}
      <div class="note2" style="color:rgba(255,255,255,.7)">${opts.mode === "edit" ? "編集は1試合と、これから始めるペナントに反映されます（進行中のペナントには入りません）" : ""}</div>`);
    const keep = () => { p.name = $("#eName").value.trim(); p.no = $("#eNo").value.trim() || p.no; p.age = Number($("#eAge").value); };
    const re = () => { keep(); finish(p); editor(p, opts); };
    bindBack(opts.back || menu);
    const segOn = (id, fn) => $$(`#${id} button`).forEach(b => b.onclick = () => { keep(); fn(b.dataset.v); finish(p); editor(p, opts); });
    if (opts.mode === "free") segOn("eType", v => { if (v !== p.type) { const q = blank(v); q.name = p.name; q.no = p.no; q.age = p.age; Object.keys(p).forEach(k => delete p[k]); Object.assign(p, q); } });
    segOn("eTh", v => { p.throws = v; }); segOn("eBt", v => { p.bats = v; });
    if (isP) segOn("eRole", v => { p.role = v; }); else segOn("ePos", v => { p.pos = v; });
    segOn("eFace", v => { p.look = Object.assign({}, look, { face: +v }); });
    segOn("eHair", v => { p.look = Object.assign({}, look, { hair: +v }); });
    segOn("eBeard", v => { p.look = Object.assign({}, look, { beard: +v }); });
    segOn("eBuild", v => { const b = BUILD[+v]; p.height = b[1]; p.weight = b[2]; });
    segOn("eFB", v => { p.form = Object.assign({}, p.form, { bat: v }); });
    if (isP) segOn("eFP", v => { p.form = Object.assign({}, p.form, { pitch: v }); });
    $$("#create [data-ab]").forEach(r => r.oninput = () => { p[r.dataset.ab] = Number(r.value); $("#v_" + r.dataset.ab).textContent = r.value; finish(p); $("#eOvr").textContent = "総合" + p.ovr; });
    $$("#create [data-pm]").forEach(b => b.onclick = () => { const x = p.pitches[+b.dataset.pm]; x.brk = Math.max(1, x.brk - 1); re(); });
    $$("#create [data-pp]").forEach(b => b.onclick = () => { const x = p.pitches[+b.dataset.pp]; x.brk = Math.min(7, x.brk + 1); re(); });
    $$("#create [data-pd]").forEach(b => b.onclick = () => { p.pitches.splice(+b.dataset.pd, 1); re(); });
    if ($("#eNewP")) $("#eNewP").onchange = e => { if (!e.target.value) return; p.pitches = (p.pitches || []).concat([{ name: e.target.value, brk: 2 }]); re(); };
    $$("#create [data-rk]").forEach(s => s.onchange = () => { const n = s.dataset.rk; p.skills = (p.skills || []).filter(x => Skills.parse(x)[0] !== n).concat(s.value === "D" ? [] : [n + s.value]); });
    $$("#create [data-sk]").forEach(b => b.onclick = () => { const n = b.dataset.sk; keep(); p.skills = (p.skills || []).includes(n) ? p.skills.filter(x => x !== n) : (p.skills || []).concat([n]); editor(p, opts); });
    $("#eSave").onclick = () => {
      keep(); finish(p);
      if (!p.name) return alert("名前を入れてください");
      if (opts.mode === "edit") {
        const ed = store.get("b9.edits", {});
        const F = ["name", "no", "age", "throws", "bats", "pos", "role", "meet", "power", "speed", "arm", "field", "catch", "throw", "rec", "velo", "control", "stamina", "pitches", "skills", "look", "height", "weight", "form", "ovr", "grade", "traj", "apt"];
        const m = {}; F.forEach(k => { if (p[k] !== undefined) m[k] = p[k]; });
        ed[p.id] = m; store.set("b9.edits", ed);
        alert("保存しました。次にゲームを開いたときから反映されます");
        location.reload();
        return;
      }
      const L = list(), i = L.findIndex(x => x.cid === p.cid);
      if (i >= 0) L[i] = p; else L.push(p);
      saveList(L); click(); playerList();
    };
    if ($("#eReset")) $("#eReset").onclick = () => { const ed = store.get("b9.edits", {}); delete ed[p.id]; store.set("b9.edits", ed); alert("元に戻しました"); location.reload(); };
  }

  // ================= 既存の選手を編集 =================
  function pickExisting(teamKey) {
    const t = TEAMS.find(x => x.key === teamKey) || TEAMS[0];
    const ed = store.get("b9.edits", {});
    screen(`${hdr("既存の選手を編集")}
      <select id="xTeam">${TEAMS.map(x => `<option value="${x.key}" ${x.key === t.key ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>
      <div class="card">${t.players.slice().sort((a, b) => (a.type === b.type ? 0 : a.type === "pitcher" ? 1 : -1) || b.ovr - a.ovr).map(p => `<button class="lrow" data-ex="${p.id}"><span class="nm">${esc(p.no)} ${esc(p.name)}${ed[p.id] ? "（編集済み）" : ""}</span><span class="v">${p.type === "pitcher" ? esc(p.role) : esc(POSN[p.pos] || p.pos)} 総合${p.ovr}</span></button>`).join("")}</div>`);
    bindBack(menu);
    $("#xTeam").onchange = e => pickExisting(e.target.value);
    $$("#create [data-ex]").forEach(b => b.onclick = () => { const p = t.players.find(x => x.id === b.dataset.ex); editor(JSON.parse(JSON.stringify(p)), { mode: "edit", back: () => pickExisting(t.key) }); });
  }

  // ================= 選手一覧 =================
  function playerList() {
    const L = list();
    const slot = store.get("b9.lastSlot", 0), hasPen = slot && store.get("b9.slot" + slot, null);
    screen(`${hdr("選手一覧")}
      ${L.length ? "" : `<div class="card"><div class="note2">まだいません。「自由に作る」か「育成モード」で作れます</div></div>`}
      ${L.map(p => `<div class="card"><div class="row"><b>${esc(p.no)} ${esc(p.name)}</b><span class="v">${p.age}歳 ${p.type === "pitcher" ? esc(p.role) : esc(POSN[p.pos] || p.pos)} 総合${p.ovr}</span></div>
        <div class="note2">${p.type === "pitcher" ? `${p.velo}km 制球${p.control} スタミナ${p.stamina} ${(p.pitches || []).map(x => esc(x.name) + x.brk).join("・")}` : `ミート${p.meet} パワー${p.power} 走力${p.speed} 肩${p.arm} 守備${p.field}`}${(p.skills || []).length ? "<br>" + p.skills.map(esc).join("・") : ""}</div>
        <div class="row" style="font-size:13px"><span>入れる球団（1試合・新しいペナント）</span><select data-place="${p.cid}" style="width:auto;padding:6px">${[["", "なし"]].concat(TEAMS.map(t => [t.key, t.short])).map(([k, n]) => `<option value="${k}" ${k === (p.place || "") ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div>
        <div class="row" style="font-size:13px"><span>新人ドラフトの候補に混ぜる</span><button class="toggle ${p.inDraft ? "on" : ""}" data-dr="${p.cid}"></button></div>
        <div class="grid2"><button class="mbtn sub" data-ed="${p.cid}">編集</button><button class="mbtn sub" data-del="${p.cid}">削除</button></div>
        ${hasPen ? `<button class="mbtn sub" data-pen="${p.cid}">今のペナント（セーブ${slot}）の自分の球団に入れる</button>` : ""}</div>`).join("")}`);
    bindBack(menu);
    const upd = (cid, fn) => { const L2 = list(), q = L2.find(x => x.cid === cid); if (q) fn(q); saveList(L2); };
    $$("#create [data-place]").forEach(s => s.onchange = () => { upd(s.dataset.place, q => { q.place = s.value || null; }); alert("次にゲームを開いたときから、その球団に入ります（1試合と、これから始めるペナント）"); });
    $$("#create [data-dr]").forEach(b => b.onclick = () => { upd(b.dataset.dr, q => { q.inDraft = !q.inDraft; }); playerList(); });
    $$("#create [data-ed]").forEach(b => b.onclick = () => { const q = list().find(x => x.cid === b.dataset.ed); editor(q, { mode: "list", back: playerList }); });
    $$("#create [data-del]").forEach(b => b.onclick = () => { if (!confirm("この選手を削除しますか？")) return; saveList(list().filter(x => x.cid !== b.dataset.del)); playerList(); });
    $$("#create [data-pen]").forEach(b => b.onclick = () => {
      const q = list().find(x => x.cid === b.dataset.pen);
      const r = window.Pennant && Pennant.addCreated ? Pennant.addCreated(slot, q) : "ペナントが読み込めません";
      alert(r);
    });
  }

  // ================= 育成モード =================
  // タイプ（開始時の総合力は30前後）
  const TYPES = [
    ["長距離砲", "batter", { power: 45 }], ["巧打者", "batter", { meet: 45 }], ["俊足", "batter", { speed: 50 }], ["守備職人", "batter", { field: 45, arm: 40, catch: 40 }],
    ["速球派", "pitcher", { velo: 145 }], ["技巧派", "pitcher", { control: 45, twoPitch: true }], ["本格派", "pitcher", { velo: 142, control: 35, stamina: 40 }],
  ];
  const PRACTICE = {
    batter: [["打撃練習", ["アベレージヒッター", "チャンス", "カット打法", "広角打法"]], ["素振り", ["パワーヒッター", "プルヒッター", "固め打ち"]], ["走り込み", ["盗塁", "走塁", "内野安打○", "ヘッドスライディング"]], ["ノック", ["守備職人", "球際の強さ", "高速チャージ"]], ["遠投", ["送球", "ホーム死守"]]],
    pitcher: [["投げ込み", ["重い球", "リリース○", "ノビ", "根性"]], ["コントロール練習", ["低め○", "対ピンチ", "球持ち○"]], ["変化球練習", ["奪三振", "緩急○", "新しい球種"]], ["走り込み", ["回復", "尻上がり", "打たれ強さ"]]],
  };
  let gw = null;
  function growStart() {
    screen(`${hdr("育成モード")}
      <div class="card"><div class="note2">タイプを選んで始めます。練習を選ぶとポイントが貯まり、好きな能力に使えます。練習ごとにつきやすい特殊能力が違います。いつでも終われます（総合力は70まで）</div></div>
      <div class="card">${TYPES.map((t, i) => `<button class="lrow" data-ty="${i}"><span class="nm">${esc(t[0])}</span><span class="v">${t[1] === "pitcher" ? "投手" : "野手"}</span></button>`).join("")}</div>`);
    bindBack(menu);
    $$("#create [data-ty]").forEach(b => b.onclick = () => {
      const [name, type, o] = TYPES[+b.dataset.ty];
      const p = blank(type);
      if (type === "pitcher") { Object.assign(p, { velo: 136, control: 28, stamina: 30, field: 35, rec: 45, pitches: [{ name: "スライダー", brk: 1 }] }); if (o.twoPitch) p.pitches.push({ name: "カーブ", brk: 1 }); if (o.velo) p.velo = o.velo; if (o.control) p.control = o.control; if (o.stamina) p.stamina = o.stamina; p.role = name === "本格派" ? "先発" : "中継ぎ"; }
      else { Object.assign(p, { meet: 28, power: 28, speed: 35, arm: 32, field: 30, catch: 30, throw: 30, rec: 45 }, o); p.pos = name === "守備職人" ? "SS" : name === "俊足" ? "OF" : name === "長距離砲" ? "1B" : "2B"; }
      p.age = 18;
      gw = { p: finish(p), pts: 0, turn: 0, log: [`${name}として育成を始めました`] };
      growScreen();
    });
  }
  const growCost = (p, k) => k === "velo" ? 6 : k.startsWith("brk") ? 12 : (p[k] < 40 ? 1 : p[k] < 50 ? 2 : p[k] < 60 ? 3 : p[k] < 70 ? 4 : 6);
  function growScreen() {
    const p = gw.p, isP = p.type === "pitcher";
    const keys = Growth.keysOf(p);
    screen(`${hdr("育成モード")}
      <div class="card"><div class="row"><b>${esc(p.name || "（名前は最後に）")}</b><span class="v">${gw.turn}回目の練習 ・ 総合${p.ovr} / 70</span></div>
        <div class="row"><span>ポイント</span><b style="font-size:22px">${gw.pts}</b></div></div>
      <div class="card"><h4>練習する</h4><div class="grid2">${PRACTICE[p.type].map(([n], i) => `<button class="mbtn sub" data-pr="${i}">${esc(n)}</button>`).join("")}</div></div>
      <div class="card"><h4>能力を上げる（ポイントを使う）</h4>${keys.map(([k, n]) => { const c = growCost(p, k), v = Growth.valueOf(p, k); return `<button class="lrow" data-up="${k}" ${gw.pts >= c && canGrow(p, k) ? "" : "disabled style='opacity:.45'"}><span class="nm">${esc(n)} ${v}${k === "velo" ? "km" : ""}</span><span class="v">+1：${c}pt</span></button>`; }).join("")}
        ${(p.skills || []).length ? `<div class="note2">特殊能力：${p.skills.map(esc).join("・")}</div>` : ""}</div>
      <div class="card">${gw.log.slice(-5).reverse().map(l => `<div class="note2">${esc(l)}</div>`).join("")}</div>
      <button class="mbtn" id="gDone">育成を終えて選手を完成</button>`);
    bindBack(() => { if (confirm("育成をやめますか？（保存されません）")) menu(); });
    $$("#create [data-pr]").forEach(b => b.onclick = () => { click(); practice(+b.dataset.pr); });
    $$("#create [data-up]").forEach(b => b.onclick = () => { const k = b.dataset.up, c = growCost(p, k); if (gw.pts < c || !canGrow(p, k)) return; gw.pts -= c; gw.p = finish(Growth.up(p, k)); growScreen(); });
    $("#gDone").onclick = () => { gw.p.age = 18 + Math.min(8, Math.floor(gw.turn / 6)); editor(gw.p, { mode: "list", back: growScreen }); };
  }
  function canGrow(p, k) { const q = Growth.up(p, k); return Growth.ovr(q) <= 70 && (k === "velo" ? p.velo < 165 : k.startsWith("brk") ? Growth.valueOf(p, k) < 7 : p[k] < 100); }
  function practice(i) {
    const p = gw.p, [name, sk] = PRACTICE[p.type][i];
    const got = 3 + Math.floor(Math.random() * 4);
    gw.pts += got; gw.turn++;
    let msg = `${name}：${got}ポイント`;
    if (Math.random() < 0.14) {
      const cand = sk[Math.floor(Math.random() * sk.length)];
      if (cand === "新しい球種") {
        const names = Object.keys(E.PITCH_TYPES).filter(n => n !== "ストレート" && !(p.pitches || []).some(x => x.name === n));
        if (names.length && (p.pitches || []).length < 5) { const n = names[Math.floor(Math.random() * names.length)]; p.pitches = (p.pitches || []).concat([{ name: n, brk: 1 }]); msg += `、${n}を覚えた！`; }
      } else if (Skills.L.bat.rank.includes(cand) || Skills.L.pit.rank.includes(cand)) {
        const cur = ((p.skills || []).map(Skills.parse).find(x => x[0] === cand) || [])[1] || "D";
        const nr = Skills.RANK[Skills.RANK.indexOf(cur) - 1];
        if (nr) { p.skills = (p.skills || []).filter(x => Skills.parse(x)[0] !== cand).concat([cand + nr]); msg += `、${cand}${nr}になった！`; }
      } else if (!(p.skills || []).includes(cand)) { p.skills = (p.skills || []).concat([cand]); msg += `、特殊能力「${cand}」を覚えた！`; }
    }
    gw.p = finish(p);
    gw.log.push(msg);
    growScreen();
  }

  // ================= 1試合用：作った選手のチーム =================
  function team() {
    const L = list();
    const bats = L.filter(p => p.type === "batter"), pits = L.filter(p => p.type === "pitcher");
    const players = L.map(p => Object.assign({}, p, { id: "cp-" + p.cid }));
    // 足りない分は架空の控え（総合40前後）で埋める（野手10人・投手5人）
    let n = 0;
    const fill = type => { const q = finish(Object.assign(blank(type), { name: `控え${++n}`, no: String(90 + n) }, type === "pitcher" ? { velo: 140, control: 45, stamina: 50 } : { meet: 42, power: 40, speed: 45, arm: 45, field: 45, catch: 45, throw: 45, pos: ["C", "SS", "2B", "3B", "1B", "OF", "OF", "OF", "C", "OF"][n % 10] })); q.id = "cpf-" + n; return q; };
    for (let i = bats.length; i < 10; i++) players.push(fill("batter"));
    for (let i = pits.length; i < 5; i++) players.push(fill("pitcher"));
    if (!players.some(p => p.type === "pitcher" && p.role === "先発")) players.find(p => p.type === "pitcher").role = "先発";
    return { key: "created", name: "作った選手のチーム", short: "作った選手", color: "#546e7a", color2: "#ffffff", league: "",
      uniform: { home: { body: "#f3f3f0", pants: "#f3f3f0", lines: "#37474f", text: "#37474f", textEdge: "#ffffff", cap: "#37474f", capBill: "#37474f", under: "#37474f", sock: "#37474f", belt: "#37474f", chest: "DREAM", chestNo: false },
        away: { body: "#546e7a", pants: "#8a8d93", lines: "#ffffff", text: "#ffffff", textEdge: "#37474f", cap: "#37474f", capBill: "#37474f", under: "#37474f", sock: "#37474f", belt: "#37474f", chest: "DREAM", chestNo: false } },
      players };
  }

  window.Create = { menu, team, list };
})();
