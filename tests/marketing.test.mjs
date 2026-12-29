// Chạy: node --test "tests/*.test.mjs"
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, mockNet, clock, vn, idea, STRATEGY } from "./helpers.mjs";
import { processTask, handleUpdate, kvGet, kvSet, armAutoPublish } from "../src/bot.js";
import { getPlan, getKpi, production, roomData, targetWeek, monthOf, saveKpi } from "../src/mkt_store.js";
import { arrange, todaysCandidates } from "../src/marketing.js";

const WK = "2027-01-04", SUN = "2027-01-03";
const G = async (env, k) => JSON.parse((await kvGet(env, k)) || "null");
const cmd = (env, text) => handleUpdate({ message: { chat: { id: -100, type: "supergroup" }, from: { id: 7 }, text } }, env);
const press = (env, data, from = 7) => handleUpdate({ callback_query: { id: "q", data, from: { id: from }, message: { message_id: 5, chat: { id: -100, type: "supergroup" } } } }, env);
// Chạy hết hàng đợi của Trưởng phòng (bỏ qua việc soạn bài)
async function drain(env, types = ["insights", "trends", "mkt_plan"]) {
  for (let i = 0; i < 20; i++) { const k = env.JOBS.sent.findIndex((t) => types.includes(t.type)); if (k < 0) return; const [t] = env.JOBS.sent.splice(k, 1); await processTask(t, env); }
}
const msgs = (net) => net.tg.filter((x) => x.method === "sendMessage");
const buttons = (m) => (m.reply_markup?.inline_keyboard || []).flat().map((b) => b.callback_data);
async function sunday(env) { clock(vn(SUN, "20:00")); await processTask({ type: "insights" }, env); await drain(env); }
const due = async (env, iso, hm) => { clock(vn(iso, hm)); await processTask({ type: "due" }, env); };

test("ngày tuần: Chủ nhật tính cho tuần sau; tuần giao năm thuộc đúng tháng", () => {
  assert.equal(targetWeek("2027-01-03"), WK); assert.equal(targetWeek("2027-01-06"), WK);
  assert.equal(monthOf("2026-12-28"), "2026-12"); assert.equal(monthOf(WK), "2027-01");
});

test("arrange: mỗi ngày 1 bài, tối đa 2 dự phòng, bỏ trùng, chịu được tên ngày lộn xộn", () => {
  const days = ["2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08"];
  const r = arrange([idea(1, "Thứ Tư"), idea(1, "Thứ Tư"), idea(2, "Thứ Ba 05/01"), idea(3, "??"), idea(4, "Dự phòng"), idea(5, ""), idea(6, ""), idea(7, "")], days);
  assert.deepEqual(r.filter((x) => x.plan_day).map((x) => x.plan_day), days);
  assert.equal(r.find((x) => x.plan_day === "2027-01-06").headline, "Bài số 1");
  assert.equal(r.find((x) => x.plan_day === "2027-01-05").headline, "Bài số 2");
  assert.equal(r.length, 6); assert.equal(new Set(r.map((x) => x.headline)).size, 6);
  assert.deepEqual(arrange([], days), []);
});

test("Chủ nhật chuẩn bị im lặng, chiến lược và ý tưởng CHƯA có hiệu lực", async () => {
  const env = makeEnv(), net = mockNet();
  await sunday(env);
  assert.equal(msgs(net).length, 0);
  assert.equal(await kvGet(env, "growth:strategy"), null);
  assert.equal(await kvGet(env, "pool"), null);
  const p = await getPlan(env, WK);
  assert.equal(p.length, 6); assert.ok(p.every((x) => x.status === "draft"));
  assert.equal((await getKpi(env, "2026-12-28")).followers, 1000);
});

