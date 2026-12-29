// Bản tin chuyên sâu "Điểm mới văn bản" (/diemmoi): anh gửi file Nghị định/Thông tư → Opus đọc toàn văn, tra quy định cũ
// → PDF A4 (dài theo nội dung) + 6–8 ảnh 4:5 → anh duyệt → cấp số BT-xxx/yyyy/THT, lưu My THT → nút đăng Facebook.
// Dành cho Kế toán trưởng và Giám đốc. Chỉ chạy khi anh gọi, không tự đăng.
import "../public/qr.js";
import "../public/templates.js";
import { claude, modelFor, sourceBlocks } from "./claude.js";
import { AGENT_DOMAINS } from "./agent.js";
import { htmlToPdf, LETTER_FOOTER } from "./advice.js";
import { screenshot } from "./render.js";

const VN = 7 * 3600e3;
const vnNow = () => new Date(Date.now() + VN);
export const today = () => vnNow().toISOString().slice(0, 10).split("-").reverse().join("/");
export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// **đậm** trong văn bản model → <b>
export const rich = (s) => esc(s).replace(/[*][*](.+?)[*][*]/g, "<b>$1</b>");
export const arr = (x) => (Array.isArray(x) ? x : []);

// ---------------- 1. Soạn nội dung ----------------
const S = (d) => ({ type: "string", description: d });
const DM_TOOL = {
  name: "diem_moi",
  description: "Bản tin chuyên sâu: tổng hợp điểm mới của một văn bản pháp luật cho Kế toán trưởng và Giám đốc",
  input_schema: { type: "object", properties: {
    tag: S("Nhãn lĩnh vực VIẾT HOA ≤ 3 từ, vd 'THUẾ TNDN', 'HÓA ĐƠN', 'BẢO HIỂM XÃ HỘI'"),
    doc_no: S("Số hiệu đầy đủ, vd 'Nghị định 441/2026/NĐ-CP'"),
    doc_short: S("Số hiệu rút gọn cho ảnh, vd 'Nghị định 441/2026'"),
    doc_title: S("Trích yếu văn bản, giữ nguyên ý"),
    title: S("Tiêu đề bản tin 14–24 từ: số hiệu + 2 thay đổi lớn nhất, viết cho người quản lý"),
    card_title: S("Tiêu đề ảnh bìa ≤ 14 từ, vd 'Nghị định 441/2026: 5 điểm mới Kế toán trưởng và Giám đốc cần biết'"),
    lead: S("1–2 câu ≤ 50 từ: văn bản sửa/thay thế gì, gồm bao nhiêu điều, sửa những điều nào"),
    apply_short: S("1 câu ≤ 25 từ cho ảnh bìa: ngày ký, ngày hiệu lực, áp dụng từ khi nào"),
    meta: { type: "array", minItems: 3, maxItems: 4, description: "Ô thông tin nhanh: Ban hành / Hiệu lực / Áp dụng / Mốc riêng…",
      items: { type: "object", properties: { label: S("≤ 3 từ"), value: S("≤ 22 ký tự, vd '14/12/2026'"), note: S("≤ 6 từ") }, required: ["label", "value"] } },
    key_changes: { type: "array", minItems: 3, maxItems: 6, items: { type: "object", properties: {
      head: S("Ý chính in đậm ≤ 12 từ"), text: S("Giải thích 15–40 từ"), ref: S("Điều/khoản của CHÍNH văn bản này, vd 'Điều 1 khoản 2'") }, required: ["head", "text", "ref"] } },
    key_short: { type: "array", minItems: 3, maxItems: 6, items: S("Cùng các ý trên rút gọn ≤ 16 từ, cho ảnh Facebook; có thể dùng **đậm**") },
    audience: { type: "array", minItems: 3, maxItems: 6, items: S("Nhóm doanh nghiệp bị ảnh hưởng ≤ 8 từ") },
    why_now: S("≤ 70 từ: vì sao phải làm ngay (hồi tố, hạn quyết toán, hạn chuyển tiếp…)"),
    related: { type: "array", maxItems: 4, items: { type: "object", properties: { doc: S("Số hiệu văn bản liên quan"), note: S("≤ 20 từ: vì sao cần đọc kèm") }, required: ["doc", "note"] } },
    parts: { type: "array", minItems: 1, maxItems: 4, description: "Mỗi nhóm nội dung lớn là một phần (A, B, C…). Văn bản ngắn có thể chỉ 1–2 phần.",
      items: { type: "object", properties: {
        title: S("Tên phần ≤ 10 từ"),
        subtitle: S("≤ 30 từ: Điều nào của văn bản này → sửa điều/khoản nào của văn bản gốc · áp dụng từ khi nào"),
        before: S("Quy định TRƯỚC ĐÂY ≤ 50 từ. CHỈ điền khi đã kiểm chứng được (văn bản nguồn hoặc web_search); không chắc thì bỏ trống"),
        after: S("Quy định MỚI ≤ 50 từ (điền khi có 'before')"),
        table: { type: "object", description: "Bảng chính của phần: 2–3 cột, ≤ 7 dòng, mỗi ô ≤ 45 từ; cột cuối thường là 'Lưu ý / căn cứ'",
          properties: { cols: { type: "array", items: { type: "string" } }, rows: { type: "array", items: { type: "array", items: { type: "string" } } } }, required: ["cols", "rows"] },
        boxes: { type: "array", maxItems: 4, description: "Ô nhấn mạnh: điều kiện, cách tính thời hạn, lưu ý…",
          items: { type: "object", properties: { label: S("≤ 6 từ"), text: S("≤ 50 từ") }, required: ["label", "text"] } },
        example: { type: "object", description: "Ví dụ giả định bằng số (nên có ở phần quan trọng nhất)",
          properties: { lines: { type: "array", maxItems: 4, items: S("≤ 40 từ") } }, required: ["lines"] },
        note: S("Ghi chú nhỏ ≤ 50 từ (sửa kỹ thuật, đổi dẫn chiếu…)"),
        card_title: S("Tiêu đề ảnh của phần ≤ 12 từ"),
        card_points: { type: "array", minItems: 2, maxItems: 4, items: S("≤ 24 từ, có thể dùng **đậm**") },
      }, required: ["title", "subtitle", "card_title", "card_points"] } },
    timeline: { type: "array", minItems: 2, maxItems: 5, items: { type: "object", properties: { date: S("dd/mm/yyyy"), text: S("≤ 22 từ") }, required: ["date", "text"] } },
    checklist_ktt: { type: "array", minItems: 3, maxItems: 6, items: S("Việc Kế toán trưởng cần làm ≤ 35 từ") },
    checklist_gd: { type: "array", minItems: 3, maxItems: 6, items: S("Việc Giám đốc cần quyết ≤ 30 từ") },
    checklist_short: { type: "array", minItems: 3, maxItems: 5, items: S("Việc cần làm rút gọn ≤ 14 từ cho ảnh") },
    risks: { type: "array", minItems: 2, maxItems: 5, items: S("Rủi ro ≤ 35 từ, có thể dùng **đậm**") },
    services: { type: "array", minItems: 2, maxItems: 4, items: S("Dịch vụ THT hỗ trợ ≤ 8 từ") },
    uncertain: { type: "array", maxItems: 6, items: S("Điểm chưa kiểm chứng được (nội bộ, không in)") },
  }, required: ["tag", "doc_no", "doc_short", "title", "card_title", "lead", "apply_short", "meta", "key_changes", "key_short", "audience", "why_now", "parts", "timeline", "checklist_ktt", "checklist_gd", "checklist_short", "risks", "services"] },
};

