// 🤝 CLAUDE × GEMINI THỐNG NHẤT NỘI DUNG (Thư tư vấn, Cẩm nang, Bản tin chuyên sâu, Bản tin Kế toán – Thuế)
// Vòng lặp: 🔷 Gemini (chuyên gia độc lập, Google Search) góp ý → 🟠 Claude xét từng ý (tra nguồn chính thức nếu cần)
//   → ý nào Claude đồng ý thì sửa ngay → Gemini xem lại bản đã sửa → … cho tới khi Gemini "đạt" hoặc Claude không còn đồng ý ý nào.
// Ý hai bên đã thống nhất: tự sửa, không hỏi anh. Chỉ ý còn bất đồng mới đưa anh quyết (kèm lý do của mỗi bên).
import { claude, modelFor } from "./claude.js";
import { AGENT_DOMAINS } from "./agent.js";
import { expertOpinion, geminiOn } from "./gemini.js";

const TYPE = { sai_phap_ly: "Pháp lý", thieu: "Thiếu", dien_dat: "Diễn đạt", rui_ro: "Rủi ro" };

const ADJ_TOOL = {
  name: "adjudicate",
  description: "Kết luận với từng góp ý của Gemini",
  input_schema: { type: "object", properties: { items: { type: "array", items: { type: "object", properties: {
    n: { type: "integer", description: "Số thứ tự góp ý" },
    decision: { type: "string", enum: ["accept", "reject"], description: "accept = đồng ý và sẽ sửa; reject = không đồng ý" },
    reason: { type: "string", description: "Lý do ngắn (≤ 30 từ); reject phải có căn cứ (điều, văn bản, nguồn)" },
    instruction: { type: "string", description: "Nếu accept: chỉ dẫn sửa cụ thể vào văn bản" },
  }, required: ["n", "decision", "reason"] } } }, required: ["items"] },
};

async function adjudicate(env, kind, text, issues) {
  const tools = [{ type: "web_search_20250305", name: "web_search", max_uses: Number(env.CONSENSUS_SEARCH_MAX || 4), allowed_domains: [...new Set([...AGENT_DOMAINS, "thuvienphapluat.vn", "luatvietnam.vn"])] }, ADJ_TOOL];
  const system = `Bạn là tác giả – biên tập viên của Công ty TNHH Kiểm toán và Tư vấn THT, chịu trách nhiệm bản "${kind}" gửi Giám đốc, Kế toán trưởng khách hàng.
Một chuyên gia độc lập (Gemini) đã góp ý. Xét TỪNG ý một cách khách quan:
- accept nếu góp ý đúng và làm văn bản chính xác, đầy đủ, rõ hơn (ý pháp lý: kiểm chứng bằng web_search trên nguồn chính thức trước khi chấp nhận);
- reject nếu góp ý sai, không có căn cứ, trái quy định hiện hành, hoặc làm văn bản dài/rối không cần thiết – nêu lý do có căn cứ.
Không cố bảo vệ bản nháp; mục tiêu là văn bản đúng và tốt nhất. Gọi adjudicate đúng một lần, đủ mọi ý.`;
  const user = `Văn bản hiện tại:\n${text.slice(0, 16000)}\n\nGóp ý của Gemini:\n${issues.map((x, i) => `${i + 1}. [${TYPE[x.type] || x.type}] ${x.detail}${x.fix ? ` → Đề xuất: ${x.fix}` : ""}${x.source ? ` (${x.source})` : ""}`).join("\n")}`;
  let messages = [{ role: "user", content: user }];
  for (let t = 0; t < 4; t++) {
    const msg = await claude(env, { model: modelFor(env, env.CONSENSUS_QUALITY || "strong"), max_tokens: 8000, system, tools, messages });
    const r = msg.content.find((b) => b.type === "tool_use" && b.name === "adjudicate")?.input;
    if (r) return r.items || [];
    messages = [...messages, { role: "assistant", content: msg.content }];
    if (msg.stop_reason === "pause_turn") continue;
    messages.push({ role: "user", content: "Gọi adjudicate ngay." });
  }
  return [];
}

