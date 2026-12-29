// Thư tư vấn TỔNG HỢP TUẦN: cuối tuần gom các bản tin đã đăng trong tuần → 1 Thư tư vấn ngắn gọn cho Giám đốc, Kế toán trưởng
// gồm: I. Tin pháp luật nổi bật · II. Lịch nộp báo cáo sắp đến hạn (thuế + báo cáo khác: Sở Nội vụ/lao động, thống kê, y tế, PCCC, BHXH)
// · III. Khuyến nghị. Chỉ giữ thời hạn CHƯA ĐẾN tại ngày gửi thư. Mẫu thư = mẫu Thư tư vấn v1.6 (advice.js → letterShell).
import { claude, modelFor } from "./claude.js";
import { AGENT_DOMAINS } from "./agent.js";
import { letterShell } from "./advice.js";

const VN = 7 * 3600e3;
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const arr = (x) => (Array.isArray(x) ? x : []);
const dd = (n) => String(n).padStart(2, "0");
const DOW = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const isoVN = (ms = Date.now()) => new Date(ms + VN).toISOString().slice(0, 10);
const dmy = (iso) => iso.split("-").reverse().join("/");
const dm = (iso) => iso.split("-").reverse().slice(0, 2).join("/");

// Ngày gửi khách: Thứ Ba sau buổi tổng hợp cuối tuần (WEEKLY_SEND_DOW, 0 = CN … 2 = Thứ Ba). Hạn nộp phải còn SAU ngày này.
export function sendDateFor(env = {}, iso = isoVN()) {
  const dow = Number(env.WEEKLY_SEND_DOW ?? 2), t = Date.parse(`${iso}T00:00:00Z`);
  const add = (dow - new Date(t).getUTCDay() + 7) % 7;
  return new Date(t + add * 86400e3).toISOString().slice(0, 10);
}
const maxIso = (a, b) => (a > b ? a : b);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400e3);
export const URGENT_DAYS = 9;   // 9 ngày: hạn nào cũng được tô đỏ ít nhất 1 lần trước ≥ 1 tuần (gửi hằng tuần)

// Tuần chứa ngày `iso` (Thứ Hai → Chủ nhật) + số thứ tự tuần trong tháng (tuần 1 = tuần chứa ngày 01)
export function weekInfo(iso = isoVN()) {
  const t = Date.UTC(...iso.split("-").map((x, i) => Number(x) - (i === 1 ? 1 : 0)));
  const wd = (new Date(t).getUTCDay() + 6) % 7;            // Thứ Hai = 0
  const mon = new Date(t - wd * 86400e3), sun = new Date(mon.getTime() + 6 * 86400e3);
  const ref = new Date(t); // tháng của ngày gửi thư
  const first = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), 1));
  const n = Math.ceil((ref.getUTCDate() + (first.getUTCDay() + 6) % 7) / 7);
  const f = (d) => d.toISOString().slice(0, 10);
  return { from: f(mon), to: f(sun), n, month: ref.getUTCMonth() + 1, year: ref.getUTCFullYear(), key: f(mon) };
}
export const weeklySubject = (w) =>
  `Tổng hợp tin pháp luật nổi bật tuần ${w.n} tháng ${w.month}/${w.year} và lịch nộp báo cáo sắp đến hạn`;