const ROLE = (d) => `Bạn là chuyên gia thuế – kế toán – lao động của Công ty TNHH Kiểm toán và Tư vấn THT. Hôm nay ${d}.
Bạn soạn "BẢN TIN CHUYÊN SÂU – ĐIỂM MỚI VĂN BẢN" cho Kế toán trưởng và Giám đốc doanh nghiệp, từ toàn văn văn bản đính kèm.
Cách làm:
1. Đọc HẾT văn bản đính kèm (kể cả bản scan). Liệt kê từng điều/khoản được sửa, bổ sung, bãi bỏ và điều khoản hiệu lực, chuyển tiếp.
2. Gom thành 1–4 phần theo chủ đề (vd A. Chi phí được trừ, B. Ưu đãi thuế). Mỗi dòng bảng, mỗi ý đều ghi căn cứ điều/khoản của CHÍNH văn bản này hoặc điều/khoản của văn bản gốc sau sửa.
3. Muốn so sánh "trước đây → bây giờ" thì tra web_search văn bản gốc. Chỉ điền 'before' khi đã kiểm chứng; không chắc thì bỏ trống và ghi vào 'uncertain'.
4. Hiệu lực: đọc kỹ điều hiệu lực, chỉ ra điều khoản nào áp dụng hồi tố, từ ngày nào; nêu hệ quả cho quyết toán năm.
5. Không bịa số hiệu, con số, mức phạt. Không nêu tỷ lệ phạt nếu văn bản không nói; viết "xử phạt theo pháp luật quản lý thuế".
6. Văn phong cho người quản lý: câu ngắn, rõ, viết đủ chữ (không viết tắt DN, KTT, GĐ, NĐ, TT; được dùng TNDN, TNCN, GTGT, BHXH). Ví dụ minh hoạ ghi rõ là giả định.
7. Checklist tách riêng việc của Kế toán trưởng (hồ sơ, chứng từ, kê khai) và của Giám đốc (quyết định, quy chế, dòng tiền).
Gọi công cụ diem_moi đúng một lần.`;

