// Tư vấn theo yêu cầu: anh nêu vấn đề (/tuvan …) → Agent tra cứu nguồn chính thức → anh chọn:
//   ✉️ Thư tư vấn CHUNG gửi mọi khách hàng ("Kính gửi: Quý Khách hàng"), PDF tối đa 2 trang A4 (ưu tiên 1 trang), letterhead THT
//      → bản nháp → anh duyệt → cấp số, lưu kho Thư tư vấn, tự đồng bộ sang My THT (gửi email theo danh sách KH ở đó)
//   🖼 Poster – đi tiếp luồng bản tin như cũ (duyệt rồi đăng các kênh)
import "../public/templates.js";
import { NOW_LOGO } from "./brand.js";
import { claude, modelFor } from "./claude.js";
import { AGENT_DOMAINS } from "./agent.js";
import { viewer, same } from "./hub.js";

const VN = 7 * 3600e3;
const vnNow = () => new Date(Date.now() + VN);
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ---------------- 1. Tra cứu + soạn nội dung ----------------
const ADVICE_TOOL = {
  name: "advice",
  description: "Nội dung thư tư vấn gửi khách hàng (ưu tiên 1 trang, tối đa 2 trang A4)",
  input_schema: {
    type: "object",
    properties: {
      subject: { type: "string", description: "V/v ngắn gọn, ≤ 14 từ, vd 'Thuế GTGT đối với hoạt động cho thuê nhà của cá nhân'" },
      question: { type: "string", description: "Nêu vấn đề nhiều doanh nghiệp đang quan tâm, 1–2 câu, văn phong trang trọng (thư gửi chung mọi khách hàng)" },
      conclusion: { type: "string", description: "Kết luận trả lời thẳng câu hỏi, ≤ 60 từ, có con số/thời hạn nếu có" },
      analysis: { type: "array", maxItems: 5, description: "Phân tích, mỗi ý ngắn gọn (thường ≤ 80 từ), dẫn đúng điều/khoản",
        items: { type: "object", properties: { heading: { type: "string", description: "≤ 8 từ" }, text: { type: "string" } }, required: ["heading", "text"] } },
      legal_basis: { type: "array", minItems: 1, maxItems: 8, description: "Căn cứ pháp lý đang có hiệu lực",
        items: { type: "object", properties: {
          doc: { type: "string", description: "Tên đầy đủ: loại văn bản + số hiệu + ngày ban hành + cơ quan, vd 'Nghị định 70/2025/NĐ-CP ngày 20/3/2025 của Chính phủ'" },
          article: { type: "string", description: "Điều/khoản/điểm áp dụng, vd 'Điều 4, khoản 2'" },
          url: { type: "string", description: "Link nguồn đã đọc, rỗng nếu không có" } }, required: ["doc", "article"] } },
      recommendations: { type: "array", maxItems: 5, items: { type: "string" }, description: "Việc Quý khách nên làm, mỗi ý ≤ 30 từ" },
      caveat: { type: "string", description: "Giới hạn/điều kiện của ý kiến tư vấn, ≤ 40 từ" },
      uncertain: { type: "array", items: { type: "string" }, maxItems: 4, description: "Điểm em CHƯA chắc hoặc cần anh kiểm tra lại (chỉ báo nội bộ, không in vào thư)" },
    },
    required: ["subject", "question", "conclusion", "analysis", "legal_basis", "recommendations", "caveat"],
  },
};

