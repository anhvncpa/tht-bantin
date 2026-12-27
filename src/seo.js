// 🌐 WEBSITE & SEO
//   Bản tin vừa đăng Facebook → viết thành bài chuẩn SEO cho thtaudit.com.vn, dẫn sang công cụ ở audit.com.vn
//   Bot KHÔNG tự đăng lên website (không giữ mật khẩu quản trị): bài nằm ở Hub (#/seo) để người phụ trách chép sang,
//   mỗi sáng bot dò sitemap và tự ghi nhận bài đã lên.
//   Chủ nhật: đếm bài mới, soát vài lỗi SEO cơ bản cho báo cáo thứ Hai. Tắt: SEO_ENABLED = "0".
import { claude, modelFor } from "./claude.js";
import { hubEvent } from "./hub.js";
import { PROF_RULES, seoOn, addDays, isoVN, seoCreate, seoGet, seoSave, seoList, SEO_STUCK } from "./mkt_store.js";

const siteOf = (env) => (env.SEO_SITE || "https://thtaudit.com.vn").replace(/\/$/, "");
const hubSiteOf = (env) => (env.SEO_HUB_SITE || "https://audit.com.vn").replace(/\/$/, "");
const UA = { "user-agent": "Mozilla/5.0 (compatible; THT-SEO-check)" };

// Công cụ ở audit.com.vn (đối chiếu sitemap mỗi lần viết, trang nào không còn thì không dẫn link)
export const HUB_TOOLS = {
  "tinh-thue-thu-nhap-ca-nhan": "Tính thuế thu nhập cá nhân từ tiền lương",
  "thue-nha-thau-nuoc-ngoai": "Tính thuế nhà thầu nước ngoài",
  "thue-cho-thue-nha": "Tính thuế cho thuê nhà, văn phòng",
  "tinh-thue-ho-kinh-doanh": "Tính thuế hộ kinh doanh",
  "thue-tieu-thu-dac-biet-o-to-dien": "Tính thuế tiêu thụ đặc biệt ô tô điện",
  "thue-tndn-lai-vay-ebitda": "Ước tính thuế TNDN và lãi vay được trừ",
  "mien-thue-tndn-3-nam": "Kiểm tra miễn thuế TNDN 3 năm đầu",
  "thue-suat-tndn-15-17": "Xác định thuế suất TNDN 15%, 17%",
  "thu-tuc-khuyen-mai": "Kiểm tra thủ tục khuyến mại",
  "doanh-nghiep-nho-va-vua": "Xác định doanh nghiệp siêu nhỏ, nhỏ, vừa",
  "doanh-nghiep-phai-kiem-toan": "Kiểm tra doanh nghiệp có phải kiểm toán báo cáo tài chính",
  "doc-hoa-don-xml": "Đọc hoá đơn điện tử .xml, xuất bảng kê Excel",
  "so-sanh-thong-tu-200-99": "So sánh Thông tư 200 và Thông tư 99",
  "chuyen-doi-nhat-ky-chung": "Chuyển đổi nhật ký chung",
  "tim-cong-van-thue": "Tìm công văn thuế",
  "thu-vien-van-ban-phap-luat": "Thư viện văn bản pháp luật thuế",
  "cong-van/thue-gtgt": "Công văn thuế giá trị gia tăng",
  "cong-van/quan-ly-thue": "Công văn quản lý thuế",
  "cong-van/hoa-don-chung-tu": "Công văn hoá đơn, chứng từ",
  "cong-van/thue-tndn": "Công văn thuế thu nhập doanh nghiệp",
  "cong-van/thue-tncn": "Công văn thuế thu nhập cá nhân",
  "cong-van/bao-hiem-lao-dong-tien-luong": "Công văn bảo hiểm, lao động, tiền lương",
  "cong-van/hai-quan-xuat-nhap-khau": "Công văn hải quan, xuất nhập khẩu",
  "cong-van/ke-toan-kiem-toan": "Công văn kế toán, kiểm toán",
  "cong-van/ho-ca-nhan-kinh-doanh": "Công văn hộ, cá nhân kinh doanh",
  "cong-van/thue-nha-thau": "Công văn thuế nhà thầu nước ngoài",
  "cong-van/giao-dich-lien-ket": "Công văn giao dịch liên kết",
};