// Bản tin đã đăng/đã duyệt trong tuần (poster hằng ngày, Thư tư vấn, Bản tin chuyên sâu, Cẩm nang)
export async function weekBulletins(env, w) {
  const since = new Date(Date.parse(`${w.from}T00:00:00Z`) - VN).toISOString();
  const until = new Date(Date.parse(`${w.to}T23:59:59Z`) - VN).toISOString();
  const out = [];
  try {
    const rows = (await env.DB.prepare("SELECT content, updated_at FROM jobs WHERE status = 'published' AND content IS NOT NULL AND updated_at BETWEEN ? AND ? ORDER BY updated_at").bind(since, until).all()).results || [];
    for (const r of rows) {
      let c = {}; try { c = JSON.parse(r.content); } catch (_) {}
      const keep = {};
      for (const [k, v] of Object.entries(c)) if (typeof v === "string" && v && !/url|qr|style|color|image/i.test(k)) keep[k] = v.slice(0, 600);
      for (const k of ["highlight", "points", "key_points", "items", "steps", "timeline"]) if (c[k]) keep[k] = c[k];
      out.push(`[Bản tin ${dmy(isoVN(Date.parse(r.updated_at)))}] ${JSON.stringify(keep).slice(0, 2500)}`);
    }
  } catch (_) {}
  try {
    const rows = (await env.DB.prepare("SELECT number, subject, question, data, approved_at FROM letters WHERE approved_at BETWEEN ? AND ? ORDER BY approved_at").bind(since, until).all()).results || [];
    for (const r of rows) {
      const d = JSON.parse(r.data || "{}");
      if (d.kind === "tong_hop_tuan") continue;
      out.push(`[${d.kind === "diem_moi" ? "Bản tin chuyên sâu" : d.kind === "chuyen_de" ? "Cẩm nang Giám đốc" : d.kind === "tom_tat" ? "Tóm tắt văn bản" : "Thư tư vấn"} ${r.number}] ${r.subject}. ${d.conclusion || r.question || ""}`.slice(0, 1500));
    }
  } catch (_) {}
  return out;
}

const WK_TOOL = {
  name: "weekly_letter",
  description: "Nội dung Bản tin Kế toán – Thuế tổng hợp tuần – ngắn gọn, tối đa 2 trang A4",
  input_schema: {
    type: "object",
    properties: {
      news: { type: "array", minItems: 2, maxItems: 6, description: "Tin pháp luật nổi bật trong tuần, quan trọng nhất trước",
        items: { type: "object", properties: {
          head: { type: "string", description: "Câu in đậm ≤ 20 từ, nêu thẳng thay đổi, vd 'Thuế suất GTGT trở lại 10% từ ngày 01/01/2027.'" },
          detail: { type: "string", description: "1–2 câu: số hiệu văn bản đầy đủ ('Nghị định số …/…/NĐ-CP'), con số, đối tượng. ≤ 45 từ" },
          effective: { type: "string", description: "Hiệu lực: 'dd/mm/yyyy', 'Kỳ tính thuế 2026', hoặc 'Chưa ban hành'" },
          action: { type: "string", description: "Doanh nghiệp cần lưu ý/làm gì, ≤ 30 từ" } },
          required: ["head", "detail", "effective", "action"] } },
      deadlines: { type: "array", maxItems: 10, description: "Nghĩa vụ báo cáo/nộp có hạn trong khoảng 45 ngày tới, CHƯA ĐẾN HẠN tại ngày gửi thư; gồm thuế VÀ báo cáo khác (lao động – Sở Nội vụ, thống kê, y tế lao động, PCCC, BHXH, công đoàn…)",
        items: { type: "object", properties: {
          due: { type: "string", description: "Ngày hạn yyyy-mm-dd (nếu hạn rơi vào ngày nghỉ và luật cho lùi thì ghi ngày đã lùi)" },
          kind: { type: "string", enum: ["chậm nhất", "trước ngày"], description: "Văn bản quy định 'chậm nhất ngày …' hay 'trước ngày …'" },
          note: { type: "string", description: "Ghi chú ngắn, vd '20/12 là Chủ nhật'. Rỗng nếu không có" },
          task: { type: "string", description: "Nghĩa vụ + mẫu biểu + căn cứ, vd 'Báo cáo công tác y tế lao động năm 2026 – Điều 10 Thông tư số 19/2016/TT-BYT'" },
          who: { type: "string", description: "Đối tượng phải thực hiện, ≤ 12 từ" },
          where: { type: "string", description: "Nơi nộp, ≤ 10 từ" } },
          required: ["due", "kind", "task", "who", "where"] } },
      recommendations: { type: "array", minItems: 1, maxItems: 4, items: { type: "string" }, description: "Khuyến nghị cụ thể, mỗi ý ≤ 30 từ" },
      sources: { type: "array", maxItems: 12, items: { type: "string" }, description: "URL nguồn đã đọc (nội bộ, không in)" },
      uncertain: { type: "array", maxItems: 5, items: { type: "string" }, description: "Điểm CHƯA chắc chắn, cần kiểm tra lại (nội bộ, không in)" },
    },
    required: ["news", "deadlines", "recommendations"],
  },
};

