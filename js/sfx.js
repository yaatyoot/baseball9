// 効果音：Web Audio で音を合成して鳴らす（音声ファイルは使わない）。リアル寄りの音
// 審判の声（ストライク・アウトなど）は端末の読み上げ機能（speechSynthesis）を使う
(function (root) {
  "use strict";
  let ctx = null, master = null, noiseBuf = null, pinkBuf = null;
  let on = true, vol = 0.7;
  try { on = localStorage.getItem("b9.sound") !== "off"; const v = localStorage.getItem("b9.vol"); if (v != null) vol = Math.max(0, Math.min(1, Number(v))); } catch (e) { }

  function init() {
    if (ctx) return ctx;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) { }
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.8 * vol / 0.7; master.connect(ctx.destination);
    // 白いノイズと、少しこもったノイズ（歓声用）
    const n = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    pinkBuf = ctx.createBuffer(1, n, ctx.sampleRate);
    const p = pinkBuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048; p[i] = (b0 + b1 + b2) * 3; }
    return ctx;
  }
  // iPhone：
  //  ・画面に触れたその操作の中で音を有効にし、無音を一度鳴らす必要がある（ボタンが操作を止めても受け取れるよう、先に受け取る）
  //  ・マナーモード（消音スイッチ）でも鳴るよう、音の種類を「再生」にする（Safari 16.4 以降）
  //  ・審判の声（読み上げ）も最初の操作の中で一度呼んでおく
  let unlocked = false;
  function unlock() {
    try { if (navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback"; } catch (e) { }
    const c = init(); if (!c) return;
    if (c.state !== "running") { try { c.resume(); } catch (e) { } }
    if (!unlocked) {
      unlocked = true;
      try { const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); } catch (e) { }
      try { if (root.speechSynthesis && root.SpeechSynthesisUtterance) { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; root.speechSynthesis.speak(u); } } catch (e) { }
    }
  }
  ["touchstart", "touchend", "pointerdown", "mousedown", "click", "keydown"].forEach(ev => root.addEventListener && root.addEventListener(ev, unlock, { capture: true, passive: true }));
  // 画面を切り替えて戻ってきたとき、止まった音を再開
  if (root.document) root.document.addEventListener("visibilitychange", () => { if (!root.document.hidden && ctx && ctx.state !== "running") { try { ctx.resume(); } catch (e) { } } });

  const ok = () => { if (!on || !init() || ctx.state === "closed") return false; if (ctx.state !== "running") { try { ctx.resume(); } catch (e) { } } return true; };
  const T = () => ctx.currentTime;
  function env(g, t, a, peak, dcy, end) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(end || 0.0001, t + a + dcy); }
  function noise(t, dur, filters, peak, a, buf) {
    a = a || 0.002;
    const s = ctx.createBufferSource(); s.buffer = buf || noiseBuf; s.loop = true;
    let node = s;
    for (const f of filters) { const bq = ctx.createBiquadFilter(); bq.type = f[0]; bq.frequency.value = f[1]; if (f[2]) bq.Q.value = f[2]; node.connect(bq); node = bq; }
    const g = ctx.createGain(); env(g, t, a || 0.002, peak, dur); node.connect(g); g.connect(master);
    s.start(t, Math.random()); s.stop(t + dur + a + 0.05);
    return { s, g };
  }
  function tone(t, f, dur, peak, type, f2, a) {
    const o = ctx.createOscillator(); o.type = type || "sine"; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = ctx.createGain(); env(g, t, a || 0.002, peak, dur); o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // ---- 個々の音 ----
  const S = {
    // 投げる：腕を振る風切り音
    pitch() { if (!ok()) return; const t = T(); noise(t, 0.18, [["bandpass", 900, 0.8]], 0.25, 0.04); },
    // 捕手のミットに収まる「パーン」
    mitt(strong) { if (!ok()) return; const t = T(); noise(t, 0.09, [["bandpass", 1600, 1.2]], strong ? 0.9 : 0.7); tone(t, 170, 0.08, 0.5, "sine", 90); },
    // 野手のグラブで捕る（ミットより軽い）
    glove() { if (!ok()) return; const t = T(); noise(t, 0.05, [["bandpass", 2200, 1.5]], 0.35); tone(t, 260, 0.04, 0.2, "sine", 150); },
    // 空振り：バットの風切り音
    swing() { if (!ok()) return; const t = T(); const n = noise(t, 0.22, [["bandpass", 600, 1.2]], 0.35, 0.05); },
    // 打球音：q は当たりの良さ（0=詰まり・先っぽ、1=芯）。芯は乾いた高い音、詰まりは鈍い音
    bat(q) {
      if (!ok()) return; const t = T(); q = Math.max(0, Math.min(1, q == null ? 0.7 : q));
      noise(t, 0.04 + q * 0.05, [["highpass", 900 + q * 1500], ["peaking", 2600, 2]], 0.6 + q * 0.5, 0.001);
      tone(t, 900 + q * 700, 0.06 + q * 0.12, 0.25 + q * 0.3, "triangle", 700 + q * 500, 0.001);   // 木の鳴り
      if (q < 0.4) tone(t, 180, 0.12, 0.45, "sine", 110, 0.001);                                     // 詰まった鈍い音
    },
    foul() { S.bat(0.35); },
    // 歓声：size 0.3（ため息まじりのどよめき）〜1（ホームランの大歓声）
    cheer(size) {
      if (!ok()) return; const t = T(); size = size == null ? 0.6 : size;
      const dur = 1.2 + size * 2.8;
      const s = ctx.createBufferSource(); s.buffer = pinkBuf; s.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1100; bp.Q.value = 0.6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25 + size * 0.5, t + 0.25 + size * 0.3);
      g.gain.setValueAtTime(0.25 + size * 0.5, t + dur * 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(bp); bp.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.1);
      // 拍手（細かいパチパチ）
      for (let i = 0; i < 18 * size; i++) { const tt = t + 0.2 + Math.random() * dur * 0.7; noise(tt, 0.02, [["bandpass", 2500 + Math.random() * 1500, 2]], 0.08 + Math.random() * 0.08); }
    },
    ooh() { if (!ok()) return; const t = T(); const s = ctx.createBufferSource(); s.buffer = pinkBuf; s.loop = true; const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 2; bp.frequency.setValueAtTime(500, t); bp.frequency.linearRampToValueAtTime(380, t + 1.2); const g = ctx.createGain(); env(g, t, 0.2, 0.35, 1.1); s.connect(bp); bp.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + 1.5); },
    // 得点のファンファーレ（金管風、オリジナルの短い節）
    fanfare() {
      if (!ok()) return; const t = T();
      const notes = [[0, 523], [0.14, 659], [0.28, 784], [0.42, 1047], [0.62, 784], [0.76, 1047]];
      for (const [dt, f] of notes) {
        const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f;
        const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2200; lp.Q.value = 1;
        const g = ctx.createGain(); const d = dt >= 0.76 ? 0.55 : 0.13;
        g.gain.setValueAtTime(0.0001, t + dt); g.gain.exponentialRampToValueAtTime(0.14, t + dt + 0.02); g.gain.setValueAtTime(0.14, t + dt + d * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + d);
        o.connect(lp); lp.connect(g); g.connect(master); o.start(t + dt); o.stop(t + dt + d + 0.05);
      }
    },
    // メニューの操作音
    click() { if (!ok()) return; const t = T(); tone(t, 1800, 0.03, 0.12, "square", 1200); },
    // 審判の声（端末の読み上げ）。読み上げが使えない端末では短い合図音
    call(text) {
      if (!on) return;
      const sp = root.speechSynthesis;
      if (sp && root.SpeechSynthesisUtterance) {
        try {
          sp.cancel();
          const u = new SpeechSynthesisUtterance(text);
          u.lang = "ja-JP"; u.rate = 1.25; u.pitch = 0.7; u.volume = Math.min(1, vol / 0.7);
          const v = sp.getVoices().find(x => /ja/i.test(x.lang) && /male|otoya|ichiro|hattori/i.test(x.name)) || sp.getVoices().find(x => /ja/i.test(x.lang));
          if (v) u.voice = v;
          sp.speak(u); return;
        } catch (e) { }
      }
      if (ok()) tone(T(), 440, 0.15, 0.2, "square");
    },
  };
  // 音でエラーが起きても試合は止めない
  const safe = {};
  for (const k in S) safe[k] = function () { try { return S[k].apply(null, arguments); } catch (e) { } };
  // 注意：Object.assign では get が値として写されるので、状態は defineProperty で読む
  const api = Object.assign({}, safe);
  Object.defineProperty(api, "on", { get: () => on });
  Object.defineProperty(api, "state", { get: () => ctx ? ctx.state : "none" });
  api.setOn = v => { on = !!v; try { localStorage.setItem("b9.sound", on ? "on" : "off"); } catch (e) { } if (!on && root.speechSynthesis) root.speechSynthesis.cancel(); if (on) { unlock(); S.click(); } };
  Object.defineProperty(api, "vol", { get: () => vol });
  api.setVol = v => { vol = Math.max(0, Math.min(1, v)); try { localStorage.setItem("b9.vol", String(vol)); } catch (e) { } if (master) master.gain.value = 0.8 * vol / 0.7; };
  root.SFX = api;
})(typeof window !== "undefined" ? window : this);
