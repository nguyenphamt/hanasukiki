'use strict';
/* =========================================================
   podcast.js — Podcast AI cá nhân (W2/C1)
   - Tự gom từ Sổ tay & thẻ SRS hay sai để AI viết hội thoại 2 người
   - Phát 2 giọng phân biệt, transcript tô sáng theo câu, chạy nền + bỏ túi
   ========================================================= */
(() => {
  const { $, $$, esc, shuffle, toast, JA, EN, D, route, onCleanup, setTitle, aiKeyCard, findItem } = App;

  const TOPICS = {
    ja: ['Đời sống hàng ngày', 'Ở công ty Nhật', 'Đi ăn / Mua sắm', 'Hẹn gặp bạn bè'],
    en: ['Họp nhóm & Báo cáo tiến độ', 'Trao đổi công việc hàng ngày', 'Cà phê & Tán gẫu văn phòng', 'Giải quyết sự cố khách hàng']
  };

  function collectWords(lang) {
    const picked = [];
    const seen = new Set();
    const push = w => {
      const s = String(w || '').trim();
      if (!s || seen.has(s.toLowerCase())) return;
      seen.add(s.toLowerCase());
      picked.push(s);
    };

    // 1. Ưu tiên thẻ SRS hay sai hoặc có độ khó cao
    const srsEntries = Object.entries(Store.data.srs || {})
      .filter(([, c]) => (c.lapses || 0) > 0 || (c.ef || 2.5) < 2.3)
      .sort((a, b) => (b[1].lapses || 0) - (a[1].lapses || 0));
    for (const [k] of srsEntries) {
      if (picked.length >= 8) break;
      const isJa = k.startsWith('ja:') || k.startsWith('jv:') || k.startsWith('gr:') || k.startsWith('mn:');
      const it = findItem(k);
      if (!it) continue;
      if (k.startsWith('mv:')) { if (it.lang === lang) push(it.word); }
      else if (lang === 'ja' && isJa) push(it.k || (it.f ? App.furi(it.f).plain : '') || it.word || '');
      else if (lang === 'en' && !isJa) push(it.blank || '');
    }

    // 2. Lấy thêm từ Sổ tay của tôi
    const mv = shuffle((Store.data.myVocab || []).filter(x => x.lang === lang));
    for (const x of mv) { if (picked.length >= 12) break; push(x.word); }

    // 3. Nếu người dùng chưa lưu nhiều từ → bù bằng từ cốt lõi sẵn có
    if (picked.length < 5) {
      if (lang === 'ja' && D.vocab && D.vocab.words) {
        for (const w of shuffle(D.vocab.words)) { if (picked.length >= 8) break; push(w.k); }
      } else if (lang === 'en' && D.en && D.en.listen) {
        for (const w of shuffle(D.en.listen)) { if (picked.length >= 8) break; push(w.blank); }
      }
    }
    return picked.slice(0, 12);
  }

  route('podcast', v => {
    setTitle('🎙️ Podcast AI cá nhân', '#/');
    let lang = 'ja', level = 'N5', topic = TOPICS.ja[0], customTopic = '';
    let busy = false;
    let activePod = (Store.data.podcasts && Store.data.podcasts[0]) || null;
    let playing = false, curIdx = 0, runId = 0, speed = 1, showVi = true, pocket = false;
    let wakeLock = null;

    const listPods = () => Store.data.podcasts || (Store.data.podcasts = []);

    async function keepScreen(on) {
      try {
        if (on && 'wakeLock' in navigator && !wakeLock) wakeLock = await navigator.wakeLock.request('screen');
        if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
      } catch (_) { }
    }

    function stopPlay() {
      playing = false; runId++;
      Speech.stopAll();
      keepScreen(false);
      if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = 'paused'; } catch (_) { } }
    }
    onCleanup(stopPlay);

    function syncActiveUI() {
      $$('.pod-line', v).forEach((el, i) => {
        el.classList.toggle('active', i === curIdx);
        if (i === curIdx && playing) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      const pb = $('#podPlay');
      if (pb) pb.textContent = playing ? '⏸ Dừng' : '▶ Phát';
      const pi = $('#podProg');
      if (pi && activePod) pi.textContent = `Câu ${curIdx + 1}/${(activePod.lines || []).length}`;
    }

    async function playLoop(id) {
      if (!activePod || !activePod.lines || !activePod.lines.length) return;
      const lines = activePod.lines;
      const L = activePod.lang === 'ja' ? JA : EN();
      keepScreen(true);
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.metadata = new MediaMetadata({ title: activePod.title || 'Kiki Podcast', artist: `${activePod.lang === 'ja' ? '🇯🇵' : '🇬🇧'} ${activePod.level}` });
          navigator.mediaSession.playbackState = 'playing';
          navigator.mediaSession.setActionHandler('pause', () => { stopPlay(); syncActiveUI(); });
          navigator.mediaSession.setActionHandler('play', () => { if (!playing) { playing = true; runId++; syncActiveUI(); playLoop(runId); } });
          navigator.mediaSession.setActionHandler('nexttrack', () => { curIdx = Math.min(lines.length - 1, curIdx + 1); if (playing) { runId++; playLoop(runId); } syncActiveUI(); });
          navigator.mediaSession.setActionHandler('previoustrack', () => { curIdx = Math.max(0, curIdx - 1); if (playing) { runId++; playLoop(runId); } syncActiveUI(); });
        } catch (_) { }
      }
      while (playing && id === runId && curIdx < lines.length) {
        syncActiveUI();
        const ln = lines[curIdx];
        const isB = String(ln.sp || '').toUpperCase() === 'B';
        const opt = isB ? { pitch: 1.18, voiceAlt: true, rateMul: 0.94 } : { pitch: 1.0, voiceAlt: false, rateMul: 1.0 };
        await Speech.speak(ln.text, L, speed, opt);
        if (!playing || id !== runId) break;
        await App.sleep(280);
        if (!playing || id !== runId) break;
        curIdx++;
      }
      if (id === runId && curIdx >= lines.length) {
        curIdx = 0; stopPlay(); syncActiveUI();
        toast('🎧 Đã phát xong tập Podcast!');
      }
    }

    function renderPlayer() {
      if (!activePod) return '';
      const lines = activePod.lines || [];
      return `
        <div class="card">
          <div class="row between" style="align-items:flex-start">
            <div style="flex:1;min-width:0">
              <b>${activePod.lang === 'ja' ? '🇯🇵' : '🇬🇧'} ${esc(activePod.title)}</b>
              <div class="muted" style="font-size:.82rem">${esc(activePod.level)} · ${esc(activePod.summary || activePod.topic || '')}</div>
            </div>
            <span class="pill" id="podProg">Câu ${curIdx + 1}/${lines.length}</span>
          </div>
          ${(activePod.usedWords || []).length ? `<div class="row" style="gap:4px;margin-top:6px;flex-wrap:wrap">${activePod.usedWords.map(w => `<span class="pill" style="font-size:.75rem">★ ${esc(w)}</span>`).join('')}</div>` : ''}
          <div class="row" style="margin-top:10px;gap:6px;justify-content:center">
            <button class="btn sm" id="podPrev">⏮</button>
            <button class="btn primary" id="podPlay" style="min-width:110px">${playing ? '⏸ Dừng' : '▶ Phát'}</button>
            <button class="btn sm" id="podNext">⏭</button>
          </div>
          <div class="row between" style="margin-top:8px;gap:6px">
            <div class="seg" style="flex:1">${[0.85, 1, 1.15].map(sp => `<button data-spd="${sp}" class="${speed === sp ? 'on' : ''}">${sp}x</button>`).join('')}</div>
            <button class="btn sm" id="podVi">${showVi ? '👁 Ẩn VI' : '👁 Hiện VI'}</button>
            <button class="btn sm" id="podPocket">🌙 Bỏ túi</button>
          </div>
        </div>
        <div class="stack" style="gap:6px">
          ${lines.map((ln, i) => {
            const isB = String(ln.sp || '').toUpperCase() === 'B';
            return `<div class="pod-line ${isB ? 'b' : 'a'}${i === curIdx ? ' active' : ''}" data-li="${i}">
              <small class="muted"><b>${esc(ln.name || ln.sp)}</b></small>
              <div class="${activePod.lang === 'ja' ? 'jp' : ''}" style="font-size:1.02rem;line-height:1.5">${esc(ln.text)}</div>
              ${ln.reading ? `<div class="romaji" style="font-size:.8rem">${esc(ln.reading)}</div>` : ''}
              ${showVi && ln.vi ? `<div class="vi" style="font-size:.86rem">🇻🇳 ${esc(ln.vi)}</div>` : ''}
            </div>`;
          }).join('')}
        </div>`;
    }

    function draw() {
      if (pocket && activePod) {
        v.innerHTML = `<div class="pod-pocket" id="pocketScreen">
          <div class="muted" style="font-size:.9rem">🎧 Đang phát nền (${curIdx + 1}/${(activePod.lines || []).length})</div>
          <div style="font-size:1.1rem;margin:10px 0;text-align:center">${esc(activePod.title)}</div>
          <button class="btn" id="pocketExit">Chạm để mở lại màn hình</button>
        </div>`;
        $('#pocketExit').onclick = () => { pocket = false; draw(); };
        return;
      }

      const words = collectWords(lang);
      const pods = listPods();
      v.innerHTML = `
        ${AI.ready() ? '' : aiKeyCard()}
        <div class="card">
          <b>✨ Tạo tập Podcast từ từ bạn học</b>
          <div class="seg" style="margin:8px 0">
            <button data-pl="ja" class="${lang === 'ja' ? 'on' : ''}">🇯🇵 Tiếng Nhật</button>
            <button data-pl="en" class="${lang === 'en' ? 'on' : ''}">🇬🇧 Tiếng Anh</button>
          </div>
          <div class="seg" style="margin-bottom:8px">
            ${(lang === 'ja' ? ['N5', 'N4'] : ['TOEIC 600', 'TOEIC 700']).map(lv => `<button data-lv="${lv}" class="${level === lv ? 'on' : ''}">${lv}</button>`).join('')}
          </div>
          <div class="chips">${TOPICS[lang].map(tp => `<button class="chip ${topic === tp && !customTopic ? 'on' : ''}" data-tp="${esc(tp)}">${esc(tp)}</button>`).join('')}</div>
          <input type="text" id="podCustom" value="${esc(customTopic)}" placeholder="Hoặc nhập chủ đề riêng…" style="margin-top:6px">
          <div style="margin-top:8px">
            <small class="muted">Từ ưu tiên cài vào tập (${words.length}):</small>
            <div class="row" style="gap:4px;margin-top:4px;flex-wrap:wrap">${words.map(w => `<span class="pill" style="font-size:.76rem">${esc(w)}</span>`).join('')}</div>
          </div>
          <button class="btn primary block" id="podGen" style="margin-top:10px" ${busy || !AI.ready() ? 'disabled' : ''}>${busy ? '⏳ AI đang viết kịch bản…' : '✨ Tạo tập Podcast ngay'}</button>
        </div>
        ${busy ? '<div class="spinner"></div>' : renderPlayer()}
        ${pods.length ? `<h2>📚 Kho Podcast đã lưu (${pods.length})</h2>
          <div class="stack" style="gap:6px">${pods.map((pd, i) => `
            <div class="card row between" style="cursor:pointer;${activePod && activePod.id === pd.id ? 'border-color:var(--primary)' : ''}" data-open="${i}">
              <div style="flex:1;min-width:0">
                <b>${pd.lang === 'ja' ? '🇯🇵' : '🇬🇧'} ${esc(pd.title)}</b>
                <div class="muted" style="font-size:.8rem">${esc(pd.level)} · ${(pd.lines || []).length} câu · ${new Date(pd.createdAt).toLocaleDateString('vi-VN')}</div>
              </div>
              <button class="btn sm ghost" data-delpod="${i}">🗑</button>
            </div>`).join('')}</div>` : ''}`;

      $$('[data-pl]', v).forEach(b => b.onclick = () => {
        lang = b.dataset.pl;
        level = lang === 'ja' ? 'N5' : 'TOEIC 600';
        topic = TOPICS[lang][0];
        draw();
      });
      $$('[data-lv]', v).forEach(b => b.onclick = () => { level = b.dataset.lv; draw(); });
      $$('[data-tp]', v).forEach(b => b.onclick = () => { topic = b.dataset.tp; customTopic = ''; draw(); });
      const pc = $('#podCustom');
      if (pc) pc.oninput = e => { customTopic = e.target.value; };

      const gen = $('#podGen');
      if (gen) gen.onclick = async () => {
        const finalTopic = (customTopic || topic || '').trim() || TOPICS[lang][0];
        stopPlay(); busy = true; draw();
        try {
          const data = await AI.chatJSON([{ role: 'user', content: AI.podcastPrompt(lang, level, finalTopic, words) }]);
          if (!data || !Array.isArray(data.lines) || !data.lines.length) throw new Error('AI chưa tạo được lời thoại, thử lại nhé');
          const ep = { id: 'pod_' + Date.now().toString(36), createdAt: Date.now(), lang, level, topic: finalTopic, ...data };
          const arr = listPods();
          arr.unshift(ep);
          if (arr.length > 20) arr.length = 20;
          activePod = ep; curIdx = 0;
          Store.log('podcast'); Store.save();
          toast('🎙️ Đã tạo xong tập Podcast!');
        } catch (e) { toast('❌ ' + e.message, 5000); }
        busy = false; draw();
      };

      const pb = $('#podPlay');
      if (pb) pb.onclick = () => {
        if (playing) { stopPlay(); syncActiveUI(); }
        else { playing = true; runId++; syncActiveUI(); playLoop(runId); }
      };
      const pr = $('#podPrev');
      if (pr) pr.onclick = () => {
        if (!activePod) return;
        curIdx = Math.max(0, curIdx - 1);
        if (playing) { runId++; playLoop(runId); }
        syncActiveUI();
      };
      const nx = $('#podNext');
      if (nx) nx.onclick = () => {
        if (!activePod) return;
        curIdx = Math.min((activePod.lines || []).length - 1, curIdx + 1);
        if (playing) { runId++; playLoop(runId); }
        syncActiveUI();
      };
      $$('[data-spd]', v).forEach(b => b.onclick = () => {
        speed = +b.dataset.spd;
        $$('[data-spd]', v).forEach(x => x.classList.toggle('on', x === b));
      });
      const pv = $('#podVi');
      if (pv) pv.onclick = () => { showVi = !showVi; draw(); };
      const pk = $('#podPocket');
      if (pk) pk.onclick = () => { pocket = true; draw(); };
      $$('[data-li]', v).forEach(el => el.onclick = () => {
        curIdx = +el.dataset.li;
        playing = true; runId++; syncActiveUI(); playLoop(runId);
      });
      $$('[data-open]', v).forEach(el => el.onclick = e => {
        if (e.target.closest('[data-delpod]')) return;
        stopPlay();
        activePod = listPods()[+el.dataset.open];
        curIdx = 0; draw(); window.scrollTo(0, 0);
      });
      $$('[data-delpod]', v).forEach(b => b.onclick = e => {
        e.stopPropagation();
        const i = +b.dataset.delpod;
        const arr = listPods();
        const removed = arr.splice(i, 1)[0];
        if (activePod && removed && activePod.id === removed.id) { stopPlay(); activePod = arr[0] || null; curIdx = 0; }
        Store.save(); draw();
      });
    }

    draw();
  });
})();