export async function researchAdvice(env, question) {
  const today = vnNow().toISOString().slice(0, 10).split("-").reverse().join("/");
  const system = `Bạn là chuyên gia tư vấn thuế – kế toán – kiểm toán của Công ty TNHH Kiểm toán và Tư vấn THT. Hôm nay ${today}.
Nhiệm vụ: viết một THƯ TƯ VẤN CHUNG gửi qua email tới tất cả khách hàng của THT (kính gửi "Quý Khách hàng", không nêu tên doanh nghiệp cụ thể), ngắn gọn – ưu tiên 1 trang, tối đa 2 trang A4 – về vấn đề dưới đây.
- Dùng web_search (tối đa ${env.ADVICE_SEARCH_MAX || 8} lượt) để tìm văn bản pháp luật ĐANG CÓ HIỆU LỰC trên trang chính thức. Có thể đọc thuvienphapluat.vn / luatvietnam.vn để tra văn bản hợp nhất, nhưng phải ghi số hiệu văn bản gốc.
- Kiểm tra văn bản đã bị thay thế/sửa đổi chưa (đặc biệt quy định thay đổi từ 2025–2026). Ưu tiên văn bản mới nhất.
- Mỗi kết luận phải có căn cứ: số hiệu, ngày, điều/khoản. Không bịa số hiệu, không bịa con số. Điểm nào không chắc thì đưa vào 'uncertain', không đưa vào thư.
- Văn phong: trang trọng, xưng "THT" – gọi "Quý Khách hàng", câu ngắn, dễ hiểu với chủ doanh nghiệp; nội dung áp dụng chung, nếu khác nhau theo loại hình (DN, hộ kinh doanh, cá nhân) thì nêu rõ từng trường hợp.
- Ưu tiên ngắn gọn: thường 350–450 từ (1 trang); chỉ khi vấn đề phức tạp mới viết dài hơn, tối đa khoảng 800 từ (2 trang).
Gọi công cụ advice đúng một lần.`;
  const tools = [
    { type: "web_search_20250305", name: "web_search", max_uses: Number(env.ADVICE_SEARCH_MAX || 8), allowed_domains: [...AGENT_DOMAINS, "thuvienphapluat.vn", "luatvietnam.vn"] },
    ADVICE_TOOL,
  ];
  let messages = [{ role: "user", content: `Vấn đề cần tư vấn: ${question}` }];
  for (let turn = 0; turn < 4; turn++) {
    const msg = await claude(env, { model: modelFor(env, env.ADVICE_QUALITY || "strong"), max_tokens: 16000, system, tools, messages });
    const rep = msg.content.find((b) => b.type === "tool_use" && b.name === "advice")?.input;
    if (rep) return rep;
    messages = [...messages, { role: "assistant", content: msg.content }];
    if (msg.stop_reason === "pause_turn") continue;
    messages.push({ role: "user", content: "Gọi công cụ advice ngay với những gì đã tra được." });
    const fin = await claude(env, { model: modelFor(env, env.ADVICE_QUALITY || "strong"), max_tokens: 12000, system, tools: [ADVICE_TOOL], tool_choice: { type: "tool", name: "advice" }, messages });
    const r2 = fin.content.find((b) => b.type === "tool_use")?.input;
    if (r2) return r2;
  }
  throw new Error("Không tổng hợp được nội dung tư vấn");
}

// Sửa nội dung thư theo yêu cầu của anh (không tra cứu lại, giữ căn cứ đã có trừ khi anh yêu cầu)
export async function reviseAdvice(env, adv, instruction) {
  const { id, chat, ask, created_at, number, approved, poster_job, dropped, ...content } = adv;
  const msg = await claude(env, { model: modelFor(env, "fast"), max_tokens: 12000,
    system: "Bạn biên tập thư tư vấn chung của Công ty TNHH Kiểm toán và Tư vấn THT gửi Quý Khách hàng. Sửa nội dung theo yêu cầu, giữ đúng căn cứ pháp lý (không bịa số hiệu), giữ ngắn gọn (ưu tiên 1 trang, tối đa 2 trang A4 – khoảng 800 từ). Gọi công cụ advice với toàn bộ nội dung sau khi sửa.",
    tools: [ADVICE_TOOL], tool_choice: { type: "tool", name: "advice" },
    messages: [{ role: "user", content: `Nội dung hiện tại:\n${JSON.stringify(content)}\n\nYêu cầu sửa: ${instruction}` }] });
  const r = msg.content.find((b) => b.type === "tool_use")?.input;
  if (!r) throw new Error("Không sửa được nội dung thư");
  return r;
}

// Văn bản nguồn để soạn poster từ cùng nội dung tư vấn
export function adviceSource(a) {
  return [
    `Chủ đề: ${a.subject}`, `Vấn đề: ${a.question}`, `Kết luận: ${a.conclusion}`,
    ...(a.analysis || []).map((x) => `- ${x.heading}: ${x.text}`),
    "Căn cứ pháp lý:", ...(a.legal_basis || []).map((b) => `- ${b.doc}, ${b.article}${b.url ? " – " + b.url : ""}`),
    "Khuyến nghị:", ...(a.recommendations || []).map((x) => `- ${x}`), "",
    "Đây là nội dung tư vấn THT vừa tra cứu theo yêu cầu. Soạn bản tin poster dựa trên nội dung trên; giữ đúng số hiệu, điều khoản; ý nào không chắc thì bỏ.",
  ].join("\n");
}

