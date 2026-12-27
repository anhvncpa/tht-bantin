// Kho dữ liệu của Phòng Marketing: KPI theo tuần, kế hoạch bài, sơ đồ vai trò cho Agent Hub.
// Chỉ đọc/ghi D1, không gọi AI, không nhắn Telegram.

const VN = 7 * 3600e3, DAY = 86400e3;
export const DOW = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
// Quy tắc nghề kiểm toán – dùng chung cho lập kế hoạch (marketing.js) và Kiểm duyệt (council.js)
export const PROF_RULES = "Quy tắc nghề bắt buộc: không cam kết hay bảo đảm kết quả (kể cả kết quả kiểm toán, thanh tra, hoàn thuế); không hứa giảm hoặc né thuế; không chê hay so sánh với công ty khác; không dùng nỗi sợ quá mức để câu khách; không tiết lộ thông tin khách hàng.";
export const marketingOn = (env) => env.MARKETING_ENABLED !== "0";
export const cskhOn = (env) => env.CSKH_ENABLED !== "0";
export const huntOn = (env) => env.HUNT_ENABLED !== "0";
export const seoOn = (env) => env.SEO_ENABLED !== "0";

// ---------- ngày giờ Việt Nam (chuỗi YYYY-MM-DD) ----------
export const isoVN = (ms = Date.now()) => new Date(ms + VN).toISOString().slice(0, 10);
export const hmVN = (ms = Date.now()) => new Date(ms + VN).toISOString().slice(11, 16);
export const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const dowOf = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();          // 0 = Chủ nhật
export const mondayOf = (iso) => addDays(iso, -((dowOf(iso) + 6) % 7));
export const targetWeek = (iso) => (dowOf(iso) === 0 ? addDays(iso, 1) : mondayOf(iso));   // Chủ nhật → tuần sắp tới
export const dm = (iso) => iso.split("-").reverse().slice(0, 2).join("/");
export const dmy = (iso) => iso.split("-").reverse().join("/");
export const dayLabel = (iso) => `${DOW[dowOf(iso)]} ${dm(iso)}`;
export const monthOf = (wk) => addDays(wk, 3).slice(0, 7);                         // tuần thuộc tháng chứa ngày thứ Năm
const startMs = (iso) => Date.parse(`${iso}T00:00:00Z`) - VN;                      // 00:00 giờ VN

// ---------- bảng ----------
const ready = new WeakSet();
export async function ensureMkt(env) {
  if (ready.has(env.DB)) return;
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS mkt_kpi (week TEXT PRIMARY KEY, data TEXT, updated_at TEXT)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS mkt_plan (id TEXT PRIMARY KEY, week TEXT, pos INTEGER, day TEXT, pillar TEXT, title TEXT, data TEXT, status TEXT, job_id TEXT, note TEXT, updated_at TEXT)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS mkt_plan_week ON mkt_plan (week, pos)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS hunt_plan (plan_no TEXT PRIMARY KEY, plan_id TEXT, version TEXT, investor_code TEXT, investor TEXT, prov TEXT, project TEXT, invest REAL, decision TEXT, public_date TEXT, fee REAL, quarter INTEGER, state TEXT, tries INTEGER, updated_at TEXT)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS hunt_plan_state ON hunt_plan (state, quarter)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS hunt_plan_inv ON hunt_plan (investor_code)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS hunt_lead (investor_code TEXT PRIMARY KEY, investor TEXT, prov TEXT, status TEXT, data TEXT, created_at TEXT, updated_at TEXT)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS cskh_customer (id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT, ref TEXT UNIQUE, name TEXT, phone TEXT, email TEXT, question TEXT, need TEXT, hot INTEGER DEFAULT 0, status TEXT, data TEXT, follow_at TEXT, replied_at TEXT, created_at TEXT, updated_at TEXT)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS cskh_customer_status ON cskh_customer (status, created_at)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS mkt_seo (job_id TEXT PRIMARY KEY, title TEXT, slug TEXT, data TEXT, status TEXT, url TEXT, created_at TEXT, updated_at TEXT)"),
  ]);
  ready.add(env.DB);
}