export async function writeDiemMoi(env, parts, note = "") {
  const tools = [{ type: "web_search_20250305", name: "web_search", max_uses: Number(env.DIEMMOI_SEARCH_MAX || 6), allowed_domains: [...AGENT_DOMAINS, "thuvienphapluat.vn", "luatvietnam.vn"] }, DM_TOOL];
  let messages = [{ role: "user", content: sourceBlocks(parts, `Soạn Bản tin chuyên sâu "Điểm mới" cho văn bản đính kèm.${note ? `\nGhi chú của anh: ${note}` : ""}`) }];
  const system = ROLE(today());
  for (let turn = 0; turn < 5; turn++) {
    const msg = await claude(env, { model: modelFor(env, "strong"), max_tokens: 20000, system, tools, messages });
    const rep = msg.content.find((b) => b.type === "tool_use" && b.name === DM_TOOL.name)?.input;
    if (rep) return rep;
    messages = [...messages, { role: "assistant", content: msg.content }];
    if (msg.stop_reason === "pause_turn") continue;
    messages.push({ role: "user", content: "Gọi công cụ diem_moi ngay với những gì đã đọc và tra được." });
    const fin = await claude(env, { model: modelFor(env, "strong"), max_tokens: 20000, system, tools: [DM_TOOL], tool_choice: { type: "tool", name: DM_TOOL.name }, messages });
    const r2 = fin.content.find((b) => b.type === "tool_use")?.input;
    if (r2) return r2;
  }
  throw new Error("Không tổng hợp được bản tin");
}

export async function reviseDiemMoi(env, doc, instruction) {
  const { number, issue, date, ...content } = doc;
  const msg = await claude(env, { model: modelFor(env, "strong"), max_tokens: 20000,
    system: "Bạn biên tập Bản tin chuyên sâu Điểm mới văn bản của THT. Sửa theo yêu cầu, giữ nguyên phần không bị yêu cầu sửa, giữ đúng căn cứ điều/khoản (không bịa). Gọi công cụ diem_moi với TOÀN BỘ nội dung sau khi sửa.",
    tools: [DM_TOOL], tool_choice: { type: "tool", name: DM_TOOL.name },
    messages: [{ role: "user", content: `Nội dung hiện tại:\n${JSON.stringify(content)}\n\nYêu cầu sửa: ${instruction}` }] });
  const r = msg.content.find((b) => b.type === "tool_use")?.input;
  if (!r) throw new Error("Không sửa được nội dung");
  return mergeKeep(content, r);
}

// Bản sửa thiếu trường (AI bỏ sót card_points, key_short…) → giữ nội dung cũ, tránh ảnh/PDF bị trống
const empty = (v) => v == null || v === "" || (Array.isArray(v) && !v.length);
export function mergeKeep(old, neu) {
  if (Array.isArray(old) && Array.isArray(neu)) return neu.map((x, i) => (x && typeof x === "object" && old[i] && typeof old[i] === "object" ? mergeKeep(old[i], x) : x));
  if (!old || typeof old !== "object" || !neu || typeof neu !== "object") return empty(neu) ? old : neu;
  const out = { ...old };
  for (const [k, v] of Object.entries(neu)) out[k] = empty(v) ? old[k] : (old[k] && typeof old[k] === "object" ? mergeKeep(old[k], v) : v);
  return out;
}

// Văn bản nguồn để soạn bài poster + video TikTok/YouTube "đặc biệt" từ Bản tin chuyên sâu
export const diemMoiSource = (d) => [
  "VIDEO ĐẶC BIỆT – BẢN TIN CHUYÊN SÂU (dành cho Kế toán trưởng, Giám đốc). Kịch bản video dài hơn bài thường, đi lần lượt từng điểm mới, có mốc thời gian và việc cần làm; poster nhiều trang nếu cần.",
  `Văn bản: ${d.doc_no} – ${d.doc_title || ""}`, `Tiêu đề: ${d.title}`, d.lead ? `Tóm tắt: ${d.lead}` : "", d.apply_short ? `Hiệu lực/áp dụng: ${String(d.apply_short).replace(/[*][*]/g, "")}` : "",
  "Điểm mới:", ...arr(d.key_changes).map((k, i) => `${i + 1}. ${k.head}: ${k.text}${k.ref ? ` (${k.ref})` : ""}`),
  ...arr(d.parts).flatMap((p, i) => [`Phần ${String.fromCharCode(65 + i)} – ${p.title}: ${(p.card_points || []).join(" ")}`]),
  arr(d.timeline).length ? "Mốc thời gian: " + arr(d.timeline).map((t) => `${t.date}: ${t.text}`).join("; ") : "",
  arr(d.checklist_short).length ? "Việc cần làm: " + arr(d.checklist_short).join("; ") : "",
].filter(Boolean).join("\n").replace(/[*][*]/g, "").slice(0, 8000);

