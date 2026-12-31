'use strict';
/* =========================================================
   app.js — Điều hướng, giao diện các module học
   ========================================================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const JA = 'ja-JP';
const EN = () => Store.settings.enLang || 'en-US';
function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; }
function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}
const App = { installEvt: null, errors: [] };
function logErr(msg) {
  const t = new Date().toTimeString().slice(0, 8);
  App.errors.unshift(`${t} · ${String(msg || 'Lỗi không rõ').slice(0, 180)}`);
  if (App.errors.length > 15) App.errors.length = 15;
}
function buzz(pat = 15) {
  try { if (Store.settings.haptic !== false && navigator.vibrate) navigator.vibrate(pat); } catch (_) { }
}

/* ---------------- Dữ liệu ---------------- */
const D = { kana: null, ja: null, vocab: null, minnaVocab: null, grammar: null, particles: null, en: null };
const hira2kata = s => s.replace(/[\u3041-\u3096]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
const kata2hira = s => s.replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));

/* Furigana markup: お{疲|つか}れ{様|さま}です  →  html <ruby>, chữ thường, cách đọc kana */
function furi(markup) {
  let html = '', plain = '', kana = '';
  String(markup).replace(/\{([^|}]+)\|([^}]+)\}|([^{]+)/g, (m, k, r, t) => {
    if (k) { html += `<ruby>${esc(k)}<rt>${esc(r)}</rt></ruby>`; plain += k; kana += r; }
    else if (t) { html += esc(t); plain += t; kana += t; }
    return m;
  });
  return { html, plain, kana };
}

function buildKana(raw) {
  const out = { h: {}, k: {}, loan: raw.loanwords, mn: raw.mnemonics };
  for (const sc of ['h', 'k']) for (const g of Object.keys(raw.rows)) {
    out[sc][g] = raw.rows[g].map(row => ({
      id: row.id, label: row.label,
      cells: row.cells.map(c => { if (!c) return null; const [k, r] = c.split('|'); return { k: sc === 'k' ? hira2kata(k) : k, r }; })
    }));
  }
  return out;
}

async function loadData() {
  const get = u => fetch(u).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });
  const [k, j, v, mv, g, pt, e] = await Promise.all([get('data/ja-kana.json'), get('data/ja-phrases.json'), get('data/ja-vocab.json'), get('data/ja-minna-vocab.json'), get('data/ja-grammar.json'), get('data/ja-particles.json'), get('data/en-real.json')]);
  D.kana = buildKana(k); D.ja = j; D.vocab = v; D.minnaVocab = mv; D.grammar = g; D.particles = pt; D.en = e;
}
function minnaWords(bid) {
  const ls = (D.minnaVocab && D.minnaVocab.lessons) || {};
  if (bid && bid !== 'all') return ls[bid] || [];
  const out = [];
  for (const k of Object.keys(ls).sort()) for (const w of ls[k]) out.push({ ...w, lesson: k });
  return out;
}

const lessonsOf = lang => Store.data.lessons.filter(l => l.lang === lang);
function enItems(type) {
  const list = D.en[type].map(x => ({ ...x }));
  for (const l of lessonsOf('en')) (l[type] || []).forEach((x, i) => list.push({ ...x, id: `${l.id}_${type[0]}${i}`, cat: 'L:' + l.id }));
  return list;
}
function enCats(type) {
  return [{ id: 'all', name: 'Tất cả' }, ...D.en.cats,
  ...lessonsOf('en').filter(l => (l[type] || []).length).map(l => ({ id: 'L:' + l.id, name: '📘 ' + l.title }))];
}
function jaPhrases() {
  const list = D.ja.phrases.map(x => ({ ...x }));
  for (const l of lessonsOf('ja')) (l.phrases || []).forEach((x, i) => list.push({ ...x, id: `${l.id}_p${i}`, t: 'L:' + l.id }));
  return list;
}
function jaTopics() {
  return [{ id: 'all', name: 'Tất cả' }, ...D.ja.topics, ...lessonsOf('ja').map(l => ({ id: 'L:' + l.id, name: '📘 ' + l.title }))];
}
function findItem(key) {
  const i = key.indexOf(':'); const type = key.slice(0, i), id = key.slice(i + 1);
  if (type === 'enL') return enItems('listen').find(x => x.id === id);
  if (type === 'enS') return enItems('shadow').find(x => x.id === id);
  if (type === 'enR') return enItems('reflex').find(x => x.id === id);
  if (type === 'ja') return jaPhrases().find(x => x.id === id);
  if (type === 'jv') return (D.vocab && D.vocab.words || []).find(x => x.id === id);
  if (type === 'mn') return minnaWords('all').find(x => x.id === id) || null;
  if (type === 'mv') return (Store.data.myVocab || []).find(x => x.id === id);
  if (type === 'gr') {
    const [lid, pi, ei] = id.split('.');
    const ls = (D.grammar && D.grammar.lessons || []).find(x => x.id === lid);
    return ls && ls.points[+pi] && ls.points[+pi].examples[+ei] || null;
  }
  return null;
}

/* ---------------- Router ---------------- */
const routes = {};
let cleanups = [];
const route = (p, fn) => routes[p] = fn;
const onCleanup = fn => cleanups.push(fn);
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [p, q = ''] = h.split('?');
  return { path: p.replace(/\/$/, ''), params: Object.fromEntries(new URLSearchParams(q)) };
}
async function render() {
  cleanups.forEach(f => { try { f(); } catch (_) { } }); cleanups = [];
  Speech.stopAll();
  const { path, params } = parseHash();
  const fn = routes[path] || routes[''];
  const tab = path.split('/')[0] || 'home';
  $$('#tabbar a').forEach(a => a.classList.toggle('active', a.dataset.tab === (tab === 'review' ? 'home' : tab)));
  const view = $('#view'); view.innerHTML = ''; view.className = 'view'; window.scrollTo(0, 0);
  try { await fn(view, params); }
  catch (e) { console.error(e); view.innerHTML = `<div class="card">⚠️ Lỗi: ${esc(e.message)}</div>`; }
}
function setTitle(t, back) {
  $('#title').textContent = t;
  const b = $('#backBtn'); b.hidden = !back; b.onclick = () => { location.hash = back; };
}

/* ---------------- UI helpers ---------------- */
const sayBtn = (text, lang, rate = 1, label = '▶') =>
  `<button class="btn sm" data-say="${esc(text)}" data-lang="${lang}" data-rate="${rate}">${label}</button>`;
const srsBtn = k => `<button class="btn sm ${SRS.has(k) ? 'on' : ''}" data-srs="${esc(k)}">${SRS.has(k) ? '★ Đang ôn' : '☆ Ôn tập'}</button>`;
const chips = (items, cur, attr = 'data-cat') =>
  `<div class="chips">${items.map(c => `<button class="chip ${c.id === cur ? 'on' : ''}" ${attr}="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</div>`;
const micBlock = (id, hint = 'Nhấn giữ để nói · hoặc chạm 1 lần để bắt đầu / chạm lại để dừng') =>
  `<div class="mic-wrap"><button class="mic" id="${id}" aria-label="Micro">🎙</button><div class="interim" id="${id}-i"></div><div class="mic-hint">${hint}</div></div>`;
const tile = (href, ico, title, desc, cls = '') => `<a class="tile${cls ? ' ' + cls : ''}" href="${href}"><span class="ico">${ico}</span><b>${esc(title)}</b><small class="muted">${esc(desc)}</small></a>`;

/* Nút mic: nhấn giữ (push-to-talk) hoặc chạm để bật/tắt */
function bindMic(btn, { lang, interimEl, onResult, onRegisterCleanup } = {}) {
  if (!btn) return;
  let ctrl = null, starting = null, downAt = 0, toggled = false, cancelled = false;
  const L = typeof lang === 'function' ? lang : () => lang;
  const setI = t => { if (interimEl) interimEl.textContent = t; };
  async function start() {
    if (ctrl || starting) return;
    if (!Speech.hasSTT && !Speech.hasRec) { toast('Trình duyệt không hỗ trợ micro. Hãy dùng Chrome.'); return; }
    cancelled = false;
    Speech.stopAll();
    btn.classList.add('rec'); setI('🎙 Đang nghe…');
    starting = Speech.capture({ lang: L(), onInterim: t => setI(t || '🎙 Đang nghe…') });
    try {
      const c = await starting;
      if (cancelled || !document.body.contains(btn)) { if (c) c.stop(); }
      else ctrl = c;
    } catch (e) { toast('Lỗi micro: ' + e.message); btn.classList.remove('rec'); setI(''); }
    starting = null;
  }
  async function stop() {
    if (starting) { try { await starting; } catch (_) { } }
    if (!ctrl) return;
    const c = ctrl; ctrl = null; toggled = false;
    btn.classList.remove('rec'); btn.classList.add('busy'); setI('⏳ Đang xử lý…');
    const res = await c.stop();
    btn.classList.remove('busy'); setI('');
    if (!document.body.contains(btn)) return;
    onResult && onResult(res);
  }
  btn.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { btn.setPointerCapture(e.pointerId); } catch (_) { }
    if (toggled) { stop(); return; }
    downAt = Date.now(); start();
  });
  const up = () => {
    if (!downAt) return;
    const dur = Date.now() - downAt; downAt = 0;
    if (dur < 400) { toggled = true; setI('🎙 Đang nghe… (chạm lại để dừng)'); } else stop();
  };
  btn.addEventListener('pointerup', up);
  btn.addEventListener('pointercancel', up);
  btn.addEventListener('contextmenu', e => e.preventDefault());
  const cleanup = () => {
    cancelled = true; toggled = false; downAt = 0;
    if (ctrl) { try { ctrl.stop(); } catch (_) { } ctrl = null; }
    btn.classList.remove('rec', 'busy');
  };
  if (typeof onRegisterCleanup === 'function') onRegisterCleanup(cleanup);
  onCleanup(cleanup);
}

/* Vuốt trái/phải 1 tay cho Flashcard */
function bindSwipe(el, { onLeft, onRight, onCommit } = {}) {
  if (!el) return;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  let activeMode = null, sx = 0, sy = 0, dx = 0, dy = 0, t0 = 0, axis = '', aborted = false;

  function reset() {
    activeMode = null; axis = ''; aborted = false; dx = 0; dy = 0;
    el.style.transform = '';
    el.style.transition = '';
  }
  function start(mode, x, y, target) {
    if (activeMode) return false;
    if (target && target.closest('button, a, input, select, textarea, rt')) return false;
    activeMode = mode; sx = x; sy = y; dx = 0; dy = 0; t0 = Date.now(); axis = ''; aborted = false;
    el.style.transition = 'none';
    return true;
  }
  function move(x, y) {
    if (!activeMode || aborted) return;
    dx = x - sx; dy = y - sy;
    if (!axis) {
      if (Math.abs(dx) <= 10 && Math.abs(dy) <= 10) return;
      if (Math.abs(dy) > Math.abs(dx)) { aborted = true; el.style.transform = ''; el.style.transition = ''; return; }
      axis = 'x';
    }
    if (axis === 'x') {
      el.style.transform = `translateX(${clamp(dx * 0.35, -90, 90)}px) rotate(${clamp(dx * 0.02, -4, 4)}deg)`;
    }
  }
  function end(e) {
    if (!activeMode) return;
    const elapsed = Date.now() - t0;
    const commit = !aborted && (Math.abs(dx) >= 50 || (Math.abs(dx) >= 32 && elapsed < 280)) && Math.abs(dx) > Math.abs(dy) * 1.2;
    const dirX = dx;
    reset();
    if (commit) {
      if (e && e.cancelable && e.type === 'touchend') e.preventDefault();
      onCommit && onCommit();
      if (dirX < 0) onLeft && onLeft();
      else if (dirX > 0) onRight && onRight();
    }
  }

  el.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    start('touch', t.clientX, t.clientY, e.target);
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (activeMode !== 'touch' || !e.touches.length) return;
    const t = e.touches[0];
    move(t.clientX, t.clientY);
  }, { passive: true });
  el.addEventListener('touchend', e => {
    if (activeMode !== 'touch') return;
    end(e);
  }, { passive: false });
  el.addEventListener('touchcancel', () => { if (activeMode === 'touch') reset(); });

  el.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' || (e.button && e.button !== 0)) return;
    start('pointer', e.clientX, e.clientY, e.target);
  });
  el.addEventListener('pointermove', e => {
    if (activeMode !== 'pointer') return;
    move(e.clientX, e.clientY);
  });
  el.addEventListener('pointerup', e => {
    if (activeMode !== 'pointer') return;
    end(e);
  });
  el.addEventListener('pointercancel', () => { if (activeMode === 'pointer') reset(); });
}

/* Hiển thị kết quả bắt chữ + chấm điểm + nút so giọng */
function resultHtml(res, refs, lang, modelText) {
  let out = '', pct = null;
  if (res.stt && (res.text || !res.errors.length)) {
    const sc = Speech.score(res.text, refs, lang); pct = sc.pct;
    const cls = pct >= 85 ? 'good' : pct >= 60 ? 'mid' : 'low';
    const msg = pct >= 85 ? 'Tuyệt vời! 🎉' : pct >= 60 ? 'Khá ổn — thử lại cho mượt hơn' : 'Nghe mẫu chậm rồi thử lại nhé';
    const diff = sc.ref.map((t, i) => `<span class="${sc.hit[i] ? 'tok-ok' : 'tok-bad'}">${esc(t)}</span>`).join(lang.startsWith('ja') ? '' : ' ');
    out += `<div class="row"><span class="score ${cls}">${pct}%</span><span class="muted">${msg}</span></div>
      <div class="big" style="font-weight:500">${diff}</div>
      <div class="muted">Máy nghe được: “${esc(res.text || '(không nhận ra tiếng)')}”</div>`;
  }
  if (res.errors.length) out += `<div class="muted" style="margin-top:6px">⚠️ ${res.errors.map(esc).join('<br>⚠️ ')}</div>`;
  if (res.url) out += `<div class="row" style="margin-top:8px">
      <button class="btn sm" data-cmp="${esc(modelText)}" data-lang="${lang}" data-url="${res.url}">🔁 Mẫu → Bạn</button>
      <button class="btn sm" data-play="${res.url}">▶ Giọng bạn</button></div>`;
  if (!out) out = '<div class="muted">Không thu được gì. Thử giữ nút lâu hơn và nói rõ hơn.</div>';
  return { html: `<div class="card">${out}</div>`, pct };
}

/* Event delegation cho các nút phát âm, so giọng, SRS, chạm furigana */
document.addEventListener('click', e => {
  const say = e.target.closest('[data-say]');
  if (say) { Speech.speak(say.dataset.say, say.dataset.lang || EN(), +say.dataset.rate || 1); return; }
  const pl = e.target.closest('[data-play]');
  if (pl) { Speech.playUrl(pl.dataset.play); return; }
  const cmp = e.target.closest('[data-cmp]');
  if (cmp) { Speech.compare(cmp.dataset.cmp, cmp.dataset.lang, cmp.dataset.url); return; }
  const s = e.target.closest('[data-srs]');
  if (s) {
    const on = SRS.toggle(s.dataset.srs);
    s.classList.toggle('on', on); s.textContent = on ? '★ Đang ôn' : '☆ Ôn tập';
    toast(on ? 'Đã thêm vào danh sách ôn tập' : 'Đã bỏ khỏi danh sách ôn tập');
    return;
  }
  const rb = e.target.closest('.jd-2 ruby');
  if (rb) rb.classList.toggle('show');
});

/* =========================================================
   TRANG CHỦ
   ========================================================= */
function androidTip() {
  if (Store.settings.hideTip) return '';
  return `<div class="card" id="tip">
    <div class="row between"><b>📱 Thiết lập 1 lần trên Android</b><button class="btn sm ghost" id="hideTip">Ẩn</button></div>
    <ol style="padding-left:1.2rem;margin:.4rem 0">
      <li><b>Cài app ra màn hình chính:</b> Chrome ⋮ → <i>Thêm vào màn hình chính</i> / <i>Cài đặt ứng dụng</i>${App.installEvt ? ' — hoặc bấm nút bên dưới.' : '.'}</li>
      <li><b>Giọng đọc tiếng Nhật:</b> Cài đặt Android → Hệ thống → Ngôn ngữ → <i>Chuyển văn bản thành lời nói</i> → Google → ⚙️ → <i>Cài đặt dữ liệu giọng nói</i> → tải <b>Tiếng Nhật</b> và <b>English (US)</b>.</li>
      <li><b>Micro:</b> lần đầu bấm 🎙 chọn <i>Cho phép</i>.</li>
      <li>Bắt chữ giọng nói cần mạng (dịch vụ Google của Chrome). Nghe, quiz, flashcard chạy được offline.</li>
    </ol>
    <div id="voiceWarn"></div>
    ${App.installEvt ? '<button class="btn primary block" id="installBtn">⬇️ Cài ứng dụng</button>' : ''}
  </div>`;
}
function checkVoices(el) {
  if (!el) return;
  const run = () => {
    if (!Speech.voices.length) return;
    el.innerHTML = Speech.voicesFor('ja').length ? '' : '<div class="card soft">⚠️ Máy chưa có giọng đọc <b>tiếng Nhật</b>. Làm bước 2 ở trên để app đọc được tiếng Nhật.</div>';
  };
  run(); setTimeout(run, 1200);
}
function bindInstall() {
  const b = $('#installBtn');
  if (b) b.onclick = async () => { const e = App.installEvt; if (!e) return; e.prompt(); await e.userChoice; App.installEvt = null; b.remove(); };
}

route('', v => {
  setTitle('Kiki');
  v.classList.add('home-view');
  onCleanup(() => v.classList.remove('home-view'));
  const due = SRS.due().length;
  const todayN = Store.dayTotal();
  const goal = Store.dailyGoal();
  const pct = Math.min(100, Math.round(100 * todayN / goal));
  const streak = Store.streak();
  const badge = streak >= 100 ? '👑 Mốc 100' : streak >= 30 ? '🏆 Mốc 30' : streak >= 7 ? '🏅 Mốc 7' : `🎯 Còn ${7 - streak} ngày đạt mốc 7`;
  const grTotal = ((D.grammar && D.grammar.lessons) || []).length;
  const grDone = Object.values(Store.data.grammarDone || {}).filter(Boolean).length;
  const week = Store.weekStats(7);
  const maxBar = Math.max(goal, ...week.map(d => d.count), 1);
  const goalLineBottom = 14 + Math.round(28 * goal / maxBar);
  const hr = new Date().getHours();
  const greet = hr < 11 ? 'Chào buổi sáng' : hr < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  v.innerHTML = `
    <div class="card soft home-hero">
      <div class="row between">
        <div class="home-greet">${greet}</div>
        <div class="row" style="gap:6px"><span class="pill">🔥 <b>${streak}</b> ngày</span><span class="pill">${badge}</span></div>
      </div>
      <div class="row between" style="margin-top:4px;font-size:.86rem">
        <span class="muted">Mục tiêu hôm nay</span>
        <span><b>${todayN}/${goal}</b> lượt</span>
      </div>
      <div class="goal-bar"><div class="goal-fill${todayN >= goal ? ' done' : ''}" style="width:${pct}%"></div></div>
      <div class="week-chart" aria-label="Hoạt động 7 ngày gần nhất">
        <div class="week-goal" style="bottom:${goalLineBottom}px" title="Mục tiêu: ${goal} lượt"></div>
        ${week.map(d => {
          const h = d.count > 0 ? Math.max(10, Math.round(100 * d.count / maxBar)) : 0;
          const cls = d.met ? ' met' : d.count > 0 ? ' active' : '';
          return `<div class="wcol${d.isToday ? ' today' : ''}" title="${esc(d.shortDate)}: ${d.count}/${d.goal}">
            <span class="wcnt">${d.count}</span>
            <div class="wbar"><div class="wbar-fill${cls}" style="height:${h}%"></div></div>
            <span class="wlbl${d.isToday ? ' today' : ''}">${d.label}</span>
          </div>`;
        }).join('')}
      </div>
    </div>
    <a class="card row between home-srs${due ? ' has-due' : ''}" href="#/review" style="color:inherit">
      <div style="min-width:0"><b>${due ? `🔁 Ôn hôm nay (${due} thẻ)` : '✅ Đã ôn xong hôm nay'}</b><br><small class="muted">${due ? 'Gom mọi thẻ đến hạn (Anh · Nhật · Sổ tay)' : 'Không còn thẻ đến hạn'} · tổng ${SRS.count()} thẻ</small></div>
      <span class="btn sm ${due ? 'primary' : ''}">${due ? 'Ôn ngay →' : 'Xem'}</span>
    </a>
    <div class="home-search">
      <input type="search" id="homeSearch" placeholder="🔎 Tìm nhanh từ N5, mẫu câu, ngữ pháp, Sổ tay…" autocomplete="off">
      <div id="homeSearchRes"></div>
    </div>
    <div class="grid2 home-quick">
      ${tile('#/listen-auto', '🎧', 'Nghe thụ động', 'Anh & Nhật · rảnh tay', 'compact')}
      ${tile('#/podcast', '🎙️', 'Podcast AI', 'Hội thoại từ từ bạn học', 'compact')}
      ${tile('#/my-vocab', '📓', 'Sổ tay của tôi', `${(Store.data.myVocab || []).length} từ · Flashcard`, 'compact')}
      ${tile('#/lookup', '🔍', 'Tra & Phân tích', 'Anh/Nhật · lưu 1 chạm', 'compact')}
      ${tile('#/ja/grammar', '📘', 'Minna N5', `${grDone}/${grTotal} bài ngữ pháp`, 'compact')}
      ${tile('#/vocab-quiz', '🎯', 'Quiz từ vựng', 'N5 & Sổ tay của tôi', 'compact')}
    </div>
    <h2 class="home-h2">ENG thực chiến</h2>
    <div class="grid2 home-grid">
      ${tile('#/en/listen', '👂', 'Giải mã nghe', 'Nghe nối âm, nuốt âm', 'compact')}
      ${tile('#/en/shadow', '🗣️', 'Shadowing', 'Đọc đuổi & so giọng', 'compact')}
      ${tile('#/en/reflex', '⚡', 'Phản xạ 5 giây', 'Nói không cần dịch', 'compact')}
      ${tile('#/ai', '🤖', 'AI đối đáp', 'Role-play giọng nói', 'compact')}
    </div>
    <h2 class="home-h2">Tiếng Nhật từ số 0</h2>
    <div class="grid2 home-grid">
      ${tile('#/ja/kana', 'あ', 'Bảng chữ cái', 'Hiragana · Katakana', 'compact')}
      ${tile('#/ja/quiz', '🎯', 'Quiz phản xạ', 'Nhận chữ 2–3 giây', 'compact')}
      ${tile('#/ja/minna-vocab', '📖', 'Từ vựng Minna', '25 bài · Flashcard & Quiz', 'compact')}
      ${tile('#/ja/jlpt-mock', '🏆', 'Thi thử JLPT N5', '30 câu · 25 phút · 3 phần', 'compact')}
      ${tile('#/ja/pairs', '👂', 'Trường âm & っ', 'obasan / obaasan', 'compact')}
      ${tile('#/ja/phrases', '💬', 'Mẫu câu sống còn', 'Công sở & đời sống', 'compact')}
    </div>
    ${androidTip()}`;
  const hb = $('#hideTip'); if (hb) hb.onclick = () => { Store.set('hideTip', true); $('#tip').remove(); };
  const searchAll = q => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const out = [];
    const push = (tag, title, sub, say, lang, href) => { if (out.length < 15) out.push({ tag, title, sub, say, lang, href }); };
    for (const m of (Store.data.myVocab || [])) {
      if ([m.word, m.ipa, m.vi, m.tag].some(x => String(x || '').toLowerCase().includes(s)))
        push('Sổ tay', m.word, [m.ipa, m.vi].filter(Boolean).join(' · '), m.word, m.lang === 'ja' ? JA : EN());
    }
    for (const w of ((D.vocab && D.vocab.words) || [])) {
      if ([w.k, w.r, w.en, w.vi].some(x => String(x || '').toLowerCase().includes(s)))
        push('N5', w.k, `${w.r} · ${w.vi}`, w.k, JA);
    }
    for (const w of minnaWords('all')) {
      const f = furi(w.f);
      if ([f.plain, f.kana, w.r, w.en, w.vi].some(x => String(x || '').toLowerCase().includes(s)))
        push(`Minna B${parseInt(w.lesson.slice(1), 10)}`, f.plain, `${w.r} · ${w.vi}`, f.plain, JA, `#/ja/minna-vocab?b=${w.lesson}`);
    }
    for (const p of ((D.ja && D.ja.phrases) || [])) {
      const f = furi(p.f);
      if ([f.plain, f.kana, p.r, p.vi].some(x => String(x || '').toLowerCase().includes(s)))
        push('Mẫu câu', f.plain, `${p.r} · ${p.vi}`, f.plain, JA);
    }
    for (const l of ((D.grammar && D.grammar.lessons) || [])) {
      for (const pt of (l.points || [])) {
        if ((l.title + ' ' + pt.formula + ' ' + pt.desc).toLowerCase().includes(s))
          push('Ngữ pháp', `Bài ${l.num}: ${pt.formula}`, pt.desc, '', '', `#/ja/grammar?b=${l.id}`);
        for (const ex of (pt.examples || [])) {
          const f = furi(ex.f);
          if ([f.plain, f.kana, ex.r, ex.vi].some(x => String(x || '').toLowerCase().includes(s)))
            push('Ngữ pháp', f.plain, `Bài ${l.num} · ${ex.vi}`, f.plain, JA, `#/ja/grammar?b=${l.id}`);
        }
      }
    }
    for (const e of ((D.en && D.en.listen) || [])) {
      if ([e.text, e.said, e.vi].some(x => String(x || '').toLowerCase().includes(s)))
        push('EN', e.text, e.vi, e.text, EN());
    }
    return out;
  };
  const hs = $('#homeSearch'), hsr = $('#homeSearchRes');
  if (hs && hsr) {
    hs.oninput = () => {
      const q = hs.value.trim();
      if (!q) { hsr.innerHTML = ''; return; }
      const hits = searchAll(q);
      hsr.innerHTML = hits.length ? hits.map(h => `
        <div class="hs-item">
          <div style="flex:1;min-width:0">
            <div class="row" style="gap:6px"><span class="hs-tag">${esc(h.tag)}</span><b style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(h.title)}</b></div>
            <small class="muted" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(h.sub)}</small>
          </div>
          <div class="row" style="flex:none;gap:4px">
            ${h.say ? sayBtn(h.say, h.lang, 1, '🔊') : ''}
            ${h.href ? `<a class="btn sm" href="${h.href}">Mở</a>` : ''}
          </div>
        </div>`).join('') : '<div class="card soft"><small class="muted">Không tìm thấy kết quả nào.</small></div>';
    };
  }
  checkVoices($('#voiceWarn'));
  bindInstall();
});

