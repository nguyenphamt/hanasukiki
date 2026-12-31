'use strict';
/* =========================================================
   sync.js — Lưu tiến độ cục bộ (localStorage) + Đồng bộ PC <-> Điện thoại
   - Xuất/nhập file JSON (không kèm API key / token)
   - Đồng bộ qua GitHub Gist bí mật (secret gist) bằng Personal Access Token (quyền "gist")
   ========================================================= */
const Store = (() => {
  const KEY = 'nihon_app_v1';
  const SECRET = ['geminiKey', 'groqKey', 'gistToken', 'gistId'];

  const defaults = () => ({
    version: 1,
    settings: {
      theme: 'auto', fontSize: 'md', haptic: true, rate: 1, captureMode: 'both', sttMode: 'auto', ttsMode: 'auto', jaDisplay: 0, quizTime: 3, reflexTime: 5,
      dailyGoal: 20,
      voiceEn: '', voiceJa: '', enLang: 'en-US',
      provider: 'gemini', geminiKey: '', geminiModel: 'gemini-3.5-flash-lite',
      groqKey: '', groqModel: 'llama-3.3-70b-versatile',
      gistToken: '', gistId: '', autoSync: false, hideTip: false
    },
    srs: {},
    stats: { days: {}, kanaMiss: {} },
    lessons: [],
    myVocab: [],
    grammarDone: {},
    grammarScore: {},
    lookupHistory: [],
    mockHistory: [],
    podcasts: [],
    updatedAt: 0
  });

  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  function merge(base, add) {
    if (!isObj(add)) return base;
    for (const k of Object.keys(add)) {
      if (isObj(base[k]) && isObj(add[k])) merge(base[k], add[k]);
      else base[k] = add[k];
    }
    return base;
  }

  let data;
  function load() {
    try { data = merge(defaults(), JSON.parse(localStorage.getItem(KEY) || '{}')); }
    catch (e) { data = defaults(); }
    if (data.settings.geminiModel === 'gemini-2.5-flash') { data.settings.geminiModel = 'gemini-3.5-flash-lite'; save(); }
  }
  function save(silent) {
    data.updatedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { console.warn('save failed', e); }
    if (!silent && typeof Sync !== 'undefined' && Sync.onLocalChange) Sync.onLocalChange();
  }
  load();

  const dayKey = (d = new Date()) => {
    const z = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  };
  const WEEK_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const dayTotal = (key = dayKey()) => {
    const d = data.stats && data.stats.days && data.stats.days[key];
    if (!d || typeof d !== 'object') return 0;
    let sum = 0;
    for (const v of Object.values(d)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) sum += n;
    }
    return sum;
  };
  const dailyGoal = () => Math.max(1, Number(data.settings && data.settings.dailyGoal) || 20);
  const weekStats = (n = 7) => {
    const goal = dailyGoal();
    const base = new Date();
    const todayK = dayKey(base);
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(base);
      d.setDate(base.getDate() - i);
      const key = dayKey(d);
      const count = dayTotal(key);
      out.push({
        key,
        label: WEEK_LABELS[d.getDay()],
        shortDate: `${d.getDate()}/${d.getMonth() + 1}`,
        count,
        goal,
        pct: Math.min(100, Math.round(100 * count / goal)),
        met: count >= goal,
        isToday: key === todayK
      });
    }
    return out;
  };

  return {
    get data() { return data; },
    get settings() { return data.settings; },
    save,
    set(k, v) { data.settings[k] = v; save(); },
    dayKey,
    dayTotal,
    dailyGoal,
    weekStats,
    log(kind, n = 1) {
      const d = dayKey();
      const day = data.stats.days[d] || (data.stats.days[d] = {});
      day[kind] = (day[kind] || 0) + n;
      save();
    },
    today() { return data.stats.days[dayKey()] || {}; },
    streak() {
      let s = 0; const d = new Date();
      if (!(dayTotal(dayKey(d)) > 0)) d.setDate(d.getDate() - 1); // hôm nay chưa học vẫn giữ chuỗi hôm qua
      while (dayTotal(dayKey(d)) > 0) { s++; d.setDate(d.getDate() - 1); }
      return s;
    },
    exportObj() {
      const c = JSON.parse(JSON.stringify(data));
      SECRET.forEach(k => delete c.settings[k]);
      delete c.podcasts;
      return c;
    },
    importObj(obj) {
      if (!obj || typeof obj !== 'object' || !obj.settings) throw new Error('File không đúng định dạng');
      const keep = {}; SECRET.forEach(k => keep[k] = data.settings[k]);
      const keepPod = Array.isArray(data.podcasts) ? data.podcasts : [];
      data = merge(defaults(), obj);
      Object.assign(data.settings, keep);
      if (!Array.isArray(obj.podcasts)) data.podcasts = keepPod;
      save();
    },
    reset() { const keep = {}; SECRET.forEach(k => keep[k] = data.settings[k]); data = defaults(); Object.assign(data.settings, keep); save(); }
  };
})();

