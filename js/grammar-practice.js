'use strict';
/* =========================================================
   grammar-practice.js — Luyện tập cuối mỗi bài Ngữ pháp Minna N5
   3 dạng bài tự sinh từ ví dụ sẵn có (100% offline):
   1. Ghép câu (order)  2. Chọn câu đáp (qa)  3. Nghe → chọn nghĩa (listen)
   ========================================================= */
(() => {
  const { $, $$, esc, shuffle, toast, buzz, JA, furi, D, route, setTitle, sayBtn, srsBtn } = App;

  /* Tách markup Furigana thành các mảnh từ gọn (~3–6 mảnh) để ghép câu */
  function splitJaChunks(markup) {
    const tokens = [];
    String(markup || '').replace(/\{[^}]+\}|[^{]/g, m => { tokens.push(m); return m; });
    const parts = [];
    let cur = '';
    const breaks = new Set(['は', 'が', 'を', 'に', 'で', 'へ', 'と', 'も', 'の', 'か', '、', '。', '？', '！']);
    for (let i = 0; i < tokens.length; i++) {
      const tk = tokens[i];
      cur += tk;
      const next = tokens[i + 1] || '';
      if (breaks.has(tk) && !breaks.has(next)) {
        parts.push(cur);
        cur = '';
      }
    }
    if (cur) parts.push(cur);
    // Gom mảnh dấu câu lẻ vào mảnh trước đó
    const merged = [];
    for (const p of parts) {
      if (merged.length && /^[、。？！]+$/.test(p)) merged[merged.length - 1] += p;
      else merged.push(p);
    }
    // Nếu quá dài (>6 mảnh), gộp bớt cặp ngắn
    while (merged.length > 6) {
      let minI = 0, minLen = 999;
      for (let i = 0; i < merged.length - 1; i++) {
        const l = merged[i].length + merged[i + 1].length;
        if (l < minLen) { minLen = l; minI = i; }
      }
      merged.splice(minI, 2, merged[minI] + merged[minI + 1]);
    }
    return merged.filter(Boolean);
  }

  function buildPool(lessons, ls) {
    const pool = [];
    const allVi = [], allAns = [];
    for (const l of lessons) {
      for (const pt of l.points || []) {
        for (const ex of pt.examples || []) {
          if (ex.vi) allVi.push(ex.vi);
          if (ex.a && ex.a.f) allAns.push(ex.a);
        }
      }
    }

    (ls.points || []).forEach((pt, pi) => {
      (pt.examples || []).forEach((ex, ei) => {
        const key = `gr:${ls.id}.${pi}.${ei}`;
        const f = furi(ex.f);
        // 1. Chọn câu đáp nếu có ex.a
        if (ex.a && ex.a.f) {
          const ansPlain = furi(ex.a.f).plain;
          const dist = shuffle(allAns.filter(x => furi(x.f).plain !== ansPlain)).slice(0, 3);
          if (dist.length >= 2) {
            pool.push({
              kind: 'qa', key, ex, plain: f.plain,
              opts: shuffle([{ f: ex.a.f, vi: ex.a.vi, ok: true }, ...dist.map(d => ({ f: d.f, vi: d.vi, ok: false }))])
            });
          }
        }
        // 2. Ghép câu nếu tách được từ 3 mảnh trở lên
        const chunks = splitJaChunks(ex.f);
        if (chunks.length >= 3) {
          pool.push({ kind: 'order', key, ex, plain: f.plain, chunks });
        }
        // 3. Nghe → chọn nghĩa
        const distVi = shuffle([...new Set(allVi.filter(v => v !== ex.vi))]).slice(0, 3);
        if (distVi.length >= 3) {
          pool.push({
            kind: 'listen', key, ex, plain: f.plain,
            opts: shuffle([{ vi: ex.vi, ok: true }, ...distVi.map(vi => ({ vi, ok: false }))])
          });
        }
      });
    });
    return shuffle(pool).slice(0, Math.min(8, pool.length));
  }

  route('ja/grammar-practice', (v, p) => {
    const lessons = (D.grammar && D.grammar.lessons) || [];
    const ls = lessons.find(x => x.id === p.b) || lessons[0];
    if (!ls) { setTitle('Luyện tập Ngữ pháp', '#/ja/grammar'); v.innerHTML = '<div class="card">Chưa có bài ngữ pháp.</div>'; return; }
    setTitle(`✍️ Luyện tập Bài ${ls.num}`, `#/ja/grammar?b=${ls.id}`);

    let seq = buildPool(lessons, ls);
    let qi = 0, ok = 0, locked = false, wrong = [], picked = null;
    let bank = [], chosen = [];

    function prepOrder() {
      const q = seq[qi];
      if (q && q.kind === 'order') {
        bank = shuffle(q.chunks.map((c, i) => ({ id: i, raw: c, html: furi(c).html })));
        chosen = [];
      }
    }
    prepOrder();

    function finishRound() {
      const total = Math.max(seq.length, 1);
      const pct = Math.round(100 * ok / total);
      const scores = Store.data.grammarScore || (Store.data.grammarScore = {});
      if (scores[ls.id] == null || pct > scores[ls.id]) scores[ls.id] = pct;
      Store.log('grammar');
      Store.save();
      v.innerHTML = `
        <div class="card center">
          <div class="score ${pct >= 80 ? 'good' : pct >= 50 ? 'mid' : 'low'}">${ok}/${total} · ${pct}%</div>
          <p class="muted">${pct >= 80 ? 'Nắm chắc mẫu câu Bài ' + ls.num + ' rồi đó! 🎉' : 'Xem lại các câu sai bên dưới rồi làm lại nhé.'}</p>
        </div>
        ${wrong.length ? `<div class="card">
          <div class="row between" style="margin-bottom:6px">
            <b>Câu làm sai (${wrong.length})</b>
            <button class="btn sm primary" id="gpAddAll">★ Thêm tất cả vào SRS</button>
          </div>
          ${wrong.map(w => {
            const f = furi(w.ex.f);
            return `<div class="card soft" style="padding:10px;margin:6px 0">
              <div class="row between" style="align-items:flex-start;flex-wrap:nowrap">
                <div style="flex:1;min-width:0">
                  <div class="jp" style="font-size:1.05rem">${f.html}</div>
                  <div class="romaji" style="font-size:.82rem">${esc(w.ex.r || '')}</div>
                  <div class="vi" style="font-size:.88rem">🇻🇳 ${esc(w.ex.vi || '')}</div>
                </div>
                <div class="row" style="flex:none;gap:4px">${sayBtn(f.plain, JA, 1, '🔊')}${srsBtn(w.key)}</div>
              </div>
            </div>`;
          }).join('')}
        </div>` : ''}
        <div class="grid2" style="margin-top:8px">
          <button class="btn primary" id="gpRetry">🔁 Làm lại</button>
          <a class="btn" href="#/ja/grammar?b=${ls.id}">📘 Quay lại bài học</a>
        </div>`;

      const addAll = $('#gpAddAll');
      if (addAll) addAll.onclick = () => {
        wrong.forEach(w => SRS.add(w.key));
        toast(`★ Đã thêm ${wrong.length} câu vào lịch ôn SRS`);
        finishRound();
      };
      $('#gpRetry').onclick = () => {
        seq = buildPool(lessons, ls); qi = 0; ok = 0; locked = false; wrong = []; picked = null;
        prepOrder(); draw();
      };
    }

    function draw() {
      if (!seq.length) { v.innerHTML = '<div class="card">Bài này chưa đủ câu để luyện tập.</div>'; return; }
      if (qi >= seq.length) return finishRound();

      const q = seq[qi];
      const tag = q.kind === 'order' ? '🧩 Ghép câu đúng' : q.kind === 'qa' ? '💬 Chọn câu trả lời đúng' : '👂 Nghe và chọn nghĩa đúng';
      let body = '';

      if (q.kind === 'order') {
        body = `
          <div class="big" style="font-size:1.05rem;margin:8px 0">🇻🇳 ${esc(q.ex.vi)}</div>
          <div class="gp-slot" id="gpSlot">${chosen.length ? chosen.map((c, idx) => `<button class="gp-chip on" data-rm="${idx}">${c.html}</button>`).join('') : '<span class="muted">Chạm các mảnh bên dưới theo đúng thứ tự…</span>'}</div>
          <div class="gp-bank">${bank.map(b => {
            const used = chosen.some(c => c.id === b.id);
            return `<button class="gp-chip" data-pick="${b.id}" ${used || locked ? 'disabled' : ''}>${b.html}</button>`;
          }).join('')}</div>
          ${!locked ? `<div class="row" style="margin-top:10px;gap:8px">
            <button class="btn" id="gpClear" ${chosen.length ? '' : 'disabled'}>↺ Xóa lại</button>
            <button class="btn primary" style="flex:1" id="gpCheck" ${chosen.length === bank.length ? '' : 'disabled'}>Kiểm tra</button>
          </div>` : `<div class="card soft" style="margin-top:10px">
            <div>${picked ? '✅ <b>Chính xác!</b>' : '❌ <b>Chưa đúng</b>'}</div>
            <div class="jp" style="font-size:1.1rem;margin-top:4px">${furi(q.ex.f).html}</div>
            <div class="row" style="margin-top:6px">${sayBtn(q.plain, JA, 1, '🔊 Nghe câu chuẩn')} ${srsBtn(q.key)}</div>
          </div>`}`;
      } else if (q.kind === 'qa') {
        body = `
          <div class="card soft" style="margin:8px 0">
            <div class="row between" style="flex-wrap:nowrap">
              <div style="flex:1;min-width:0">
                <div class="jp" style="font-size:1.15rem">${furi(q.ex.f).html}</div>
                <div class="vi" style="font-size:.88rem">🇻🇳 ${esc(q.ex.vi)}</div>
              </div>
              ${sayBtn(q.plain, JA, 1, '🔊')}
            </div>
          </div>
          <div class="stack">${q.opts.map((o, i) => {
            const cls = locked ? (o.ok ? 'ok' : picked === i ? 'bad' : '') : '';
            return `<button class="btn ${cls}" style="justify-content:flex-start;text-align:left;height:auto;padding:10px 12px" data-opt="${i}" ${locked ? 'disabled' : ''}>
              <div><div class="jp" style="font-size:1.02rem">${furi(o.f).html}</div>${locked ? `<small class="muted">${esc(o.vi)}</small>` : ''}</div>
            </button>`;
          }).join('')}</div>`;
      } else {
        body = `
          <div class="row" style="justify-content:center;margin:10px 0">${sayBtn(q.plain, JA, 1, '🔊 Nghe 1.0x')}${sayBtn(q.plain, JA, 0.7, '🐢 Nghe chậm')}</div>
          <div class="stack">${q.opts.map((o, i) => {
            const cls = locked ? (o.ok ? 'ok' : picked === i ? 'bad' : '') : '';
            return `<button class="btn ${cls}" style="justify-content:flex-start;text-align:left;height:auto;padding:10px 12px" data-opt="${i}" ${locked ? 'disabled' : ''}>🇻🇳 ${esc(o.vi)}</button>`;
          }).join('')}</div>
          ${locked ? `<div class="card soft" style="margin-top:8px"><div class="jp" style="font-size:1.05rem">${furi(q.ex.f).html}</div><div class="romaji">${esc(q.ex.r || '')}</div></div>` : ''}`;
      }

      v.innerHTML = `
        <div class="card">
          <div class="row between"><span class="pill">${tag}</span><span class="pill">${qi + 1}/${seq.length} · Đúng ${ok}</span></div>
          ${body}
          ${locked ? `<button class="btn primary block" id="gpNext" style="margin-top:10px">${qi + 1 >= seq.length ? 'Xem kết quả' : 'Câu tiếp ›'}</button>` : ''}
        </div>`;

      if (!locked && q.kind === 'listen') setTimeout(() => Speech.speak(q.plain, JA, 1), 150);

      if (q.kind === 'order') {
        $$('[data-pick]', v).forEach(b => b.onclick = () => {
          const item = bank.find(x => x.id === +b.dataset.pick);
          if (item && !chosen.some(c => c.id === item.id)) { chosen.push(item); draw(); }
        });
        $$('[data-rm]', v).forEach(b => b.onclick = () => {
          if (locked) return;
          chosen.splice(+b.dataset.rm, 1); draw();
        });
        const clr = $('#gpClear'); if (clr) clr.onclick = () => { chosen = []; draw(); };
        const chk = $('#gpCheck'); if (chk) chk.onclick = () => {
          locked = true;
          const userStr = chosen.map(c => furi(c.raw).plain).join('');
          const ansStr = q.plain;
          picked = userStr === ansStr;
          if (picked) { ok++; buzz(15); } else { wrong.push(q); buzz([25, 40, 25]); }
          Speech.speak(q.plain, JA, 1);
          draw();
        };
      } else {
        $$('[data-opt]', v).forEach(b => b.onclick = () => {
          if (locked) return;
          locked = true;
          picked = +b.dataset.opt;
          if (q.opts[picked].ok) { ok++; buzz(15); } else { wrong.push(q); buzz([25, 40, 25]); }
          draw();
        });
      }
      const nx = $('#gpNext');
      if (nx) nx.onclick = () => { qi++; locked = false; picked = null; prepOrder(); draw(); };
    }

    draw();
  });
})();