export const diemMoiFacts = (d) => [
  `Văn bản: ${d.doc_no} – ${d.doc_title || ""}`,
  ...arr(d.meta).map((m) => `${m.label}: ${m.value} ${m.note || ""}`),
  ...arr(d.key_changes).map((k) => `Điểm mới (${k.ref}): ${k.head}. ${k.text}`),
  ...arr(d.parts).flatMap((p) => [p.before ? `Trước đây (${p.title}): ${p.before}` : "", ...(p.table ? p.table.rows.map((r) => `${p.title}: ${r.join(" | ")}`) : [])]),
  ...arr(d.timeline).map((t) => `Mốc ${t.date}: ${t.text}`),
].filter(Boolean).join("\n").slice(0, 6000);

// ---------------- 2. Giao diện (THT + PA Global) ----------------
export const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">`;
export const READY = `<script>(document.fonts?document.fonts.ready:Promise.resolve()).then(()=>{window.__fit&&window.__fit();document.body.setAttribute("data-ready","1")});setTimeout(()=>document.body.setAttribute("data-ready","1"),8000)</script>`;
// Logo chính thức THT · a member of PA Global (dùng chung với poster, xem public/templates.js)
export const LOGO = (dark = false, h = 40) => globalThis.THTTemplates.thtLogo(dark, h);
// Liên hệ: luôn đủ Trụ sở TP.HCM và Chi nhánh Đà Nẵng
export const CONTACTS = [["TP.HCM", "25 Hoàng Hoa Thám, P. Gia Định", "(028) 3517 8796", "tht@thtaudit.com.vn"], ["Đà Nẵng", "312 Lê Đại Hành, P. Cẩm Lệ", "0901 144 078", "danang@thtaudit.com.vn"]];
export const QR = (url, size) => (url && globalThis.THTQR ? globalThis.THTQR.svg(url, size, "#002C54") : "");

const BASE = `:root{--navy:#002C54;--green:#43A548;--lime:#77C043;--gold:#FBB040;--red:#ED1C24;--ink:#1F2933;--char:#3A3A3C;--mut:#5B626B;--line:#D9E1EA;--soft:#F3F6FA;--goldsoft:#FFF6E6;--greensoft:#EEF7EA}
*{box-sizing:border-box;margin:0;padding:0}body{font-family:Inter,Arial,sans-serif;color:var(--ink);background:#fff;-webkit-font-smoothing:antialiased;-webkit-print-color-adjust:exact;print-color-adjust:exact}
b{font-weight:700}.ref{display:inline-block;font-size:.78em;font-weight:600;color:var(--navy);background:#E6EEF6;border-radius:4px;padding:1px 6px;white-space:nowrap}`;