test("thứ Hai: gửi đúng 1 tin từ 07:00, nhắc đúng 1 lần từ 14:00", async () => {
  const env = makeEnv(), net = mockNet();
  await sunday(env);
  await due(env, WK, "06:45"); assert.equal(msgs(net).length, 0);
  await due(env, WK, "07:00"); await due(env, WK, "07:15");
  assert.equal(msgs(net).length, 1);
  const t = msgs(net)[0].text;
  for (const s of ["TUẦN TRƯỚC", "KẾ HOẠCH TUẦN NÀY", "Thứ Ba 05/01", "Dự phòng", "CẦN ANH QUYẾT", "20:00 → 07:30, 11:45, 19:30", "CHỦ ĐỀ THÁNG"]) assert.ok(t.includes(s), s);
  await due(env, WK, "14:00"); await due(env, WK, "14:15");
  assert.equal(msgs(net).length, 2); assert.match(msgs(net)[1].text, /chưa duyệt/);
  await due(env, "2027-01-05", "07:00"); assert.equal(msgs(net).length, 2);
  assert.ok(!env.JOBS.sent.some((x) => x.type === "doctor"));
});

test("Telegram từ chối tin thì lượt sau gửi lại", async () => {
  const env = makeEnv(), net = mockNet();
  await sunday(env);
  const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => (String(u).includes("sendMessage") ? new Response('{"ok":false,"description":"x"}') : real(u, o));
  await due(env, WK, "07:00"); globalThis.fetch = real;
  await due(env, WK, "07:15"); assert.equal(msgs(net).length, 1);
});

test("tối Chủ nhật không chạy: thứ Hai tự chuẩn bị rồi mới gửi", async () => {
  const env = makeEnv(), net = mockNet();
  await due(env, WK, "07:00"); assert.equal(msgs(net).length, 0);
  await drain(env); await due(env, WK, "07:15");
  assert.equal(msgs(net).length, 1); assert.match(msgs(net)[0].text, /KẾ HOẠCH TUẦN NÀY/);
  assert.equal((await getKpi(env, "2026-12-28")).followers, 1000);
});

test("Facebook hỏng vẫn có kế hoạch; AI hỏng vẫn có báo cáo", async () => {
  let env = makeEnv(), net = mockNet(); net.fbDown = true;
  await sunday(env); await due(env, WK, "07:00");
  assert.match(msgs(net)[0].text, /Chưa lấy được số liệu Facebook/); assert.match(msgs(net)[0].text, /Bài số 1/);
  env = makeEnv(); net = mockNet(); net.aiDown = true;
  await sunday(env); await due(env, WK, "07:00");
  assert.equal(msgs(net).length, 1); assert.match(msgs(net)[0].text, /chưa có kế hoạch/); assert.ok(buttons(msgs(net)[0])[0].includes(":re."));
});

test("duyệt: đưa bài vào kho và áp dụng chiến lược, bấm 2 lần không nhân đôi", async () => {
  const env = makeEnv(), net = mockNet();
  await sunday(env); await due(env, WK, "07:00");
  const ok = buttons(msgs(net)[0]).find((b) => b.includes(":ok."));
  await Promise.all([press(env, ok), press(env, ok)]); await press(env, ok);
  assert.equal((await G(env, "pool")).length, 6);
  assert.deepEqual((await G(env, "growth:strategy")).best_slots, STRATEGY.best_slots);
  assert.equal((await G(env, "mkt:month:2027-01")).status, "approved");
  assert.ok((await getPlan(env, WK)).every((x) => x.status === "approved"));
});

test("chỉ duyệt bài thì giữ chiến lược cũ; người lạ không duyệt được", async () => {
  const env = makeEnv(), net = mockNet();
  await sunday(env); await due(env, WK, "07:00");
  const only = buttons(msgs(net)[0]).find((b) => b.includes(":only."));
  await press(env, only, 999); assert.equal(await kvGet(env, "pool"), null);
  await press(env, only); assert.equal((await G(env, "pool")).length, 6); assert.equal(await kvGet(env, "growth:strategy"), null);
});