/* =========================================================
   TIẾNG ANH
   ========================================================= */
route('en', v => {
  setTitle('ENGGG');
  const ls = lessonsOf('en');
  v.innerHTML = `
    <div class="card soft">AHIHI <b>mẫu nối âm thực tế</b> và <b>khung câu phản xạ sẵn</b>. Mỗi bài 5–10 phút.</div>
    <div class="stack">
      ${tile('#/en/listen', '👂', '1. Giải mã nghe thực tế', 'Nghe mù 1.0x → nghe chậm & điền cụm khuyết → xem “giải phẫu nối âm”.')}
      ${tile('#/en/shadow', '🗣️', '2. Luyện trôi chảy (Shadowing)', 'Nghe mẫu → giữ mic đọc theo, máy chấm % khớp từ → tự phát Mẫu → Giọng bạn để so nhịp.')}
      ${tile('#/en/reflex', '⚡', '3. Phản xạ 5 giây', 'Thấy ý tiếng Việt → 5 giây nói ra miệng → so với đáp án Công sở / Thân mật.')}
      ${tile('#/my-vocab', '📓', '4. Sổ tay từ của tôi', 'Tự dán danh sách từ mới (từ: nghĩa) để học Flashcard & ôn tập SRS.')}
      ${tile('#/vocab-quiz?src=mv', '🎯', '5. Quiz từ vựng Sổ tay', 'Trắc nghiệm 10 câu nhanh từ chính bộ từ bạn đã lưu trong Sổ tay.')}
      ${tile('#/ai', '🤖', '6. AI đối đáp', 'Họp, nhờ đồng nghiệp, mua đồ, tán gẫu… (cần Free API key).')}
    </div>
    ${ls.length ? `<h2>📘 Bài học do AI tạo</h2>${ls.map(l => `<div class="card"><b>${esc(l.title)}</b><div class="row" style="margin-top:8px">
      ${(l.listen || []).length ? `<a class="btn sm" href="#/en/listen?cat=L:${l.id}">👂 Nghe</a>` : ''}
      ${(l.shadow || []).length ? `<a class="btn sm" href="#/en/shadow?cat=L:${l.id}">🗣️ Shadow</a>` : ''}
      ${(l.reflex || []).length ? `<a class="btn sm" href="#/en/reflex?cat=L:${l.id}">⚡ Phản xạ</a>` : ''}</div></div>`).join('')}` : ''}`;
});

/* ---------- 1. Giải mã nghe nối âm ---------- */
function splitBlank(text, blank) {
  let i = text.indexOf(blank);
  if (i < 0) i = text.toLowerCase().indexOf(String(blank).toLowerCase());
  if (i < 0) return [text + ' ', '', text];
  return [text.slice(0, i), text.slice(i + blank.length), text.slice(i, i + blank.length)];
}
route('en/listen', (v, p) => {
  setTitle('Giải mã nghe nối âm', '#/en');
  let cat = p.cat || 'all', list = [], idx = 0, stage = 0;
  const filter = () => { const all = enItems('listen'); list = cat === 'all' ? all : all.filter(x => x.cat === cat); idx = 0; stage = 0; };
  filter();
  v.innerHTML = `${chips(enCats('listen'), cat)}<div id="body"></div>`;
  $$('[data-cat]', v).forEach(b => b.onclick = () => { cat = b.dataset.cat; $$('[data-cat]', v).forEach(x => x.classList.toggle('on', x === b)); filter(); draw(); });
  const body = $('#body', v);

  function draw(autoplay) {
    const it = list[idx];
    if (!it) { body.innerHTML = '<div class="card">Chưa có câu nào trong nhóm này.</div>'; return; }
    const L = EN(), k = 'enL:' + it.id;
    const [pre, post, blank] = splitBlank(it.text, it.blank);
    const plays = `<div class="row">${sayBtn(it.text, L, 1, '▶ 1.0x')}${sayBtn(it.text, L, 0.75, '🐢 0.75x')}${sayBtn(it.text, L, 0.55, '🐌 0.5x')}</div>`;
    let main = '';
    if (stage === 0) main = `<p class="muted">Bước 1 — <b>Nghe mù</b> ở tốc độ thật (1.0x). Đừng nhìn chữ, cố bắt từng âm. Nghe 2–3 lần.</p>
      <button class="btn primary block" id="toFill">Tôi đã nghe → Điền cụm bị khuyết</button>`;
    else main = `<p class="muted">Bước 2 — Điền cụm từ bị khuyết (được nghe chậm).</p>
      <div class="en-text" style="line-height:2">${esc(pre)}<input class="blank" id="blank" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
        style="width:${Math.min(28, Math.max(6, blank.length + 2))}ch" placeholder="${blank.split(/\s+/).length} từ" ${stage === 2 ? `value="${esc(blank)}" disabled` : ''}>${esc(post)}</div>
      <div id="chk" style="margin:6px 0"></div>
      ${stage === 1 ? '<div class="row"><button class="btn primary" id="check">Kiểm tra</button><button class="btn" id="reveal">Xem đáp án</button></div>' : ''}`;
    if (stage === 2) main += `<div class="card soft">
      <p class="muted" style="margin-top:0">Bước 3 — Giải phẫu nối âm</p>
      <div class="en-text">${esc(pre)}<span class="hl">${esc(blank)}</span>${esc(post)}</div>
      <p>🗣 Người bản xứ nói: <span class="said">${esc(it.said)}</span></p>
      <ul class="anat">${(it.anatomy || []).map(a => `<li>${esc(a)}</li>`).join('')}</ul>
      <p class="vi">🇻🇳 ${esc(it.vi)}</p>
      <div class="row">${srsBtn(k)}<a class="btn sm" href="#/en/shadow">🗣️ Sang Shadowing</a></div></div>`;
    body.innerHTML = `<div class="card">
        <div class="row between"><span class="pill">Câu ${idx + 1}/${list.length}</span><button class="btn sm ghost" id="rand">🔀 Ngẫu nhiên</button></div>
        <div style="margin:10px 0">${plays}</div>${main}</div>
      <div class="row"><button class="btn" id="prev">‹ Trước</button><span class="spacer"></span><button class="btn primary" id="next">Câu sau ›</button></div>`;

    $('#prev').onclick = () => { idx = (idx - 1 + list.length) % list.length; stage = 0; draw(true); };
    $('#next').onclick = () => { idx = (idx + 1) % list.length; stage = 0; draw(true); };
    $('#rand').onclick = () => { idx = Math.random() * list.length | 0; stage = 0; draw(true); };
    const tf = $('#toFill'); if (tf) tf.onclick = () => { stage = 1; draw(); setTimeout(() => $('#blank') && $('#blank').focus(), 50); };
    const chk = $('#check');
    if (chk) {
      const doCheck = () => {
        const want = Speech.tokens(blank, 'en'), got = Speech.tokens($('#blank').value, 'en');
        const html = want.map((w, i) => got[i] === w ? `<span class="tok-ok">${esc(w)}</span>` : `<span class="tok-bad">${esc(got[i] || '___')}</span> <small class="muted">(${esc(w)})</small>`).join(' ');
        const okAll = want.length === got.length && want.every((w, i) => w === got[i]);
        if (okAll) { toast('Chính xác! 🎉'); Store.log('listen'); stage = 2; draw(); }
        else $('#chk').innerHTML = html;
      };
      chk.onclick = doCheck;
      $('#blank').addEventListener('keydown', e => { if (e.key === 'Enter') doCheck(); });
      $('#reveal').onclick = () => { Store.log('listen'); stage = 2; draw(); };
    }
    if (autoplay && stage === 0) Speech.speak(it.text, L, 1);
  }
  draw();
});

/* ---------- 2. Shadowing ---------- */
route('en/shadow', (v, p) => {
  setTitle('Shadowing & So giọng', '#/en');
  let cat = p.cat || 'all', list = [], idx = 0, hide = false;
  const filter = () => { const all = enItems('shadow'); list = cat === 'all' ? all : all.filter(x => x.cat === cat); idx = 0; };
  filter();
  v.innerHTML = `${chips(enCats('shadow'), cat)}<div id="body"></div>`;
  $$('[data-cat]', v).forEach(b => b.onclick = () => { cat = b.dataset.cat; $$('[data-cat]', v).forEach(x => x.classList.toggle('on', x === b)); filter(); draw(); });
  const body = $('#body', v);

  function draw() {
    const it = list[idx];
    if (!it) { body.innerHTML = '<div class="card">Chưa có câu nào trong nhóm này.</div>'; return; }
    const L = EN(), k = 'enS:' + it.id;
    body.innerHTML = `<div class="card">
        <div class="row between"><span class="pill">Câu ${idx + 1}/${list.length}</span>${srsBtn(k)}</div>
        <div class="en-text" id="stext" style="margin-top:10px;${hide ? 'filter:blur(7px)' : ''}">${esc(it.text)}</div>
        <p class="vi">🇻🇳 ${esc(it.vi)}</p>
        <div class="row">${sayBtn(it.text, L, 1, '▶ Nghe mẫu')}${sayBtn(it.text, L, 0.75, '🐢 Chậm')}<button class="btn sm" id="blur">👁 ${hide ? 'Hiện chữ' : 'Ẩn chữ'}</button></div>
        ${micBlock('mic')}
        <p class="mic-hint">Bắt chước cả <b>nhịp, chỗ nhấn, chỗ nối âm</b> — không chỉ đúng từ. Muốn vừa nghe vừa đọc đuổi thì đeo tai nghe.</p>
        <div id="res"></div></div>
      <div class="row"><button class="btn" id="prev">‹ Trước</button><span class="spacer"></span><button class="btn primary" id="next">Câu sau ›</button></div>`;
    $('#prev').onclick = () => { idx = (idx - 1 + list.length) % list.length; draw(); };
    $('#next').onclick = () => { idx = (idx + 1) % list.length; draw(); };
    $('#blur').onclick = () => { hide = !hide; draw(); };
    bindMic($('#mic'), {
      lang: L, interimEl: $('#mic-i'),
      onResult: async res => {
        const r = resultHtml(res, it.text, L, it.text);
        $('#res').innerHTML = r.html;
        Store.log('shadow');
        if (res.url) await Speech.compare(it.text, L, res.url);
      }
    });
  }
  draw();
});

/* ---------- 3. Phản xạ 5 giây ---------- */
route('en/reflex', (v, p) => {
  setTitle('Phản xạ 5 giây', '#/en');
  let cat = p.cat || 'all', deck = [], idx = 0, state = 'idle', said = null, tick = null, ctrl = null;
  const filter = () => { const all = enItems('reflex'); deck = shuffle(cat === 'all' ? all : all.filter(x => x.cat === cat)); idx = 0; state = 'idle'; };
  filter();
  v.innerHTML = `${chips(enCats('reflex'), cat)}<div id="body"></div>`;
  $$('[data-cat]', v).forEach(b => b.onclick = () => { stopAll(); cat = b.dataset.cat; $$('[data-cat]', v).forEach(x => x.classList.toggle('on', x === b)); filter(); draw(); });
  const body = $('#body', v);
  function stopAll() { clearInterval(tick); tick = null; if (ctrl) { ctrl.stop(); ctrl = null; } }
  onCleanup(stopAll);

  async function startCount() {
    state = 'count'; said = null; draw();
    let left = Store.settings.reflexTime || 5;
    if (Speech.sttReady() && Store.settings.captureMode !== 'rec') {
      try { ctrl = await Speech.capture({ lang: EN(), onInterim: t => { const el = $('#rint'); if (el) el.textContent = t; } }); } catch (_) { ctrl = null; }
    }
    if (state !== 'count') return;
    const cd = $('#cd'); if (cd) cd.textContent = left;
    tick = setInterval(() => { left--; const c = $('#cd'); if (c) c.textContent = Math.max(0, left); if (left <= 0) finish(); }, 1000);
  }
  async function finish() {
    clearInterval(tick); tick = null;
    if (ctrl) { const c = ctrl; ctrl = null; const el = $('#rint'); if (el) el.textContent = '⏳ Đang xử lý…'; said = await c.stop(); }
    state = 'reveal'; draw();
  }

  function draw() {
    const it = deck[idx];
    if (!it) { body.innerHTML = '<div class="card">Chưa có thẻ nào trong nhóm này.</div>'; return; }
    const L = EN(), k = 'enR:' + it.id;
    let main = '';
    if (state === 'idle') main = `<button class="btn primary block" id="go">▶ Bắt đầu ${Store.settings.reflexTime || 5} giây</button>
      <button class="btn ghost block" id="show" style="margin-top:6px">Xem đáp án luôn</button>`;
    if (state === 'count') main = `<div class="countdown" id="cd">…</div><div class="interim" id="rint">🎙 Nói ngay bằng ENG!</div>
      <button class="btn block" id="done">Tôi nói xong ✓</button>`;
    if (state === 'reveal') {
      let heard = '';
      if (said) {
        const sc = Speech.score(said.text, [it.formal, it.casual], L);
        heard = `<div class="card soft"><b>Bạn đã nói:</b> “${esc(said.text || '(không nhận ra tiếng)')}”${said.text ? ` <span class="pill">khớp ${sc.pct}%</span>` : ''}
          ${said.url ? `<div class="row" style="margin-top:6px"><button class="btn sm" data-play="${said.url}">▶ Nghe lại mình</button></div>` : ''}
          <div class="muted"><small>Không cần giống 100% — miễn là bạn nói ra được ý trong 5 giây.</small></div></div>`;
      }
      main = `${heard}
        <div class="card"><small class="muted">👔 Công sở / lịch sự</small><div class="en-text">${esc(it.formal)}</div>
          <div class="row">${sayBtn(it.formal, L, 1, '▶')}${sayBtn(it.formal, L, 0.75, '🐢')}</div></div>
        <div class="card"><small class="muted">😎 Thân mật / đời thường</small><div class="en-text">${esc(it.casual)}</div>
          <div class="row">${sayBtn(it.casual, L, 1, '▶')}${sayBtn(it.casual, L, 0.75, '🐢')}</div></div>
        <p class="muted">Bạn phản xạ thế nào? (thẻ sẽ được đưa vào lịch ôn)</p>
        <div class="grid2">
          <button class="btn bad" data-q="0">Quên · ${SRS.label(k, 0)}</button>
          <button class="btn" data-q="1">Khó · ${SRS.label(k, 1)}</button>
          <button class="btn primary" data-q="2">Được · ${SRS.label(k, 2)}</button>
          <button class="btn ok" data-q="3">Dễ · ${SRS.label(k, 3)}</button>
        </div>`;
    }
    body.innerHTML = `<div class="card center">
      <div class="row between"><span class="pill">Thẻ ${idx + 1}/${deck.length}</span><span class="pill">${it.cat === 'work' ? 'Công việc' : it.cat === 'life' ? 'Đời sống' : 'Bài AI'}</span></div>
      <p class="muted" style="margin-bottom:0">Nói ý này bằng ENG:</p>
      <div class="big" style="margin:8px 0 12px">🇻🇳 ${esc(it.vi)}</div>${main}</div>`;
    const go = $('#go'); if (go) go.onclick = startCount;
    const sh = $('#show'); if (sh) sh.onclick = () => { state = 'reveal'; said = null; draw(); };
    const dn = $('#done'); if (dn) dn.onclick = finish;
    $$('[data-q]', body).forEach(b => b.onclick = () => {
      SRS.rate(k, +b.dataset.q); Store.log('reflex');
      idx = (idx + 1) % deck.length; state = 'idle'; said = null; draw();
    });
  }
  draw();
});

/* =========================================================
   TIẾNG NHẬT
   ========================================================= */
route('ja', v => {
  setTitle('NIHONGO');
  const ls = lessonsOf('ja');
  v.innerHTML = `
    <div class="card soft">Lộ trình: <b>Nghe – Nhìn mặt chữ – Bật ra tiếng ngay</b>. Tuần 1–2 thuộc Hiragana & Katakana, sau đó luyện nhịp và mẫu câu sống còn.</div>
    <div class="stack">
      ${tile('#/ja/kana', 'あ', 'Chặng 1 · Bảng chữ cái', 'Chạm để nghe, có mẹo hình ảnh nhớ mặt chữ. Katakana kèm từ gốc tiếng Anh.')}
      ${tile('#/ja/write', '✍️', 'Chặng 1 · Luyện viết chữ', 'Tập viết Hiragana & Katakana bằng tay trên màn hình cảm ứng (tô nét & tự viết).')}
      ${tile('#/ja/quiz', '🎯', 'Chặng 1 · Quiz phản xạ', 'Chọn nhanh trong 2–3 giây, tự ưu tiên chữ hay sai.')}
      ${tile('#/ja/pairs', '👂', 'Chặng 2 · Trường âm & âm ngắt っ', 'obasan ≠ obaasan, kite ≠ kitte, byōin ≠ biyōin.')}
      ${tile('#/ja/vocab', '🃏', 'Chặng 2 · Từ vựng N5 & Flashcard', '120 từ cốt lõi theo chủ đề, lật thẻ Flashcard & đẩy vào lịch ôn SRS.')}
      ${tile('#/ja/minna-vocab', '📖', 'Chặng 2 · Từ vựng Minna N5 (Bài 1–25)', `Trọn bộ ${minnaWords('all').length} từ vựng theo sát 25 bài Minna: Flashcard, Danh sách & Quiz từng bài.`)}
      ${tile('#/ja/grammar', '📘', `Chặng 2 · Ngữ pháp Minna N5 (Bài 1–${((D.grammar && D.grammar.lessons) || []).length})`, `Công thức ngắn + ví dụ nghe được + bẫy hay sai (${Object.values(Store.data.grammarDone || {}).filter(Boolean).length}/${((D.grammar && D.grammar.lessons) || []).length} bài xong).`)}
      ${tile('#/ja/particles', '🧩', 'Chặng 2 · Điền trợ từ (は・が・を・に・で)', '35 câu ngắn thực tế chọn đúng trợ từ kèm giải thích 1 dòng (100% offline).')}
      ${tile('#/vocab-quiz?src=n5', '🎯', 'Chặng 2 · Quiz trắc nghiệm từ vựng', '10 câu trắc nghiệm 4 đáp án (Từ vựng N5 hoặc Sổ tay của tôi).')}
      ${tile('#/ja/phrases', '💬', 'Chặng 3 · Mẫu câu sống còn', 'Chào hỏi, công sở, konbini, tàu điện… 3 nấc hiển thị Furigana/Romaji.')}
      ${tile('#/ja/jlpt-mock', '🏆', 'Chặng 4 · Đề thi thử JLPT N5 Mini (30 câu)', '3 phần Từ vựng · Ngữ pháp · Nghe hiểu có bấm giờ 25 phút & chấm điểm chuẩn 180.')}
      ${tile('#/ai', '🤖', 'Chặng 4 · AI Senpai', 'Hội thoại cực chậm N5, giải thích trợ từ は・を・に・で.')}
    </div>
    ${ls.length ? `<h2>📘 Bài học do AI tạo</h2>${ls.map(l => `<a class="card row between" style="color:inherit" href="#/ja/phrases?t=L:${l.id}"><b>${esc(l.title)}</b><span class="pill">${(l.phrases || []).length} câu</span></a>`).join('')}` : ''}`;
});

