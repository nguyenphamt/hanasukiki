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
  function pickVoice(lang) {
    const s = Store.settings;
    const pref = lang.startsWith('ja') ? s.voiceJa : s.voiceEn;
    if (pref) { const v = voices.find(v => v.voiceURI === pref); if (v) return v; }
    const l = normLang(lang);
    return voices.find(v => normLang(v.lang) === l && /google/i.test(v.name))
      || voices.find(v => normLang(v.lang) === l)
      || voices.find(v => normLang(v.lang).startsWith(l.slice(0, 2))) || null;
  }

  function stopAll() {
    if (synth) synth.cancel();
    if (currentAudio) { try { currentAudio.pause(); } catch (_) {} currentAudio = null; }
  }

  async function speak(text, lang = 'en-US', rate = 1) {
    if (!synth || !text) return;
    stopAll();
    await sleep(60); // Android: cancel() rồi speak() ngay hay bị nuốt câu
    return new Promise(resolve => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      const v = pickVoice(lang); if (v) u.voice = v;
      u.rate = Math.max(0.3, Math.min(2, rate * (Store.settings.rate || 1)));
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
    const useStt = mode !== 'rec' && !!SR;
    const useRec = mode !== 'stt' && !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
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
        if (['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'].includes(e.error)) st.fatal = true;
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
        let url = null;
        if (st.chunks.length) url = URL.createObjectURL(new Blob(st.chunks, { type: (recorder && recorder.mimeType) || 'audio/webm' }));
        return { text: st.final.replace(/\s+/g, ' ').trim(), url, errors: [...new Set(st.errors)], stt: useStt };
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
    get voices() { return voices; }, voicesFor, pickVoice, loadVoices,
    hasTTS: !!synth, hasSTT: !!SR, hasRec: !!window.MediaRecorder, IS_ANDROID
  };
})();
