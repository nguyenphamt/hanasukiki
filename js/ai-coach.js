'use strict';
/* =========================================================
   ai-coach.js — Kết nối Google AI Studio (Gemini) / Groq Free API
   API key chỉ lưu trong localStorage của máy bạn, không ghi vào mã nguồn.
   ========================================================= */
const AI = (() => {
  const s = () => Store.settings;

  function readyChat() { return s().provider === 'groq' ? !!s().groqKey : !!s().geminiKey; }
  function providerName() { return s().provider === 'groq' ? 'Groq' : 'Gemini'; }

  async function gemini(messages, system, json) {
    const model = s().geminiModel || 'gemini-3.5-flash-lite';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(s().geminiKey)}`;
    const body = {
      contents: messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      generationConfig: { temperature: 0.8, ...(json ? { responseMimeType: 'application/json' } : {}) }
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error('Gemini ' + res.status + ': ' + ((data.error && data.error.message) || 'lỗi không rõ'));
    const c = data.candidates && data.candidates[0];
    const text = c && c.content && c.content.parts ? c.content.parts.map(p => p.text || '').join('') : '';
    if (!text) throw new Error('Gemini không trả về nội dung' + (c && c.finishReason ? ' (' + c.finishReason + ')' : ''));
    return text;
  }

  async function groq(messages, system, json) {
    const body = {
      model: s().groqModel || 'llama-3.3-70b-versatile',
      temperature: 0.8,
      messages: [...(system ? [{ role: 'system', content: system }] : []), ...messages]
    };
    if (json) body.response_format = { type: 'json_object' };
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + s().groqKey },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error('Groq ' + res.status + ': ' + ((data.error && data.error.message) || 'lỗi không rõ'));
    return data.choices[0].message.content;
  }

  async function chat(messages, { system = '', json = false } = {}) {
    if (!readyChat()) throw new Error('Chưa nhập API key. Vào Cài đặt → AI.');
    return s().provider === 'groq' ? groq(messages, system, json) : gemini(messages, system, json);
  }

  function parseJSON(text) {
    let t = String(text).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    try { return JSON.parse(t); } catch (_) {}
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error('AI trả về dữ liệu không đúng JSON');
  }
  async function chatJSON(messages, opt = {}) {
    const text = await chat(messages, { ...opt, json: true });
    return parseJSON(text);
  }

  /* ---------- Prompt ---------- */
  function rolePlaySystem(lang, scenario) {
    if (lang === 'ja') return `You are a kind Japanese person role-playing this situation: "${scenario}".
The learner is Vietnamese, an absolute beginner in Japanese (target JLPT N5). Speak VERY simple, polite Japanese (です/ます), 1–2 short sentences per turn, N5 vocabulary only. Ask a simple question to keep the conversation going. The learner may answer in Japanese, romaji, English or Vietnamese — always reply in simple Japanese.
Do NOT correct mistakes during the conversation.
Respond ONLY with JSON: {"reply":"Japanese text with kanji","kana":"full reading in hiragana/katakana","romaji":"Hepburn romaji","vi":"Vietnamese translation","notes":"Giải thích rất ngắn bằng tiếng Việt về trợ từ (は, を, に, で, が...) và 1-2 từ mới trong câu"}`;
    return `You are a friendly native English speaker role-playing this situation: "${scenario}".
The learner is Vietnamese (around TOEIC 700). They understand grammar but struggle with real-life listening and speaking fluently. Speak naturally like a real person: contractions, common phrasal verbs, everyday idioms — but keep each turn short (1–3 sentences) and end with a question or prompt to keep them talking.
Do NOT correct mistakes during the conversation.
Respond ONLY with JSON: {"reply":"your English line","vi":"Vietnamese translation"}`;
  }

  function feedbackPrompt(lang, transcript) {
    const target = lang === 'ja' ? 'Japanese (beginner N5)' : 'English (natural spoken)';
    return `Below is a role-play conversation where "Learner" is practising ${target}.
Review ONLY the Learner's lines. For each line that is unnatural, wrong or too literal (translated from Vietnamese), suggest a more natural version a native speaker would actually say. Skip lines that are already fine. Maximum 8 items.
Respond ONLY with JSON:
{"summary":"Nhận xét chung 2-3 câu bằng tiếng Việt (điểm tốt + điểm cần cải thiện)","items":[{"you":"câu gốc của Learner","better":"câu tự nhiên hơn","why":"giải thích ngắn bằng tiếng Việt"}],"phrases":["3-5 cụm từ hữu ích nên học thuộc cho tình huống này"]}

Conversation:
${transcript}`;
  }

  function lessonPrompt(lang, topic) {
    if (lang === 'ja') return `Create a beginner (JLPT N5) Japanese survival lesson for a Vietnamese learner on the topic: "${topic}".
Respond ONLY with JSON:
{"title":"Tên bài ngắn bằng tiếng Việt",
 "phrases":[{"f":"Japanese sentence where EVERY kanji word is written as {kanji|hiragana reading}, e.g. お{疲|つか}れ{様|さま}です","r":"Hepburn romaji","vi":"Vietnamese meaning","n":"short Vietnamese note on grammar/particles (optional)"}],
 "roleplay":"one-sentence English description of a role-play scenario for practising this topic"}
Give exactly 10 useful, natural, polite phrases that a real person would need in this situation.`;
    return `Create a practical spoken-English lesson for a Vietnamese learner (TOEIC ~700) on the topic: "${topic}".
Respond ONLY with JSON:
{"title":"Tên bài ngắn bằng tiếng Việt",
 "listen":[{"text":"natural sentence","blank":"an exact substring of text that contains connected speech","said":"how a native actually pronounces it (e.g. lemme, gonna, whaddaya, flap t)","anatomy":["Giải thích bằng tiếng Việt từng hiện tượng nối âm / nuốt âm"],"vi":"Vietnamese meaning"}],
 "shadow":[{"text":"natural sentence to shadow","vi":"Vietnamese meaning"}],
 "reflex":[{"vi":"Vietnamese idea the learner must say","formal":"polite / office English","casual":"casual everyday English"}],
 "roleplay":"one-sentence English description of a role-play scenario"}
Give 10 listen items, 6 shadow items and 8 reflex items. Use natural, high-frequency spoken English.`;
  }

  /* ---------- Nhận diện giọng nói online (khi máy không có dịch vụ Google) ---------- */
  async function blobToB64(blob) {
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  async function transcribe(blob, lang) {
    const code = String(lang).slice(0, 2);
    if (s().groqKey) {
      const fd = new FormData();
      fd.append('file', blob, 'speech.webm');
      fd.append('model', 'whisper-large-v3-turbo');
      fd.append('language', code);
      fd.append('response_format', 'json');
      const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST', headers: { Authorization: 'Bearer ' + s().groqKey }, body: fd
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error('Groq ' + res.status + ': ' + ((data.error && data.error.message) || ''));
      return data.text || '';
    }
    if (!s().geminiKey) throw new Error('Chưa có API key');
    const model = s().geminiModel || 'gemini-3.5-flash-lite';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(s().geminiKey)}`;
    const langName = code === 'ja' ? 'Japanese' : code === 'vi' ? 'Vietnamese' : 'English';
    const body = {
      contents: [{ role: 'user', parts: [
        { inline_data: { mime_type: (blob.type || 'audio/webm').split(';')[0], data: await blobToB64(blob) } },
        { text: `Transcribe this short ${langName} speech exactly as spoken. Output ONLY the transcript text, no quotes, no explanation. If there is no speech, output nothing.` }
      ] }],
      generationConfig: { temperature: 0 }
    };
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error('Gemini ' + res.status + ': ' + ((data.error && data.error.message) || ''));
    const c = data.candidates && data.candidates[0];
    return c && c.content && c.content.parts ? c.content.parts.map(p => p.text || '').join('') : '';
  }

  function lookupPrompt(lang, text) {
    if (lang === 'ja') return `Analyze this Japanese word, phrase or sentence for a Vietnamese learner (beginner N5): "${text}".
Respond ONLY with JSON:
{"word":"original Japanese text","reading":"furigana or hiragana reading","romaji":"Hepburn romaji","vi":"Vietnamese meaning","nuance":"Giải thích ngắn gọn bằng tiếng Việt về từng trợ từ (は, を, に, で, が...) và cách dùng thực tế","examples":[{"text":"short Japanese example","reading":"romaji","vi":"Vietnamese translation"}]}`;
    return `Analyze this English word, phrase or sentence for a Vietnamese learner (TOEIC ~700, US English): "${text}".
Respond ONLY with JSON:
{"word":"original English word/phrase","ipa":"US IPA pronunciation like /dɪˈmaɪz/ (if sentence, key connected-speech pronunciation)","vi":"Vietnamese meaning","nuance":"Giải thích ngắn gọn bằng tiếng Việt về sắc thái (công sở / đời thường), nối âm hoặc cách dùng tự nhiên","examples":[{"text":"natural English example","vi":"Vietnamese translation"}]}`;
  }

  function podcastPrompt(lang, level, topic, words) {
    const wList = (words || []).filter(Boolean).slice(0, 12).join(', ');
    if (lang === 'ja') return `Write a natural 2-person Japanese podcast dialogue (10-14 turns alternating A and B) at ${level} level about "${topic}".
Weave these target words naturally if provided: ${wList || 'common daily words'}.
Keep each line 1-2 short natural sentences suitable for listening practice.
Respond ONLY with JSON:
{"title":"Tiêu đề ngắn bằng tiếng Việt","summary":"Tóm tắt 1 câu bằng tiếng Việt","usedWords":["từ đã cài"],"lines":[{"sp":"A","name":"Kenji","text":"Japanese sentence","reading":"Hepburn romaji","vi":"Vietnamese translation"}]}`;
    return `Write a natural 2-person US English podcast dialogue (10-14 turns alternating A and B) at ${level} level about "${topic}".
Weave these target words naturally if provided: ${wList || 'natural office/daily phrases'}.
Keep each line 1-2 natural spoken sentences (conversational contractions, realistic rhythm).
Respond ONLY with JSON:
{"title":"Tiêu đề ngắn bằng tiếng Việt","summary":"Tóm tắt 1 câu bằng tiếng Việt","usedWords":["từ đã cài"],"lines":[{"sp":"A","name":"Alex","text":"English sentence","reading":"","vi":"Vietnamese translation"}]}`;
  }

  async function test() {
    const t = await chat([{ role: 'user', content: 'Reply with exactly: OK' }]);
    return t.trim().slice(0, 60);
  }

  return { ready: readyChat, anyKey: () => !!(s().geminiKey || s().groqKey), transcribe, providerName, chat, chatJSON, parseJSON, rolePlaySystem, feedbackPrompt, lessonPrompt, lookupPrompt, podcastPrompt, test };
})();