test("bỏ bớt bài rồi duyệt phần còn lại", async () => {
  const env = makeEnv(), net = mockNet();
  await sunday(env); await due(env, WK, "07:00");
  await press(env, buttons(msgs(net)[0]).find((b) => b.includes(":cut.")));
  const m = msgs(net).at(-1);
  await press(env, buttons(m).find((b) => b.includes(":d2."))); await press(env, buttons(m).find((b) => b.includes(":d3."))); await press(env, buttons(m).find((b) => b.includes(":d3.")));
  await press(env, buttons(m).find((b) => b.includes(":ok.")));
  assert.deepEqual((await G(env, "pool")).map((x) => x.title), ["Bài số 1", "Bài số 3", "Bài số 4", "Bài số 5", "Bài số 6"]);
});

test("sửa bằng lời: nút cũ hết tác dụng, bản mới thay bản cũ; sửa hỏng thì giữ bản cũ", async () => {
  const env = makeEnv(), net = mockNet();
  await sunday(env); await due(env, WK, "07:00");
  const old = buttons(msgs(net)[0]).find((b) => b.includes(":ok."));
  await press(env, buttons(msgs(net)[0]).find((b) => b.includes(":ed.")));
  await cmd(env, "đổi bài 2 sang hoá đơn");
  await press(env, old); assert.equal(await kvGet(env, "pool"), null); assert.match(msgs(net).at(-1).text, /bản mới hơn/);
  net.ideas = [11, 12, 13, 14, 15].map((n) => idea(n, "")); await drain(env);
  assert.ok(JSON.stringify(net.ai.at(-1)).includes("đổi bài 2 sang hoá đơn"));
  assert.ok((await getPlan(env, WK)).every((x) => /Bài số 1\d/.test(x.title)));
  net.aiDown = true;
  await press(env, buttons(msgs(net).at(-1)).find((b) => b.includes(":re."))); await drain(env);
  assert.equal((await getPlan(env, WK)).length, 5);
  assert.ok(buttons(msgs(net).at(-1)).some((b) => b.includes(":ok.")));
});

test("duyệt muộn: ngày đã qua chuyển thành dự phòng", async () => {
  const env = makeEnv(), net = mockNet();
  await sunday(env); await due(env, WK, "07:00");
  clock(vn("2027-01-06", "10:00")); await press(env, buttons(msgs(net)[0]).find((b) => b.includes(":ok.")));
  assert.deepEqual((await G(env, "pool")).map((x) => x.data.plan_day), ["", "", "2027-01-07", "2027-01-08", "", ""]);
});

const approved = async () => {
  const env = makeEnv({ VIDEO_ENABLED: "0" }), net = mockNet();
  await sunday(env); await due(env, WK, "07:00"); await press(env, buttons(msgs(net)[0]).find((b) => b.includes(":ok."))); env.JOBS.sent.length = 0;
  return { env, net };
};
const pickCalls = (net) => net.ai.filter((b) => (b.tools || []).some((t) => t.name === "pick_today")).length;
const news = (score) => ({ kind: "news", score, title: `Tin ${score}`, data: { title: `Tin ${score}`, pillar: "hot" }, added: vn("2027-01-05", "05:00") });

test("thứ Ba soạn đúng bài của ngày, không cần hỏi AI chọn; /phong theo kịp trạng thái bài", async () => {
  const { env, net } = await approved();
  clock(vn("2027-01-05", "06:00")); await processTask({ type: "daily" }, env);
  assert.equal(pickCalls(net), 0);
  const x = (await getPlan(env, WK))[0]; assert.equal(x.status, "assigned"); assert.ok(x.job_id);
  assert.ok(env.JOBS.sent.some((t) => t.type === "generate" && t.jobId === x.job_id));
  await cmd(env, "/phong"); assert.match(msgs(net).at(-1).text, /Bài số 1\n\s+✍️ Đang soạn · Biên tập/);
  env._db.prepare("UPDATE jobs SET status='review' WHERE id=?").run(x.job_id);
  await cmd(env, "/phong"); assert.match(msgs(net).at(-1).text, /Chờ anh duyệt · Anh/);
});