const Sync = (() => {
  const FILE = 'nihon-progress.json';
  const DESC = 'Nihon & English Coach - progress sync';
  const API = 'https://api.github.com';

  function headers() {
    const t = Store.settings.gistToken;
    if (!t) throw new Error('Chưa nhập GitHub token');
    return { Authorization: `Bearer ${t}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' };
  }
  async function call(path, opt = {}) {
    const res = await fetch(API + path, { ...opt, headers: headers() });
    if (!res.ok) throw new Error(`GitHub ${res.status}: ${(await res.text()).slice(0, 160)}`);
    return res.json();
  }
  async function findGist() {
    if (Store.settings.gistId) return Store.settings.gistId;
    const list = await call('/gists?per_page=100');
    const g = list.find(x => x.files && x.files[FILE]);
    if (g) Store.set('gistId', g.id);
    return g ? g.id : '';
  }
  return {
    async push() {
      const content = JSON.stringify(Store.exportObj());
      const id = await findGist();
      const body = JSON.stringify({ description: DESC, files: { [FILE]: { content } } });
      if (id) { await call('/gists/' + id, { method: 'PATCH', body }); return id; }
      const g = await call('/gists', { method: 'POST', body: JSON.stringify({ description: DESC, public: false, files: { [FILE]: { content } } }) });
      Store.set('gistId', g.id);
      return g.id;
    },
    async pull() {
      const id = await findGist();
      if (!id) throw new Error('Chưa có bản đồng bộ nào trên GitHub. Hãy bấm "Đẩy lên" ở máy kia trước.');
      const g = await call('/gists/' + id);
      const f = g.files[FILE];
      if (!f) throw new Error('Gist không chứa ' + FILE);
      let content = f.content;
      if (f.truncated) content = await (await fetch(f.raw_url)).text();
      const obj = JSON.parse(content);
      Store.importObj(obj);
      return obj.updatedAt;
    },
    _t: null, _dirty: false,
    onLocalChange() {
      if (!Store.settings.autoSync || !Store.settings.gistToken || !navigator.onLine) return;
      this._dirty = true;
      clearTimeout(this._t);
      this._t = setTimeout(() => this.flush(), 15000);
    },
    async flush() {
      if (!this._dirty || !Store.settings.autoSync || !Store.settings.gistToken || !navigator.onLine) return;
      this._dirty = false; clearTimeout(this._t);
      try { await this.push(); } catch (_) { this._dirty = true; }
    },
    async autoPull() {
      if (!Store.settings.autoSync || !Store.settings.gistToken || !navigator.onLine) return false;
      try {
        const id = await findGist();
        if (!id) return false;
        const g = await call('/gists/' + id);
        const f = g.files[FILE]; if (!f) return false;
        let content = f.content;
        if (f.truncated) content = await (await fetch(f.raw_url)).text();
        const obj = JSON.parse(content);
        if ((obj.updatedAt || 0) > (Store.data.updatedAt || 0) + 2000) {
          Store.importObj(obj);
          Store.data.updatedAt = obj.updatedAt;
          Store.save(true);
          return true;
        }
      } catch (_) {}
      return false;
    }
  };
})();