// ---------- KPI ----------
export async function saveKpi(env, week, patch) {
  await ensureMkt(env);
  const old = (await getKpi(env, week)) || {};
  await env.DB.prepare("INSERT INTO mkt_kpi (week, data, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(week) DO UPDATE SET data=?2, updated_at=?3")
    .bind(week, JSON.stringify({ ...old, ...patch }), new Date().toISOString()).run();
}
export async function getKpi(env, week) {
  await ensureMkt(env);
  const r = await env.DB.prepare("SELECT data FROM mkt_kpi WHERE week = ?").bind(week).first();
  return r ? JSON.parse(r.data) : null;
}
// Mốc so sánh = tuần đã chốt gần nhất TRƯỚC tuần đang xem → xem bao nhiêu lần cũng không lệch
export async function kpiBefore(env, week) {
  await ensureMkt(env);
  const rows = (await env.DB.prepare("SELECT data FROM mkt_kpi WHERE week < ? ORDER BY week DESC LIMIT 8").bind(week).all()).results || [];
  return rows.map((r) => JSON.parse(r.data)).find((d) => d.followers != null) || null;
}

// Sản lượng thật của tuần: đếm bài ĐÃ ĐĂNG (không phải bài đã chọn soạn)
export async function production(env, week) {
  const from = startMs(week), to = from + 7 * DAY, iso = (ms) => new Date(ms).toISOString();
  // Bài soạn tuần trước vẫn có thể đăng tuần này → lấy dư 14 ngày rồi lọc theo thời điểm đăng
  const rows = (await env.DB.prepare("SELECT j.id, j.status, j.created_at, j.updated_at, k.v AS meta FROM jobs j LEFT JOIN kv k ON k.k = 'meta:' || j.id WHERE j.created_at >= ? AND j.created_at < ?")
    .bind(iso(from - 14 * DAY), iso(to)).all()).results || [];
  const inWeek = (ms) => ms >= from && ms < to;
  const out = { posts: 0, videos: 0, approved: 0, auto: 0, cancelled: 0, waiting: 0, cost: 0 };
  for (const j of rows) {
    const m = JSON.parse(j.meta || "{}");
    if (m.published && inWeek(m.published_at || Date.parse(j.updated_at))) out.posts++;
    if (m.video_at && inWeek(m.video_at)) out.videos++;
    if (!inWeek(Date.parse(j.created_at))) continue;
    if (j.status === "cancelled") out.cancelled++;
    else if (j.status === "published" || j.status === "scheduled") m.auto_published ? out.auto++ : out.approved++;
    else if (j.status === "review") out.waiting++;
  }
  try {   // bảng Hub có thể chưa được tạo
    out.cost = (await env.DB.prepare("SELECT SUM(cost) c FROM hub_events WHERE ts >= ? AND ts < ?").bind(iso(from), iso(to)).first())?.c || 0;
  } catch (_) {}
  return out;
}

// ---------- kế hoạch bài ----------
// status: draft (chờ duyệt) · approved (đã duyệt, chờ đến ngày) · assigned (đã giao soạn, xem trạng thái ở bảng jobs) · dropped (anh bỏ)
const rowOut = (r) => ({ ...r, data: JSON.parse(r.data || "{}") });
export async function getPlan(env, week) {
  await ensureMkt(env);
  return ((await env.DB.prepare("SELECT * FROM mkt_plan WHERE week = ? ORDER BY pos").bind(week).all()).results || []).map(rowOut);
}
export async function getPlanItem(env, id) {
  await ensureMkt(env);
  const r = await env.DB.prepare("SELECT * FROM mkt_plan WHERE id = ?").bind(id).first();
  return r ? rowOut(r) : null;
}
// Thay toàn bộ bản nháp của tuần (chỉ xoá dòng nháp; bài đã duyệt/đã giao không bị đụng tới)
export async function replaceDraft(env, week, items) {
  await ensureMkt(env);
  const ts = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM mkt_plan WHERE week = ? AND status IN ('draft','dropped')").bind(week),
    ...items.map((it, i) => env.DB.prepare("INSERT INTO mkt_plan (id, week, pos, day, pillar, title, data, status, job_id, note, updated_at) VALUES (?,?,?,?,?,?,?,'draft',NULL,'',?)")
      .bind(`${week}-${crypto.randomUUID().slice(0, 6)}`, week, i + 1, it.plan_day || "", it.pillar, it.headline, JSON.stringify(it), ts)),
  ]);
}
export async function setItem(env, id, fields) {
  await ensureMkt(env);
  const cols = ["day", "status", "job_id", "note"].filter((c) => c in fields);
  await env.DB.prepare(`UPDATE mkt_plan SET ${cols.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE id = ?`)
    .bind(...cols.map((c) => fields[c]), new Date().toISOString(), id).run();
}