const SYSTEM = (today, w, send) => `Bạn là chuyên gia tư vấn thuế – kế toán – lao động của Công ty TNHH Kiểm toán và Tư vấn THT. Hôm nay ${dmy(today)} (${DOW[new Date(today).getUTCDay()]}). Bản tin được duyệt cuối tuần và GỬI EMAIL cho khách vào ${DOW[new Date(send).getUTCDay()]} ${dmy(send)}.
Nhiệm vụ: soạn BẢN TIN KẾ TOÁN – THUẾ TỔNG HỢP TUẦN (từ ${dmy(w.from)} đến ${dmy(w.to)}) gửi email chung cho mọi khách hàng; người đọc là Giám đốc, Kế toán trưởng – cần nắm nhanh tin chính.
1) Tin nổi bật: chọn 3–6 tin quan trọng nhất từ các bản tin THT đã đăng trong tuần (cung cấp bên dưới); có thể bổ sung tin rất quan trọng ban hành trong tuần mà THT chưa đăng (tra trên trang chính thức). Viết ngắn, có số hiệu đầy đủ, con số, hiệu lực.
2) Lịch nộp báo cáo: dùng web_search tra các thời hạn từ sau ngày gửi ${dmy(send)} đến khoảng 45 ngày sau đó (đặc biệt các hạn trong 9 ngày đầu – cần cảnh báo). Ngoài thuế (khai/nộp tháng, quý, gia hạn), PHẢI xét các báo cáo khác doanh nghiệp hay quên: báo cáo lao động/tiền lương/cho thuê lại lao động gửi Sở Nội vụ; báo cáo thống kê; báo cáo y tế lao động, an toàn vệ sinh lao động, tai nạn lao động; báo cáo PCCC; đóng BHXH, BHYT, BHTN, kinh phí công đoàn. CHỈ ghi hạn còn chưa tới tại ngày khách nhận email (sau ngày ${dmy(send)}); hạn rơi vào trước hoặc đúng ngày ${dmy(send)} thì BỎ (khách nhận thư đã quá hạn). Ngày nghỉ: theo quy định lùi sang ngày làm việc tiếp theo (thuế) – ghi chú rõ.
3) Khuyến nghị: 2–4 việc cụ thể nhất.
Quy tắc: chỉ dùng văn bản đang có hiệu lực; không bịa số hiệu, ngày, con số; điểm nào không chắc thì bỏ khỏi thư và ghi vào 'uncertain'. Văn phong hành chính, trang trọng, câu ngắn; xưng THT – gọi Quý Khách hàng. Không nêu tên doanh nghiệp cụ thể.
Gọi công cụ weekly_letter đúng một lần.`;

export async function writeWeekly(env, w, bulletins, note = "") {
  const today = isoVN(), send = sendDateFor(env, today);
  const tools = [{ type: "web_search_20250305", name: "web_search", max_uses: Number(env.WEEKLY_SEARCH_MAX || 8),
    allowed_domains: [...new Set([...AGENT_DOMAINS, "thuvienphapluat.vn", "luatvietnam.vn"])] }, WK_TOOL];
  const system = SYSTEM(today, w, send);
  let messages = [{ role: "user", content: `Các bản tin THT đã đăng/duyệt trong tuần:\n${bulletins.length ? bulletins.join("\n\n") : "(tuần này chưa có bản tin nào – hãy tự tra tin nổi bật trong tuần trên trang chính thức)"}${note ? `\n\nGhi chú của anh: ${note}` : ""}` }];
  for (let turn = 0; turn < 5; turn++) {
    const msg = await claude(env, { model: modelFor(env, "strong"), max_tokens: 12000, system, tools, messages });
    const rep = msg.content.find((b) => b.type === "tool_use" && b.name === WK_TOOL.name)?.input;
    if (rep) return cleanWeekly({ ...rep, send_on: send }, send);
    messages = [...messages, { role: "assistant", content: msg.content }];
    if (msg.stop_reason === "pause_turn") continue;
    messages.push({ role: "user", content: "Gọi công cụ weekly_letter ngay với những gì đã tra được." });
    const fin = await claude(env, { model: modelFor(env, "strong"), max_tokens: 12000, system, tools: [WK_TOOL], tool_choice: { type: "tool", name: WK_TOOL.name }, messages });
    const r2 = fin.content.find((b) => b.type === "tool_use")?.input;
    if (r2) return cleanWeekly({ ...r2, send_on: send }, send);
  }
  throw new Error("Không tổng hợp được bản tin tuần");
}