test("tin 9 điểm được chen vào, bài kế hoạch lùi thành dự phòng; tin 8 điểm thì không", async () => {
  const { env, net } = await approved();
  await kvSet(env, "pool", JSON.stringify([...(await G(env, "pool")), news(8), news(9)]));
  net.pick = { index: 7, reason: "gấp", with_video: false };
  clock(vn("2027-01-05", "06:00")); await processTask({ type: "daily" }, env);
  assert.equal(pickCalls(net), 1);
  const prompt = JSON.stringify(net.ai.at(-1).messages); assert.ok(prompt.includes("Tin 9") && !prompt.includes("Tin 8") && !prompt.includes("Bài số 3"));
  const x = (await getPlan(env, WK))[0]; assert.equal(x.status, "approved"); assert.equal(x.day, ""); assert.match(x.note, /Tin 9/);
  assert.equal((await G(env, "pool")).find((p) => p.title === "Bài số 1").data.plan_day, "");
});

test("chưa duyệt: không ý tưởng nào được chọn; bài ngày sau không bị lấy sớm", () => {
  const p = (d) => ({ kind: "idea", score: 9, data: d });
  const pool = [p({}), p({ plan_id: "a", plan_day: "2027-01-07" }), news(5), { kind: "series", score: 8, data: {} }, p({ plan_id: "b", plan_day: "" })];
  assert.deepEqual(todaysCandidates(pool, "2027-01-05").idxs, [2, 3, 4]);
  assert.deepEqual(todaysCandidates([p({})], "2027-01-05").idxs, []);
  assert.equal(todaysCandidates(pool, "2027-01-07").only, 1);
});

test("/phong → soạn ngay: chỉ tạo 1 bài, rút khỏi kho", async () => {
  const { env, net } = await approved();
  await cmd(env, "/phong"); const b = buttons(msgs(net).at(-1))[1];
  await press(env, b); await press(env, b);
  assert.equal(env.JOBS.sent.filter((t) => t.type === "generate").length, 1); assert.equal((await G(env, "pool")).length, 5);
});