/* ---------- Ngữ pháp Minna no Nihongo N5 (Bài 1–10) ---------- */
route('ja/grammar', (v, p) => {
  setTitle('📘 Ngữ pháp Minna N5', '#/ja');
  const lessons = (D.grammar && D.grammar.lessons) || [];
  let curId = p.b || (lessons[0] && lessons[0].id) || 'b01';
  const doneMap = () => Store.data.grammarDone || (Store.data.grammarDone = {});

  function draw() {
    const dm = doneMap();
    const doneCnt = lessons.filter(l => dm[l.id]).length;
    const ls = lessons.find(l => l.id === curId) || lessons[0];
    if (!ls) { v.innerHTML = '<div class="card">Chưa có dữ liệu ngữ pháp.</div>'; return; }
    const isDone = !!dm[ls.id];
    const best = (Store.data.grammarScore || {})[ls.id];
    const mWords = minnaWords(ls.id);
    const idx = lessons.indexOf(ls);

    v.innerHTML = `
      <div class="row between" style="margin-bottom:6px">
        <span class="pill">Tiến độ: ${doneCnt}/${lessons.length} bài</span>
        <div class="row" style="gap:6px">
          <a class="btn sm" href="#/ja/minna-vocab?b=${ls.id}">📖 Từ vựng (${mWords.length})</a>
          <a class="btn sm primary" href="#/ja/grammar-practice?b=${ls.id}">✍️ Luyện tập</a>
          <button class="btn sm ${isDone ? 'ok' : ''}" id="grDone">${isDone ? '✓ Đã học xong bài' : '○ Đánh dấu đã học'}</button>
        </div>
      </div>
      <div class="chips">${lessons.map(l => `<button class="chip ${l.id === ls.id ? 'on' : ''}" data-b="${l.id}">Bài ${l.num}${dm[l.id] ? ' ✓' : ''}</button>`).join('')}</div>
      <div class="card soft"><b>Bài ${ls.num}: ${esc(ls.title)}</b></div>
      ${mWords.length ? `<details class="card"><summary style="cursor:pointer;font-weight:600">📖 Xem nhanh ${mWords.length} từ vựng Bài ${ls.num}</summary>
        <div class="stack" style="margin-top:8px;gap:6px">${mWords.map(w => {
          const fw = furi(w.f);
          return `<div class="card soft" style="padding:8px 10px">
            <div class="row between" style="flex-wrap:nowrap">
              <div style="flex:1;min-width:0"><span class="jp" style="font-size:1.05rem">${fw.html}</span> <small class="romaji">${esc(w.r)}</small><div class="vi" style="font-size:.86rem">${esc(w.en)} · ${esc(w.vi)}</div></div>
              <div class="row" style="flex:none;gap:4px">${sayBtn(fw.plain, JA, 0.9, '🔊')}${srsBtn('mn:' + w.id)}</div>
            </div>
          </div>`;
        }).join('')}</div>
      </details>` : ''}
      ${ls.points.map((pt, i) => `
        <div class="card">
          <div class="row between" style="margin-bottom:4px"><span class="pill">Mẫu ${i + 1}</span></div>
          <div class="big" style="font-size:1.15rem;color:var(--primary)">${esc(pt.formula)}</div>
          <p style="margin:.4rem 0 .6rem">${esc(pt.desc)}</p>
          ${pt.examples.map(ex => {
            const f = furi(ex.f);
            return `<div class="card soft" style="padding:10px;margin:6px 0">
              <div class="row between" style="align-items:flex-start;flex-wrap:nowrap">
                <div style="flex:1;min-width:0">
                  <div class="jp" style="font-size:1.15rem;line-height:1.7">${f.html}</div>
                  <div class="romaji" style="font-size:.85rem">${esc(ex.r)}</div>
                  <div class="vi" style="font-size:.9rem">🇻🇳 ${esc(ex.vi)}</div>
                </div>
                <div class="row" style="flex:none;flex-wrap:nowrap">${sayBtn(f.plain, JA, 1, '🔊')}${sayBtn(f.plain, JA, 0.7, '🐢')}</div>
              </div>
              ${ex.a ? (() => { const fa = furi(ex.a.f); return `<div class="row between" style="align-items:flex-start;flex-wrap:nowrap;margin-top:8px;padding-top:8px;border-top:1px dashed var(--line, #ccc)">
                <div style="flex:1;min-width:0">
                  <small class="muted">↳ Trả lời</small>
                  <div class="jp" style="font-size:1.05rem;line-height:1.7">${fa.html}</div>
                  <div class="romaji" style="font-size:.85rem">${esc(ex.a.r)}</div>
                  <div class="vi" style="font-size:.9rem">🇻🇳 ${esc(ex.a.vi)}</div>
                </div>
                <div class="row" style="flex:none;flex-wrap:nowrap">${sayBtn(fa.plain, JA, 1, '🔊')}</div>
              </div>`; })() : ''}
            </div>`;
          }).join('')}
        </div>`).join('')}
      ${(ls.traps || []).length ? `<div class="card" style="border-color:var(--warn)">
        <b>⚠️ Bẫy hay sai ở Bài ${ls.num}</b>
        <ul class="anat">${ls.traps.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      </div>` : ''}
      <a class="btn primary block" href="#/ja/grammar-practice?b=${ls.id}" style="margin:8px 0">✍️ Luyện tập Bài ${ls.num}${best != null ? ` (Cao nhất: ${best}%)` : ''}</a>
      <div class="row" style="margin-top:8px">
        <button class="btn" id="grPrev" ${idx <= 0 ? 'disabled' : ''}>‹ Bài trước</button>
        <span class="spacer"></span>
        <button class="btn primary" id="grNext" ${idx >= lessons.length - 1 ? 'disabled' : ''}>Bài sau ›</button>
      </div>`;

    $$('[data-b]', v).forEach(b => b.onclick = () => { curId = b.dataset.b; draw(); window.scrollTo(0, 0); });
    $('#grDone').onclick = () => {
      dm[ls.id] = !dm[ls.id];
      if (dm[ls.id]) Store.log('grammar');
      Store.save(); toast(dm[ls.id] ? `✓ Đã đánh dấu xong Bài ${ls.num}` : `Đã bỏ đánh dấu Bài ${ls.num}`);
      draw();
    };
    const pr = $('#grPrev'); if (pr) pr.onclick = () => { curId = lessons[idx - 1].id; draw(); window.scrollTo(0, 0); };
    const nx = $('#grNext'); if (nx) nx.onclick = () => { curId = lessons[idx + 1].id; draw(); window.scrollTo(0, 0); };
  }
  draw();
});

/* ---------- Tra & Phân tích câu nhanh (Anh & Nhật) ---------- */
route('lookup', v => {
  setTitle('🔍 Tra & Phân tích nhanh', '#/');
  let lang = 'en', query = '', result = null, busy = false;
  const hist = () => Store.data.lookupHistory || (Store.data.lookupHistory = []);
  let autoGo = false;
  if (App.shareQ) {
    query = App.shareQ; App.shareQ = null;
    if (/[\u3040-\u30ff\u4e00-\u9faf]/.test(query)) lang = 'ja';
    autoGo = AI.ready();
    toast('📲 Đã nhận chữ chia sẻ' + (autoGo ? ' — đang phân tích…' : ''));
  }

  function saveToVocab(r, l) {
    const words = Store.data.myVocab || (Store.data.myVocab = []);
    const word = String(r.word || query).trim();
    const vi = String(r.vi || '').trim();
    if (!word || !vi) return toast('Thiếu từ hoặc nghĩa để lưu');
    const id = 'm' + Date.now().toString(36);
    const ipa = l === 'en' ? String(r.ipa || '').trim() : String(r.reading || r.romaji || '').trim();
    words.unshift({ id, lang: l, word, ipa, vi, tag: 'Tra nhanh' });
    SRS.add('mv:' + id);
    Store.save();
    toast('★ Đã lưu vào Sổ tay (tag: Tra nhanh) & bật Ôn tập SRS!');
  }

  function renderResult(r, l) {
    const L = l === 'ja' ? JA : EN();
    return `<div class="card">
      <div class="row between" style="align-items:flex-start;flex-wrap:nowrap">
        <div style="flex:1;min-width:0">
          <div class="${l === 'ja' ? 'jp' : 'big'}" style="font-size:1.35rem">${esc(r.word || '')}</div>
          ${l === 'en' && r.ipa ? `<div class="romaji">${esc(r.ipa)}</div>` : ''}
          ${l === 'ja' && r.reading ? `<div class="muted" style="font-size:.95rem">${esc(r.reading)}</div>` : ''}
          ${l === 'ja' && r.romaji ? `<div class="romaji">${esc(r.romaji)}</div>` : ''}
        </div>
        <div class="row" style="flex:none;flex-wrap:nowrap">${sayBtn(r.word || '', L, 1, '🔊')}${sayBtn(r.word || '', L, 0.75, '🐢')}</div>
      </div>
      <div style="margin:8px 0;font-weight:600">🇻🇳 ${esc(r.vi || '')}</div>
      ${r.nuance ? `<div class="card soft" style="padding:10px;margin:8px 0"><small>💡 ${esc(r.nuance)}</small></div>` : ''}
      ${(r.examples || []).length ? `<div style="margin-top:8px"><small class="muted"><b>Ví dụ:</b></small>${r.examples.map(ex => `
        <div class="card soft" style="padding:8px 10px;margin:6px 0">
          <div class="row between" style="flex-wrap:nowrap">
            <div style="flex:1;min-width:0">
              <div class="${l === 'ja' ? 'jp' : ''}" style="font-weight:600;font-size:.98rem">${esc(ex.text || '')}</div>
              ${ex.reading ? `<div class="romaji" style="font-size:.82rem">${esc(ex.reading)}</div>` : ''}
              <div class="vi" style="font-size:.88rem">🇻🇳 ${esc(ex.vi || '')}</div>
            </div>
            ${sayBtn(ex.text || '', L, 1, '🔊')}
          </div>
        </div>`).join('')}</div>` : ''}
      <button class="btn primary block" id="lkSave" style="margin-top:10px">★ Lưu vào Sổ tay & Ôn tập SRS</button>
    </div>`;
  }

  function draw() {
    const h = hist();
    v.innerHTML = `
      ${AI.ready() ? '' : aiKeyCard()}
      <div class="card">
        <div class="seg" style="margin-bottom:8px">
          <button data-ll="en" class="${lang === 'en' ? 'on' : ''}">🇬🇧 Tiếng Anh</button>
          <button data-ll="ja" class="${lang === 'ja' ? 'on' : ''}">🇯🇵 Tiếng Nhật</button>
        </div>
        <textarea id="lkIn" rows="2" placeholder="${lang === 'ja' ? 'Dán từ hoặc câu tiếng Nhật cần phân tích…' : 'Dán từ, cụm từ hoặc câu tiếng Anh cần tra…'}">${esc(query)}</textarea>
        <div class="row" style="margin-top:8px;flex-wrap:nowrap;gap:8px">
          <button class="btn" id="lkPaste" style="flex:1" ${busy ? 'disabled' : ''}>📋 Dán & tra</button>
          <button class="btn primary" id="lkGo" style="flex:2" ${busy || !AI.ready() ? 'disabled' : ''}>${busy ? '⏳ Đang phân tích…' : '🔍 Phân tích ngay'}</button>
        </div>
      </div>
      ${busy ? '<div class="spinner"></div>' : (result ? renderResult(result.data, result.lang) : '')}
      ${h.length ? `<h2>🕘 Lịch sử tra gần nhất (${h.length})</h2>
        ${h.map((item, i) => `<div class="card row between" style="cursor:pointer" data-hi="${i}">
          <div style="flex:1;min-width:0">
            <b>${item.lang === 'ja' ? '🇯🇵' : '🇬🇧'} ${esc(item.data.word || item.q)}</b>
            <div class="muted" style="font-size:.85rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(item.data.vi || '')}</div>
          </div>
          <span class="btn sm ghost">Xem</span>
        </div>`).join('')}` : ''}`;

    $$('[data-ll]', v).forEach(b => b.onclick = () => { lang = b.dataset.ll; draw(); });
    const inp = $('#lkIn');
    if (inp) inp.oninput = e => {
      query = e.target.value;
      if (/[\u3040-\u30ff\u4e00-\u9faf]/.test(query) && lang !== 'ja') { lang = 'ja'; $$('[data-ll]', v).forEach(x => x.classList.toggle('on', x.dataset.ll === 'ja')); }
    };
    const go = $('#lkGo');
    if (go) go.onclick = async () => {
      const q = ($('#lkIn').value || '').trim();
      if (!q) return toast('Nhập từ hoặc câu cần tra trước nhé');
      query = q; busy = true; draw();
      try {
        const data = await AI.chatJSON([{ role: 'user', content: AI.lookupPrompt(lang, q) }]);
        result = { lang, q, data, at: Date.now() };
        const arr = hist().filter(x => !(x.q === q && x.lang === lang));
        arr.unshift(result);
        Store.data.lookupHistory = arr.slice(0, 10);
        Store.log('lookup'); Store.save();
      } catch (e) { toast('❌ ' + e.message, 5000); }
      busy = false; draw();
    };
    const ps = $('#lkPaste');
    if (ps) ps.onclick = async () => {
      let t = '';
      try { t = ((await navigator.clipboard.readText()) || '').trim(); }
      catch (_) { return toast('Không đọc được bộ nhớ tạm — hãy nhấn giữ ô nhập → Dán', 4000); }
      if (!t) return toast('Bộ nhớ tạm đang trống — hãy Sao chép chữ trước');
      query = t.slice(0, 300);
      if (/[\u3040-\u30ff\u4e00-\u9faf]/.test(query)) lang = 'ja';
      draw();
      const g = $('#lkGo'); if (g && AI.ready()) g.click();
    };
    const sv = $('#lkSave');
    if (sv && result) sv.onclick = () => saveToVocab(result.data, result.lang);
    $$('[data-hi]', v).forEach(el => el.onclick = () => {
      const item = h[+el.dataset.hi];
      if (!item) return;
      lang = item.lang; query = item.q; result = item; draw(); window.scrollTo(0, 0);
    });
  }
  draw();
  if (autoGo) { autoGo = false; const g = $('#lkGo'); if (g) g.click(); }
});

/* ---------- Mini-game Điền trợ từ tiếng Nhật ---------- */
route('ja/particles', v => {
  setTitle('🧩 Điền trợ từ N5', '#/ja');
  const all = (D.particles && D.particles.questions) || [];
  let seq = [], qi = 0, ok = 0, locked = false, picked = null, wrong = [];
  function start(pool = all) {
    seq = shuffle(pool).slice(0, Math.min(10, pool.length));
    qi = 0; ok = 0; locked = false; picked = null; wrong = [];
    draw();
  }
  function draw() {
    if (qi >= seq.length) {
      const done = Math.max(seq.length, 1), pct = Math.round(100 * ok / done);
      v.innerHTML = `<div class="card center">
          <div class="score ${pct >= 80 ? 'good' : pct >= 50 ? 'mid' : 'low'}">${ok}/${done} · ${pct}%</div>
          <p class="muted">${pct >= 80 ? 'Nắm trợ từ rất chắc rồi đó! 🎉' : 'Xem lại các câu sai để nhớ rõ cách dùng trợ từ nhé.'}</p>
        </div>
        ${wrong.length ? `<div class="card"><b>Câu làm sai (${wrong.length}):</b>${wrong.map(w => {
          const full = furi(w.f.replace('[___]', w.ans));
          return `<div class="card soft" style="padding:8px 10px;margin:6px 0">
            <div class="jp" style="font-size:1.1rem;line-height:1.6">${full.html}</div>
            <div class="vi" style="font-size:.88rem">🇻🇳 ${esc(w.vi)}</div>
            <small class="muted">💡 <b>${esc(w.ans)}</b>: ${esc(w.why)}</small>
          </div>`;
        }).join('')}</div>` : ''}
        <div class="stack">
          <button class="btn primary block" id="ptAgain">🔁 Lượt 10 câu mới</button>
          ${wrong.length ? '<button class="btn block" id="ptWrong">🎯 Làm lại câu sai</button>' : ''}
        </div>`;
      $('#ptAgain').onclick = () => start(all);
      const pw = $('#ptWrong'); if (pw) pw.onclick = () => start(wrong);
      return;
    }
    const q = seq[qi];
    const dispF = locked ? q.f.replace('[___]', q.ans) : q.f;
    const f = furi(dispF);
    const fullPlain = furi(q.f.replace('[___]', q.ans)).plain;
    const opts = q._opts || (q._opts = shuffle(q.opts));
    v.innerHTML = `<div class="card center">
        <div class="row between"><span class="pill">Câu ${qi + 1}/${seq.length}</span><span class="pill">✓ ${ok}</span></div>
        <div class="jp" style="font-size:1.35rem;line-height:1.9;margin:12px 0 4px">${f.html.replace('[___]', '<span class="hl" style="padding:2px 10px">___</span>')}</div>
        <div class="romaji" style="font-size:.9rem">${esc(locked ? q.r.replace('[___]', q.ans) : q.r)}</div>
        <p class="vi" style="margin:6px 0 10px">🇻🇳 ${esc(q.vi)}</p>
        <div class="qopts">${opts.map(o => {
          let cls = '';
          if (locked) cls = o === q.ans ? 'ok' : (o === picked ? 'bad' : '');
          return `<button class="qopt ${cls}" data-o="${esc(o)}" ${locked ? 'disabled' : ''}>${esc(o)}</button>`;
        }).join('')}</div>
        ${locked ? `<div class="card soft" style="margin-top:12px;text-align:left">
          <div class="row between"><b>${picked === q.ans ? '✅ Chính xác!' : `❌ Đáp án đúng: ${esc(q.ans)}`}</b>${sayBtn(fullPlain, JA, 0.9, '🔊 Nghe')}</div>
          <p style="margin:.4rem 0 0"><small>💡 ${esc(q.why)}</small></p>
        </div>
        <button class="btn primary block" id="ptNext" style="margin-top:10px">${qi + 1 >= seq.length ? 'Xem kết quả' : 'Câu tiếp theo ›'}</button>` : ''}
      </div>`;
    if (!locked) {
      $$('[data-o]', v).forEach(b => b.onclick = () => {
        picked = b.dataset.o; locked = true;
        if (picked === q.ans) ok++; else wrong.push(q);
        Store.log('grammar');
        draw();
        Speech.speak(fullPlain, JA, 0.9);
      });
    } else {
      $('#ptNext').onclick = () => { qi++; locked = false; picked = null; draw(); };
    }
  }
  start(all);
});

/* ---------- Quiz trắc nghiệm từ vựng (N5 + Sổ tay của tôi) ---------- */
route('vocab-quiz', (v, p) => {
  setTitle('🎯 Quiz từ vựng', '#/');
  let src = p.src === 'mv' ? 'mv' : 'n5', mode = 'read';
  let seq = [], qi = 0, ok = 0, locked = false, picked = null, wrong = [];

  function poolOf() {
    if (src === 'mv') {
      return (Store.data.myVocab || []).map(x => ({
        srsKey: 'mv:' + x.id, lang: x.lang === 'ja' ? JA : EN(),
        word: x.word, sub: x.ipa || '', mean: x.vi
      }));
    }
    return (D.vocab && D.vocab.words || []).map(x => {
      const f = furi(x.f);
      return {
        srsKey: 'jv:' + x.id, lang: JA,
        word: f.plain, html: f.html, sub: x.r,
        mean: x.en ? `${x.en} · ${x.vi}` : x.vi
      };
    });
  }

  function start(customPool) {
    const pool = customPool || poolOf();
    if (pool.length < 4) {
      v.innerHTML = `<div class="seg" style="margin-bottom:8px"><button data-s="n5" class="${src === 'n5' ? 'on' : ''}">🇯🇵 Từ vựng N5</button><button data-s="mv" class="${src === 'mv' ? 'on' : ''}">📓 Sổ tay của tôi</button></div>
        <div class="card center"><p class="muted">Cần ít nhất <b>4 từ</b> để tạo Quiz trắc nghiệm (hiện có ${pool.length} từ).</p>
        <a class="btn primary" href="#/my-vocab?m=add">➕ Thêm từ vào Sổ tay</a></div>`;
      $$('[data-s]', v).forEach(b => b.onclick = () => { src = b.dataset.s; start(); });
      return;
    }
    seq = shuffle(pool).slice(0, Math.min(10, pool.length)).map(it => {
      const dist = shuffle(pool.filter(x => x.mean !== it.mean)).slice(0, 3);
      return { it, opts: shuffle([it, ...dist]) };
    });
    qi = 0; ok = 0; locked = false; picked = null; wrong = [];
    draw();
  }

  function draw() {
    if (qi >= seq.length) {
      const done = Math.max(seq.length, 1), pct = Math.round(100 * ok / done);
      v.innerHTML = `<div class="card center">
          <div class="score ${pct >= 80 ? 'good' : pct >= 50 ? 'mid' : 'low'}">${ok}/${done} · ${pct}%</div>
          <p class="muted">${pct >= 80 ? 'Nhớ từ cực tốt! 🎉' : 'Thêm các từ sai vào Ôn tập SRS để máy nhắc ôn lại nhé.'}</p>
        </div>
        ${wrong.length ? `<div class="card">
          <div class="row between" style="margin-bottom:6px"><b>Từ làm sai (${wrong.length}):</b><button class="btn sm primary" id="vqSrsAll">★ Thêm tất cả vào SRS</button></div>
          ${wrong.map(w => `<div class="card soft row between" style="padding:8px 10px;margin:6px 0">
            <div style="flex:1;min-width:0"><b>${esc(w.word)}</b>${w.sub ? ` <small class="romaji">${esc(w.sub)}</small>` : ''}<div class="vi" style="font-size:.88rem">${esc(w.mean)}</div></div>
            ${sayBtn(w.word, w.lang, 0.9, '🔊')}
          </div>`).join('')}
        </div>` : ''}
        <div class="stack">
          <button class="btn primary block" id="vqAgain">🔁 Lượt 10 câu mới</button>
          <a class="btn ghost block" href="${src === 'mv' ? '#/my-vocab' : '#/ja/vocab'}">Quay lại danh sách từ</a>
        </div>`;
      $('#vqAgain').onclick = () => start();
      const sa = $('#vqSrsAll');
      if (sa) sa.onclick = () => { wrong.forEach(w => SRS.add(w.srsKey)); toast(`★ Đã thêm ${wrong.length} từ vào Ôn tập SRS`); sa.disabled = true; };
      return;
    }
    const { it, opts } = seq[qi];
    const prompt = mode === 'audio'
      ? `<div style="margin:18px 0"><button class="btn primary" data-say="${esc(it.word)}" data-lang="${it.lang}" data-rate="0.9">🔊 Nghe từ</button></div>`
      : `<div class="${it.lang === JA ? 'jp' : 'big'}" style="font-size:1.8rem;margin:10px 0 2px">${it.html || esc(it.word)}</div>
         ${it.sub ? `<div class="romaji" style="margin-bottom:6px">${esc(it.sub)}</div>` : ''}
         <div>${sayBtn(it.word, it.lang, 0.9, '🔊 Nghe')}</div>`;
    v.innerHTML = `
      <div class="row between" style="margin-bottom:8px">
        <div class="seg" style="flex:1"><button data-s="n5" class="${src === 'n5' ? 'on' : ''}">🇯🇵 N5</button><button data-s="mv" class="${src === 'mv' ? 'on' : ''}">📓 Sổ tay</button></div>
        <div class="seg" style="flex:1"><button data-md="read" class="${mode === 'read' ? 'on' : ''}">Nhìn từ</button><button data-md="audio" class="${mode === 'audio' ? 'on' : ''}">🔊 Nghe</button></div>
      </div>
      <div class="card center">
        <div class="row between"><span class="pill">Câu ${qi + 1}/${seq.length}</span><span class="pill">✓ ${ok}</span></div>
        ${prompt}
        <div class="stack" style="margin-top:12px">${opts.map((o, i) => {
          let cls = '';
          if (locked) cls = o === it ? 'ok' : (i === picked ? 'bad' : '');
          return `<button class="btn block ${cls}" style="min-height:48px;font-weight:500" data-oi="${i}" ${locked ? 'disabled' : ''}>${esc(o.mean)}</button>`;
        }).join('')}</div>
        ${locked ? `<button class="btn primary block" id="vqNext" style="margin-top:12px">${qi + 1 >= seq.length ? 'Xem kết quả' : 'Câu tiếp theo ›'}</button>` : ''}
      </div>`;
    if (mode === 'audio' && !locked) Speech.speak(it.word, it.lang, 0.9);
    $$('[data-s]', v).forEach(b => b.onclick = () => { src = b.dataset.s; start(); });
    $$('[data-md]', v).forEach(b => b.onclick = () => { mode = b.dataset.md; draw(); });
    if (!locked) {
      $$('[data-oi]', v).forEach(b => b.onclick = () => {
        picked = +b.dataset.oi; locked = true;
        if (opts[picked] === it) ok++; else wrong.push(it);
        Store.log('vocab');
        draw();
        if (mode !== 'audio') Speech.speak(it.word, it.lang, 0.9);
      });
    } else {
      $('#vqNext').onclick = () => { qi++; locked = false; picked = null; draw(); };
    }
  }
  start();
});

/* ---------- Bảng chữ cái ---------- */
route('ja/kana', (v, p) => {
  setTitle('Bảng chữ cái', '#/ja');
  let sc = p.s === 'k' ? 'k' : 'h', g = p.g || 'basic', sel = null;
  const miss = Store.data.stats.kanaMiss;
  const GROUPS = [{ id: 'basic', name: 'Cơ bản' }, { id: 'dakuten', name: 'Âm đục ゛゜' }, { id: 'yoon', name: 'Âm ghép ゃゅょ' }, { id: 'loan', name: 'Từ mượn tiếng Anh' }];

  function explain(c) {
    if (g === 'basic') return D.kana.mn[sc][c.k] || '';
    if (g === 'dakuten') return 'Dấu ゛(tenten) làm âm "đục" đi: k→g, s→z, t→d, h→b. Dấu ゜(maru) biến h→p. ぢ/づ hiếm gặp, đọc giống じ/ず.';
    return 'Chữ cột "i" + ゃ/ゅ/ょ viết NHỎ = ghép thành 1 âm (き + ゃ → kya). Đọc liền trong 1 nhịp, không tách thành ki-ya.';
  }
  function detail() {
    const el = $('#kd'); if (!el) return;
    if (!sel) { el.innerHTML = '<div class="card soft center muted">Chạm vào một chữ để nghe và xem mẹo nhớ</div>'; return; }
    const other = sc === 'h' ? hira2kata(sel.k) : kata2hira(sel.k);
    el.innerHTML = `<div class="card row" style="align-items:flex-start">
      <div class="huge" style="font-size:3.6rem;min-width:84px;text-align:center">${esc(sel.k)}</div>
      <div style="flex:1"><b class="romaji" style="font-size:1.3rem">${esc(sel.r)}</b>
        <span class="muted"> · ${sc === 'h' ? 'Katakana' : 'Hiragana'}: <b>${esc(other)}</b></span>
        <p style="margin:.3rem 0">${esc(explain(sel))}</p>
        <div class="row">${sayBtn(sel.k, JA, 0.8, '🔊 Nghe')}<a class="btn sm" href="#/ja/write?s=${sc}&k=${encodeURIComponent(sel.k)}">✍️ Tập viết</a></div></div></div>`;
  }
  function draw() {
    let grid = '';
    if (g === 'loan') {
      grid = D.kana.loan.map(w => `<div class="card row">
        <div style="flex:1"><div class="jp" style="line-height:1.4">${esc(w.k)}</div><div class="romaji">${esc(w.r)}</div>
        <small class="muted">← <b>${esc(w.en)}</b> · ${esc(w.vi)}</small></div>${sayBtn(w.k, JA, 0.9, '🔊')}</div>`).join('');
    } else {
      const rows = D.kana[sc][g];
      grid = rows.map(r => `<div class="kgrid ${r.cells.length === 3 ? 'c3' : ''}" style="margin-bottom:6px">${r.cells.map(c => c
        ? `<button class="kcell ${(miss[c.k] || 0) >= 2 ? 'weak' : ''} ${sel && sel.k === c.k ? 'sel' : ''}" data-k="${esc(c.k)}" data-r="${esc(c.r)}"><span class="k">${esc(c.k)}</span><span class="r">${esc(c.r)}</span></button>`
        : '<span class="kcell empty"></span>').join('')}</div>`).join('');
    }
    const quizSet = g === 'loan' ? 'loan' : sc + (g === 'basic' ? 'b' : g === 'dakuten' ? 'd' : 'y');
    v.innerHTML = `
      ${g !== 'loan' ? `<div class="seg" style="margin-bottom:8px"><button data-sc="h" class="${sc === 'h' ? 'on' : ''}">Hiragana あ</button><button data-sc="k" class="${sc === 'k' ? 'on' : ''}">Katakana ア</button></div>` : ''}
      ${chips(GROUPS, g, 'data-g')}
      ${g !== 'loan' ? '<div id="kd" class="kdetail"></div>' : '<div class="card soft">Katakana dùng để viết từ mượn — đa số từ tiếng Anh. Biết tiếng Anh là bạn có ngay hàng trăm từ vựng công việc!</div>'}
      ${grid}
      ${g !== 'loan' ? '<p class="muted"><small>Chữ màu đỏ = chữ bạn hay chọn sai trong Quiz.</small></p>' : ''}
      <a class="btn primary block" href="#/ja/quiz?set=${quizSet}">🎯 Quiz nhóm này</a>`;
    $$('[data-sc]', v).forEach(b => b.onclick = () => { sc = b.dataset.sc; sel = null; draw(); });
    $$('[data-g]', v).forEach(b => b.onclick = () => { g = b.dataset.g; sel = null; draw(); });
    $$('.kcell[data-k]', v).forEach(b => b.onclick = () => {
      sel = { k: b.dataset.k, r: b.dataset.r };
      $$('.kcell.sel', v).forEach(x => x.classList.remove('sel')); b.classList.add('sel');
      detail(); Speech.speak(sel.k, JA, 0.8);
    });
    detail();
  }
  draw();
});

/* ---------- Luyện viết chữ (Canvas cảm ứng + Thứ tự nét KanjiVG) ---------- */
const kvgCache = {};
async function loadKvg(ch) {
  if (!ch || ch.length !== 1) return null;
  const hex = ch.codePointAt(0).toString(16).padStart(5, '0');
  if (kvgCache[hex] !== undefined) return kvgCache[hex];
  try {
    const res = await fetch(`https://cdn.jsdelivr.net/gh/KanjiVG/kanjivg@master/kanji/${hex}.svg`);
    if (!res.ok) { kvgCache[hex] = null; return null; }
    const txt = await res.text();
    const doc = new DOMParser().parseFromString(txt, 'image/svg+xml');
    const paths = [...doc.querySelectorAll('path[d]')].map(p => p.getAttribute('d'));
    const nums = [...doc.querySelectorAll('text')].map(t => {
      const m = (t.getAttribute('transform') || '').match(/matrix\([^)]+\s+([\d.]+)\s+([\d.]+)\)/);
      return m ? { n: t.textContent.trim(), x: +m[1], y: +m[2] } : null;
    }).filter(Boolean);
    kvgCache[hex] = paths.length ? { paths, nums } : null;
  } catch (_) { kvgCache[hex] = null; }
  return kvgCache[hex];
}

