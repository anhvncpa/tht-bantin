import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { pageDocument, STYLE_NAMES } from "../src/render.js";
import { tomTatHtml } from "../src/tomtat.js";
import { POSTER_SCHEMA, SYSTEM_PROMPT } from "../src/schema.js";

const raw = JSON.parse(fs.readFileSync(new URL("../public/sample.json", import.meta.url), "utf8")), S = raw.content || raw;
const page = (style, c, i = 0) => pageDocument(style, c, {}, "https://form.thtaudit.com.vn/", i);
const flow = { items: [{ q: "Đủ hồ sơ <chưa>?", side_when: "KHÔNG", side_title: "Chưa được trích", side_text: "Bổ sung" }, { q: "Quá hạn 3 tháng?", side_when: "CÓ", side_title: "Rẽ phải", side_text: "" }], end_title: "ĐƯỢC TRÍCH", end_text: "" };

test("mẫu nào AI được chọn cũng dựng được, không in undefined/NaN, logo không bị cắt mép dưới", () => {
  assert.deepEqual(POSTER_SCHEMA.properties.style.enum, Object.keys(STYLE_NAMES));
  const extra = { ...S, extra_pages: [{ title: "Trang phụ", subtitle: "", sections: [{ heading: "Mục", items: ["Ý một"] }] }] };
  for (const k of Object.keys(STYLE_NAMES)) {
    assert.ok(SYSTEM_PROMPT.includes(`- "${k}" `), "thiếu hướng dẫn chọn mẫu " + k);
    for (const i of [0, 1]) assert.doesNotMatch(page(k, extra, i), /undefined|NaN|\[object/, `mẫu ${k} trang ${i + 1}`);
  }
  const svg = globalThis.THTTemplates.thtLogo(), [, y, , h] = svg.match(/viewBox="([^"]+)"/)[1].split(" ").map(Number);
  const bottom = Math.max(...[...svg.matchAll(/points="([^"]+)"/g)].flatMap((m) => m[1].split(" ").map((p) => Number(p.split(",")[1]))));
  assert.ok(y + h >= bottom, `khung ${y + h} < hình ${bottom}`);
});

test("mẫu 8: cột cao theo số khi cùng đơn vị, khác đơn vị thì bằng nhau; thiếu bậc thì dùng con số nổi bật", () => {
  const st = (...v) => ({ ...S, steps: { title: "Bậc", items: v.map((value, i) => ({ value, label: "Mức " + i })) } });
  const hs = (c) => [...page("8", c).matchAll(/margin-top:8px;height:(\d+)px/g)].map((m) => Number(m[1]));
  assert.deepEqual(hs(st("30%", "50%", "100%")), [28, 46, 92]);
  assert.deepEqual(hs(st("2,5 triệu", "5 triệu")), [46, 92]); assert.deepEqual(hs(st("1.000 đ", "2.000 đ")), [46, 92]);
  assert.deepEqual(hs(st("30%", "5 ngày")), [14, 14]); assert.deepEqual(hs(st("0%", "0%")), [14, 14]);
  assert.deepEqual(hs(S), []); assert.ok(page("8", S).includes(S.highlight.value));
});

test("mẫu 9: đúng chiều CÓ/KHÔNG, thoát ký tự; thiếu flow thì dùng decision, thiếu cả hai thì về mẫu 8", () => {
  const words = (h) => [...h.matchAll(/>(CÓ|KHÔNG)</g)].map((m) => m[1]);
  const h = page("9", { ...S, flow }); assert.deepEqual(words(h), ["KHÔNG", "CÓ", "CÓ", "KHÔNG"]); assert.match(h, /&lt;chưa&gt;/); assert.match(h, /ĐƯỢC TRÍCH/);
  assert.deepEqual(words(page("9", S)), ["CÓ", "KHÔNG", "CÓ", "KHÔNG"]);
  assert.match(page("9", { ...S, decision: {} }), /Giải thích quy định/);
});

test("song ngữ mẫu 9 in câu tiếng Anh, tắt song ngữ thì không; phong cách xu hướng không đổi màu THT", () => {
  const c = { ...S, flow, en: { ...S.en, title: "Main title EN", flow_items: [{ q: "Complete file?", side_title: "Not yet" }], flow_end: "DEDUCTIBLE" } };
  assert.match(page("9", c), /Main title EN[\s\S]*Complete file\?[\s\S]*DEDUCTIBLE/); assert.doesNotMatch(page("9", { ...c, bilingual_off: true }), /Main title EN|Complete file/);
  assert.equal(page("7", { ...S, trend_look: { accent: "#123456", soft: "#EEEEEE", highlight: "#ABCDEF", display_font: "Lora" } }), page("7", S));
});

test("Tóm tắt A: logo chỉ in một lần, QR ra form, có số trang và mã số ở đầu trang sau", () => {
  const h = tomTatHtml({ tag: "THUẾ", doc_no: 'Thông tư "1"', title: "T", gist: "G", meta: [], applies: ["DN"], sections: [{ title: "A", points: [{ text: "x", ref: "Điều 1" }] }], number: "TTVB-001/2027/THT", date: "01/01/2027", qr: "https://form.thtaudit.com.vn/" });
  assert.equal(h.split("a member of</text>").length, 2); assert.match(h, /\[Điều 1\]/); assert.match(h, /<template id="rh">[\s\S]*TTVB-001\/2027\/THT · 01\/01\/2027/); assert.match(h, /data-foot="thtaudit\.com\.vn/); assert.doesNotMatch(h, /undefined/);
});
