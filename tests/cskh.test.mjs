import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, mockNet, clock, vn } from "./helpers.mjs";
import { processTask, handleUpdate, kvSet } from "../src/bot.js";
import { hubRoutes } from "../src/hub.js";
import { custGet, custList, custWeek, roomData } from "../src/mkt_store.js";
import { isAsk, mask, contactOf, checkReply, replyDocx, custReport } from "../src/cskh.js";

const REPLY = { need: "ke_toan", hot: true, research_question: "Hộ kinh doanh lên doanh nghiệp cần thủ tục gì?", reply: ["THT nhận được câu hỏi của Quý khách.", "THT có thể hỗ trợ sổ sách hằng tháng."], internal_note: "Hỏi thêm quy mô" };
function world(extra) {
  clock(vn("2027-01-05", "10:00"));
  const env = makeEnv(extra), net = mockNet(); net.reply = REPLY;
  const drain = async () => { for (let k, i = 0; i++ < 30 && (k = env.JOBS.sent.findIndex((t) => t.type === "cskh")) >= 0;) await processTask(env.JOBS.sent.splice(k, 1)[0], env); };
  const chat = { id: -100, type: "supergroup" };
  const say = async (text, o = {}) => { await handleUpdate({ message: { chat, from: { id: 7 }, text, ...o } }, env); await drain(); };
  const press = async (data, from = 7) => { await handleUpdate({ callback_query: { id: "q", data, from: { id: from }, message: { message_id: 5, chat } } }, env); await drain(); };
  const poll = async (comments) => { net.comments = comments; await kvSet(env, "eng:posts", JSON.stringify([{ id: "1_9", title: "Thuế hộ kinh doanh", at: Date.now() }])); await kvSet(env, "eng:last", "0"); await processTask({ type: "due" }, env); await drain(); };
  return { env, net, say, press, poll, drain, msgs: () => net.tg.filter((x) => x.method === "sendMessage"), last: () => net.tg.filter((x) => x.method === "sendMessage").at(-1) };
}
const cm = (id, message, name = "Nguyễn Lan") => ({ id, message, from: { id: "u" + id, name } });

test("nhận ra câu hỏi, che thông tin riêng", () => {
  for (const s of ["Hộ kinh doanh có phải nộp thuế không?", "Công ty mình cần tìm dịch vụ kế toán", "bên mình phí bao nhiêu vậy ạ"]) assert.ok(isAsk(s), s);
  for (const s of ["Bài viết hay quá", "Cảm ơn THT nhiều", "?", "Thông tin rất hữu ích cho doanh nghiệp nhỏ"]) assert.ok(!isAsk(s), s);
  const t = "Chị Lan 0905 123 456, lan@abc.vn, MST 0401234567, doanh thu 3.500.000.000 đ năm 2026";
  assert.deepEqual(contactOf(t), { phone: "0905123456", email: "lan@abc.vn" });
  const m = mask(t); assert.ok(!/123 456|lan@|0401234567/.test(m)); assert.ok(m.includes("3.500.000.000"));
});

test("bình luận hỏi: soạn nháp, KHÔNG tự đăng; duyệt mới đăng, bấm hai lần chỉ đăng một", async () => {
  const x = world(); await x.poll([cm("c1", "Hộ kinh doanh có phải nộp thuế không ạ?")]);
  assert.equal(x.net.fbPosted.length, 0); assert.match(x.last().text, /BẢN NHÁP, chưa đăng/);
  await x.press("cs:1:ok.1", 999); assert.equal(x.net.fbPosted.length, 0);
  await Promise.all([x.press("cs:1:ok.1"), x.press("cs:1:ok.1")]);
  assert.equal(x.net.fbPosted.length, 1); assert.match(x.net.fbPosted[0].url, /\/c1\/comments/); assert.equal((await custGet(x.env, 1)).status, "replied");
  await x.poll([cm("c1", "Hộ kinh doanh có phải nộp thuế không ạ?")]); assert.equal((await custList(x.env)).length, 1);
});

test("lời khen vẫn cảm ơn tự động; xin inbox trả lời mẫu và được ghi để theo dõi", async () => {
  const x = world(); await x.poll([cm("c1", "Hay quá"), cm("c2", "xin giá")]);
  assert.equal(x.net.fbPosted.length, 2); assert.equal(x.net.ai.length, 0);
  const l = await custList(x.env); assert.equal(l.length, 1); assert.equal(l[0].status, "replied"); assert.equal(l[0].follow_at, "2027-01-07");
});

test("tắt CSKH: bình luận chạy như cũ, /khach báo đang tắt", async () => {
  const x = world({ CSKH_ENABLED: "0" }); await x.poll([cm("c1", "xin giá")]); assert.equal(x.net.fbPosted.length, 1);
  await x.say("/khach abc"); assert.match(x.last().text, /đang tắt/); assert.equal((await custList(x.env)).length, 0);
});

