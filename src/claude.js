// Claude calls shared by the web app and the Telegram bot.
// Cheapest setup: Haiku 5.5 by default + prompt caching on the fixed system prompt and tool schema.
import { POSTER_SCHEMA, SYSTEM_PROMPT } from "./schema.js";
import { hubAI } from "./hub.js";
// Gắn nhãn bước cho Agent Hub (chỉ khi agent đã mở "run" – env là bản sao riêng)
export const hubTag = (env, step, label) => { if (env?.HUB_RUN) { env.HUB_STEP = step; env.HUB_LABEL = label; } };

const TOOL = { name: "poster_content", description: "Nội dung poster + bài đăng mạng xã hội", input_schema: POSTER_SCHEMA, cache_control: { type: "ephemeral" } };
const SYSTEM = [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }];
// Sửa bài: AI chỉ trả về những trường có thay đổi, không chép lại cả bài (trước đây ~15.000 token đầu ra mỗi lần sửa vài câu, hay bị cắt).
const PATCH_TOOL = { name: "poster_patch", input_schema: { ...POSTER_SCHEMA, required: [] }, cache_control: { type: "ephemeral" },
  description: "Các trường của poster CẦN THAY ĐỔI. Chỉ đưa vào những trường cấp cao nhất có sửa; mỗi trường đưa vào phải là giá trị mới ĐẦY ĐỦ (cả đối tượng, cả mảng, kể cả phần tử không đổi). Trường không sửa thì KHÔNG đưa vào, hệ thống giữ nguyên bản cũ." };

// cheap: Haiku (kiểm chứng, dò tin) · fast: Sonnet (soạn bài) · strong: Opus (Soạn kỹ)
export const modelFor = (env, quality) =>
  quality === "strong" ? env.CLAUDE_MODEL_STRONG || "claude-opus-5-5"
  : quality === "cheap" ? env.CLAUDE_MODEL_CHEAP || "claude-haiku-5-5"
  : env.CLAUDE_MODEL || "claude-sonnet-5-5";

// Khối "suy nghĩ" (thinking) bị ràng buộc với danh sách công cụ lúc tạo ra. Các agent tìm kiếm xong thường gọi bước
// tổng hợp với danh sách công cụ KHÁC → Claude báo "Invalid signature in thinking block". Bỏ khối suy nghĩ ở các lượt
// trợ lý đã có lời nhắn văn bản theo sau (không phải tool_result) – Claude cho phép bỏ ở các lượt đó; giữ nguyên khi
// đang tiếp tục lượt (pause_turn) hoặc đang trả kết quả công cụ.
const THINK = new Set(["thinking", "redacted_thinking"]);
export function stripStaleThinking(messages) {
  if (!Array.isArray(messages)) return messages;
  return messages.map((m, i) => {
    if (m.role !== "assistant" || !Array.isArray(m.content) || !m.content.some((b) => THINK.has(b?.type))) return m;
    const next = messages[i + 1];
    if (!next) return m;   // lượt đang tiếp tục
    const nextHasResult = Array.isArray(next.content) && next.content.some((b) => b?.type === "tool_result");
    if (nextHasResult) return m;
    const content = m.content.filter((b) => !THINK.has(b?.type));
    return { ...m, content: content.length ? content : [{ type: "text", text: "…" }] };
  });
}