// ---------- bài cho website ----------
// status: writing · ready (chờ đăng) · published · skipped · failed
export const SEO_STUCK = 15 * 60e3;   // viết quá 15 phút = lượt trước đứt giữa chừng, cho làm lại
const seoOut = (r) => r && { ...r, data: JSON.parse(r.data || "{}") };
export async function seoCreate(env, jobId, title) {   // false = bài này đã có
  await ensureMkt(env);
  const ts = new Date().toISOString();
  return Boolean((await env.DB.prepare("INSERT INTO mkt_seo (job_id, title, slug, data, status, url, created_at, updated_at) VALUES (?,?,'','{}','writing','',?,?) ON CONFLICT(job_id) DO UPDATE SET status = 'writing' WHERE mkt_seo.status = 'failed' OR (mkt_seo.status = 'writing' AND mkt_seo.updated_at < ?)").bind(jobId, title, ts, ts, new Date(Date.now() - SEO_STUCK).toISOString()).run()).meta?.changes);
}
export async function seoGet(env, id) {
  await ensureMkt(env);
  return seoOut(await env.DB.prepare("SELECT * FROM mkt_seo WHERE job_id = ?").bind(id).first());
}
export async function seoSave(env, id, f) {
  await ensureMkt(env);
  const cols = ["title", "slug", "status", "url", "data"].filter((c) => c in f);
  await env.DB.prepare(`UPDATE mkt_seo SET ${cols.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE job_id = ?`)
    .bind(...cols.map((c) => (c === "data" ? JSON.stringify(f.data) : f[c])), new Date().toISOString(), id).run();
}
export async function seoList(env, status = "") {
  await ensureMkt(env);
  const q = "SELECT job_id, title, slug, status, url, created_at, updated_at FROM mkt_seo";
  return (await (status ? env.DB.prepare(`${q} WHERE status = ? ORDER BY created_at DESC LIMIT 100`).bind(status) : env.DB.prepare(`${q} ORDER BY created_at DESC LIMIT 100`)).all()).results || [];
}
export async function seoCount(env) {
  await ensureMkt(env);
  return (await env.DB.prepare("SELECT COUNT(*) n FROM mkt_seo WHERE status = 'ready'").first())?.n || 0;
}

// ---------- săn dự án: mỗi chủ đầu tư 1 dòng ----------
// status: new · drafted (đã soạn thư, chờ anh gửi) · sent · skipped · closed (đã có nhà thầu / qua quý)
const leadOut = (r) => r && { ...r, data: JSON.parse(r.data || "{}") };
export async function leadList(env) {
  await ensureMkt(env);
  return ((await env.DB.prepare("SELECT * FROM hunt_lead ORDER BY updated_at DESC LIMIT 300").all()).results || []).map(leadOut);
}
export async function leadGet(env, code) {
  await ensureMkt(env);
  return leadOut(await env.DB.prepare("SELECT * FROM hunt_lead WHERE investor_code = ?").bind(code).first());
}
export async function leadSave(env, x) {
  await ensureMkt(env);
  const ts = new Date().toISOString();
  await env.DB.prepare("INSERT INTO hunt_lead (investor_code, investor, prov, status, data, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?6) ON CONFLICT(investor_code) DO UPDATE SET investor=?2, prov=?3, status=?4, data=?5, updated_at=?6")
    .bind(x.investor_code, x.investor, x.prov, x.status, JSON.stringify(x.data), ts).run();
}
export async function leadCount(env) {
  await ensureMkt(env);
  return (await env.DB.prepare("SELECT COUNT(*) n FROM hunt_lead WHERE status IN ('new','drafted')").first())?.n || 0;
}