test("/baocao gõ nhiều lần không đổi mốc tuần, chiến lược hay KPI", async () => {
  const env = makeEnv(), net = mockNet();
  await sunday(env); const before = JSON.stringify([await getKpi(env, "2026-12-28"), await kvGet(env, "growth:stats"), await kvGet(env, "growth:strategy")]);
  clock(vn("2027-01-06", "10:00")); net.followers = 1030;
  for (let i = 0; i < 3; i++) { await cmd(env, "/baocao"); await drain(env); assert.match(msgs(net).at(-1).text, /1\.030 \(\+30/); }
  assert.equal(JSON.stringify([await getKpi(env, "2026-12-28"), await kvGet(env, "growth:stats"), await kvGet(env, "growth:strategy")]), before);
});

test("KPI đếm bài đã đăng theo ngày đăng, bài chưa đăng không tính", async () => {
  const env = makeEnv(); mockNet();
  const add = async (id, created, status, meta) => { env._db.prepare("INSERT INTO jobs (id, chat_id, status, created_at, updated_at) VALUES (?,1,?,?,?)").run(id, status, new Date(created).toISOString(), new Date(created).toISOString()); await kvSet(env, `meta:${id}`, JSON.stringify(meta)); };
  await add("a", vn("2027-01-05"), "published", { published: true, published_at: vn("2027-01-05", "20:00"), video_at: vn("2027-01-05", "20:05") });
  await add("b", vn("2027-01-02"), "published", { published: true, published_at: vn(WK, "07:30") });      // soạn tuần trước, đăng tuần này
  await add("c", vn("2027-01-06"), "cancelled", {}); await add("d", vn("2027-01-06"), "review", {});
  await add("e", vn("2027-01-10", "22:00"), "scheduled", { auto_published: true });
  const p = await production(env, WK);
  assert.deepEqual({ ...p, cost: 0 }, { posts: 2, videos: 1, approved: 1, auto: 1, cancelled: 1, waiting: 1, cost: 0 });
  await saveKpi(env, WK, { followers: 5 }); await saveKpi(env, WK, p); assert.equal((await getKpi(env, WK)).followers, 5);
});

test("MARKETING_ENABLED=0: chạy như cũ, không có tin của Trưởng phòng", async () => {
  const env = makeEnv({ MARKETING_ENABLED: "0" }), net = mockNet();
  clock(vn(SUN, "20:00")); await processTask({ type: "insights" }, env);
  assert.ok(await kvGet(env, "growth:strategy")); assert.ok(env.JOBS.sent.some((t) => t.type === "trends" && t.thenPlan));
  const n = msgs(net).length; await due(env, WK, "07:00"); assert.equal(msgs(net).length, n);
});

test("trang Phòng Marketing: xếp đúng vai, có kế hoạch", async () => {
  const { env } = await approved();
  const r = await roomData(env), by = Object.fromEntries(r.roles.map((x) => [x.id, x]));
  assert.ok(by.head.events > 0 && by.head.last); assert.ok(by.analytics.last); assert.ok(!by.seo.off && !by.leads.off && !by.projects.off); assert.equal(r.plan.length, 6); assert.equal(r.week, "04/01–10/01/2027");
});

test("phương án B: chỉ bài sạch được tự đăng; bài anh gửi và poster /tuvan luôn chờ", async () => {
  mockNet();
  const clean = { uncertain: [], qa: { ok: true, issues: [] }, panel: { score: 8 } };
  const arm = async (content, source, extra = {}) => { const env = makeEnv({ COUNCIL_ENABLED: "1", ...extra }); await kvSet(env, "meta:j", JSON.stringify({ source })); const text = await armAutoPublish(env, { id: "j", content }); return { text, armed: env.JOBS.sent.some((t) => t.type === "autopub") }; };
  assert.equal((await arm(clean, "agent")).armed, true); assert.equal((await arm(clean, "plan")).armed, true);
  for (const s of ["manual", "advice", "diem_moi"]) assert.equal((await arm(clean, s)).armed, false, s);
  assert.match((await arm({ ...clean, uncertain: ["x"] }, "agent")).text, /cần anh kiểm tra/);
  assert.match((await arm({ ...clean, qa: undefined }, "agent")).text, /chưa soát được ảnh/);
  assert.equal((await arm({ ...clean, qa: { issues: [{ type: "typo" }] } }, "agent")).armed, false);
  assert.equal((await arm({ ...clean, panel: { score: 6 } }, "agent")).armed, false); assert.equal((await arm({ ...clean, panel: undefined }, "agent")).armed, false);
  assert.equal((await arm(clean, "manual", { AUTO_PUBLISH_ALL: "1" })).armed, true);
});

test("AI bị cắt giữa chừng: gọi lại với trần gấp đôi, rồi hỏi lại không tìm web; vẫn hỏng thì ghi rõ lý do", async () => {
  const plans = (net) => net.ai.filter((b) => b.tools?.some((t) => t.name === "week_plan"));
  let env = makeEnv(), net = mockNet(); net.planCut = 1; await sunday(env);
  assert.equal((await getPlan(env, WK)).length, 6); assert.deepEqual(plans(net).map((b) => b.max_tokens), [24000, 48000]);
  env = makeEnv(); net = mockNet(); net.planCut = 2; await sunday(env);
  assert.equal((await getPlan(env, WK)).length, 6);
  const last = plans(net).at(-1); assert.equal(last.tools.length, 1); assert.equal(last.messages.length, 1);
  env = makeEnv(); net = mockNet(); net.planCut = 9; await sunday(env);
  assert.equal((await getPlan(env, WK)).length, 0);
  assert.match(env._db.prepare("SELECT detail FROM hub_events WHERE status='error' AND step='plan'").get().detail, /cắt giữa chừng/);
});
