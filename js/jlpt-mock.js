'use strict';
/* =========================================================
   jlpt-mock.js — Đề thi thử JLPT N5 Mini (30 câu · 25 phút)
   3 phần chuẩn: Từ vựng (10) · Ngữ pháp (10) · Nghe hiểu (10)
   Quy chuẩn đỗ N5: Tổng >= 80/180 và mỗi phần >= 19/60
   ========================================================= */
(() => {
  const { $, $$, esc, shuffle, toast, buzz, JA, furi, D, route, onCleanup, setTitle, sayBtn, minnaWords } = App;

  const SEC_NAMES = ['Từ vựng & Kanji', 'Ngữ pháp & Trợ từ', 'Nghe hiểu'];
  const DURATION_SEC = 25 * 60;

  function generateExam() {
    const questions = [];

    // --- PHẦN 1: TỪ VỰNG & KANJI (10 câu) ---
    const allVocab = [
      ...minnaWords('all').map(w => ({ ...w, srsKey: 'mn:' + w.id })),
      ...((D.vocab && D.vocab.words) || []).map(w => ({ ...w, srsKey: 'jv:' + w.id }))
    ];
    const kanjiPool = allVocab.filter(w => /\{[^|]+\|[^}]+\}/.test(w.f));
    const kanaPool = [...new Set(kanjiPool.map(w => furi(w.f).kana))];

    // 5 câu cách đọc Kanji
    for (const w of shuffle(kanjiPool).slice(0, 5)) {
      const f = furi(w.f);
      const near = kanaPool.filter(k => k !== f.kana && Math.abs(k.length - f.kana.length) <= 2);
      const dist = shuffle(near.length >= 3 ? near : kanaPool.filter(k => k !== f.kana)).slice(0, 3);
      const opts = shuffle([f.kana, ...dist]);
      questions.push({
        sec: 0, kind: 'kanji', srsKey: w.srsKey, say: f.plain,
        prompt: `Cách đọc đúng của từ <b class="jp" style="font-size:1.45rem">${esc(f.plain)}</b> là gì?`,
        sub: `${w.en} · ${w.vi}`,
        opts: opts.map(x => ({ label: x })),
        ans: opts.indexOf(f.kana),
        explain: `${f.plain} (${f.kana}): ${w.vi}`
      });
    }

    // 5 câu nghĩa từ vựng
    const usedIds = new Set(questions.map(q => q.srsKey));
    const viPool = [...new Set(allVocab.map(w => w.vi))];
    for (const w of shuffle(allVocab.filter(x => !usedIds.has(x.srsKey))).slice(0, 5)) {
      const f = furi(w.f);
      const dist = shuffle(viPool.filter(v => v !== w.vi)).slice(0, 3);
      const opts = shuffle([w.vi, ...dist]);
      questions.push({
        sec: 0, kind: 'meaning', srsKey: w.srsKey, say: f.plain,
        prompt: `Từ <span class="jp" style="font-size:1.35rem">${f.html}</span> có nghĩa là gì?`,
        sub: w.r,
        opts: opts.map(x => ({ label: x })),
        ans: opts.indexOf(w.vi),
        explain: `${f.plain} (${f.kana}): ${w.vi}`
      });
    }

    // --- PHẦN 2: NGỮ PHÁP & TRỢ TỪ (10 câu) ---
    const ptQs = shuffle((D.particles && D.particles.questions) || []).slice(0, 6);
    for (const q of ptQs) {
      const opts = shuffle([...q.opts]);
      const full = furi(q.f.replace('[___]', q.ans));
      questions.push({
        sec: 1, kind: 'particle', say: full.plain,
        prompt: `<div class="jp" style="font-size:1.15rem;line-height:1.7">${furi(q.f.replace('[___]', '<span class="hl">（　）</span>')).html}</div>`,
        sub: q.vi,
        opts: opts.map(x => ({ label: x })),
        ans: opts.indexOf(q.ans),
        explain: `${full.plain} — ${q.why}`
      });
    }

    // 4 câu chọn câu đáp hội thoại từ 25 bài Minna
    const qaPool = [];
    for (const ls of ((D.grammar && D.grammar.lessons) || [])) {
      ls.points.forEach((pt, pi) => {
        pt.examples.forEach((ex, ei) => {
          if (ex.a && ex.a.f) qaPool.push({ ex, srsKey: `gr:${ls.id}.${pi}.${ei}` });
        });
      });
    }
    const allAns = qaPool.map(x => x.ex.a);
    for (const item of shuffle(qaPool).slice(0, 4)) {
      const fq = furi(item.ex.f);
      const fa = furi(item.ex.a.f);
      const dist = shuffle(allAns.filter(a => furi(a.f).plain !== fa.plain)).slice(0, 3);
      const opts = shuffle([item.ex.a, ...dist]);
      questions.push({
        sec: 1, kind: 'qa', srsKey: item.srsKey, say: fq.plain,
        prompt: `Chọn câu trả lời phù hợp cho:<div class="card soft jp" style="margin-top:6px;padding:8px;font-size:1.1rem">${fq.html}</div>`,
        sub: `${item.ex.vi} → ${item.ex.a.vi}`,
        opts: opts.map(o => ({ labelHtml: `<span class="jp">${furi(o.f).html}</span>` })),
        ans: opts.indexOf(item.ex.a),
        explain: `${fq.plain} → ${fa.plain} (${item.ex.a.vi})`
      });
    }

    // --- PHẦN 3: NGHE HIỂU (10 câu) ---
    const listenPool = [];
    for (const ls of ((D.grammar && D.grammar.lessons) || [])) {
      ls.points.forEach((pt, pi) => {
        pt.examples.forEach((ex, ei) => {
          listenPool.push({ text: furi(ex.f).plain, html: furi(ex.f).html, vi: ex.vi, srsKey: `gr:${ls.id}.${pi}.${ei}` });
        });
      });
    }
    for (const ph of ((D.ja && D.ja.phrases) || [])) {
      listenPool.push({ text: furi(ph.f).plain, html: furi(ph.f).html, vi: ph.vi, srsKey: 'ja:' + ph.id });
    }
    const allListenVi = [...new Set(listenPool.map(x => x.vi))];
    for (const it of shuffle(listenPool).slice(0, 10)) {
      const dist = shuffle(allListenVi.filter(v => v !== it.vi)).slice(0, 3);
      const opts = shuffle([it.vi, ...dist]);
      questions.push({
        sec: 2, kind: 'listen', srsKey: it.srsKey, say: it.text,
        prompt: 'Nghe câu tiếng Nhật và chọn nghĩa đúng:',
        sub: it.vi,
        opts: opts.map(x => ({ label: x })),
        ans: opts.indexOf(it.vi),
        explain: `${it.text} — ${it.vi}`
      });
    }

    return questions;
  }

  route('ja/jlpt-mock', v => {
    setTitle('🏆 Thi thử JLPT N5 Mini', '#/ja');
    let phase = 'intro'; // intro | test | result
    let qs = [], picks = [], cur = 0, sec = 0;
    let rem = DURATION_SEC, timer = null;

    const stopTimer = () => { if (timer) { clearInterval(timer); timer = null; } };
    onCleanup(stopTimer);

    const fmtTime = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

    function submitExam(auto = false) {
      stopTimer();
      Speech.stopAll();
      phase = 'result';
      const secOk = [0, 0, 0];
      qs.forEach((q, i) => { if (picks[i] === q.ans) secOk[q.sec]++; });
      const scores = [0, 1, 2].map(s => Math.round(60 * secOk[s] / Math.max(1, qs.filter(q => q.sec === s).length)));
      const total = scores[0] + scores[1] + scores[2];
      const pass = total >= 80 && scores.every(s => s >= 19);

      const hist = Store.data.mockHistory || (Store.data.mockHistory = []);
      hist.unshift({ at: Date.now(), total, scores, pass });
      if (hist.length > 10) hist.length = 10;
      Store.log('mock', 5);
      Store.save();
      buzz(pass ? 30 : [25, 40, 25]);
      if (auto) toast('⏰ Hết giờ — đã tự động nộp bài!');
      draw(secOk, scores, total, pass);
    }

    function startExam() {
      qs = generateExam();
      picks = new Array(qs.length).fill(-1);
      cur = 0; sec = 0; rem = DURATION_SEC; phase = 'test';
      stopTimer();
      timer = setInterval(() => {
        rem--;
        const te = $('#mockTime');
        if (te) te.textContent = fmtTime(Math.max(0, rem));
        if (rem <= 0) submitExam(true);
      }, 1000);
      draw();
    }

    function draw(secOk, scores, total, pass) {
      if (phase === 'intro') {
        const hist = Store.data.mockHistory || [];
        v.innerHTML = `
          <div class="card">
            <h3 style="margin-top:0">🏆 Đề thi thử JLPT N5 Mini (30 câu · 25 phút)</h3>
            <p class="muted">Đề được bốc ngẫu nhiên mỗi lượt từ hơn 560 từ vựng N5/Minna, 35 câu trợ từ và 25 bài Minna no Nihongo.</p>
            <div class="stack" style="gap:6px;margin:10px 0">
              <div class="card soft" style="padding:8px 10px"><b>Phần 1 · Từ vựng & Kanji</b> — 10 câu (60 điểm)</div>
              <div class="card soft" style="padding:8px 10px"><b>Phần 2 · Ngữ pháp & Trợ từ</b> — 10 câu (60 điểm)</div>
              <div class="card soft" style="padding:8px 10px"><b>Phần 3 · Nghe hiểu</b> — 10 câu (60 điểm)</div>
            </div>
            <small class="muted">🎯 Điều kiện ĐẠT chuẩn JLPT N5: Tổng <b>≥ 80/180</b> và không phần nào dưới <b>19/60</b>.</small>
            <button class="btn primary block" id="mkStart" style="margin-top:12px">🚀 Bắt đầu làm bài (25:00)</button>
          </div>
          ${hist.length ? `<div class="card"><b>📊 Lịch sử thi (${hist.length} lượt gần nhất)</b>
            <div class="stack" style="margin-top:8px;gap:6px">${hist.map(h => `
              <div class="card soft row between" style="padding:8px 10px">
                <div><b>${h.total}/180 điểm</b> <small class="muted">(${h.scores.join(' / ')})</small><br><small class="muted">${new Date(h.at).toLocaleString('vi-VN')}</small></div>
                <span class="pill" style="color:${h.pass ? 'var(--ok)' : 'var(--bad)'}">${h.pass ? '✓ ĐẠT' : '✗ CHƯA ĐẠT'}</span>
              </div>`).join('')}</div>
          </div>` : ''}`;
        $('#mkStart').onclick = startExam;
        return;
      }

      if (phase === 'test') {
        const q = qs[cur];
        sec = q.sec;
        const answered = picks.filter(x => x >= 0).length;
        v.innerHTML = `
          <div class="card">
            <div class="row between" style="margin-bottom:8px">
              <span class="pill">⏱ <b id="mockTime">${fmtTime(rem)}</b></span>
              <span class="pill">Đã chọn ${answered}/${qs.length}</span>
              <button class="btn sm primary" id="mkSubmit">Nộp bài</button>
            </div>
            <div class="seg" style="margin-bottom:8px">
              ${[0, 1, 2].map(s => `<button data-sec="${s}" class="${sec === s ? 'on' : ''}">P${s + 1} ${s === 0 ? 'Từ vựng' : s === 1 ? 'Ngữ pháp' : 'Nghe'}</button>`).join('')}
            </div>
            <div class="mk-grid">${qs.map((_, i) => `<button class="mk-dot${i === cur ? ' cur' : ''}${picks[i] >= 0 ? ' done' : ''}" data-qi="${i}">${i + 1}</button>`).join('')}</div>
          </div>
          <div class="card">
            <div class="row between" style="margin-bottom:8px">
              <span class="pill">Câu ${cur + 1} · ${SEC_NAMES[q.sec]}</span>
              ${q.sec === 2 ? '' : `<small class="muted">Phần ${q.sec + 1}/3</small>`}
            </div>
            <div style="margin:8px 0">${q.prompt}</div>
            ${q.sec === 2 ? `<div class="row" style="justify-content:center;margin:10px 0">${sayBtn(q.say, JA, 0.9, '🔊 Nghe 1.0x')}${sayBtn(q.say, JA, 0.7, '🐢 Nghe chậm')}</div>` : ''}
            <div class="stack" style="margin-top:8px">${q.opts.map((o, i) => `
              <button class="btn ${picks[cur] === i ? 'primary' : ''}" style="justify-content:flex-start;text-align:left;height:auto;padding:10px 12px" data-pick="${i}">
                <span><b>${['A', 'B', 'C', 'D'][i]}.</b> ${o.labelHtml || esc(o.label)}</span>
              </button>`).join('')}</div>
            <div class="row" style="margin-top:12px">
              <button class="btn" id="mkPrev" ${cur <= 0 ? 'disabled' : ''}>‹ Câu trước</button>
              <span class="spacer"></span>
              ${cur < qs.length - 1
                ? `<button class="btn primary" id="mkNext">Câu tiếp ›</button>`
                : `<button class="btn ok" id="mkFinish">✓ Nộp bài</button>`}
            </div>
          </div>`;

        if (q.sec === 2) setTimeout(() => Speech.speak(q.say, JA, 0.9), 150);
        $$('[data-sec]', v).forEach(b => b.onclick = () => {
          const s = +b.dataset.sec;
          const idx = qs.findIndex(x => x.sec === s);
          if (idx >= 0) { cur = idx; draw(); }
        });
        $$('[data-qi]', v).forEach(b => b.onclick = () => { cur = +b.dataset.qi; draw(); });
        $$('[data-pick]', v).forEach(b => b.onclick = () => {
          picks[cur] = +b.dataset.pick;
          buzz(10);
          draw();
        });
        const pv = $('#mkPrev'); if (pv) pv.onclick = () => { cur--; draw(); };
        const nx = $('#mkNext'); if (nx) nx.onclick = () => { cur++; draw(); };
        const sub = () => {
          const left = picks.filter(x => x < 0).length;
          if (left > 0 && !confirm(`Còn ${left} câu chưa chọn. Vẫn nộp bài?`)) return;
          submitExam(false);
        };
        $('#mkSubmit').onclick = sub;
        const fn = $('#mkFinish'); if (fn) fn.onclick = sub;
        return;
      }

      // Kết quả
      const wrong = qs.map((q, i) => ({ q, pick: picks[i], num: i + 1 })).filter(x => x.pick !== x.q.ans);
      const srsWrong = [...new Set(wrong.map(w => w.q.srsKey).filter(Boolean))];
      v.innerHTML = `
        <div class="card center">
          <div style="font-size:2.4rem">${pass ? '🎉' : '💪'}</div>
          <div class="score ${pass ? 'good' : 'low'}">${total} / 180</div>
          <div class="pill" style="margin:6px 0;color:${pass ? 'var(--ok)' : 'var(--bad)'}">${pass ? 'ĐẠT CHUẨN JLPT N5' : 'CHƯA ĐẠT (cần ≥ 80 và mỗi phần ≥ 19)'}</div>
          <div class="grid2" style="margin-top:10px;grid-template-columns:repeat(3,1fr)">
            ${[0, 1, 2].map(s => `<div class="card soft" style="padding:8px"><small class="muted">${SEC_NAMES[s]}</small><br><b>${scores[s]}/60</b><br><small class="muted">${secOk[s]}/10 câu</small></div>`).join('')}
          </div>
        </div>
        ${wrong.length ? `<div class="card">
          <div class="row between" style="margin-bottom:6px">
            <b>Xem lại ${wrong.length} câu sai</b>
            ${srsWrong.length ? `<button class="btn sm primary" id="mkSrs">★ Thêm ${srsWrong.length} mục vào SRS</button>` : ''}
          </div>
          <div class="stack" style="gap:6px">${wrong.map(w => `
            <div class="card soft" style="padding:10px">
              <div class="row between" style="flex-wrap:nowrap">
                <small class="pill">Câu ${w.num} · ${SEC_NAMES[w.q.sec]}</small>
                ${w.q.say ? sayBtn(w.q.say, JA, 0.9, '🔊') : ''}
              </div>
              <div style="margin:4px 0;font-size:.95rem">${esc(w.q.explain)}</div>
              <small class="muted">Bạn chọn: ${w.pick >= 0 ? esc((w.q.opts[w.pick].label || w.q.sub || '').replace(/<[^>]+>/g, '')) : '(Bỏ trống)'}</small>
            </div>`).join('')}</div>
        </div>` : '<div class="card center"><b>Xuất sắc! Không sai câu nào.</b></div>'}
        <div class="grid2" style="margin-top:8px">
          <button class="btn primary" id="mkRetry">🔁 Làm đề mới</button>
          <a class="btn" href="#/ja">Về Tiếng Nhật</a>
        </div>`;

      const ms = $('#mkSrs');
      if (ms) ms.onclick = () => {
        srsWrong.forEach(k => SRS.add(k));
        toast(`★ Đã thêm ${srsWrong.length} mục sai vào lịch ôn SRS`);
        ms.disabled = true;
      };
      $('#mkRetry').onclick = startExam;
    }

    draw();
  });
})();