export const PDF_CSS = `${BASE}
@page{size:A4;margin:12mm 14mm 30mm}
p,li,td{font-size:10.5pt;line-height:1.48}
.hd{display:flex;align-items:center;justify-content:space-between;padding-bottom:7px;border-bottom:2px solid var(--navy);margin-bottom:12px}
.hd .r{text-align:right;font-size:8.5pt;color:var(--mut);line-height:1.4}.hd .r b{color:var(--navy);letter-spacing:.05em;text-transform:uppercase}
.kicker{display:inline-block;background:var(--gold);color:var(--navy);font-weight:800;font-size:8.5pt;letter-spacing:.08em;padding:3px 9px;border-radius:3px;margin-bottom:8px}
h1{font-size:19pt;line-height:1.22;color:var(--navy);font-weight:800;margin-bottom:6px}.lead{font-size:10.5pt;color:var(--char);margin-bottom:10px}
.meta{display:flex;border:1px solid var(--line);border-radius:9px;overflow:hidden;margin-bottom:12px;break-inside:avoid}.meta div{flex:1;padding:7px 10px;border-right:1px solid var(--line)}.meta div:last-child{border:0}
.meta small{display:block;font-size:7.5pt;color:var(--mut);text-transform:uppercase;letter-spacing:.06em}.meta strong{display:block;font-size:10.5pt;color:var(--navy)}.meta span{font-size:8pt;color:var(--mut)}
h3{font-size:10pt;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--navy);margin:12px 0 7px;display:flex;align-items:center;gap:7px;break-after:avoid}h3:before{content:"";width:4px;height:12px;background:var(--lime);border-radius:2px}
.box{border:1px solid var(--line);border-radius:9px;padding:10px 13px;break-inside:avoid}.soft{background:var(--soft);border-color:transparent}.gold{background:var(--goldsoft);border-color:#F6D9A4}.green{background:var(--greensoft);border-color:#CFE7C3}.red{background:#FDEDEE;border-color:#F6C4C6}
.five{list-style:none;counter-reset:n;padding:0 6px}.five li{counter-increment:n;position:relative;padding:6px 6px 6px 38px;border-bottom:1px solid var(--line);break-inside:avoid}.five li:last-child{border:0}
.five li:before{content:counter(n,decimal-leading-zero);position:absolute;left:4px;top:5px;font-weight:800;font-size:14pt;color:var(--lime)}.five b{color:var(--navy)}
.g2{display:flex;gap:10px;margin-bottom:10px}.g2>*{flex:1}
.chip{display:inline-block;border:1px solid var(--line);border-radius:20px;padding:3px 9px;margin:0 5px 5px 0;font-size:9pt;background:#fff}
.part{break-before:page}.parthd{background:var(--navy);color:#fff;border-radius:9px;padding:10px 14px;margin-bottom:10px;display:flex;gap:12px;align-items:center;break-inside:avoid}
.parthd .no{font-size:24pt;font-weight:800;color:var(--lime);line-height:1}.parthd h2{font-size:13.5pt}.parthd p{font-size:8.5pt;color:#C5D3E3;margin-top:2px}
.vs{display:flex;gap:0;margin-bottom:10px;break-inside:avoid}.vs .box{flex:1}.vs .arr{width:24px;display:flex;align-items:center;justify-content:center;color:var(--lime);font-weight:800;font-size:15pt}
.lbl{font-size:8pt;font-weight:800;text-transform:uppercase;letter-spacing:.06em;margin-bottom:3px}
table{width:100%;border-collapse:collapse;margin-bottom:10px}th{background:var(--navy);color:#fff;text-align:left;font-size:9pt;padding:6px 8px}td{border-bottom:1px solid var(--line);padding:5px 8px;vertical-align:top;font-size:9.5pt}tr{break-inside:avoid}tr:nth-child(even) td{background:#FAFBFD}
.boxes{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}.boxes .box{flex:1 1 45%}.boxes .lbl{color:var(--green)}
.ex{border-left:4px solid var(--gold);margin-bottom:10px}.ex .lbl{color:#9A6400}.small{font-size:8.5pt;color:var(--mut);line-height:1.45}
.tl{display:flex;gap:8px;position:relative;margin:4px 0 12px;break-inside:avoid}.tl:before{content:"";position:absolute;left:10px;right:10px;top:9px;height:3px;background:var(--line)}
.tl div{flex:1;position:relative;padding-top:24px}.tl div:before{content:"";position:absolute;left:3px;top:2px;width:15px;height:15px;border-radius:50%;background:#fff;border:4px solid var(--lime)}
.tl strong{display:block;color:var(--navy);font-size:11pt}.tl span{font-size:8.8pt;line-height:1.4;display:block}
ul.ck,ul.dot{list-style:none}ul.ck li{position:relative;padding-left:20px;margin-bottom:5px;font-size:9.8pt}ul.ck li:before{content:"";position:absolute;left:0;top:3px;width:11px;height:11px;border:1.6px solid var(--green);border-radius:3px}
ul.dot li{position:relative;padding-left:13px;margin-bottom:4px;font-size:9.8pt}ul.dot li:before{content:"";position:absolute;left:2px;top:7px;width:5px;height:5px;border-radius:50%;background:var(--red)}
.cta{background:var(--navy);color:#fff;border-radius:11px;padding:12px 14px;display:flex;gap:13px;align-items:center;break-inside:avoid;margin-top:10px}.cta .qr{background:#fff;border-radius:7px;padding:5px;flex:none}.cta .qr svg{width:76px;height:76px;display:block}
.cta h4{font-size:11.5pt;margin-bottom:3px}.cta p{font-size:9pt;color:#DCE6F0}.cta .c{font-size:9.5pt;margin-top:4px}`;

const tbl = (t) => !t?.cols?.length ? "" : `<table><tr>${t.cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr>${arr(t.rows).map((r) => `<tr>${t.cols.map((_, i) => `<td>${rich(r[i] || "")}</td>`).join("")}</tr>`).join("")}</table>`;

