import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, mockNet, clock, vn } from "./helpers.mjs";
import { processTask, handleUpdate, kvGet } from "../src/bot.js";
import { leadGet, leadList, roomData } from "../src/mkt_store.js";
import { isAudit, quarterOf, quarterText, quarterNow, auditOf, letterArticle, letterDocx } from "../src/hunt.js";

const pack = (n, price, q = "I", y = 2027, x = {}) => ({ bidName: n, bidPrice: price, bidStartUnit: "Q", bidStartQuarter: q, bidStartYear: y, linkNotifyInfo: null, ...x });
// muasamcong giả: plans = [{no, inv, packs, invest, prov, date, v}], results = [{planNo, inv, win}]
function world(plans, results = []) {
  clock(vn("2027-01-05", "06:20"));
  const env = makeEnv({ HUNT_GAP_MS: "0", HUNT_PROVINCES: "48" }), net = mockNet(), w = { plans, results, detail: 0, down: false };
  net.egp = (url, b, J) => {
    if (w.down) return new Response("3");
    if (url.includes("get-by-id")) { w.detail++; const p = w.plans.find((x) => "id-" + x.no + (x.v || "00") === b.id); return J({ bidpPlanDetailToProjectList: p.packs }); }
    const q = b[0].query[0], f = Object.fromEntries(q.filters.map((x) => [x.fieldName, x.fieldValues || x])), s = b[0].pageNumber * 50;
    let rows;
    if (f.type[0] === "es-plan-project-p") rows = w.plans.filter((p) => f["locations.provCode"].includes(p.prov || "48") && (p.date || "2026-12-20") >= f.publicDate.from.slice(0, 10))
      .map((p) => ({ id: "id-" + p.no + (p.v || "00"), planNo: p.no, planVersion: p.v || "00", investorCode: p.inv, investorName: "CĐT " + p.inv, pname: "Dự án  " + p.no, investTotal: p.invest ?? 5e9, publicDate: (p.date || "2026-12-20") + "T01:00:00", bidName: p.packs.map((k) => k.bidName), haveBidNotNotify: p.done ? undefined : 1 }));
    else rows = w.results.filter((r) => (f.winningCode ? r.win : f.investorCode.includes(r.inv))).map((r) => ({ planNo: r.planNo, investorCode: r.inv, bidName: ["Kiểm toán"] }));
    return J({ page: { content: rows.slice(s, s + 50), last: s + 50 >= rows.length, totalElements: rows.length } });
  };
  const run = async () => { await processTask({ type: "hunt" }, env); for (let i = 0, k; i < 60 && (k = env.JOBS.sent.findIndex((t) => t.type === "hunt")) >= 0; i++) await processTask(env.JOBS.sent.splice(k, 1)[0], env); };
  const cmd = (text) => handleUpdate({ message: { chat: { id: -100, type: "supergroup" }, from: { id: 7 }, text } }, env);
  const press = (data, from = 7) => handleUpdate({ callback_query: { id: "q", data, from: { id: from }, message: { message_id: 5, chat: { id: -100, type: "supergroup" } } } }, env);
  return { env, net, w, run, cmd, press, sent: () => net.tg.filter((x) => x.method === "sendMessage") };
}
const A = (o) => ({ inv: "vnA", packs: [pack("Thi công xây dựng", 4e9), pack("Kiểm toán độc lập", 30e6)], ...o });

test("nhận gói kiểm toán quyết toán, loại kiểm toán báo cáo tài chính / năng lượng", () => {
  assert.ok(isAudit("Gói số 07: KIỂM TOÁN độc lập")); assert.ok(isAudit("Kiểm toán báo cáo quyết toán dự án hoàn thành"));
  for (const s of ["Kiểm toán báo cáo tài chính năm 2026", "Kiểm toán năng lượng", "Giám sát"]) assert.ok(!isAudit(s), s);
});
test("quý: theo quý, theo tháng, qua năm", () => {
  assert.equal(quarterText(quarterOf(pack("", 0, "IV", 2026))), "Quý IV/2026");
  assert.equal(quarterText(quarterOf({ bidStartUnit: "M", bidStartQuarter: "0", bidStartMonth: 10, bidStartYear: 2026 })), "Quý IV/2026");
  assert.equal(quarterOf({ bidStartUnit: "Q", bidStartQuarter: "0" }), null);
  assert.equal(quarterNow("2027-01-01") - quarterNow("2026-12-31"), 1);
  assert.deepEqual(auditOf({ bidpPlanDetailToProjectList: [pack("Kiểm toán 1", 5), pack("Kiểm toán 2", 7, "II", 2027, { linkNotifyInfo: { notifyNo: "x" } })] }), { packs: 2, open: 1, fee: 5, quarter: 2027 * 4 });
});