// Trả lời chạm trần max_tokens khi đang gọi công cụ = nội dung bị cắt (công cụ rỗng hoặc thiếu trường).
// Gọi lại một lần với trần gấp đôi; vẫn bị cắt thì báo lỗi rõ ràng, không để bước sau dùng nội dung cụt.
const CUT_CAP = (model) => (/haiku/i.test(String(model || "")) ? 16000 : 48000);
async function callApi(env, body) {
  let msg = await callOnce(env, body);
  if (msg.stop_reason !== "max_tokens" || !(body.tools || []).some((t) => t.input_schema)) return msg;
  const cap = CUT_CAP(body.model);
  if ((body.max_tokens || 0) < cap) {
    msg = await callOnce(env, { ...body, max_tokens: Math.min(cap, body.max_tokens * 2) });
    if (msg.stop_reason !== "max_tokens") return msg;
  }
  throw Object.assign(new Error("AI viết quá dài nên bị cắt giữa chừng"), { cut: true });
}
// allowed_domains trùng tên miền thì Claude từ chối cả lời gọi → luôn lọc trùng
const cleanTools = (tools) => (tools || []).map((t) => (Array.isArray(t.allowed_domains) ? { ...t, allowed_domains: [...new Set(t.allowed_domains)] } : t));
async function callOnce(env, body) {
  body = { ...body, messages: stripStaleThinking(body.messages), ...(body.tools ? { tools: cleanTools(body.tools) } : {}) };
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Claude báo lỗi: ${data.error?.message || res.status}`);
  await hubAI(env, body.model, data.usage, env.HUB_LABEL);
  return data;
}

// Sonnet/Opus 5.5 trở lên: không nhận tool_choice "tool"/"any", luôn có suy nghĩ thích ứng (tính vào max_tokens).
// → đổi sang "auto" + dặn rõ trong lời nhắn; nếu model vẫn chưa gọi công cụ thì nhắc lại 1 lần.
const noForcedTools = (model) => !/haiku/i.test(String(model || ""));
const nudge = (name) => `\n\n[Yêu cầu bắt buộc: trả lời bằng cách gọi công cụ \`${name}\` đúng một lần, không viết câu trả lời dạng văn bản.]`;
function withNudge(messages, name) {
  const msgs = messages.map((m) => ({ ...m }));
  const last = msgs[msgs.length - 1];
  if (last && last.role === "user") {
    last.content = typeof last.content === "string" ? last.content + nudge(name)
      : [...last.content, { type: "text", text: nudge(name).trim() }];
  }
  return msgs;
}

export async function claude(env, body) {
  if (!env.ANTHROPIC_API_KEY) throw new Error("Chưa cấu hình ANTHROPIC_API_KEY");
  const forced = body.tool_choice && ["tool", "any"].includes(body.tool_choice.type) ? body.tool_choice : null;
  if (!noForcedTools(body.model)) return callApi(env, body);
  const req = { ...body, max_tokens: Math.max(body.max_tokens || 0, 16000) }; // chừa chỗ cho phần suy nghĩ
  if (!forced) return callApi(env, req);
  const name = forced.name || (body.tools || []).find((t) => t.name && !t.type)?.name || "";
  req.tool_choice = { type: "auto" };
  req.messages = withNudge(body.messages, name);
  const first = await callApi(env, req);
  const called = first.content?.some((b) => b.type === "tool_use" && (!forced.name || b.name === forced.name));
  if (called || first.stop_reason === "pause_turn") return first;
  // Nhắc lại một lần trong cùng hội thoại (giữ nguyên các khối suy nghĩ đã trả về)
  return callApi(env, { ...req, messages: [...req.messages, { role: "assistant", content: first.content }, { role: "user", content: `Gọi công cụ \`${name}\` ngay bây giờ với đầy đủ nội dung.` }] });
}

// parts: [{kind:"pdf"|"image"|"text", name, mediaType, data}]
export function sourceBlocks(parts, extra) {
  const blocks = [];
  let text = "";
  for (const p of parts || []) {
    if (p.kind === "pdf") blocks.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: p.data } });
    else if (p.kind === "image") blocks.push({ type: "image", source: { type: "base64", media_type: p.mediaType || "image/jpeg", data: p.data } });
    else if (p.kind === "text") text += `<tai_lieu ten="${String(p.name || "").replace(/"/g, "")}">\n${p.data}\n</tai_lieu>\n`;
  }
  blocks.push({ type: "text", text: (text + (extra || "")).trim() || "Soạn poster từ tài liệu đính kèm." });
  return blocks;
}

const toolInput = (msg) => {
  const b = msg.content.find((x) => x.type === "tool_use");
  if (!b) throw new Error("Claude không trả về nội dung poster");
  return b.input;
};

// Bản viết lại (biên tập/hội đồng/sửa) đôi khi bỏ sót trường (vd decision, facts, tiktok_caption) → poster trống ô, video lỗi.
// Lấy lại trường còn thiếu từ bản trước; điền chú thích TikTok nếu vẫn trống.
const blank = (v) => v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length) ||
  (typeof v === "object" && !Array.isArray(v) && !Object.values(v).some((x) => !blank(x)));