route('ja/write', (v, p) => {
  setTitle('Luyện viết chữ', '#/ja');
  let sc = p.s === 'k' ? 'k' : 'h', g = 'basic', idx = 0, showGuide = true;
  const GROUPS = [{ id: 'basic', name: 'Cơ bản' }, { id: 'dakuten', name: 'Âm đục' }, { id: 'yoon', name: 'Âm ghép' }];
  const listOf = () => D.kana[sc][g].flatMap(r => r.cells.filter(Boolean));
  if (p.k) {
    for (const grp of ['basic', 'dakuten', 'yoon']) {
      const f = D.kana[sc][grp].flatMap(r => r.cells.filter(Boolean)).findIndex(c => c.k === p.k);
      if (f >= 0) { g = grp; idx = f; break; }
    }
  }

  function draw() {
    const list = listOf();
    const cur = list[idx % list.length];
    const mn = g === 'basic' ? (D.kana.mn[sc][cur.k] || '') : '';
    v.innerHTML = `
      <div class="wr-top">
        <div class="seg wr-seg"><button data-sc="h" class="${sc === 'h' ? 'on' : ''}">あ</button><button data-sc="k" class="${sc === 'k' ? 'on' : ''}">ア</button></div>
        <div class="chips wr-chips">${GROUPS.map(c => `<button class="chip ${c.id === g ? 'on' : ''}" data-g="${c.id}">${c.name}</button>`).join('')}</div>
      </div>
      <div class="card center wr-card">
        <div class="wr-head">
          <button class="btn sm wr-nav" id="prev" aria-label="Chữ trước">‹</button>
          <div class="wr-mid">
            <span class="pill">${idx + 1}/${list.length}</span>
            <b class="romaji" style="font-size:1.25rem">${esc(cur.r)}</b>
            <span class="pill" id="scnt">…</span>
            <button class="btn sm" data-say="${esc(cur.k)}" data-lang="${JA}" data-rate="0.8" aria-label="Nghe">🔊</button>
          </div>
          <button class="btn sm primary wr-nav" id="next" aria-label="Chữ sau">›</button>
        </div>
        ${mn ? `<div class="wr-mn muted" id="wrMn">💡 ${esc(mn)}</div>` : ''}
        <div class="pad-wrap"><canvas id="pad" width="300" height="300"></canvas></div>
        <div class="wr-tools">
          <button class="btn sm" id="anim" disabled><span>▶</span><small>Xem nét</small></button>
          <button class="btn sm" id="undo"><span>↩</span><small>Hoàn tác</small></button>
          <button class="btn sm" id="clr"><span>🗑</span><small>Xóa</small></button>
          <button class="btn sm ${showGuide ? 'on' : ''}" id="guide"><span>👁</span><small>${showGuide ? 'Ẩn mẫu' : 'Hiện mẫu'}</small></button>
          <button class="btn sm primary" id="chk"><span>✓</span><small>Chấm</small></button>
        </div>
        <div id="wfb" class="wr-fb"></div>
      </div>`;

    $$('[data-sc]', v).forEach(b => b.onclick = () => { sc = b.dataset.sc; idx = 0; draw(); });
    $$('[data-g]', v).forEach(b => b.onclick = () => { g = b.dataset.g; idx = 0; draw(); });
    $('#prev').onclick = () => { idx = (idx - 1 + list.length) % list.length; draw(); };
    $('#next').onclick = () => { idx = (idx + 1) % list.length; draw(); };
    const wm = $('#wrMn'); if (wm) wm.onclick = () => wm.classList.toggle('open');

    const canvas = $('#pad');
    const ctx = canvas.getContext('2d');
    const S = 300, K = S / 109;
    let strokes = [], curStroke = null, kvg = null, animIdx = -1, animTimer = null;
    const isDark = () => document.documentElement.dataset.theme === 'dark';
    onCleanup(() => clearInterval(animTimer));

    function drawKvgPaths(c, paths, color, lw, count) {
      c.save(); c.scale(K, K); c.strokeStyle = color; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round';
      for (let i = 0; i < Math.min(count, paths.length); i++) c.stroke(new Path2D(paths[i]));
      c.restore();
    }

    function renderPad() {
      ctx.clearRect(0, 0, S, S);
      // Lưới chữ thập nét đứt kiểu vở tập viết Nhật
      ctx.save();
      ctx.strokeStyle = isDark() ? 'rgba(148,163,184,.25)' : 'rgba(100,116,139,.25)';
      ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(S / 2, 0); ctx.lineTo(S / 2, S);
      ctx.moveTo(0, S / 2); ctx.lineTo(S, S / 2);
      ctx.stroke();
      ctx.restore();

      // Chữ mẫu mờ + thứ tự nét 1, 2, 3...
      if (showGuide) {
        if (kvg) {
          drawKvgPaths(ctx, kvg.paths, isDark() ? 'rgba(148,163,184,.28)' : 'rgba(100,116,139,.24)', 5.5, kvg.paths.length);
          if (animIdx >= 0) drawKvgPaths(ctx, kvg.paths, '#4f46e5', 6.5, animIdx + 1);
          ctx.save();
          ctx.fillStyle = isDark() ? '#818cf8' : '#4f46e5';
          ctx.font = 'bold 13px system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          for (const t of kvg.nums) ctx.fillText(t.n, t.x * K, t.y * K);
          ctx.restore();
        } else {
          ctx.save();
          ctx.fillStyle = isDark() ? 'rgba(148,163,184,.22)' : 'rgba(100,116,139,.2)';
          ctx.font = `${cur.k.length > 1 ? 150 : 210}px "Noto Sans JP", "Hiragino Sans", sans-serif`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(cur.k, S / 2, S / 2 + 8);
          ctx.restore();
        }
      }
      // Nét người dùng vẽ
      ctx.save();
      ctx.strokeStyle = isDark() ? '#e5e7eb' : '#0f172a';
      ctx.lineWidth = 11; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const st of strokes) {
        if (!st.length) continue;
        ctx.beginPath(); ctx.moveTo(st[0][0], st[0][1]);
        for (let i = 1; i < st.length; i++) ctx.lineTo(st[i][0], st[i][1]);
        if (st.length === 1) ctx.lineTo(st[0][0] + 0.1, st[0][1] + 0.1);
        ctx.stroke();
      }
      ctx.restore();
    }

    loadKvg(cur.k).then(data => {
      if (!document.body.contains(canvas)) return;
      kvg = data;
      const scnt = $('#scnt');
      if (scnt) scnt.textContent = kvg ? `${kvg.paths.length} nét` : cur.k;
      const ab = $('#anim');
      if (ab && kvg) ab.disabled = false;
      renderPad();
    });

    function pt(e) {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) * S / r.width, (e.clientY - r.top) * S / r.height];
    }
    canvas.addEventListener('pointerdown', e => {
      e.preventDefault(); canvas.setPointerCapture(e.pointerId);
      clearInterval(animTimer); animIdx = -1;
      curStroke = [pt(e)]; strokes.push(curStroke); renderPad();
    });
    canvas.addEventListener('pointermove', e => {
      if (!curStroke) return; e.preventDefault();
      curStroke.push(pt(e)); renderPad();
    });
    const endStroke = () => { curStroke = null; };
    canvas.addEventListener('pointerup', endStroke);
    canvas.addEventListener('pointercancel', endStroke);

    $('#anim').onclick = () => {
      if (!kvg) return;
      showGuide = true; $('#guide').classList.add('on'); $('#guide').innerHTML = '<span>👁</span><small>Ẩn mẫu</small>';
      clearInterval(animTimer); animIdx = 0; renderPad();
      animTimer = setInterval(() => {
        animIdx++;
        if (animIdx >= kvg.paths.length) { clearInterval(animTimer); animIdx = -1; }
        renderPad();
      }, 700);
    };
    $('#undo').onclick = () => { strokes.pop(); renderPad(); $('#wfb').innerHTML = ''; };
    $('#clr').onclick = () => { strokes = []; renderPad(); $('#wfb').innerHTML = ''; };
    $('#guide').onclick = () => { showGuide = !showGuide; $('#guide').classList.toggle('on', showGuide); $('#guide').innerHTML = `<span>👁</span><small>${showGuide ? 'Ẩn mẫu' : 'Hiện mẫu'}</small>`; renderPad(); };
    $('#chk').onclick = () => {
      if (!strokes.length) { toast('Hãy viết chữ lên khung trước'); return; }
      const off = (drawFn) => {
        const c = document.createElement('canvas'); c.width = c.height = 100;
        const x = c.getContext('2d'); drawFn(x);
        const d = x.getImageData(0, 0, 100, 100).data;
        const mask = new Uint8Array(10000);
        for (let i = 0; i < 10000; i++) mask[i] = d[i * 4 + 3] > 40 ? 1 : 0;
        return mask;
      };
      // Vùng chữ mẫu chuẩn (giãn nhẹ để dung sai tay vẽ)
      const refStrict = off(x => {
        if (kvg) {
          x.scale(100 / 109, 100 / 109); x.strokeStyle = '#000'; x.lineWidth = 8; x.lineCap = 'round'; x.lineJoin = 'round';
          kvg.paths.forEach(d => x.stroke(new Path2D(d)));
        } else {
          x.fillStyle = '#000'; x.font = `${cur.k.length > 1 ? 50 : 70}px "Noto Sans JP", "Hiragino Sans", sans-serif`;
          x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(cur.k, 50, 53);
        }
      });
      const refTol = off(x => {
        if (kvg) {
          x.scale(100 / 109, 100 / 109); x.strokeStyle = '#000'; x.lineWidth = 14; x.lineCap = 'round'; x.lineJoin = 'round';
          kvg.paths.forEach(d => x.stroke(new Path2D(d)));
        } else {
          x.fillStyle = '#000'; x.strokeStyle = '#000'; x.lineWidth = 4;
          x.font = `${cur.k.length > 1 ? 50 : 70}px "Noto Sans JP", "Hiragino Sans", sans-serif`;
          x.textAlign = 'center'; x.textBaseline = 'middle'; x.strokeText(cur.k, 50, 53); x.fillText(cur.k, 50, 53);
        }
      });
      const usr = off(x => {
        x.strokeStyle = '#000'; x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round';
        for (const st of strokes) {
          if (!st.length) continue;
          x.beginPath(); x.moveTo(st[0][0] / 3, st[0][1] / 3);
          for (let i = 1; i < st.length; i++) x.lineTo(st[i][0] / 3, st[i][1] / 3);
          x.stroke();
        }
      });
      let uInRef = 0, uCnt = 0, rHit = 0, rCnt = 0;
      for (let i = 0; i < 10000; i++) {
        if (usr[i]) { uCnt++; if (refTol[i]) uInRef++; }
        if (refStrict[i]) { rCnt++; if (usr[i]) rHit++; }
      }
      const prec = uCnt ? uInRef / uCnt : 0; // nét vẽ có nằm trong chữ mẫu không
      const rec = rCnt ? Math.min(1, (rHit / rCnt) * 1.35) : 0; // đã tô đủ các phần của chữ mẫu chưa
      let f1 = (prec + rec) ? (2 * prec * rec) / (prec + rec) : 0;
      // Phạt nếu sai số nét quá nhiều
      let strokeNote = '';
      if (kvg && strokes.length !== kvg.paths.length) {
        const diff = Math.abs(strokes.length - kvg.paths.length);
        f1 *= Math.max(0.55, 1 - diff * 0.15);
        strokeNote = `<br><small class="muted">⚠️ Chữ này có <b>${kvg.paths.length} nét</b>, bạn vừa vẽ ${strokes.length} nét.</small>`;
      }
      const pct = Math.min(100, Math.round(100 * f1));
      const cls = pct >= 75 ? 'good' : pct >= 50 ? 'mid' : 'low';
      const msg = pct >= 75 ? 'Đẹp và đúng nét! 🎉' : pct >= 50 ? 'Gần đúng — sửa lại tỉ lệ nét một chút.' : 'Chưa đúng chữ mẫu — bấm ▶ Xem nét rồi viết lại nhé.';
      $('#wfb').innerHTML = `<span class="score ${cls}" style="font-size:1.5rem">${pct}%</span> <span class="muted">${msg}</span>${strokeNote}`;
      Store.log('write');
      Speech.speak(cur.k, JA, 0.85);
    };
    renderPad();
  }
  draw();
});

/* ---------- Quiz phản xạ mặt chữ ---------- */
route('ja/quiz', (v, p) => {
  setTitle('Quiz phản xạ mặt chữ', '#/ja');
  const SETS = [
    { id: 'hb', name: 'Hiragana', sc: 'h', g: 'basic' }, { id: 'kb', name: 'Katakana', sc: 'k', g: 'basic' },
    { id: 'hd', name: 'Hira âm đục', sc: 'h', g: 'dakuten' }, { id: 'kd', name: 'Kata âm đục', sc: 'k', g: 'dakuten' },
    { id: 'hy', name: 'Hira âm ghép', sc: 'h', g: 'yoon' }, { id: 'ky', name: 'Kata âm ghép', sc: 'k', g: 'yoon' },
    { id: 'loan', name: 'Từ mượn Katakana' }
  ];
  const MODES = [{ id: 'k2r', name: 'Nhìn chữ → âm' }, { id: 'r2k', name: 'Âm → chữ' }, { id: 'a2k', name: 'Nghe → chữ' }];
  const cfg = { set: SETS.some(s => s.id === p.set) ? p.set : 'hb', rows: null, mode: 'k2r', n: 20 };
  const miss = Store.data.stats.kanaMiss;
  let timer = null;
  onCleanup(() => clearTimeout(timer));

  const setOf = id => SETS.find(s => s.id === id);
  const rowsOf = id => { const s = setOf(id); return s.g ? D.kana[s.sc][s.g] : []; };
  function poolOf(allRows) {
    const s = setOf(cfg.set);
    if (s.id === 'loan') return D.kana.loan.map(x => ({ k: x.k, r: x.en, sub: x.r + ' · ' + x.vi }));
    return rowsOf(s.id).filter(r => allRows || !cfg.rows || cfg.rows.includes(r.id)).flatMap(r => r.cells.filter(Boolean)).map(c => ({ k: c.k, r: c.r }));
  }

  function setup() {
    const rows = rowsOf(cfg.set);
    if (!cfg.rows) cfg.rows = rows.map(r => r.id);
    const T = Store.settings.quizTime;
    v.innerHTML = `
      <label class="f">Bộ chữ</label>${chips(SETS, cfg.set, 'data-set')}
      ${rows.length ? `<label class="f">Hàng chữ <button class="btn sm ghost" id="allRows">Chọn tất cả</button></label>
        <div class="row">${rows.map(r => `<button class="chip ${cfg.rows.includes(r.id) ? 'on' : ''}" data-row="${r.id}">${esc(r.cells.find(Boolean).k)}</button>`).join('')}</div>` : ''}
      <label class="f">Kiểu câu hỏi</label>
      <div class="seg">${MODES.map(m => `<button data-mode="${m.id}" class="${cfg.mode === m.id ? 'on' : ''}">${m.name}</button>`).join('')}</div>
      <label class="f">Số câu</label>
      <div class="seg">${[10, 20, 30].map(n => `<button data-n="${n}" class="${cfg.n === n ? 'on' : ''}">${n} câu</button>`).join('')}</div>
      <label class="f">Thời gian mỗi câu</label>
      <div class="seg">${[0, 2, 3, 5].map(t => `<button data-t="${t}" class="${T === t ? 'on' : ''}">${t ? t + ' giây' : 'Không giới hạn'}</button>`).join('')}</div>
      <button class="btn primary block" id="start" style="margin-top:16px">🎯 Bắt đầu</button>`;
    $$('[data-set]', v).forEach(b => b.onclick = () => { cfg.set = b.dataset.set; cfg.rows = null; setup(); });
    $$('[data-row]', v).forEach(b => b.onclick = () => {
      const id = b.dataset.row;
      cfg.rows = cfg.rows.includes(id) ? cfg.rows.filter(x => x !== id) : [...cfg.rows, id];
      b.classList.toggle('on');
    });
    const ar = $('#allRows'); if (ar) ar.onclick = () => { cfg.rows = null; setup(); };
    $$('[data-mode]', v).forEach(b => b.onclick = () => { cfg.mode = b.dataset.mode; setup(); });
    $$('[data-n]', v).forEach(b => b.onclick = () => { cfg.n = +b.dataset.n; setup(); });
    $$('[data-t]', v).forEach(b => b.onclick = () => { Store.set('quizTime', +b.dataset.t); setup(); });
    $('#start').onclick = () => {
      const pool = poolOf();
      if (pool.length < 2) { toast('Hãy chọn ít nhất 1 hàng chữ'); return; }
      run(pool);
    };
  }

  function run(pool) {
    const optPool = poolOf(true);
    let seq = [];
    while (seq.length < cfg.n) seq.push(...shuffle(pool.concat(pool.filter(x => (miss[x.k] || 0) > 0))));
    seq = seq.slice(0, cfg.n);
    let qi = 0, ok = 0; const wrong = [];
    const T = Store.settings.quizTime;
    const disp = o => cfg.mode === 'k2r' ? o.r : o.k;

    function q() {
      if (qi >= seq.length) return end();
      const it = seq[qi];
      const uniq = [];
      for (const d of shuffle(optPool)) {
        if (d.k === it.k || d.r === it.r) continue;
        if (uniq.some(u => disp(u) === disp(d))) continue;
        uniq.push(d); if (uniq.length === 3) break;
      }
      const opts = shuffle([it, ...uniq]);
      const prompt = cfg.mode === 'k2r' ? `<div class="huge" style="margin:14px 0">${esc(it.k)}</div>`
        : cfg.mode === 'r2k' ? `<div class="huge" style="font-size:2.6rem;margin:14px 0">${esc(it.r)}</div>`
          : `<div style="margin:22px 0"><button class="btn primary" data-say="${esc(it.k)}" data-lang="${JA}" data-rate="0.85">🔊 Nghe lại</button></div>`;
      v.innerHTML = `<div class="card center">
          <div class="row between"><span class="pill">${qi + 1}/${seq.length}</span><span class="pill">✓ ${ok}</span></div>
          ${prompt}${T ? '<div class="timer"><div id="tb"></div></div>' : ''}
          <div class="qopts">${opts.map((o, i) => `<button class="qopt" data-i="${i}" style="${cfg.set === 'loan' && cfg.mode === 'k2r' ? 'font-size:1.05rem' : ''}">${esc(disp(o))}</button>`).join('')}</div>
          <div id="qfb" style="min-height:1.6em;margin-top:10px"></div></div>
        <button class="btn ghost block" id="quit">Dừng</button>`;
      if (cfg.mode === 'a2k') Speech.speak(it.k, JA, 0.85);
      let locked = false;
      const answer = i => {
        if (locked) return; locked = true; clearTimeout(timer);
        const right = i >= 0 && opts[i] === it;
        $$('.qopt', v).forEach((b, j) => { if (opts[j] === it) b.classList.add('ok'); else if (j === i) b.classList.add('bad'); });
        if (right) { ok++; miss[it.k] = Math.max(0, (miss[it.k] || 0) - 1); }
        else { wrong.push(it); miss[it.k] = (miss[it.k] || 0) + 1; }
        Store.save();
        $('#qfb').innerHTML = `<b>${esc(it.k)}</b> = <b class="romaji">${esc(it.r)}</b>${it.sub ? ' <small class="muted">· ' + esc(it.sub) + '</small>' : ''}${i < 0 ? ' <span class="tok-bad">(hết giờ)</span>' : ''}`;
        if (cfg.mode !== 'a2k') Speech.speak(it.k, JA, 1);
        timer = setTimeout(() => { qi++; q(); }, right ? 900 : 1900);
      };
      $$('.qopt', v).forEach(b => b.onclick = () => answer(+b.dataset.i));
      $('#quit').onclick = () => { clearTimeout(timer); end(); };
      if (T) {
        const tb = $('#tb');
        requestAnimationFrame(() => requestAnimationFrame(() => { tb.style.transition = `width ${T}s linear`; tb.style.width = '0%'; }));
        timer = setTimeout(() => answer(-1), T * 1000);
      }
    }
    function end() {
      Store.log('quiz');
      const done = Math.max(qi, 1), pct = Math.round(100 * ok / done);
      const uniqWrong = [...new Map(wrong.map(w => [w.k, w])).values()];
      v.innerHTML = `<div class="card center"><div class="score ${pct >= 85 ? 'good' : pct >= 60 ? 'mid' : 'low'}">${ok}/${done} · ${pct}%</div>
          <p class="muted">${pct >= 90 ? 'Phản xạ rất tốt! Thử giảm thời gian hoặc thêm hàng mới.' : 'Các chữ sai sẽ được ưu tiên xuất hiện nhiều hơn ở lượt sau.'}</p></div>
        ${uniqWrong.length ? `<div class="card"><b>Chữ cần ôn:</b><div class="row" style="margin-top:8px">${uniqWrong.map(w => `<button class="btn sm" data-say="${esc(w.k)}" data-lang="${JA}">${esc(w.k)} · ${esc(w.r)}</button>`).join('')}</div></div>` : ''}
        <div class="stack">
          <button class="btn primary block" id="again">🔁 Làm lại</button>
          ${uniqWrong.length ? '<button class="btn block" id="wrongOnly">🎯 Chỉ luyện chữ sai</button>' : ''}
          <button class="btn ghost block" id="back">Đổi cấu hình</button></div>`;
      $('#again').onclick = () => run(pool);
      const wo = $('#wrongOnly'); if (wo) wo.onclick = () => run(uniqWrong.length >= 2 ? uniqWrong : pool);
      $('#back').onclick = setup;
    }
    q();
  }
  setup();
});