test("lọc đúng: bỏ dự án nhỏ, sai quý, đã mời thầu, đã có nhà thầu; gom theo chủ đầu tư", async () => {
  const { env, run, net } = world([A({ no: "P1" }), A({ no: "P2" }), A({ no: "P3", packs: [pack("Kiểm toán", 9e6, "IV", 2027)] }),
    A({ no: "S1", inv: "vnS", invest: 1e9 }), A({ no: "C1", inv: "vnC", invest: 1e9 }), A({ no: "D1", inv: "vnD", done: true }), A({ no: "E1", inv: "vnE" })],
  [{ planNo: "E1", inv: "vnE" }, { planNo: "OLD", inv: "vnC", win: true }]);
  await run(); await run();   // lượt sau có dữ liệu khách cũ, lấy cả dự án nhỏ của họ
  const l = await leadList(env); assert.deepEqual(l.map((x) => x.investor_code).filter((c) => c !== "vnC"), ["vnA"]);
  const a = await leadGet(env, "vnA"); assert.deepEqual(a.data.plans.map((p) => p.plan_no), ["P1", "P2"]); assert.equal(a.data.fee, 60e6); assert.equal(a.data.plans[0].project, "Dự án P1");
  assert.equal(net.ai.length, 0);
});

test("khách cũ: lấy cả dự án dưới 2 tỷ kể từ khi biết danh sách trúng thầu", async () => {
  const x = world([A({ no: "P1" })], [{ planNo: "OLD", inv: "vnC", win: true }]);
  await x.run(); x.w.plans.push(A({ no: "C1", inv: "vnC", invest: 1e9, date: "2027-01-05" })); await x.run();
  assert.equal((await leadGet(x.env, "vnC")).data.past, 1);
});

test("chạy hằng ngày không đọc lại chi tiết; kế hoạch điều chỉnh thì đọc lại", async () => {
  const x = world([A({ no: "P1", date: "2027-01-05" })]); await x.run(); const n = x.w.detail; await x.run(); assert.equal(x.w.detail, n);
  x.w.plans[0] = A({ no: "P1", v: "01", date: "2027-01-05", packs: [pack("Kiểm toán", 45e6)] }); await x.run();
  assert.equal((await leadGet(x.env, "vnA")).data.fee, 45e6);
});

test("nhiều kế hoạch: chia lô, không vượt trần mỗi ngày, danh sách giữ 8 nơi", async () => {
  const x = world(Array.from({ length: 130 }, (_, i) => A({ no: "P" + String(i).padStart(3, "0"), inv: "vn" + i }))); x.env.HUNT_DAY_MAX = "60";
  await x.run(); assert.equal(x.w.detail, 60); assert.equal((await leadList(x.env)).length, 8);
  await x.run(); assert.equal(x.w.detail, 60); clock(vn("2027-01-06", "06:20")); await x.run(); assert.equal(x.w.detail, 120);
});

test("muasamcong chặn: không hỏng, không báo Agent sửa lỗi, hôm sau chạy lại được", async () => {
  const x = world([A({ no: "P1" })]); x.w.down = true; await x.run();
  assert.equal((await leadList(x.env)).length, 0); assert.ok(!x.env.JOBS.sent.some((t) => t.type === "doctor")); assert.equal(x.sent().length, 0);
  x.w.down = false; await x.run(); assert.equal((await leadList(x.env)).length, 1);
});