export async function reviseWeekly(env, doc, instruction) {
  const { dropped, send_on, ...content } = doc;
  const msg = await claude(env, { model: modelFor(env, "strong"), max_tokens: 12000,
    system: `Bạn biên tập Bản tin Kế toán – Thuế tổng hợp tuần của THT. Sửa đúng yêu cầu, giữ nguyên phần không bị yêu cầu sửa, không bịa số hiệu/con số, giữ văn phong hành chính ngắn gọn. Chỉ giữ thời hạn còn sau ngày gửi khách ${dmy(send_on || sendDateFor(env))}. Gọi công cụ weekly_letter với TOÀN BỘ nội dung sau khi sửa.`,
    tools: [WK_TOOL], tool_choice: { type: "tool", name: WK_TOOL.name },
    messages: [{ role: "user", content: `Nội dung hiện tại:\n${JSON.stringify(content)}\n\nYêu cầu sửa: ${instruction}` }] });
  const r = msg.content.find((b) => b.type === "tool_use")?.input;
  if (!r) throw new Error("Không sửa được bản tin tuần");
  const send = maxIso(send_on || sendDateFor(env), isoVN());
  return cleanWeekly({ ...r, send_on: send }, send);
}

// Bỏ hạn không còn sau ngày gửi khách / sai định dạng, sắp theo ngày (kiểm tra bằng code, không phụ thuộc AI)
export function cleanWeekly(d, cutoff = d.send_on || isoVN()) {
  const today = maxIso(cutoff, isoVN());
  const dropped = [];
  const deadlines = arr(d.deadlines).filter((x) => {
    const ok = /^\d{4}-\d{2}-\d{2}$/.test(x.due || "") && x.due > today;
    if (!ok) dropped.push(`${x.due || "?"}: ${x.task}`);
    return ok;
  }).sort((a, b) => a.due.localeCompare(b.due));
  return { ...d, news: arr(d.news), deadlines, recommendations: arr(d.recommendations), uncertain: arr(d.uncertain), dropped };
}

const dueText = (x) => {
  const day = DOW[new Date(`${x.due}T00:00:00Z`).getUTCDay()];
  const base = x.kind === "trước ngày" ? `Trước ngày ${dmy(x.due)} (${day})` : `${day}, ${dmy(x.due)}`;
  return x.note ? `${base} (${x.note})` : base;
};

// Các hạn gấp (≤ URGENT_DAYS ngày sau ngày gửi) – đưa vào lời gửi email
export const urgentLines = (d) => arr(d.deadlines).filter((x) => d.send_on && daysBetween(d.send_on, x.due) <= URGENT_DAYS)
  .map((x) => `${x.task.split(" – ")[0]}: ${x.kind === "trước ngày" ? "trước ngày" : "chậm nhất ngày"} ${dmy(x.due)}`);

export const weeklyFacts = (d) => [
  ...arr(d.news).map((n) => `${n.head} ${n.detail} Hiệu lực: ${n.effective}.`),
  ...arr(d.deadlines).map((x) => `Hạn ${x.kind} ${dmy(x.due)}: ${x.task} (${x.who}; nộp tại ${x.where})`),
].join("\n");

