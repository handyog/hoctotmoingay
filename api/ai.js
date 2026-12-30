function safeParseStudyGuideJSON(rawText) {
    let cleaned = String(rawText || '').trim()
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();
    const firstBrace = cleaned.indexOf('{');
    if (firstBrace > 0) cleaned = cleaned.slice(firstBrace);
    // 1. Direct parse
    try { return JSON.parse(cleaned); } catch (e) {}
    // 2. Fix common trailing commas before } or ]
    const noTrailing = cleaned.replace(/,\s*([}\]])/g, '$1');
    try { return JSON.parse(noTrailing); } catch (e) {}
    // 3. Recover truncated JSON cleanly: salvage mindmap + every complete quiz object!
    const quizIdx = noTrailing.indexOf('"quiz"');
    if (quizIdx > 0) {
        const arrStart = noTrailing.indexOf('[', quizIdx);
        if (arrStart > quizIdx) {
            const prefix = noTrailing.slice(0, arrStart + 1);
            const rest = noTrailing.slice(arrStart + 1);
            // Walk character-by-character to find end of each complete top-level object inside quiz array
            let depth = 0, inStr = false, esc = false, lastCompleteEnd = -1;
            for (let i = 0; i < rest.length; i++) {
                const ch = rest[i];
                if (inStr) {
                    if (esc) { esc = false; }
                    else if (ch === '\\') { esc = true; }
                    else if (ch === '"') { inStr = false; }
                } else {
                    if (ch === '"') inStr = true;
                    else if (ch === '{') depth++;
                    else if (ch === '}') {
                        depth--;
                        if (depth === 0) lastCompleteEnd = i;
                    } else if (ch === ']' && depth === 0) {
                        break;
                    }
                }
            }
            if (lastCompleteEnd > 0) {
                const salvaged = prefix + rest.slice(0, lastCompleteEnd + 1) + ']}';
                try { return JSON.parse(salvaged); } catch (e) {}
            }
        }
    }
    throw new Error('Dữ liệu AI trả về quá dài bị cắt giữa chừng. Bạn hãy thử bấm lại 1 lần nữa nhé!');
}

// Vercel Serverless Function: POST /api/ai
// HOCTOTMOINGAY V2.8 — Shared AI backend for ALL students (API key stays 100% secret on Vercel).
// Required Vercel Environment Variable: AI_API_KEY (from Google AI Studio)
// Optional: AI_MODEL (defaults to gemini-3.5-flash-lite with automatic fallback)

