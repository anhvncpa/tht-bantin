// 👔 TRƯỞNG PHÒNG MARKETING
//   Chủ nhật 20:00  chốt số liệu tuần, tự đánh giá, tìm xu hướng, soạn kế hoạch NHÁP (không nhắn anh)
//   Thứ Hai 07:00   gửi 1 tin duy nhất: kết quả tuần trước + kế hoạch tuần này + việc cần anh quyết
//   Thứ Hai 14:00   nhắc 1 lần nếu anh chưa duyệt
//   Thứ Ba–Sáu      giao soạn đúng bài của ngày (bot.js → runDaily)
// Kế hoạch và thay đổi chiến lược chỉ có hiệu lực khi anh bấm duyệt. Tắt cả phòng: MARKETING_ENABLED = "0".
//
// deps: { kvGet, kvSet, kvDel, send, keyboard, chat, poolAdd } – do bot.js đưa vào
import { claude, modelFor } from "./claude.js";
import { AGENT_DOMAINS } from "./agent.js";
import { IDEA, PILLARS, collectInsights, commitInsights } from "./growth.js";
import { weeklyReview, getStrategy } from "./strategy.js";
import { hubEvent } from "./hub.js";
import { siteWeek } from "./seo.js";
import { huntReport } from "./hunt.js";
import { custReport } from "./cskh.js";
import {
  isoVN, hmVN, addDays, dowOf, mondayOf, targetWeek, dm, dmy, dayLabel, monthOf, DOW,
  saveKpi, getKpi, kpiBefore, production, getPlan, getPlanItem, replaceDraft, setItem, planBoard, PROF_RULES, seoOn, seoCount, huntOn, leadCount, cskhOn, custCount,
} from "./mkt_store.js";

const BACKUPS = 2;
const REV_MSG = "👔 Kế hoạch này đã được thay bằng bản mới hơn, anh xem tin gần nhất giúp em (hoặc gõ /kehoach).";
const weekLabel = (wk) => `${dm(wk)}–${dmy(addDays(wk, 6))}`;
const num = (n) => Number(n || 0).toLocaleString("vi-VN");
const signed = (n) => (n == null ? "" : ` (${n >= 0 ? "+" : ""}${num(n)})`);
const cut = (s, n) => { s = String(s || "").trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };

// ---------- hồ sơ tuần (kv mkt:week:<thứ Hai>) ----------
// { status: none|working|draft|approved|failed, rev, strategy, learnings, review, what_to_change, note, top }
const wkKey = (wk) => `mkt:week:${wk}`;
export const getWeek = async (env, deps, wk) => JSON.parse((await deps.kvGet(env, wkKey(wk))) || "null");
async function patchWeek(env, deps, wk, patch) {
  const next = { status: "none", rev: 0, ...((await getWeek(env, deps, wk)) || {}), ...patch };
  await deps.kvSet(env, wkKey(wk), JSON.stringify(next));
  return next;
}
// Khoá "chỉ làm 1 lần" (2 luồng cùng lúc vẫn chỉ 1 luồng qua)
const once = async (env, k) => Boolean((await env.DB.prepare("INSERT INTO kv (k, v) VALUES (?, '1') ON CONFLICT(k) DO NOTHING").bind(k).run()).meta?.changes);
const hubEnv = (env, wk, step, label) => ({ ...env, HUB_AGENT: "truongphong", HUB_RUN: `mkt-${wk}`, HUB_STEP: step, HUB_LABEL: label });
const hub = (env, wk, step, status, title, detail) => hubEvent(env, { agent: "truongphong", run: `mkt-${wk}`, runTitle: `Phòng Marketing tuần ${weekLabel(wk)}`, step, status, title, detail });

// ================= 1) CHỐT TUẦN (Chủ nhật) =================
export async function closeWeek(env, deps, now = Date.now()) {
  const wk = targetWeek(isoVN(now)), closing = addDays(wk, -7);
  await hub(env, wk, "report", "start", "Chốt số liệu tuần trước và tự đánh giá");
  const patch = { closed_at: now };
  try {
    const ins = await collectInsights(env, deps.kvGet, deps.kvSet, closing);
    await commitInsights(env, deps.kvGet, deps.kvSet, ins, closing);
    patch.top = ins.rows[0] ? { title: ins.rows[0].title, re: ins.rows[0].re, co: ins.rows[0].co, sh: ins.rows[0].sh } : null;
    try {
      const r = await weeklyReview(hubEnv(env, wk, "report", "Tự đánh giá tuần"), deps.kvGet, deps.kvSet, ins, { apply: false });
      if (r) Object.assign(patch, { strategy: r.strategy, learnings: r.learnings, review: r.evaluation, what_to_change: r.what_to_change, detail: r.text });
    } catch (e) { patch.note = `Chưa tự đánh giá được: ${cut(e.message, 160)}`; }
  } catch (e) { patch.note = `Chưa lấy được số liệu Facebook: ${cut(e.message, 160)}`; }   // vẫn lập kế hoạch bình thường
  await saveKpi(env, closing, await production(env, closing));
  if (seoOn(env)) { try { await saveKpi(env, closing, await siteWeek(env, closing)); } catch (e) { console.log("site week", e.message); } }
  await patchWeek(env, deps, wk, patch);
  await hub(env, wk, "report", "done", "Đã chốt số liệu tuần trước", patch.detail || patch.note || "");
  return wk;
}

