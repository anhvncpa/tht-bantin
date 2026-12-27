import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, mockNet, clock, vn } from "./helpers.mjs";
import { processTask, handleUpdate, kvSet } from "../src/bot.js";
import { seoGet, seoCount, roomData, getKpi } from "../src/mkt_store.js";
import { slugify, strayNumbers, checkArticle, articleHtml, relatedUrls, parseSitemap, matchEntry, pageInfo } from "../src/seo.js";
import { hubRoutes } from "../src/hub.js";

const long = "Hộ kinh doanh cần rà soát doanh thu và chọn phương pháp tính thuế phù hợp trước khi kê khai. ".repeat(6);
const ART = (x = {}) => ({ title: "Thuế hộ kinh doanh 2026: cách tính theo Công văn 9929", meta_description: "Hướng dẫn hộ kinh doanh chọn phương pháp tính thuế thu nhập cá nhân năm 2026, ai áp dụng, cần chuẩn bị hồ sơ gì và căn cứ pháp lý.",
  keyword: "thuế hộ kinh doanh", keywords: ["thuế hộ kinh doanh", "phương pháp tính thuế", "công văn 9929"], intro: "Thuế hộ kinh doanh tính theo doanh thu.",
  sections: [1, 2, 3, 4].map((i) => ({ heading: `Mục ${i} <script>`, paragraphs: [long], bullets: ["A & B"] })), faq: [{ q: "Ai áp dụng?", a: "Hộ kinh doanh." }, { q: "Khi nào?", a: "Năm 2026." }], tools: ["tinh-thue-ho-kinh-doanh", "tim-cong-van-thue"], ...x });
const CONTENT = { title_line1: "Hộ kinh doanh", title_line2: "tính thuế thế nào?", doc_ref: "CV 9929/CT-QLNT · 25/12/2026", facts: [{ value: "3 tỷ đồng" }], uncertain: [], corrections: ["ghi chú nội bộ"] };
const entry = (u, d) => `<url><loc>https://thtaudit.com.vn/${u}</loc><lastmod>${d}T00:00:00+07:00</lastmod></url>`;
const FILLER = Array.from({ length: 200 }, (_, i) => entry(`vn/cong-van/cong-van-${1000 + i}-huong-dan-thue-gtgt-nam-2025`, "2025-05-05")).join("");
const OLD = entry("vn/cong-van/cong-van-9929-huong-dan-phuong-phap-tinh-thue-tncn-nam-2026-cho-ho-kinh-doanh", "2026-12-25");
const job = (env, id = "j1", content = CONTENT) => env._db.prepare("INSERT INTO jobs (id, chat_id, status, content, created_at, updated_at) VALUES (?,?,?,?,?,?)").run(id, -100, "published", JSON.stringify(content), new Date().toISOString(), new Date().toISOString());
const press = (env, data, from = 7) => handleUpdate({ callback_query: { id: "q", data, from: { id: from }, message: { message_id: 5, chat: { id: -100, type: "supergroup" } } } }, env);
const setup = (extra) => { clock(vn("2027-01-05", "20:00")); const env = makeEnv({ PUBLIC_BASE_URL: "https://bot.test", APP_PASSWORD: "p", ...extra }), net = mockNet(); net.article = ART(); net.site = FILLER + OLD; job(env); return { env, net, sent: () => net.tg.filter((x) => x.method === "sendMessage") }; };
const run = (env, t = {}) => processTask({ type: "seo", jobId: "j1", chat: -100, ...t }, env);
const calls = (net) => net.ai.filter((b) => (b.tools || []).some((t) => t.name === "seo_article")).length;

test("slug tiếng Việt, đọc tiêu đề trang, đọc sitemap", () => {
  assert.equal(slugify("Thuế hộ kinh doanh 2026: Đăng ký thế nào?"), "thue-ho-kinh-doanh-2026-dang-ky-the-nao");
  assert.ok(slugify("dài ".repeat(60)).length <= 80);
  assert.deepEqual(pageInfo(`<title>A &amp; B </title><meta name='description' content='Nói "thật"' />`), { title: "A & B", description: 'Nói "thật"' });
  assert.equal(parseSitemap(OLD)[0].date, "2026-12-25");
});

