// D1 giả (SQLite trong bộ nhớ) + chặn toàn bộ mạng: không gọi Claude, Facebook, Telegram thật.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";

export function makeEnv(extra = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(fs.readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  // bảng Hub: hub.js chỉ tạo 1 lần cho cả tiến trình, nên mỗi CSDL giả tự tạo từ chính câu lệnh trong hub.js
  for (const [, ddl] of fs.readFileSync(new URL("../src/hub.js", import.meta.url), "utf8").matchAll(/prepare\(`(CREATE [^`]+)`\)/g)) db.exec(ddl);
  const stmt = (sql, args = []) => {
    // ?1 dùng lặp lại trong SQLite → truyền đúng số tham số khác nhau
    const run = () => { const s = db.prepare(sql); return { s, a: args.map((x) => (x === undefined ? null : typeof x === "boolean" ? Number(x) : x)) }; };
    return {
      bind: (...a) => stmt(sql, a),
      async first() { const { s, a } = run(); return s.get(...a) ?? null; },
      async all() { const { s, a } = run(); return { results: s.all(...a) }; },
      async run() { const { s, a } = run(); const r = s.run(...a); return { meta: { changes: Number(r.changes) } }; },
    };
  };
  const jobs = [];
  return {
    DB: { prepare: (sql) => stmt(sql), batch: async (l) => { const o = []; for (const x of l) o.push(await x.run()); return o; } },
    JOBS: { sent: jobs, send: async (m, o) => { jobs.push({ ...m, ...(o ? { _opt: o } : {}) }); } },
    FILES: { get: async () => null, head: async () => null, put: async () => {} },
    ANTHROPIC_API_KEY: "test", TELEGRAM_BOT_TOKEN: "test", FB_PAGE_ID: "1", FB_PAGE_TOKEN: "test",
    AGENT_CHAT_ID: "-100", TG_ALLOWED_IDS: "7", COUNCIL_ENABLED: "0", AUTO_PUBLISH_ALL: "0", AUTO_PUBLISH_SOURCES: "agent,plan,video,weekly",
    _db: db, ...extra,
  };
}

export const STRATEGY = {
  evaluation: "Tuần ổn", what_worked: ["Bài có hạn chót"], what_to_change: ["Rút ngắn tiêu đề"], pillar_mix: { hot: 3, qa: 1, cal: 1, err: 1, tool: 1 },
  best_slots: ["07:30", "11:45", "19:30"], preferred_styles: [], agent_min_score: 7, agent_max_per_scan: 2, video_per_day: 1,
  weekly_targets: { fb_posts: 6, videos: 4 }, content_notes: "Tiêu đề ngắn", format_notes: "",
};
export const idea = (n, day) => ({ pillar: ["hot", "qa", "err", "tool"][n % 4], day, headline: `Bài số ${n}`, angle: "góc", brief: "dàn ý", cta_question: "hỏi?" });

// net.tg: mọi lệnh Telegram đã "gửi"; net.ai: các lượt gọi AI; net.ideas/net.pick: AI trả gì
export function mockNet() {
  const net = { planCut: 0, tg: [], ai: [], ideas: [idea(1, "Thứ Ba"), idea(2, "Thứ Tư"), idea(3, "Thứ Năm"), idea(4, "Thứ Sáu"), idea(5, "Dự phòng"), idea(6, "Dự phòng")], pick: null, article: null, articles: [], site: "", pages: {}, siteDown: false, egp: null, reply: null, replies: [], comments: [], fbPosted: [], docs: [], followers: 1000, fbDown: false, aiDown: false, unknown: [] };
  const J = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
  globalThis.fetch = async (url, opt = {}) => {
    url = String(url);
    if (url.includes("api.telegram.org")) { if (opt.body instanceof FormData) { net.docs.push(opt.body); return J({ ok: true, result: {} }); } const b = JSON.parse(opt.body); net.tg.push({ method: url.split("/").pop(), ...b }); return J({ ok: true, result: { message_id: net.tg.length } }); }
    if (url.includes("api.anthropic.com")) {
      const b = JSON.parse(opt.body); net.ai.push(b);
      if (net.aiDown) return J({ error: { type: "invalid_request_error", message: "hỏng" } }, 400);
      const names = (b.tools || []).map((t) => t.name), out = (name, input) => J({ content: [{ type: "tool_use", id: "t", name, input }], stop_reason: "tool_use", usage: { input_tokens: 1000, output_tokens: 1000 } });
      if (names.includes("poster_patch")) return out("poster_patch", net.patch || {});
      if (names.includes("week_plan") && net.planCut-- > 0) return J({ content: [{ type: "text", text: "đã tra A" }, { type: "tool_use", id: "t", name: "week_plan", input: {} }], stop_reason: "max_tokens", usage: {} });
      if (names.includes("week_plan")) return out("week_plan", { ideas: net.ideas });
      if (names.includes("month_plan")) return out("month_plan", { theme: "Khoá sổ năm", weeks: ["a", "b", "c", "d"], services: ["Kiểm toán"] });
      if (names.includes("weekly_strategy")) return out("weekly_strategy", STRATEGY);
      if (names.includes("seo_article")) return out("seo_article", net.articles.shift() || net.article);
      if (names.includes("tom_tat")) return out("tom_tat", net.tomtat);
      if (names.includes("doi_chieu")) return out("doi_chieu", { errors: net.errors || [] });
      if (names.includes("customer_reply")) return out("customer_reply", net.replies.shift() || net.reply);
      if (names.includes("pick_today")) return out("pick_today", net.pick);
      return J({ content: [{ type: "text", text: "[]" }], stop_reason: "end_turn", usage: {} });
    }
    if (url.includes("graph.facebook.com")) {
      if (url.includes("/comments") && opt.method === "POST") { if (net.fbDown) return J({ error: { message: "hỏng" } }, 400); net.fbPosted.push({ url, message: new URLSearchParams(opt.body).get("message") }); return J({ id: "r" + net.fbPosted.length }); }
      if (url.includes("fields=id,message,from")) return J({ data: net.comments });
      if (url.includes("/comments?fields=from")) return J({ data: [] });
      if (net.fbDown) return J({ error: { message: "token hết hạn" } }, 400);
      if (url.includes("/posts?")) return J({ data: [{ id: "1_9", message: "Bài tốt", created_time: new Date().toISOString(), permalink_url: "u", reactions: { summary: { total_count: 4 } }, comments: { summary: { total_count: 1 } }, shares: { count: 1 } }] });
      return J({ name: "THT Audit", followers_count: net.followers, id: "1", access_token: "x" });
    }
    if (url.startsWith("https://muasamcong.mof.gov.vn/") && net.egp) return net.egp(url, JSON.parse(opt.body), J);
    if (/^https:\/\/(thtaudit|audit)\.com\.vn/.test(url)) {
      if (net.siteDown) return new Response("", { status: 503 });
      if (url === "https://thtaudit.com.vn/sitemap.xml") return new Response(net.site);
      if (url === "https://audit.com.vn/sitemap.xml") return new Response("<url><loc>https://audit.com.vn/tinh-thue-ho-kinh-doanh</loc></url>");
      return new Response(net.pages[url] || "<title>AUDITING COMPANY</title><meta name='description' content='x' />");
    }
    net.unknown.push(url); return J({ error: { message: "chặn mạng khi thử" } }, 400);
  };
  return net;
}
export const vn = (iso, hm = "00:00") => Date.parse(`${iso}T${hm}:00+07:00`);
// Đặt đồng hồ giả cho cả Date.now() lẫn new Date()
const RealDate = Date;
export function clock(ms) {
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [ms])); } static now() { return ms; } };
}