// ---------- khách tiềm năng ----------
// status: new · drafted (chờ duyệt) · sending · replied (đang theo dõi) · won · lost · skipped
const CUST_COLS = ["need", "hot", "status", "data", "follow_at", "replied_at"];
export async function custAdd(env, x) {   // null = bình luận này đã ghi nhận
  await ensureMkt(env);
  const ts = new Date().toISOString();
  const r = await env.DB.prepare("INSERT INTO cskh_customer (source, ref, name, phone, email, question, status, data, follow_at, replied_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(ref) DO NOTHING RETURNING id")
    .bind(x.source, x.ref, x.name, x.phone, x.email, x.question, x.status, JSON.stringify(x.data), x.follow_at, x.status === "replied" ? ts : null, ts, ts).first();
  return r?.id || null;
}
export async function custGet(env, id) {
  await ensureMkt(env);
  return leadOut(await env.DB.prepare("SELECT * FROM cskh_customer WHERE id = ?").bind(id).first());
}
export async function custSet(env, id, f) {
  const k = Object.keys(f).filter((c) => CUST_COLS.includes(c));
  await env.DB.prepare(`UPDATE cskh_customer SET ${k.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE id = ?`).bind(...k.map((c) => (c === "data" ? JSON.stringify(f[c]) : f[c])), new Date().toISOString(), id).run();
}
export const custClaim = async (env, id) => Boolean((await env.DB.prepare("UPDATE cskh_customer SET status = 'sending', updated_at = ? WHERE id = ? AND status = 'drafted'").bind(new Date().toISOString(), id).run()).meta?.changes);
export async function custList(env, open = false) {
  await ensureMkt(env);
  return ((await env.DB.prepare(`SELECT * FROM cskh_customer ${open ? "WHERE status IN ('new','drafted','sending','replied')" : ""} ORDER BY CASE status WHEN 'drafted' THEN 0 WHEN 'new' THEN 0 WHEN 'sending' THEN 0 WHEN 'replied' THEN 1 ELSE 2 END, hot DESC, id DESC LIMIT 200`).all()).results || []).map(leadOut);
}
export async function custWeek(env, week) {   // week = thứ Hai (giờ VN)
  await ensureMkt(env);
  const a = new Date(Date.parse(`${week}T00:00:00Z`) - VN).toISOString(), b = new Date(Date.parse(`${week}T00:00:00Z`) - VN + 7 * DAY).toISOString();
  const r = await env.DB.prepare("SELECT SUM(created_at >= ?1 AND created_at < ?2) asked, SUM(replied_at >= ?1 AND replied_at < ?2) replied, SUM(status = 'won' AND updated_at >= ?1 AND updated_at < ?2) won FROM cskh_customer WHERE status <> 'skipped'").bind(a, b).first();
  return { asked: r?.asked || 0, replied: r?.replied || 0, won: r?.won || 0 };
}
export async function custCount(env) {
  await ensureMkt(env);
  return (await env.DB.prepare("SELECT COUNT(*) n FROM cskh_customer WHERE status IN ('new','drafted','sending')").first())?.n || 0;
}