test("bắt số liệu bịa và câu phạm quy tắc nghề", () => {
  const src = "Phạt 5.000.000 đồng, hạn 05/01/2027, NĐ 288/2026/NĐ-CP";
  assert.deepEqual(strayNumbers("ngày 5 tháng 1 năm 2027 phạt 5.000.000, NĐ 288/2026/NĐ-CP. 3 bước", src), []);
  assert.deepEqual(strayNumbers("phạt 70 triệu", src), ["70"]);
  assert.ok(checkArticle(ART({ intro: "THT cam kết giảm thuế" }), "2026 9929").some((x) => /quy tắc nghề/.test(x)));
  assert.deepEqual(checkArticle(ART(), "2026 9929"), []);
});

test("HTML an toàn, có link công cụ", () => {
  const h = articleHtml({}, ART(), [{ url: "https://thtaudit.com.vn/vn/a/b", title: "Bài <b>" }]);
  assert.ok(!h.includes("<script>") && h.includes("A &amp; B") && h.includes('href="https://audit.com.vn/tinh-thue-ho-kinh-doanh"') && h.includes("Bài &lt;b&gt;"));
});

test("bài liên quan: đúng văn bản, không ra bài chung chung", () => {
  const e = parseSitemap(FILLER + OLD);
  assert.match(relatedUrls(e, "Phương pháp tính thuế TNCN hộ kinh doanh 2026 công văn 9929")[0].url, /9929/);
  assert.deepEqual(relatedUrls(e, "Hoá đơn điện tử"), []);
});

test("bản tin đăng xong → 1 bài, 1 tin; chạy lại không viết trùng", async () => {
  const { env, net, sent } = setup();
  await run(env); await run(env);
  assert.equal(calls(net), 1); assert.equal(sent().length, 1);
  const x = await seoGet(env, "j1"); assert.equal(x.status, "ready"); assert.equal(x.slug, "thue-ho-kinh-doanh-2026-cach-tinh-theo-cong-van-9929");
  assert.deepEqual(x.data.tools, ["tinh-thue-ho-kinh-doanh"]);          // trang không còn trong sitemap Hub thì bỏ
  assert.ok(!JSON.stringify(net.ai).includes("ghi chú nội bộ"));
  assert.ok(!env.JOBS.sent.some((t) => t.type === "doctor"));
});

test("số bịa: cho AI sửa 1 lần, còn sót thì cảnh báo người đăng", async () => {
  let { env, net, sent } = setup(); net.articles = [ART({ intro: "Phạt 70 triệu." })];
  await run(env); assert.equal(calls(net), 2); assert.deepEqual((await seoGet(env, "j1")).data.checks, []);
  ({ env, net, sent } = setup()); net.article = ART({ intro: "Phạt 70 triệu." });
  await run(env); assert.equal(calls(net), 2); assert.match(sent()[0].text, /Xem lại trước khi đăng[\s\S]*70/);
});

test("website sập vẫn có bài; AI hỏng không gọi Agent sửa lỗi; viết lại hỏng giữ bài cũ", async () => {
  const { env, net, sent } = setup(); net.siteDown = true;
  await run(env); assert.equal((await seoGet(env, "j1")).status, "ready");
  net.aiDown = true; await press(env, "seo:j1:re"); await run(env, { redo: true });
  assert.equal((await seoGet(env, "j1")).status, "ready"); assert.match(sent().at(-1).text, /giữ bản cũ/);
  job(env, "j2"); await run(env, { jobId: "j2" }); assert.equal((await seoGet(env, "j2")).status, "failed");
  net.aiDown = false; await run(env, { jobId: "j2" }); assert.equal((await seoGet(env, "j2")).status, "ready");
  assert.ok(!env.JOBS.sent.some((t) => t.type === "doctor"));
});