// ================= 2) LẬP KẾ HOẠCH =================
// Ngày còn trống: Thứ Ba → Thứ Sáu (Thứ Hai dùng tin mới; Thứ Bảy, Chủ nhật có bài cố định)
export const openDays = (wk, today = isoVN()) => [1, 2, 3, 4].map((i) => addDays(wk, i)).filter((d) => d > today);

const PLAN_TOOL = {
  name: "week_plan",
  description: "Kế hoạch bài đăng trong tuần của Phòng Marketing THT",
  input_schema: { type: "object", properties: { ideas: { type: "array", minItems: 3, maxItems: 8, items: {
    ...IDEA, properties: { ...IDEA.properties, day: { type: "string", description: "Đúng một trong các ngày được giao, hoặc 'Dự phòng'" } } } } }, required: ["ideas"] },
};
const MONTH_TOOL = {
  name: "month_plan",
  description: "Lịch chủ đề tháng của Phòng Marketing THT",
  input_schema: { type: "object", properties: {
    theme: { type: "string", description: "Chủ đề chính của tháng, ≤ 20 từ" },
    weeks: { type: "array", minItems: 3, maxItems: 5, items: { type: "string", description: "Trọng tâm từng tuần, ≤ 18 từ, KHÔNG ghi ngày hạn nộp cụ thể" } },
    services: { type: "array", maxItems: 3, items: { type: "string" }, description: "Dịch vụ THT liên quan tự nhiên tới chủ đề" },
  }, required: ["theme", "weeks", "services"] },
};
// Khung chủ đề anh đã duyệt trong thiết kế (không phải lịch hạn nộp)
const SEASON = {
  "2027-01": "Khoá sổ năm, báo cáo quý IV, chuẩn bị quyết toán",
  "2027-02": "Chuẩn bị báo cáo tài chính, quyết toán thuế TNCN",
  "2027-03": "Quyết toán thuế, nộp báo cáo tài chính",
};
const PROFILE = "Công ty TNHH Kiểm toán và Tư vấn THT (TP.HCM và Đà Nẵng): kiểm toán báo cáo tài chính, kiểm toán báo cáo quyết toán vốn đầu tư dự án, tư vấn thuế, dịch vụ kế toán";

const toolInput = (msg, name) => msg.content.find((b) => b.type === "tool_use" && b.name === name)?.input;

async function monthPlan(env, deps, wk) {
  const key = `mkt:month:${monthOf(wk)}`;
  const old = JSON.parse((await deps.kvGet(env, key)) || "null");
  if (old) return old;
  const [y, m] = monthOf(wk).split("-");
  const msg = await claude(env, { model: modelFor(env, "fast"), max_tokens: 1500,
    system: `Bạn là Trưởng phòng Marketing của ${PROFILE}. Lập lịch chủ đề nội dung cho tháng ${m}/${y}, bám mùa thuế và mùa kiểm toán ở Việt Nam. Không ghi ngày hạn nộp hay số hiệu văn bản (sẽ tra nguồn chính thức lúc soạn bài). ${PROF_RULES} Gọi month_plan đúng một lần.`,
    tools: [MONTH_TOOL], tool_choice: { type: "tool", name: "month_plan" },
    messages: [{ role: "user", content: `${SEASON[monthOf(wk)] ? `Khung chủ đề đã duyệt: ${SEASON[monthOf(wk)]}.\n` : ""}${env.TREND_NOTES ? `Xu hướng tuần này:\n${env.TREND_NOTES}` : ""}\nLập lịch tháng.` }] });
  const t = toolInput(msg, "month_plan");
  if (!t) return null;
  const rec = { ...t, month: monthOf(wk), status: "draft" };
  await deps.kvSet(env, key, JSON.stringify(rec));
  return rec;
}

