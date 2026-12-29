import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, mockNet, clock, vn } from "./helpers.mjs";
import { processTask, handleUpdate, kvGet } from "../src/bot.js";
import { mergeDoc, tomTatHtml } from "../src/tomtat.js";
import { emailTemplate, letterFileName } from "../src/advice.js";

const DOC = { public_doc: true, tag: "HÓA ĐƠN", doc_no: "Nghị định 1/2027/NĐ-CP", doc_title: "Quy định thử", title: "Quy định thử về hóa đơn", gist: "Văn bản **thử**.",
  meta: [{ label: "Hiệu lực", value: "01/02/2027" }, { label: "Ban hành", value: "01/01/2027" }], applies: ["Doanh nghiệp"], sections: [{ title: "Lập hóa đơn", points: [{ text: "Phải lập <ngay>.", ref: "Điều 3" }] }],
  numbers: [{ what: "Hạn", value: "5 ngày", ref: "Điều 4" }], terms: [{ term: "Hóa đơn", plain: "Chứng từ" }], todo: ["Rà soát mẫu"], skipped: "", uncertain: [] };

function world(doc = DOC) {
  clock(vn("2027-01-05", "10:00"));
  const env = makeEnv({ CF_ACCOUNT_ID: "a", CF_API_TOKEN: "b", GEMINI_API_KEY: "g" }), net = mockNet(), base = globalThis.fetch; net.tomtat = doc; net.gemini = 0; net.pdf = 0;
  globalThis.fetch = async (url, o) => {
    url = String(url);
    if (url.endsWith("/getFile")) return Response.json({ ok: true, result: { file_path: "x" } });
    if (url.includes("/file/bot")) return new Response("Điều 3. Phải lập hóa đơn.");
    if (url.includes("browser-rendering/pdf")) { if (net.pdfDown) return Response.json({ errors: [{ message: "bận" }] }, { status: 500 }); net.pdf++; return new Response("%PDF", { headers: { "content-type": "application/pdf" } }); }
    if (url.includes("generativelanguage")) { net.gemini++; return new Response("{}", { status: 400 }); }
    return base(url, o);
  };
  const chat = { id: -100, type: "supergroup" }; let id = 0;
  const take = async () => { for (let k, i = 0; i++ < 20 && (k = env.JOBS.sent.findIndex((t) => t.type.startsWith("tt_"))) >= 0;) await processTask(env.JOBS.sent.splice(k, 1)[0], env); };
  const msg = (o) => handleUpdate({ message: { chat, from: { id: 7 }, message_id: ++id, ...o } }, env);
  const press = async (data, from = 7) => { await handleUpdate({ callback_query: { id: "q", data, from: { id: from }, message: { message_id: 5, chat } } }, env); };
  const file = (name = "nd.txt") => ({ document: { file_id: "f", file_name: name, mime_type: "text/plain" } });
  const rec = () => JSON.parse(env._db.prepare("SELECT v FROM kv WHERE k LIKE 'tt:tt%'").get()?.v || "null");
  const letters = () => { try { return env._db.prepare("SELECT * FROM letters").all(); } catch (_) { return []; } };
  return { env, net, take, msg, press, file, rec, letters, last: () => net.tg.filter((x) => x.method === "sendMessage").at(-1) };
}
const keys = (m) => JSON.stringify(m.reply_markup || {});

test("/tomtat rồi gửi 2 file: gộp một bản nháp, chưa cấp số; duyệt hai lần chỉ một số", async () => {
  const x = world(); await x.msg({ text: "/tomtat tập trung hộ kinh doanh" }); await x.msg(x.file()); await x.msg(x.file("phuluc.txt"));
  assert.equal(x.env.JOBS.sent.filter((t) => t.type === "tt_start").length, 1); await x.take();
  const r = x.rec(); assert.equal(r.files.length, 2); assert.match(r.note, /hộ kinh doanh/); assert.equal(r.status, "draft"); assert.equal(x.letters().length, 0);
  assert.match(x.last().text, /không thấy chỗ sai/); assert.match(keys(x.last()), /:ok/); assert.ok(x.net.gemini > 0);
  assert.equal(x.env.JOBS.sent.filter((t) => t.type !== "doctor").length, 0);   // không lẫn sang luồng poster
  await x.press(`tt:${r.id}:ok`, 999); await x.take(); assert.equal(x.letters().length, 0);
  await x.press(`tt:${r.id}:ok`); await x.press(`tt:${r.id}:ok`); await x.take();
  assert.equal(x.letters().length, 1); assert.equal(x.letters()[0].number, "TTVB-001/2027/THT"); assert.equal(await kvGet(x.env, "tt:seq:2027"), "1");
  const l = x.letters()[0]; assert.match(emailTemplate(l).subject, /Tóm tắt văn bản/); assert.equal(letterFileName(l), "THT_Tom-tat-van-ban_TTVB-001-2027-THT.pdf");
});