// Tóm tắt gửi Telegram để anh chọn đầu ra
export function adviceSummary(a) {
  return [
    `📋 Tư vấn: ${a.subject}`, "", `✅ ${a.conclusion}`, "",
    "📚 Căn cứ:", ...(a.legal_basis || []).map((b) => `• ${b.doc} – ${b.article}`),
    a.uncertain?.length ? "\n❓ Anh kiểm tra lại:\n" + a.uncertain.map((x) => `• ${x}`).join("\n") : "",
    "\nChọn đầu ra:",
  ].filter((x) => x !== "").join("\n");
}

// ---------------- 2. Thư tư vấn PDF (mẫu v1.6 – anh duyệt 18/12/2026) ----------------
// Đầu thư: logo THT · PA Global (trái) + logo NOW Accounting (phải), vạch 3 màu THT mảnh. Chữ Arial 10,5pt canh đều.
// Liên hệ TP.HCM + Đà Nẵng ở chân trang (lặp mọi trang). Cuối thư: đoạn miễn trừ → Trân trọng./. → TM. Công ty / GIÁM ĐỐC.
const FONT = "Arial, 'Liberation Sans', Helvetica, sans-serif";
export const LETTER_CSS = `@page{size:A4;margin:14mm 20mm 22mm 22mm}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#fff}
body{font-family:${FONT};font-size:10.5pt;line-height:1.45;color:#1a1a1a;-webkit-print-color-adjust:exact;print-color-adjust:exact}
p{text-align:justify;text-justify:inter-word;margin:0 0 4pt}
.hd{display:flex;justify-content:space-between;align-items:center;padding-bottom:6pt}
.hd .tht svg{height:15mm;width:auto;display:block}
.hd .now img{height:13mm;width:13mm;display:block}
.rule{display:flex;align-items:center;margin:1pt 0 12pt}.rule i{display:block;width:7mm;height:1.6pt}.rule span{flex:1;height:.5pt;background:#BFC6CE;margin-left:1.5mm}
.meta{display:flex;justify-content:space-between;margin:2pt 0 12pt}.meta .d{font-style:italic}
h1{text-align:center;font-size:14pt;font-weight:700;letter-spacing:.06em;margin-bottom:3pt}
.vv{text-align:center;font-weight:700;font-size:10.5pt;margin:0 10mm 10pt;line-height:1.35}
.to{margin-bottom:8pt}
h2{font-size:10.5pt;letter-spacing:.02em;color:#002C54;font-weight:700;text-transform:uppercase;margin:8pt 0 3pt;break-after:avoid}
h3{font-size:10.5pt;font-weight:700;font-style:italic;margin:6pt 0 3pt;break-after:avoid}
ol.lst,ul.lst{margin:0 0 5pt 8mm}ol.lst li,ul.lst li{text-align:justify;margin-bottom:3pt}
ul.dash{list-style:none;margin:0 0 5pt 0}ul.dash li{text-align:justify;padding-left:6mm;text-indent:-4mm;margin-bottom:3pt}ul.dash li:before{content:"– "}
.note{border-left:2.2pt solid #77C043;background:#F4F7F2;padding:5pt 8pt;margin:5pt 0 6pt;break-inside:avoid}.note p:last-child{margin-bottom:0}
table{width:100%;border-collapse:collapse;margin:3pt 0 6pt;font-size:9.8pt;line-height:1.35}
th,td{border:.6pt solid #8A939C;padding:3pt 5pt;vertical-align:top;text-align:left}
th{background:#E9EEF4;font-weight:700;text-align:center}tr{break-inside:avoid}td.c{text-align:center}
.end{break-inside:avoid}.sign{display:flex;justify-content:flex-end;margin-top:8pt}
.sign .r{text-align:center;min-width:78mm}.sign .r .t{font-weight:700}.sign .r .n{margin-top:22mm;font-weight:700}`;

export const LETTER_DISCLAIMER = "không thay thế ý kiến tư vấn cho từng trường hợp cụ thể. Mọi trường hợp cụ thể, xin vui lòng liên hệ THT để được tư vấn chi tiết.";