test("/duan → soạn thư → đã gửi: có file Word, 90 ngày không nhắc lại; người lạ không bấm được", async () => {
  const x = world([A({ no: "P1" }), A({ no: "P2" })]); await x.run(); await x.cmd("/duan");
  assert.match(x.sent().at(-1).text, /CĐT vnA \(Đà Nẵng\)\n\s+2 dự án · phí kiểm toán 60 triệu · Quý I\/2027/);
  await x.press("hunt:vnA:letter", 999); assert.equal(x.net.docs.length, 0);
  await x.press("hunt:vnA:letter"); assert.equal(x.net.docs.length, 1);
  assert.ok(x.net.docs[0].get("document").size > 5000); assert.match(x.sent().at(-1).text, /Em không gửi thư này cho ai/); assert.ok(x.sent().at(-1).text.length < 4000);
  assert.equal((await leadGet(x.env, "vnA")).status, "drafted");
  await x.press("hunt:vnA:sent"); await x.run(); assert.equal((await leadGet(x.env, "vnA")).status, "sent");
  clock(vn("2027-02-20", "06:20")); await x.run(); assert.equal((await leadGet(x.env, "vnA")).status, "sent");
  clock(vn("2027-04-20", "06:20")); await x.run(); assert.equal((await leadGet(x.env, "vnA")).status, "new");
});

test("vừa có nhà thầu ngay trước lúc soạn thư → rút khỏi danh sách, không ra thư", async () => {
  const x = world([A({ no: "P1" })]); await x.run(); x.w.results.push({ planNo: "P1", inv: "vnA" });
  await x.press("hunt:vnA:letter"); assert.equal(x.net.docs.length, 0); assert.match(x.sent().at(-1).text, /vừa công bố nhà thầu/); assert.equal((await leadGet(x.env, "vnA")).status, "closed");
});

test("thư: đúng số liệu, không hứa hẹn, không chê ai; không có số liệu trúng thầu thì không nhắc", async () => {
  const lead = { investor: "Ban QLDA A & B", data: { past: 2, fee: 1, quarter: 8108, plans: Array.from({ length: 10 }, (_, i) => ({ plan_no: "PL" + i, project: "Đường <" + i + ">", fee: 1, quarter: 8108 })) } };
  const t = JSON.stringify(letterArticle(lead, { audits: 82 })); assert.match(t, /82 gói thầu/); assert.match(t, /2 dự án khác/); assert.match(t, /Quý I\/2027/); assert.ok(!/cam kết|đảm bảo|rẻ|tốt nhất|giảm/i.test(t));
  assert.ok(!/đã được lựa chọn thực hiện/.test(JSON.stringify(letterArticle({ ...lead, data: { ...lead.data, past: 0 } }, null))));
  const xml = Buffer.from(letterDocx({}, lead, { audits: 82 }, "2027-01-05")).toString("latin1"); assert.ok(xml.startsWith("PK"));
});

test("báo cáo thứ Hai, /phong và Hub có mục Săn dự án; tắt thì không chạy", async () => {
  const x = world([A({ no: "P1" })]); await x.run();
  clock(vn("2027-01-11", "07:00")); await processTask({ type: "due" }, x.env); for (let k; (k = x.env.JOBS.sent.findIndex((t) => ["insights", "trends", "mkt_plan"].includes(t.type))) >= 0;) await processTask(x.env.JOBS.sent.splice(k, 1)[0], x.env);
  clock(vn("2027-01-11", "07:15")); await processTask({ type: "due" }, x.env); assert.match(x.sent().at(-1).text, /🏗 SĂN DỰ ÁN\n1 chủ đầu tư/);
  assert.equal((await roomData(x.env)).kpi.leads, 1);
  const y = world([A({ no: "P1" })]); y.env.HUNT_ENABLED = "0"; await y.run(); assert.equal(y.w.detail, 0); assert.equal(await kvGet(y.env, "hunt:wins"), null);
});

test("thư không ghi quý đã qua", () => {
  const lead = { investor: "X", data: { past: 0, plans: [{ plan_no: "PL1", project: "A", quarter: 8107 }, { plan_no: "PL2", project: "B", quarter: 8108 }] } };
  const t = JSON.stringify(letterArticle(lead, null, 8108)); assert.ok(!t.includes("Quý IV/2026")); assert.ok(t.includes("Quý I/2027"));
});