test("chú thích /tomtat và trả lời file bằng /tomtat; lệnh gõ sau quyết định luồng", async () => {
  let x = world(); await x.msg({ ...x.file(), caption: "/tomtat ngắn thôi" }); await x.take(); assert.equal(x.rec().note, "ngắn thôi"); assert.equal(await kvGet(x.env, "ttask:-100:7"), null);
  x = world(); await x.msg({ text: "/tomtat", reply_to_message: { message_id: 90, ...x.file() } }); await x.take(); assert.equal(x.rec().status, "draft");
  x = world(); await x.msg({ text: "/tomtat" }); await x.msg({ text: "/diemmoi" }); await x.msg(x.file()); assert.deepEqual(x.env.JOBS.sent.map((t) => t.type), ["dm_start"]);
  x = world(); await x.msg({ text: "/diemmoi" }); await x.msg({ text: "/tomtat" }); await x.msg(x.file()); assert.deepEqual(x.env.JOBS.sent.map((t) => t.type), ["tt_start"]);
});

test("tài liệu riêng: không gửi Gemini, không có nút duyệt, bấm duyệt cũng không lưu", async () => {
  const x = world({ ...DOC, public_doc: false }); await x.msg({ ...x.file("hopdong.txt"), caption: "/tomtat" }); await x.take();
  assert.equal(x.net.gemini, 0); assert.doesNotMatch(keys(x.last()), /:ok/); assert.match(x.last().text, /tài liệu riêng/);
  await x.press(`tt:${x.rec().id}:ok`); await processTask({ type: "tt_ok", id: x.rec().id }, x.env); assert.equal(x.letters().length, 0);
});

test("đối chiếu thấy sai thì sửa và báo; sửa theo ý anh có đọc lại văn bản gốc", async () => {
  const x = world(); x.net.errors = [{ item: "Hạn 5 ngày", fix: "10 ngày (Điều 4)" }]; await x.msg({ ...x.file(), caption: "/tomtat" }); await x.take();
  assert.match(x.last().text, /đã sửa 1 chỗ/); const id = x.rec().id; x.net.errors = [];
  await x.press(`tt:${id}:ed`); await x.msg({ text: "bỏ phần thuật ngữ" }); await x.take();
  const call = x.net.ai.filter((b) => b.tools?.[0].name === "tom_tat").at(-1); assert.match(JSON.stringify(call.messages), /bỏ phần thuật ngữ/); assert.match(JSON.stringify(call.messages), /Phải lập hóa đơn/);
});

test("lỗi dựng PDF lúc duyệt: báo, bấm lại được, giữ nguyên số; file lạ thì không gọi Agent sửa lỗi; huỷ thì thôi", async () => {
  const x = world(); await x.msg({ ...x.file(), caption: "/tomtat" }); await x.take(); const id = x.rec().id;
  x.net.pdfDown = true; await x.press(`tt:${id}:ok`); await x.take(); assert.match(x.last().text, /bị lỗi/); assert.equal(x.letters().length, 0);
  x.net.pdfDown = false; await x.press(`tt:${id}:ok`); await x.take(); assert.equal(x.letters()[0].number, "TTVB-001/2027/THT");
  const y = world(); await y.msg({ ...y.file("cu.doc"), caption: "/tomtat" }); await y.take(); assert.match(y.last().text, /ℹ️ cu\.doc/); assert.equal(y.env.JOBS.sent.length, 0);
  const z = world(); await z.msg({ ...z.file(), caption: "/tomtat" }); await z.take(); await z.press(`tt:${z.rec().id}:x`); await z.press(`tt:${z.rec().id}:ok`); await z.take(); assert.equal(z.letters().length, 0);
});

test("gộp bản sửa: bỏ hẳn mục được, thiếu mục bắt buộc thì giữ, không đổi loại tài liệu; PDF thoát ký tự", () => {
  const m = mergeDoc({ ...DOC, public_doc: false }, { terms: [], sections: [], title: "", public_doc: true, tag: "THUẾ" });
  assert.deepEqual(m.terms, []); assert.equal(m.sections.length, 1); assert.equal(m.title, DOC.title); assert.equal(m.public_doc, false); assert.equal(m.tag, "THUẾ");
  const h = tomTatHtml(DOC); assert.match(h, /&lt;ngay&gt;/); assert.match(h, /<b>thử<\/b>/); assert.doesNotMatch(tomTatHtml({ ...DOC, numbers: [], terms: [], todo: [] }), /Con số cần nhớ|thuật ngữ|cần làm/);
});