// ---------- tiện ích ----------
export const plain = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
export function slugify(s, max = 80) {
  let out = "";
  for (const w of plain(s).split(/[^a-z0-9]+/).filter(Boolean)) { if (out.length + w.length + 1 > max) break; out += (out ? "-" : "") + w; }
  return out;
}
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const unesc = (s) => String(s || "").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
const arr = (x) => (Array.isArray(x) ? x : []);
const titleOf = (c) => [c?.title_line1, c?.title_line2].filter(Boolean).join(" ");

async function getText(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  const t = await r.text();
  if (!r.ok) throw new Error(`${new URL(url).host} trả về HTTP ${r.status}`);
  return t;
}
export function parseSitemap(xml) {
  return [...String(xml).matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({
    url: unesc((m[1].match(/<loc>\s*([^<]*)/) || [])[1]), date: ((m[1].match(/<lastmod>\s*([^<]*)/) || [])[1] || "").slice(0, 10),
  })).filter((x) => /^https?:/.test(x.url));
}
const lastSeg = (u) => { try { return decodeURIComponent(new URL(u).pathname).split("/").filter(Boolean).pop() || ""; } catch { return ""; } };
export function pageInfo(html) {
  const d = html.match(/<meta\s+name=['"]description['"]\s+content=(?:"([^"]*)"|'([^']*)')/i) || [];
  return { title: unesc((html.match(/<title>([^<]*)/i) || [])[1]), description: unesc(d[1] ?? d[2]) };
}

// Bài liên quan có sẵn trên website: từ càng hiếm càng nặng điểm (số công văn, tên chủ đề) nên không ra bài chung chung
export function relatedUrls(entries, text, n = 3) {
  const words = (s) => [...new Set(plain(s).split(/[^a-z0-9]+/).filter((w) => w.length > 1))];
  const list = entries.filter((e) => /\/vn\/[^/]+\/[^/]+/.test(e.url)).map((e) => ({ ...e, w: words(lastSeg(e.url)) }));
  const df = {}; for (const e of list) for (const w of e.w) df[w] = (df[w] || 0) + 1;
  const q = new Set(words(text));
  return list.map((e) => { const hit = e.w.filter((w) => q.has(w)); return { url: e.url, date: e.date, hits: hit.length, score: hit.reduce((a, w) => a + Math.log(list.length / df[w] + 1), 0) / Math.sqrt(e.w.length || 1) }; })
    .filter((e) => e.hits >= 4 && e.score >= 3.6).sort((a, b) => b.score - a.score || b.date.localeCompare(a.date)).slice(0, n);
}

// Số liệu trong bài mà bản tin gốc không có → phải bỏ hoặc nhờ người kiểm tra
export function strayNumbers(text, source) {
  const norm = (s) => s.replace(/[.,/]+$/, "").replace(/^0+(?=\d)/, "").replace(/\/0+(?=\d)/g, "/");
  const nums = (s) => (String(s).match(/\d[\d.,/]*/g) || []).map(norm);
  const src = new Set(nums(source).flatMap((x) => [x, ...x.split("/").map(norm)]));
  return [...new Set(nums(text))].filter((x) => !src.has(x) && !/^\d$/.test(x));
}
// Các cụm phạm quy tắc nghề (bắt chắc bằng code, ngoài phần dặn AI)
export const BANNED = /cam kết (?:kết quả|giảm|hoàn|100)|đảm bảo (?:giảm|không bị|hoàn|đậu)|bảo đảm (?:giảm|không bị)|né thuế|lách (?:thuế|luật)|(?:tốt|rẻ|uy tín|hàng đầu) nhất|số 1 việt nam/i;

// ---------- viết bài ----------
const S = (description, extra = {}) => ({ type: "string", description, ...extra });
const ARTICLE_TOOL = {
  name: "seo_article",
  description: "Bài viết chuẩn SEO cho website THT",
  input_schema: { type: "object", required: ["title", "meta_description", "keyword", "keywords", "intro", "sections", "faq", "tools"], properties: {
    title: S("35–65 ký tự, có từ khoá chính ở nửa đầu, không giật tít"),
    meta_description: S("120–155 ký tự, nêu ai bị ảnh hưởng và cần làm gì"),
    keyword: S("Từ khoá chính, 3–6 từ, đúng cách người Việt gõ Google"),
    keywords: { type: "array", minItems: 3, maxItems: 8, items: { type: "string" } },
    intro: S("2–3 câu trả lời ngay câu hỏi chính của người đọc, có từ khoá chính"),
    sections: { type: "array", minItems: 3, maxItems: 7, items: { type: "object", required: ["heading", "paragraphs"], properties: {
      heading: S("Tiêu đề mục, cụ thể"), paragraphs: { type: "array", minItems: 1, maxItems: 4, items: { type: "string" } }, bullets: { type: "array", maxItems: 8, items: { type: "string" } } } } },
    faq: { type: "array", minItems: 2, maxItems: 4, items: { type: "object", required: ["q", "a"], properties: { q: { type: "string" }, a: { type: "string" } } } },
    tools: { type: "array", maxItems: 2, items: { type: "string", enum: Object.keys(HUB_TOOLS) }, description: "Trang ở audit.com.vn thật sự giúp người đọc bài này; không có thì để trống" },
  } },
};
// Chỉ đưa phần nội dung đã kiểm chứng, bỏ các trường kỹ thuật và ghi chú nội bộ
function sourceText(c) {
  const { corrections, uncertain, panel, qa, qa_fixed, share, hashtags, tiktok_caption, youtube_tags, youtube_title, slug, ...rest } = c;
  return JSON.stringify(rest, (k, v) => (v === "" || v == null ? undefined : v), 1).slice(0, 40000);
}
const bodyText = (a) => [a.title, a.meta_description, a.intro, ...arr(a.sections).flatMap((s) => [s.heading, ...arr(s.paragraphs), ...arr(s.bullets)]), ...arr(a.faq).flatMap((f) => [f.q, f.a])].join("\n");

export function checkArticle(a, source) {
  const out = [], t = String(a.title || ""), d = String(a.meta_description || ""), body = bodyText(a), stray = strayNumbers(body, source);
  if (stray.length) out.push(`Số liệu không có trong bản tin gốc: ${stray.slice(0, 8).join(", ")}`);
  if (BANNED.test(body)) out.push(`Câu phạm quy tắc nghề: “${body.match(BANNED)[0]}”`);
  if (t.length < 25 || t.length > 70) out.push(`Tiêu đề ${t.length} ký tự (nên 35–65)`);
  if (d.length < 100 || d.length > 165) out.push(`Mô tả ${d.length} ký tự (nên 120–155)`);
  if (a.keyword && !plain(t).includes(plain(a.keyword))) out.push("Tiêu đề chưa có từ khoá chính");
  if (body.split(/\s+/).length < 400) out.push("Bài hơi ngắn (dưới 400 từ)");
  return out;
}

async function write(env, source, note = "", prev = null) {
  const system = `Bạn là biên tập viên website của Công ty TNHH Kiểm toán và Tư vấn THT. Viết lại bản tin đã duyệt thành bài 600–900 từ cho chủ doanh nghiệp và kế toán Việt Nam, đọc được trên Google.
- CHỈ dùng thông tin trong bản tin. Không thêm số liệu, ngày, mức phạt, số hiệu văn bản nào không có trong đó; thiếu thì nói chung, không đoán.
- Trả lời câu hỏi chính ngay đầu bài; sau đó: ai áp dụng, nội dung chính, việc cần làm, căn cứ pháp lý. Câu ngắn, từ dễ hiểu, không nhồi từ khoá.
- Văn bản thuần, không HTML, không markdown, không emoji, không chèn link (hệ thống tự chèn).
- ${PROF_RULES}
Gọi seo_article đúng một lần.`;
  const msg = await claude(env, { model: modelFor(env, env.SEO_QUALITY || "strong"), max_tokens: 7000, system, tools: [ARTICLE_TOOL], tool_choice: { type: "tool", name: "seo_article" },
    messages: [{ role: "user", content: `Bản tin đã duyệt:\n${source}${prev ? `\n\nBài đã viết:\n${JSON.stringify(prev)}` : ""}${note ? `\n\nYêu cầu: ${note}` : ""}` }] });
  const a = msg.content.find((b) => b.type === "tool_use" && b.name === "seo_article")?.input;
  if (!a?.title || !arr(a.sections).length) throw new Error("AI chưa trả về bài viết");
  return a;
}

export function articleHtml(env, a, related = []) {
  const p = (s) => `<p>${esc(s)}</p>`, li = (x) => `<li>${x}</li>`, link = (u, t) => `<a href="${esc(u)}">${esc(t)}</a>`;
  const tools = arr(a.tools).filter((k) => HUB_TOOLS[k]);
  return [
    p(a.intro),
    ...arr(a.sections).map((s) => `<h2>${esc(s.heading)}</h2>\n${arr(s.paragraphs).map(p).join("\n")}${arr(s.bullets).length ? `\n<ul>${s.bullets.map((b) => li(esc(b))).join("")}</ul>` : ""}`),
    arr(a.faq).length ? `<h2>Câu hỏi thường gặp</h2>\n${a.faq.map((f) => `<h3>${esc(f.q)}</h3>\n${p(f.a)}`).join("\n")}` : "",
    tools.length ? `<h2>Công cụ miễn phí liên quan</h2>\n<ul>${tools.map((k) => li(link(`${hubSiteOf(env)}/${k}`, HUB_TOOLS[k]))).join("")}</ul>` : "",
    related.length ? `<h2>Xem thêm</h2>\n<ul>${related.map((r) => li(link(r.url, r.title))).join("")}</ul>` : "",
    `<p><em>Bài viết để tham khảo, không thay thế văn bản gốc. Cần trao đổi về trường hợp cụ thể, Quý doanh nghiệp gửi câu hỏi tại ${link(env.DEFAULT_QR_URL || "https://form.thtaudit.com.vn/", "form THT")}.</em></p>`,
  ].filter(Boolean).join("\n");
}

const hub = (env, id, title, step, status, text, detail) => hubEvent(env, { agent: "website", run: `seo-${id}`, runTitle: `Bài website: ${title}`, step, status, title: text, detail });
const hubLink = (env, id) => `${env.PUBLIC_BASE_URL}/hub/#/seo/${id}`;
const itemKb = (env, id) => ({ reply_markup: { inline_keyboard: [[{ text: "📋 Mở bài để chép", url: hubLink(env, id) }],
  [{ text: "✅ Đã đăng web", callback_data: `seo:${id}:done` }, { text: "🔁 Viết lại", callback_data: `seo:${id}:re` }, { text: "🗑 Bỏ", callback_data: `seo:${id}:skip` }]] } });

// Task "seo": viết bài cho 1 bản tin đã đăng (chạy lại nhiều lần vẫn chỉ 1 bài, trừ khi bấm Viết lại)
export async function writeForJob(env, deps, { jobId, content, redo = false }) {
  if (!seoOn(env) || !content) return;
  const base = titleOf(content) || jobId;
  if (!(await seoCreate(env, jobId, base)) && !redo) return;
  const old = await seoGet(env, jobId);
  await hub(env, jobId, base, "write", "start", "Viết bài cho website");
  const henv = { ...env, HUB_AGENT: "website", HUB_RUN: `seo-${jobId}`, HUB_STEP: "write", HUB_LABEL: "Viết bài website" };
  try {
    const source = sourceText(content);
    let a = await write(henv, source), checks = checkArticle(a, source);
    if (checks.length) {   // cho AI sửa 1 lần; chỗ nào còn lại thì báo người đăng
      try {
        const b = await write(henv, source, `Sửa đúng các điểm sau, giữ phần còn lại:\n- ${checks.join("\n- ")}`, a), c2 = checkArticle(b, source);
        if (c2.length <= checks.length) { a = b; checks = c2; }
      } catch (e) { console.log("seo fix", e.message); }
    }
    let related = [];
    try {
      const [site, hubSite] = await Promise.all([getText(`${siteOf(env)}/sitemap.xml`).then(parseSitemap), getText(`${hubSiteOf(env)}/sitemap.xml`).then(parseSitemap).catch(() => [])]);
      if (hubSite.length) a.tools = arr(a.tools).filter((k) => hubSite.some((e) => e.url === `${hubSiteOf(env)}/${k}`));
      related = (await Promise.all(relatedUrls(site, [a.title, ...arr(a.keywords), ...arr(content.legal_basis).map((x) => x.ref), content.doc_ref].join(" ")).map(async (r) => {
        try { return { url: r.url, title: pageInfo(await getText(r.url)).title }; } catch { return null; }
      }))).filter((r) => r?.title);
    } catch (e) { console.log("seo related", e.message); }   // không có link liên quan vẫn dùng được bài
    const uncertain = arr(content.uncertain).map((x) => `Bản tin gốc còn cần kiểm tra: ${typeof x === "string" ? x : JSON.stringify(x)}`);
    const data = { ...a, related, checks: [...checks, ...uncertain], html: articleHtml(env, a, related), words: bodyText(a).split(/\s+/).length };
    await seoSave(env, jobId, { status: "ready", title: a.title, slug: slugify(a.title), data });
    await hub(env, jobId, base, "write", "waiting", `Bài website chờ đăng: ${a.title}`, data.checks.join("\n"));
    if (deps.chat) await deps.send(env, deps.chat, [`🌐 Bài website đã soạn xong, chờ đăng lên thtaudit.com.vn`, a.title, `${data.words} từ · từ khoá: ${a.keyword}`,
      data.checks.length ? `⚠️ Xem lại trước khi đăng:\n${data.checks.slice(0, 5).map((x) => `• ${x}`).join("\n")}` : ""].filter(Boolean).join("\n"), itemKb(env, jobId));
  } catch (e) {
    await seoSave(env, jobId, { status: old?.data?.html ? "ready" : "failed" });   // viết lại không được thì giữ bài cũ
    await hub(env, jobId, base, "write", "error", "Chưa viết được bài website", e.message);
    if (redo && deps.chat) await deps.send(env, deps.chat, `🌐 Em chưa viết lại được bài “${base}”${old?.data?.html ? ", em giữ bản cũ" : ""}. ${e.message.slice(0, 150)}`);
  }
}

// ---------- theo dõi bài đã lên web ----------
const jac = (a, b) => { a = new Set(a.split("-")); b = new Set(b.split("-")); const i = [...a].filter((x) => b.has(x)).length; return i / (a.size + b.size - i || 1); };
export const matchEntry = (entries, slug, since) => entries.find((e) => lastSeg(e.url) === slug) || entries.find((e) => e.date >= since && jac(lastSeg(e.url), slug) >= 0.8) || null;

export async function syncPublished(env, entries = null) {
  const ready = (await seoList(env, "ready")).filter((x) => x.slug);
  if (!ready.length) return 0;
  entries ??= parseSitemap(await getText(`${siteOf(env)}/sitemap.xml`));
  let n = 0;
  for (const x of ready) {
    const hit = matchEntry(entries, x.slug, addDays(x.created_at.slice(0, 10), -1));
    if (!hit) continue;
    await seoSave(env, x.job_id, { status: "published", url: hit.url }); n++;
    await hub(env, x.job_id, x.title, "track", "done", "Bài đã lên website", hit.url);
  }
  return n;
}

// Chủ nhật: số bài mới + lỗi SEO cơ bản
export async function siteWeek(env, week) {
  const site = siteOf(env), entries = parseSitemap(await getText(`${site}/sitemap.xml`));
  await syncPublished(env, entries);
  const end = addDays(week, 7), vn = entries.filter((e) => /\/vn\//.test(e.url)), fresh = vn.filter((e) => e.date >= week && e.date < end), issues = [];
  const grab = (u) => getText(u).then(pageInfo).catch(() => null);
  const [home, ghost, ...pages] = await Promise.all([grab(`${site}/`), fetch(`${site}/trang-khong-ton-tai-${week}`, { headers: UA, signal: AbortSignal.timeout(20000) }).then((r) => r.status).catch(() => 0), ...fresh.slice(0, 8).map((e) => grab(e.url).then((p) => p && { ...p, url: e.url }))]);
  if (home && !/[à-ỹđ]/i.test(home.title.normalize("NFC"))) issues.push(`Tiêu đề trang chủ gửi cho Google đang là tiếng Anh: “${home.title}”`);
  if (ghost === 200) issues.push("Trang không tồn tại vẫn trả về mã 200, đúng ra phải là 404");
  const bad = pages.filter((p) => p && (p.title.length > 75 || !p.description || p.description.length < 70));
  if (bad.length) issues.push(`${bad.length}/${pages.filter(Boolean).length} bài mới có tiêu đề quá dài hoặc thiếu mô tả`);
  const out = { web_total: vn.length, web_new: fresh.length, web_issues: issues };
  await hubEvent(env, { agent: "website", run: `seo-week-${week}`, runTitle: `Soát website tuần ${week}`, step: "audit", status: "done", title: `${fresh.length} bài mới, ${issues.length} điểm SEO cần sửa`, detail: issues.join("\n") });
  return out;
}

// ---------- Telegram ----------
export async function onSeoButton(env, deps, id, arg, clearKb) {
  const x = await seoGet(env, id), say = (t) => deps.send(env, deps.chat, t);
  if (!x) return say("🌐 Em không tìm thấy bài này.");
  if (arg === "re") {
    if (x.status === "writing" && Date.now() - Date.parse(x.updated_at) < SEO_STUCK) return say("🌐 Em đang viết bài này rồi.");
    await clearKb(); await seoSave(env, id, { status: "writing" });
    await say("🌐 Em viết lại bài (1–2 phút)…");
    return env.JOBS.send({ type: "seo", jobId: id, redo: true, chat: deps.chat });
  }
  if (arg !== "done" && arg !== "skip") return;
  await clearKb();
  await seoSave(env, id, { status: arg === "done" ? "published" : "skipped" });
  await hub(env, id, x.title, "track", "done", arg === "done" ? "Đã đăng lên website" : "Bỏ qua bài này");
  return say(arg === "done" ? "🌐 Đã ghi nhận bài lên website." : "🌐 Đã bỏ bài này.");
}
// /web
export async function webText(env) {
  const all = await seoList(env), wait = all.filter((x) => x.status === "ready"), since = new Date(Date.now() - 30 * 86400e3).toISOString();
  const done = all.filter((x) => x.status === "published" && x.updated_at >= since).length;
  return { text: [`🌐 Website: ${wait.length} bài chờ đăng · ${done} bài đã lên trong 30 ngày`,
    wait.length ? wait.slice(0, 10).map((x, i) => `${i + 1}. ${x.title} (${isoVN(Date.parse(x.created_at)).split("-").reverse().slice(0, 2).join("/")})`).join("\n") : "Mỗi bản tin đăng Facebook xong, em soạn sẵn một bài cho website."].join("\n\n"),
    extra: { reply_markup: { inline_keyboard: [[{ text: "📋 Mở danh sách bài", url: `${env.PUBLIC_BASE_URL}/hub/#/seo` }]] } } };
}