// Xếp bài vào ngày một cách chắc chắn (không phụ thuộc AI ghi đúng tên ngày)
export function arrange(ideas, days) {
  const seen = new Set();
  const list = (ideas || []).filter((x) => x?.headline && x?.brief && !seen.has(x.headline) && seen.add(x.headline))
    .map((x) => ({ ...x, pillar: PILLARS[x.pillar] ? x.pillar : "qa" }));
  const free = [...list], main = [];
  for (const d of days) {
    let i = free.findIndex((x) => String(x.day || "").includes(dm(d)) || String(x.day || "").trim() === DOW[dowOf(d)]);
    if (i < 0) i = free.findIndex((x) => !days.some((o) => o !== d && (String(x.day || "").includes(dm(o)) || String(x.day || "").trim() === DOW[dowOf(o)])));
    if (i < 0) i = free.length ? 0 : -1;
    if (i >= 0) main.push({ ...free.splice(i, 1)[0], plan_day: d });
  }
  return [...main, ...free.slice(0, BACKUPS).map((x) => ({ ...x, plan_day: "" }))].map(({ day, ...x }) => x);
}

// Task "mkt_plan": lập mới, lập lại hoặc sửa theo lời anh. rev cũ hơn hồ sơ tuần → bỏ kết quả.
export async function makePlan(env, deps, { wk, rev, instruction = "", show = false }, now = Date.now()) {
  let w = await getWeek(env, deps, wk);
  if (w?.status === "approved" || (rev != null && w && rev !== w.rev)) return;
  if (rev == null) w = await patchWeek(env, deps, wk, { status: "working", working_at: now, rev: (w?.rev || 0) + 1 });
  const mine = w.rev, days = openDays(wk, isoVN(now));
  await hub(env, wk, "plan", "start", instruction ? `Sửa kế hoạch: ${cut(instruction, 120)}` : "Lập kế hoạch tuần");
  const henv = hubEnv(env, wk, "plan", "Lập kế hoạch tuần");
  let items = [], err = "";
  try {
    let month = null;
    try { month = await monthPlan(henv, deps, wk); } catch (e) { console.log("month plan", e.message); }
    const st = { ...(await getStrategy(env, deps.kvGet)), ...(w.strategy || {}) };
    const learn = w.learnings || (await deps.kvGet(env, "growth:learnings")) || "(chưa có dữ liệu)";
    const recent = JSON.parse((await deps.kvGet(env, "growth:recent")) || "[]").slice(-30);
    const current = instruction ? (await getPlan(env, wk)).filter((x) => x.status === "draft").map((x) => ({ ...x.data, day: x.day ? dayLabel(x.day) : "Dự phòng" })) : [];
    const system = `Bạn là Trưởng phòng Marketing của ${PROFILE}. Người đọc: chủ doanh nghiệp nhỏ, hộ kinh doanh, kế toán ở Việt Nam. Mục tiêu: nội dung hữu ích để họ theo dõi và tin THT, không quảng cáo.
Hôm nay ${dmy(isoVN(now))}. Lập kế hoạch tuần ${weekLabel(wk)}: ${days.length} bài chính, mỗi bài một ngày (${days.map(dayLabel).join(", ")}), và ${BACKUPS} bài ghi ngày "Dự phòng".
Trụ cột: hot = tin nóng, qa = giải đáp 60 giây, cal = lịch thuế/checklist, err = sai lầm thường gặp, tool = công cụ miễn phí. Tỉ trọng tham khảo cả tuần: ${JSON.stringify(st.pillar_mix)}. Không để hai bài cùng trụ cột liền nhau.${month ? `\nChủ đề tháng: ${month.theme}. Trọng tâm: ${(month.weeks || []).join("; ")}.` : ""}${st.content_notes ? `\nChỉ dẫn tuần này: ${st.content_notes}` : ""}${env.TREND_NOTES ? `\nXu hướng tuần này:\n${env.TREND_NOTES}` : ""}
- Tin nóng và lịch thuế: tìm trên trang chính thức để lấy văn bản và hạn nộp thật; không tìm được thì chọn ý khác.
- Chỉ dùng quy định đang có hiệu lực, ghi số hiệu văn bản trong dàn ý. Không trùng tiêu đề đã đăng gần đây.
- Bài học từ số liệu tuần trước:\n${learn}
${PROF_RULES}
Gọi week_plan đúng một lần.`;
    const ask = `Tiêu đề đã đăng gần đây (tránh trùng): ${recent.join(" | ") || "(trống)"}\n\n` +
      (instruction ? `Kế hoạch hiện tại:\n${JSON.stringify(current)}\n\nGiám đốc yêu cầu sửa: ${instruction}\nGiữ nguyên các bài không bị nhắc tới, trả về đầy đủ kế hoạch sau khi sửa.` : "Lập kế hoạch tuần.");
    const search = { type: "web_search_20250305", name: "web_search", max_uses: Number(env.PLAN_SEARCH_MAX || 5), allowed_domains: AGENT_DOMAINS };
    // Lời gọi bị cắt vì hết token vẫn có khối week_plan nhưng rỗng → chỉ nhận khi thật sự có bài
    const planOf = (msg) => { try { const t = toolInput(msg, "week_plan")?.ideas, l = typeof t === "string" ? JSON.parse(t) : t; return Array.isArray(l) ? arrange(l, days) : []; } catch (_) { return []; } };
    let messages = [{ role: "user", content: ask }], notes = "", stops = [];
    for (let turn = 0; turn < 4; turn++) {
      let msg;
      try { msg = await claude(henv, { model: modelFor(env, "fast"), max_tokens: 24000, system, tools: [search, PLAN_TOOL], messages }); }
      catch (e) { if (!e.cut) throw e; stops.push("max_tokens"); break; }
      stops.push(msg.stop_reason); items = planOf(msg);
      if (items.length) break;
      notes += msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      if (msg.stop_reason !== "pause_turn") break;
      messages = [...messages, { role: "assistant", content: msg.content }];
    }
    if (!items.length) {   // hỏi lại từ đầu, không tìm web nữa (không nối tiếp lượt bị cắt)
      const msg = await claude(henv, { model: modelFor(env, "fast"), max_tokens: 24000, system, tools: [PLAN_TOOL], tool_choice: { type: "tool", name: "week_plan" },
        messages: [{ role: "user", content: `${ask}${notes ? `\n\nThông tin đã tra được:\n${notes.slice(0, 12000)}` : ""}\n\nKhông tra thêm được nữa. Chỉ dùng quy định đã chắc chắn, mỗi dàn ý ngắn gọn.` }] });
      stops.push(msg.stop_reason); items = planOf(msg);
    }
    if (!items.length) err = `AI không trả về bài nào (${stops.join(", ")})`;
  } catch (e) { err = e.message; }
  // Trong lúc soạn, anh có thể đã bấm lập lại hoặc duyệt → bỏ bản này
  w = await getWeek(env, deps, wk);
  if (w.rev !== mine || w.status === "approved") return;
  if (items.length) await replaceDraft(env, wk, items);
  const kept = !items.length && (await getPlan(env, wk)).some((x) => x.status === "draft");   // sửa/lập lại không được → giữ bản nháp cũ
  if (kept && show) await deps.send(env, deps.chat, "👔 Em chưa sửa được kế hoạch lần này nên giữ nguyên bản cũ. Anh bấm lại nút ở tin dưới giúp em.");
  await patchWeek(env, deps, wk, { status: items.length || kept ? "draft" : "failed", ...(err ? { plan_note: cut(err, 160) } : {}) });
  await hub(env, wk, "plan", items.length ? "waiting" : "error", items.length ? `Kế hoạch ${items.length} bài – chờ anh duyệt` : "Chưa lập được kế hoạch", err || items.map((x) => `${x.plan_day ? dayLabel(x.plan_day) : "Dự phòng"}: ${x.headline}`).join("\n"));
  if (show) await showPlan(env, deps, wk);
}