/* ---------- Trường âm & âm ngắt ---------- */
const PAIR_KANJI = {
  'おばさん': ['叔母さん', '伯母さん'], 'おばあさん': ['お婆さん', 'おばあちゃん'], 'おじさん': ['叔父さん', '伯父さん'], 'おじいさん': ['お爺さん', 'おじいちゃん'],
  'ゆき': ['雪'], 'ゆうき': ['勇気'], 'ここ': ['此処'], 'こうこう': ['高校'], 'え': ['絵'], 'ええ': ['えー'],
  'しゅじん': ['主人'], 'しゅうじん': ['囚人'], 'いえ': ['家'], 'いいえ': [],
  'きて': ['来て'], 'きって': ['切手'], 'かこ': ['過去'], 'かっこ': ['括弧', 'かっこいい'], 'いた': ['居た'], 'いった': ['行った', '言った'],
  'さか': ['坂'], 'さっか': ['作家'], 'おと': ['音'], 'おっと': ['夫'], 'びよういん': ['美容院'], 'びょういん': ['病院'], 'きよう': ['器用'], 'きょう': ['今日']
};
route('ja/pairs', v => {
  setTitle('Trường âm & âm ngắt っ', '#/ja');
  const order = shuffle(D.ja.pairs);
  let i = 0, target = null, answered = false, ok = 0, total = 0;
  function draw() {
    const pr = order[i % order.length];
    if (!target) target = Math.random() < 0.5 ? 'a' : 'b';
    const word = pr[target];
    const opt = side => `<button class="qopt" data-side="${side}" style="font-size:1.2rem;padding:8px">
        <div class="jp" style="line-height:1.3">${esc(pr[side])}</div><div class="romaji">${esc(pr[side + 'r'])}</div><small class="muted">${esc(pr[side + 'v'])}</small></button>`;
    v.innerHTML = `<div class="card center">
        <div class="row between"><span class="pill">${esc(pr.type)}</span><span class="pill">✓ ${ok}/${total}</span></div>
        <p class="muted">Nghe và chọn từ bạn nghe được. Chú ý <b>độ dài âm</b> và <b>khoảng ngắt</b>.</p>
        <div class="row" style="justify-content:center">${sayBtn(word, JA, 1, '🔊 Nghe')}${sayBtn(word, JA, 0.6, '🐢 Chậm')}</div>
        <div class="qopts">${opt('a')}${opt('b')}</div>
        <div id="pfb" style="min-height:1.5em;margin-top:10px"></div></div>
      <div class="card"><b>🎙 Tự đọc thử</b><p class="muted" style="margin:.2rem 0">Chọn một từ ở trên rồi đọc — xem máy nghe ra từ nào.</p>
        ${micBlock('pmic')}<div id="pres"></div></div>
      <button class="btn primary block" id="next">Cặp tiếp theo ›</button>`;
    setTimeout(() => Speech.speak(word, JA, 1), 150);
    $$('[data-side]', v).forEach(b => b.onclick = () => {
      if (answered) { Speech.speak(pr[b.dataset.side], JA, 0.9); return; }
      answered = true; total++;
      const right = b.dataset.side === target; if (right) ok++;
      $$('[data-side]', v).forEach(x => x.classList.add(x.dataset.side === target ? 'ok' : (x === b ? 'bad' : 'x')));
      $('#pfb').innerHTML = (right ? '<b class="tok-ok">Chính xác! </b>' : '<b class="tok-bad">Chưa đúng. </b>') +
        `Đó là <b>${esc(word)}</b> (${esc(pr[target + 'r'])}). <small class="muted">Chạm vào từng từ để nghe so sánh.</small>`;
      Store.log('pairs');
    });
    $('#next').onclick = () => { i++; target = null; answered = false; draw(); };
    bindMic($('#pmic'), {
      lang: JA, interimEl: $('#pmic-i'),
      onResult: res => {
        const el = $('#pres');
        if (!res.text) { el.innerHTML = `<div class="muted">${res.errors.length ? '⚠️ ' + res.errors.map(esc).join('<br>') : 'Không nghe rõ, thử lại nhé.'}</div>`; return; }
        const norm = s => Speech.tokens(s, 'ja').join('');
        const h = norm(res.text);
        const matchSide = ['a', 'b'].find(s => [pr[s], ...(PAIR_KANJI[pr[s]] || [])].some(x => norm(x) === h));
        el.innerHTML = `<div class="card soft">Máy nghe được: <b>“${esc(res.text)}”</b><br>${matchSide
          ? `→ Khớp với <b>${esc(pr[matchSide])}</b> (${esc(pr[matchSide + 'v'])}) ✅`
          : '→ Chưa khớp chính xác từ nào. Đọc rõ độ dài âm / chỗ ngắt và thử lại.'}
          ${res.url ? `<div class="row" style="margin-top:6px"><button class="btn sm" data-play="${res.url}">▶ Giọng bạn</button></div>` : ''}</div>`;
      }
    });
  }
  draw();
});

/* ---------- Từ vựng N5 & Flashcard ---------- */
route('ja/vocab', (v, p) => {
  setTitle('Từ vựng N5 & Flashcard', '#/ja');
  let mode = p.m === 'list' ? 'list' : 'card';
  let topic = p.t || 'all', dir = 'ja2vi', query = '';
  let deck = [], idx = 0, flipped = false;
  let slideDir = '', justFlipped = false, lastSwipedAt = 0, drawCleanups = [];
  const flushDrawCleanups = () => { drawCleanups.splice(0).forEach(fn => { try { fn(); } catch (_) { } }); };
  onCleanup(flushDrawCleanups);
  const topics = [{ id: 'all', name: 'Tất cả' }, ...D.vocab.topics];
  const buildDeck = () => {
    const all = D.vocab.words;
    deck = shuffle(topic === 'all' ? all : all.filter(x => x.t === topic));
    idx = 0; flipped = false;
  };
  buildDeck();

  function draw() {
    flushDrawCleanups();
    const cardAnim = justFlipped ? ' fc-flip' : slideDir === 'next' ? ' fc-in-next' : slideDir === 'prev' ? ' fc-in-prev' : '';
    justFlipped = false; slideDir = '';
    const d = Store.settings.jaDisplay || 0;
    const MODES = ['Mới học', 'Quen chữ', 'Thử thách'];
    const meanHtml = x => `${x.en ? `<span class="pill">EN</span> ${esc(x.en)} · ` : ''}<span class="pill">VI</span> ${esc(x.vi)}`;
    if (mode === 'card') {
      const it = deck[idx];
      if (!it) { v.innerHTML = '<div class="card">Chưa có từ nào.</div>'; return; }
      const f = furi(it.f), k = 'jv:' + it.id;
      const front = dir === 'ja2vi'
        ? `<div class="jd-${d}"><div class="jp" style="font-size:2.2rem;line-height:1.8">${f.html}</div><div class="romaji">${esc(it.r)}</div></div>
           <div class="row" style="justify-content:center;margin-top:8px">${sayBtn(f.plain, JA, 0.9, '🔊 Nghe')}${sayBtn(f.plain, JA, 0.65, '🐢 Chậm')}</div>`
        : `<p class="muted" style="margin-bottom:4px">Nói bằng tiếng Nhật:</p><div class="big" style="font-size:1.35rem;margin:12px 0">${meanHtml(it)}</div>`;
      const back = dir === 'ja2vi'
        ? `<div class="card soft"><div class="big" style="font-size:1.15rem">${meanHtml(it)}</div></div>`
        : `<div class="card soft jd-${d}"><div class="jp" style="font-size:2rem;line-height:1.8">${f.html}</div><div class="romaji">${esc(it.r)}</div>
           <div class="row" style="justify-content:center;margin-top:6px">${sayBtn(f.plain, JA, 0.9, '🔊 Nghe')}${sayBtn(f.plain, JA, 0.65, '🐢 Chậm')}</div></div>`;

      v.innerHTML = `
        <div class="seg" style="margin-bottom:8px"><button data-m="card" class="on">🃏 Flashcard</button><button data-m="list">📋 Danh sách (${D.vocab.words.length})</button></div>
        ${chips(topics, topic, 'data-t')}
        <div class="row between" style="margin-bottom:6px">
          <div class="seg" style="flex:1"><button data-dir="ja2vi" class="${dir === 'ja2vi' ? 'on' : ''}">🇯🇵 → 🇻🇳</button><button data-dir="vi2ja" class="${dir === 'vi2ja' ? 'on' : ''}">🇻🇳 → 🇯🇵</button></div>
          <div class="seg" style="flex:1">${MODES.map((m, i) => `<button data-d="${i}" class="${d === i ? 'on' : ''}">${m}</button>`).join('')}</div>
        </div>
        <div class="card center flashcard${cardAnim}" id="fcard" style="min-height:220px;display:flex;flex-direction:column;justify-content:center">
          <div class="row between" style="margin-bottom:8px"><span class="pill">Thẻ ${idx + 1}/${deck.length}</span>${srsBtn(k)}</div>
          ${front}
          <div class="row" style="justify-content:center;margin-top:8px"><button class="btn sm" id="fcMic" aria-label="Đọc thử">🎙 Đọc thử</button></div>
          <div class="interim" id="fcMic-i"></div>
          <div id="fcMicRes"></div>
          ${flipped ? `<div class="fc-back" style="margin-top:12px">${back}</div>
            <p class="muted" style="margin:.6rem 0 .4rem"><small>Đánh giá để xếp lịch ôn tập (SRS):</small></p>
            <div class="grid2">
              <button class="btn bad" data-q="0">Quên · ${SRS.label(k, 0)}</button>
              <button class="btn" data-q="1">Khó · ${SRS.label(k, 1)}</button>
              <button class="btn primary" data-q="2">Được · ${SRS.label(k, 2)}</button>
              <button class="btn ok" data-q="3">Dễ · ${SRS.label(k, 3)}</button>
            </div>` : '<p class="muted" style="margin:16px 0 0"><small>👆 Chạm để lật · 👆 Vuốt trái/phải đổi thẻ</small></p>'}
        </div>
        <div class="row"><button class="btn" id="prev">‹ Trước</button><button class="btn ghost" id="shuf">🔀 Trộn</button><span class="spacer"></span><button class="btn" id="next">Bỏ qua ›</button></div>`;

      if (dir === 'ja2vi' && !flipped) Speech.speak(f.plain, JA, 0.9);
      const goPrev = () => { slideDir = 'prev'; idx = (idx - 1 + deck.length) % deck.length; flipped = false; draw(); };
      const goNext = () => { slideDir = 'next'; idx = (idx + 1) % deck.length; flipped = false; draw(); };
      const cardEl = $('#fcard');
      cardEl.onclick = e => {
        if (e.target.closest('button, a, rt') || Date.now() - lastSwipedAt < 300) return;
        flipped = !flipped; justFlipped = true; draw();
        if (flipped && dir === 'vi2ja') Speech.speak(f.plain, JA, 0.9);
      };
      bindSwipe(cardEl, { onLeft: goNext, onRight: goPrev, onCommit: () => { lastSwipedAt = Date.now(); } });
      bindMic($('#fcMic'), {
        lang: JA,
        interimEl: $('#fcMic-i'),
        onRegisterCleanup: fn => drawCleanups.push(fn),
        onResult: res => {
          const box = $('#fcMicRes');
          if (!box || !document.body.contains(box)) return;
          box.innerHTML = resultHtml(res, [f.plain, f.kana], JA, f.plain).html;
          if (res.text || res.url) Store.log('vocab');
        }
      });
      $('#prev').onclick = goPrev;
      $('#next').onclick = goNext;
      $('#shuf').onclick = () => { buildDeck(); draw(); };
      $$('[data-dir]', v).forEach(b => b.onclick = () => { dir = b.dataset.dir; flipped = false; draw(); });
      $$('[data-q]', v).forEach(b => b.onclick = () => {
        SRS.rate(k, +b.dataset.q); Store.log('vocab');
        slideDir = 'next'; idx = (idx + 1) % deck.length; flipped = false; draw();
      });
    } else {
      const q = query.trim().toLowerCase();
      const list = D.vocab.words.filter(x => (topic === 'all' || x.t === topic) && (!q || x.vi.toLowerCase().includes(q) || (x.en || '').toLowerCase().includes(q) || x.r.toLowerCase().includes(q) || x.f.includes(q)));
      v.innerHTML = `
        <div class="seg" style="margin-bottom:8px"><button data-m="card">🃏 Flashcard</button><button data-m="list" class="on">📋 Danh sách (${D.vocab.words.length})</button></div>
        ${chips(topics, topic, 'data-t')}
        <input type="search" id="vq" value="${esc(query)}" placeholder="Tìm từ (EN, VI, romaji, chữ Nhật)…" style="margin-bottom:8px">
        <div class="jd-${d}">${list.map(x => {
        const f = furi(x.f), k = 'jv:' + x.id;
        return `<div class="card">
            <div class="row between" style="align-items:flex-start;flex-wrap:nowrap">
              <div style="flex:1;min-width:0"><div class="jp" style="font-size:1.35rem;line-height:1.6">${f.html}</div><div class="romaji">${esc(x.r)}</div></div>
              <div class="row" style="flex:none;flex-wrap:nowrap">${sayBtn(f.plain, JA, 0.9, '🔊')}${srsBtn(k)}</div>
            </div>
            <div class="mean-grid"><span class="mean-col"><span class="pill">EN</span><span>${esc(x.en || '')}</span></span><span class="mean-col"><span class="pill">VI</span><span>${esc(x.vi)}</span></span></div>
          </div>`;
      }).join('') || '<div class="card">Không tìm thấy từ phù hợp.</div>'}</div>`;
      const vq = $('#vq');
      if (vq) { vq.oninput = e => { query = e.target.value; draw(); }; vq.focus(); vq.setSelectionRange(query.length, query.length); }
    }
    $$('[data-m]', v).forEach(b => b.onclick = () => { mode = b.dataset.m; draw(); });
    $$('[data-t]', v).forEach(b => b.onclick = () => { topic = b.dataset.t; buildDeck(); draw(); });
    $$('[data-d]', v).forEach(b => b.onclick = () => { Store.set('jaDisplay', +b.dataset.d); draw(); });
  }
  draw();
});

/* ---------- Mẫu câu sống còn ---------- */
route('ja/phrases', (v, p) => {
  setTitle('Mẫu câu sống còn', '#/ja');
  let topic = p.t || 'all';
  const MODES = ['Mới học', 'Quen chữ (tắt Romaji)', 'Thử thách'];
  function draw() {
    const d = Store.settings.jaDisplay || 0;
    const all = jaPhrases();
    const list = topic === 'all' ? all : all.filter(x => x.t === topic);
    v.innerHTML = `
      <div class="seg" style="margin-bottom:6px">${MODES.map((m, i) => `<button data-d="${i}" class="${d === i ? 'on' : ''}">${m}</button>`).join('')}</div>
      <p class="muted" style="margin:.2rem 0 .6rem"><small>${d === 0 ? 'Kanji + Furigana + Romaji. Sau ~2 tuần hãy chuyển sang “Quen chữ” để không bị tật đọc kiểu Latin.' : d === 1 ? 'Chỉ Kanji + Furigana — đọc bằng mặt chữ Kana.' : 'Chỉ Kanji + Kana. Chạm vào chữ Kanji nào mới hiện cách đọc chữ đó.'}</small></p>
      ${chips(jaTopics(), topic, 'data-t')}
      <div class="jd-${d}">${list.map(x => {
      const f = furi(x.f), k = 'ja:' + x.id;
      return `<div class="card">
          <div class="jp">${f.html}</div><div class="romaji">${esc(x.r)}</div>
          <div>🇻🇳 ${esc(x.vi)}</div>${x.n ? `<small class="muted">💡 ${esc(x.n)}</small>` : ''}
          <div class="row" style="margin-top:8px">${sayBtn(f.plain, JA, 1, '▶')}${sayBtn(f.plain, JA, 0.7, '🐢')}
            <button class="mic sm" data-mic="${esc(x.id)}" aria-label="Micro">🎙</button>${srsBtn(k)}</div>
          <div class="interim" id="i-${esc(x.id)}"></div><div id="r-${esc(x.id)}"></div></div>`;
    }).join('') || '<div class="card">Chưa có câu nào.</div>'}</div>`;
    $$('[data-d]', v).forEach(b => b.onclick = () => { Store.set('jaDisplay', +b.dataset.d); draw(); });
    $$('[data-t]', v).forEach(b => b.onclick = () => { topic = b.dataset.t; draw(); });
    $$('[data-mic]', v).forEach(btn => {
      const x = list.find(y => y.id === btn.dataset.mic); const f = furi(x.f);
      bindMic(btn, {
        lang: JA, interimEl: document.getElementById('i-' + x.id),
        onResult: res => {
          document.getElementById('r-' + x.id).innerHTML = resultHtml(res, [f.plain, f.kana], JA, f.plain).html;
          Store.log('ja');
          if (res.url) Speech.compare(f.plain, JA, res.url);
        }
      });
    });
  }
  draw();
});

/* =========================================================
   SỔ TAY TỪ VỰNG CỦA TÔI (ANH & NHẬT — DÁN NHIỀU DÒNG + US IPA + FLASHCARD)
   ========================================================= */
async function fetchUsIpa(rawWord) {
  // Lấy từ chính (bỏ "to ", lấy vế trước "/" nếu có nhiều từ)
  const w = String(rawWord).split('/')[0].replace(/^to\s+/i, '').trim().toLowerCase();
  if (!w || /\s/.test(w)) return '';
  try {
    const res = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(w));
    if (!res.ok) return '';
    const arr = await res.json();
    const entry = arr && arr[0]; if (!entry) return '';
    const phs = entry.phonetics || [];
    // Ưu tiên phiên âm có audio -us.mp3, sau đó tới phonetic bất kỳ có text
    const us = phs.find(p => p.text && /-us\.mp3/i.test(p.audio || '')) || phs.find(p => p.text);
    return (us && us.text) || entry.phonetic || '';
  } catch (_) { return ''; }
}
async function fillMissingIpa(items, onDone) {
  let changed = false;
  for (const it of items) {
    if (it.lang !== 'en' || it.ipa) continue;
    const ipa = await fetchUsIpa(it.word);
    if (ipa) { it.ipa = ipa; changed = true; }
  }
  if (changed) { Store.save(); onDone && onDone(); }
}

const ARPABET_IPA = {
  AA: 'ɑ', AE: 'æ', AH: 'ʌ', AH0: 'ə', AO: 'ɔ', AW: 'aʊ', AY: 'aɪ',
  EH: 'ɛ', ER: 'ɝ', ER0: 'ɚ', EY: 'eɪ', IH: 'ɪ', IY: 'i', OW: 'oʊ', OY: 'ɔɪ', UH: 'ʊ', UW: 'u',
  B: 'b', CH: 'tʃ', D: 'd', DH: 'ð', F: 'f', G: 'ɡ', HH: 'h', JH: 'dʒ',
  K: 'k', L: 'l', M: 'm', N: 'n', NG: 'ŋ', P: 'p', R: 'r', S: 's',
  SH: 'ʃ', T: 't', TH: 'θ', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ'
};
function arpabetToIpa(pron) {
  const toks = String(pron || '').trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return '';
  let out = '';
  for (const tok of toks) {
    const m = tok.match(/^([A-Z]+)([012])?$/);
    if (!m) continue;
    const [, base, stress] = m;
    const sym = (stress === '0' && ARPABET_IPA[base + '0']) || ARPABET_IPA[base];
    if (!sym) continue;
    if (stress === '1') out += 'ˈ';
    else if (stress === '2') out += 'ˌ';
    out += sym;
  }
  return out ? `/${out}/` : '';
}
async function lookupIpa(item) {
  if (!item || !item.word) return '';
  const lang = item.lang === 'ja' ? 'ja' : 'en';
  if (lang === 'en') {
    const clean = String(item.word).split('/')[0].replace(/^to\s+/i, '').trim();
    if (!clean) return '';
    const single = !/\s/.test(clean);
    if (single) {
      const us = await fetchUsIpa(clean);
      if (us) return us;
    }
    if (!navigator.onLine) return '';
    if (single) {
      try {
        const res = await fetch('https://api.datamuse.com/words?sp=' + encodeURIComponent(clean.toLowerCase()) + '&md=r&max=1');
        if (res.ok) {
          const arr = await res.json();
          const hit = arr && arr[0];
          if (hit && String(hit.word || '').toLowerCase() === clean.toLowerCase()) {
            const pTag = (hit.tags || []).find(t => t.startsWith('pron:'));
            if (pTag) {
              const ipa = arpabetToIpa(pTag.slice(5));
              if (ipa) return ipa;
            }
          }
        }
      } catch (_) { }
    }
    if (typeof AI !== 'undefined' && AI.ready()) {
      try {
        const res = await AI.chatJSON([{ role: 'user', content: `Give the US English IPA transcription for "${clean}". Respond ONLY with JSON: {"ipa":"/US IPA/"}` }]);
        const ipa = String((res && res.ipa) || '').trim();
        if (ipa) return ipa;
      } catch (_) { }
    }
    return '';
  }
  if (navigator.onLine && typeof AI !== 'undefined' && AI.ready()) {
    try {
      const res = await AI.chatJSON([{ role: 'user', content: `Give the reading (hiragana / romaji or IPA) for Japanese "${String(item.word).trim()}". Respond ONLY with JSON: {"ipa":"<reading>"}` }]);
      const ipa = String((res && res.ipa) || '').trim();
      if (ipa) return ipa;
    } catch (_) { }
  }
  return '';
}