export function weeklyHtml(env, d, meta) {
  const news = arr(d.news).map((n, i) => `<tr><td class="c">${i + 1}</td><td><b>${esc(n.head)}</b> ${esc(n.detail)}</td><td>${esc(n.effective)}</td><td>${esc(n.action)}</td></tr>`).join("");
  const send = d.send_on || isoVN();
  const left = (x) => daysBetween(send, x.due);
  const urgent = arr(d.deadlines).filter((x) => left(x) <= URGENT_DAYS);
  const dl = arr(d.deadlines).map((x, i) => `<tr${left(x) <= URGENT_DAYS ? ' style="background:#FFF4F2"' : ""}><td class="c">${i + 1}</td><td>${esc(dueText(x))}${left(x) <= URGENT_DAYS ? `<br><b style="color:#C92A2A">⚠ Còn ${left(x)} ngày</b>` : ""}</td><td>${esc(x.task)}</td><td>${esc(x.who)}</td><td>${esc(x.where)}</td></tr>`).join("");
  const recs = arr(d.recommendations).map((x) => `<li>${esc(x)}</li>`).join("");
  let n = 0; const R = () => ["I", "II", "III"][n++];
  const body = `<p>Công ty TNHH Kiểm toán và Tư vấn THT (sau đây gọi là “THT”) trân trọng gửi Quý Khách hàng bản tổng hợp các thông tin pháp luật nổi bật trong tuần và các nghĩa vụ báo cáo sắp đến hạn, để Ban Giám đốc và bộ phận kế toán chủ động sắp xếp thực hiện.</p>
<h2>${R()}. Tin pháp luật nổi bật trong tuần</h2>
<table><tr><th style="width:5%">STT</th><th style="width:47%">Nội dung</th><th style="width:16%">Hiệu lực</th><th>Doanh nghiệp cần lưu ý</th></tr>${news}</table>
${dl ? `<h2>${R()}. Lịch nộp báo cáo và nghĩa vụ sắp đến hạn</h2>
${urgent.length ? `<div class="note" style="border-left-color:#C92A2A;background:#FFF4F2"><p><b style="color:#C92A2A">⚠ Cảnh báo:</b> ${urgent.length} nghĩa vụ đến hạn trong ${URGENT_DAYS} ngày tới (tô đỏ trong bảng): ${urgent.map((x) => `${esc(x.task.split(" – ")[0])} (${esc(dmy(x.due))})`).join("; ")}. Đề nghị Quý Khách hàng sắp xếp hoàn thành sớm.</p></div>` : ""}
<p>Các thời hạn dưới đây đều chưa đến tại ngày gửi Bản tin này. Ngoài báo cáo thuế, Quý Khách hàng lưu ý các báo cáo gửi cơ quan khác (lao động, thống kê, y tế, phòng cháy chữa cháy) nếu thuộc đối tượng phải thực hiện.</p>
<table><tr><th style="width:5%">STT</th><th style="width:20%">Thời hạn</th><th style="width:37%">Nghĩa vụ</th><th style="width:20%">Đối tượng</th><th>Nơi nộp</th></tr>${dl}</table>` : ""}
${recs ? `<h2>${R()}. Khuyến nghị của THT</h2><ol class="lst">${recs}</ol>` : ""}`;
  return letterShell(env, { number: meta.number, subject: meta.subject, body, heading: "BẢN TIN KẾ TOÁN – THUẾ", docWord: "Bản tin Kế toán – Thuế", date: d.send_on || "" });
}

export const weeklySummary = (d, subject) => [
  `🗞 BẢN TIN KẾ TOÁN – THUẾ TỔNG HỢP TUẦN`, `V/v: ${subject}`, d.send_on ? `📅 Ngày gửi khách (ghi trên bản tin): ${DOW[new Date(`${d.send_on}T00:00:00Z`).getUTCDay()]} ${dmy(d.send_on)}` : "", "",
  `I. ${d.news.length} tin nổi bật:`, ...d.news.map((x, i) => `${i + 1}. ${x.head}`), "",
  `II. ${d.deadlines.length} thời hạn sắp đến:`, ...d.deadlines.map((x) => `${d.send_on && daysBetween(d.send_on, x.due) <= URGENT_DAYS ? "⚠️" : "•"} ${dueText(x)} – ${x.task}`),
  d.dropped?.length ? `\n🗑 Em đã bỏ ${d.dropped.length} hạn đã qua hoặc rơi trước ngày gửi khách: ${d.dropped.join("; ")}` : "",
].filter((x) => x !== "").join("\n");