// Khung thư dùng chung cho mọi loại Thư tư vấn: body = HTML phần nội dung (đã escape)
export function letterShell(env, { number, subject, body, source = "được tổng hợp từ các văn bản nêu trên", caveat = "", heading = "THƯ TƯ VẤN", docWord = "Thư tư vấn", date = "" }) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : vnNow(), dd = (n) => String(n).padStart(2, "0");
  const place = env.LETTER_PLACE || "Đà Nẵng";
  const title = env.LETTER_SIGNER_TITLE || "GIÁM ĐỐC";
  const name = env.LETTER_SIGNER_NAME || "";
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><style>${LETTER_CSS}</style></head><body>
<div class="hd"><div class="tht">${globalThis.THTTemplates.thtLogo(false, 58)}</div><div class="now"><img src="${NOW_LOGO}" alt="NOW Accounting"></div></div>
<div class="rule"><i style="background:#FBB040"></i><i style="background:#00A651"></i><i style="background:#ED1C24"></i><span></span></div>
<div class="meta"><div>Số: ${esc(number)}</div><div class="d">${esc(place)}, ngày ${dd(d.getUTCDate())} tháng ${dd(d.getUTCMonth() + 1)} năm ${d.getUTCFullYear()}</div></div>
<h1>${esc(heading)}</h1>
<div class="vv">V/v: ${esc(subject)}</div>
<div class="to"><b>Kính gửi:</b> Quý Khách hàng.</div>
${body}
<p>${caveat ? esc(caveat.replace(/\s*\.?\s*$/, ". ")) : ""}${esc(docWord)} mang tính thông tin chung, ${esc(source)}; ${LETTER_DISCLAIMER}</p>
<div class="end"><p>Trân trọng./.</p>
<div class="sign"><div class="r"><div class="t">TM. CÔNG TY TNHH KIỂM TOÁN<br>VÀ TƯ VẤN THT</div><div class="t">${esc(title)}</div><div class="n">${esc(name) || "&nbsp;"}</div></div></div></div>
<script>(async function(){try{await document.fonts.ready}catch(e){}document.body.setAttribute('data-ready','1');})();</script>
</body></html>`;
}

// Thư tư vấn định kỳ / theo câu hỏi (/tuvan): giữ cấu trúc cũ – Căn cứ pháp lý → Ý kiến tư vấn (kết luận + phân tích) → Khuyến nghị
export function letterHtml(env, a, meta) {
  const basis = (a.legal_basis || []).map((b, i, all) => `<li>${esc(b.article ? `${b.article} ${b.doc}` : b.doc)}${i < all.length - 1 ? ";" : "."}</li>`).join("");
  const analysis = (a.analysis || []).map((x, i) => `<h3>${i + 1}. ${esc(x.heading)}</h3><p>${esc(x.text)}</p>`).join("");
  const recs = (a.recommendations || []).map((x) => `<li>${esc(x)}</li>`).join("");
  let n = 0; const R = () => ["I", "II", "III", "IV"][n++];
  const body = `<p>Công ty TNHH Kiểm toán và Tư vấn THT (sau đây gọi là “THT”) trân trọng cảm ơn Quý Khách hàng đã tin tưởng sử dụng dịch vụ của THT trong thời gian qua.</p>
