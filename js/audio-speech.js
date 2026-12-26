'use strict';
/* =========================================================
   audio-speech.js — TTS (giọng đọc Anh/Nhật), Speech-to-Text, Ghi âm & phát đối chiếu
   Tối ưu cho Chrome Android:
   - Android: SpeechRecognition chạy continuous=false và tự khởi động lại khi vẫn đang giữ nút
     (tránh lỗi lặp chữ của chế độ continuous trên Android).
   - Có 3 chế độ thu: both (bắt chữ + ghi âm), stt (chỉ bắt chữ), rec (chỉ ghi âm)
     vì một số máy Android không cho 2 tiến trình cùng dùng micro.
   ========================================================= */
const Speech = (() => {
  const synth = window.speechSynthesis || null;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const IS_ANDROID = /Android/i.test(navigator.userAgent);
  let voices = [];
  let currentAudio = null;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function loadVoices() { voices = synth ? synth.getVoices() : []; }
  if (synth) { loadVoices(); synth.addEventListener && synth.addEventListener('voiceschanged', loadVoices); }

  const normLang = l => String(l || '').toLowerCase().replace('_', '-');
  function voicesFor(prefix) { return voices.filter(v => normLang(v.lang).startsWith(prefix)); }
  function pickVoice(lang, alt = false) {
    const s = Store.settings;
    const l = normLang(lang);
    const list = voicesFor(l.slice(0, 2));
    const pref = lang.startsWith('ja') ? s.voiceJa : s.voiceEn;
    let main = pref ? voices.find(v => v.voiceURI === pref) : null;
    if (!main) {
      main = voices.find(v => normLang(v.lang) === l && /google/i.test(v.name))
        || voices.find(v => normLang(v.lang) === l)
        || list[0] || null;
    }
    if (alt && list.length > 1) return list.find(v => !main || v.voiceURI !== main.voiceURI) || main;
    return main;
  }

  let gen = 0;          // tăng mỗi lần dừng để huỷ chuỗi phát online đang chạy
  let srBroken = false; // nhận diện trên máy đã lỗi (máy không có dịch vụ Google) → dùng online
  function stopAll() {
    gen++;
    if (synth) synth.cancel();
    if (currentAudio) { try { currentAudio.pause(); } catch (_) {} currentAudio = null; }
  }

  /* Có cần dùng giọng đọc online không? (máy không có giọng cho ngôn ngữ này) */
  function needOnline(lang) {
    const m = Store.settings.ttsMode || 'auto';
    if (m === 'online') return true;
    if (!synth) return true;
    if (m === 'device') return false;
    const p = normLang(lang).slice(0, 2);
    if (!voices.length) return p !== 'en'; // chưa có danh sách giọng: chỉ tin tiếng Anh
    return !voicesFor(p).length;
  }
  function chunkText(text, max = 180) {
    const parts = String(text).split(/(?<=[。、！？.!?,;:])\s*/);
    const out = []; let cur = '';
    for (const p of parts) {
      if ((cur + p).length > max && cur) { out.push(cur); cur = ''; }
      cur += (cur && !/[\u3000-\u9fff]/.test(p[0] || '') ? ' ' : '') + p;
      while (cur.length > max) { out.push(cur.slice(0, max)); cur = cur.slice(max); }
    }
    if (cur.trim()) out.push(cur);
    return out;
  }
  /* Giọng đọc online (Google Translate TTS) — dùng cho máy không có giọng Nhật/Việt */
  const ONLINE_BOOST = 1.2;
  const TTS_CACHE = 'kiki-tts-v1';
  const TTS_MAX = 250;
  let ttsCorsBlocked = false;

  async function getCachedTtsUrl(url) {
    if ('caches' in window && !ttsCorsBlocked) {
      try {
        const cache = await caches.open(TTS_CACHE);
        const hit = await cache.match(url);
        if (hit) return { src: URL.createObjectURL(await hit.blob()), revoke: true };
        const res = await fetch(url, { mode: 'cors' });
        if (res && res.ok) {
          await cache.put(url, res.clone());
          const keys = await cache.keys();
          if (keys.length > TTS_MAX) {
            for (let i = 0; i < keys.length - TTS_MAX; i++) await cache.delete(keys[i]);
          }
          return { src: URL.createObjectURL(await res.blob()), revoke: true };
        }
      } catch (_) {
        if (navigator.onLine) ttsCorsBlocked = true;
      }
    }
    return { src: url, revoke: false };
  }

  async function ttsCacheStats() {
    if (!('caches' in window)) return { count: 0, bytes: 0 };
    try {
      const has = await caches.has(TTS_CACHE);
      if (!has) return { count: 0, bytes: 0 };
      const cache = await caches.open(TTS_CACHE);
      const keys = await cache.keys();
      let bytes = 0;
      for (const k of keys) {
        const r = await cache.match(k);
        if (r) bytes += (await r.blob()).size;
      }
      return { count: keys.length, bytes };
    } catch (_) { return { count: 0, bytes: 0 }; }
  }

  async function clearTtsCache() {
    if (!('caches' in window)) return false;
    try { return await caches.delete(TTS_CACHE); } catch (_) { return false; }
  }

  async function speakOnline(text, lang, rate, opt = {}) {
    stopAll();
    const my = gen;
    const tl = normLang(lang).split('-')[0];
    let ok = false;
    // Giọng Google gốc khá chậm → tăng nền 1.2x; cache vào Cache API để phát lại tức thì
    const chunks = chunkText(text);
    const urls = chunks.map(c => `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${tl}&q=${encodeURIComponent(c)}`);
    const nextFetch = urls.map(u => getCachedTtsUrl(u));
    const rateMul = Number(opt.rateMul) || 1;
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      if (my !== gen) return true;
      const item = await nextFetch[i];
      if (my !== gen) { if (item.revoke) URL.revokeObjectURL(item.src); return true; }
      const played = await new Promise(resolve => {
        const a = new Audio(item.src);
        currentAudio = a;
        a.preservesPitch = true;
        a.playbackRate = Math.max(0.5, Math.min(2.5, rate * (Store.settings.rate || 1) * ONLINE_BOOST * rateMul));
        let done = false;
        const fin = v => {
          if (!done) {
            done = true; clearTimeout(t);
            if (item.revoke) setTimeout(() => URL.revokeObjectURL(item.src), 200);
            resolve(v);
          }
        };
        a.onended = () => fin(true);
        a.onerror = () => fin(false);
        const t = setTimeout(() => fin(true), 15000 + c.length * 300);
        a.play().catch(() => fin(false));
      });
      if (!played && !ok) return false; // câu đầu đã lỗi (mất mạng) → để giọng máy đọc thay
      ok = ok || played;
    }
    return true;
  }

  async function speak(text, lang = 'en-US', rate = 1, opt = {}) {
    if (!text) return;
    if (needOnline(lang)) {
      const ok = await speakOnline(text, lang, rate, opt);
      if (ok || !synth) return;
    }
    if (!synth) return;
    stopAll();
    await sleep(60); // Android: cancel() rồi speak() ngay hay bị nuốt câu
    return new Promise(resolve => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      const v = pickVoice(lang, !!opt.voiceAlt); if (v) u.voice = v;
      u.rate = Math.max(0.3, Math.min(2, rate * (Store.settings.rate || 1) * (Number(opt.rateMul) || 1)));
      if (opt.pitch) u.pitch = Math.max(0.5, Math.min(2, opt.pitch));
      let done = false;
      const finish = () => { if (!done) { done = true; clearTimeout(t); resolve(); } };
      u.onend = finish; u.onerror = finish;
      // Phòng khi onend không bắn (một số máy Android)
      const t = setTimeout(finish, 2500 + text.length * (lang.startsWith('ja') ? 260 : 110) / u.rate);
      synth.speak(u);
    });
  }

  function playUrl(url) {
    return new Promise(resolve => {
      if (!url) return resolve();
      stopAll();
      const a = new Audio(url);
      currentAudio = a;
      a.onended = a.onerror = () => resolve();
      a.play().catch(() => resolve());
    });
  }

  /* So giọng: phát giọng mẫu rồi phát ngay giọng bạn vừa thu */
  async function compare(text, lang, url) {
    await speak(text, lang, 1);
    await sleep(350);
    await playUrl(url);
  }

  const SR_ERR = {
    'not-allowed': 'Chưa cấp quyền micro cho trang này.',
    'service-not-allowed': 'Trình duyệt chặn nhận diện giọng nói. Hãy dùng Chrome.',
    'audio-capture': 'Không lấy được micro. Nếu đang ở chế độ "Bắt chữ + Ghi âm", hãy thử đổi sang "Chỉ bắt chữ" trong Cài đặt.',
    'network': 'Nhận diện giọng nói cần Internet (Chrome gửi âm thanh lên Google để nhận diện).',
    'language-not-supported': 'Máy chưa hỗ trợ nhận diện ngôn ngữ này.'
  };

  /* Bắt đầu một phiên thu: trả về controller { stop(): Promise<{text,url,errors}> } */
  async function capture({ lang = 'en-US', onInterim } = {}) {
    const mode = Store.settings.captureMode || 'both';
    const sttMode = Store.settings.sttMode || 'auto';
    const canRec = !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    const cloudOk = sttMode !== 'device' && typeof AI !== 'undefined' && AI.anyKey();
    // Dùng nhận diện online khi: chọn "Online", hoặc máy không có/đã lỗi nhận diện của Google
    const useCloud = cloudOk && canRec && (sttMode === 'cloud' || !SR || srBroken);
    const useStt = !useCloud && mode !== 'rec' && !!SR;
    const useRec = canRec && (mode !== 'stt' || useCloud || (cloudOk && sttMode === 'auto'));
    const st = { final: '', sess: '', interim: '', active: true, fatal: false, errors: [], chunks: [] };
    let stream = null, recorder = null, rec = null, endResolve;
    const ended = new Promise(r => endResolve = r);

    if (useRec) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = e => { if (e.data && e.data.size) st.chunks.push(e.data); };
        recorder.start(250);
      } catch (e) {
        st.errors.push(e.name === 'NotAllowedError' ? 'Chưa cấp quyền micro. Vào biểu tượng 🔒 cạnh địa chỉ web → Quyền → Micro → Cho phép.' : 'Không mở được micro (' + e.name + ').');
      }
    }

    const emit = () => onInterim && onInterim((st.final + ' ' + st.sess + ' ' + st.interim).replace(/\s+/g, ' ').trim());
    function startSR() {
      rec = new SR();
      rec.lang = lang;
      rec.interimResults = true;
      rec.continuous = !IS_ANDROID;
      rec.maxAlternatives = 1;
      st.sess = ''; st.interim = '';
      rec.onresult = e => {
        let f = '', i = '';
        for (let k = 0; k < e.results.length; k++) {
          const r = e.results[k];
          if (r.isFinal) f += r[0].transcript + ' '; else i += r[0].transcript + ' ';
        }
        st.sess = f; st.interim = i; emit();
      };
      rec.onerror = e => {
        if (e.error === 'no-speech' || e.error === 'aborted') return;
        st.errors.push(SR_ERR[e.error] || ('Lỗi nhận diện: ' + e.error));
        if (['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported', 'network'].includes(e.error)) st.fatal = true;
        if (['service-not-allowed', 'network', 'language-not-supported'].includes(e.error)) { st.srFail = true; srBroken = true; }
      };
      rec.onend = () => {
        st.final += ' ' + (st.sess || st.interim);
        st.sess = ''; st.interim = '';
        if (st.active && !st.fatal) { try { startSR(); return; } catch (_) { /* fallthrough */ } }
        endResolve();
      };
      try { rec.start(); } catch (e) { st.errors.push('Không khởi động được nhận diện giọng nói.'); endResolve(); }
    }
    if (useStt) startSR(); else endResolve();

    return {
      async stop() {
        st.active = false;
        if (rec) { try { rec.stop(); } catch (_) {} }
        await Promise.race([ended, sleep(2500)]);
        if (recorder && recorder.state !== 'inactive') {
          await new Promise(r => { recorder.onstop = r; try { recorder.stop(); } catch (_) { r(); } });
        }
        if (stream) stream.getTracks().forEach(t => t.stop());
        let url = null, blob = null;
        if (st.chunks.length) { blob = new Blob(st.chunks, { type: (recorder && recorder.mimeType) || 'audio/webm' }); url = URL.createObjectURL(blob); }
        let text = st.final.replace(/\s+/g, ' ').trim(), stt = useStt, errors = [...new Set(st.errors)];
        // Nhận diện online bằng AI (Groq Whisper / Gemini) nếu máy không tự nhận diện được
        if (blob && cloudOk && (useCloud || (!text && st.srFail))) {
          try {
            onInterim && onInterim('☁️ Đang nhận diện online…');
            text = (await AI.transcribe(blob, lang)).trim();
            stt = true; errors = [];
          } catch (e) { errors.push('Nhận diện online lỗi: ' + e.message); }
        } else if (!text && st.srFail && !cloudOk) {
          errors.push('Máy này không có dịch vụ nhận diện giọng nói của Google. Vào Cài đặt → AI dán key (Groq/Gemini) để app nhận diện online.');
        }
        return { text, url, errors, stt };
      }
    };
  }

  /* ---------- Chấm điểm khớp từ ---------- */
  function kataToHira(s) { return s.replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)); }
  function tokens(s, lang) {
    if (lang.startsWith('ja')) return [...kataToHira(String(s)).replace(/[\s、。！？!?,.・「」『』（）()ー〜~…：:]/g, '')];
    return String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9'\s-]/g, ' ').replace(/-/g, ' ').split(/\s+/).filter(Boolean);
  }
  function lcs(a, b) {
    const n = a.length, m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const hit = new Array(n).fill(false);
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { hit[i] = true; i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
    }
    return { len: dp[0][0], hit };
  }
  /* refs: một hoặc nhiều đáp án tham chiếu (vd tiếng Nhật: chữ Kanji + cách đọc kana) */
  function score(heard, refs, lang) {
    const h = tokens(heard, lang);
    let best = null;
    for (const ref of [].concat(refs)) {
      const r = tokens(ref, lang);
      if (!r.length) continue;
      const { len, hit } = lcs(r, h);
      const pct = Math.round(100 * len / Math.max(r.length, h.length * 0.85 || 1));
      const cand = { pct: Math.min(100, pct), ref: r, hit, lang };
      if (!best || cand.pct > best.pct) best = cand;
    }
    return best || { pct: 0, ref: [], hit: [], lang };
  }

  return {
    speak, playUrl, compare, capture, stopAll, score, tokens,
    ttsCacheStats, clearTtsCache,
    get voices() { return voices; }, voicesFor, pickVoice, loadVoices, needOnline,
    sttReady() { return (!!SR && !srBroken) || (typeof AI !== 'undefined' && AI.anyKey() && !!window.MediaRecorder && (Store.settings.sttMode || 'auto') !== 'device'); },
    get srBroken() { return srBroken; },
    hasTTS: !!synth, hasSTT: !!SR, hasRec: !!window.MediaRecorder, IS_ANDROID
  };
})();