// ================= 3) TIN SÁNG THỨ HAI =================
const planKb = (deps, wk, w) => deps.keyboard(w.status === "draft" ? [
  [["✅ Duyệt kế hoạch", `mk:${wk}:ok.${w.rev}`]],
  ...(w.strategy ? [[["🗓 Chỉ duyệt bài, giữ chiến lược cũ", `mk:${wk}:only.${w.rev}`]]] : []),
  [["✏️ Sửa", `mk:${wk}:ed.${w.rev}`], ["🔁 Lập lại", `mk:${wk}:re.${w.rev}`], ["🗑 Bỏ bớt bài", `mk:${wk}:cut.${w.rev}`]],
] : [[["🔁 Lập kế hoạch", `mk:${wk}:re.${w.rev}`]]]);

function planLines(items) {
  const line = (x) => `${x.pos}. ${x.day ? `${dayLabel(x.day)} · ` : ""}${PILLARS[x.pillar] || x.pillar} · ${cut(x.title, 110)}`;
  const on = items.filter((x) => x.status !== "dropped"), main = on.filter((x) => x.day), back = on.filter((x) => !x.day);
  return [...main.map(line), back.length ? `Dự phòng:\n${back.map(line).join("\n")}` : ""].filter(Boolean).join("\n");
}