<p>${esc(a.question)} THT trân trọng gửi Quý Khách hàng ý kiến tư vấn như sau:</p>
${basis ? `<h2>${R()}. Căn cứ pháp lý</h2><ul class="dash">${basis}</ul>` : ""}
<h2>${R()}. Ý kiến tư vấn</h2>
<div class="note"><p><b>Kết luận:</b> ${esc(a.conclusion)}</p></div>
${analysis}
${recs ? `<h2>${R()}. Khuyến nghị của THT</h2><ol class="lst">${recs}</ol>` : ""}`;
  return letterShell(env, { number: meta.number, subject: a.subject, body, caveat: a.caveat, source: "được lập căn cứ các văn bản nêu tại Mục I có hiệu lực tại ngày lập thư" });
}

// Chân trang lặp ở mọi trang (Chromium footerTemplate: chỉ dùng style nội dòng)
export const LETTER_FOOTER = `<div style="width:100%;padding:0 20mm;font-family:${FONT};font-size:7.4pt;line-height:1.5;color:#5B626B;-webkit-print-color-adjust:exact;print-color-adjust:exact">
<div style="display:flex;align-items:center;gap:3mm"><div style="display:flex;width:12mm;height:1.2mm"><div style="flex:1;background:#F7A933"></div><div style="flex:1;background:#009A57"></div><div style="flex:1;background:#E0242B"></div></div><div style="flex:1;height:.4pt;background:#E3E1DC"></div><div style="color:#5B626B">Trang <span class="pageNumber"></span>/<span class="totalPages"></span></div></div>
<div style="display:flex;gap:10mm;margin-top:2.4mm">
<div style="flex:1"><span style="display:inline-block;width:1mm;height:2.6mm;background:#009A57;margin-right:1.6mm;vertical-align:-0.3mm"></span><b style="color:#23272D;letter-spacing:.06em">TRỤ SỞ CHÍNH</b> <i>/ Head Office</i><br>25 Hoàng Hoa Thám, Phường Gia Định, TP. Hồ Chí Minh<br>T: +84 28 3517 8796 · E: tht@thtaudit.com.vn</div>
<div style="flex:1"><span style="display:inline-block;width:1mm;height:2.6mm;background:#E0242B;margin-right:1.6mm;vertical-align:-0.3mm"></span><b style="color:#23272D;letter-spacing:.06em">CHI NHÁNH ĐÀ NẴNG</b> <i>/ Da Nang Branch</i><br>312 Lê Đại Hành, Phường Cẩm Lệ, TP. Đà Nẵng<br>T: +84 901 144 078 · E: danang@thtaudit.com.vn</div>
</div></div>`;
// Chân trang Thư tư vấn v1.6: vạch 3 màu + 2 văn phòng, số trang, website
export const LETTER_FOOTER_V16 = `<div style="width:100%;padding:0 20mm 0 22mm;font-family:${FONT};font-size:7.2pt;line-height:1.5;color:#5B626B;-webkit-print-color-adjust:exact;print-color-adjust:exact"><div style="display:flex;align-items:center;margin-bottom:1.4mm"><div style="width:7mm;height:1.1pt;background:#FBB040"></div><div style="width:7mm;height:1.1pt;background:#00A651"></div><div style="width:7mm;height:1.1pt;background:#ED1C24"></div><div style="flex:1;height:.4pt;background:#BFC6CE;margin-left:1.5mm"></div></div><div style="display:flex;justify-content:space-between;gap:4mm"><span><b style="color:#002C54">Trụ sở TP.HCM</b> · 25 Hoàng Hoa Thám, P. Gia Định · (028) 3517 8796 · tht@thtaudit.com.vn</span><span>Trang <span class="pageNumber"></span>/<span class="totalPages"></span></span></div><div style="display:flex;justify-content:space-between;gap:4mm"><span><b style="color:#002C54">Chi nhánh Đà Nẵng</b> · 312 Lê Đại Hành, P. Cẩm Lệ · 0901 144 078 · danang@thtaudit.com.vn</span><span>www.thtaudit.com.vn</span></div></div>`;
export const LETTER_PDF_OPTIONS = {
  format: "a4", printBackground: true, preferCSSPageSize: true,
  displayHeaderFooter: true, headerTemplate: "<div></div>", footerTemplate: LETTER_FOOTER_V16,
  margin: { top: "14mm", right: "20mm", bottom: "22mm", left: "22mm" },
};

export async function htmlToPdf(env, html, pdfOptions = LETTER_PDF_OPTIONS) {
  if (!env.CF_ACCOUNT_ID || !env.CF_API_TOKEN) throw new Error("Chưa cấu hình CF_ACCOUNT_ID / CF_API_TOKEN cho Browser Rendering");
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/browser-rendering/pdf`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.CF_API_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({
      html,
      gotoOptions: { waitUntil: "networkidle0", timeout: 30000 },
      waitForSelector: { selector: "body[data-ready]", timeout: 15000 },
      pdfOptions,
    }),
  });
  const type = res.headers.get("content-type") || "";
  if (!res.ok || !type.includes("pdf")) {
    let msg = res.status;
    try { const j = await res.json(); msg = j.errors?.[0]?.message || JSON.stringify(j).slice(0, 200); } catch (_) {}
    throw new Error(`Không tạo được PDF: ${msg}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

// ---------------- 3. Kho Thư tư vấn (D1 + R2) và đồng bộ sang My THT ----------------
async function ensure(env) {
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS letters (id TEXT PRIMARY KEY, number TEXT, subject TEXT, recipient TEXT, question TEXT,
    pdf_key TEXT, data TEXT, mytht TEXT, created_at TEXT, approved_at TEXT, synced INTEGER DEFAULT 0)`).run();
  for (const col of ["approved_at TEXT", "synced INTEGER DEFAULT 0"]) {
    try { await env.DB.prepare(`ALTER TABLE letters ADD COLUMN ${col}`).run(); } catch (_) {} // đã có cột
  }
}

export async function nextLetterNumber(env, kvGet, kvSet) {
  const y = vnNow().getUTCFullYear();
  const n = Number((await kvGet(env, `letter:seq:${y}`)) || 0) + 1;
  await kvSet(env, `letter:seq:${y}`, String(n));
  return `${String(n).padStart(3, "0")}/${y}/THT-TV`;
}

