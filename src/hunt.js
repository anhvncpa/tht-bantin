// 🏗 SĂN DỰ ÁN
//   Mỗi sáng đọc kế hoạch lựa chọn nhà thầu (KHLCNT) công khai trên muasamcong.mof.gov.vn, lọc gói KIỂM TOÁN QUYẾT TOÁN
//   sắp đến quý tổ chức mà chưa có nhà thầu, gom theo chủ đầu tư → danh sách để anh chọn (/duan).
//   Thư chào dựng từ mẫu cố định + số liệu công bố (không dùng AI). Bot KHÔNG gửi thư cho chủ đầu tư.
//   Chỉ đọc dữ liệu công khai: không đăng nhập, không vượt captcha, gọi giãn nhịp. Tắt: HUNT_ENABLED = "0".
import { hubEvent } from "./hub.js";
import { buildDocx } from "./docx.js";
import { sendDocument } from "./telegram.js";
import { LETTER_CLOSING } from "./contact.js";
import { huntOn, isoVN, addDays, ensureMkt, leadList, leadGet, leadSave } from "./mkt_store.js";

const BASE = "https://muasamcong.mof.gov.vn", API = `${BASE}/o/egp-portal-contractor-selection-v2/services/`;
const PLAN = "es-plan-project-p", RESULT = "es-notify-contractor";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const PROV = { "01": "Hà Nội", 40: "Nghệ An", 42: "Hà Tĩnh", 44: "Quảng Trị", 46: "Huế", 48: "Đà Nẵng", 51: "Quảng Ngãi", 52: "Gia Lai", 56: "Khánh Hoà", 66: "Đắk Lắk", 68: "Lâm Đồng", 75: "Đồng Nai", 79: "TP. Hồ Chí Minh", 80: "Tây Ninh" };
const cfg = (env) => ({
  provs: String(env.HUNT_PROVINCES || "48,51,52").split(",").map((s) => s.trim()).filter(Boolean),
  minInvest: Number(env.HUNT_MIN_INVEST || 2e9), back: Number(env.HUNT_BACK_DAYS || 180), dayMax: Number(env.HUNT_DAY_MAX || 400),
  keep: Number(env.HUNT_KEEP || 8), gap: Number(env.HUNT_GAP_MS || 450), code: env.HUNT_THT_CODE || "vn0313954861",
});
const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : null);
const plain = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
const cut = (s, n) => { s = clean(s); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const escH = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const vnd = (n) => `${Math.round(n).toLocaleString("vi-VN")} đ`;
export const million = (n) => `${(n / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} triệu`;

// Gói kiểm toán quyết toán; loại kiểm toán báo cáo tài chính, năng lượng… (không phải dự án sắp quyết toán)
export const isAudit = (s) => { const t = plain(s); return t.includes("kiem toan") && !/bao cao tai chinh|nang luong|kiem toan nha nuoc|kiem toan noi bo|nang luc kiem toan/.test(t); };

// ---------- quý ----------  (số thứ tự quý = năm × 4 + quý − 1)
const ROMAN = ["I", "II", "III", "IV"];
export const quarterNow = (iso = isoVN()) => Number(iso.slice(0, 4)) * 4 + Math.floor((Number(iso.slice(5, 7)) - 1) / 3);
export const quarterText = (q) => `Quý ${ROMAN[q % 4]}/${Math.floor(q / 4)}`;
export function quarterOf(b) {
  const y = Number(b.bidStartYear), m = Number(b.bidStartMonth), i = ROMAN.indexOf(String(b.bidStartQuarter || "").trim());
  if (!y) return null;
  if (b.bidStartUnit === "Q" || !m) return i < 0 ? null : y * 4 + i;
  return y * 4 + Math.floor((m - 1) / 3);
}

// ---------- gọi muasamcong ----------
async function post(env, path, body) {
  let why = "";
  for (let i = 0; i < 3; i++) {
    if (i) await sleep(cfg(env).gap * 6 * i);
    try {
      const r = await fetch(`${API}${path}?token=`, { method: "POST", signal: AbortSignal.timeout(20000), body: JSON.stringify(body),
        headers: { "content-type": "application/json", accept: "application/json", origin: BASE, referer: `${BASE}/web/guest/contractor-selection?render=index`, "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36" } });
      const j = JSON.parse(await r.text());
      if (r.ok && j && typeof j === "object") return j;     // trang trả về 1 con số khi hạn chế truy cập
      why = `HTTP ${r.status}`;
    } catch (e) { why = e.name === "SyntaxError" ? "trang trả về nội dung lạ" : e.message; }
  }
  throw new Error(`muasamcong chưa đọc được (${why})`);
}
const inF = (fieldName, fieldValues) => ({ fieldName, searchType: "in", fieldValues });
async function search(env, type, { kw = "", fields = ["bidName"], match = "exact", filters = [], page = 0 }) {
  const j = await post(env, "smart/search", [{ pageSize: 50, pageNumber: page, query: [{ index: "es-contractor-selection", keyWord: kw, matchType: kw ? match : "all-0", matchFields: fields, filters: [inF("type", [type]), ...filters] }] }]);
  if (!Array.isArray(j.page?.content)) throw new Error("muasamcong chưa đọc được (thiếu danh sách)");
  return { rows: j.page.content, last: j.page.last ?? j.page.content.length < 50, total: j.page.totalElements || 0 };
}
export const planLink = (p) => `${BASE}/web/guest/contractor-selection?` + Object.entries({ p_p_id: "egpportalcontractorselectionv2_WAR_egpportalcontractorselectionv2", p_p_lifecycle: 0, p_p_state: "normal", p_p_mode: "view",
  _egpportalcontractorselectionv2_WAR_egpportalcontractorselectionv2_render: "detail-v2", type: PLAN, stepCode: "plan-step-1", id: p.plan_id, planNo: p.plan_no, planVersion: p.version || "00" }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

const hub = (env, step, status, title, detail) => hubEvent(env, { agent: "sanduan", run: `hunt-${isoVN()}`, runTitle: `Săn dự án ngày ${isoVN().split("-").reverse().join("/")}`, step, status, title, detail });
const wins = async (env, deps) => JSON.parse((await deps.kvGet(env, "hunt:wins")) || "null");

// ---------- 1) quét danh sách kế hoạch mới ----------
async function scan(env, deps, t) {
  const c = cfg(env), today = isoVN(), i = t.i || 0, prov = c.provs[i];
  if (!prov) return env.JOBS.send({ type: "hunt", step: "detail" });
  const from = t.from || (await deps.kvGet(env, `hunt:cur:${prov}`)) || addDays(today, -c.back), to = t.to || today;
  const known = (await wins(env, deps))?.byInvestor || {}, ts = new Date().toISOString();
  let page = t.page || 0, last = false, n = 0;
  for (let k = 0; k < 8 && !last; k++, page++) {
    const r = await search(env, PLAN, { kw: "kiểm toán", page, filters: [inF("locations.provCode", [prov]), { fieldName: "publicDate", searchType: "range", from: `${from}T00:00:00.000Z`, to: `${to}T23:59:59.000Z` }] });
    const keep = r.rows.filter((x) => x.planNo && x.id && (x.investorCode || x.procuringEntityCode) && x.haveBidNotNotify && (x.bidName || []).some(isAudit)
      && ((x.investTotal || 0) >= c.minInvest || known[x.investorCode || x.procuringEntityCode]));   // khách cũ thì lấy cả dự án nhỏ
    if (keep.length) await env.DB.batch(keep.map((x) => env.DB.prepare(`INSERT INTO hunt_plan (plan_no, plan_id, version, investor_code, investor, prov, project, invest, decision, public_date, state, tries, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,'new',0,?)
      ON CONFLICT(plan_no) DO UPDATE SET plan_id=excluded.plan_id, version=excluded.version, project=excluded.project, invest=excluded.invest, decision=excluded.decision, public_date=excluded.public_date, state='new', tries=0, updated_at=excluded.updated_at WHERE excluded.version > hunt_plan.version`)
      .bind(x.planNo, x.id, x.planVersion || "00", x.investorCode || x.procuringEntityCode, clean(x.investorName || x.procuringEntityName), prov, clean(x.pname || x.name), x.investTotal || 0, (x.decisionDate || "").slice(0, 10), (x.publicDate || "").slice(0, 10), ts)));
    n += keep.length; last = r.last || !r.rows.length || page >= 199;
    if (!last) await sleep(c.gap);
  }
  if (!last) return env.JOBS.send({ type: "hunt", step: "scan", i, from, to, page });
  await deps.kvSet(env, `hunt:cur:${prov}`, addDays(to, -2));   // chồng 2 ngày, phòng kế hoạch đăng muộn
  await hub(env, "scan", "done", `${PROV[prov] || prov}: thêm ${n} kế hoạch có gói kiểm toán`);
  return env.JOBS.send({ type: "hunt", step: "scan", i: i + 1 });
}

// ---------- 2) đọc chi tiết: phí + quý (giá ở danh sách không khớp thứ tự gói nên không dùng) ----------
export function auditOf(detail) {
  const all = detail?.bidpPlanDetailToProjectList || [], packs = all.filter((b) => isAudit(b.bidName) || (/kiem toan/.test(plain(b.generalTasks)) && isAudit(`${b.bidName} ${b.generalTasks}`)));
  const open = packs.filter((b) => !b.linkNotifyInfo && !b.notifyNo);
  const qs = open.map(quarterOf).filter((q) => q != null);
  return { packs: packs.length, open: open.length, fee: open.reduce((a, b) => a + (Number(b.bidPrice) || 0), 0), quarter: qs.length ? Math.min(...qs) : null };
}
async function detail(env, deps) {
  const c = cfg(env), dayK = `hunt:n:${isoVN()}`, used = Number((await deps.kvGet(env, dayK)) || 0);
  const rows = used >= c.dayMax ? [] : (await env.DB.prepare("SELECT * FROM hunt_plan WHERE state = 'new' AND tries < 4 ORDER BY public_date DESC LIMIT 30").all()).results || [];
  let bad = 0, done = 0;
  for (const p of rows) {
    try {
      const d = await post(env, "expose/lcnt/bid-po-bidp-plan-project-view/get-by-id", { id: p.plan_id }), a = auditOf(d);
      const state = !a.packs ? "none" : !a.open ? "closed" : a.quarter == null || !a.fee ? "unclear" : "open";
      await env.DB.prepare("UPDATE hunt_plan SET state=?, fee=?, quarter=?, updated_at=? WHERE plan_no=?").bind(state, a.fee, a.quarter, new Date().toISOString(), p.plan_no).run();
      bad = 0; done++;
    } catch (e) {
      await env.DB.prepare("UPDATE hunt_plan SET tries = tries + 1 WHERE plan_no = ?").bind(p.plan_no).run();
      if (++bad >= 3) { await hub(env, "scan", "info", "muasamcong đang hạn chế truy cập, sáng mai em đọc tiếp", e.message); break; }
    }
    await sleep(c.gap);
  }
  await deps.kvSet(env, dayK, String(used + done));
  if (rows.length === 30 && bad < 3) return env.JOBS.send({ type: "hunt", step: "detail" }, { delaySeconds: 5 });
  return env.JOBS.send({ type: "hunt", step: "pick" });
}

// ---------- 3) chọn chủ đầu tư ----------
async function loadWins(env, deps) {
  const c = cfg(env), byInvestor = {}; let audits = 0, page = 0, last = false;
  while (!last && page < 10) {
    const r = await search(env, RESULT, { page, filters: [inF("winningCode", [c.code])] });
    for (const x of r.rows) if ((x.bidName || []).some((b) => plain(b).includes("kiem toan"))) { audits++; if (x.investorCode) byInvestor[x.investorCode] = (byInvestor[x.investorCode] || 0) + 1; }
    last = r.last || !r.rows.length; page++; if (!last) await sleep(c.gap);
  }
  const w = { audits, byInvestor, at: isoVN() };
  await deps.kvSet(env, "hunt:wins", JSON.stringify(w));
  return w;
}
// Gói kiểm toán đã có kết quả/đang mời thầu của 1 chủ đầu tư → bỏ khỏi danh sách
async function dropAwarded(env, code) {
  const taken = new Set(); let page = 0, last = false;
  while (!last && page < 6) {
    const r = await search(env, RESULT, { kw: "kiểm toán", page, filters: [inF("investorCode", [code])] });
    for (const x of r.rows) if (x.planNo) taken.add(x.planNo);
    last = r.last || !r.rows.length; page++; if (!last) await sleep(cfg(env).gap);
  }
  const rows = (await env.DB.prepare("SELECT plan_no FROM hunt_plan WHERE investor_code = ? AND state = 'open'").bind(code).all()).results || [];
  for (const p of rows) if (taken.has(p.plan_no)) await env.DB.prepare("UPDATE hunt_plan SET state = 'closed' WHERE plan_no = ?").bind(p.plan_no).run();
}
const openPlans = async (env, code, q) => (await env.DB.prepare("SELECT * FROM hunt_plan WHERE investor_code = ? AND state = 'open' AND quarter BETWEEN ? AND ? ORDER BY quarter, fee DESC").bind(code, q - 1, q + 1).all()).results || [];
const leadData = (plans, past) => ({ past, fee: plans.reduce((a, p) => a + p.fee, 0), quarter: plans[0].quarter,
  plans: plans.map((p) => ({ plan_no: p.plan_no, plan_id: p.plan_id, version: p.version, project: p.project, invest: p.invest, fee: p.fee, quarter: p.quarter })) });

async function pick(env, deps) {
  const c = cfg(env), q = quarterNow();
  let w = await wins(env, deps);
  try { w = await loadWins(env, deps); } catch (e) { console.log("hunt wins", e.message); }
  for (const x of (await leadList(env)).filter((l) => l.status === "new")) {   // nơi đang chờ: có thể vừa chọn xong nhà thầu hoặc đã qua quý
    try { await dropAwarded(env, x.investor_code); } catch { continue; }
    const plans = await openPlans(env, x.investor_code, q);
    await leadSave(env, plans.length ? { ...x, data: leadData(plans, w?.byInvestor?.[x.investor_code] || 0) } : { ...x, status: "closed" });
    await sleep(c.gap);
  }
  const all = await leadList(env), cutoff = new Date(Date.now() - 90 * 86400e3).toISOString();
  const busy = new Set(all.filter((x) => ["new", "drafted"].includes(x.status) || (["sent", "skipped"].includes(x.status) && x.updated_at > cutoff)).map((x) => x.investor_code));   // vừa gửi/bỏ trong 90 ngày thì không nhắc lại
  let need = c.keep - all.filter((x) => x.status === "new").length, added = 0, tried = 0;
  const groups = (await env.DB.prepare("SELECT investor_code code, MAX(investor) name, MAX(prov) prov, SUM(fee) fee, COUNT(*) n, MIN(ABS(quarter - ?1)) near FROM hunt_plan WHERE state = 'open' AND quarter BETWEEN ?1 - 1 AND ?1 + 1 GROUP BY investor_code").bind(q).all()).results || [];
  const score = (g) => Math.log10(g.fee) + (w?.byInvestor?.[g.code] ? 1 : 0) + (g.near === 0 ? 0.3 : 0);   // khách cũ và quý này được ưu tiên
  for (const g of groups.filter((x) => !busy.has(x.code)).sort((a, b) => score(b) - score(a))) {
    if (need <= 0 || tried++ >= 25) break;
    try { await dropAwarded(env, g.code); } catch (e) { console.log("hunt awarded", e.message); continue; }   // chưa kiểm được thì chưa giới thiệu
    const plans = await openPlans(env, g.code, q);
    if (plans.length) { await leadSave(env, { investor_code: g.code, investor: plans[0].investor, prov: g.prov, status: "new", data: leadData(plans, w?.byInvestor?.[g.code] || 0) }); need--; added++; }
    await sleep(c.gap);
  }
  await hub(env, "pick", "done", added ? `Thêm ${added} chủ đầu tư vào danh sách` : "Chưa có chủ đầu tư mới phù hợp");
}

// Task "hunt": scan → detail → pick, mỗi bước tự xếp bước sau
export async function runHunt(env, deps, task) {
  if (!huntOn(env)) return;
  await ensureMkt(env);
  try { return await ({ detail, pick }[task.step] || scan)(env, deps, task); }
  catch (e) {
    await hub(env, task.step || "scan", "error", "Chưa đọc được dữ liệu đấu thầu, sáng mai em thử lại", e.message);
    if (!task.step || task.step === "scan") await env.JOBS.send({ type: "hunt", step: "detail" });   // vẫn xử lý phần đã có
  }
}

// ---------- 4) thư chào ----------
export function letterArticle(lead, w, now = quarterNow()) {
  const d = lead.data, vi = (t) => ({ vi: t }), n = d.plans.length;
  const list = d.plans.slice(0, 8).map((p) => vi(`• ${cut(p.project, 260)} (KHLCNT số ${p.plan_no}${p.quarter >= now ? `, gói kiểm toán dự kiến ${quarterText(p.quarter)}` : ""}).`));
  if (n > 8) list.push(vi(`• Và ${n - 8} dự án khác của Quý Đơn vị.`));
  const exp = [d.past ? `THT trân trọng cảm ơn Quý Đơn vị đã tin tưởng lựa chọn THT ở ${d.past} gói thầu kiểm toán trước đây.` : "",
    w?.audits ? `Theo kết quả lựa chọn nhà thầu công bố trên Hệ thống mạng đấu thầu quốc gia, THT đã được lựa chọn thực hiện ${w.audits} gói thầu kiểm toán.` : ""].filter(Boolean);
  return {
    title: vi("Giới thiệu dịch vụ kiểm toán quyết toán dự án hoàn thành"),
    summary: vi(`Qua thông tin công khai trên Hệ thống mạng đấu thầu quốc gia, THT được biết Quý Đơn vị có kế hoạch lựa chọn nhà thầu (KHLCNT) cho gói kiểm toán của ${n > 1 ? "các dự án" : "dự án"} sau:`),
    sections: [
      { heading: vi("Dự án của Quý Đơn vị"), paragraphs: list },
      { heading: vi("Dịch vụ THT đề nghị được cung cấp"), paragraphs: [vi("• Kiểm toán báo cáo quyết toán vốn đầu tư dự án hoàn thành."), vi("• Hướng dẫn rà soát, sắp xếp hồ sơ quyết toán trước khi kiểm toán."), vi("• Phối hợp giải trình số liệu kiểm toán khi cơ quan thẩm tra quyết toán yêu cầu.")] },
      { heading: vi(exp.length ? "Kinh nghiệm và đề nghị hợp tác" : "Đề nghị hợp tác"), paragraphs: [...exp.map(vi), vi("Nếu Quý Đơn vị quan tâm, THT xin được gửi hồ sơ năng lực và báo giá theo quy định của pháp luật về đấu thầu, đồng thời sắp xếp buổi làm việc vào thời gian thuận tiện cho Quý Đơn vị.")] },
    ],
    closing: { vi: LETTER_CLOSING.vi.replace("Quý khách", "Quý Đơn vị") },
  };
}
export function letterDocx(env, lead, w, iso = isoVN()) {
  const [y, m, d] = iso.split("-");
  return buildDocx(letterArticle(lead, w, quarterNow(iso)), ["vi"], { place: env.LETTER_PLACE || "Đà Nẵng", date: { d, m, y },
    vi: { title: "THƯ NGỎ", to: `Kính gửi: ${lead.investor}`, greet: "Công ty TNHH Kiểm toán và Tư vấn THT trân trọng gửi tới Quý Đơn vị lời chào hợp tác.", wish: "Kính chúc Quý Đơn vị sức khoẻ và thành công. THT mong được hợp tác cùng Quý Đơn vị.", disclaimer: "", number: `Số: ……/${y}/THT` } });
}

// ---------- 5) Telegram ----------
const line = (x, i) => `${i + 1}. ${cut(x.investor, 90)} (${PROV[x.prov] || x.prov})${x.data.past ? ` · 🤝 khách cũ ${x.data.past} gói` : ""}\n   ${x.data.plans.length} dự án · phí kiểm toán ${million(x.data.fee)} · ${quarterText(x.data.quarter)}${x.status === "drafted" ? " · ✍️ đã soạn thư" : ""}`;
const openLeads = async (env) => (await leadList(env)).filter((x) => ["new", "drafted"].includes(x.status)).sort((a, b) => b.data.fee - a.data.fee);
export async function huntText(env, deps) {
  const l = (await openLeads(env)).slice(0, 15);
  if (!l.length) {
    const n = (await env.DB.prepare("SELECT COUNT(*) n, SUM(state = 'new') wait FROM hunt_plan").first()) || {};
    return { text: n.n ? `🏗 Chưa có chủ đầu tư phù hợp. Em đang theo dõi ${n.n} kế hoạch, còn ${n.wait || 0} kế hoạch chưa đọc xong.` : "🏗 Em chưa quét lần nào. Mỗi sáng em tự quét, hoặc anh bấm nút dưới để chạy ngay.", extra: deps.keyboard([[["🔎 Quét ngay", "hunt:all:scan"]]]) };
  }
  const b = l.map((x, i) => [`✍️ Thư ${i + 1}`, `hunt:${x.investor_code}:letter`]), rows = [];
  for (let i = 0; i < b.length; i += 4) rows.push(b.slice(i, i + 4));
  return { text: `🏗 Chủ đầu tư sắp cần kiểm toán quyết toán (chưa thấy công bố nhà thầu)\n\n${l.map(line).join("\n")}\n\nBấm số để em soạn thư chào.`, extra: deps.keyboard(rows) };
}
export async function huntReport(env) {
  const l = await openLeads(env);
  return l.length ? `🏗 SĂN DỰ ÁN\n${l.length} chủ đầu tư sắp cần kiểm toán quyết toán (/duan)\n${l.slice(0, 3).map((x) => `• ${cut(x.investor, 80)}: ${x.data.plans.length} dự án, ${million(x.data.fee)}, ${quarterText(x.data.quarter)}`).join("\n")}` : "";
}

export async function onHuntButton(env, deps, code, act, clearKb) {
  const say = (t, x) => deps.send(env, deps.chat, t, x);
  if (act === "scan") { await clearKb(); await env.JOBS.send({ type: "hunt" }); return say("🏗 Em bắt đầu quét. Lần đầu dữ liệu nhiều nên cần vài lượt, anh gõ /duan sau khoảng 30 phút."); }
  const x = await leadGet(env, code);
  if (!x) return say("🏗 Em không tìm thấy chủ đầu tư này trong danh sách.");
  if (act === "sent" || act === "skip") {
    await clearKb(); await leadSave(env, { ...x, status: act === "sent" ? "sent" : "skipped" });
    await hub(env, "letter", "done", `${act === "sent" ? "Đã gửi thư" : "Bỏ qua"}: ${x.investor}`);
    return say(act === "sent" ? `🏗 Đã ghi nhận anh gửi thư cho ${x.investor}. 90 ngày tới em không nhắc lại nơi này.` : `🏗 Đã bỏ ${x.investor} khỏi danh sách.`);
  }
  if (act !== "letter") return;
  // Kiểm tra lại ngay trước khi soạn: có thể vừa chọn xong nhà thầu
  let warn = "";
  try {
    await dropAwarded(env, code);
    const plans = await openPlans(env, code, quarterNow());
    if (!plans.length) { await leadSave(env, { ...x, status: "closed" }); return say(`🏗 ${x.investor} vừa công bố nhà thầu cho các gói này, em rút khỏi danh sách.`); }
    x.data = leadData(plans, x.data.past);
  } catch (e) { warn = "\n⚠️ Em chưa kiểm tra lại được trên muasamcong, anh xem lại gói thầu trước khi gửi."; }
  const bytes = letterDocx(env, x, await wins(env, deps)), name = `ThuNgo-THT_${plain(x.investor).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)}.docx`;
  const r = await sendDocument(env, deps.chat, bytes, name, DOCX_MIME, `🏗 Thư chào ${x.investor} – bản nháp chờ anh duyệt`);
  if (r && r.ok === false) return say("🏗 Telegram chưa nhận file thư, anh bấm lại giúp em.");
  await leadSave(env, { ...x, status: "drafted" });
  await hub(env, "letter", "waiting", `Thư chào chờ duyệt: ${x.investor}`);
  const item = (p, i) => `• ${escH(cut(p.project, 90))}\n   phí ${vnd(p.fee)} · ${quarterText(p.quarter)} · ${i < 3 ? `<a href="${escH(planLink(p))}">${p.plan_no}</a>` : p.plan_no}`;   // link rất dài, tin Telegram tối đa 4000 ký tự
  return say([`🏗 ${escH(x.investor)}`, ...x.data.plans.slice(0, 5).map(item), x.data.plans.length > 5 ? `… và ${x.data.plans.length - 5} dự án khác` : "",
    `\nEm không gửi thư này cho ai. muasamcong không có địa chỉ, email của chủ đầu tư, anh điền trước khi gửi.${warn}`].filter(Boolean).join("\n"),
    { parse_mode: "HTML", ...deps.keyboard([[["✅ Đã gửi", `hunt:${code}:sent`], ["🗑 Bỏ nơi này", `hunt:${code}:skip`]]]) });
}