const MIX_NAME = { hot: "tin nóng", qa: "giải đáp", cal: "lịch thuế", err: "sai lầm", tool: "công cụ" };
// Những gì sẽ đổi nếu anh duyệt chiến lược (so với đang chạy)
export function strategyChanges(cur, next) {
  if (!next) return [];
  const out = [], same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (!same(cur.best_slots, next.best_slots)) out.push(`Giờ đăng: ${cur.best_slots.join(", ")} → ${next.best_slots.join(", ")}`);
  if (!same(cur.weekly_targets, next.weekly_targets)) out.push(`Chỉ tiêu tuần: ${cur.weekly_targets.fb_posts} bài, ${cur.weekly_targets.videos} video → ${next.weekly_targets.fb_posts} bài, ${next.weekly_targets.videos} video`);
  const mix = Object.keys(MIX_NAME).filter((k) => cur.pillar_mix[k] !== next.pillar_mix[k]).map((k) => `${MIX_NAME[k]} ${cur.pillar_mix[k]}→${next.pillar_mix[k]}`);
  if (mix.length) out.push(`Cơ cấu bài: ${mix.join(", ")}`);
  if (cur.agent_min_score !== next.agent_min_score) out.push(`Chỉ soạn tin từ ${cur.agent_min_score} → ${next.agent_min_score}/10 điểm`);
  if (cur.agent_max_per_scan !== next.agent_max_per_scan) out.push(`Số tin mỗi lần quét: ${cur.agent_max_per_scan} → ${next.agent_max_per_scan}`);
  if (cur.video_per_day !== next.video_per_day) out.push(next.video_per_day ? "Bật lại tìm video chính sách mỗi ngày" : "Tạm dừng tìm video chính sách");
  if (next.content_notes && cur.content_notes !== next.content_notes) out.push(`Định hướng viết: ${cut(next.content_notes, 180)}`);
  return out;
}