test("/khach: không gửi số điện thoại cho AI, task không mang nội dung khách", async () => {
  const x = world(); const seen = []; const push = x.env.JOBS.send; x.env.JOBS.send = async (m, o) => { seen.push(m); return push(m, o); };
  await x.say("/khach Chị Lan 0905123456 hỏi dịch vụ kế toán cho quán ăn");
  assert.ok(!JSON.stringify(x.net.ai).includes("0905123456")); assert.ok(!JSON.stringify(seen).includes("0905123456"));
  assert.match(x.last().text, /☎ 0905123456/); assert.match(x.last().text, /chưa gửi/); assert.equal(x.net.fbPosted.length, 0);
  assert.equal(x.net.unknown.length, 0);   // không gọi dịch vụ nào khác (Gemini…)
  await x.say("/khach", { reply_to_message: { from: { id: 8 }, text: "Bên em làm quyết toán dự án không?" } }); assert.match((await custGet(x.env, 2)).question, /quyết toán dự án/);
});

test("sửa nháp: nút của bản cũ không gửi được", async () => {
  const x = world(); await x.poll([cm("c1", "Cần tư vấn thuế giúp mình với ạ")]);
  await x.press("cs:1:ed"); x.net.reply = { ...REPLY, reply: ["Bản mới."] }; await x.say("ngắn hơn"); assert.equal((await custGet(x.env, 1)).data.v, 2);
  await x.press("cs:1:ok.1"); assert.equal(x.net.fbPosted.length, 0); assert.match(x.last().text, /đã được sửa/);
  await x.press("cs:1:ok.2"); assert.match(x.net.fbPosted[0].message, /^Bản mới\./);
});

test("cảnh báo số liệu bịa; câu cam kết thì bắt AI viết lại", async () => {
  assert.match(checkReply("Mức phạt 25 triệu theo Nghị định 125", "hỏi phạt")[0], /25, 125/);
  const x = world(); x.net.replies = [{ ...REPLY, reply: ["THT cam kết giảm thuế."] }]; await x.say("/khach cần giảm thuế"); assert.equal(x.net.ai.length, 2); assert.deepEqual((await custGet(x.env, 1)).data.checks, []);
});

test("Facebook hoặc AI hỏng: giữ bản nháp, cho bấm lại, không gọi Agent sửa lỗi", async () => {
  const x = world(); await x.poll([cm("c1", "Dịch vụ này phí bao nhiêu vậy?")]); x.net.fbDown = true; await x.press("cs:1:ok.1");
  assert.equal((await custGet(x.env, 1)).status, "drafted"); x.net.fbDown = false; await x.press("cs:1:ok.1"); assert.equal((await custGet(x.env, 1)).status, "replied");
  x.net.aiDown = true; await x.say("/khach phần mềm em bị lỗi: failed"); assert.match(x.last().text, /chưa soạn được/); assert.ok(!x.env.JOBS.sent.some((t) => t.type === "doctor"));
});

test("nhắc sáng hôm sau, hẹn hỏi thăm, chốt khách, báo cáo tuần, Hub che số điện thoại", async () => {
  const x = world(); const remind = async () => { const n = x.msgs().length; await processTask({ type: "cskh", step: "remind" }, x.env); return x.msgs().slice(n).map((m) => m.text).join(); };
  await x.say("/khach 0905123456 cần kế toán"); assert.equal(await remind(), "");
  clock(vn("2027-01-06", "08:20")); assert.match(await remind(), /Chưa trả lời:\n#1/);
  await x.press("cs:1:ok.1"); assert.equal(await remind(), ""); clock(vn("2027-01-09", "08:20")); assert.match(await remind(), /Đến hẹn hỏi thăm:\n#1/);
  clock(vn("2027-01-10", "08:20")); assert.equal(await remind(), "");   // Chủ nhật
  await x.press("cs:1:won"); assert.deepEqual(await custWeek(x.env, "2027-01-04"), { asked: 1, replied: 1, won: 1 }); assert.match(await custReport(x.env, "2027-01-04"), /1 chốt dịch vụ/);
  assert.equal((await roomData(x.env)).kpi.customers, 0);
  x.env.APP_PASSWORD = "p"; const get = (h) => hubRoutes(new Request("http://x/hub/api/customers", { headers: h }), x.env, new URL("http://x/hub/api/customers"));
  assert.equal((await get({})).status, 401); const t = await (await get({ "x-app-key": "p" })).text(); assert.ok(!t.includes("0905123456")); assert.ok(t.includes("…456"));
});

test("thư Word và tra căn cứ không lộ thông tin khách", async () => {
  const x = world(); await x.say("/khach 0905123456 hỏi thủ tục"); await x.press("cs:1:doc"); assert.equal(x.net.docs.length, 1); assert.ok(replyDocx(x.env, await custGet(x.env, 1)).length > 5000);
  await x.press("cs:1:law"); const t = x.env.JOBS.sent.find((k) => k.type === "advise"); assert.equal(t.q, REPLY.research_question);
  await x.press("cs:1:skip"); assert.equal((await custGet(x.env, 1)).status, "skipped"); await x.press("cs:1:ok.1"); assert.match(x.last().text, /đã xử lý/);
});
