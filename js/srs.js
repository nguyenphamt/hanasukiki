'use strict';
/* =========================================================
   srs.js — Ôn tập ngắt quãng (SM-2 rút gọn)
   Khóa thẻ: "<loại>:<id>"  (enL = nghe nối âm, enS = shadowing, enR = phản xạ, ja = câu tiếng Nhật)
   Đánh giá: 0 = Quên, 1 = Khó, 2 = Được, 3 = Dễ
   ========================================================= */
const SRS = (() => {
  const DAY = 86400000;
  const cards = () => Store.data.srs;

  function has(k) { return !!cards()[k]; }
  function add(k) {
    if (!cards()[k]) { cards()[k] = { ef: 2.5, iv: 0, reps: 0, lapses: 0, due: Date.now(), added: Date.now() }; Store.save(); }
    return cards()[k];
  }
  function remove(k) { delete cards()[k]; Store.save(); }
  function toggle(k) { if (has(k)) { remove(k); return false; } add(k); return true; }

  function nextInterval(c, q) {
    if (q === 0) return 0;
    if (c.reps === 0) return [0, 1, 1, 3][q];
    if (c.reps === 1) return [0, 2, 3, 6][q];
    const f = q === 1 ? 1.2 : q === 2 ? c.ef : c.ef * 1.3;
    return Math.max(c.iv + 1, Math.round(c.iv * f));
  }
  function rate(k, q) {
    const c = cards()[k] || add(k);
    const iv = nextInterval(c, q);
    if (q === 0) { c.reps = 0; c.lapses++; c.iv = 0; c.due = Date.now() + 10 * 60000; }
    else {
      c.iv = iv; c.reps++;
      const d = new Date(); d.setHours(4, 0, 0, 0); // tính theo ngày, mốc 4h sáng
      c.due = d.getTime() + iv * DAY;
    }
    c.ef = Math.min(3, Math.max(1.3, c.ef + [-0.3, -0.15, 0, 0.15][q]));
    c.last = Date.now();
    Store.save();
    Store.log('review');
  }
  function label(k, q) {
    const c = cards()[k] || { ef: 2.5, iv: 0, reps: 0 };
    const iv = nextInterval(c, q);
    return iv === 0 ? '10 phút' : iv + ' ngày';
  }
  function due() {
    const now = Date.now();
    return Object.entries(cards()).filter(([, c]) => c.due <= now).sort((a, b) => a[1].due - b[1].due).map(([k]) => k);
  }
  function count() { return Object.keys(cards()).length; }
  return { has, add, remove, toggle, rate, label, due, count };
})();