test("dò sitemap ghi nhận bài đã lên, không nhận nhầm bài cũ cùng chủ đề", async () => {
  const { env, net } = setup(); await run(env);
  await processTask({ type: "seo_sync" }, env); assert.equal((await seoGet(env, "j1")).status, "ready");
  net.site += entry("vn/spotlight/thue-ho-kinh-doanh-2026-cach-tinh-theo-cong-van-9929-moi", "2027-01-06");
  await processTask({ type: "seo_sync" }, env);
  const x = await seoGet(env, "j1"); assert.equal(x.status, "published"); assert.match(x.url, /spotlight/);
  assert.equal(matchEntry(parseSitemap(entry("vn/a/x-y-z", "2027-01-06")), "a-b-c", "2027-01-01"), null);
});

test("nút Telegram và API Hub: đổi trạng thái, chặn người lạ và thiếu mật khẩu", async () => {
  const { env } = setup(); await run(env);
  await press(env, "seo:j1:done", 999); assert.equal((await seoGet(env, "j1")).status, "ready");
  await press(env, "seo:j1:done"); assert.equal((await seoGet(env, "j1")).status, "published");
  const api = (p, o = {}) => { const u = new URL("https://bot.test/hub/api" + p); return hubRoutes(new Request(u, { headers: { "x-app-key": "p" }, ...o }), env, u); };
  assert.equal((await api("/seo/j1", { headers: {}, method: "POST", body: '{"status":"ready"}' })).status, 401);
  assert.equal((await api("/seo/j1", { method: "POST", body: '{"status":"hack"}' })).status, 400);
  assert.equal((await api("/seo/j1", { method: "POST", body: '{"status":"ready"}' })).status, 200); assert.equal(await seoCount(env), 1);
  assert.equal((await (await api("/seo")).json()).items.length, 1); assert.equal((await api("/seo/khong")).status, 404);
  assert.equal((await roomData(env)).kpi.web_waiting, 1);
});

test("đăng Facebook thật thì xếp việc viết bài; tổng hợp tuần và SEO_ENABLED=0 thì không", async () => {
  for (const [extra, weekly, want] of [[{}, false, 1], [{}, true, 0], [{ SEO_ENABLED: "0" }, false, 0]]) {
    const { env } = setup(extra);
    env.FILES.get = async () => ({ arrayBuffer: async () => new ArrayBuffer(4) });
    env._db.prepare("UPDATE jobs SET render = ?, status = 'review' WHERE id = 'j1'").run(JSON.stringify({ pages: ["a"] }));
    if (weekly) await kvSet(env, "weekly:j1", "1");
    await processTask({ type: "publish", jobId: "j1", targets: ["fb"] }, env);
    assert.equal(env.JOBS.sent.filter((t) => t.type === "seo").length, want);
  }
});

test("báo cáo thứ Hai có mục Website; điểm đã báo tuần trước không nhắc lại", async () => {
  const { env, net, sent } = setup();
  const week = async (sun, mon) => { clock(vn(sun, "20:00")); await processTask({ type: "insights" }, env); for (let k; (k = env.JOBS.sent.findIndex((t) => ["trends", "mkt_plan"].includes(t.type))) >= 0;) await processTask(env.JOBS.sent.splice(k, 1)[0], env); clock(vn(mon, "07:00")); await processTask({ type: "due" }, env); return sent().at(-1).text; };
  net.site += entry("vn/spotlight/bai-moi", "2027-01-06");
  let t = await week("2027-01-10", "2027-01-11");
  assert.match(t, /🌐 WEBSITE\n1 bài mới tuần trước/); assert.match(t, /tiếng Anh/); assert.match(t, /404/);
  assert.equal((await getKpi(env, "2027-01-04")).web_new, 1);
  t = await week("2027-01-17", "2027-01-18"); assert.match(t, /0 bài mới/); assert.ok(!/tiếng Anh/.test(t));
});