export function diemMoiHtml(d) {
  const head = (r) => `<div class="hd">${LOGO(false, 46)}<div class="r"><b>Bản tin chuyên sâu · ${esc(d.tag)}</b><br>${esc(r)}</div></div>`;
  const parts = arr(d.parts).map((p, i) => `<section class="part">${head(`Phần ${String.fromCharCode(65 + i)} · ${p.title}`)}
    <div class="parthd"><div class="no">${String.fromCharCode(65 + i)}</div><div><h2>${esc(p.title)}</h2><p>${esc(p.subtitle)}</p></div></div>
    ${p.before && p.after ? `<div class="vs"><div class="box"><div class="lbl" style="color:var(--mut)">Trước đây</div><p>${rich(p.before)}</p></div><div class="arr">→</div><div class="box green"><div class="lbl" style="color:var(--green)">Quy định mới</div><p>${rich(p.after)}</p></div></div>` : ""}
    ${tbl(p.table)}
    ${arr(p.boxes).length ? `<div class="boxes">${arr(p.boxes).map((b) => `<div class="box soft"><div class="lbl">${esc(b.label)}</div><p>${rich(b.text)}</p></div>`).join("")}</div>` : ""}
    ${arr(p.example?.lines).length ? `<div class="box ex"><div class="lbl">Ví dụ minh họa (giả định)</div>${p.example.lines.map((l) => `<p>${rich(l)}</p>`).join("")}</div>` : ""}
    ${p.note ? `<p class="small">${rich(p.note)}</p>` : ""}</section>`).join("");
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8">${FONTS}<style>${PDF_CSS}</style></head><body>
<section>${head(`${d.number || ""} · ${d.date || today()}`)}
<span class="kicker">DÀNH CHO KẾ TOÁN TRƯỞNG &amp; GIÁM ĐỐC</span>
<h1>${esc(d.title)}</h1><p class="lead">${rich(d.lead)}</p>
<div class="meta">${arr(d.meta).map((m) => `<div><small>${esc(m.label)}</small><strong>${esc(m.value)}</strong><span>${esc(m.note || "")}</span></div>`).join("")}</div>
<h3>${arr(d.key_changes).length} thay đổi chính trong 1 phút</h3>
<ol class="five box">${arr(d.key_changes).map((k) => `<li><b>${esc(k.head)}.</b> ${rich(k.text)} <span class="ref">${esc(k.ref)}</span></li>`).join("")}</ol>
<div class="g2" style="margin-top:10px"><div class="box soft"><h3 style="margin-top:0">Ai cần đọc kỹ</h3>${arr(d.audience).map((a) => `<span class="chip">${esc(a)}</span>`).join("")}</div>
<div class="box gold"><h3 style="margin-top:0">Vì sao cần làm ngay</h3><p>${rich(d.why_now)}</p></div></div>
${arr(d.related).length ? `<div class="box"><h3 style="margin-top:0">Văn bản cần đọc kèm</h3><table>${d.related.map((r) => `<tr><td style="width:36%"><b>${esc(r.doc)}</b></td><td>${rich(r.note)}</td></tr>`).join("")}</table></div>` : ""}
</section>
${parts}
<section class="part">${head("Việc cần làm")}
<h3 style="margin-top:0">Mốc thời gian</h3><div class="tl">${arr(d.timeline).map((t) => `<div><strong>${esc(t.date)}</strong><span>${rich(t.text)}</span></div>`).join("")}</div>
<div class="g2"><div class="box"><h3 style="margin-top:0">Checklist Kế toán trưởng</h3><ul class="ck">${arr(d.checklist_ktt).map((x) => `<li>${rich(x)}</li>`).join("")}</ul></div>
<div class="box"><h3 style="margin-top:0">Checklist Giám đốc</h3><ul class="ck">${arr(d.checklist_gd).map((x) => `<li>${rich(x)}</li>`).join("")}</ul></div></div>
<div class="box red"><h3 style="margin-top:0;color:var(--red)">Rủi ro thường gặp</h3><ul class="dot">${arr(d.risks).map((x) => `<li>${rich(x)}</li>`).join("")}</ul></div>
<div class="cta"><div class="qr">${QR(d.qr, 76)}</div><div><h4>THT hỗ trợ doanh nghiệp áp dụng ${esc(d.doc_short)}</h4><p>${arr(d.services).map(esc).join(" · ")}</p>${CONTACTS.map(([n, a, t, e]) => `<div class="c"><b>${n}</b> · ${a} · <b>${t}</b> · ${e}</div>`).join("")}<div class="c">www.thtaudit.com.vn</div></div></div>
<p class="small" style="margin-top:8px">Bản tin do THT tóm tắt để tham khảo, không thay thế văn bản gốc và không phải ý kiến tư vấn cho trường hợp cụ thể. Căn cứ: ${esc(d.doc_no)}${d.doc_title ? " – " + esc(d.doc_title) : ""}.</p>
</section>${READY}</body></html>`;
}

export const DIEMMOI_PDF_OPTIONS = { format: "a4", printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: "<div></div>", footerTemplate: LETTER_FOOTER, margin: { top: "12mm", right: "14mm", bottom: "30mm", left: "14mm" } };

// ---------------- 3. Ảnh 4:5 (tự co chữ cho vừa khung) ----------------
const CARD_CSS = `${BASE}
html,body{width:1080px;height:1350px;overflow:hidden}
.slide{width:1080px;height:1350px;overflow:hidden;background:#fff;padding:72px 76px 0;display:flex;flex-direction:column;font-size:var(--f,1px)}
.slide.dark{background:radial-gradient(120% 80% at 50% 30%,#0B4377 0%,#002C54 60%,#001D38 100%);color:#fff}
.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:40px}.pg{font-size:22px;font-weight:700;color:var(--mut)}.dark .pg{color:#9FB3C8}
.body{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column}
.k{display:inline-block;background:var(--gold);color:var(--navy);font-weight:800;font-size:24em;letter-spacing:.08em;padding:.3em .7em;border-radius:6px;margin-bottom:26px;align-self:flex-start}
.kl{color:var(--green);font-weight:800;font-size:24em;letter-spacing:.08em;text-transform:uppercase;margin-bottom:14px}.dark .kl{color:var(--lime)}
h1{font-size:72em;line-height:1.12;font-weight:800;margin-bottom:26px}h2{font-size:54em;line-height:1.15;font-weight:800;color:var(--navy);margin-bottom:28px}.dark h2{color:#fff}
.sub{font-size:30em;line-height:1.45;color:#C5D3E3}.sub b{color:#fff}
.row{display:flex;gap:24px;padding:.75em 0;border-bottom:2px solid var(--line);font-size:29em;line-height:1.42}.row:last-child{border:0}.row .n{font-weight:800;color:var(--lime);min-width:2.3em;font-size:1.5em;line-height:1}.row b{color:var(--navy)}
.card{border-radius:20px;padding:.9em 1.1em;margin-bottom:20px;font-size:28em;line-height:1.45;background:var(--soft)}.card b{color:var(--navy)}.dark .card{background:rgba(255,255,255,.08)}.dark .card b{color:#fff}
.card.y{background:var(--goldsoft)}.dark .card.y{background:#FBB040;color:#002C54}.dark .card.y b{color:#002C54}.tl2 .it{display:flex;gap:28px;padding:.7em 0;border-bottom:2px solid var(--line);font-size:28em;line-height:1.42}.tl2 .it:last-child{border:0}.tl2 .d{font-weight:800;color:var(--navy);min-width:7.6em;font-size:1.3em}
ul.ck2{list-style:none}ul.ck2 li{position:relative;padding-left:1.7em;margin-bottom:.6em;font-size:28em;line-height:1.4}ul.ck2 li:before{content:"";position:absolute;left:0;top:.2em;width:.95em;height:.95em;border:3px solid var(--lime);border-radius:6px}
.cta2{display:flex;gap:30px;align-items:center;background:rgba(255,255,255,.08);border-radius:20px;padding:26px;margin-top:auto;margin-bottom:24px}.cta2 .qr{background:#fff;border-radius:16px;padding:12px;flex:none}.cta2 .qr svg{width:180px;height:180px;display:block}
.bot{padding:24px 0 38px;display:flex;justify-content:space-between;font-size:21px;color:var(--mut);border-top:2px solid var(--line)}.dark .bot{color:#9FB3C8;border-color:rgba(255,255,255,.15)}.sw{color:var(--green);font-weight:800}.dark .sw{color:var(--lime)}`;
// Co giãn chữ: --f giảm dần từ 1.3px tới khi nội dung lọt khung (ít chữ thì chữ to, nhiều chữ thì nhỏ lại)
const FIT = `<script>window.__fit=function(){var s=document.querySelector('.slide'),b=s.querySelector('.body');var ok=false;for(var f=1.3;f>=0.5;f-=0.02){s.style.setProperty('--f',f+'px');if(b.scrollHeight<=b.clientHeight+1){ok=true;break}}document.body.setAttribute('data-fit',ok?f.toFixed(2):'overflow')}</script>`;

const cardShell = (d, i, n, inner, { dark = false, foot = "", swipe = "→" } = {}) => `<!doctype html><html lang="vi"><head><meta charset="utf-8">${FONTS}<style>${CARD_CSS}</style>${FIT}</head><body>
<section class="slide${dark ? " dark" : ""}"><div class="top">${LOGO(dark, 76)}<span class="pg">${i}/${n}</span></div><div class="body">${inner}</div>
<div class="bot"><span>${esc(foot)}</span><span class="sw">${swipe}</span></div></section>${READY}</body></html>`;

export function diemMoiCards(d) {
  const parts = arr(d.parts).slice(0, 4);
  const n = 2 + parts.length + 2;
  const cards = [];
  cards.push(cardShell(d, 1, n, `<span class="k">BẢN TIN CHUYÊN SÂU · ${esc(d.tag)}</span><h1>${esc(d.card_title)}</h1><p class="sub">${rich(d.apply_short)}</p>
    <div style="margin-top:auto;display:flex;gap:18px;flex-wrap:wrap">${parts.map((p, i) => `<div class="card" style="flex:1;min-width:40%;margin:0 0 18px"><div class="kl" style="font-size:.8em;margin:0 0 6px">Phần ${String.fromCharCode(65 + i)}</div>${esc(p.title)}</div>`).join("")}</div>`,
    { dark: true, foot: "THT Audit · a member of PA Global", swipe: "Lướt để xem →" }));
  cards.push(cardShell(d, 2, n, `<div class="kl">Tóm tắt trong 1 phút</div><h2>${arr(d.key_short).length} thay đổi chính</h2>${arr(d.key_short).map((k, i) => `<div class="row"><div class="n">${String(i + 1).padStart(2, "0")}</div><div>${rich(k)}</div></div>`).join("")}`, { foot: d.doc_no }));
  parts.forEach((p, i) => cards.push(cardShell(d, 3 + i, n, `<div class="kl">Phần ${String.fromCharCode(65 + i)} · ${esc(d.doc_short)}</div><h2>${esc(p.card_title)}</h2>${arr(p.card_points).map((x, j) => `<div class="card${j === p.card_points.length - 1 && p.card_points.length > 2 ? " y" : ""}">${rich(x)}</div>`).join("")}`,
    { dark: i % 2 === 1, foot: p.subtitle.split("·").pop().trim().slice(0, 60) })));
  cards.push(cardShell(d, n - 1, n, `<div class="kl">Mốc thời gian</div><h2>Áp dụng từ khi nào?</h2><div class="tl2">${arr(d.timeline).map((t) => `<div class="it"><div class="d">${esc(t.date)}</div><div>${rich(t.text)}</div></div>`).join("")}</div>`, { foot: d.doc_no }));
  cards.push(cardShell(d, n, n, `<div class="kl">Việc cần làm ngay</div><ul class="ck2">${arr(d.checklist_short).map((x) => `<li>${rich(x)}</li>`).join("")}</ul>
    <div class="cta2"><div class="qr">${QR(d.qr, 180)}</div><div><div style="font-size:32px;font-weight:800;margin-bottom:10px">Cần THT rà soát giúp?</div><div style="font-size:26px;line-height:1.5;color:#DCE6F0">Quét QR để gửi thông tin<br>${CONTACTS.map(([n, , t]) => `${n}: <b style="color:#fff">${t}</b>`).join("<br>")}<br>www.thtaudit.com.vn</div></div></div>`,
    { dark: true, foot: "Bản tin tham khảo, không thay thế văn bản gốc", swipe: "thtaudit.com.vn" }));
  return cards;
}

// ---------------- 4. Dựng, đánh số, chú thích ----------------
export function finalizeDiemMoi(env, d, meta) {
  return { ...d, number: meta.number, issue: meta.issue, date: meta.date || today(), qr: env.THT_FORM_URL || "https://form.thtaudit.com.vn/" };
}

export async function renderDiemMoi(env, doc, prefix) {
  const pdf = await htmlToPdf(env, diemMoiHtml(doc), DIEMMOI_PDF_OPTIONS);
  await env.FILES.put(`${prefix}/doc.pdf`, pdf, { httpMetadata: { contentType: "application/pdf" } });
  const cards = [];
  for (const [i, html] of diemMoiCards(doc).entries()) {
    const png = await screenshot(env, html, 1080, 1350, "png");
    await env.FILES.put(`${prefix}/card${String(i + 1).padStart(2, "0")}.png`, png, { httpMetadata: { contentType: "image/png" } });
    cards.push(png);
  }
  return { pdf, cards };
}

export async function nextDiemMoiNumber(env, kvGet, kvSet) {
  const y = vnNow().getUTCFullYear();
  const n = Number((await kvGet(env, `dm:seq:${y}`)) || 0) + 1;
  await kvSet(env, `dm:seq:${y}`, String(n));
  return { number: `BT-${String(n).padStart(3, "0")}/${y}/THT`, issue: String(n).padStart(2, "0") };
}

export const diemMoiFileName = (d) => `THT_Ban-tin-chuyen-sau_${String(d.number || "nhap").replace(/\//g, "-")}.pdf`;

export function diemMoiCaption(d) {
  const tags = ["#THTAudit", "#BanTinChuyenSau", `#${String(d.tag || "").replace(/\s+/g, "")}`, "#KeToanTruong"].filter((t) => t.length > 1).join(" ");
  const plain = (s) => String(s).replace(/[*][*]/g, "");
  return `📑 BẢN TIN CHUYÊN SÂU · ${d.doc_short}\n${d.title}\n\n${plain(d.apply_short)}\n\n✅ Điểm mới cần biết:\n${arr(d.key_short).map((k) => `• ${plain(k)}`).join("\n")}\n\n📌 Kế toán trưởng và Giám đốc nên rà soát ngay: ${arr(d.checklist_short).slice(0, 2).map(plain).join("; ")}.\n\n💬 Bình luận “BẢN TIN” để nhận file PDF đầy đủ (bảng so sánh, checklist, mốc thời gian). Cần rà soát cho doanh nghiệp của bạn? Nhắn tin cho THT.\n\n${tags}`;
}