const JOB_STATE = {
  working: ["✍️ Đang soạn", "Biên tập"], collecting: ["✍️ Đang soạn", "Biên tập"], review: ["⏳ Chờ anh duyệt", "Anh"],
  scheduled: ["⏰ Đã hẹn giờ đăng", "Phát hành"], published: ["✅ Đã đăng", "Phát hành"], cancelled: ["❌ Đã huỷ", "—"],
};
// Trạng thái luôn đọc từ bài thật nên không bị lệch khi anh bấm nút ở bài
export async function planBoard(env, week) {
  const items = await getPlan(env, week);
  const ids = items.map((x) => x.job_id).filter(Boolean);
  const jobs = {};
  if (ids.length) for (const j of (await env.DB.prepare(`SELECT id, status FROM jobs WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all()).results || []) jobs[j.id] = j.status;
  return items.map((x) => {
    const [state, owner] = x.job_id ? JOB_STATE[jobs[x.job_id]] || ["✍️ Đang soạn", "Biên tập"]
      : { draft: ["📝 Chờ anh duyệt kế hoạch", "Anh"], approved: ["🗓 Chờ đến ngày", "Trưởng phòng"], dropped: ["🗑 Đã bỏ", "—"] }[x.status] || [x.status, "—"];
    return { ...x, state, owner };
  });
}

// ---------- Phòng Marketing trên Agent Hub ----------
// Xếp các bước mà bot đang ghi nhật ký vào đúng vai (không phải sửa từng agent cũ)
export const ROLES = [
  { id: "head", icon: "👔", name: "Trưởng phòng Marketing", job: "Kế hoạch tuần, lịch tháng, giao việc, báo cáo thứ Hai", steps: ["truongphong:*"] },
  { id: "scout", icon: "🔎", name: "Trinh sát pháp luật", job: "Dò văn bản mới và video chính sách", steps: ["bantin:scout"] },
  { id: "editor", icon: "✍️", name: "Biên tập", job: "Chọn bài, soạn nháp, biên tập", steps: ["bantin:pick", "bantin:draft", "bantin:editor"] },
  { id: "council", icon: "⚖️", name: "Kiểm duyệt", job: "Soát pháp lý, câu chữ, quy tắc nghề", steps: ["bantin:council"] },
  { id: "design", icon: "🎨", name: "Thiết kế", job: "Dựng và soát poster", steps: ["bantin:render"] },
  { id: "video", icon: "🎬", name: "Video", job: "TikTok, YouTube Shorts, Reels", steps: ["bantin:video"] },
  { id: "publish", icon: "📣", name: "Phát hành", job: "Chờ anh duyệt, đăng các kênh", steps: ["bantin:review", "bantin:publish"] },
  { id: "analytics", icon: "📊", name: "Phân tích số liệu", job: "Tự đánh giá tuần, nghiên cứu xu hướng", steps: ["bantin:weekly", "bantin:trend"] },
  { id: "fixer", icon: "🩺", name: "Sửa lỗi", job: "Kiểm tra sau đăng, tự sửa lỗi hệ thống", steps: ["bantin:audit", "doctor:*"] },
  { id: "seo", icon: "🌐", name: "Website & SEO", job: "Viết bài chuẩn SEO từ bản tin, soát website", steps: ["website:*"] },
  { id: "leads", icon: "🙋", name: "Khách tiềm năng & CSKH", job: "Soạn nháp trả lời khách chờ duyệt, nhắc hỏi thăm", steps: ["cskh:*"] },
  { id: "projects", icon: "🏗", name: "Săn dự án", job: "Tìm chủ đầu tư sắp quyết toán, soạn thư chào chờ duyệt", steps: ["sanduan:*"] },
];
export async function roomData(env, now = Date.now()) {
  await ensureMkt(env);
  const since = new Date(now - 7 * DAY).toISOString();
  const [last, count] = await Promise.all([
    env.DB.prepare("SELECT agent_id, step, status, title, run_id, ts FROM hub_events WHERE id IN (SELECT MAX(id) FROM hub_events WHERE ts >= ? AND status <> 'ai' GROUP BY agent_id, step)").bind(since).all(),
    env.DB.prepare("SELECT agent_id, step, SUM(status <> 'ai') n, SUM(status = 'error') err, SUM(cost) cost FROM hub_events WHERE ts >= ? GROUP BY agent_id, step").bind(since).all(),
  ]);
  const hit = (role, r) => role.steps.includes(`${r.agent_id}:${r.step}`) || role.steps.includes(`${r.agent_id}:*`);
  const roles = ROLES.map(({ steps, ...role }) => {
    const mine = { steps };
    const l = (last.results || []).filter((r) => hit(mine, r)).sort((a, b) => b.ts.localeCompare(a.ts))[0] || null;
    const c = (count.results || []).filter((r) => hit(mine, r));
    const sum = (k) => c.reduce((a, r) => a + (r[k] || 0), 0);
    return { ...role, off: role.off || (role.id === "seo" && !seoOn(env)) || (role.id === "projects" && !huntOn(env)) || (role.id === "leads" && !cskhOn(env)), last: l, events: sum("n"), errors: sum("err"), cost: sum("cost") };
  });
  const week = mondayOf(isoVN(now));
  const plan = (await planBoard(env, week)).map(({ pos, day, title, state, owner, note, job_id }) => ({ pos, day: day ? dayLabel(day) : "Dự phòng", title, state, owner, note, job_id }));
  return { week: `${dm(week)}–${dmy(addDays(week, 6))}`, roles, plan, kpi: { ...(await production(env, week)), web_waiting: await seoCount(env), leads: await leadCount(env), customers: await custCount(env) } };
}
