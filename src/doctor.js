// 🩺 AGENT SỬA LỖI (bác sĩ code): mọi lỗi ghi vào Hub (hubEvent status "error") hoặc lỗi văng ra khỏi tác vụ
// → tự đọc code trên GitHub, tìm nguyên nhân, sửa, commit lên main → chờ Cloudflare build OK → chạy lại bước bị lỗi → báo Telegram.
// An toàn:
//  • Chỉ tự sửa khi Claude chắc chắn (confidence "high"), ≤ 3 chỗ sửa, ≤ 60 dòng; không đụng wrangler.toml, .github/, file khoá/bí mật.
//  • Build lỗi → tự hoàn tác (ghi lại nội dung cũ). Luôn có nút ↩️ Hoàn tác.
//  • Lỗi tạm thời/cấu hình (mạng, token hết hạn, hết hạn mức…) → không sửa code: chạy lại 1 lần hoặc báo anh cách xử lý.
//  • Cùng một lỗi chỉ xử lý 1 lần / 6 giờ; tối đa AUTOFIX_MAX_DAY (mặc định 6) lần tự sửa / ngày.
//  • Nguồn lỗi: mọi tin báo lỗi gửi qua Telegram (telegram.js) + lỗi văng khỏi tác vụ (worker.js).
//  • AUTOFIX_MODE = "auto" (mặc định) | "ask" (chỉ đề xuất, anh bấm Áp dụng) | "off".
import { claude, modelFor } from "./claude.js";
import { send, keyboard } from "./telegram.js";

const SAFE_RETRY = /^(wk_write|wk_revise|dm_write|dm_revise|tt_write|tt_revise|hb_outline|hb_write|hb_revise|hb_draft|advise|advletter|generate|render|revise)$/;   // chỉ bước soạn nháp (chạy lại không đăng trùng)
const PROTECTED = /(^|\/)(wrangler\.toml|package(-lock)?\.json|\.github\/|\.dev\.vars|\.env)/;
const b64e = (s) => { const b = new TextEncoder().encode(s); let bin = ""; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(bin); };
const b64d = (s) => new TextDecoder().decode(Uint8Array.from(atob(String(s).replace(/\s/g, "")), (c) => c.charCodeAt(0)));
const sigOf = (t) => String(t || "").replace(/[0-9a-f]{6,}|\d+/gi, "#").replace(/\s+/g, " ").slice(0, 160);
const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");

// Lỗi không phải do code → không gọi AI sửa
const NOT_CODE = [
  [/overloaded|529|rate.?limit|429|timeout|timed out|ECONNRESET|5\d\d\b|temporarily|network|fetch failed/i, "Máy chủ AI/nền tảng bận hoặc lỗi mạng tạm thời", true],
  [/credit balance|insufficient|billing|quota|spending limit/i, "Hết hạn mức / số dư (Claude, Gemini, GitHub hoặc Cloudflare) – cần anh nạp thêm hoặc chờ sang kỳ mới", false],
  [/access token|OAuthException|Session has expired|invalid_grant|token.*(expired|hết hạn)|401|Unauthorized|Chưa cấu hình/i, "Thiếu hoặc hết hạn mã kết nối / khoá API – cần anh cấp lại", false],
];

export function doctorOn(env) { return (env.AUTOFIX_MODE || "auto") !== "off" && env.GH_REPO && env.GH_TOKEN && env.ANTHROPIC_API_KEY; }

// Gọi từ hubEvent / worker khi có lỗi
export async function reportError(env, { title, detail = "", task = null, run = "" }) {
  try {
    if (!doctorOn(env) || !env.JOBS || task?.type === "doctor" || task?.type?.startsWith("doc_")) return;
    await env.JOBS.send({ type: "doctor", title: String(title || "").slice(0, 400), detail: String(detail || "").slice(0, 3000), task, run });
  } catch (_) {}
}