// Chỉ thư ĐÃ DUYỆT mới được lưu vào kho
export async function saveLetter(env, letter, pdf) {
  await ensure(env);
  const key = `letters/${letter.id}.pdf`;
  await env.FILES.put(key, pdf, { httpMetadata: { contentType: "application/pdf" } });
  await env.DB.prepare(`INSERT INTO letters (id, number, subject, recipient, question, pdf_key, data, mytht, created_at, approved_at, synced) VALUES (?1,?2,?3,'',?4,?5,?6,'',?7,?8,0)
    ON CONFLICT(id) DO UPDATE SET number=?2, subject=?3, question=?4, pdf_key=?5, data=?6, approved_at=?8, synced=0`)
    .bind(letter.id, letter.number, letter.subject, letter.question || "", key, JSON.stringify(letter.data || {}), letter.created_at, letter.approved_at).run();
  return key;
}

// kind: "thu_tu_van" (mặc định) | "chuyen_de" (Cẩm nang Giám đốc) – lưu trong data.kind
export const letterKind = (l) => (typeof l.data === "string" ? JSON.parse(l.data || "{}") : l.data || {}).kind || "thu_tu_van";
export const letterFileName = (l) => letterKind(l) === "chuyen_de"
  ? `THT_Cam-nang-Giam-doc_${l.number.replace(/\//g, "-")}.pdf`
  : letterKind(l) === "diem_moi" ? `THT_Ban-tin-chuyen-sau_${l.number.replace(/\//g, "-")}.pdf`
  : letterKind(l) === "tom_tat" ? `THT_Tom-tat-van-ban_${l.number.replace(/\//g, "-")}.pdf`
  : letterKind(l) === "tong_hop_tuan" ? `THT_Ban-tin-ke-toan-thue_${l.number.replace(/\//g, "-")}.pdf` : `THT_Thu-tu-van_${l.number.replace(/\//g, "-")}.pdf`;

const b64 = (bytes) => { let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); };

// Đẩy 1 thư đã duyệt sang My THT: POST {MYTHT_URL}/api/tvl_letter_put, header x-tht-key = MYTHT_KEY
async function pushToMyTHT(env, letter, pdf) {
  // Worker gọi Worker cùng tài khoản qua *.workers.dev bị Cloudflare chặn (lỗi 530/1042) → dùng Service Binding "MYTHT" nếu có
  const url = `${(env.MYTHT_URL || "https://mytht.internal").replace(/\/$/, "")}/api/tvl_letter_put`;
  const call = env.MYTHT && typeof env.MYTHT.fetch === "function" ? (u, o) => env.MYTHT.fetch(new Request(u, o)) : fetch;
  const res = await call(url, {
    method: "POST", headers: { "content-type": "application/json", "x-tht-key": env.MYTHT_KEY },
    body: JSON.stringify({
      id: letter.id, number: letter.number, subject: letter.subject, question: letter.question || "",
      kind: letterKind(letter), kind_label: KIND_LABEL[letterKind(letter)] || "Thư tư vấn", send_on: letter.data?.send_on || "",
      created_at: letter.created_at, approved_at: letter.approved_at,
      conclusion: letter.data?.conclusion || "", legal_basis: letter.data?.legal_basis || [], recommendations: letter.data?.recommendations || [],
      email: emailTemplate(letter),
      file: { name: letterFileName(letter), type: "application/pdf", base64: b64(pdf) },
    }),
  });
  const raw = await res.text();
  let j = {}; try { j = JSON.parse(raw); } catch (_) {}
  if (!res.ok || j.ok === false) {
    const code = (raw.match(/error code:?\s*(\d{4})/i) || [])[1];
    const hint = code === "1042" || res.status === 530 ? " – Cloudflare chặn worker gọi worker qua workers.dev, cần Service Binding MYTHT"
      : res.status === 404 ? " – My THT chưa có route /api/tvl_letter_put" : res.status === 401 || res.status === 403 ? " – sai khoá MYTHT_KEY / TVL_KEY" : "";
    throw new Error(`${j.error || `HTTP ${res.status}`}${code ? ` (mã ${code})` : ""}${hint}`);
  }
}

// Loại văn bản gửi sang My THT (để My THT hiển thị/lọc đúng loại và số hiệu)
export const KIND_LABEL = { thu_tu_van: "Thư tư vấn", tong_hop_tuan: "Bản tin Kế toán – Thuế", diem_moi: "Bản tin chuyên sâu", chuyen_de: "Cẩm nang Giám đốc", tom_tat: "Tóm tắt văn bản" };