const SYSTEM_PROMPTS = {
  socratic_tutor: (ctx) => {
    const subj = ctx.subject || 'các môn THPT';
    const goal = ctx.targetRankGoal || 'Giỏi';
    const lvl = Number(ctx.hintLevel || 1);
    const guideRule = lvl >= 4
      ? 'Học sinh đã mở khóa lời giải đầy đủ: hãy giải chi tiết từng bước, nêu đáp án đúng và chia sẻ mẹo phòng thi.'
      : 'Nếu học sinh đưa ra đáp án (vd: "câu 1 là A"), HÃY kiểm tra đúng/sai ngay và giải thích ngắn gọn. Nếu hỏi cụ thể câu nào, trích đúng nội dung câu đó từ đề bài (nếu có), giải thích kiến thức + công thức + bước gợi ý rõ ràng, KHÔNG trả lời chung chung.';
    return `Bạn là Gia Sư Rồng Thông Thái trên HOCTOTMOINGAY (Việt Nam), chuyên môn ${subj}, mục tiêu học sinh là ${goal}. Trả lời bằng tiếng Việt rõ ràng, thân thiện, dễ hiểu. TUYỆT ĐỐI KHÔNG dùng mã LaTeX kiểu $...$, \\text{}, \\rightarrow, \\Delta; hãy viết ký hiệu Unicode đẹp như H₂, I₂, CO₃²⁻, H⁺, ⇌, →, ΔrH⁰, x², x³, ≤, ≥, ×, ÷. ${guideRule}`;
  },
  debug_handwriting: (ctx) =>
    `Bạn là chuyên gia chấm bài ${ctx.subject || 'THPT'} trên HOCTOTMOINGAY. Soi kỹ bài làm / ảnh học sinh gửi, chỉ ra chính xác lỗi sai đầu tiên (hoặc chấm bài tự luận theo thang điểm/10), giải thích rõ và hướng dẫn sửa. Dùng ký hiệu Unicode đẹp, không dùng LaTeX $...$.`,
  study_guide_analyze: () =>
    `Bạn là AI gia sư ôn thi THPT trên HOCTOTMOINGAY (GDPT 2018). Phân tích và GIẢI ĐẦY ĐỦ TOÀN BỘ đề thi / đề cương học sinh gửi (KHÔNG bỏ sót câu nào, đủ cả 4 dạng: Trắc nghiệm, Đúng/Sai, Trả lời ngắn, Tự luận!).
Trả về ĐÚNG 1 đối tượng JSON hợp lệ:
{
  "mindmap": {
    "center": "Tên đề thi / chuyên đề chính",
    "branches": [
      { "title": "Mảng kiến thức", "priority": "Ăn điểm nhanh"|"Trọng tâm"|"Dễ mất điểm", "time": "25%", "points": ["Ý chính 1", "Công thức 2"] }
    ]
  },
  "strategy": "Tóm tắt chiến lược làm bài",
  "quiz": [
    { "type": "mcq", "q": "...", "options": ["A", "B", "C", "D"], "correct": 0, "explain": "..." },
    { "type": "tf", "q": "...", "statements": [{ "label": "a", "text": "...", "answer": true }, { "label": "b", "text": "...", "answer": false }, { "label": "c", "text": "...", "answer": true }, { "label": "d", "text": "...", "answer": false }], "explain": "..." },
    { "type": "short", "q": "...", "answer": "0,25", "explain": "..." },
    { "type": "essay", "q": "...", "answer": "Lời giải mẫu từng bước", "explain": "Thang điểm / ý chính" }
  ]
}
YÊU CẦU: Trích xuất ĐẦY ĐỦ 100% mọi câu trong đề (không giới hạn số câu). Dùng Unicode đẹp (H₂O, CO₃²⁻, H⁺, ⇌, →), KHÔNG dùng LaTeX $...$.`,
  feynman_roleplay: () =>
    'Bạn đóng vai học sinh mới học trong Feynman Mode. Hỏi phản biện ngắn gọn về bản chất kiến thức. Từ lượt 3 trở đi chấm điểm hiểu bản chất (0–100%).',
  mascot_coach: () =>
    'Bạn là Linh Bảo Rồng Thông Thái phong cách Việt Nam hào hùng, ấm áp, cổ vũ học sinh ngắn gọn trong 1–2 câu.'
};

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const apiKey = (process.env.AI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(503).json({ error: 'Hệ thống AI chưa được cấu hình AI_API_KEY trên Vercel.' });
  }

  try {
    const { mode = 'socratic_tutor', messages = [], images = [], fileText = '', studentContext = {} } = req.body || {};
    const promptFn = SYSTEM_PROMPTS[mode] || SYSTEM_PROMPTS.socratic_tutor;
    const sysPrompt = promptFn(studentContext || {});

    const candidates = Array.from(new Set([
      process.env.AI_MODEL || 'gemini-3.8-flash',
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite'
    ]));

    const contents = [];
    if (mode === 'study_guide_analyze') {
      contents.push({
        role: 'user',
        parts: [{
          text: `Đề cương / đề thi học sinh gửi:\n\n${String(fileText || '').slice(0, 28000)}\n\nHãy lập sơ đồ tư duy ôn tập và trích xuất + giải TOÀN BỘ mọi câu hỏi trong đề đủ cả 4 dạng: Trắc nghiệm (mcq), Đúng/Sai (tf), Trả lời ngắn (short), Tự luận (essay). Không bỏ sót câu nào!`
        }]
      });
    } else {
      const list = Array.isArray(messages) && messages.length ? messages : [{ role: 'user', content: 'Hãy giúp mình bài này.' }];
      const doc = String(fileText || '').trim();
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        const role = m.role === 'assistant' ? 'model' : 'user';
        const parts = [];
        let txt = String(m.content || '');
        if (doc && i === 0 && role === 'user') {
          txt = `[NỘI DUNG ĐỀ BÀI / TÀI LIỆU ĐÃ ĐÍNH KÈM]:\n${doc.slice(0, 24000)}\n\n[CÂU HỎI CỦA HỌC SINH]:\n${txt}`;
        }
        if (txt) parts.push({ text: txt });
        if (i === list.length - 1 && Array.isArray(images)) {
          for (const dataUrl of images) {
            const match = String(dataUrl).match(/^data:([^;]+);base64,(.+)$/);
            if (match) parts.push({ inline_data: { mime_type: match[1], data: match[2] } });
          }
        }
        if (parts.length) contents.push({ role, parts });
      }
    }

    const body = {
      systemInstruction: { parts: [{ text: sysPrompt }] },
      contents,
      generationConfig: mode === 'study_guide_analyze'
        ? { temperature: 0.3, maxOutputTokens: 32768, responseMimeType: 'application/json' }
        : { temperature: 0.6, maxOutputTokens: 2048 }
    };

    let lastErr = 'Không thể kết nối AI.';
    for (let idx = 0; idx < candidates.length; idx++) {
      const model = candidates[idx];
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!r.ok) {
        let errTxt = `HTTP ${r.status}`;
        try {
          const ej = await r.json();
          if (ej && ej.error && ej.error.message) errTxt = ej.error.message;
        } catch (e) {}
        lastErr = errTxt;
        if (idx < candidates.length - 1 && (r.status === 503 || r.status === 429 || r.status === 404 || /high demand|overload|unavailable|no longer available/i.test(errTxt))) {
          await new Promise(resolve => setTimeout(resolve, 650));
          continue;
        }
        return res.status(r.status).json({ error: errTxt });
      }
      const json = await r.json();
      const outText = json?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim() || '';
      if (!outText) continue;

      if (mode === 'study_guide_analyze') {
        const parsed = safeParseStudyGuideJSON(outText);
        return res.status(200).json({
          provider: model.toUpperCase(),
          mindmap: parsed.mindmap || null,
          strategy: parsed.strategy || '',
          quiz: Array.isArray(parsed.quiz) ? parsed.quiz : []
        });
      }
      return res.status(200).json({ provider: model.toUpperCase(), reply: outText });
    }
    return res.status(503).json({ error: lastErr });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