export function fillMissing(next, prev) {
  if (!next || typeof next !== "object") return prev;
  const out = { ...next };
  for (const [k, v] of Object.entries(prev || {})) {
    if (blank(out[k]) && !blank(v)) out[k] = v;
    else if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k]))
      for (const [kk, vv] of Object.entries(v)) if (blank(out[k][kk]) && !blank(vv)) out[k] = { ...out[k], [kk]: vv };
  }
  return ensureCaptions(out);
}
export function ensureCaptions(c) {
  if (!c || typeof c !== "object") return c;
  const tags = (c.hashtags || []).map((t) => (String(t).startsWith("#") ? t : "#" + t)).join(" ");
  if (blank(c.tiktok_caption)) c.tiktok_caption = [c.story_hook || [c.title_line1, c.title_line2].filter(Boolean).join(" "), tags].filter(Boolean).join("\n\n").slice(0, 2000);
  if (blank(c.youtube_title)) c.youtube_title = [c.title_line1, c.title_line2].filter(Boolean).join(" ").slice(0, 95);
  return c;
}

const PAGES_RULE = {
  auto: "",
  "1": "\nYêu cầu: poster đúng 1 trang, để `extra_pages` rỗng.\n",
  "2": "\nYêu cầu: bộ poster đúng 2 trang (1 trang bổ sung trong `extra_pages`).\n",
  "3": "\nYêu cầu: bộ poster đúng 3 trang (2 trang bổ sung trong `extra_pages`).\n",
};

export async function factCheck(env, parts, note) {
  const msg = await claude(env, {
    model: modelFor(env, "cheap"), max_tokens: 1500,
    system: "Bạn là chuyên viên pháp chế Thuế – Doanh nghiệp tại Việt Nam. Kiểm chứng ngắn gọn bằng tìm kiếm web.",
    tools: [{ type: "web_search_20250305", name: "web_search", max_uses: Number(env.WEB_SEARCH_MAX || 3) }],
    messages: [{ role: "user", content: sourceBlocks(parts,
      (note ? `Ghi chú của người gửi: ${note}\n\n` : "") +
      "Kiểm chứng số hiệu văn bản, ngày ban hành/hiệu lực, mức phạt, thời hạn trong tài liệu. " +
      "Trả lời gạch đầu dòng ngắn: điểm nào khớp, điểm nào sai/khác (kèm URL nguồn), điểm nào không tìm thấy.") }],
  });
  return msg.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
}

export async function generateContent(env, { parts, note = "", verify = true, quality = "fast", pages = "auto", recentStyles = [] }) {
  hubTag(env, "draft", "Kiểm chứng nguồn trên web");
  const checks = verify ? await factCheck(env, parts, note) : "";
  hubTag(env, "draft", "Soạn bản nháp");
  let extra = PAGES_RULE[pages] || "";
  if (note) extra += `\nGhi chú/yêu cầu của người gửi: ${note}\n`;
  if (env.STRATEGY_NOTES) extra += `\nĐịnh hướng nội dung tuần này (từ tự đánh giá): ${env.STRATEGY_NOTES}\n`;
  if (env.TREND_NOTES) extra += `\nXu hướng tuần này (Agent tự nghiên cứu) – dùng để chọn câu mở story_hook, tiêu đề, từ khoá; không đưa thông tin chưa kiểm chứng vào bài:\n${env.TREND_NOTES}\n`;
  if (recentStyles.length) extra += `\nMẫu poster vừa dùng gần đây (mới nhất trước): ${recentStyles.join(", ")}.\n`;
  if (checks) extra += `\n<ghi_chu_kiem_chung>\n${checks}\n</ghi_chu_kiem_chung>\n`;
  const msg = await claude(env, {
    model: modelFor(env, quality), max_tokens: 24000, system: SYSTEM, tools: [TOOL],
    tool_choice: { type: "tool", name: "poster_content" },
    messages: [{ role: "user", content: sourceBlocks(parts, extra) }],
  });
  let content = ensureCaptions(toolInput(msg));
  const draft = { title: [content.title_line1, content.title_line2].filter(Boolean).join(" "), caption: String(content.facebook_caption || "").split("\n")[0] };
  hubTag(env, "editor", "Tổng biên tập chấm & viết lại");
  let usage = msg.usage;
  if (env.EDITOR_PASS !== "0") {
    try { const ed = await editorPass(env, content, checks, quality); content = fillMissing(ed.content, content); usage = { draft: usage, editor: ed.usage }; }
    catch (e) { console.log("editorPass lỗi, giữ bản nháp:", e.message); }
  }
  if (pages === "1") content.extra_pages = [];
  content.extra_pages = (content.extra_pages || []).slice(0, 2);
  return { content, checks, usage, draft };
}