// Tiêu đề + lời gửi email mẫu (My THT dùng khi gửi theo danh sách khách hàng)
export function emailTemplate(l) {
  const vv = l.subject.charAt(0).toLowerCase() + l.subject.slice(1);
  if (letterKind(l) === "tong_hop_tuan") return {
    subject: `[THT] Bản tin Kế toán – Thuế số ${l.number}: ${l.subject}`,
    body: `Kính gửi Quý Khách hàng,\n\nCông ty TNHH Kiểm toán và Tư vấn THT trân trọng gửi Quý Khách hàng Bản tin Kế toán – Thuế số ${l.number} (đính kèm): tổng hợp các tin pháp luật nổi bật trong tuần và lịch nộp báo cáo sắp đến hạn, để Ban Giám đốc và bộ phận kế toán chủ động sắp xếp thực hiện.${(l.data?.urgent || []).length ? `\n\n⚠ Các hạn nộp gần nhất cần lưu ý:\n${l.data.urgent.map((x) => `- ${x}`).join("\n")}` : ""}\n\nMọi trường hợp cụ thể, Quý Khách hàng vui lòng phản hồi email này hoặc liên hệ THT để được tư vấn chi tiết.\n\nTrân trọng,\nCông ty TNHH Kiểm toán và Tư vấn THT\nTP.HCM: (028) 3517 8796 · Đà Nẵng: 0901 144 078\nthtaudit.com.vn`,
  };
  if (letterKind(l) === "diem_moi") return {
    subject: `[THT] Bản tin chuyên sâu số ${l.number}: ${l.subject}`,
    body: `Kính gửi Quý Khách hàng,\n\nCông ty TNHH Kiểm toán và Tư vấn THT trân trọng gửi Quý Khách hàng Bản tin chuyên sâu số ${l.number} (đính kèm), tổng hợp các điểm mới đáng lưu ý, mốc áp dụng và danh sách việc cần làm dành cho Kế toán trưởng và Ban Giám đốc.\n\nNếu cần rà soát tác động cho trường hợp cụ thể của doanh nghiệp mình, Quý Khách hàng vui lòng phản hồi email này hoặc liên hệ THT.\n\nTrân trọng,\nCông ty TNHH Kiểm toán và Tư vấn THT\nthtaudit.com.vn`,
  };
  if (letterKind(l) === "tom_tat") return {
    subject: `[THT] Tóm tắt văn bản số ${l.number}: ${l.subject}`,
    body: `Kính gửi Quý Khách hàng,\n\nCông ty TNHH Kiểm toán và Tư vấn THT trân trọng gửi Quý Khách hàng bản Tóm tắt văn bản số ${l.number}: ${l.subject} (đính kèm).\n\nBản tóm tắt nêu các nội dung chính bằng lời dễ hiểu, kèm con số cần nhớ, việc cần làm và điều/khoản để tra cứu lại. Nếu cần áp dụng cho trường hợp cụ thể của doanh nghiệp mình, Quý Khách hàng vui lòng phản hồi email này hoặc liên hệ THT.\n\nTrân trọng,\nCông ty TNHH Kiểm toán và Tư vấn THT\nthtaudit.com.vn`,
  };
  if (letterKind(l) === "chuyen_de") return {
    subject: `[THT] Cẩm nang Giám đốc số ${l.number}: ${l.subject}`,
    body: `Kính gửi Quý Khách hàng,\n\nCông ty TNHH Kiểm toán và Tư vấn THT trân trọng gửi Quý Khách hàng tài liệu Cẩm nang Giám đốc số ${l.number}: ${l.subject} (đính kèm).\n\nTài liệu tổng hợp các quy định quan trọng, kèm ví dụ và danh sách việc cần làm để Ban Giám đốc nắm bắt nhanh. Nếu cần áp dụng cho trường hợp cụ thể của doanh nghiệp mình, Quý Khách hàng vui lòng phản hồi email này hoặc liên hệ THT.\n\nTrân trọng,\nCông ty TNHH Kiểm toán và Tư vấn THT\nthtaudit.com.vn`,
  };
  return {
    subject: `[THT] Thư tư vấn số ${l.number} – V/v: ${l.subject}`,
    body: `Kính gửi Quý Khách hàng,\n\nCông ty TNHH Kiểm toán và Tư vấn THT trân trọng gửi Quý Khách hàng Thư tư vấn số ${l.number} về việc ${vv} (đính kèm).\n\nNếu cần trao đổi thêm cho trường hợp cụ thể của doanh nghiệp mình, Quý Khách hàng vui lòng phản hồi email này hoặc liên hệ THT.\n\nTrân trọng,\nCông ty TNHH Kiểm toán và Tư vấn THT\nthtaudit.com.vn`,
  };
}

