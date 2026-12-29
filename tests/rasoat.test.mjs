import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, mockNet } from "./helpers.mjs";
import { claude } from "../src/claude.js";
import { postThreads, postInstagram } from "../src/social.js";
import { panelText } from "../src/council.js";
import { kvGet, kvSet } from "../src/bot.js";

const TOOL = { name: "x", description: "x", input_schema: { type: "object", properties: {} } };
function ai(replies) {
  const calls = [];
  globalThis.fetch = async (url, o) => { const b = JSON.parse(o.body); calls.push(b); const r = replies.shift(); return Response.json({ content: r.content || [{ type: "tool_use", id: "t", name: "x", input: r.input || {} }], stop_reason: r.stop, usage: {} }); };
  return calls;
}

test("AI bị cắt khi gọi công cụ: gọi lại trần gấp đôi; vẫn cắt thì báo lỗi; trả lời chữ thì để nguyên; lọc tên miền trùng", async () => {
  const env = makeEnv();
  let calls = ai([{ stop: "max_tokens" }, { stop: "tool_use", input: { ok: 1 } }]);
  const m = await claude(env, { model: "claude-haiku-5-5", max_tokens: 4000, tools: [{ type: "web_search_20250305", name: "web_search", allowed_domains: ["a.vn", "b.vn", "a.vn"] }, TOOL], messages: [{ role: "user", content: "x" }] });
  assert.equal(m.content[0].input.ok, 1); assert.deepEqual(calls.map((c) => c.max_tokens), [4000, 8000]); assert.deepEqual(calls[0].tools[0].allowed_domains, ["a.vn", "b.vn"]);
  ai([{ stop: "max_tokens" }, { stop: "max_tokens" }]);
  await assert.rejects(claude(env, { model: "claude-haiku-5-5", max_tokens: 4000, tools: [TOOL], messages: [{ role: "user", content: "x" }] }), (e) => e.cut === true && /cắt giữa chừng/.test(e.message));
  calls = ai([{ stop: "max_tokens", content: [{ type: "text", text: "dài" }] }]);
  await claude(env, { model: "claude-haiku-5-5", max_tokens: 500, messages: [{ role: "user", content: "x" }] }); assert.equal(calls.length, 1);
});

test("Threads và Instagram: 'chưa sẵn sàng' thì chờ rồi đăng lại; lỗi khác thì dừng, không đăng lặp", async () => {
  const env = makeEnv({ SOCIAL_RETRY_MS: "0", SOCIAL_POLL_MS: "0", PUBLIC_BASE_URL: "https://x", IG_USER_ID: "9" }); mockNet();
  await kvSet(env, "threads_token", JSON.stringify({ access_token: "t", obtained_at: Date.now() }));
  const job = { id: "job12345", content: { threads_text: "Tin", facebook_caption: "c" }, render: { pages: [1] }, style: "1" };
  let fails = 2, pubs = 0, err = "The requested resource does not exist";
  globalThis.fetch = async (url) => {
    url = String(url);
    if (url.includes("threads_publish") || url.includes("media_publish")) { pubs++; return Response.json(fails-- > 0 ? { error: { message: err } } : { id: "p1" }); }
    if (url.includes("status")) return Response.json({ status: "FINISHED", status_code: "FINISHED" });
    if (url.includes("permalink")) return Response.json({ permalink: "https://link" });
    return Response.json({ id: "c1" });
  };
  assert.equal(await postThreads(env, job, kvGet, kvSet), "https://link"); assert.equal(pubs, 3);
  fails = 1; pubs = 0; err = "Phương tiện này chưa sẵn sàng đăng, vui lòng chờ trong giây lát"; env.FILES.head = async () => ({});
  assert.equal(await postInstagram(env, job, "c", kvGet, kvSet), "https://link"); assert.equal(pubs, 2);
  fails = 9; pubs = 0; err = "Invalid OAuth access token";
  await assert.rejects(postThreads(env, job, kvGet, kvSet), /OAuth/); assert.equal(pubs, 1);
  fails = 9; pubs = 0; err = "does not exist";
  await assert.rejects(postThreads(env, job, kvGet, kvSet), /does not exist/); assert.equal(pubs, 4);
});

test("hội đồng chưa sửa được thì nói rõ, không ghi 'đã tự sửa'", () => {
  const base = { score: 7, reviews: [], checks: [] };
  assert.match(panelText({ ...base, edits: "", edits_failed: "Sửa tiêu đề" }), /CHƯA sửa được[\s\S]*Sửa tiêu đề/);
  assert.doesNotMatch(panelText({ ...base, edits: "", edits_failed: "Sửa tiêu đề" }), /Đã tự sửa/);
  assert.match(panelText({ ...base, edits: "x", edits_failed: "" }), /Đã tự sửa/);
});

test("sửa bài: AI chỉ trả trường thay đổi, phần còn lại giữ nguyên bản cũ", async () => {
  const { reviseContent } = await import("../src/claude.js");
  const env = makeEnv(), net = mockNet();
  const old = { title_line1: "Cũ", title_line2: "Dòng 2", highlight: { label: "Phạt", value: "10", unit: "triệu" }, points: { title: "Ý", items: [{ title: "a", text: "b" }] }, facebook_caption: "Bài cũ", hashtags: ["thue"], en: { title: "Old" } };
  net.patch = { title_line1: "Mới", highlight: { value: "20" }, points: { title: "Ý", items: [{ title: "c", text: "d" }] } };
  const r = await reviseContent(env, old, "Đổi tiêu đề");
  assert.equal(r.title_line1, "Mới"); assert.equal(r.title_line2, "Dòng 2"); assert.equal(r.facebook_caption, "Bài cũ"); assert.deepEqual(r.en, { title: "Old" });
  assert.deepEqual(r.highlight, { label: "Phạt", value: "20", unit: "triệu" }); assert.deepEqual(r.points.items, [{ title: "c", text: "d" }]);
  const b = net.ai.at(-1); assert.equal(b.tools[0].name, "poster_patch"); assert.deepEqual(b.tools[0].input_schema.required, []);
  net.patch = {}; assert.equal((await reviseContent(env, old, "x")).title_line1, "Cũ");
});

test("kiểm tra thông tin: tìm web có lọc; lỗi thì quay về kiểu cũ; đặt biến thì dùng kiểu cũ", async () => {
  const { verifyUncertain } = await import("../src/council.js");
  const run = async (env, failNew) => {
    const types = [];
    globalThis.fetch = async (url, o) => { const b = JSON.parse(o.body), ty = b.tools[0].type; types.push(ty);
      if (failNew && ty !== "web_search_20250305") return Response.json({ error: { message: "không hỗ trợ" } }, { status: 400 });
      return Response.json({ content: [{ type: "tool_use", id: "t", name: "verify_result", input: { items: [{ item: "a", status: "confirmed", finding: "ok" }] } }], stop_reason: "tool_use", usage: {} }); };
    const r = await verifyUncertain(env, ["a"]); assert.equal(r[0].status, "confirmed"); return types;
  };
  assert.deepEqual(await run(makeEnv(), false), ["web_search_20260209"]);
  assert.deepEqual(await run(makeEnv(), true), ["web_search_20260209", "web_search_20250305"]);
  assert.deepEqual(await run(makeEnv({ VERIFY_SEARCH_TOOL: "web_search_20250305" }), false), ["web_search_20250305"]);
});