export async function reviseContent(env, content, instruction, quality = "fast") {
  const msg = await claude(env, {
    model: modelFor(env, quality), max_tokens: 24000, system: SYSTEM, tools: [PATCH_TOOL],
    tool_choice: { type: "tool", name: "poster_patch" },
    messages: [{ role: "user", content:
      "Nội dung poster hiện tại (JSON):\n" + JSON.stringify(content) +
      `\n\nSửa theo yêu cầu sau:\n${instruction}` +
      "\n\nGọi poster_patch đúng một lần, chỉ gồm các trường cần đổi (mỗi trường ghi đầy đủ giá trị mới). Rà hết các trường có nhắc tới chi tiết bị sửa (tiêu đề, ô nổi bật, ý chính, việc cần làm, bài Facebook, chú thích TikTok, YouTube, trang phụ) để bài không tự mâu thuẫn. Sửa câu chữ tiếng Việt nào có bản tiếng Anh thì đưa cả trường `en` đã cập nhật." }],
  });
  return fillMissing(toolInput(msg), content);
}

// Vòng 2 "Tổng biên tập": chấm bản nháp theo checklist rồi viết lại cho rõ, cuốn hút hơn.
const EDITOR_RULES = `Bạn là TỔNG BIÊN TẬP fanpage THT Audit. Mục tiêu fanpage: chủ doanh nghiệp, kế toán dừng lướt, đọc hết, lưu lại và chia sẻ – tăng tương tác tự nhiên, không quảng cáo.
Nhận bản nháp poster (JSON). Tự chấm theo checklist, rồi VIẾT LẠI toàn bộ và gọi poster_content đúng một lần:
1. Dừng lướt: tiêu đề có con số/hạn chót/hệ quả rõ, ≤ 12 từ mỗi dòng; nghĩ 3 phương án theo các công thức tiêu đề rồi chọn phương án mạnh nhất.
2. Hiểu trong 3 giây: mỗi ý một câu, bỏ chữ thừa, không văn hành chính, không lặp ý giữa các ô.
3. Con số nổi bật: số tiền, %, ngày được đưa lên đầu câu hoặc ô nổi bật; ghi đúng như nguồn.
4. Làm được ngay: phần việc cần làm bắt đầu bằng động từ, cụ thể ai – làm gì – trước ngày nào.
5. Đúng: TUYỆT ĐỐI không thêm số liệu, số hiệu, ngày tháng không có trong bản nháp hoặc ghi chú kiểm chứng; nếu ghi chú kiểm chứng báo sai thì sửa theo nguồn.
6. Bài Facebook: câu đầu là móc câu (câu hỏi hoặc con số), 350–650 ký tự, kết bằng 1 câu hỏi mở mời bình luận (vd "Doanh nghiệp anh/chị đã chuẩn bị chưa?"), không chèn liên hệ/QR/lời mời hỗ trợ.
7. Song ngữ: cập nhật trường "en" khớp với bản tiếng Việt sau khi sửa (cùng số ý, cùng thứ tự), tiếng Anh ngắn gọn, chuyên nghiệp.
Giữ nguyên cấu trúc trường, số trang (extra_pages) và các trường không cần sửa.`;

export async function editorPass(env, draft, checks = "", quality = "fast") {
  const msg = await claude(env, {
    model: modelFor(env, quality), max_tokens: 24000,
    system: [...SYSTEM, { type: "text", text: EDITOR_RULES }],
    tools: [TOOL], tool_choice: { type: "tool", name: "poster_content" },
    messages: [{ role: "user", content:
      "Bản nháp (JSON):\n" + JSON.stringify(draft) +
      (checks ? `\n\n<ghi_chu_kiem_chung>\n${checks}\n</ghi_chu_kiem_chung>` : "") +
      "\n\nHãy biên tập lại theo checklist." }],
  });
  const content = toolInput(msg);
  content.extra_pages = content.extra_pages || draft.extra_pages || [];
  return { content, usage: msg.usage };
}