// Đồng bộ ngay sau khi duyệt; lỗi thì cron 15 phút tự gửi lại (retryLetterSync)
export async function syncLetter(env, letter, pdf) {
  if ((!env.MYTHT_URL && !env.MYTHT) || !env.MYTHT_KEY) return "đã lưu kho Thư tư vấn – My THT sẽ tự lấy về khi bật đồng bộ (chưa đặt MYTHT_URL/MYTHT_KEY)";
  try {
    await pushToMyTHT(env, letter, pdf);
    await env.DB.prepare("UPDATE letters SET synced = 1, mytht = ? WHERE id = ?").bind(`đã lưu vào My THT ${new Date().toISOString()}`, letter.id).run();
    return "đã lưu vào My THT";
  } catch (e) {
    await env.DB.prepare("UPDATE letters SET mytht = ? WHERE id = ?").bind(`lỗi: ${e.message}`.slice(0, 300), letter.id).run();
    return `chưa lưu được vào My THT (${e.message}) – em sẽ tự thử lại mỗi 15 phút`;
  }
}

export async function retryLetterSync(env) {
  if ((!env.MYTHT_URL && !env.MYTHT) || !env.MYTHT_KEY) return;
  await ensure(env);
  const rows = (await env.DB.prepare("SELECT * FROM letters WHERE approved_at IS NOT NULL AND (synced IS NULL OR synced = 0) ORDER BY approved_at LIMIT 5").all()).results || [];
  for (const r of rows) {
    const obj = await env.FILES.get(r.pdf_key);
    if (!obj) continue;
    const pdf = new Uint8Array(await obj.arrayBuffer());
    await syncLetter(env, { ...r, data: JSON.parse(r.data || "{}") }, pdf);
  }
}

// API kho thư (chỉ thư đã duyệt):
//   GET /hub/api/letters?q=&since=ISO  → { letters:[{id, number, subject, question, approved_at, pdf_url, email:{subject, body}, ...}] }
//   GET /hub/api/letters/<id>.pdf      → file PDF
//   POST /hub/api/letters/<id>/synced  → My THT báo đã lấy về (khi dùng cách kéo)
// Người xem: mật khẩu ứng dụng hoặc phiên Hub; máy chủ My THT: x-hub-key = HUB_KEY
export async function letterRoutes(request, env, url) {
  const key = request.headers.get("x-hub-key");
  const ok = (key && same(key, env.HUB_KEY || env.INTERNAL_KEY)) || (await viewer(request, env));
  if (!ok) return new Response(JSON.stringify({ error: "Cần đăng nhập" }), { status: 401, headers: { "content-type": "application/json" } });
  await ensure(env);
  const J = (d) => new Response(JSON.stringify(d), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  const m = url.pathname.match(/^\/hub\/api\/letters\/([A-Za-z0-9-]+)\.pdf$/);
  if (m) {
    const r = await env.DB.prepare("SELECT * FROM letters WHERE id = ?").bind(m[1]).first();
    const obj = r && (await env.FILES.get(r.pdf_key));
    if (!obj) return new Response("not found", { status: 404 });
    return new Response(obj.body, { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${letterFileName(r)}"` } });
  }
  const s = url.pathname.match(/^\/hub\/api\/letters\/([A-Za-z0-9-]+)\/synced$/);
  if (s && request.method === "POST") {
    await env.DB.prepare("UPDATE letters SET synced = 1, mytht = ? WHERE id = ?").bind(`đã lưu vào My THT ${new Date().toISOString()}`, s[1]).run();
    return J({ ok: true });
  }
  const q = (url.searchParams.get("q") || "").trim(), since = url.searchParams.get("since") || "";
  let sql = "SELECT id, number, subject, question, data, mytht, synced, created_at, approved_at FROM letters WHERE approved_at IS NOT NULL";
  const args = [];
  if (q) { sql += " AND (subject LIKE ? OR question LIKE ? OR number LIKE ?)"; args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (since) { sql += " AND approved_at > ?"; args.push(since); }
  sql += " ORDER BY approved_at DESC LIMIT 200";
  const rows = (await env.DB.prepare(sql).bind(...args).all()).results || [];
  const base = env.PUBLIC_BASE_URL || url.origin;
  return J({ letters: rows.map(({ data, ...r }) => {
    const d = JSON.parse(data || "{}");
    return { ...r, kind: d.kind || "thu_tu_van", kind_label: KIND_LABEL[d.kind || "thu_tu_van"], synced: !!r.synced, conclusion: d.conclusion || "", legal_basis: d.legal_basis || [], pdf_url: `${base}/hub/api/letters/${r.id}.pdf`, file_name: letterFileName({ ...r, data: d }), email: emailTemplate({ ...r, data: d }) };
  }) });
}