export async function mondayReport(env, deps, wk) {
  const last = addDays(wk, -7), w = (await getWeek(env, deps, wk)) || (await patchWeek(env, deps, wk, {}));
  const prod = await production(env, last);
  await saveKpi(env, last, prod);   // đếm lại: bài đăng tối Chủ nhật có sau lúc chốt
  const k = (await getKpi(env, last)) || {}, prev = (await kpiBefore(env, last)) || {};
  const cur = await getStrategy(env, deps.kvGet);
  const items = await getPlan(env, wk);
  const month = JSON.parse((await deps.kvGet(env, `mkt:month:${monthOf(wk)}`)) || "null");
  const fol = [["Facebook", "followers"], ["Instagram", "instagram"], ["Threads", "threads"]].filter(([, f]) => k[f] != null)
    .map(([n, f]) => `${n} ${num(k[f])}${signed(prev[f] != null ? k[f] - prev[f] : null)}`).join(" · ");
  const asks = strategyChanges(cur, w.strategy);
  const webWait = seoOn(env) ? await seoCount(env) : 0;
  const webNew = (k.web_issues || []).filter((x) => !(prev.web_issues || []).includes(x));   // điểm đã báo tuần trước thì không nhắc lại
  const hunt = huntOn(env) ? await huntReport(env) : "", cust = cskhOn(env) ? await custReport(env, addDays(wk, -7)) : "";
  const text = [
    `👔 PHÒNG MARKETING THT – Tuần ${weekLabel(wk)}`,
    ["📊 TUẦN TRƯỚC",
      `Đã đăng ${prod.posts}/${cur.weekly_targets.fb_posts} bài Facebook · ${prod.videos}/${cur.weekly_targets.videos} video`,
      fol,
      k.posts_score != null ? `Tương tác: ${num(k.posts_score)} điểm/bài${signed(prev.posts_score != null ? k.posts_score - prev.posts_score : null)}` : "",
      `Bản nháp: anh duyệt ${prod.approved}, tự đăng ${prod.auto}, huỷ ${prod.cancelled}${prod.waiting ? `, còn chờ ${prod.waiting}` : ""}`,
      `Chi phí AI ước tính: ${prod.cost.toFixed(2)} USD`,
      w.top ? `🏆 Tốt nhất: ${cut(w.top.title, 90)} (👍 ${w.top.re} · 💬 ${w.top.co} · ↗️ ${w.top.sh})` : "",
      w.what_to_change?.length ? `🔧 Cần đổi: ${w.what_to_change.slice(0, 2).map((x) => cut(x, 140)).join("; ")}` : "",
      w.note ? `ℹ️ ${w.note}` : ""].filter(Boolean).join("\n"),
    seoOn(env) && (k.web_new != null || webWait) ? [`🌐 WEBSITE`, [k.web_new != null ? `${k.web_new} bài mới tuần trước` : "", `${webWait} bài đang chờ đăng (/web)`].filter(Boolean).join(" · "), ...webNew.slice(0, 3).map((x) => `• ${cut(x, 160)}`)].join("\n") : "",
    cust,
    hunt,
    month && month.status === "draft" ? [`📅 CHỦ ĐỀ THÁNG ${month.month.split("-").reverse().join("/")} (chờ duyệt)`, cut(month.theme, 160), ...(month.weeks || []).map((x, i) => `• Tuần ${i + 1}: ${cut(x, 110)}`)].join("\n") : "",
    items.length ? `🗓 KẾ HOẠCH TUẦN NÀY${w.status === "approved" ? " (đã duyệt)" : ""}\n${planLines(items)}` : "🗓 Em chưa có kế hoạch tuần này. Anh bấm 🔁 để em lập.",
    "Thứ Hai dùng tin mới · Thứ Bảy Hỏi đáp · Chủ nhật Tổng hợp tuần",
    w.status === "draft" ? `❗ CẦN ANH QUYẾT\n${["Duyệt kế hoạch tuần", ...asks].map((x) => `• ${x}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
  return { text, extra: w.status === "approved" ? {} : planKb(deps, wk, w) };
}

// Gọi mỗi 15 phút từ runDue
export async function mondayTick(env, deps, now = Date.now()) {
  const today = isoVN(now), hm = hmVN(now);
  if (!deps.chat || dowOf(today) !== 1) return;
  const at = /^\d{2}:\d{2}$/.test(env.MARKETING_REPORT_TIME || "") ? env.MARKETING_REPORT_TIME : "07:00";
  const w = await getWeek(env, deps, today);
  if (hm >= at && !(await deps.kvGet(env, `mkt:sent:${today}`))) {
    // Tối Chủ nhật chưa chạy được → chuẩn bị ngay, lượt sau gửi. Quá 2 giờ vẫn chưa có thì gửi phần đang có.
    const late = Date.parse(`${today}T${hm}:00Z`) - Date.parse(`${today}T${at}:00Z`) >= 2 * 3600e3;
    if (!w && (await once(env, `mkt:prep:${today}`))) return env.JOBS.send({ type: "insights" });
    if (!late && !["draft", "approved", "failed"].includes(w?.status)) return;
    if (!(await once(env, `mkt:sent:${today}`))) return;
    const { text, extra } = await mondayReport(env, deps, today);
    const r = await deps.send(env, deps.chat, text, extra);
    if (r && r.ok === false) { await deps.kvDel(env, `mkt:sent:${today}`); return; }   // lượt sau gửi lại
    return hub(env, today, "report", w?.status === "draft" ? "waiting" : "done", "Đã gửi báo cáo thứ Hai", text);
  }
  if (hm >= (env.MARKETING_REMIND_TIME || "14:00") && w?.status === "draft" && (await once(env, `mkt:remind:${today}`)))
    await deps.send(env, deps.chat, "👔 Anh chưa duyệt kế hoạch tuần này. Chưa duyệt thì em chỉ đăng tin mới và chuỗi Rủi ro thuế, không dùng các ý tưởng trong kế hoạch.", planKb(deps, today, w));
}

// /kehoach
export async function showPlan(env, deps, wk) {
  const w = await getWeek(env, deps, wk), items = await getPlan(env, wk);
  if (!w || !items.length) return deps.send(env, deps.chat, "👔 Em chưa lập được kế hoạch tuần này, anh bấm 🔁 để em thử lại.", planKb(deps, wk, w || { rev: 0 }));
  const asks = w.status === "draft" ? strategyChanges(await getStrategy(env, deps.kvGet), w.strategy) : [];
  return deps.send(env, deps.chat, [`👔 Kế hoạch tuần ${weekLabel(wk)} – ${w.status === "approved" ? "đã duyệt" : "chờ anh duyệt"}`, planLines(items),
    asks.length ? `Chiến lược đề xuất đổi:\n${asks.map((x) => `• ${x}`).join("\n")}` : ""].filter(Boolean).join("\n\n"), w.status === "approved" ? {} : planKb(deps, wk, w));
}
export async function planCommand(env, deps, now = Date.now()) {
  const today = isoVN(now), wk = mondayOf(today), w = await getWeek(env, deps, wk);
  if (w?.status === "working" && now - (w.working_at || 0) < 30 * 60e3) return deps.send(env, deps.chat, "👔 Em đang lập kế hoạch, xong em gửi anh.");
  if ((await getPlan(env, wk)).length) return showPlan(env, deps, wk);
  if (!openDays(wk, today).length) return deps.send(env, deps.chat, "👔 Tuần này không còn ngày trống. Tối Chủ nhật em lập kế hoạch tuần sau và gửi anh sáng thứ Hai.");
  await deps.send(env, deps.chat, "👔 Em lập kế hoạch cho các ngày còn lại trong tuần (2–4 phút)…");
  return env.JOBS.send({ type: "mkt_plan", wk, show: true, chat: deps.chat });
}

// ================= 4) DUYỆT =================
export async function approve(env, deps, wk, withStrategy, now = Date.now()) {
  const w = await getWeek(env, deps, wk);
  if (w?.status !== "draft" || !(await once(env, `mkt:ok:${wk}`))) return null;
  await patchWeek(env, deps, wk, { status: "approved", approved_at: now });
  const items = (await getPlan(env, wk)).filter((x) => x.status === "draft"), today = isoVN(now);
  for (const x of items) {
    if (x.day && x.day <= today) x.day = "";   // duyệt muộn: ngày đã qua giờ chọn bài → chuyển dự phòng
    await setItem(env, x.id, { status: "approved", day: x.day });
  }
  await deps.poolAdd(env, items.map((x) => ({ kind: "idea", score: 7, title: x.title, data: { ...x.data, day: x.day ? dayLabel(x.day) : "Dự phòng", plan_day: x.day, plan_id: x.id } })), true);
  if (withStrategy && w.strategy) {
    await deps.kvSet(env, "growth:strategy", JSON.stringify(w.strategy));
    await deps.kvSet(env, "growth:strategy_off", "0");
  }
  if (w.learnings) await deps.kvSet(env, "growth:learnings", w.learnings);
  const mk = `mkt:month:${monthOf(wk)}`, month = JSON.parse((await deps.kvGet(env, mk)) || "null");
  if (month?.status === "draft") await deps.kvSet(env, mk, JSON.stringify({ ...month, status: "approved" }));
  await hub(env, wk, "assign", "done", `Anh duyệt ${items.length} bài${withStrategy && w.strategy ? " và chiến lược mới" : ""}`, items.map((x) => x.title).join("\n"));
  return items;
}

// Nút "mk:<tuần>:<việc>.<rev>". ui: { clearKb, editKb, askEdit }
export async function onPlanButton(env, deps, wk, arg, ui, now = Date.now()) {
  const [act, revS] = String(arg).split("."), say = (t, x) => deps.send(env, deps.chat, t, x);
  if (act === "now") return revS;   // bot.js tự soạn ngay (cần saveJob)
  const w = await getWeek(env, deps, wk);
  if (wk < mondayOf(isoVN(now))) { await ui.clearKb(); return say("👔 Kế hoạch này của tuần cũ, đã hết hạn."); }
  if (w?.status === "approved") { await ui.clearKb(); return say("👔 Kế hoạch tuần này đã duyệt rồi. Gõ /phong để xem tiến độ."); }
  if ((w?.rev || 0) !== Number(revS)) { await ui.clearKb(); return say(REV_MSG); }
  if (act === "ok" || act === "only") {
    const items = await approve(env, deps, wk, act === "ok", now);
    if (!items) return;
    await ui.clearKb();
    const main = items.filter((x) => x.day);
    return say(`👔 Đã duyệt ${items.length} bài${act === "ok" && w.strategy ? " và chiến lược mới" : ""}. ${main.length ? `Bài gần nhất: ${dayLabel(main[0].day)}.` : "Các bài nằm trong danh sách dự phòng."}\nMỗi sáng em soạn bài của ngày rồi gửi anh xem. Tiến độ: /phong`);
  }
  if (act === "ed") { await ui.askEdit(`${wk}`); return say("👔 Anh nhắn chỗ cần sửa, vd: “đổi bài 2 sang chủ đề hoá đơn”, “đảo bài 1 và 3”."); }
  if (act === "re") {
    if (!openDays(wk, isoVN(now)).length) return say("👔 Tuần này không còn ngày trống để lập kế hoạch.");
    await ui.clearKb(); await say("👔 Em lập lại kế hoạch (2–4 phút)…");
    return startRevision(env, deps, wk);
  }
  const items = await getPlan(env, wk);
  if (/^d\d+$/.test(act)) {
    const it = items.find((x) => x.pos === Number(act.slice(1)));
    if (!it) return;
    it.status = it.status === "dropped" ? "draft" : "dropped";
    await setItem(env, it.id, { status: it.status });
    return ui.editKb(cutKb(deps, wk, w, items));
  }
  if (act === "cut") return say(`👔 Bấm số để bỏ, bấm lần nữa để giữ lại:\n${items.map((x) => `${x.pos}. ${cut(x.title, 110)}`).join("\n")}`, cutKb(deps, wk, w, items));
}
function cutKb(deps, wk, w, items) {
  const b = items.map((x) => [`${x.status === "dropped" ? "🗑 Bỏ" : "✔️ Giữ"} ${x.pos}`, `mk:${wk}:d${x.pos}.${w.rev}`]), rows = [];
  for (let i = 0; i < b.length; i += 3) rows.push(b.slice(i, i + 3));
  return deps.keyboard([...rows, [["✅ Duyệt phần còn lại", `mk:${wk}:ok.${w.rev}`]]]);
}
// Tăng rev ngay khi bắt đầu → nút ở tin cũ hết tác dụng, anh không duyệt nhầm bản đang thay
export async function startRevision(env, deps, wk, instruction = "") {
  const w = await getWeek(env, deps, wk);
  if (w?.status === "approved") return deps.send(env, deps.chat, "👔 Kế hoạch tuần này đã duyệt nên em không sửa nữa. Anh có thể sửa từng bài khi em gửi bản nháp.");
  const n = await patchWeek(env, deps, wk, { status: "working", working_at: Date.now(), rev: (w?.rev || 0) + 1 });
  return env.JOBS.send({ type: "mkt_plan", wk, rev: n.rev, instruction, show: true, chat: deps.chat });
}

// ================= 5) GIAO VIỆC HẰNG NGÀY =================
// Trả về các ứng viên được phép chọn hôm nay. only != null → soạn đúng bài kế hoạch, khỏi hỏi AI.
export function todaysCandidates(pool, today, swapScore = 9) {
  const all = pool.map((x, i) => i);
  const usable = all.filter((i) => pool[i].kind !== "idea" || (pool[i].data?.plan_id && !(pool[i].data.plan_day > today)));   // ý tưởng chưa duyệt / của ngày sau: không dùng
  const due = usable.find((i) => pool[i].kind === "idea" && pool[i].data.plan_day === today);
  if (due == null) return { idxs: usable, due: null, only: null };
  const hot = usable.filter((i) => pool[i].kind === "news" && pool[i].score >= swapScore);
  return { idxs: [due, ...hot], due, only: hot.length ? null : due };
}
export async function assignItem(env, planId, jobId) {
  const x = await getPlanItem(env, planId);
  if (!x) return;
  await setItem(env, planId, { status: "assigned", job_id: jobId });
  await hub(env, x.week, "assign", "done", `Giao Biên tập soạn: ${x.title}`);
}
export async function postponeItem(env, planId, by) {
  const x = await getPlanItem(env, planId);
  if (!x) return;
  await setItem(env, planId, { day: "", note: `Nhường ngày ${dm(x.day)} cho: ${cut(by, 90)}` });
  await hub(env, x.week, "assign", "info", `Đổi bài ${dayLabel(x.day)}: nhường tin nóng hơn`, `${x.title}\n→ ${by}`);
}

// /phong
export async function roomText(env, deps, now = Date.now()) {
  const wk = mondayOf(isoVN(now)), w = await getWeek(env, deps, wk);
  const [board, p, st] = [await planBoard(env, wk), await production(env, wk), await getStrategy(env, deps.kvGet)];
  const month = JSON.parse((await deps.kvGet(env, `mkt:month:${monthOf(wk)}`)) || "null");
  const lines = board.map((x) => `${x.pos}. ${x.day ? dayLabel(x.day) : "Dự phòng"} · ${cut(x.title, 80)}\n   ${x.state}${x.owner !== "—" ? ` · ${x.owner}` : ""}${x.note ? `\n   ↪️ ${x.note}` : ""}`);
  const text = [
    `👔 Phòng Marketing – tuần ${weekLabel(wk)}`,
    `Đã đăng ${p.posts}/${st.weekly_targets.fb_posts} bài · ${p.videos}/${st.weekly_targets.videos} video · chờ anh duyệt ${p.waiting} · AI ${p.cost.toFixed(2)} USD`,
    seoOn(env) ? `🌐 Website: ${await seoCount(env)} bài chờ đăng (/web)` : "",
    cskhOn(env) ? `🙋 Khách tiềm năng: ${await custCount(env)} khách chờ anh duyệt trả lời (/khach)` : "",
    huntOn(env) ? `🏗 Săn dự án: ${await leadCount(env)} chủ đầu tư đang chờ anh xem (/duan)` : "",
    month?.status === "approved" ? `📅 Chủ đề tháng: ${cut(month.theme, 160)}` : "",
    lines.length ? lines.join("\n") : "Tuần này chưa có kế hoạch. Gõ /kehoach để em lập.",
  ].filter(Boolean).join("\n\n");
  if (w?.status === "draft") return { text, extra: planKb(deps, wk, w) };
  const free = board.filter((x) => x.status === "approved" && !x.job_id).map((x) => [`✍️ Soạn ngay ${x.pos}`, `mk:${wk}:now.${x.pos}`]), rows = [];
  for (let i = 0; i < free.length; i += 2) rows.push(free.slice(i, i + 2));
  return { text, extra: rows.length ? deps.keyboard(rows) : {} };
}