// ---------------- GitHub ----------------
const gh = (env) => async (path, opt = {}) => {
  const res = await fetch(`https://api.github.com/repos/${env.GH_REPO}${path}`, { ...opt,
    headers: { authorization: `Bearer ${env.GH_TOKEN}`, accept: "application/vnd.github+json", "user-agent": "tht-bantin-doctor", "content-type": "application/json", ...(opt.headers || {}) } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(`GitHub ${res.status}: ${j.message || ""}`); e.status = res.status; throw e; }
  return j;
};
async function readFile(env, path) {
  const j = await gh(env)(`/contents/${encodeURIComponent(path).replace(/%2F/g, "/")}?ref=main`);
  return { text: b64d(j.content || ""), sha: j.sha };
}
async function writeFile(env, path, text, sha, message) {
  const j = await gh(env)(`/contents/${encodeURIComponent(path).replace(/%2F/g, "/")}`, { method: "PUT", body: JSON.stringify({ message, content: b64e(text), sha, branch: "main" }) });
  return { commit: j.commit?.sha, sha: j.content?.sha };
}
async function listCode(env) {
  const t = await gh(env)(`/git/trees/main?recursive=1`);
  return (t.tree || []).filter((x) => x.type === "blob" && /\.(js|mjs|py|html)$/.test(x.path) && !PROTECTED.test(x.path) && (x.size || 0) < 400000).map((x) => x.path);
}

// ---------------- Chẩn đoán + đề xuất sửa (Claude đọc code) ----------------
const TOOLS = [
  { name: "grep", description: "Tìm chuỗi/regex trong toàn bộ code (src/, public/, video/). Trả về file:dòng: nội dung (tối đa 40 dòng).",
    input_schema: { type: "object", properties: { pattern: { type: "string" } }, required: ["pattern"] } },
  { name: "read_file", description: "Đọc 1 đoạn file theo số dòng (tối đa 200 dòng/lần)",
    input_schema: { type: "object", properties: { path: { type: "string" }, from: { type: "integer" }, to: { type: "integer" } }, required: ["path"] } },
  { name: "fix_report", description: "Kết luận cuối cùng (gọi đúng 1 lần)",
    input_schema: { type: "object", properties: {
      kind: { type: "string", enum: ["code", "transient", "config", "unknown"], description: "code = lỗi do code, sửa được bằng cách đổi code" },
      explain: { type: "string", description: "Giải thích ngắn bằng tiếng Việt cho chủ doanh nghiệp không rành kỹ thuật (≤ 50 từ)" },
      confidence: { type: "string", enum: ["high", "medium", "low"] },
      edits: { type: "array", maxItems: 5, items: { type: "object", properties: {
        path: { type: "string" }, old: { type: "string", description: "Đoạn code cũ, khớp CHÍNH XÁC và DUY NHẤT trong file (copy từ read_file, không kèm số dòng)" },
        new: { type: "string" } }, required: ["path", "old", "new"] } },
      retry: { type: "boolean", description: "Sau khi sửa có nên chạy lại bước bị lỗi không" },
      owner_action: { type: "string", description: "Nếu kind=config: việc anh cần làm, từng bước ngắn" } },
      required: ["kind", "explain", "confidence"] } },
];

async function diagnose(env, ctx) {
  const files = await listCode(env);
  const cache = new Map();
  const get = async (p) => { if (!cache.has(p)) cache.set(p, (await readFile(env, p)).text); return cache.get(p); };
  const run = async (name, inp) => {
    if (name === "read_file") {
      if (!files.includes(inp.path)) return `Không có file ${inp.path}. Các file: ${files.join(", ")}`;
      const lines = (await get(inp.path)).split("\n"); const a = Math.max(1, inp.from || 1), b = Math.min(lines.length, inp.to || a + 199, a + 199);
      return lines.slice(a - 1, b).map((l, i) => `${a + i}| ${l}`).join("\n") + `\n(file có ${lines.length} dòng)`;
    }
    if (name === "grep") {
      let re; try { re = new RegExp(inp.pattern, "i"); } catch (_) { re = new RegExp(inp.pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); }
      const out = [];
      for (const p of files.filter((f) => /^(src|public|video)\//.test(f))) {
        const lines = (await get(p)).split("\n");
        lines.forEach((l, i) => { if (out.length < 40 && re.test(l)) out.push(`${p}:${i + 1}: ${l.slice(0, 220)}`); });
        if (out.length >= 40) break;
      }
      return out.join("\n") || "(không thấy)";
    }
    return "?";
  };
  const system = `Bạn là kỹ sư trực sự cố của bot Telegram "tht-bantin" (Cloudflare Worker, JavaScript ES module; video chạy trên GitHub Actions bằng Python).
Có một lỗi vừa xảy ra trên môi trường thật. Hãy dùng grep/read_file đọc code để tìm NGUYÊN NHÂN GỐC, rồi gọi fix_report.
- Nếu do code: đưa bản sửa NHỎ NHẤT, an toàn, giữ nguyên hành vi khác; "old" phải copy chính xác từ file (khớp duy nhất). Không đổi wrangler.toml, workflow, khoá bí mật.
- confidence "high" chỉ khi đã đọc đúng đoạn code gây lỗi và chắc bản sửa hết lỗi mà không phát sinh lỗi mới.
- Nếu do mạng/máy chủ bận → transient. Do thiếu khoá/token/quyền/hạn mức → config (ghi owner_action).
- Không được bịa đường dẫn file; danh sách file: ${files.join(", ")}`;
  const user = `LỖI: ${ctx.title}\nCHI TIẾT: ${ctx.detail || "(không có)"}\nTÁC VỤ: ${ctx.task ? JSON.stringify(ctx.task).slice(0, 600) : "(không rõ)"}`;
  let messages = [{ role: "user", content: user }];
  for (let turn = 0; turn < 14; turn++) {
    const last = turn === 13;
    const msg = await claude(env, { model: modelFor(env, "strong"), max_tokens: 8000, system, tools: last ? [TOOLS[2]] : TOOLS, ...(last ? { tool_choice: { type: "tool", name: "fix_report" } } : {}), messages });
    const uses = msg.content.filter((b) => b.type === "tool_use");
    const rep = uses.find((u) => u.name === "fix_report");
    if (rep) return rep.input;
    if (!uses.length) { messages = [...messages, { role: "assistant", content: msg.content }, { role: "user", content: "Gọi fix_report ngay." }]; continue; }
    const results = [];
    for (const u of uses) { let out; try { out = await run(u.name, u.input || {}); } catch (e) { out = `Lỗi: ${e.message}`; } results.push({ type: "tool_result", tool_use_id: u.id, content: String(out).slice(0, 20000) }); }
    messages = [...messages, { role: "assistant", content: msg.content }, { role: "user", content: results }];
  }
  return { kind: "unknown", explain: "Không tìm ra nguyên nhân trong giới hạn cho phép.", confidence: "low" };
}

// ---------------- Áp dụng / hoàn tác ----------------
export async function applyEdits(env, rep, label) {
  const byFile = {};
  for (const e of rep.edits || []) {
    if (PROTECTED.test(e.path)) throw new Error(`Không tự sửa file được bảo vệ: ${e.path}`);
    (byFile[e.path] ||= []).push(e);
  }
  const done = [];
  for (const [path, edits] of Object.entries(byFile)) {
    const { text, sha } = await readFile(env, path);
    let t = text;
    for (const e of edits) {
      const n = t.split(e.old).length - 1;
      if (n !== 1) throw new Error(`Đoạn cần sửa trong ${path} ${n ? "xuất hiện nhiều lần" : "không còn khớp"}`);
      t = t.replace(e.old, () => e.new);
    }
    const w = await writeFile(env, path, t, sha, `🩺 Agent sửa lỗi: ${label}`.slice(0, 120));
    done.push({ path, before: text, commit: w.commit });
  }
  return done;
}
async function revert(env, done, why) {
  for (const d of [...done].reverse()) { const { sha } = await readFile(env, d.path); await writeFile(env, d.path, d.before, sha, `↩️ Hoàn tác sửa tự động: ${why}`.slice(0, 120)); }
}
async function buildStatus(env, commit) {
  const j = await gh(env)(`/commits/${commit}/check-runs`);
  const r = (j.check_runs || []).find((x) => /Workers Builds/i.test(x.name)) || (j.check_runs || [])[0];
  return r ? { status: r.status, conclusion: r.conclusion } : { status: "queued" };
}

// ---------------- Luồng chính (gọi từ processTask) ----------------
export async function runDoctor(env, task, deps) {
  const { kvGet, kvSet, chat, hubEvent } = deps;
  const ctx = task.type === "doctor" ? task : null;
  const RUN = `doc-${(task.id || "").slice(0, 10) || Date.now().toString(36)}`;
  const say = (text, extra) => (chat ? send(env, chat, text, extra) : null);

  if (task.type === "doctor") {
    const text = `${ctx.title} ${ctx.detail}`;
    const sig = await hash(sigOf(ctx.title));
    if (await kvGet(env, `doc:sig:${sig}`)) return;                       // lỗi này đang/đã xử lý
    await kvSet(env, `doc:sig:${sig}`, String(Date.now()));
    if (ctx.task) {                                                         // cùng 1 bước lỗi báo nhiều tin → xử lý 1 lần / 30 phút
      const tk = `doc:sig:t${await hash(JSON.stringify(ctx.task))}`, at = Number((await kvGet(env, tk)) || 0);
      if (Date.now() - at < 30 * 60e3) return;
      await kvSet(env, tk, String(Date.now()));
    }
    await env.DB.prepare("DELETE FROM kv WHERE k LIKE 'doc:sig:%' AND CAST(v AS INTEGER) < ?").bind(Date.now() - 6 * 3600e3).run().catch(() => {});
    const nc = NOT_CODE.find(([re]) => re.test(text));
    if (nc) {
      const canRetry = nc[2] && ctx.task && SAFE_RETRY.test(ctx.task.type || "");
      if (canRetry) await env.JOBS.send(ctx.task, { delaySeconds: 120 });
      return say(`🩺 Agent sửa lỗi – ${ctx.title.slice(0, 160)}\nNguyên nhân: ${nc[1]}.${canRetry ? "\n🔁 Em tự chạy lại sau 2 phút." : nc[2] ? "" : "\n❗ Việc này cần anh xử lý (không phải lỗi code)."}`);
    }
    const day = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
    const used = Number((await kvGet(env, `doc:day:${day}`)) || 0);
    if (used >= Number(env.AUTOFIX_MAX_DAY || 6)) return say(`🩺 Có lỗi: ${ctx.title.slice(0, 200)}\nHôm nay em đã tự sửa ${used} lần (giới hạn), lỗi này để anh/em xem lại sau.`);
    await kvSet(env, `doc:day:${day}`, String(used + 1));
    await hubEvent(env, { run: RUN, agent: "doctor", step: "diagnose", status: "start", runTitle: `Sửa lỗi: ${ctx.title.slice(0, 80)}`, title: "Đọc code, tìm nguyên nhân" });
    let rep;
    try { rep = await diagnose(env, ctx); }
    catch (e) { return say(`🩺 Có lỗi: ${ctx.title.slice(0, 200)}\nAgent sửa lỗi chưa đọc được code (${e.message})${e.status === 403 || e.status === 404 ? "\n❗ Token GH_TOKEN cần quyền Contents: Read and write cho repo tht-bantin." : ""}`); }
    const id = "fx" + crypto.randomUUID().slice(0, 6);
    const rec = { id, ctx, rep, at: Date.now() };
    await kvSet(env, `doc:${id}`, JSON.stringify(rec));
    await hubEvent(env, { run: RUN, agent: "doctor", step: "diagnose", status: "done", title: `${rep.kind} · ${rep.confidence}: ${rep.explain}`.slice(0, 280), detail: JSON.stringify(rep.edits || []).slice(0, 8000) });
    if (rep.kind === "transient") {
      const ok = ctx.task && SAFE_RETRY.test(ctx.task.type || "");
      if (ok) await env.JOBS.send(ctx.task, { delaySeconds: 90 });
      return say(`🩺 Lỗi: ${ctx.title.slice(0, 160)}\n${rep.explain}${ok ? "\n🔁 Em tự chạy lại." : ""}`);
    }
    if (rep.kind !== "code" || !rep.edits?.length) return say(`🩺 Lỗi: ${ctx.title.slice(0, 160)}\n${rep.explain}${rep.owner_action ? `\n❗ Anh cần: ${rep.owner_action}` : ""}`);
    const lines = rep.edits.reduce((n, e) => n + e.new.split("\n").length + e.old.split("\n").length, 0);
    const auto = (env.AUTOFIX_MODE || "auto") === "auto" && rep.confidence === "high" && rep.edits.length <= 3 && lines <= 120;
    const desc = `🩺 Lỗi: ${ctx.title.slice(0, 160)}\nNguyên nhân: ${rep.explain}\nSửa: ${rep.edits.map((e) => e.path).join(", ")} (${rep.edits.length} chỗ)`;
    if (!auto) return say(`${desc}\nEm chưa đủ chắc chắn để tự sửa (độ tin cậy: ${rep.confidence}). Anh bấm Áp dụng nếu đồng ý.`, keyboard([[["✅ Áp dụng", `doc:${id}:apply`], ["Bỏ qua", `doc:${id}:skip`]]]));
    task = { type: "doc_apply", id };
  }

  const rec = JSON.parse((await kvGet(env, `doc:${task.id}`)) || "null");
  if (!rec) return;
  const save = () => kvSet(env, `doc:${rec.id}`, JSON.stringify(rec));
  try {
    if (task.type === "doc_apply") {
      if (rec.done) return;
      rec.done = await applyEdits(env, rec.rep, rec.ctx.title.slice(0, 80));
      rec.status = "building"; await save();
      await say(`🩺 Đã sửa lỗi “${rec.ctx.title.slice(0, 120)}”\nNguyên nhân: ${rec.rep.explain}\n⏳ Đang chờ Cloudflare cập nhật bot (1–2 phút)…`, keyboard([[["↩️ Hoàn tác", `doc:${rec.id}:undo`]]]));
      return env.JOBS.send({ type: "doc_check", id: rec.id, n: 1 }, { delaySeconds: 90 });
    }
    if (task.type === "doc_check") {
      if (rec.status !== "building") return;
      const st = await buildStatus(env, rec.done[rec.done.length - 1].commit);
      if (st.status !== "completed") {
        if ((task.n || 1) < 8) return env.JOBS.send({ type: "doc_check", id: rec.id, n: (task.n || 1) + 1 }, { delaySeconds: 60 });
        rec.status = "unknown"; await save(); return say("🩺 Chưa thấy kết quả build sau 8 phút – anh xem lại sau giúp em.");
      }
      if (st.conclusion !== "success") {
        await revert(env, rec.done, "build lỗi"); rec.status = "reverted"; await save();
        return say(`🩺 Bản sửa làm build lỗi nên em đã tự hoàn tác, bot giữ nguyên như cũ.\nLỗi gốc: ${rec.ctx.title.slice(0, 160)} – em để lại cho anh/em xem tay.`);
      }
      rec.status = "live"; await save();
      const t = rec.ctx.task, ok = t && SAFE_RETRY.test(t.type || "") && rec.rep.retry !== false;
      if (ok) await env.JOBS.send(t, { delaySeconds: 20 });
      return say(`✅ Bot đã cập nhật bản sửa.${ok ? " 🔁 Em đang chạy lại bước bị lỗi." : rec.ctx.task ? " Anh bấm “Thử lại” ở tin báo lỗi nếu cần." : ""}`);
    }
    if (task.type === "doc_undo") {
      if (!rec.done || rec.status === "reverted") return say("Bản sửa này chưa áp dụng hoặc đã hoàn tác.");
      await revert(env, rec.done, "anh yêu cầu"); rec.status = "reverted"; await save();
      return say("↩️ Đã hoàn tác bản sửa tự động, bot về như trước (cập nhật sau 1–2 phút).");
    }
  } catch (e) {
    rec.status = "failed"; await save();
    return say(`🩺 Agent sửa lỗi không áp dụng được: ${e.message}${e.status === 403 || e.status === 404 ? "\n❗ Token GH_TOKEN cần quyền Contents: Read and write cho repo tht-bantin." : ""}`);
  }
}
