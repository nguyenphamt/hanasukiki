'use strict';
/* =========================================================
   minna-vocab.js — Từ vựng Minna no Nihongo N5 (Bài 1–25)
   3 chế độ: Flashcard (lật/vuốt/mic/SRS) · Danh sách · Quiz bài
   ========================================================= */
(() => {
  const { $, $$, esc, shuffle, toast, buzz, JA, furi, D, route, onCleanup, setTitle, sayBtn, srsBtn, chips, bindMic, bindSwipe, resultHtml, minnaWords } = App;

  route('ja/minna-vocab', (v, p) => {
    setTitle('📖 Từ vựng Minna N5', '#/ja');
    const lessons = (D.grammar && D.grammar.lessons) || [];
    let bid = p.b || 'b01';
    let mode = p.m === 'list' ? 'list' : p.m === 'quiz' ? 'quiz' : 'card';
    let dir = 'ja2vi', query = '';
    let deck = [], idx = 0, flipped = false;
    let slideDir = '', justFlipped = false, lastSwipedAt = 0, drawCleanups = [];
    let qMode = 'read', qSeq = [], qi = 0, qOk = 0, qLocked = false, qPicked = null, qWrong = [];

    const flush = () => { drawCleanups.splice(0).forEach(fn => { try { fn(); } catch (_) { } }); };
    onCleanup(flush);

    const buildDeck = () => {
      deck = shuffle(minnaWords(bid));
      idx = 0; flipped = false;
    };
    const buildQuiz = () => {
      const pool = minnaWords(bid).map(x => {
        const f = furi(x.f);
        return { srsKey: 'mn:' + x.id, word: f.plain, html: f.html, r: x.r, mean: `${x.en} · ${x.vi}` };
      });
      const fullPool = minnaWords('all').map(x => {
        const f = furi(x.f);
        return { srsKey: 'mn:' + x.id, word: f.plain, html: f.html, r: x.r, mean: `${x.en} · ${x.vi}` };
      });
      qSeq = shuffle(pool).slice(0, Math.min(10, pool.length)).map(it => {
        const dist = shuffle(fullPool.filter(x => x.mean !== it.mean)).slice(0, 3);
        return { it, opts: shuffle([it, ...dist]) };
      });
      qi = 0; qOk = 0; qLocked = false; qPicked = null; qWrong = [];
    };
    buildDeck();

    const lessonChips = [{ id: 'all', name: `Tất cả (${minnaWords('all').length})` }, ...lessons.map(l => ({ id: l.id, name: `Bài ${l.num}` }))];

    function draw() {
      flush();
      const topNav = `
        <div class="seg" style="margin-bottom:8px">
          <button data-m="card" class="${mode === 'card' ? 'on' : ''}">🃏 Flashcard</button>
          <button data-m="list" class="${mode === 'list' ? 'on' : ''}">📋 Danh sách</button>
          <button data-m="quiz" class="${mode === 'quiz' ? 'on' : ''}">🎯 Quiz bài</button>
        </div>
        ${chips(lessonChips, bid, 'data-b')}`;

      if (mode === 'card') {
        const it = deck[idx];
        if (!it) { v.innerHTML = topNav + '<div class="card">Chưa có từ nào.</div>'; bindTop(); return; }
        const cardAnim = justFlipped ? ' fc-flip' : slideDir === 'next' ? ' fc-in-next' : slideDir === 'prev' ? ' fc-in-prev' : '';
        justFlipped = false; slideDir = '';
        const d = Store.settings.jaDisplay || 0;
        const MODES = ['Mới học', 'Quen chữ', 'Thử thách'];
        const f = furi(it.f), k = 'mn:' + it.id;
        const meanHtml = `<span class="pill">EN</span> ${esc(it.en)} · <span class="pill">VI</span> ${esc(it.vi)}`;
        const front = dir === 'ja2vi'
          ? `<div class="jd-${d}"><div class="jp" style="font-size:2.1rem;line-height:1.8">${f.html}</div><div class="romaji">${esc(it.r)}</div></div>
             <div class="row" style="justify-content:center;margin-top:8px">${sayBtn(f.plain, JA, 0.9, '🔊 Nghe')}${sayBtn(f.plain, JA, 0.65, '🐢 Chậm')}</div>`
          : `<p class="muted" style="margin-bottom:4px">Nói bằng tiếng Nhật:</p><div class="big" style="font-size:1.25rem;margin:12px 0">${meanHtml}</div>`;
        const back = dir === 'ja2vi'
          ? `<div class="card soft"><div class="big" style="font-size:1.1rem">${meanHtml}</div></div>`
          : `<div class="card soft jd-${d}"><div class="jp" style="font-size:1.95rem;line-height:1.8">${f.html}</div><div class="romaji">${esc(it.r)}</div>
             <div class="row" style="justify-content:center;margin-top:6px">${sayBtn(f.plain, JA, 0.9, '🔊 Nghe')}${sayBtn(f.plain, JA, 0.65, '🐢 Chậm')}</div></div>`;

        v.innerHTML = `${topNav}
          <div class="row between" style="margin-bottom:6px">
            <div class="seg" style="flex:1"><button data-dir="ja2vi" class="${dir === 'ja2vi' ? 'on' : ''}">🇯🇵 → 🇻🇳</button><button data-dir="vi2ja" class="${dir === 'vi2ja' ? 'on' : ''}">🇻🇳 → 🇯🇵</button></div>
            <div class="seg" style="flex:1">${MODES.map((m, i) => `<button data-d="${i}" class="${d === i ? 'on' : ''}">${m}</button>`).join('')}</div>
          </div>
          <div class="card center flashcard${cardAnim}" id="mcard" style="min-height:220px;display:flex;flex-direction:column;justify-content:center">
            <div class="row between" style="margin-bottom:8px"><span class="pill">Thẻ ${idx + 1}/${deck.length}</span>${srsBtn(k)}</div>
            ${front}
            <div class="row" style="justify-content:center;margin-top:8px"><button class="btn sm" id="mcMic">🎙 Đọc thử</button></div>
            <div class="interim" id="mcMic-i"></div>
            <div id="mcMicRes"></div>
            ${flipped ? `<div class="fc-back" style="margin-top:12px">${back}</div>
              <p class="muted" style="margin:.6rem 0 .4rem"><small>Đánh giá để xếp lịch ôn tập (SRS):</small></p>
              <div class="grid2">
                <button class="btn bad" data-q="0">Quên · ${SRS.label(k, 0)}</button>
                <button class="btn" data-q="1">Khó · ${SRS.label(k, 1)}</button>
                <button class="btn primary" data-q="2">Được · ${SRS.label(k, 2)}</button>
                <button class="btn ok" data-q="3">Dễ · ${SRS.label(k, 3)}</button>
              </div>` : '<p class="muted" style="margin:14px 0 0"><small>👆 Chạm để lật · 👆 Vuốt trái/phải đổi thẻ</small></p>'}
          </div>
          <div class="row"><button class="btn" id="mPrev">‹ Trước</button><button class="btn ghost" id="mShuf">🔀 Trộn</button><span class="spacer"></span><button class="btn" id="mNext">Bỏ qua ›</button></div>`;

        bindTop();
        if (dir === 'ja2vi' && !flipped) Speech.speak(f.plain, JA, 0.9);
        const goPrev = () => { slideDir = 'prev'; idx = (idx - 1 + deck.length) % deck.length; flipped = false; draw(); };
        const goNext = () => { slideDir = 'next'; idx = (idx + 1) % deck.length; flipped = false; draw(); };
        const cardEl = $('#mcard');
        cardEl.onclick = e => {
          if (e.target.closest('button, a, rt') || Date.now() - lastSwipedAt < 300) return;
          flipped = !flipped; justFlipped = true; draw();
          if (flipped && dir === 'vi2ja') Speech.speak(f.plain, JA, 0.9);
        };
        bindSwipe(cardEl, { onLeft: goNext, onRight: goPrev, onCommit: () => { lastSwipedAt = Date.now(); } });
        bindMic($('#mcMic'), {
          lang: JA, interimEl: $('#mcMic-i'),
          onRegisterCleanup: fn => drawCleanups.push(fn),
          onResult: res => {
            const box = $('#mcMicRes');
            if (!box || !document.body.contains(box)) return;
            box.innerHTML = resultHtml(res, [f.plain, f.kana], JA, f.plain).html;
            if (res.text || res.url) Store.log('vocab');
          }
        });
        $('#mPrev').onclick = goPrev;
        $('#mNext').onclick = goNext;
        $('#mShuf').onclick = () => { deck = shuffle(deck); idx = 0; flipped = false; draw(); };
        $$('[data-dir]', v).forEach(b => b.onclick = () => { dir = b.dataset.dir; flipped = false; draw(); });
        $$('[data-d]', v).forEach(b => b.onclick = () => { Store.set('jaDisplay', +b.dataset.d); draw(); });
        $$('[data-q]', v).forEach(b => b.onclick = () => { SRS.rate(k, +b.dataset.q); Store.log('vocab'); idx = (idx + 1) % deck.length; flipped = false; draw(); });
        return;
      }

      if (mode === 'list') {
        const q = query.trim().toLowerCase();
        const rawList = minnaWords(bid);
        const list = rawList.filter(x => !q || furi(x.f).plain.includes(q) || x.r.toLowerCase().includes(q) || x.en.toLowerCase().includes(q) || x.vi.toLowerCase().includes(q));
        v.innerHTML = `${topNav}
          <div class="row" style="gap:6px;margin-bottom:6px">
            <input type="search" id="mvQ" value="${esc(query)}" placeholder="Tìm chữ Nhật, romaji, EN hoặc VI…" style="flex:1">
            <button class="btn sm primary" id="mvAddAll">★ Thêm cả (${rawList.length})</button>
          </div>
          <div class="stack" style="gap:6px">${list.map(x => {
            const f = furi(x.f);
            return `<div class="card">
              <div class="row between" style="align-items:flex-start;flex-wrap:nowrap">
                <div style="flex:1;min-width:0">
                  <div class="jp" style="font-size:1.25rem;line-height:1.6">${f.html}</div>
                  <div class="romaji">${esc(x.r)}</div>
                </div>
                <div class="row" style="flex:none;flex-wrap:nowrap">${sayBtn(f.plain, JA, 0.9, '🔊')}${srsBtn('mn:' + x.id)}</div>
              </div>
              <div class="mean-grid"><span class="mean-col"><span class="pill">EN</span><span>${esc(x.en)}</span></span><span class="mean-col"><span class="pill">VI</span><span>${esc(x.vi)}</span></span></div>
            </div>`;
          }).join('') || '<p class="muted">Không thấy từ nào khớp.</p>'}</div>`;
        bindTop();
        const inp = $('#mvQ');
        if (inp) inp.oninput = e => {
          const pos = e.target.selectionStart; query = e.target.value; draw();
          const ni = $('#mvQ'); if (ni) { ni.focus(); ni.setSelectionRange(pos, pos); }
        };
        const aa = $('#mvAddAll');
        if (aa) aa.onclick = () => {
          rawList.forEach(x => SRS.add('mn:' + x.id));
          toast(`★ Đã thêm ${rawList.length} từ vào lịch ôn SRS`);
          draw();
        };
        return;
      }

      // Chế độ Quiz bài
      if (!qSeq.length) buildQuiz();
      if (qi >= qSeq.length) {
        const done = Math.max(qSeq.length, 1), pct = Math.round(100 * qOk / done);
        v.innerHTML = `${topNav}
          <div class="card center"><div class="score ${pct >= 80 ? 'good' : pct >= 50 ? 'mid' : 'low'}">${qOk}/${done} · ${pct}%</div>
          <p class="muted">${pct >= 80 ? 'Thuộc rất chắc rồi! 🎉' : 'Thêm từ sai vào SRS để ôn lại nhé.'}</p></div>
          ${qWrong.length ? `<div class="card"><div class="row between" style="margin-bottom:6px"><b>Từ làm sai (${qWrong.length})</b><button class="btn sm primary" id="mqSrs">★ Thêm vào SRS</button></div>
            ${qWrong.map(w => `<div class="card soft row between" style="padding:8px 10px;margin:4px 0"><div><b>${esc(w.word)}</b> <small class="romaji">${esc(w.r)}</small><div class="vi" style="font-size:.86rem">${esc(w.mean)}</div></div>${sayBtn(w.word, JA, 0.9, '🔊')}</div>`).join('')}
          </div>` : ''}
          <button class="btn primary block" id="mqAgain">🔁 Làm lượt 10 câu mới</button>`;
        bindTop();
        $('#mqAgain').onclick = () => { buildQuiz(); draw(); };
        const ms = $('#mqSrs');
        if (ms) ms.onclick = () => { qWrong.forEach(w => SRS.add(w.srsKey)); toast(`★ Đã thêm ${qWrong.length} từ vào SRS`); ms.disabled = true; };
        return;
      }

      const cur = qSeq[qi];
      v.innerHTML = `${topNav}
        <div class="seg" style="margin-bottom:8px">
          <button data-qm="read" class="${qMode === 'read' ? 'on' : ''}">👀 Đọc chữ</button>
          <button data-qm="audio" class="${qMode === 'audio' ? 'on' : ''}">👂 Nghe âm</button>
        </div>
        <div class="card">
          <div class="row between"><span class="pill">Câu ${qi + 1}/${qSeq.length}</span><span class="pill">Đúng ${qOk}</span></div>
          <div class="center" style="margin:14px 0">
            ${qMode === 'audio'
              ? `<div class="row" style="justify-content:center">${sayBtn(cur.it.word, JA, 0.9, '🔊 Nghe lại')}${sayBtn(cur.it.word, JA, 0.65, '🐢 Chậm')}</div>${qLocked ? `<div class="jp" style="font-size:1.5rem;margin-top:8px">${cur.it.html}</div>` : ''}`
              : `<div class="jp" style="font-size:1.9rem;line-height:1.5">${cur.it.html}</div><div class="romaji">${esc(cur.it.r)}</div><div class="row" style="justify-content:center;margin-top:4px">${sayBtn(cur.it.word, JA, 0.9, '🔊')}</div>`}
          </div>
          <div class="stack">${cur.opts.map((o, i) => {
            const cls = qLocked ? (o.srsKey === cur.it.srsKey ? 'ok' : qPicked === i ? 'bad' : '') : '';
            return `<button class="btn ${cls}" style="justify-content:flex-start;text-align:left;height:auto;padding:10px 12px" data-qo="${i}" ${qLocked ? 'disabled' : ''}>${esc(o.mean)}</button>`;
          }).join('')}</div>
          ${qLocked ? `<button class="btn primary block" id="mqNext" style="margin-top:10px">${qi + 1 >= qSeq.length ? 'Xem kết quả' : 'Câu tiếp ›'}</button>` : ''}
        </div>`;
      bindTop();
      if (!qLocked && qMode === 'audio') setTimeout(() => Speech.speak(cur.it.word, JA, 0.9), 150);
      $$('[data-qm]', v).forEach(b => b.onclick = () => { qMode = b.dataset.qm; draw(); });
      $$('[data-qo]', v).forEach(b => b.onclick = () => {
        if (qLocked) return;
        qLocked = true; qPicked = +b.dataset.qo;
        if (cur.opts[qPicked].srsKey === cur.it.srsKey) { qOk++; buzz(15); Store.log('vocab'); }
        else { qWrong.push(cur.it); buzz([25, 40, 25]); }
        draw();
      });
      const mn = $('#mqNext'); if (mn) mn.onclick = () => { qi++; qLocked = false; qPicked = null; draw(); };
    }

    function bindTop() {
      $$('[data-m]', v).forEach(b => b.onclick = () => {
        mode = b.dataset.m;
        if (mode === 'quiz') buildQuiz();
        draw();
      });
      $$('[data-b]', v).forEach(b => b.onclick = () => {
        bid = b.dataset.b;
        buildDeck();
        if (mode === 'quiz') buildQuiz();
        draw();
      });
    }

    draw();
  });
})();
