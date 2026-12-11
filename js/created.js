/* 作った選手と、既存選手の編集を、ゲームのデータ（TEAMS）に反映する（ペナントや1試合より先に読み込む）。
   b9.edits：既存選手の編集（選手id → 変えた項目）、b9.created：作った選手の一覧（place に球団を入れると、その球団の選手になる） */
(function (root) {
  "use strict";
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const edits = get("b9.edits", {});
  for (const t of root.TEAMS) for (const p of t.players) if (edits[p.id]) Object.assign(p, edits[p.id]);
  for (const cp of get("b9.created", [])) {
    if (!cp.place) continue;
    const t = root.TEAMS.find(x => x.key === cp.place); if (!t || t.players.length >= 40) continue;
    t.players.push(Object.assign({}, cp, { id: "cp-" + cp.cid }));
  }
})(window);