route('my-vocab', (v, p) => {
  setTitle('📓 Sổ tay từ của tôi', '#/');
  let mode = p.m || ((Store.data.myVocab || []).length ? 'list' : 'add');
  let filter = 'all', tagFilter = 'all', dir = 'src2vi', query = '', addLang = 'en', addTag = '';
  let deck = [], idx = 0, flipped = false;
  let slideDir = '', justFlipped = false, lastSwipedAt = 0, drawCleanups = [];
  const flushDrawCleanups = () => { drawCleanups.splice(0).forEach(fn => { try { fn(); } catch (_) { } }); };
  const allWords = () => Store.data.myVocab || (Store.data.myVocab = []);
  const availableTags = () => {
    const seen = new Set();
    for (const x of allWords()) {
      if (filter !== 'all' && x.lang !== filter) continue;
      const t = (x.tag || '').trim();
      if (t) seen.add(t);
    }
    return [...seen];
  };
  const syncTagFilter = () => {
    const tags = availableTags();
    if (tagFilter !== 'all' && !tags.includes(tagFilter)) tagFilter = 'all';
    return tags;
  };
  const matchesFilter = x =>
    (filter === 'all' || x.lang === filter) &&
    (tagFilter === 'all' || (x.tag || '').trim() === tagFilter);
  const buildDeck = () => {
    syncTagFilter();
    deck = shuffle(allWords().filter(matchesFilter));
    idx = 0; flipped = false;
  };
  buildDeck();
  onCleanup(() => { flushDrawCleanups(); const m = $('#mvEditModal'); if (m) m.remove(); });

  function openEditModal(it) {
    const old = $('#mvEditModal'); if (old) old.remove();
    const modal = document.createElement('div');
    modal.id = 'mvEditModal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `<div class="modal card" role="dialog" aria-modal="true" aria-labelledby="edTitle">
      <h3 id="edTitle">✏️ Sửa từ vựng</h3>
      <label class="f" for="edLang">Ngôn ngữ</label>
      <select id="edLang">
        <option value="en" ${it.lang === 'en' ? 'selected' : ''}>🇬🇧 Tiếng Anh</option>
        <option value="ja" ${it.lang === 'ja' ? 'selected' : ''}>🇯🇵 Tiếng Nhật</option>
      </select>
      <label class="f" for="edWord">Từ vựng</label>
      <input type="text" id="edWord" value="${esc(it.word)}" required>
      <label class="f" for="edIpa">Phiên âm / IPA</label>
      <div class="row">
        <input type="text" id="edIpa" value="${esc(it.ipa || '')}" placeholder="/.../">
        <button type="button" class="btn sm" id="edFetchIpa">🔤 Tra IPA</button>
      </div>
      <label class="f" for="edVi">Nghĩa tiếng Việt</label>
      <input type="text" id="edVi" value="${esc(it.vi)}" required>
      <label class="f" for="edTag">Nhóm / Tag</label>
      <input type="text" id="edTag" value="${esc(it.tag || '')}" placeholder="VD: Đọc sách, Công việc...">
      <div class="row" style="margin-top:14px;justify-content:flex-end">
        <button type="button" class="btn" id="edCancel">Hủy</button>
        <button type="button" class="btn primary" id="edSave">💾 Lưu</button>
      </div>
    </div>`;
    v.appendChild(modal);
    const close = () => modal.remove();
    modal.onclick = e => { if (e.target === modal) close(); };
    $('#edCancel', modal).onclick = close;
    const fetchBtn = $('#edFetchIpa', modal);
    fetchBtn.onclick = async () => {
      const word = $('#edWord', modal).value.trim();
      if (!word) return toast('Vui lòng nhập từ trước');
      const lang = $('#edLang', modal).value === 'ja' ? 'ja' : 'en';
      const orig = fetchBtn.textContent;
      fetchBtn.disabled = true; fetchBtn.textContent = '⏳ Đang tra…';
      const ipa = await lookupIpa({ lang, word });
      if (!document.body.contains(modal)) return;
      fetchBtn.disabled = false; fetchBtn.textContent = orig;
      if (ipa) { $('#edIpa', modal).value = ipa; toast('✅ Đã tra IPA: ' + ipa); }
      else toast(navigator.onLine ? 'Không tìm thấy IPA — hãy nhập tay' : 'Đang offline — cần mạng để tra IPA hoặc nhập tay');
    };
    $('#edSave', modal).onclick = () => {
      const word = $('#edWord', modal).value.trim();
      const vi = $('#edVi', modal).value.trim();
      if (!word || !vi) return toast('Vui lòng nhập từ và nghĩa');
      it.lang = $('#edLang', modal).value === 'ja' ? 'ja' : 'en';
      it.word = word;
      it.ipa = $('#edIpa', modal).value.trim();
      it.vi = vi;
      it.tag = $('#edTag', modal).value.trim();
      Store.save();
      buildDeck();
      close();
      draw();
      toast('✅ Đã cập nhật từ');
    };
  }

  function draw() {
    flushDrawCleanups();
    const cardAnim = justFlipped ? ' fc-flip' : slideDir === 'next' ? ' fc-in-next' : slideDir === 'prev' ? ' fc-in-prev' : '';
    justFlipped = false; slideDir = '';
    const keepFocus = document.activeElement && document.activeElement.id === 'mvq';
    const words = allWords();
    const tags = syncTagFilter();
    const tagBar = tags.length ? chips([{ id: 'all', name: 'Tất cả' }, ...tags.map(t => ({ id: t, name: t }))], tagFilter, 'data-mvtag') : '';
    const tabs = `<div class="seg" style="margin-bottom:8px">
      <button data-m="list" class="${mode === 'list' ? 'on' : ''}">📋 Danh sách (${words.length})</button>
      <button data-m="card" class="${mode === 'card' ? 'on' : ''}">🃏 Flashcard</button>
      <button data-m="add" class="${mode === 'add' ? 'on' : ''}">➕ Thêm từ</button>
    </div>`;

    if (mode === 'add') {
      v.innerHTML = `${tabs}
        <div class="card">
          <label class="f" style="margin-top:0">Ngôn ngữ</label>
          <div class="seg"><button data-al="en" class="${addLang === 'en' ? 'on' : ''}">🇬🇧 Tiếng Anh</button><button data-al="ja" class="${addLang === 'ja' ? 'on' : ''}">🇯🇵 Tiếng Nhật</button></div>
          <label class="f">Nhóm / Chủ đề (tùy chọn)</label>
          <input type="text" id="mvTag" value="${esc(addTag)}" placeholder="VD: Đọc sách, Công việc, N5...">
          <label class="f">Dán danh sách từ (mỗi dòng 1 từ, dạng <code>từ: nghĩa</code>)</label>
          <textarea id="mvBulk" rows="8" placeholder="demise: sự qua đời&#10;coffin: quan tài&#10;widow: góa phụ&#10;condolence: lời chia buồn"></textarea>
          <button class="btn primary block" id="mvSave" style="margin-top:10px">💾 Lưu vào Sổ tay</button>
          <p class="muted" style="margin-top:6px"><small>Hỗ trợ tách bằng dấu <b>:</b> hoặc <b>-</b> hoặc <b>=</b>. Dữ liệu tự đồng bộ cùng GitHub Gist.</small></p>
        </div>`;
      $$('[data-al]', v).forEach(b => b.onclick = () => { addLang = b.dataset.al; draw(); });
      $('#mvTag').oninput = e => { addTag = e.target.value; };
      $('#mvSave').onclick = () => {
        const lines = $('#mvBulk').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        if (!lines.length) return toast('Hãy dán ít nhất 1 dòng từ vựng');
        const tag = $('#mvTag').value.trim();
        let added = 0; const newly = [];
        const now = Date.now();
        for (let i = 0; i < lines.length; i++) {
          const m = lines[i].match(/^(.+?)\s*(?::|：| - | = |\t)\s*(.+)$/);
          if (!m) continue;
          let word = m[1].trim(), ipa = '';
          const im = word.match(/^(.*?)\s*(\/[^/]+\/)$/);
          if (im) { word = im[1].trim(); ipa = im[2].trim(); }
          const vi = m[2].trim();
          if (!word || !vi) continue;
          const item = { id: 'm' + (now + i).toString(36), lang: addLang, word, ipa, vi, tag };
          words.unshift(item); newly.push(item); added++;
        }
        if (!added) return toast('Không tách được dòng nào — dùng dạng "từ: nghĩa" nhé');
        Store.save(); toast(`✅ Đã thêm ${added} từ${addLang === 'en' ? ' (đang tự tra IPA US…)' : ''}`);
        mode = 'list'; buildDeck(); draw();
        if (addLang === 'en') fillMissingIpa(newly, () => { if (parseHash().path === 'my-vocab') draw(); });
      };
    } else if (mode === 'card') {
      if (!deck.length) {
        v.innerHTML = `${tabs}
          <div class="row between" style="margin-bottom:6px">
            <div class="seg" style="flex:1"><button data-f="all" class="${filter === 'all' ? 'on' : ''}">Tất cả</button><button data-f="en" class="${filter === 'en' ? 'on' : ''}">EN</button><button data-f="ja" class="${filter === 'ja' ? 'on' : ''}">JA</button></div>
            <div class="seg" style="flex:1"><button data-dir="src2vi" class="${dir === 'src2vi' ? 'on' : ''}">Từ → VI</button><button data-dir="vi2src" class="${dir === 'vi2src' ? 'on' : ''}">VI → Từ</button></div>
          </div>
          ${tagBar}
          <div class="card center"><p class="muted">Chưa có từ nào trong nhóm này.</p><button class="btn primary" data-m="add">➕ Thêm từ ngay</button></div>`;
      } else {
        const it = deck[idx % deck.length], L = it.lang === 'ja' ? JA : EN(), k = 'mv:' + it.id;
        const front = dir === 'src2vi'
          ? `<div class="${it.lang === 'ja' ? 'jp' : 'big'}" style="font-size:1.7rem;margin:8px 0 2px">${esc(it.word)}</div>
             ${it.ipa ? `<div class="romaji" style="margin-bottom:8px">${esc(it.ipa)}</div>` : ''}
             <div class="row" style="justify-content:center">${sayBtn(it.word, L, 1, '🔊 Nghe')}${sayBtn(it.word, L, 0.75, '🐢 Chậm')}</div>`
          : `<p class="muted" style="margin-bottom:4px">Nói bằng ${it.lang === 'ja' ? 'tiếng Nhật' : 'tiếng Anh'}:</p><div class="big" style="font-size:1.4rem;margin:12px 0">🇻🇳 ${esc(it.vi)}</div>`;
        const back = dir === 'src2vi'
          ? `<div class="card soft"><div class="big" style="font-size:1.2rem">🇻🇳 ${esc(it.vi)}</div></div>`
          : `<div class="card soft"><div class="${it.lang === 'ja' ? 'jp' : 'big'}" style="font-size:1.5rem">${esc(it.word)}</div>
             ${it.ipa ? `<div class="romaji">${esc(it.ipa)}</div>` : ''}
             <div class="row" style="justify-content:center;margin-top:6px">${sayBtn(it.word, L, 1, '🔊 Nghe')}${sayBtn(it.word, L, 0.75, '🐢 Chậm')}</div></div>`;
        v.innerHTML = `${tabs}
          <div class="row between" style="margin-bottom:6px">
            <div class="seg" style="flex:1"><button data-f="all" class="${filter === 'all' ? 'on' : ''}">Tất cả</button><button data-f="en" class="${filter === 'en' ? 'on' : ''}">EN</button><button data-f="ja" class="${filter === 'ja' ? 'on' : ''}">JA</button></div>
            <div class="seg" style="flex:1"><button data-dir="src2vi" class="${dir === 'src2vi' ? 'on' : ''}">Từ → VI</button><button data-dir="vi2src" class="${dir === 'vi2src' ? 'on' : ''}">VI → Từ</button></div>
          </div>
          ${tagBar}
          <div class="card center flashcard${cardAnim}" id="mvCard" style="min-height:210px;display:flex;flex-direction:column;justify-content:center">
            <div class="row between" style="margin-bottom:8px"><span class="pill">Thẻ ${(idx % deck.length) + 1}/${deck.length}${it.tag ? ' · ' + esc(it.tag) : ''}</span>${srsBtn(k)}</div>
            ${front}
            <div class="row" style="justify-content:center;margin-top:8px"><button class="btn sm" id="fcMic" aria-label="Đọc thử">🎙 Đọc thử</button></div>
            <div class="interim" id="fcMic-i"></div>
            <div id="fcMicRes"></div>
            ${flipped ? `<div class="fc-back" style="margin-top:12px">${back}</div>
              <div class="grid2" style="margin-top:10px">
                <button class="btn bad" data-q="0">Quên · ${SRS.label(k, 0)}</button>
                <button class="btn" data-q="1">Khó · ${SRS.label(k, 1)}</button>
                <button class="btn primary" data-q="2">Được · ${SRS.label(k, 2)}</button>
                <button class="btn ok" data-q="3">Dễ · ${SRS.label(k, 3)}</button>
              </div>` : '<p class="muted" style="margin:16px 0 0"><small>👆 Chạm để lật · 👆 Vuốt trái/phải đổi thẻ</small></p>'}
          </div>
          <div class="row"><button class="btn" id="prev">‹ Trước</button><button class="btn ghost" id="shuf">🔀 Trộn</button><span class="spacer"></span><button class="btn" id="next">Bỏ qua ›</button></div>`;
        if (dir === 'src2vi' && !flipped) Speech.speak(it.word, L, 1);
        const goPrev = () => { slideDir = 'prev'; idx = (idx - 1 + deck.length) % deck.length; flipped = false; draw(); };
        const goNext = () => { slideDir = 'next'; idx = (idx + 1) % deck.length; flipped = false; draw(); };
        const mvCardEl = $('#mvCard');
        mvCardEl.onclick = e => {
          if (e.target.closest('button, a, rt') || Date.now() - lastSwipedAt < 300) return;
          flipped = !flipped; justFlipped = true; draw();
          if (flipped && dir === 'vi2src') Speech.speak(it.word, L, 1);
        };
        bindSwipe(mvCardEl, { onLeft: goNext, onRight: goPrev, onCommit: () => { lastSwipedAt = Date.now(); } });
        bindMic($('#fcMic'), {
          lang: L,
          interimEl: $('#fcMic-i'),
          onRegisterCleanup: fn => drawCleanups.push(fn),
          onResult: res => {
            const box = $('#fcMicRes');
            if (!box || !document.body.contains(box)) return;
            box.innerHTML = resultHtml(res, [it.word], L, it.word).html;
            if (res.text || res.url) Store.log('vocab');
          }
        });
        $('#prev').onclick = goPrev;
        $('#next').onclick = goNext;
        $('#shuf').onclick = () => { buildDeck(); draw(); };
        $$('[data-q]', v).forEach(b => b.onclick = () => { SRS.rate(k, +b.dataset.q); Store.log('vocab'); slideDir = 'next'; idx = (idx + 1) % deck.length; flipped = false; draw(); });
      }
      $$('[data-dir]', v).forEach(b => b.onclick = () => { dir = b.dataset.dir; flipped = false; draw(); });
    } else {
      const q = query.trim().toLowerCase();
      const list = words.filter(x => matchesFilter(x) && (!q || x.word.toLowerCase().includes(q) || x.vi.toLowerCase().includes(q) || (x.tag || '').toLowerCase().includes(q) || (x.ipa || '').toLowerCase().includes(q)));
      v.innerHTML = `${tabs}
        <div class="seg" style="margin-bottom:8px"><button data-f="all" class="${filter === 'all' ? 'on' : ''}">Tất cả</button><button data-f="en" class="${filter === 'en' ? 'on' : ''}">🇬🇧 Tiếng Anh</button><button data-f="ja" class="${filter === 'ja' ? 'on' : ''}">🇯🇵 Tiếng Nhật</button></div>
        ${tagBar}
        <input type="search" id="mvq" value="${esc(query)}" placeholder="Tìm từ trong sổ tay…" style="margin-bottom:8px">
        ${list.map(x => {
        const L = x.lang === 'ja' ? JA : EN(), k = 'mv:' + x.id;
        return `<div class="card">
            <div class="row between" style="align-items:flex-start;flex-wrap:nowrap">
              <div style="flex:1 1 auto;min-width:0;overflow-wrap:anywhere">
                <div class="${x.lang === 'ja' ? 'jp' : 'en-text'}" style="font-size:1.15rem">${esc(x.word)}</div>
                ${x.ipa ? `<div class="romaji" style="font-size:.9rem">${esc(x.ipa)}</div>` : ''}
                ${x.tag ? `<span class="pill" style="margin-top:2px">${esc(x.tag)}</span>` : ''}
              </div>
              <div class="row" style="flex:none;flex-wrap:nowrap">${sayBtn(x.word, L, 1, '🔊')}${srsBtn(k)}</div>
            </div>
            <div style="margin-top:6px;padding-top:6px;border-top:1px dashed var(--line);overflow-wrap:anywhere">🇻🇳 ${esc(x.vi)}</div>
            <div class="mv-actions">
              ${!(x.ipa || '').trim() ? `<button class="btn sm" data-ipa="${esc(x.id)}">🔤 Tra IPA</button>` : ''}
              <button class="btn sm" data-edit="${esc(x.id)}">✏️ Sửa</button>
              <button class="btn sm ghost" data-del="${esc(x.id)}" aria-label="Xóa">🗑</button>
            </div>
          </div>`;
      }).join('') || '<div class="card center"><p class="muted">Chưa có từ nào. Bấm <b>➕ Thêm từ</b> để dán danh sách của bạn!</p></div>'}`;
      const mvq = $('#mvq');
      if (mvq) {
        mvq.oninput = e => { query = e.target.value; draw(); };
        if (keepFocus) { mvq.focus(); mvq.setSelectionRange(query.length, query.length); }
      }
      $$('[data-ipa]', v).forEach(b => b.onclick = async () => {
        const it = words.find(x => x.id === b.dataset.ipa);
        if (!it) return;
        const orig = b.textContent;
        b.disabled = true; b.textContent = '⏳ Đang tra…';
        const ipa = await lookupIpa(it);
        if (!document.body.contains(b)) return;
        if (ipa) {
          it.ipa = ipa;
          Store.save();
          buildDeck();
          draw();
          toast('✅ Đã cập nhật IPA: ' + ipa);
        } else {
          b.disabled = false; b.textContent = orig;
          toast(navigator.onLine ? 'Không tìm thấy IPA — hãy dùng ✏️ Sửa để nhập tay' : 'Đang offline — cần mạng để tra IPA hoặc dùng ✏️ Sửa');
        }
      });
      $$('[data-edit]', v).forEach(b => b.onclick = () => {
        const it = words.find(x => x.id === b.dataset.edit);
        if (it) openEditModal(it);
      });
      $$('[data-del]', v).forEach(b => b.onclick = () => {
        const id = b.dataset.del;
        Store.data.myVocab = words.filter(x => x.id !== id);
        SRS.remove('mv:' + id); Store.save(); buildDeck(); draw();
      });
    }
    $$('[data-m]', v).forEach(b => b.onclick = () => { mode = b.dataset.m; if (mode === 'card') buildDeck(); draw(); });
    $$('[data-f]', v).forEach(b => b.onclick = () => { filter = b.dataset.f; buildDeck(); draw(); });
    $$('[data-mvtag]', v).forEach(b => b.onclick = () => { tagFilter = b.dataset.mvtag; buildDeck(); draw(); });
  }
  draw();
});

/* =========================================================
   NGHE THỤ ĐỘNG (AUTO-PLAY PLAYLIST — ANH & NHẬT)
   ========================================================= */
route('listen-auto', v => {
  setTitle('🎧 Nghe thụ động', '#/');
  const SOURCES = [
    { id: 'enS', name: '🇬🇧 Anh · Shadowing' },
    { id: 'enL', name: '🇬🇧 Anh · Nối âm' },
    { id: 'enR', name: '🇬🇧 Anh · Phản xạ' },
    { id: 'jaP', name: '🇯🇵 Nhật · Mẫu câu' },
    { id: 'jaV', name: '🇯🇵 Nhật · Từ vựng N5' },
    { id: 'mv', name: '📓 Sổ tay của tôi' },
    { id: 'srs', name: '🧠 Thẻ đang ôn (SRS)' }
  ];
  let src = 'enS', playing = false, idx = 0, list = [];
  let readVi = true, slowFirst = true, pauseSec = 2, doShuffle = false, bgAudio = false;
  let runId = 0, wakeLock = null, silentEl = null;

  // Tạo file WAV im lặng 1 giây (44 bytes header + 8000 bytes 0) để giữ phiên âm thanh nền trên Android
  function getSilentAudio() {
    if (silentEl) return silentEl;
    const len = 8000, buf = new ArrayBuffer(44 + len), dv = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + len, true); w(8, 'WAVEfmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
    w(36, 'data'); dv.setUint32(40, len, true);
    new Uint8Array(buf, 44).fill(128);
    silentEl = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })));
    silentEl.loop = true; silentEl.volume = 0.01;
    return silentEl;
  }
  function startBg(it) {
    if (!bgAudio) return;
    try { getSilentAudio().play().catch(() => { }); } catch (_) { }
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({ title: it ? it.text : 'Kiki', artist: 'Kiki · Nghe thụ động' });
        navigator.mediaSession.playbackState = 'playing';
        navigator.mediaSession.setActionHandler('pause', () => { stopPlay(); updateCard(list[idx]); updateControls(); });
        navigator.mediaSession.setActionHandler('play', () => { if (!playing && list.length) { playing = true; runId++; updateControls(); loop(runId); } });
        navigator.mediaSession.setActionHandler('nexttrack', () => { $('#apNext') && $('#apNext').click(); });
        navigator.mediaSession.setActionHandler('previoustrack', () => { $('#apPrev') && $('#apPrev').click(); });
      } catch (_) { }
    }
  }
  function stopBg() {
    if (silentEl) { try { silentEl.pause(); } catch (_) { } }
    if ('mediaSession' in navigator) { try { navigator.mediaSession.playbackState = 'paused'; } catch (_) { } }
  }

  function buildList() {
    let raw = [];
    if (src === 'enS') raw = enItems('shadow').map(x => ({ lang: EN(), text: x.text, vi: x.vi }));
    else if (src === 'enL') raw = enItems('listen').map(x => ({ lang: EN(), text: x.text, vi: x.vi, sub: x.said }));
    else if (src === 'enR') raw = enItems('reflex').map(x => ({ lang: EN(), text: x.casual, vi: x.vi, sub: x.formal }));
    else if (src === 'jaP') raw = jaPhrases().map(x => { const f = furi(x.f); return { lang: JA, text: f.plain, html: f.html, sub: x.r, vi: x.vi }; });
    else if (src === 'jaV') raw = D.vocab.words.map(x => { const f = furi(x.f); return { lang: JA, text: f.plain, html: f.html, sub: x.r, vi: x.vi }; });
    else if (src === 'mv') raw = (Store.data.myVocab || []).map(x => ({ lang: x.lang === 'ja' ? JA : EN(), text: x.word, sub: [x.ipa, x.tag].filter(Boolean).join(' · '), vi: x.vi }));
    else if (src === 'srs') {
      raw = Object.keys(Store.data.srs).map(k => {
        const type = k.split(':')[0], it = findItem(k); if (!it) return null;
        if (type === 'enR') return { lang: EN(), text: it.casual, vi: it.vi };
        if (type === 'enL' || type === 'enS') return { lang: EN(), text: it.text, vi: it.vi };
        if (type === 'mv') return { lang: it.lang === 'ja' ? JA : EN(), text: it.word, sub: it.ipa || '', vi: it.vi };
        const f = furi(it.f); return { lang: JA, text: f.plain, html: f.html, sub: it.r, vi: it.vi };
      }).filter(Boolean);
    }
    list = doShuffle ? shuffle(raw) : raw;
    idx = 0;
  }
  buildList();

  async function reqWake() {
    try { if ('wakeLock' in navigator && !wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch (_) { }
  }
  function relWake() {
    if (wakeLock) { try { wakeLock.release(); } catch (_) { } wakeLock = null; }
  }
  function stopPlay() { playing = false; runId++; Speech.stopAll(); relWake(); stopBg(); }
  onCleanup(() => { stopPlay(); const ov = $('#blackOv'); if (ov) ov.remove(); });

  async function loop(myRun) {
    await reqWake();
    while (playing && myRun === runId && list.length) {
      const it = list[idx % list.length];
      updateCard(it);
      startBg(it);
      if (readVi && it.vi) {
        await Speech.speak(it.vi, 'vi-VN', 1.05);
        if (!playing || myRun !== runId) break;
        await sleep(350);
      }
      if (slowFirst) {
        await Speech.speak(it.text, it.lang, 0.75);
        if (!playing || myRun !== runId) break;
        await sleep(500);
      }
      await Speech.speak(it.text, it.lang, 1);
      if (!playing || myRun !== runId) break;
      await sleep(pauseSec * 1000);
      if (!playing || myRun !== runId) break;
      idx = (idx + 1) % list.length;
    }
    if (myRun === runId) { relWake(); updateControls(); }
  }

  function updateCard(it) {
    const box = $('#apCard'); if (!box) return;
    if (!it) { box.innerHTML = '<div class="muted">Danh sách trống (hãy thêm thẻ vào Ôn tập hoặc chọn nguồn khác).</div>'; return; }
    const isJa = it.lang === JA;
    box.innerHTML = `<div class="row between" style="margin-bottom:8px"><span class="pill">${idx + 1}/${list.length}</span><span class="pill">${playing ? '🔊 Đang phát' : '⏸ Tạm dừng'}</span></div>
      <div class="${isJa ? 'jp jd-' + (Store.settings.jaDisplay || 0) : 'en-text'}" style="margin:8px 0">${isJa && it.html ? it.html : esc(it.text)}</div>
      ${it.sub ? `<div class="muted" style="font-size:.9rem">${esc(it.sub)}</div>` : ''}
      <p class="vi" style="margin-top:8px">🇻🇳 ${esc(it.vi || '')}</p>`;
  }
  function updateControls() {
    const pb = $('#apPlay');
    if (pb) { pb.textContent = playing ? '⏸ Tạm dừng' : '▶ Bắt đầu nghe'; pb.classList.toggle('primary', !playing); pb.classList.toggle('bad', playing); }
  }

  function draw() {
    v.innerHTML = `
      ${chips(SOURCES, src, 'data-src')}
      <div class="card center" id="apCard" style="min-height:170px"></div>
      <div class="row" style="margin:10px 0">
        <button class="btn" id="apPrev">‹ Trước</button>
        <button class="btn ${playing ? 'bad' : 'primary'}" id="apPlay" style="flex:1">${playing ? '⏸ Tạm dừng' : '▶ Bắt đầu nghe'}</button>
        <button class="btn" id="apNext">Sau ›</button>
      </div>
      <div class="card">
        <h3>⚙️ Nhịp đọc</h3>
        <div class="switch"><label for="apVi">Đọc nghĩa tiếng Việt trước</label><input type="checkbox" id="apVi" ${readVi ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--primary)"></div>
        <div class="switch"><label for="apSlow">Đọc chậm (0.75x) rồi đọc thường (1.0x)</label><input type="checkbox" id="apSlow" ${slowFirst ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--primary)"></div>
        <div class="switch"><label for="apShuf">Trộn ngẫu nhiên</label><input type="checkbox" id="apShuf" ${doShuffle ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--primary)"></div>
        <div class="switch"><label for="apBg"><b>Phát khi tắt màn hình (chạy nền)</b><br><small class="muted">Hiện điều khiển trên màn hình khóa (tùy hãng máy)</small></label><input type="checkbox" id="apBg" ${bgAudio ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--primary)"></div>
        <label class="f">Nghỉ giữa các câu để nhẩm theo</label>
        <div class="seg">${[1, 2, 4].map(s => `<button data-ps="${s}" class="${pauseSec === s ? 'on' : ''}">${s} giây</button>`).join('')}</div>
        <button class="btn block" id="apBlack" style="margin-top:12px">🌙 Màn hình đen (bỏ túi, tiết kiệm pin)</button>
      </div>`;
    updateCard(list[idx]);
    $$('[data-src]', v).forEach(b => b.onclick = () => { stopPlay(); src = b.dataset.src; buildList(); draw(); });
    $('#apPlay').onclick = () => {
      if (playing) { stopPlay(); updateCard(list[idx]); updateControls(); }
      else { if (!list.length) return toast('Danh sách trống'); playing = true; runId++; updateControls(); loop(runId); }
    };
    $('#apPrev').onclick = () => { if (!list.length) return; const was = playing; stopPlay(); idx = (idx - 1 + list.length) % list.length; updateCard(list[idx]); if (was) { playing = true; runId++; updateControls(); loop(runId); } };
    $('#apNext').onclick = () => { if (!list.length) return; const was = playing; stopPlay(); idx = (idx + 1) % list.length; updateCard(list[idx]); if (was) { playing = true; runId++; updateControls(); loop(runId); } };
    $('#apVi').onchange = e => { readVi = e.target.checked; };
    $('#apSlow').onchange = e => { slowFirst = e.target.checked; };
    $('#apShuf').onchange = e => { const was = playing; stopPlay(); doShuffle = e.target.checked; buildList(); updateCard(list[idx]); if (was) { playing = true; runId++; updateControls(); loop(runId); } };
    $('#apBg').onchange = e => { bgAudio = e.target.checked; if (bgAudio && playing) startBg(list[idx]); else if (!bgAudio) stopBg(); };
    $('#apBlack').onclick = () => {
      let ov = $('#blackOv'); if (ov) return;
      ov = document.createElement('div'); ov.id = 'blackOv';
      ov.style.cssText = 'position:fixed;inset:0;z-index:999;background:#000;color:#475569;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;user-select:none';
      ov.innerHTML = '<div>🎧 Đang nghe thụ động<br><small>Chạm đúp (2 lần) để mở lại màn hình</small></div>';
      let lastTap = 0;
      ov.onclick = () => { const now = Date.now(); if (now - lastTap < 350) ov.remove(); lastTap = now; };
      document.body.appendChild(ov);
    };
    $$('[data-ps]', v).forEach(b => b.onclick = () => { pauseSec = +b.dataset.ps; $$('[data-ps]', v).forEach(x => x.classList.toggle('on', x === b)); });
  }
  draw();
});

/* =========================================================
   ÔN TẬP (SRS)
   ========================================================= */
route('review', v => {
  setTitle('Ôn tập ngắt quãng', '#/');
  let queue = SRS.due(), shown = false, done = 0;
  function draw() {
    while (queue.length && !findItem(queue[0])) SRS.remove(queue.shift());
    if (!queue.length) {
      v.innerHTML = `<div class="card center"><div style="font-size:3rem">🎉</div><b>${done ? `Xong ${done} thẻ!` : 'Không có thẻ nào đến hạn.'}</b>
        <p class="muted">Thêm thẻ bằng nút ☆ Ôn tập ở các bài, hoặc luyện Phản xạ 5 giây (tự vào lịch ôn).</p>
        <a class="btn primary" href="#/">Về trang chủ</a></div>`;
      return;
    }
    const k = queue[0], type = k.split(':')[0], it = findItem(k), L = EN();
    let front = '', back = '', refs = [], lang = L;
    if (type === 'enR') {
      front = `<p class="muted">Nói ý này bằng tiếng Anh:</p><div class="big">🇻🇳 ${esc(it.vi)}</div>`;
      back = `<div class="card soft"><small class="muted">👔 Công sở</small><div class="en-text">${esc(it.formal)}</div>${sayBtn(it.formal, L)}</div>
              <div class="card soft"><small class="muted">😎 Thân mật</small><div class="en-text">${esc(it.casual)}</div>${sayBtn(it.casual, L)}</div>`;
      refs = [it.formal, it.casual];
    } else if (type === 'enL') {
      front = `<p class="muted">Nghe câu nói nhanh và nhắc lại:</p><div class="row" style="justify-content:center">${sayBtn(it.text, L, 1, '▶ 1.0x')}${sayBtn(it.text, L, 0.75, '🐢 0.75x')}</div>`;
      const [pre, post, blank] = splitBlank(it.text, it.blank);
      back = `<div class="card soft"><div class="en-text">${esc(pre)}<span class="hl">${esc(blank)}</span>${esc(post)}</div>
              <p>🗣 <span class="said">${esc(it.said)}</span></p><p class="vi">${esc(it.vi)}</p></div>`;
      refs = [it.text];
    } else if (type === 'enS') {
      front = `<p class="muted">Nói câu tiếng Anh tự nhiên cho ý:</p><div class="big">🇻🇳 ${esc(it.vi)}</div>`;
      back = `<div class="card soft"><div class="en-text">${esc(it.text)}</div>${sayBtn(it.text, L)}${sayBtn(it.text, L, 0.75, '🐢')}</div>`;
      refs = [it.text];
    } else if (type === 'mv') {
      lang = it.lang === 'ja' ? JA : L;
      front = `<p class="muted">Nói bằng ${it.lang === 'ja' ? 'tiếng Nhật' : 'tiếng Anh'}:</p><div class="big">🇻🇳 ${esc(it.vi)}</div>`;
      back = `<div class="card soft"><div class="${it.lang === 'ja' ? 'jp' : 'en-text'}">${esc(it.word)}</div>${it.ipa ? `<div class="romaji">${esc(it.ipa)}</div>` : ''}${sayBtn(it.word, lang)}${sayBtn(it.word, lang, 0.75, '🐢')}</div>`;
      refs = [it.word];
    } else {
      const f = furi(it.f); lang = JA;
      front = `<p class="muted">Nói bằng tiếng Nhật:</p><div class="big">🇻🇳 ${esc(it.vi)}</div>`;
      back = `<div class="card soft jd-${Store.settings.jaDisplay || 0}"><div class="jp">${f.html}</div><div class="romaji">${esc(it.r)}</div>${sayBtn(f.plain, JA)}${sayBtn(f.plain, JA, 0.7, '🐢')}</div>`;
      refs = [f.plain, f.kana];
    }
    v.innerHTML = `<div class="card center">
        <div class="row between"><span class="pill">Còn ${queue.length} thẻ</span><span class="pill">Đã ôn ${done}</span></div>
        <div style="margin:10px 0">${front}</div>
        ${micBlock('rmic', 'Thử nói trước khi xem đáp án')}<div id="rres"></div>
        ${shown ? back : '<button class="btn primary block" id="show">Xem đáp án</button>'}
        ${shown ? `<div class="grid2" style="margin-top:10px">
          <button class="btn bad" data-q="0">Quên · ${SRS.label(k, 0)}</button>
          <button class="btn" data-q="1">Khó · ${SRS.label(k, 1)}</button>
          <button class="btn primary" data-q="2">Được · ${SRS.label(k, 2)}</button>
          <button class="btn ok" data-q="3">Dễ · ${SRS.label(k, 3)}</button></div>` : ''}</div>`;
    if (!shown && type === 'enL') setTimeout(() => Speech.speak(it.text, L, 1), 200);
    const sh = $('#show'); if (sh) sh.onclick = () => { shown = true; draw(); };
    $$('[data-q]', v).forEach(b => b.onclick = () => {
      const q = +b.dataset.q; SRS.rate(k, q); queue.shift();
      if (q === 0) queue.push(k);
      shown = false; done++; draw();
    });
    bindMic($('#rmic'), {
      lang, interimEl: $('#rmic-i'),
      onResult: res => { $('#rres').innerHTML = resultHtml(res, refs, lang, refs[0]).html; if (!shown) { shown = true; const keep = $('#rres').innerHTML; draw(); $('#rres').innerHTML = keep; } }
    });
  }
  draw();
});

/* =========================================================
   AI ĐỐI ĐÁP & SINH BÀI HỌC
   ========================================================= */
const SCENARIOS = {
  en: [
    { vi: 'Họp daily: báo cáo tiến độ cho sếp', p: 'Daily stand-up meeting: the learner gives a progress update to you, their manager' },
    { vi: 'Nhờ đồng nghiệp hỗ trợ vấn đề kỹ thuật', p: 'The learner asks you, a colleague, for help with a technical problem' },
    { vi: 'Giải thích lỗi hệ thống cho khách hàng', p: 'You are a frustrated client; the learner explains a system bug and how it will be fixed' },
    { vi: 'Xin lùi deadline với quản lý dự án', p: 'The learner negotiates a deadline extension with you, the project manager' },
    { vi: 'Tán gẫu đầu giờ trước cuộc họp', p: 'Small talk with a colleague a few minutes before an online meeting starts' },
    { vi: 'Gọi đồ ở quán cà phê', p: 'You are a barista at a busy café; the learner orders' },
    { vi: 'Check-in khách sạn', p: 'You are a hotel receptionist; the learner checks in and asks about facilities' },
    { vi: 'Hỏi đường ở nước ngoài', p: 'You are a local; the learner is a tourist asking for directions' },
    { vi: 'Gặp lại bạn cũ lâu năm', p: 'You are an old friend the learner has not seen for years; catch up' },
    { vi: 'Đổi trả sản phẩm lỗi', p: 'You are a store clerk; the learner wants to return a faulty product' }
  ],
  ja: [
    { vi: 'Thanh toán ở Konbini', p: 'You are a cashier at a Japanese convenience store (konbini); the learner is paying' },
    { vi: 'Gọi món ở quán ramen', p: 'You are a staff member at a ramen restaurant; the learner orders' },
    { vi: 'Tự giới thiệu với đồng nghiệp mới', p: 'You are a Japanese coworker meeting the learner on their first day at the office' },
    { vi: 'Hỏi nhân viên ga tàu', p: 'You are a station staff member; the learner asks which train to take' },
    { vi: 'Hỏi đường người đi đường', p: 'You are a passer-by; the learner asks the way to the station' },
    { vi: 'Nói chuyện thời tiết với đồng nghiệp', p: 'Small talk about the weather and the weekend with a Japanese colleague' },
    { vi: 'Check-in khách sạn ở Nhật', p: 'You are a hotel front-desk clerk in Japan; the learner checks in' },
    { vi: 'Mua quần áo, xin mặc thử', p: 'You are a clothing store clerk; the learner is shopping and wants to try something on' }
  ]
};
const Chat = { lang: 'en', scenario: '', label: '', msgs: [], ui: [], busy: false };

function aiKeyCard() {
  return `<div class="card soft"><b>🔑 Chưa có API key miễn phí</b>
    <p>Các bài Nghe, Shadowing, Phản xạ, chữ Nhật vẫn dùng bình thường không cần AI. Để mở khóa AI đối đáp:</p>
    <ol style="padding-left:1.2rem;margin:.3rem 0">
      <li>Mở <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> → đăng nhập Google → <i>Create API key</i> (miễn phí).</li>
      <li>Hoặc Groq: <a href="https://console.groq.com/keys" target="_blank" rel="noopener">console.groq.com/keys</a>.</li>
      <li>Dán key vào <a href="#/settings">Cài đặt → AI</a>. Key chỉ lưu trên máy này.</li>
    </ol></div>`;
}

route('ai', v => {
  setTitle('AI đối đáp & Sinh bài');
  let lang = Chat.lang || 'en', glang = 'en';
  function draw() {
    const ready = AI.ready();
    v.innerHTML = `${ready ? `<div class="card soft">Đang dùng <b>${AI.providerName()}</b> (Free API). Nói chuyện 4–6 lượt rồi bấm <b>Kết thúc & nhận xét</b> để AI chỉ ra câu chưa tự nhiên.</div>` : aiKeyCard()}
      <h2>🎭 Role-play bằng giọng nói</h2>
      <div class="seg"><button data-l="en" class="${lang === 'en' ? 'on' : ''}">🇬🇧 ENG</button><button data-l="ja" class="${lang === 'ja' ? 'on' : ''}">🇯🇵 Nihongo (AI Senpai)</button></div>
      <div class="stack" style="margin-top:10px">${SCENARIOS[lang].map((s, i) => `<button class="btn block" style="justify-content:flex-start" data-sc="${i}" ${ready ? '' : 'disabled'}>${esc(s.vi)}</button>`).join('')}</div>
      <label class="f">Hoặc tự nhập tình huống</label>
      <div class="row"><input type="text" id="custom" placeholder="VD: Phỏng vấn xin việc vị trí lập trình viên" style="flex:1"><button class="btn primary" id="goCustom" ${ready ? '' : 'disabled'}>Bắt đầu</button></div>

      <h2>✨ Tạo bài học theo chủ đề</h2>
      <div class="card">
        <p class="muted" style="margin-top:0">Gõ chủ đề sắp gặp → AI sinh câu nối âm + câu shadowing + thẻ phản xạ (Anh) hoặc 10 mẫu câu (Nhật). Bài được <b>lưu vào máy</b>, lần sau học offline không tốn lượt AI.</p>
        <div class="seg"><button data-gl="en" class="${glang === 'en' ? 'on' : ''}">🇬🇧 ENG</button><button data-gl="ja" class="${glang === 'ja' ? 'on' : ''}">🇯🇵 Nihongo</button></div>
        <input type="text" id="topic" style="margin-top:8px" placeholder="VD: Giải thích lỗi hệ thống cho khách hàng / Đi cắt tóc ở Nhật">
        <button class="btn primary block" id="gen" style="margin-top:8px" ${ready ? '' : 'disabled'}>✨ Tạo bài</button>
        <div id="genOut"></div>
      </div>

      <h2>📚 Bài học đã lưu (${Store.data.lessons.length})</h2>
      ${Store.data.lessons.map(l => `<div class="card">
        <div class="row between"><b>${l.lang === 'ja' ? '🇯🇵' : '🇬🇧'} ${esc(l.title)}</b><button class="btn sm ghost" data-del="${l.id}">🗑</button></div>
        <small class="muted">${esc(l.topic)} · ${new Date(l.created).toLocaleDateString('vi-VN')}</small>
        <div class="row" style="margin-top:8px">${l.lang === 'en'
        ? `<a class="btn sm" href="#/en/listen?cat=L:${l.id}">👂 Nghe (${(l.listen || []).length})</a><a class="btn sm" href="#/en/shadow?cat=L:${l.id}">🗣️ Shadow (${(l.shadow || []).length})</a><a class="btn sm" href="#/en/reflex?cat=L:${l.id}">⚡ Phản xạ (${(l.reflex || []).length})</a>`
        : `<a class="btn sm" href="#/ja/phrases?t=L:${l.id}">💬 Mẫu câu (${(l.phrases || []).length})</a>`}
          ${l.roleplay ? `<button class="btn sm" data-rp="${l.id}" ${ready ? '' : 'disabled'}>🎭 Role-play</button>` : ''}</div></div>`).join('') || '<p class="muted">Chưa có bài nào.</p>'}`;

    $$('[data-l]', v).forEach(b => b.onclick = () => { lang = b.dataset.l; draw(); });
    $$('[data-gl]', v).forEach(b => b.onclick = () => { glang = b.dataset.gl; $$('[data-gl]', v).forEach(x => x.classList.toggle('on', x === b)); });
    $$('[data-sc]', v).forEach(b => b.onclick = () => { const s = SCENARIOS[lang][+b.dataset.sc]; startChat(lang, s.p, s.vi); });
    $('#goCustom').onclick = () => { const t = $('#custom').value.trim(); if (!t) return toast('Nhập tình huống trước'); startChat(lang, t, t); };
    $$('[data-rp]', v).forEach(b => b.onclick = () => { const l = Store.data.lessons.find(x => x.id === b.dataset.rp); startChat(l.lang, l.roleplay, l.title); });
    $$('[data-del]', v).forEach(b => b.onclick = () => {
      if (!confirm('Xóa bài học này?')) return;
      const id = b.dataset.del;
      Store.data.lessons = Store.data.lessons.filter(x => x.id !== id);
      Object.keys(Store.data.srs).filter(k => k.includes(':' + id + '_')).forEach(k => delete Store.data.srs[k]);
      Store.save(); draw();
    });
    $('#gen').onclick = async () => {
      const topic = $('#topic').value.trim(); if (!topic) return toast('Nhập chủ đề trước');
      const out = $('#genOut'); const btn = $('#gen');
      btn.disabled = true; out.innerHTML = '<div class="spinner"></div><p class="muted center">AI đang soạn bài (10–30 giây)…</p>';
      try {
        const raw = await AI.chatJSON([{ role: 'user', content: AI.lessonPrompt(glang, topic) }]);
        const l = normalizeLesson(glang, raw, topic);
        Store.data.lessons.unshift(l); Store.save();
        toast('Đã lưu bài: ' + l.title);
        draw();
      } catch (e) { out.innerHTML = `<div class="card soft">⚠️ ${esc(e.message)}</div>`; btn.disabled = false; }
    };
  }
  draw();
});

function normalizeLesson(lang, raw, topic) {
  const str = x => typeof x === 'string' ? x.trim() : '';
  const l = { id: 'L' + Date.now().toString(36), lang, topic, title: str(raw.title) || topic, created: Date.now(), roleplay: str(raw.roleplay) };
  if (lang === 'en') {
    l.listen = (raw.listen || []).map(x => {
      const text = str(x.text); let blank = str(x.blank);
      if (!text) return null;
      if (!blank || text.toLowerCase().indexOf(blank.toLowerCase()) < 0) blank = text.split(/\s+/).slice(0, 3).join(' ');
      return { text, blank, said: str(x.said), anatomy: Array.isArray(x.anatomy) ? x.anatomy.map(str).filter(Boolean) : [], vi: str(x.vi) };
    }).filter(Boolean);
    l.shadow = (raw.shadow || []).map(x => ({ text: str(x.text), vi: str(x.vi) })).filter(x => x.text);
    l.reflex = (raw.reflex || []).map(x => ({ vi: str(x.vi), formal: str(x.formal), casual: str(x.casual) || str(x.formal) })).filter(x => x.vi && x.formal);
    if (!l.listen.length && !l.shadow.length && !l.reflex.length) throw new Error('AI trả về bài rỗng, thử lại nhé.');
  } else {
    l.phrases = (raw.phrases || []).map(x => ({ f: str(x.f), r: str(x.r), vi: str(x.vi), n: str(x.n) })).filter(x => x.f);
    if (!l.phrases.length) throw new Error('AI trả về bài rỗng, thử lại nhé.');
  }
  return l;
}

/* ---------- Phòng chat role-play ---------- */
function startChat(lang, scenario, label) {
  Object.assign(Chat, { lang, scenario, label, msgs: [{ role: 'user', content: '(Start the role-play now. Say your first line to the learner.)' }], ui: [], busy: false });
  location.hash = '#/ai/chat';
  setTimeout(() => askAI(), 50);
}
async function askAI() {
  Chat.busy = true; drawChat();
  try {
    const raw = await AI.chat(Chat.msgs, { system: AI.rolePlaySystem(Chat.lang, Chat.scenario), json: true });
    let data; try { data = AI.parseJSON(raw); } catch (_) { data = { reply: raw }; }
    Chat.msgs.push({ role: 'assistant', content: raw });
    Chat.ui.push({ who: 'ai', d: data });
    Chat.busy = false; drawChat();
    Speech.speak(data.reply, Chat.lang === 'ja' ? JA : EN(), Chat.lang === 'ja' ? 0.85 : 1);
  } catch (e) {
    Chat.busy = false; Chat.ui.push({ who: 'sys', d: { text: '⚠️ ' + e.message } }); drawChat();
  }
}
function sendChat(text) {
  text = String(text || '').trim();
  if (!text || Chat.busy) return;
  Chat.ui.push({ who: 'me', d: { text } });
  Chat.msgs.push({ role: 'user', content: text });
  Store.log('ai');
  askAI();
}
async function feedbackChat() {
  const lines = Chat.ui.filter(m => m.who === 'me' || m.who === 'ai').map(m => (m.who === 'me' ? 'Learner: ' : 'Partner: ') + (m.who === 'me' ? m.d.text : m.d.reply));
  if (!Chat.ui.some(m => m.who === 'me')) return toast('Bạn chưa nói câu nào');
  Chat.busy = true; drawChat();
  try {
    const fb = await AI.chatJSON([{ role: 'user', content: AI.feedbackPrompt(Chat.lang, lines.join('\n')) }]);
    Chat.ui.push({ who: 'fb', d: fb });
  } catch (e) { Chat.ui.push({ who: 'sys', d: { text: '⚠️ ' + e.message } }); }
  Chat.busy = false; drawChat();
}
function chatBubble(m) {
  const L = Chat.lang === 'ja' ? JA : EN();
  if (m.who === 'me') return `<div class="msg me">${esc(m.d.text)}</div>`;
  if (m.who === 'sys') return `<div class="msg sys">${esc(m.d.text)}</div>`;
  if (m.who === 'fb') {
    const fb = m.d;
    return `<div class="card" style="width:100%"><b>📝 Nhận xét của AI</b><p>${esc(fb.summary || '')}</p>
      ${(fb.items || []).map(x => `<div class="card soft"><div class="tok-bad">✗ ${esc(x.you)}</div><div class="tok-ok">✓ ${esc(x.better)} ${sayBtn(x.better, L, 1, '▶')}</div><small class="muted">${esc(x.why)}</small></div>`).join('')}
      ${(fb.phrases || []).length ? `<b>Cụm từ nên học:</b><ul class="anat">${fb.phrases.map(p => `<li>${esc(p)} ${sayBtn(p, L, 1, '▶')}</li>`).join('')}</ul>` : ''}</div>`;
  }
  const d = m.d, jd = Store.settings.jaDisplay || 0;
  const extra = Chat.lang === 'ja'
    ? `${d.kana && jd < 2 ? `<div class="meta">${esc(d.kana)}</div>` : ''}${d.romaji && jd === 0 ? `<div class="meta romaji">${esc(d.romaji)}</div>` : ''}`
    : '';
  return `<div class="msg ai"><div class="${Chat.lang === 'ja' ? 'jp' : ''}" style="${Chat.lang === 'ja' ? 'font-size:1.2rem;line-height:1.6' : ''}">${esc(d.reply)}</div>${extra}
    <div class="row" style="margin-top:6px">${sayBtn(d.reply, L, Chat.lang === 'ja' ? 0.85 : 1, '▶')}${sayBtn(d.reply, L, 0.65, '🐢')}
      ${d.vi ? `<details style="flex:1"><summary class="muted" style="font-weight:400">Dịch</summary><div class="meta">🇻🇳 ${esc(d.vi)}</div></details>` : ''}</div>
    ${d.notes ? `<div class="meta">💡 ${esc(d.notes)}</div>` : ''}</div>`;
}
function drawChat() {
  const list = $('#chatList'); if (!list) return;
  list.innerHTML = Chat.ui.map(chatBubble).join('') + (Chat.busy ? '<div class="msg ai"><div class="spinner" style="margin:0"></div></div>' : '');
  window.scrollTo(0, document.body.scrollHeight);
  const fbBtn = $('#fbBtn'); if (fbBtn) fbBtn.disabled = Chat.busy;
}
route('ai/chat', v => {
  if (!Chat.scenario) { location.hash = '#/ai'; return; }
  setTitle('🎭 ' + Chat.label, '#/ai');
  const L = Chat.lang === 'ja' ? JA : EN();
  v.innerHTML = `<div class="card soft"><small>${Chat.lang === 'ja' ? 'AI Senpai nói tiếng Nhật cực chậm (N5). Bạn có thể trả lời bằng tiếng Nhật, hoặc gõ romaji/tiếng Việt nếu bí.' : 'Nói tự nhiên như ngoài đời. Đừng sợ sai — cuối buổi AI sẽ sửa cho bạn.'}</small>
      <div class="row" style="margin-top:6px"><button class="btn sm primary" id="fbBtn">🏁 Kết thúc & nhận xét</button><a class="btn sm" href="#/ai">Đổi tình huống</a></div></div>
    <div class="chat" id="chatList"></div>
    <div class="composer"><div class="interim" id="cmic-i"></div>
      <button class="mic sm" id="cmic" aria-label="Micro">🎙</button>
      <input type="text" id="cin" placeholder="${Chat.lang === 'ja' ? 'Nhập hoặc giữ 🎙 nói tiếng Nhật' : 'Type or hold 🎙 to speak'}" enterkeyhint="send">
      <button class="btn primary" id="csend">➤</button></div>`;
  $('#fbBtn').onclick = feedbackChat;
  const send = () => { const i = $('#cin'); sendChat(i.value); i.value = ''; };
  $('#csend').onclick = send;
  $('#cin').addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
  bindMic($('#cmic'), {
    lang: L, interimEl: $('#cmic-i'),
    onResult: res => {
      if (res.text) sendChat(res.text);
      else toast(res.errors[0] || 'Không nghe rõ, thử lại nhé');
    }
  });
  drawChat();
});

/* =========================================================
   CÀI ĐẶT
   ========================================================= */
route('settings', v => {
  setTitle('Cài đặt');
  const s = Store.settings;
  const goal = Store.dailyGoal();
  const seg = (key, opts) => `<div class="seg">${opts.map(([val, name]) => `<button data-set="${key}" data-val="${esc(val)}" class="${String(s[key]) === String(val) ? 'on' : ''}">${name}</button>`).join('')}</div>`;
  const voiceSel = (key, prefix) => {
    const vs = Speech.voicesFor(prefix);
    return `<select data-inp="${key}"><option value="">Tự động (khuyên dùng)</option>${vs.map(x => `<option value="${esc(x.voiceURI)}" ${s[key] === x.voiceURI ? 'selected' : ''}>${esc(x.name)} (${esc(x.lang)})</option>`).join('')}</select>
      ${vs.length ? '' : `<small class="muted">⚠️ Chưa thấy danh sách giọng ${prefix === 'ja' ? 'tiếng Nhật' : 'ENG'} — thử bấm nút ▶ bên dưới, nếu không có tiếng hãy cài giọng trong Cài đặt Android.</small>`}`;
  };
  v.innerHTML = `
    <div class="card"><h3>🎨 Giao diện</h3>
      ${seg('theme', [['auto', 'Tự động'], ['light', 'Sáng'], ['dark', 'Tối']])}
      <label class="f">Cỡ chữ</label>
      ${seg('fontSize', [['sm', 'Nhỏ'], ['md', 'Vừa'], ['lg', 'Lớn']])}
      <div class="switch" style="margin-top:8px"><label for="hapticChk"><b>Rung nhẹ phản hồi</b><br><small class="muted">Rung ngắn khi đúng / sai trong lúc luyện tập</small></label><input type="checkbox" id="hapticChk" ${s.haptic !== false ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--primary)"></div>
    </div>

    <div class="card"><h3>🔊 Giọng đọc</h3>
      <div class="card soft" style="margin-top:0" id="diag"></div>
      <label class="f">Nguồn giọng đọc</label>${seg('ttsMode', [['auto', 'Tự động'], ['device', 'Giọng máy'], ['online', 'Giọng online']])}
      <p class="muted"><small><b>Tự động</b>: máy có giọng ngôn ngữ đó thì dùng giọng máy (chạy offline), không có (vd tiếng Nhật trên máy Honor/Huawei) thì tự chuyển sang giọng online (cần mạng).</small></p>
      <label class="f">Tốc độ chung: <span id="rateV">${s.rate}x</span></label>
      <input type="range" min="0.6" max="1.6" step="0.05" value="${s.rate}" id="rate">
      <label class="f">Giọng tiếng Anh</label>${seg('enLang', [['en-US', '🇺🇸 Mỹ'], ['en-GB', '🇬🇧 Anh'], ['en-AU', '🇦🇺 Úc']])}
      <div style="margin-top:6px">${voiceSel('voiceEn', 'en')}</div>
      <div class="row" style="margin-top:6px">${sayBtn("Let me check on that and get back to you.", EN(), 1, '▶ Thử giọng Anh')}</div>
      <label class="f">Giọng tiếng Nhật</label>${voiceSel('voiceJa', 'ja')}
      <div class="row" style="margin-top:6px">${sayBtn('お疲れ様です。よろしくお願いします。', JA, 1, '▶ Thử giọng Nhật')}</div>
      <div id="ttsCacheBox" class="row between" style="margin-top:10px;padding-top:8px;border-top:1px dashed var(--line, #334)">
        <small class="muted" id="ttsCacheStat">Bộ nhớ đệm giọng online: đang kiểm tra…</small>
        <button class="btn sm ghost" id="clearTtsCache">🗑️ Xóa</button>
      </div>
    </div>

    <div class="card"><h3>🎙 Micro & Nhận diện giọng nói</h3>
      <label class="f">Cách nhận diện</label>${seg('sttMode', [['auto', 'Tự động'], ['device', 'Trên máy'], ['cloud', 'Online (AI)']])}
      <p class="muted"><small><b>Tự động</b>: dùng dịch vụ Google của Chrome; nếu máy không có (Honor/Huawei bản Trung Quốc) thì tự gửi đoạn ghi âm lên AI để nhận diện. Nên dùng key <b>Groq</b> (Whisper, nhanh & chuẩn) — không có thì dùng Gemini.</small></p>
      <label class="f">Thu âm</label>
      ${seg('captureMode', [['both', 'Bắt chữ + Ghi âm'], ['stt', 'Chỉ bắt chữ'], ['rec', 'Chỉ ghi âm']])}
      <p class="muted"><small>Mặc định vừa bắt chữ (chấm %) vừa ghi âm (để so giọng). Nếu máy Android báo lỗi micro hoặc không ra chữ, chọn “Chỉ bắt chữ”.</small></p>
      ${micBlock('tmic', 'Thử: giữ nút và nói “Hello, how are you?”')}<div id="tres"></div>
    </div>

    <div class="card"><h3>⏱ Luyện tập</h3>
      <label class="f">Mục tiêu mỗi ngày: <span id="goalV">${goal}</span> lượt</label>
      ${seg('dailyGoal', [[10, '10'], [20, '20'], [30, '30'], [50, '50']])}
      <div class="row" style="margin-top:8px">
        <label for="goalCustom" class="muted" style="font-size:.85rem">Tùy chỉnh (1–500):</label>
        <input type="number" id="goalCustom" min="1" max="500" value="${goal}" style="width:100px;flex:none">
      </div>
      <label class="f">Thời gian phản xạ (ENG)</label>${seg('reflexTime', [[5, '5 giây'], [8, '8 giây'], [10, '10 giây']])}
      <label class="f">Thời gian mỗi câu Quiz chữ Nhật</label>${seg('quizTime', [[0, 'Tắt'], [2, '2s'], [3, '3s'], [5, '5s']])}
    </div>

    <div class="card"><h3>🤖 AI (Free API)</h3>
      ${seg('provider', [['gemini', 'Google Gemini'], ['groq', 'Groq']])}
      <div id="gemBox" ${s.provider === 'gemini' ? '' : 'hidden'}>
        <label class="f">Gemini API key — <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">lấy key miễn phí</a></label>
        <input type="password" data-inp="geminiKey" value="${esc(s.geminiKey)}" placeholder="AIza..." autocomplete="off">
        <label class="f">Model</label><input type="text" data-inp="geminiModel" value="${esc(s.geminiModel)}">
      </div>
      <div id="groqBox" ${s.provider === 'groq' ? '' : 'hidden'}>
        <label class="f">Groq API key — <a href="https://console.groq.com/keys" target="_blank" rel="noopener">lấy key miễn phí</a></label>
        <input type="password" data-inp="groqKey" value="${esc(s.groqKey)}" placeholder="gsk_..." autocomplete="off">
        <label class="f">Model</label><input type="text" data-inp="groqModel" value="${esc(s.groqModel)}">
      </div>
      <button class="btn block" id="testAI" style="margin-top:10px">🔌 Kiểm tra kết nối</button>
      <p class="muted"><small>Key chỉ lưu trong trình duyệt của máy này, không gửi đi đâu ngoài Google/Groq và không nằm trong file đồng bộ.</small></p>
    </div>

    <div class="card"><h3>🔄 Đồng bộ PC ↔ Điện thoại</h3>
      <p class="muted" style="margin-top:0"><small>Cách 1 — GitHub Gist bí mật (1 chạm): tạo token tại <a href="https://github.com/settings/tokens/new?scopes=gist&description=Nihon%20sync" target="_blank" rel="noopener">github.com/settings/tokens</a> (chỉ tick quyền <b>gist</b>), dán vào cả 2 máy.</small></p>
      <input type="password" data-inp="gistToken" value="${esc(s.gistToken)}" placeholder="ghp_... hoặc github_pat_..." autocomplete="off">
      <div class="switch" style="margin-top:6px"><label for="autoSync"><b>Tự động đồng bộ</b><br><small class="muted">Mở app tự kéo (nếu cloud mới hơn), học xong tự đẩy sau 15 giây</small></label><input type="checkbox" id="autoSync" ${s.autoSync ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--primary)"></div>
      <div class="grid2" style="margin-top:8px"><button class="btn" id="push">⬆️ Đẩy lên</button><button class="btn" id="pull">⬇️ Kéo về</button></div>
      <small class="muted">${s.gistId ? 'Gist: ' + esc(s.gistId) : 'Chưa liên kết Gist'}</small>
      <hr>
      <p class="muted" style="margin-top:0"><small>Cách 2 — Xuất / nhập file JSON (gửi qua Zalo, Drive…)</small></p>
      <div class="grid2"><button class="btn" id="exp">💾 Xuất file</button><label class="btn" for="imp">📂 Nhập file</label></div>
      <input type="file" id="imp" accept="application/json,.json" hidden>
    </div>

    <div class="card"><h3>📲 Ứng dụng</h3>
      ${App.installEvt ? '<button class="btn primary block" id="installBtn">⬇️ Cài ứng dụng ra màn hình chính</button>' : '<p class="muted"><small>Nếu chưa cài: Chrome ⋮ → “Thêm vào màn hình chính”.</small></p>'}
      <button class="btn block" id="checkUpd" style="margin-top:6px">🔄 Kiểm tra & cập nhật bản mới</button>
      <button class="btn block" id="showTip" style="margin-top:6px">Hiện lại hướng dẫn Android</button>
      <button class="btn bad block" id="reset" style="margin-top:6px">Xóa toàn bộ tiến độ học</button>
      <details style="margin-top:10px">
        <summary class="muted" style="cursor:pointer;font-size:.85rem">🐞 Nhật ký lỗi phiên này (${App.errors.length})</summary>
        <div class="card soft" style="margin-top:6px;padding:8px">
          ${App.errors.length ? App.errors.map(e => `<div style="font-size:.75rem;margin:2px 0;word-break:break-word">• ${esc(e)}</div>`).join('') + '<button class="btn sm" id="copyErr" style="margin-top:6px">📋 Copy nhật ký</button>' : '<small class="muted">Không có lỗi nào trong phiên này.</small>'}
        </div>
      </details>
      <p class="muted center"><small>Phiên bản 1.3.0 · Dữ liệu lưu cục bộ trên máy</small></p>
    </div>`;

  $$('[data-set]', v).forEach(b => b.onclick = () => {
    const key = b.dataset.set; let val = b.dataset.val;
    if (/^\d+$/.test(val)) val = +val;
    Store.set(key, val);
    $$(`[data-set="${key}"]`, v).forEach(x => x.classList.toggle('on', x === b));
    if (key === 'dailyGoal') {
      const gv = $('#goalV', v); if (gv) gv.textContent = val;
      const gc = $('#goalCustom', v); if (gc) gc.value = val;
    }
    if (key === 'theme' || key === 'fontSize') applyTheme();
    if (key === 'provider') { $('#gemBox').hidden = val !== 'gemini'; $('#groqBox').hidden = val !== 'groq'; }
    if (key === 'enLang') render();
  });
  const gc = $('#goalCustom', v);
  if (gc) {
    const applyGoal = commit => {
      const raw = parseInt(gc.value, 10);
      if (!Number.isFinite(raw)) return;
      const val = Math.max(1, Math.min(500, raw));
      if (commit && String(val) !== gc.value) gc.value = val;
      Store.set('dailyGoal', val);
      const gv = $('#goalV', v); if (gv) gv.textContent = val;
      $$('[data-set="dailyGoal"]', v).forEach(x => x.classList.toggle('on', Number(x.dataset.val) === val));
    };
    gc.addEventListener('input', () => applyGoal(false));
    gc.addEventListener('change', () => {
      if (!gc.value.trim()) gc.value = Store.dailyGoal();
      applyGoal(true);
    });
  }
  $$('[data-inp]', v).forEach(i => i.addEventListener('change', () => Store.set(i.dataset.inp, i.value.trim())));
  const drawDiag = () => {
    const el = $('#diag'); if (!el) return;
    const en = Speech.voicesFor('en').length, ja = Speech.voicesFor('ja').length;
    const yes = '<b class="tok-ok">có</b>', no = '<b class="tok-bad">không</b>';
    el.innerHTML = `<small><b>Kiểm tra máy này:</b><br>
      • Giọng máy tiếng Anh: ${en ? yes + ' (' + en + ')' : no} · tiếng Nhật: ${ja ? yes + ' (' + ja + ')' : no + ' → dùng giọng online'}<br>
      • Nhận diện giọng nói của Chrome: ${Speech.hasSTT && !Speech.srBroken ? yes : no + (AI.anyKey() ? ' → dùng AI online' : ' → <b>cần dán API key ở mục AI</b>')}</small>`;
  };
  drawDiag(); setTimeout(drawDiag, 1200);
  const drawTtsStat = async () => {
    const el = $('#ttsCacheStat'); if (!el || !Speech.ttsCacheStats) return;
    const st = await Speech.ttsCacheStats();
    const mb = (st.bytes / 1048576).toFixed(2);
    el.textContent = `Bộ nhớ đệm giọng online: ${st.count} đoạn (~${mb} MB)`;
  };
  drawTtsStat();
  const ctc = $('#clearTtsCache');
  if (ctc) ctc.onclick = async () => { await Speech.clearTtsCache(); toast('Đã xóa bộ nhớ đệm giọng online'); drawTtsStat(); };
  $('#rate').oninput = e => { $('#rateV').textContent = e.target.value + 'x'; };
  $('#rate').onchange = e => Store.set('rate', +e.target.value);
  bindMic($('#tmic'), { lang: () => EN(), interimEl: $('#tmic-i'), onResult: res => { $('#tres').innerHTML = resultHtml(res, 'Hello, how are you?', EN(), 'Hello, how are you?').html; } });

  $('#testAI').onclick = async e => {
    const b = e.target; b.disabled = true; b.textContent = '⏳ Đang kiểm tra…';
    try { const r = await AI.test(); toast('✅ Kết nối ' + AI.providerName() + ' OK: ' + r); }
    catch (err) { toast('❌ ' + err.message, 6000); }
    b.disabled = false; b.textContent = '🔌 Kiểm tra kết nối';
  };
  $('#autoSync').onchange = e => { Store.set('autoSync', e.target.checked); toast(e.target.checked ? '✅ Đã bật tự động đồng bộ' : 'Đã tắt tự động đồng bộ'); };
  $('#push').onclick = async () => {
    try { toast('⏳ Đang đẩy lên…'); await Sync.push(); toast('✅ Đã đẩy tiến độ lên GitHub Gist'); render(); }
    catch (e) { toast('❌ ' + e.message, 6000); }
  };
  $('#pull').onclick = async () => {
    if (!confirm('Kéo tiến độ từ GitHub về sẽ GHI ĐÈ tiến độ trên máy này. Tiếp tục?')) return;
    try { toast('⏳ Đang kéo về…'); await Sync.pull(); toast('✅ Đã cập nhật tiến độ từ GitHub'); applyTheme(); render(); }
    catch (e) { toast('❌ ' + e.message, 6000); }
  };
  $('#exp').onclick = () => {
    const blob = new Blob([JSON.stringify(Store.exportObj(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `hoc-anh-nhat-${Store.dayKey()}.json`; document.body.appendChild(a); a.click(); a.remove();
  };
  $('#imp').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { Store.importObj(JSON.parse(await f.text())); toast('✅ Đã nhập tiến độ'); applyTheme(); render(); }
    catch (err) { toast('❌ ' + err.message, 5000); }
  };
  $('#checkUpd').onclick = async () => {
    try {
      toast('⏳ Đang tải bản mới…');
      if ('caches' in window) { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); }
      if ('serviceWorker' in navigator) { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map(r => r.unregister())); }
      location.replace(location.pathname + '?v=' + Date.now() + '#/settings');
    } catch (e) { location.reload(); }
  };
  $('#showTip').onclick = () => { Store.set('hideTip', false); location.hash = '#/'; };
  const hc = $('#hapticChk'); if (hc) hc.onchange = e => Store.set('haptic', e.target.checked);
  const ce = $('#copyErr'); if (ce) ce.onclick = () => { navigator.clipboard && navigator.clipboard.writeText(App.errors.join('\n')).then(() => toast('Đã copy nhật ký lỗi')); };
  $('#reset').onclick = () => { if (confirm('Xóa toàn bộ tiến độ, thẻ ôn tập và bài học AI? (API key được giữ lại)')) { Store.reset(); toast('Đã xóa tiến độ'); render(); } };
  bindInstall();
});

/* =========================================================
   KHỞI ĐỘNG
   ========================================================= */
function applyTheme() {
  const t = Store.settings.theme;
  const dark = t === 'dark' || (t === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.fs = Store.settings.fontSize || 'md';
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = dark ? '#132022' : '#0f766e';
}
function updateNet() { $('#netBadge').hidden = navigator.onLine; }

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); App.installEvt = e; const p = parseHash().path; if (p === '' || p === 'settings') render(); });
window.addEventListener('online', updateNet);
window.addEventListener('offline', updateNet);

async function init() {
  window.addEventListener('error', e => logErr(e.message || 'Script error'));
  window.addEventListener('unhandledrejection', e => logErr((e.reason && e.reason.message) || String(e.reason || 'Promise error')));
  applyTheme();
  if (window.matchMedia) { const mq = matchMedia('(prefers-color-scheme: dark)'); mq.addEventListener && mq.addEventListener('change', applyTheme); }
  updateNet();
  try { await loadData(); }
  catch (e) {
    $('#view').innerHTML = `<div class="card">⚠️ Không tải được dữ liệu bài học (${esc(e.message)}).<br>Hãy mở app qua địa chỉ http(s)://, không mở trực tiếp file trên máy.</div>`;
    return;
  }
  const lb = $('#lookupBtn'); if (lb) lb.onclick = () => { location.hash = '#/lookup'; };
  // W6: nhận chữ được "Chia sẻ → Kiki" từ app khác (Mazii, trình duyệt, Facebook…)
  try {
    const sp = new URLSearchParams(location.search);
    let sq = (sp.get('text') || sp.get('title') || sp.get('url') || '').trim();
    if (sq) {
      if (sp.get('text') && /^https?:\/\//.test(sq) && sp.get('title')) sq = sp.get('title').trim();
      sq = sq.replace(/\s*https?:\/\/\S+\s*$/, '').trim().slice(0, 300);
      if (sq) App.shareQ = sq;
      history.replaceState(null, '', location.pathname + '#/lookup');
    }
  } catch (_) { }
  window.addEventListener('hashchange', render);
  render();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') Sync.flush(); });
  Sync.autoPull().then(updated => { if (updated) { applyTheme(); render(); toast('☁️ Đã tự đồng bộ tiến độ mới nhất'); } });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!refreshing) { refreshing = true; location.reload(); }
    });
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.update().catch(() => { });
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw && nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('🔄 Đang cập nhật bản mới…', 3000);
        });
      });
    }).catch(() => { });
  }
}
Object.assign(App, { $, $$, esc, sleep, shuffle, toast, buzz, JA, EN, furi, D, route, onCleanup, setTitle, sayBtn, srsBtn, chips, bindMic, bindSwipe, resultHtml, aiKeyCard, findItem, minnaWords, init });
