/* メニュー画面：ホーム、1試合だけ遊ぶ、設定。試合そのものは ui.js（GameUI）。 */
(function () {
  "use strict";
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } },
  };

  // ================= 設定 =================
  // level：難しさ（1〜5）、speed：演出の速さ（1 ゆっくり〜4 とても速い）
  const Settings = {
    get() { return Object.assign({ level: 3, speed: 2 }, store.get("b9.settings", {})); },
    set(v) { store.set("b9.settings", Object.assign(this.get(), v)); },
  };
  window.Settings = Settings;

  // 球団のロゴ（丸に略称の1文字目）
  const logo = t => `<span class="tlogo" style="background:${t.color};border-color:${t.color2};color:${light(t.color) ? "#111" : "#fff"}">${esc(t.short.slice(0, 1))}</span>`;
  function light(hex) { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150; }
  const teamBy = k => TEAMS.find(t => t.key === k);
  // 1試合で使える球団：実在12球団、ペナントの自分の球団（セーブ1〜3）、作った選手のチーム
  function exTeam(k) {
    if (k === "created") return window.Create && Create.list().length ? Create.team() : null;
    const m = /^slot(\d)$/.exec(k || ""); if (m) { const t = window.Pennant && Pennant.teamFromSlot(+m[1]); return t ? Object.assign({}, t, { key: k === "slot" ? t.key : t.key, slotKey: k }) : null; }
    return teamBy(k);
  }
  const keyOf = t => t.slotKey || t.key;

  function sheet(html) { $("#msheetIn").innerHTML = html + `<button class="close" id="msClose">閉じる</button>`; $("#msheet").classList.add("on"); $("#msClose").onclick = closeSheet; }
  function closeSheet() { $("#msheet").classList.remove("on"); }
  $("#msheet").addEventListener("click", e => { if (e.target.id === "msheet") closeSheet(); });
  const click = () => { if (window.SFX) SFX.click(); };

  // ================= ホーム =================
  function slots() { return [1, 2, 3].map(i => store.get("b9.slot" + i, null)); }
  function home() {
    GameUI.show("home");
    const sl = slots();
    const last = store.get("b9.lastSlot", 0);
    const cur = sl[last - 1];
    const P = window.Pennant;
    const hero = cur && P ? P.heroHTML(cur, last) : `<span class="pill">ペナントレース</span><div class="t">ペナントレース</div><div class="s">まだ始めていません。「新しくペナント」から始めます</div>`;
    $("#home").innerHTML = `
      <div class="logo"><small>PRO BASEBALL</small><b>BASEBALL 9</b></div>
      <button class="hero" id="hHero" ${cur && P ? "" : "disabled"}>${hero}</button>
      <div class="grid2">
        <button class="tile" id="hNew" ${P ? "" : "disabled"}><span class="ic">🏆</span><b>新しくペナント</b><small>${P ? "実在12球団から選ぶ" : "次の段階で作ります"}</small></button>
        <button class="tile" id="hExh"><span class="ic">⚾</span><b>1試合だけ遊ぶ</b><small>好きな2球団・球場・イニング数</small></button>
        <button class="tile" id="hCreate" ${window.Create ? "" : "disabled"}><span class="ic">🧢</span><b>選手作成</b><small>${window.Create ? "自由に作る・育成・編集・選手一覧" : "あとの段階で作ります"}</small></button>
        <button class="tile" id="hSet"><span class="ic">⚙️</span><b>設定</b><small>効果音・難しさ・演出の速さ・セーブ</small></button>
      </div>
      <div class="card"><h4>セーブデータ</h4>
        ${sl.map((s, i) => `<div class="slot"><span>セーブ${i + 1}</span><span class="v">${s && P ? esc(P.slotLabel(s)) : "空き"}</span></div>`).join("")}
      </div>`;
    $("#hExh").onclick = () => { click(); exhibition(); };
    $("#hSet").onclick = () => { click(); settings(); };
    if (P) { $("#hNew").onclick = () => { click(); P.newPennant(); }; if (cur) $("#hHero").onclick = () => { click(); P.open(last); }; }
    if (window.Create) $("#hCreate").onclick = () => { click(); Create.menu(); };
    $("#home").scrollTop = 0;
  }

  // ================= 1試合だけ遊ぶ =================
  const ex = Object.assign({ away: "buffaloes", home: "hawks", side: 1, park: null, day: false, inn: 9, sp: null }, store.get("b9.exh", {}));
  function exhibition() {
    GameUI.show("exh");
    const A = exTeam(ex.away) || TEAMS[1], H = exTeam(ex.home) || TEAMS[0];
    if (!ex.park || !Parks.BY[ex.park]) ex.park = H.park || Parks.ofTeam(H.key) || "p_hawks";
    const my = ex.side ? H : A;
    const sps = my.players.filter(p => p.type === "pitcher" && p.role === "先発").sort((a, b) => b.ovr - a.ovr);
    if (!sps.some(p => p.id === ex.sp)) ex.sp = "";
    const pk = Parks.BY[ex.park];
    const susp = store.get("b9.exhSusp", null);
    const pick = (t, i, lbl) => `<button class="tpick ${ex.side === i ? "me" : ""}" data-pick="${i}"><small>${lbl}</small>${logo(t)}<b>${esc(t.short)}</b><small>変える</small></button>`;
    $("#exh").innerHTML = `
      <div class="hdr"><button class="back" id="xBack">‹</button><h2>1試合だけ遊ぶ</h2></div>
      <div class="card"><div class="vs">${pick(A, 0, "先攻（ビジター）")}<span class="vsT">VS</span>${pick(H, 1, "後攻（ホーム）")}</div>
        <div class="note2">使える球団：実在12球団、ペナントの自分の球団、作った選手のチーム</div></div>
      <div class="card"><h4>操作する側</h4><div class="mseg" id="xSide"><button data-v="0" class="${ex.side === 0 ? "sel" : ""}">先攻 ${esc(A.short)}</button><button data-v="1" class="${ex.side === 1 ? "sel" : ""}">後攻 ${esc(H.short)}</button></div>
        <h4>${esc(my.short)}の先発投手</h4>
        <select id="xSp"><option value="">おまかせ</option>${sps.map(p => `<option value="${p.id}" ${p.id === ex.sp ? "selected" : ""}>${esc(p.name)}（総合${p.ovr}・${p.velo}km）</option>`).join("")}</select></div>
      <div class="card"><h4>球場</h4>
        <select id="xPark">${Parks.LIST.map(p => `<option value="${p.key}" ${p.key === ex.park ? "selected" : ""}>${esc(Parks.name(p.key))}${p.team ? "（" + esc(teamBy(p.team).short) + "）" : "（オリジナル）"}</option>`).join("")}</select>
        <div class="note2">${esc(pk.theme)}</div>
        <h4>昼夜</h4><div class="mseg" id="xDay"><button data-v="1" class="${ex.day ? "sel" : ""}">デーゲーム</button><button data-v="0" class="${ex.day ? "" : "sel"}">ナイター</button></div>
        <h4>イニング</h4><div class="step"><button id="xInnM">−</button><b>${ex.inn}回</b><button id="xInnP">＋</button><span class="note2">1〜9回で選べる</span></div></div>
      ${susp ? `<button class="mbtn sub" id="xResume">中断した試合を再開（${esc(susp.label)}）</button>` : ""}
      <button class="mbtn" id="xGo">プレイボール</button>`;
    const save = () => store.set("b9.exh", ex);
    $("#xBack").onclick = () => { click(); home(); };
    $$("#exh [data-pick]").forEach(b => b.onclick = () => { click(); pickTeam(Number(b.dataset.pick)); });
    $$("#xSide button").forEach(b => b.onclick = () => { ex.side = Number(b.dataset.v); ex.sp = ""; save(); exhibition(); });
    $("#xSp").onchange = e => { ex.sp = e.target.value; save(); };
    $("#xPark").onchange = e => { ex.park = e.target.value; save(); exhibition(); };
    $$("#xDay button").forEach(b => b.onclick = () => { ex.day = b.dataset.v === "1"; save(); exhibition(); });
    $("#xInnM").onclick = () => { ex.inn = Math.max(1, ex.inn - 1); save(); exhibition(); };
    $("#xInnP").onclick = () => { ex.inn = Math.min(9, ex.inn + 1); save(); exhibition(); };
    $("#xGo").onclick = () => {
      click();
      const starters = [null, null];
      if (ex.sp) starters[ex.side] = my.players.find(p => p.id === ex.sp);
      const park = Parks.forGame(ex.park, { roofOpen: Parks.roofOpen(ex.park, ex.day), isDay: ex.day });
      const label = `${A.short}対${H.short}`;
      const meta = { side: ex.side, isDay: ex.day, inn: ex.inn, label };
      GameUI.startGame({ away: A, home: H, userSide: ex.side, park, isDay: ex.day, innings: ex.inn, starters, label: "1試合", onLeave: exhibition, doneLabel: "もどる",
        onSuspend: json => store.set("b9.exhSusp", Object.assign({ g: json }, meta)), onEnd: () => localStorage.removeItem("b9.exhSusp") });
    };
    if ($("#xResume")) $("#xResume").onclick = () => {
      click();
      const R = susp.g;
      GameUI.startGame({ away: R.teams[0], home: R.teams[1], userSide: susp.side, park: R.f.park, isDay: susp.isDay, innings: susp.inn, resume: R, label: "1試合", onLeave: exhibition, doneLabel: "もどる",
        onSuspend: json => store.set("b9.exhSusp", Object.assign({}, susp, { g: json })), onEnd: () => localStorage.removeItem("b9.exhSusp") });
    };
  }
  function pickTeam(i) {
    const cur = i ? ex.home : ex.away, other = i ? ex.away : ex.home;
    const btn = (k, t) => `<button data-t="${k}" class="${k === cur ? "sel" : ""}" ${k === other ? "disabled style='opacity:.35'" : ""}>${logo(t)}${esc(t.short)}</button>`;
    const grp = lg => `<div class="lg">${lg}・リーグ</div><div class="tgrid">${TEAMS.filter(t => t.league === lg).map(t => btn(t.key, t)).join("")}</div>`;
    const mine = [1, 2, 3].map(n => ["slot" + n, exTeam("slot" + n)]).filter(x => x[1]);
    const made = window.Create && Create.list().length ? [["created", exTeam("created")]] : [];
    const extra = mine.length || made.length ? `<div class="lg">ペナントの自分の球団・作った選手</div><div class="tgrid">${mine.map(([k, t]) => btn(k, Object.assign({}, t, { short: t.short + "（セーブ" + k.slice(4) + "）" }))).join("")}${made.map(([k, t]) => btn(k, t)).join("")}</div>` : "";
    sheet(`<h3>${i ? "後攻（ホーム）" : "先攻（ビジター）"}の球団</h3>${grp("パ")}${grp("セ")}${extra}`);
    $$("#msheetIn [data-t]").forEach(b => b.onclick = () => {
      if (i) { ex.home = b.dataset.t; const t = exTeam(ex.home); ex.park = (t && t.park) || Parks.ofTeam(ex.home) || ex.park; } else ex.away = b.dataset.t;
      ex.sp = ""; store.set("b9.exh", ex); closeSheet(); exhibition();
    });
  }

  // ================= 設定 =================
  function settings() {
    GameUI.show("settings");
    const S = Settings.get();
    const on = window.SFX ? SFX.on : false, vol = window.SFX ? SFX.vol : 0.7;
    const sl = slots(), P = window.Pennant;
    const SP = ["", "ゆっくり", "ふつう", "速い", "とても速い"];
    $("#settings").innerHTML = `
      <div class="hdr"><button class="back" id="sBack">‹</button><h2>設定</h2></div>
      <div class="card"><h4>サウンド</h4>
        <div class="row"><span>効果音</span><button class="toggle ${on ? "on" : ""}" id="sSnd" aria-label="効果音"></button></div>
        <div class="row"><span>音量</span><span class="v" id="sVolV">${Math.round(vol * 100)}</span></div>
        <input type="range" id="sVol" min="0" max="100" value="${Math.round(vol * 100)}"></div>
      <div class="card"><h4>難しさ（CPUの強さ）</h4>
        <div class="mseg" id="sLv">${[1, 2, 3, 4, 5].map(v => `<button data-v="${v}" class="${S.level === v ? "sel" : ""}">${v}</button>`).join("")}</div>
        <div class="note2">1がやさしい、3がふつう、5がむずかしい。CPUの打撃（当てる上手さ・選球眼）と投球（制球）が変わります。球団編成・トレードの賢さはペナントを作ったあとに効くようになります</div></div>
      <div class="card"><h4>演出の速さ（自動進行）</h4>
        <div class="mseg" id="sSp">${[1, 2, 3, 4].map(v => `<button data-v="${v}" class="${S.speed === v ? "sel" : ""}">${SP[v]}</button>`).join("")}</div></div>
      <div class="card"><h4>セーブデータ</h4>
        ${sl.map((s, i) => `<div class="slot"><span>セーブ${i + 1}</span><span class="v">${s && P ? esc(P.slotLabel(s)) : "空き"}</span></div>`).join("")}
        <div class="grid2"><button class="mbtn sub" id="sExp">書き出す</button><button class="mbtn sub" id="sImp">読み込む</button></div>
        <input type="file" id="sFile" accept=".json,application/json" style="display:none">
        <div class="note2">ファイルに書き出して iCloud Drive などに保存し、そこから戻せます（設定・セーブ・作った選手をまとめて保存）</div></div>
      <button class="mbtn sub" id="sPark">球場の名前を変える　›</button>`;
    $("#sBack").onclick = () => { click(); home(); };
    $("#sSnd").onclick = () => { if (window.SFX) SFX.setOn(!SFX.on); settings(); };
    $("#sVol").oninput = e => { const v = Number(e.target.value) / 100; if (window.SFX) SFX.setVol(v); $("#sVolV").textContent = Math.round(v * 100); };
    $("#sVol").onchange = () => click();
    $$("#sLv button").forEach(b => b.onclick = () => { Settings.set({ level: Number(b.dataset.v) }); click(); settings(); });
    $$("#sSp button").forEach(b => b.onclick = () => { Settings.set({ speed: Number(b.dataset.v) }); click(); settings(); });
    $("#sExp").onclick = exportSave;
    $("#sImp").onclick = () => $("#sFile").click();
    $("#sFile").onchange = e => { const f = e.target.files[0]; if (f) importSave(f); e.target.value = ""; };
    $("#sPark").onclick = () => { click(); parkNames(); };
  }
  function parkNames() {
    const row = p => `<label class="pn">${p.team ? esc(teamBy(p.team).short) + "の本拠地" : "オリジナル：" + esc(p.theme.split("。")[0])}<input data-pk="${p.key}" value="${esc(Parks.name(p.key))}" placeholder="${esc(p.name)}"></label>`;
    sheet(`<h3>球場の名前</h3><div class="note2" style="font-size:12px;color:rgba(255,255,255,.65)">変えるとすぐ反映されます（進行中のペナントにも）。空にすると元の名前に戻ります</div>
      ${Parks.LIST.map(row).join("")}`);
    $$("#msheetIn [data-pk]").forEach(inp => inp.onchange = () => { Parks.setName(inp.dataset.pk, inp.value); inp.value = Parks.name(inp.dataset.pk); });
  }
  // 書き出し：b9. で始まる保存内容をまとめて1つのファイルに
  function exportSave() {
    const data = { app: "BASEBALL9", ver: 1, at: new Date().toISOString(), items: {} };
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith("b9.")) data.items[k] = localStorage.getItem(k); }
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const d = new Date(), name = `baseball9-save-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}.json`;
    const file = typeof File === "function" ? new File([blob], name, { type: "application/json" }) : null;
    // iPhone は共有シートから「ファイルに保存」できる
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: "BASEBALL 9 セーブ" }).catch(() => { }); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function importSave(f) {
    const r = new FileReader();
    r.onload = () => {
      let data; try { data = JSON.parse(r.result); } catch (e) { data = null; }
      if (!data || data.app !== "BASEBALL9" || !data.items) { alert("BASEBALL 9 のセーブファイルではありません"); return; }
      if (!confirm("今のセーブ・設定を、このファイルの内容で置き換えます。よろしいですか？")) return;
      const del = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith("b9.")) del.push(k); }
      del.forEach(k => localStorage.removeItem(k));
      for (const k in data.items) if (k.startsWith("b9.")) localStorage.setItem(k, data.items[k]);
      location.reload();
    };
    r.readAsText(f);
  }

  window.App = { home, exhibition, settings, sheet, closeSheet, logo, store, esc, teamBy };
  home();
})();