// kind: tên loại văn bản · doc: nội dung · pub(doc): phần công bố gửi Gemini (không dữ liệu khách hàng, không ghi chú nội bộ)
// revise(env, doc, instruction) → doc mới · budgetMs: giới hạn thời gian (Queue tối đa 15 phút) · maxRounds
export async function consensusReview(env, { kind, doc, pub = (d) => d, revise, budgetMs = 5 * 60e3, maxRounds = 3 }) {
  const out = { agreed: [], disagreed: [], rounds: 0, verdict: null, summary: "", stopped: "" };
  if (!geminiOn(env) || env.CONSENSUS_ENABLED === "0") return { doc, consensus: null };
  const t0 = Date.now(); let cur = doc;
  for (let round = 1; round <= maxRounds; round++) {
    if (Date.now() - t0 > budgetMs) { out.stopped = "hết thời gian"; break; }
    let op = null;
    try { op = await expertOpinion(env, kind, pub(cur)); } catch (_) {}
    if (!op) { out.stopped = out.rounds ? "" : "Gemini không phản hồi"; break; }
    out.rounds = round; out.verdict = op.verdict; out.summary = op.summary;
    if (!op.issues.length) break;                                       // Gemini: đạt
    const seen = new Set(out.disagreed.map((x) => x.detail));
    const issues = op.issues.filter((x) => !seen.has(x.detail));       // ý đã bác ở vòng trước thì không xét lại
    if (!issues.length) break;
    let adj = [];
    try { adj = await adjudicate(env, kind, JSON.stringify(pub(cur)), issues); } catch (_) {}
    const acc = [];
    for (const a of adj) {
      const is = issues[a.n - 1]; if (!is) continue;
      if (a.decision === "accept") { acc.push({ ...is, how: a.instruction || is.fix, round }); }
      else out.disagreed.push({ ...is, reason: a.reason, round });
    }
    if (!acc.length) break;                                             // không còn ý nào đồng ý → dừng
    if (Date.now() - t0 > budgetMs + 60e3) { out.disagreed.push(...acc.map((x) => ({ ...x, reason: "Đồng ý nhưng hết thời gian sửa – anh bấm ✏️ Sửa nếu cần" }))); out.stopped = "hết thời gian"; break; }
    try { cur = await revise(env, cur, acc.map((x) => `- ${x.how}`).join("\n")); out.agreed.push(...acc); }
    catch (_) { out.disagreed.push(...acc.map((x) => ({ ...x, reason: "Đồng ý nhưng sửa tự động bị lỗi" }))); break; }
  }
  return { doc: cur, consensus: out };
}

export function consensusText(c) {
  if (!c) return "";
  const lines = [`🤝 Claude × Gemini rà soát ${c.rounds} vòng – Gemini kết luận cuối: ${c.verdict === "dat" ? "✅ đạt" : "cần xem lại"}${c.summary ? ` (${c.summary})` : ""}`];
  if (c.agreed.length) lines.push(`✍️ Đã thống nhất và tự sửa ${c.agreed.length} ý:\n${c.agreed.slice(0, 6).map((x) => `• [${TYPE[x.type] || x.type}] ${x.detail}`).join("\n")}`);
  if (c.disagreed.length) lines.push(`⚖️ Chưa thống nhất – anh quyết (bấm ✏️ Sửa nếu theo Gemini):\n${c.disagreed.slice(0, 5).map((x) => `• Gemini: ${x.detail}${x.fix ? ` → ${x.fix}` : ""}\n  Claude: ${x.reason}`).join("\n")}`);
  if (c.stopped) lines.push(`⏱ Dừng sớm: ${c.stopped}.`);
  return lines.join("\n");
}
