// The THT poster styles as plain functions: (content, opts) → HTML string of a 794px-wide poster root.
(function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // Song ngữ: khi BI có bản dịch cho đúng chuỗi tiếng Việt, in thêm dòng tiếng Anh nhỏ, nghiêng ngay bên dưới
  let BI = null;
  const EN_CSS = "display:block;font-size:.74em;line-height:1.32;font-style:italic;font-weight:400;letter-spacing:0;text-transform:none;opacity:.8;margin-top:2px";
  const e = (s) => {
    const x = esc(s);
    if (!BI || s == null) return x;
    const en = BI.get(String(s).trim());
    return en ? `${x}<span class="en" lang="en" style="${EN_CSS}">${esc(en)}</span>` : x;
  };
  function biMap(c) {
    const m = new Map(), en = c.en || {};
    const add = (vi, t) => { vi = String(vi || "").trim(); t = String(t || "").trim(); if (vi && t && vi !== t) m.set(vi, t); };
    const arr = (x) => (Array.isArray(x) ? x : []);
    add(c.title_line2 || c.title_line1, en.title); add(c.title_question, en.title);
    add(c.issuer_sentence, en.issuer_sentence);
    add(c.highlight?.label, en.highlight_label); add(c.highlight?.unit, en.highlight_unit);
    add(c.audience?.title, en.audience_title);
    arr(c.audience?.items).forEach((it, i) => add(it.text, arr(en.audience_texts)[i]));
    (Array.isArray(c.flow?.items) ? c.flow.items : []).forEach((it, i) => { const u = arr(en.flow_items)[i] || {}; add(it.q, u.q); add(it.side_title, u.side_title); });
    add(c.flow?.end_title, en.flow_end);
    add(c.points?.title, en.points_title);
    arr(c.points?.items).forEach((it, i) => { const t = arr(en.points_items)[i] || {}; add(it.title, t.title); add(it.text, t.text); });
    add(c.actions?.title, en.actions_title);
    arr(c.actions?.items).forEach((it, i) => { const t = arr(en.actions_items)[i] || {}; add(it.title, t.title); add(it.text, t.text); });
    add(c.recommendation, en.recommendation);
    arr(c.extra_pages).forEach((pg, i) => { const t = arr(en.extra_pages)[i] || {}; add(pg.title, t.title);
      arr(pg.sections).forEach((sc, j) => { const u = arr(t.sections)[j] || {}; add(sc.heading, u.heading); arr(sc.items).forEach((x, k) => add(x, arr(u.items)[k])); }); });
    return m;
  }
  const cap = (s) => { s = String(s || "").trim().toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
  const lowerFirst = (s) => { s = String(s || ""); const w = s.split(" ")[0]; return w.length > 1 && w === w.toUpperCase() ? s : s.charAt(0).toLowerCase() + s.slice(1); };
  const stripQ = (s) => String(s || "").replace(/[\s?]+$/, "");
  const items = (x) => (x && Array.isArray(x.items) ? x.items : []);
  const legal = (c) => (c.legal_basis || []).map((l) => e(l.ref)).join(" · ");
  // QR luôn nhỏ gọn, đặt góc dưới bên trái chân poster
  const qrBox = (o, c, t) => o.qr ? `<div style="flex-shrink:0;display:flex;flex-direction:column;align-items:center;gap:4px;width:76px"><div style="background:#FFFFFF;padding:4px;border-radius:6px;line-height:0;${t.border ? "border:1px solid " + t.border + ";" : ""}">${o.qr(56, t.color)}</div>${c && c.qr_caption ? `<div style="font-size:8.5px;line-height:1.3;text-align:center;color:${t.ink}">${e(c.qr_caption)}</div>` : ""}</div>` : "";
  const thtLogo = (dark = false, h = 40, chip = false) => {
    const w = dark ? "#FFFFFF" : "#3A3A3C", m = dark ? "#C5CEDA" : "#5B626B", p = dark ? "#FFFFFF" : "#002C54";
    const svg = `<svg viewBox="14 5 1523 536" style="height:${h}px;width:auto;display:block" xmlns="http://www.w3.org/2000/svg" aria-label="THT – a member of PA Global"><polygon fill="#FBB040" points="34,25 106,76 106,254 522,254 522,76 594,25 594,521 522,469 522,306 106,306 106,469 34,521"/><polygon fill="#00A651" points="34,25 594,25 522,76 350,76 350,254 278,254 278,76 106,76"/><polygon fill="#ED1C24" points="34,521 106,469 278,469 278,306 350,306 350,469 522,469 594,521"/><g fill="${w}"><polygon points="680,125 926,125 926,153 819,153 819,340 787,340 787,153 680,153"/><path d="M970,125h32v90h192v-90h32v215h-32v-98h-192v98h-32z"/><polygon points="1271,125 1517,125 1517,153 1410,153 1410,340 1378,340 1378,153 1271,153"/><rect x="678" y="376" width="839" height="7"/></g><text x="678" y="475" textLength="410" lengthAdjust="spacingAndGlyphs" font-family="'Noto Sans','Open Sans',Inter,Arial,sans-serif" font-size="62" fill="${m}">a member of</text>${dark ? '<rect x="1104" y="413" width="78" height="74" rx="14" fill="#FFFFFF"/>' : ""}<polygon fill="#002C54" points="1117.6,435.1 1128.1,435.1 1117.1,453.9 1111.1,446.4"/><polygon fill="#002C54" points="1133.1,430.2 1143.3,430.2 1124.6,462.4 1118.6,455.1"/><polygon fill="#002C54" points="1131.1,455.4 1141.3,455.4 1131.8,471.3 1126.1,463.8"/><polygon fill="#002C54" points="1146.3,450.4 1156.8,450.4 1139.3,480.1 1133.3,472.8"/><polygon fill="#77C043" points="1148.3,425.2 1158.8,425.2 1142.6,453.1 1132.3,453.1"/><polygon fill="#43A548" points="1163.8,420.2 1174.3,420.2 1158.1,448.1 1147.8,448.1"/><text x="1192" y="475" textLength="325" lengthAdjust="spacingAndGlyphs" font-family="'Noto Sans','Open Sans',Inter,Arial,sans-serif" font-weight="700" font-size="62" fill="${p}">PA Global</text></svg>`;
    return chip ? `<span style="display:inline-block;background:#FFFFFF;border-radius:8px;padding:${Math.round(h * .18)}px ${Math.round(h * .3)}px;line-height:0">${svg}</span>` : svg;
  };
  // Liên hệ 2 cột: Trụ sở chính TP.HCM + Chi nhánh Đà Nẵng (dùng chung cho mọi mẫu)
  const OFFICES = [
    { name: "Trụ sở chính TP. Hồ Chí Minh", addr: "25 Hoàng Hoa Thám, P. Gia Định, TP.HCM", phone: "(+84) 28 3517 8796", email: "tht@thtaudit.com.vn" },
    { name: "Chi nhánh Đà Nẵng", addr: "312 Lê Đại Hành, P. Cẩm Lệ, Đà Nẵng", phone: "(+84) 901 144 078", email: "danang@thtaudit.com.vn" },
  ];
  const offices = (o) => { const x = o.brand && o.brand.offices; return Array.isArray(x) && x.length && typeof x[0] === "object" ? x : OFFICES; };
  const ICON = {
    pin: '<path d="M8 1.5a4.5 4.5 0 0 0-4.5 4.5c0 3.4 4.5 8.5 4.5 8.5s4.5-5.1 4.5-8.5A4.5 4.5 0 0 0 8 1.5zm0 6.2a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4z"/>',
    tel: '<path d="M4.2 1.8l2 2.6-1.3 1.6c.8 1.7 2.1 3 3.8 3.8l1.6-1.3 2.6 2-1.1 2.4c-5.6-.3-9.8-4.5-10.1-10.1z"/>',
    mail: '<path d="M1.5 3.5h13v9h-13zm1.4 1.3v.3L8 8.6l5.1-3.5v-.3zm0 1.9v4.5h10.2V6.7L8 10.2z"/>',
  };
  const ic = (k, c) => `<svg width="11" height="11" viewBox="0 0 16 16" style="flex-shrink:0;margin-top:2px" fill="${c}">${ICON[k]}</svg>`;
  // t: { name, ink, accent, size, font } – màu theo từng mẫu
  const contacts = (o, t) => `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 22px;${t.font ? "font-family:" + t.font + ";" : ""}">${offices(o).map((f) => `<div style="display:flex;flex-direction:column;gap:3px;min-width:0">
<div style="font-size:${(t.size || 11.5) + 1}px;font-weight:700;color:${t.name}">${e(f.name)}</div>
<div style="display:flex;gap:6px;font-size:${t.size || 11.5}px;line-height:1.4;color:${t.ink}">${ic("pin", t.accent)}<span>${e(f.addr)}</span></div>
<div style="display:flex;gap:6px;font-size:${t.size || 11.5}px;line-height:1.4;color:${t.ink}">${ic("tel", t.accent)}<b style="font-weight:700;color:${t.name}">${e(f.phone)}</b></div>
<div style="display:flex;gap:6px;font-size:${t.size || 11.5}px;line-height:1.4;color:${t.ink}">${ic("mail", t.accent)}<span>${e(f.email)}</span></div></div>`).join("")}</div>`;
  const root = (bg, font, color, extra = "") =>
    `<div id="poster" style="width:794px;height:1123px;box-sizing:border-box;overflow:hidden;background:${bg};font-family:${font};color:${color};display:flex;flex-direction:column;${extra}">`;

  const STYLES = {};

  // ---------------- 1. Navy & cam THT ----------------
  STYLES["1"] = {
    name: "Navy & cam THT", bg: "#FFFFFF", qrColor: "#172B3B",
    fonts: "Inter:wght@300;400;500;600;700;800",
    render(c, o) {
      const aud = items(c.audience).map((it) => it.emphasis
        ? `<div style="border:1.5px solid #FC5A1B;border-radius:12px;padding:11px 15px;display:flex;flex-direction:column;gap:5px;background:#FFF6F2"><div style="display:inline-flex;align-self:flex-start;font-size:11px;font-weight:700;letter-spacing:.6px;color:#FFFFFF;background:#FC5A1B;padding:4px 10px;border-radius:20px">${e(it.label)}</div>`
        : `<div style="border:1px solid #E6EAEE;border-radius:12px;padding:12px 16px;display:flex;flex-direction:column;gap:5px"><div style="display:inline-flex;align-self:flex-start;font-size:11px;font-weight:700;letter-spacing:.6px;color:#172B3B;background:#F1F4F6;padding:4px 10px;border-radius:20px">${e(it.label)}</div>`)
        .map((head, i) => { const it = items(c.audience)[i]; return `${head}<div style="font-size:13px;line-height:1.55;color:#3B4C5A">${e(it.text)}</div><div style="font-size:12.5px;line-height:1.5;color:#172B3B;font-weight:600">${e(it.note)}</div></div>`; }).join("");
      const pts = items(c.points).map((it, i) => `<div style="background:#FFFFFF;border:1px solid #E6EAEE;border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:8px;box-shadow:0 4px 14px rgba(23,43,59,.06)"><div style="display:flex;align-items:center;gap:10px"><div style="flex-shrink:0;width:32px;height:32px;border-radius:50%;background:#FFEDE5;color:#FC5A1B;font-weight:800;font-size:15px;display:flex;align-items:center;justify-content:center">${i + 1}</div><div style="font-size:13.5px;font-weight:700;line-height:1.3">${e(it.title)}</div></div><div style="font-size:12px;line-height:1.5;color:#3B4C5A">${e(it.text)}</div><div style="font-size:11.5px;line-height:1.5;color:#576671;border-top:1px dashed #E0D6D0;padding-top:7px">${e(it.detail)}</div></div>`).join("");
      const acts = items(c.actions).map((it) => `<div style="display:flex;gap:10px;align-items:flex-start"><div style="flex-shrink:0;font-size:26px;font-weight:800;line-height:1;color:#FC5A1B">→</div><div style="display:flex;flex-direction:column;gap:3px"><div style="font-size:13px;font-weight:700">${e(it.title)}</div><div style="font-size:12px;line-height:1.5;color:#3B4C5A">${e(it.text)}</div></div></div>`).join("");
      const sec = (n, title, hint, body) => `<section style="display:flex;flex-direction:column;gap:11px"><div style="display:flex;align-items:baseline;gap:12px"><span style="font-size:12px;font-weight:700;color:#FC5A1B;letter-spacing:1px">${n}</span><span style="font-size:19px;font-weight:700;letter-spacing:-.2px">${e(title)}</span>${hint ? `<span style="font-size:12.5px;color:#576671">${e(hint)}</span>` : ""}</div>${body}</section>`;
      return `${root("#FFFFFF", "'Inter','Segoe UI',Arial,sans-serif", "#172B3B")}
<header style="background:#172B3B;padding:20px 48px 22px;display:flex;flex-direction:column;gap:12px">
<div style="display:flex;justify-content:space-between;align-items:center">${thtLogo(true, 46)}<div style="color:#C9D3DB;font-size:11px;letter-spacing:1.4px">REGULATORY ALERT · ${o.month}</div></div>
<div style="height:1px;background:#2C4356"></div>
<div style="display:flex;gap:26px;align-items:stretch"><div style="flex:1;display:flex;flex-direction:column;gap:10px;min-width:0"><div style="display:inline-flex;align-self:flex-start;background:#FC5A1B;color:#FFFFFF;font-weight:800;font-size:11.5px;letter-spacing:1.6px;padding:6px 12px;border-radius:4px">THÔNG BÁO QUAN TRỌNG</div><h1 style="margin:0;color:#FFFFFF;font-size:32px;line-height:1.15;font-weight:800;letter-spacing:-.6px">${e(c.title_line1)}<br>${e(c.title_line2)}</h1><div style="color:#FC5A1B;font-size:14px;font-weight:600">${e(c.subtitle_en)}</div><p style="margin:0;color:#D3DEEA;font-size:13px;line-height:1.55"><b style="color:#FFFFFF">${e(c.doc_ref)}</b> · ${e(c.issuer_sentence)}</p></div>
<div style="flex-shrink:0;width:186px;background:#FFFFFF;border-radius:14px;padding:18px;display:flex;flex-direction:column;justify-content:center;gap:6px"><div style="font-size:11px;font-weight:700;letter-spacing:1.4px;color:#576671">${e(c.highlight?.label)}</div><div style="font-size:38px;font-weight:800;line-height:1;color:#FC5A1B;letter-spacing:-1px">${e(c.highlight?.value)}</div><div style="font-size:15px;font-weight:700">${e(c.highlight?.unit)}</div><div style="font-size:11.5px;line-height:1.45;color:#576671">${e(c.highlight?.note)}</div></div></div>
</header>
<main style="padding:20px 48px 0;display:flex;flex-direction:column;gap:17px;flex-grow:1">
${sec("01", c.audience?.title, "", `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px">${aud}</div>`)}
${sec("02", c.points?.title, c.points?.hint, `<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px">${pts}</div>`)}
${sec("03", c.actions?.title, "", `<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px">${acts}</div>`)}
</main>
<footer style="margin-top:16px;background:#172B3B;padding:18px 48px 16px;display:flex;flex-direction:column;gap:12px">
<div style="display:flex;align-items:center;gap:22px">${qrBox(o, c, { color: "#172B3B", ink: "#C9D3DB" })}<div style="display:flex;flex-direction:column;gap:8px;min-width:0;flex:1"><div style="font-size:11px;font-weight:700;letter-spacing:1.6px;color:#FC5A1B">THT ĐỒNG HÀNH CÙNG DOANH NGHIỆP</div><div style="display:flex;align-items:baseline;gap:12px"><span style="font-size:20px;font-weight:700;color:#FFFFFF">Liên hệ tư vấn</span><span style="font-size:12px;color:#C9D3DB">${e(o.brand.website)}</span></div>${contacts(o, { name: "#FFFFFF", ink: "#C9D3DB", accent: "#FC5A1B" })}</div>
</div>
<div style="height:1px;background:#2C4356"></div><div style="font-size:10px;line-height:1.5;color:#93A3B1">Căn cứ: ${legal(c)}.${c.footnote ? " " + e(c.footnote) : ""}</div>
</footer></div>`;
    },
  };

  // ---------------- 2. Swiss trắng & xanh lam ----------------
  STYLES["2"] = {
    name: "Swiss trắng & xanh lam", bg: "#FFFFFF", qrColor: "#0E1116",
    fonts: "IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600;700",
    render(c, o) {
      const mono = "font-family:'IBM Plex Mono',monospace";
      const hv = String(c.highlight?.value || "");
      const facts = (c.facts || []).map((f, i, a) => `<div style="padding:12px 14px 12px ${i ? 14 : 0}px;display:flex;flex-direction:column;gap:3px;${i < a.length - 1 ? "border-right:1px solid #D4D8E0" : ""}"><span style="${mono};font-size:10.5px;color:#5A6273">${e(f.label)}</span><span style="font-size:18px;font-weight:700;${i ? "" : "color:#2345F5"}">${e(f.value)}</span><span style="font-size:11.5px;color:#3A4150">${e(f.note)}</span></div>`).join("");
      const sec = (label, body, pad = "20px 0 18px", border = true) => `<section style="display:grid;grid-template-columns:150px minmax(0,1fr);gap:20px;padding:${pad};${border ? "border-bottom:1px solid #D4D8E0" : ""}"><div style="${mono};font-size:11px;font-weight:600;letter-spacing:.4px;line-height:1.5">${label}</div>${body}</section>`;
      const aud = items(c.audience).map((it) => `<div style="display:flex;flex-direction:column;gap:5px"><div style="font-size:14px;font-weight:700;${it.emphasis ? "color:#2345F5" : ""}">${e(cap(it.label))}</div><div style="font-size:12.5px;line-height:1.55;color:#3A4150">${e(it.text)} <b style="color:#0E1116">${e(it.note)}</b></div></div>`).join("");
      const pts = items(c.points).map((it, i, a) => `<div style="display:grid;grid-template-columns:46px minmax(0,1fr);gap:10px;padding:${i === 0 ? "0 0 10px" : i === a.length - 1 ? "10px 0 0" : "10px 0"};${i ? "border-top:1px solid #ECEEF2" : ""}"><div style="font-size:30px;font-weight:700;line-height:1;color:#2345F5">0${i + 1}</div><div style="display:flex;flex-direction:column;gap:3px"><div style="font-size:14px;font-weight:700">${e(it.title)}</div><div style="font-size:12.5px;line-height:1.5;color:#3A4150">${e(it.text)} ${e(it.detail)}</div></div></div>`).join("");
      const acts = items(c.actions).map((it) => `<div style="display:flex;flex-direction:column;gap:4px;border-top:3px solid #2345F5;padding-top:8px"><div style="font-size:13.5px;font-weight:700">${e(it.title)}</div><div style="font-size:12px;line-height:1.5;color:#3A4150">${e(it.text)}</div></div>`).join("");
      return `${root("#FFFFFF", "'IBM Plex Sans','Segoe UI',Arial,sans-serif", "#0E1116", "padding:34px 48px 0")}
<div style="display:flex;justify-content:space-between;align-items:center;${mono};font-size:11px;letter-spacing:.6px;border-bottom:2px solid #0E1116;padding-bottom:10px">${thtLogo(false, 40)}<span>BẢN TIN PHÁP LÝ — ${o.month}</span></div>
<div style="display:flex;gap:24px;padding:26px 0 22px;align-items:stretch"><div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;gap:14px;min-width:0"><div style="${mono};font-size:11.5px;color:#2345F5;font-weight:600;letter-spacing:.6px">${e(String(c.doc_ref || "").toUpperCase())}</div><h1 style="margin:0;font-size:39px;line-height:1.06;font-weight:700;letter-spacing:-1.4px">${e(c.title_line1)}<br>${e(c.title_line2)}</h1><div style="font-size:14px;line-height:1.55;color:#3A4150;max-width:430px">${e(c.issuer_sentence)}</div></div>
<div style="flex-shrink:0;width:230px;background:#2345F5;color:#FFFFFF;padding:22px;display:flex;flex-direction:column;justify-content:space-between;gap:12px"><div style="${mono};font-size:11px;letter-spacing:.6px;color:#C9D2FF">${e(c.highlight?.label)}</div><div style="font-size:${hv.length <= 4 ? 64 : 46}px;font-weight:700;line-height:.95;letter-spacing:-2px;white-space:nowrap">${e(hv)}</div><div style="font-size:17px;font-weight:600">${e(c.highlight?.unit)}</div><div style="font-size:12.5px;line-height:1.45;color:#E6EAFF">${e(c.highlight?.note)}</div></div></div>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-top:1px solid #0E1116;border-bottom:1px solid #0E1116">${facts}</div>
${sec(`A —<br>${e(String(c.audience?.title || "").toUpperCase())}`, `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px">${aud}</div>`)}
${sec(`B —<br>${e(String(c.points?.title || "").toUpperCase())}<br><span style="font-weight:400;color:#5A6273">${e(c.points?.hint)}</span>`, `<div style="display:flex;flex-direction:column">${pts}</div>`)}
${sec("C —<br>VIỆC CẦN LÀM", `<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px">${acts}</div>`, "20px 0 22px", false)}
<div style="flex-grow:1"></div>
<footer style="margin:0 -48px;background:#0E1116;color:#FFFFFF;padding:20px 48px;display:flex;align-items:center;gap:22px">${qrBox(o, c, { color: "#0E1116", ink: "#C8CCD6" })}<div style="display:flex;flex-direction:column;gap:8px;min-width:0;flex:1"><div style="${mono};font-size:11px;letter-spacing:.6px;color:#8FA2FF">LIÊN HỆ TƯ VẤN</div>${contacts(o, { name: "#FFFFFF", ink: "#C8CCD6", accent: "#8FA2FF" })}<div style="${mono};font-size:11px;color:#8FA2FF">${e(o.brand.website)}</div></div>
</footer></div>`;
    },
  };

  // ---------------- 3. Xanh ngọc tối & vàng ----------------
  STYLES["3"] = {
    name: "Xanh ngọc tối & vàng", bg: "#0F2E2C", qrColor: "#0F2E2C",
    fonts: "Montserrat:wght@600;700;800;900&family=Lexend:wght@300;400;500;600",
    render(c, o) {
      const mont = "font-family:'Montserrat',sans-serif";
      const pts = items(c.points).map((it, i, a) => `<div style="display:flex;gap:14px"><div style="display:flex;flex-direction:column;align-items:center"><div style="width:28px;height:28px;border-radius:50%;background:#9BE7C4;color:#0F2E2C;font-weight:600;font-size:13px;display:flex;align-items:center;justify-content:center">${i + 1}</div>${i < a.length - 1 ? `<div style="width:2px;flex-grow:1;background:#2E5C57;margin-top:4px"></div>` : ""}</div><div style="display:flex;flex-direction:column;gap:4px;${i < a.length - 1 ? "padding-bottom:6px" : ""}"><div style="font-size:13.5px;font-weight:600;color:#FFFFFF">${e(it.title)}</div><div style="font-size:12px;line-height:1.55;font-weight:300;color:#C3D9D2">${e(it.text)} ${e(it.detail)}</div></div></div>`).join("");
      const aud = items(c.audience).map((it) => `<div style="border:1px solid ${it.emphasis ? "#F2C14E" : "#2E5C57"};border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:4px;${it.emphasis ? "background:rgba(242,193,78,.08)" : ""}"><div style="font-size:11px;font-weight:600;letter-spacing:1px;color:${it.emphasis ? "#F2C14E" : "#9BE7C4"}">${e(it.label)}</div><div style="font-size:12.5px;line-height:1.5;font-weight:300">${e(it.text)} <b style="font-weight:600;color:#FFFFFF">${e(it.note)}</b></div></div>`).join("");
      const acts = items(c.actions).map((it, i) => `<div style="background:#163D3A;border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:4px"><div style="${mont};font-size:22px;font-weight:900;color:#9BE7C4;line-height:1">0${i + 1}</div><div style="font-size:13px;font-weight:600;color:#FFFFFF">${e(it.title)}</div><div style="font-size:11.5px;line-height:1.5;font-weight:300;color:#C3D9D2">${e(it.text)}</div></div>`).join("");
      return `${root("#0F2E2C", "'Lexend','Segoe UI',Arial,sans-serif", "#E8F3EF", "padding:38px 48px 0;gap:28px")}
<div style="display:flex;justify-content:space-between;align-items:center">${thtLogo(true, 44)}<div style="font-size:11px;letter-spacing:1.4px;color:#8FB3AA">CẬP NHẬT ${o.month}</div></div>
<div style="display:flex;gap:22px;align-items:center"><div style="flex:1;display:flex;flex-direction:column;gap:12px;min-width:0"><div style="display:inline-flex;align-self:flex-start;font-size:11px;font-weight:600;letter-spacing:1.2px;color:#0F2E2C;background:#9BE7C4;padding:5px 12px;border-radius:20px">${e(String(c.doc_ref || "").toUpperCase())}</div><h1 style="margin:0;${mont};font-size:38px;line-height:1.12;font-weight:900;letter-spacing:-.5px;color:#FFFFFF">${e(c.title_line1)}<br><span style="color:#9BE7C4">${e(c.title_line2)}</span></h1><div style="font-size:13.5px;line-height:1.6;font-weight:300;color:#C3D9D2;max-width:440px">${e(c.issuer_sentence)}</div></div>
<div style="flex-shrink:0;width:176px;height:176px;border-radius:50%;border:2px dashed #9BE7C4;display:flex;align-items:center;justify-content:center"><div style="width:150px;height:150px;border-radius:50%;background:#F2C14E;color:#0F2E2C;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;text-align:center;padding:0 12px"><div style="font-size:10px;font-weight:600;letter-spacing:1.2px">${e(c.highlight?.label)}</div><div style="${mont};font-size:34px;font-weight:900;line-height:1;letter-spacing:-1px">${e(c.highlight?.value)}</div><div style="font-size:11px;font-weight:600;line-height:1.3">${e(c.highlight?.unit)}</div></div></div></div>
<div style="display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:20px"><div style="background:#163D3A;border-radius:18px;padding:20px 22px;display:flex;flex-direction:column;gap:14px"><div style="${mont};font-size:17px;font-weight:800;color:#FFFFFF">${e(c.points?.title)}</div>${pts}</div>
<div style="display:flex;flex-direction:column;gap:14px"><div style="${mont};font-size:17px;font-weight:800;color:#FFFFFF;padding-top:20px">${e(c.audience?.title)}</div>${aud}<div style="font-size:11.5px;line-height:1.5;font-weight:300;color:#8FB3AA">${e(c.highlight?.note)}</div></div></div>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px">${acts}</div>
<div style="flex-grow:1"></div><div style="font-size:10.5px;line-height:1.5;font-weight:300;color:#8FB3AA;margin-top:-14px">Căn cứ: ${legal(c)}.${c.footnote ? " " + e(c.footnote) : ""}</div>
<footer style="margin:0 -48px;background:#9BE7C4;color:#0F2E2C;padding:20px 48px;display:flex;align-items:center;gap:22px">${qrBox(o, c, { color: "#0F2E2C", ink: "#0F2E2C" })}<div style="display:flex;flex-direction:column;gap:6px;min-width:0;flex:1"><div style="font-size:11px;font-weight:600;letter-spacing:1.4px">LIÊN HỆ TƯ VẤN</div>${contacts(o, { name: "#0F2E2C", ink: "#1F4A46", accent: "#0F2E2C" })}<div style="font-size:11.5px;font-weight:600">${e(o.brand.website)}</div></div>
</footer></div>`;
    },
  };

  // ---------------- 4. Legal Brief đỏ rượu ----------------
  STYLES["4"] = {
    name: "Legal Brief đỏ rượu", bg: "#FBFBFA", qrColor: "#6B1E2E",
    fonts: "Source+Serif+4:opsz,wght@8..60,400;8..60,600;8..60,700&family=Source+Sans+3:wght@400;500;600;700",
    render(c, o) {
      const serif = "font-family:'Source Serif 4',Georgia,serif";
      const h2 = (t) => `<h2 style="margin:0;${serif};font-size:18px;font-weight:700">${t}</h2>`;
      return `${root("#FBFBFA", "'Source Sans 3','Segoe UI',Arial,sans-serif", "#1F1C1D", "padding:40px 52px 0")}
<div style="display:flex;justify-content:space-between;align-items:flex-end;padding-bottom:12px;border-bottom:3px double #6B1E2E"><div style="display:flex;flex-direction:column;gap:2px"><div style="${serif};font-size:26px;font-weight:700;color:#6B1E2E">Tax &amp; Legal Alert</div><div style="margin-top:6px">${thtLogo(false, 34)}</div></div><div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px;font-size:11px;color:#6E6668"><span>Số ${o.month} · Doanh nghiệp</span><span>${o.date}</span></div></div>
<div style="padding:24px 0 20px;display:flex;flex-direction:column;gap:10px;border-bottom:1px solid #D9D2D3"><div style="font-size:11.5px;font-weight:600;letter-spacing:1.4px;color:#6B1E2E">${e(String(c.doc_ref || "").toUpperCase())} · ${e(String(c.subtitle_en || "").toUpperCase())}</div><h1 style="margin:0;${serif};font-size:34px;line-height:1.18;font-weight:600;letter-spacing:-.3px">${e(c.title_line1)} ${e(lowerFirst(c.title_line2))}</h1><p style="margin:0;${serif};font-size:15px;line-height:1.6;font-style:italic;color:#4A4345">${e(c.issuer_sentence)}</p></div>
<div style="display:grid;grid-template-columns:196px minmax(0,1fr);gap:28px;padding-top:20px">
<aside style="display:flex;flex-direction:column;gap:16px"><div style="background:#6B1E2E;color:#FFFFFF;padding:16px;display:flex;flex-direction:column;gap:4px"><div style="font-size:10.5px;font-weight:600;letter-spacing:1.4px;color:#E9C9CF">${e(c.highlight?.label)}</div><div style="${serif};font-size:26px;font-weight:700;line-height:1.1">${e(c.highlight?.value)} ${e(c.highlight?.unit)}</div><div style="font-size:12px;line-height:1.45;color:#F3E3E6">${e(c.highlight?.note)}</div></div>
<div style="display:flex;flex-direction:column;gap:10px;font-size:12px;line-height:1.45"><div style="font-size:10.5px;font-weight:700;letter-spacing:1.4px;color:#6B1E2E;border-bottom:1px solid #D9D2D3;padding-bottom:5px">CĂN CỨ PHÁP LÝ</div>${(c.legal_basis || []).map((l) => `<div><b>${e(l.ref)}</b><br><span style="color:#6E6668">${e(l.desc)}</span></div>`).join("")}</div>
</aside>
<article style="display:flex;flex-direction:column;gap:16px;min-width:0">
<div style="display:flex;flex-direction:column;gap:6px">${h2("1. " + e(stripQ(c.audience?.title)))}<p style="margin:0;font-size:13px;line-height:1.6;color:#3A3436">${items(c.audience).map((it) => `<b>${e(cap(it.label))}:</b> ${e(it.text)} ${e(it.note)}`).join(" ")}</p></div>
<div style="display:flex;flex-direction:column;gap:6px">${h2("2. " + e(stripQ(c.points?.title)))}<p style="margin:0;font-size:13px;line-height:1.6;color:#3A3436">${e(c.points?.hint)}:</p><div style="display:flex;flex-direction:column;gap:7px;padding-left:14px;border-left:2px solid #6B1E2E">${items(c.points).map((it, i) => `<div style="font-size:13px;line-height:1.55;color:#3A3436"><b style="color:#6B1E2E">(${"abc"[i]})</b> <b>${e(it.title)}.</b> ${e(it.text)} ${e(it.detail)}</div>`).join("")}</div></div>
<div style="display:flex;flex-direction:column;gap:6px">${h2("3. Khuyến nghị của THT")}<p style="margin:0;font-size:13px;line-height:1.6;color:#3A3436">${e(c.recommendation)}</p></div>
</article></div>
<div style="flex-grow:1"></div>
<footer style="border-top:3px double #6B1E2E;padding:14px 0 26px;display:flex;align-items:center;gap:20px">${qrBox(o, c, { color: "#6B1E2E", ink: "#6E6668", border: "#D9D2D3" })}<div style="display:flex;flex-direction:column;gap:3px;flex:1;min-width:0"><div style="${serif};font-size:15px;font-weight:700;color:#6B1E2E">Liên hệ tư vấn</div>${contacts(o, { name: "#6B1E2E", ink: "#3A3436", accent: "#6B1E2E" })}<div style="font-size:11.5px;color:#6E6668">${e(o.brand.website)}</div></div><div style="font-size:10px;line-height:1.4;color:#8A8183;text-align:right;max-width:140px">Tài liệu mang tính tham khảo, không thay thế ý kiến tư vấn cho từng trường hợp cụ thể.</div></footer></div>`;
    },
  };

  // ---------------- 5. Infographic vàng & đen ----------------
  STYLES["5"] = {
    name: "Infographic vàng & đen", bg: "#F4F4F1", qrColor: "#1E1E24",
    fonts: "Plus+Jakarta+Sans:wght@400;500;600;700;800",
    render(c, o) {
      const d = c.decision || {};
      const arrow = (dir, label) => `<div style="text-align:center;font-size:11px;font-weight:800;line-height:1.1">${label}<br><span style="font-size:22px">${dir}</span></div>`;
      const row = "display:grid;grid-template-columns:minmax(0,1fr) 60px minmax(0,1fr);align-items:center";
      const q = (t) => `<div style="background:#1E1E24;color:#FFFFFF;border-radius:12px;padding:14px 16px;font-size:14.5px;font-weight:700;line-height:1.35">${e(t)}</div>`;
      const tops = ["#1E1E24", "#FFD23F", "#9A9AA3"];
      return `${root("#F4F4F1", "'Plus Jakarta Sans','Segoe UI',Arial,sans-serif", "#1E1E24")}
<section style="background:#FFD23F;padding:30px 48px;display:flex;flex-direction:column;gap:12px"><div style="display:flex;justify-content:space-between;align-items:center">${thtLogo(false, 36, true)}<div style="font-size:11px;font-weight:600;letter-spacing:1px;background:#1E1E24;color:#FFD23F;padding:5px 10px;border-radius:4px">${e(String(c.doc_ref || "").toUpperCase())}</div></div><h1 style="margin:0;font-size:42px;line-height:1.08;font-weight:800;letter-spacing:-1.4px;max-width:640px">${e(c.title_question)}</h1><div style="font-size:14px;line-height:1.5;font-weight:500;max-width:600px">Kiểm tra nhanh theo sơ đồ dưới đây. ${e(c.topic_short)}: ${e(c.subtitle_en)}.</div></section>
<section style="padding:26px 48px 0;display:flex;flex-direction:column;gap:10px">
<div style="${row}">${q(d.q1)}${arrow("→", "CÓ")}<div style="background:#FFFFFF;border:2px solid #1E1E24;border-radius:12px;padding:12px 16px;display:flex;flex-direction:column;gap:2px"><div style="font-size:13.5px;font-weight:700">${e(d.yes1_title)}</div><div style="font-size:12px;color:#55555E">${e(d.yes1_text)}</div></div></div>
<div style="${row}">${arrow("↓", "KHÔNG")}</div>
<div style="${row}">${q(d.q2)}${arrow("→", "CÓ")}<div style="background:#FF5C39;color:#FFFFFF;border-radius:12px;padding:12px 16px;display:flex;flex-direction:column;gap:2px"><div style="font-size:13.5px;font-weight:800">${e(d.yes2_title)}</div><div style="font-size:12px;color:#FFE9E3">${e(d.yes2_text)}</div></div></div>
<div style="${row}">${arrow("↓", "KHÔNG")}</div>
<div style="${row}"><div style="background:#FFFFFF;border:2px dashed #9A9AA3;border-radius:12px;padding:12px 16px;display:flex;flex-direction:column;gap:2px"><div style="font-size:13.5px;font-weight:700">${e(d.no_title)}</div><div style="font-size:12px;color:#55555E">${e(d.no_text)}</div></div></div></section>
<section style="padding:24px 48px 0;display:flex;flex-direction:column;gap:12px"><div style="font-size:19px;font-weight:800;letter-spacing:-.3px">${e(c.points?.title)} <span style="font-size:13px;font-weight:500;color:#55555E">${e(c.points?.hint)}</span></div><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px">${items(c.points).map((it, i) => `<div style="background:#FFFFFF;border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:6px;border-top:6px solid ${tops[i]}"><div style="font-size:28px;font-weight:800;line-height:1;letter-spacing:-1px">${e(it.badge)}</div><div style="font-size:13px;font-weight:700">${e(it.title)}</div><div style="font-size:11.5px;line-height:1.5;color:#55555E">${e(it.detail)}</div></div>`).join("")}</div></section>
<section style="padding:18px 48px 0"><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));background:#1E1E24;color:#FFFFFF;border-radius:12px">${(c.facts || []).map((f, i, a) => `<div style="padding:14px 16px;display:flex;flex-direction:column;gap:2px;${i < a.length - 1 ? "border-right:1px solid #3A3A44" : ""}"><span style="font-size:10.5px;font-weight:700;letter-spacing:1px;color:#FFD23F">${e(f.label)}</span><span style="font-size:18px;font-weight:800">${e(f.value)}</span><span style="font-size:11px;color:#B8B8C2">${e(f.note)}</span></div>`).join("")}</div></section>
<div style="flex-grow:1"></div>
<footer style="background:#FFFFFF;border-top:6px solid #FFD23F;padding:18px 48px 20px;display:flex;align-items:center;gap:22px">${qrBox(o, c, { color: "#1E1E24", ink: "#55555E", border: "#1E1E24" })}<div style="display:flex;flex-direction:column;gap:5px;min-width:0;flex:1"><div style="font-size:11px;font-weight:800;letter-spacing:1.4px;color:#55555E">LIÊN HỆ TƯ VẤN</div>${contacts(o, { name: "#1E1E24", ink: "#3A3A44", accent: "#FF5C39" })}<div style="font-size:11.5px;color:#55555E">${e(o.brand.website)}</div></div>
</footer></div>`;
    },
  };

  // ---------------- 6. Trang vở viết tay ----------------
  const PAPER = "#FDFCF6";
  const paperBg = (margin = 74) => `${PAPER};background-image:linear-gradient(90deg,transparent ${margin}px,#F0A3A3 ${margin}px,#F0A3A3 ${margin + 2}px,transparent ${margin + 2}px),repeating-linear-gradient(180deg,transparent 0,transparent 27px,#D3DFF1 27px,#D3DFF1 28px)`;
  const holes = () => [150, 560, 970].map((y) => `<div style="position:absolute;left:24px;top:${y}px;width:20px;height:20px;border-radius:50%;background:#E9E6DA;box-shadow:inset 1px 2px 3px rgba(0,0,0,.18)"></div>`).join("");
  STYLES["6"] = {
    name: "Trang vở viết tay", bg: PAPER, qrColor: "#1F2A44",
    fonts: "Patrick+Hand&family=Pangolin",
    render(c, o) {
      const ink = "#1F3A8A", pen = "#C0392B", pencil = "#4B5563", hand = "font-family:'Pangolin','Patrick Hand',cursive";
      const hi = (t) => `<span style="background:linear-gradient(180deg,transparent 55%,#FFE45C 55%,#FFE45C 92%,transparent 92%);padding:0 3px">${t}</span>`;
      const h2 = (n, t) => `<div style="${hand};font-size:21px;color:${ink};display:flex;align-items:baseline;gap:8px"><span style="color:${pen}">${n}</span><span style="text-decoration:underline wavy ${pen};text-decoration-thickness:1.5px;text-underline-offset:5px">${e(t)}</span></div>`;
      const aud = items(c.audience).map((it) => `<div style="display:flex;gap:10px;align-items:flex-start"><div style="flex-shrink:0;width:17px;height:17px;border:2px solid ${ink};border-radius:3px;margin-top:3px;position:relative">${it.emphasis ? `<span style="position:absolute;left:1px;top:-9px;font-size:22px;color:${pen};${hand}">✓</span>` : ""}</div><div style="font-size:16.5px;line-height:1.35"><b style="color:${ink};font-weight:400;${hand}">${e(it.label)}:</b> ${e(it.text)} <span style="color:${pen}">${e(it.note)}</span></div></div>`).join("");
      const pts = items(c.points).map((it, i) => `<div style="display:flex;gap:12px;align-items:flex-start"><div style="flex-shrink:0;width:30px;height:30px;border:2px solid ${pen};border-radius:50% 45% 52% 48%;color:${pen};${hand};font-size:18px;display:flex;align-items:center;justify-content:center;transform:rotate(-6deg)">${i + 1}</div><div style="display:flex;flex-direction:column;gap:1px"><div style="${hand};font-size:18px;color:${ink};line-height:1.25">${e(it.title)}</div><div style="font-size:16px;line-height:1.35">${e(it.text)}</div><div style="font-size:14.5px;line-height:1.35;color:${pencil}">${e(it.detail)}</div></div></div>`).join("");
      const acts = items(c.actions).map((it) => `<div style="display:flex;gap:8px;align-items:flex-start"><span style="${hand};font-size:22px;line-height:1;color:${pen}">➜</span><div style="font-size:16px;line-height:1.35"><b style="${hand};font-weight:400;color:${ink}">${e(it.title)}</b> – ${e(it.text)}</div></div>`).join("");
      const hl = c.highlight || {};
      return `${root(paperBg(), "'Patrick Hand','Segoe Print',cursive", "#1F2A44", "position:relative;padding:34px 46px 0 100px;gap:14px")}${holes()}
<div style="display:flex;justify-content:space-between;align-items:center;font-size:15px;color:${pencil}">${thtLogo(false, 38)}<span>Ghi chú pháp lý · ${o.month}</span></div>
<div style="display:flex;gap:22px;align-items:flex-start">
<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:8px">
<div style="align-self:flex-start;background:rgba(255,206,84,.55);padding:3px 14px;transform:rotate(-2deg);font-size:15px;letter-spacing:.5px;color:#5B4300">${e(c.doc_ref)}</div>
<h1 style="margin:0;${hand};font-weight:400;font-size:38px;line-height:1.15;color:${ink}">${e(c.title_line1)}<br>${hi(e(c.title_line2))}</h1>
<div style="font-size:17px;line-height:1.35;color:${pencil}">${e(c.issuer_sentence)}</div></div>
<div style="flex-shrink:0;width:190px;background:#FFF29A;padding:16px 16px 18px;transform:rotate(2.5deg);box-shadow:3px 6px 14px rgba(0,0,0,.16);display:flex;flex-direction:column;gap:3px;margin-top:6px">
<div style="font-size:14px;color:#6B5B00">📌 ${e(hl.label)}</div><div style="${hand};font-size:36px;line-height:1.05;color:${pen}">${e(hl.value)}</div><div style="${hand};font-size:18px;color:#1F2A44">${e(hl.unit)}</div><div style="font-size:14px;line-height:1.3;color:#4B4000">${e(hl.note)}</div></div></div>
<section style="display:flex;flex-direction:column;gap:7px">${h2("①", c.audience?.title)}<div style="display:flex;flex-direction:column;gap:6px;padding-left:4px">${aud}</div></section>
<section style="display:flex;flex-direction:column;gap:8px">${h2("②", c.points?.title)}${c.points?.hint ? `<div style="font-size:14.5px;color:${pencil};margin-top:-4px">(${e(c.points.hint)})</div>` : ""}<div style="display:flex;flex-direction:column;gap:9px;padding-left:4px">${pts}</div></section>
<section style="display:flex;flex-direction:column;gap:7px">${h2("③", c.actions?.title || "Việc cần làm")}<div style="display:flex;flex-direction:column;gap:5px;padding-left:4px">${acts}</div></section>
<div style="flex-grow:1"></div><div style="font-size:13.5px;line-height:1.4;color:${pencil}">Căn cứ: ${legal(c)}.${c.footnote ? " " + e(c.footnote) : ""}</div>
<footer style="margin:0 -46px 0 -100px;padding:14px 46px 18px 100px;border-top:2px dashed #9DB3D6;display:flex;align-items:center;gap:22px;background:rgba(253,252,246,.92)">${qrBox(o, c, { color: "#1F2A44", ink: pencil, border: "#C9D6EA" })}<div style="display:flex;flex-direction:column;gap:6px;min-width:0;flex:1"><div style="${hand};font-size:17px;color:${ink}">Liên hệ tư vấn · <span style="font-size:14px;color:${pencil}">${e(o.brand.website)}</span></div>${contacts(o, { name: ink, ink: "#1F2A44", accent: pen, size: 13 })}</div></footer></div>`;
    },
  };

  // ---------------- 7–9. Bộ mẫu THT 2026 (nền trắng, than chì, điểm nhấn vàng–xanh–đỏ) ----------------
  const K = { ink: "#23272D", muted: "#5B626B", line: "#E3E1DC", gold: "#F7A933", green: "#009A57", red: "#E0242B", dark: "#C9CDD2" };
  const KF = "'Inter',Arial,sans-serif", KFONTS = "Inter:wght@400;500;600;700;800";
  const tri = (w, h) => `<div style="display:flex;flex-shrink:0;width:${w};height:${h}px">${[K.gold, K.green, K.red].map((x) => `<div style="flex:1;background:${x}"></div>`).join("")}</div>`;
  const txt = (s) => String(s ?? "").trim();
  const kHead = (c, o, label, body = "") => {
    const en = c.bilingual_off || o.bilingual === false ? "" : txt(c.en?.title) || txt(c.subtitle_en);
    return `<header style="background:${K.ink};color:#FFFFFF;padding:42px 56px 30px;display:flex;flex-direction:column">
<div style="font-size:13px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${K.dark}">${label}</div>
<h1 style="margin:16px 0 0;font-size:40px;line-height:1.14;font-weight:700;letter-spacing:-.02em">${esc(c.title_line1)}${txt(c.title_line2) ? `<br>${esc(c.title_line2)}` : ""}</h1>
${en ? `<div lang="en" style="margin-top:12px;font-size:17px;line-height:1.35;font-style:italic;color:${K.dark}">${esc(en)}</div>` : ""}${body}</header>${tri("100%", 8)}`;
  };
  const kH2 = (s) => `<h2 style="margin:0;font-size:24px;line-height:1.25;font-weight:700;letter-spacing:-.02em">${e(s)}</h2>`;
  const kCol = (color, title, body) => `<div style="border-top:2px solid ${color};padding-top:12px;min-width:0"><div style="font-size:${body.big || 17}px;line-height:1.25;font-weight:700;letter-spacing:-.01em;overflow-wrap:anywhere">${title}</div>${body.html}</div>`;
  const kText = (s, top = 6) => (txt(s) ? `<div style="margin-top:${top}px;font-size:15.5px;line-height:1.45;color:${K.muted}">${e(s)}</div>` : "");
  const kActions = (c) => `<section style="display:flex;flex-direction:column;gap:12px">${kH2(c.actions?.title || "Việc cần làm ngay")}<div style="display:flex;flex-direction:column;gap:11px">${items(c.actions).map((it, i) => `<div style="display:flex;gap:12px;font-size:17px;line-height:1.4"><b style="flex-shrink:0;width:18px">${i + 1}.</b><div style="min-width:0"><b>${e(it.title)}</b>${txt(it.text) ? `<div style="font-size:15.5px;color:${K.muted}">${e(it.text)}</div>` : ""}</div></div>`).join("")}</div></section>`;
  const kNote = (c) => `<div style="font-size:12.5px;line-height:1.5;color:${K.muted}">${txt(c.footnote) ? e(txt(c.footnote).replace(/[.\s]*$/, ".")) + " " : ""}${legal(c) ? `Căn cứ: ${legal(c)}. ` : ""}Thông tin tham khảo, không thay thế ý kiến tư vấn cho từng trường hợp.</div>`;
  // Logo đầy đủ chỉ in 1 lần ở trang đầu; QR 92px để quét được từ điện thoại
  const kFoot = (o, { logo = true, qr = true, page = "" } = {}) => `<footer style="margin:0 56px;padding:18px 0 26px;border-top:1px solid ${K.line};display:flex;align-items:center;gap:26px">${logo ? `<div style="flex-shrink:0">${thtLogo(false, 56)}</div>` : ""}<div style="flex:1;min-width:0;font-size:13px;line-height:1.5">${offices(o).map((f) => `<div>${esc(String(f.name).replace(/^(Trụ sở chính|Chi nhánh) /, ""))} · ${esc(f.addr)}</div><div><b>${esc(f.phone)}</b> · ${esc(f.email)}</div>`).join("")}<div>${esc(o.brand?.website || "thtaudit.com.vn")}${page ? ` · Trang ${page}` : ""}</div></div>${qr && o.qr ? `<div style="flex-shrink:0;line-height:0">${o.qr(92, K.ink)}</div>` : ""}</footer>`;
  const kRoot = () => root("#FFFFFF", KF, K.ink);
  const kMain = (body, gap = 28) => `<main style="flex-grow:1;padding:28px 56px 18px;display:flex;flex-direction:column;gap:${gap}px">${body}<div style="flex-grow:1"></div></main>`;
  // Bậc thang tỷ lệ/mức: cùng đơn vị thì cột cao thấp theo số, khác đơn vị thì cột bằng nhau
  const stepsOf = (c) => (Array.isArray(c.steps?.items) ? c.steps.items : []).filter((x) => txt(x?.value) && txt(x?.label)).slice(0, 4);
  const stepNums = (list) => {
    const p = list.map((x) => txt(x.value).match(/^(\d+(?:\.\d{3})*(?:,\d+)?)\s*(\D*)$/));
    return p.every(Boolean) && new Set(p.map((m) => m[2].trim())).size === 1 ? p.map((m) => Number(m[1].replace(/\./g, "").replace(",", "."))) : null;
  };
  const kGrid = (n, gap = 16) => `display:grid;grid-template-columns:repeat(${n},minmax(0,1fr));gap:${gap}px`;
  const bigSize = (s, sizes) => { const n = txt(s).length; return n <= 5 ? sizes[0] : n <= 10 ? sizes[1] : n <= 16 ? sizes[2] : sizes[3]; };
  function kBig(c) {
    const h = c.highlight || {}, parts = txt(h.value).split(/\s*(?:→|->)\s*/).filter(Boolean);
    const val = parts.map((p, i) => `<span${i === parts.length - 1 ? ` style="color:${K.gold}"` : ""}>${esc(p)}</span>`).join(`<span style="font-weight:600;margin:0 .18em">→</span>`);
    return `${txt(h.label) ? `<div style="margin-top:24px;font-size:15px;font-weight:600;color:${K.dark}">${e(h.label)}</div>` : ""}<div style="margin-top:${txt(h.label) ? 4 : 18}px;font-size:${bigSize(h.value, [112, 100, 68, 44])}px;line-height:1.08;font-weight:700;letter-spacing:-.04em">${val}</div>
<div style="margin-top:12px;font-size:18px;line-height:1.4">${txt(h.unit) ? `<b>${e(h.unit)}</b>` : ""}${txt(h.note) ? `<div style="color:${K.dark};font-size:16px">${e(h.note)}</div>` : ""}</div>`;
  }

  STYLES["7"] = {
    name: "THT Cảnh báo hạn", bg: "#FFFFFF", qrColor: K.ink, fonts: KFONTS,
    render(c, o) {
      const cols = (c.facts || []).slice(0, 3).map((f, i) => kCol([K.gold, K.red, K.green][i], esc(f.value), { big: bigSize(f.value, [26, 26, 21, 18]), html: kText([f.label, f.note].map(txt).filter(Boolean).join(": ")) }));
      return `${kRoot()}${kHead(c, o, `Cảnh báo hạn · ${esc(o.month)}`, kBig(c))}${kMain(`<div style="${kGrid(3, 22)}">${cols.join("")}</div>${kActions(c)}`, 34)}<div style="padding:0 56px 16px">${kNote(c)}</div>${kFoot(o)}</div>`;
    },
  };

  STYLES["8"] = {
    name: "THT Giải thích quy định", bg: "#FFFFFF", qrColor: K.ink, fonts: KFONTS,
    render(c, o) {
      const st = stepsOf(c), nums = stepNums(st), max = nums ? Math.max(...nums) : 0, top = nums ? nums.indexOf(max) : st.length - 1;
      const bars = st.length >= 2 ? `<div style="${kGrid(st.length)};margin-top:22px;align-items:end">${st.map((x, i) => `<div style="min-width:0"><div style="font-size:${bigSize(x.value, [44, 30, 22, 18])}px;line-height:1.1;font-weight:700;letter-spacing:-.03em;${i === top ? `color:${K.gold}` : ""}">${esc(x.value)}</div><div style="margin-top:8px;height:${nums && max ? Math.max(8, Math.round(92 * nums[i] / max)) : 14}px;background:${i === top ? K.gold : K.muted}"></div></div>`).join("")}</div>
<div style="${kGrid(st.length)};margin-top:8px;font-size:14.5px;line-height:1.35">${st.map((x) => `<div>${esc(x.label)}</div>`).join("")}</div>${txt(c.steps.title) ? `<div style="margin-top:14px;font-size:16px;line-height:1.4;color:${K.dark}">${esc(c.steps.title)}</div>` : ""}` : kBig(c);
      const cols = items(c.points).map((it, i) => kCol([K.gold, K.green, K.red][i], e(it.title), { html: kText(it.text) + kText(it.detail, 4) }));
      return `${kRoot()}${kHead(c, o, `Giải thích quy định · ${esc(c.doc_ref)}`, bars)}${kMain(`<section style="display:flex;flex-direction:column;gap:16px">${kH2(c.points?.title)}<div style="${kGrid(3, 22)}">${cols.join("")}</div></section>${kActions(c)}`)}<div style="padding:0 56px 16px">${kNote(c)}</div>${kFoot(o)}</div>`;
    },
  };

  // Sơ đồ có/không: ưu tiên flow (2–3 câu); chưa có thì suy từ decision (CÓ → ô bên phải, KHÔNG → câu sau)
  function flowOf(c) {
    const f = c.flow, q = (Array.isArray(f?.items) ? f.items : []).filter((x) => txt(x?.q) && txt(x?.side_title)).slice(0, 3);
    if (q.length >= 2 && txt(f.end_title)) return { items: q.map((x) => ({ ...x, yes: x.side_when === "CÓ" })), end_title: f.end_title, end_text: f.end_text };
    const d = c.decision || {};
    if (!["q1", "yes1_title", "q2", "yes2_title", "no_title"].every((k) => txt(d[k]))) return null;
    return { items: [1, 2].map((n) => ({ q: d["q" + n], yes: true, side_title: d[`yes${n}_title`], side_text: d[`yes${n}_text`] })), end_title: d.no_title, end_text: d.no_text };
  }
  STYLES["9"] = {
    name: "THT Sơ đồ có/không", bg: "#FFFFFF", qrColor: K.ink, fonts: KFONTS,
    render(c, o) {
      const f = flowOf(c);
      if (!f) return STYLES["8"].render(c, o);   // thiếu câu hỏi thì không in sơ đồ trống
      const word = (yes) => (yes ? "CÓ" : "KHÔNG"), col = (yes) => (yes ? K.green : K.red);
      const right = (yes) => `<div style="color:${col(yes)};font-size:13px;font-weight:700;text-align:center">${word(yes)}<svg width="76" height="12" viewBox="0 0 76 12" style="display:block;margin-top:3px"><path d="M0 6H66" stroke="${col(yes)}" stroke-width="2"/><path d="M65 1l11 5-11 5z" fill="${col(yes)}"/></svg></div>`;
      const down = (yes) => `<div style="width:348px;display:flex;justify-content:center;padding:3px 0"><div style="position:relative;color:${col(yes)};font-size:13px;font-weight:700"><svg width="12" height="38" viewBox="0 0 12 38" style="display:block"><path d="M6 0V29" stroke="${col(yes)}" stroke-width="2"/><path d="M1 28l5 10 5-10z" fill="${col(yes)}"/></svg><span style="position:absolute;left:22px;top:9px">${word(yes)}</span></div></div>`;
      const rows = f.items.map((x, i) => `<div style="display:grid;grid-template-columns:348px 76px minmax(0,1fr);gap:0 14px;align-items:center"><div style="border:1.5px solid ${K.ink};box-sizing:border-box;padding:16px 18px;min-height:98px;display:flex;gap:14px;align-items:flex-start"><b style="font-size:27px;line-height:1">${i + 1}</b><div style="font-size:17px;line-height:1.42;font-weight:500">${e(x.q)}</div></div>${right(x.yes)}<div><div style="font-size:17px;line-height:1.3;font-weight:700">${e(x.side_title)}</div>${kText(x.side_text, 4)}</div></div>${down(!x.yes)}`).join("");
      const st = stepsOf(c);
      const end = `<div style="background:${K.ink};color:#FFFFFF;padding:22px 24px;display:grid;grid-template-columns:${st.length >= 2 ? "minmax(0,1fr) minmax(0,1.45fr)" : "minmax(0,1fr)"};gap:24px;align-items:center"><div><div style="font-size:23px;line-height:1.25;font-weight:700;color:${K.gold}">${e(f.end_title)}</div>${txt(f.end_text) ? `<div style="margin-top:6px;font-size:15px;line-height:1.45;color:${K.dark}">${e(f.end_text)}</div>` : ""}</div>${st.length >= 2 ? `<div style="${kGrid(st.length, 12)}">${st.map((x, i) => `<div style="min-width:0"><div style="font-size:${bigSize(x.value, [30, 21, 17, 15])}px;font-weight:700;letter-spacing:-.02em;${i === st.length - 1 ? `color:${K.gold}` : ""}">${esc(x.value)}</div><div style="margin-top:4px;font-size:13px;line-height:1.35;color:${K.dark}">${esc(x.label)}</div></div>`).join("")}</div>` : ""}</div>`;
      return `${kRoot()}${kHead(c, o, `Sơ đồ có / không · ${esc(c.doc_ref)}`)}${kMain(`<div>${rows}${end}</div>`)}<div style="padding:0 56px 16px">${kNote(c)}</div>${kFoot(o)}</div>`;
    },
  };

  function renderExtraTHT(page, index, total, c, o) {
    const last = index === total - 1;
    const secs = (page.sections || []).map((s) => `<section style="border-top:2px solid ${K.ink};padding-top:14px"><h2 style="margin:0;font-size:20px;line-height:1.3;font-weight:700;letter-spacing:-.01em">${e(s.heading)}</h2>${(s.items || []).map((it, i) => `<div style="display:flex;gap:12px;padding:10px 0;font-size:16px;line-height:1.45;${i ? `border-top:1px solid ${K.line}` : ""}"><span style="flex-shrink:0">•</span><div style="min-width:0">${e(it)}</div></div>`).join("")}</section>`).join("");
    return `${kRoot()}<div style="margin:0 56px;padding:40px 0 12px;border-bottom:1px solid ${K.ink};display:flex;justify-content:space-between;gap:20px;font-size:13px;color:${K.muted}"><span>${esc([c.doc_ref, c.topic_short].map(txt).filter(Boolean).join(" · "))}</span><span style="white-space:nowrap">${esc(o.month)}</span></div>
<div style="padding:28px 56px 0">${tri("96px", 6)}<h1 style="margin:14px 0 0;font-size:32px;line-height:1.2;font-weight:700;letter-spacing:-.02em">${e(page.title)}</h1>${txt(page.subtitle) ? `<div style="margin-top:8px;font-size:16px;color:${K.muted}">${e(page.subtitle)}</div>` : ""}</div>
${kMain(secs, 22)}${kFoot(o, { logo: false, qr: last, page: `${index + 1}/${total}` })}</div>`;
  }

  // ---------------- Continuation pages (trang 2, 3) in each style's palette ----------------
  const TOKENS = {
    "1": { bg: "#FFFFFF", ink: "#172B3B", muted: "#3B4C5A", accent: "#FC5A1B", soft: "#FFF6F2", head: "#172B3B", headInk: "#FFFFFF", headMuted: "#C9D3DB", card: "#FFFFFF", line: "#E6EAEE", font: "'Inter','Segoe UI',Arial,sans-serif", display: "'Inter','Segoe UI',Arial,sans-serif", foot: "#172B3B", footInk: "#C9D3DB", footStrong: "#FFFFFF", qr: "#172B3B" },
    "2": { bg: "#FFFFFF", ink: "#0E1116", muted: "#3A4150", accent: "#2345F5", soft: "#EEF1FF", head: "#FFFFFF", headInk: "#0E1116", headMuted: "#5A6273", card: "#FFFFFF", line: "#D4D8E0", font: "'IBM Plex Sans','Segoe UI',Arial,sans-serif", display: "'IBM Plex Sans','Segoe UI',Arial,sans-serif", foot: "#0E1116", footInk: "#C8CCD6", footStrong: "#FFFFFF", qr: "#0E1116", rule: true },
    "3": { bg: "#0F2E2C", ink: "#E8F3EF", muted: "#C3D9D2", accent: "#9BE7C4", soft: "#163D3A", head: "#0F2E2C", headInk: "#FFFFFF", headMuted: "#8FB3AA", card: "#163D3A", line: "#2E5C57", font: "'Lexend','Segoe UI',Arial,sans-serif", display: "'Montserrat',sans-serif", foot: "#9BE7C4", footInk: "#0F2E2C", footStrong: "#0F2E2C", qr: "#0F2E2C" },
    "4": { bg: "#FBFBFA", ink: "#1F1C1D", muted: "#3A3436", accent: "#6B1E2E", soft: "#F4ECEE", head: "#FBFBFA", headInk: "#1F1C1D", headMuted: "#6E6668", card: "#FFFFFF", line: "#D9D2D3", font: "'Source Sans 3','Segoe UI',Arial,sans-serif", display: "'Source Serif 4',Georgia,serif", foot: "#FBFBFA", footInk: "#3A3436", footStrong: "#6B1E2E", qr: "#6B1E2E", rule: true },
    "5": { bg: "#F4F4F1", ink: "#1E1E24", muted: "#55555E", accent: "#1E1E24", soft: "#FFD23F", head: "#FFD23F", headInk: "#1E1E24", headMuted: "#3A3A44", card: "#FFFFFF", line: "#E2E2DC", font: "'Plus Jakarta Sans','Segoe UI',Arial,sans-serif", display: "'Plus Jakarta Sans','Segoe UI',Arial,sans-serif", foot: "#FFFFFF", footInk: "#3A3A44", footStrong: "#1E1E24", qr: "#1E1E24" },
    "6": { bg: paperBg(48), ink: "#1F2A44", muted: "#374151", accent: "#C0392B", soft: "#FFF29A", head: "transparent", headInk: "#1F3A8A", headMuted: "#4B5563", card: "rgba(255,255,255,.55)", line: "#C9D6EA", font: "'Patrick Hand','Segoe Print',cursive", display: "'Pangolin','Patrick Hand',cursive", foot: "transparent", footInk: "#1F2A44", footStrong: "#1F3A8A", qr: "#1F2A44", rule: true },
  };

  function renderExtra(style, page, index, total, c, o) {
    if (!TOKENS[style]) return renderExtraTHT(page, index, total, c, o);
    const t = TOKENS[style];
    const ruleHead = t.rule ? `border-bottom:${style === "4" ? "3px double " + t.accent : "2px solid " + t.ink};` : "";
    const secs = (page.sections || []).map((s, i) => `<section style="background:${t.card};border:1px solid ${t.line};border-radius:${style === "4" || style === "2" ? 0 : 12}px;padding:16px 18px;display:flex;flex-direction:column;gap:10px">
<div style="display:flex;align-items:center;gap:10px"><div style="flex-shrink:0;width:30px;height:30px;border-radius:${style === "2" ? 0 : 50}%;background:${style === "5" ? "#FFD23F" : t.accent};color:${style === "3" || style === "5" ? "#0F2E2C" : "#FFFFFF"};font-weight:800;font-size:14px;display:flex;align-items:center;justify-content:center">${i + 1}</div><div style="font-family:${t.display};font-size:17px;font-weight:700;color:${style === "3" ? "#FFFFFF" : t.ink}">${e(s.heading)}</div></div>
<div style="display:grid;grid-template-columns:${(s.items || []).length > 3 ? "repeat(2,minmax(0,1fr))" : "minmax(0,1fr)"};gap:8px 20px">${(s.items || []).map((it) => `<div style="display:flex;gap:9px;font-size:13px;line-height:1.55;color:${t.muted}"><span style="color:${style === "5" ? "#FF5C39" : t.accent};font-weight:800">•</span><span>${e(it)}</span></div>`).join("")}</div></section>`).join("");
    const last = index === total - 1;
    return `${root(t.bg, t.font, t.ink)}
<header style="background:${t.head};padding:22px 48px 20px;display:flex;flex-direction:column;gap:12px;${ruleHead}">
<div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;letter-spacing:1.3px">${thtLogo(false, 30, true)}<span style="color:${t.headMuted}">${e(String(c.doc_ref || "").toUpperCase())} · TRANG ${index + 1}/${total}</span></div>
<h1 style="margin:0;font-family:${t.display};font-size:28px;line-height:1.2;font-weight:800;letter-spacing:-.4px;color:${t.headInk}">${e(page.title)}</h1>
${page.subtitle ? `<div style="font-size:13.5px;font-weight:600;color:${style === "1" ? "#FC5A1B" : t.headMuted}">${e(page.subtitle)}</div>` : ""}
</header>
<main style="padding:22px 48px 0;display:flex;flex-direction:column;gap:16px;flex-grow:1">${secs}</main>
<footer style="margin-top:16px;background:${t.foot};padding:16px 48px;display:flex;align-items:center;gap:20px;${t.foot === t.bg || t.foot === "#FFFFFF" ? `border-top:${style === "5" ? "6px solid #FFD23F" : "3px double " + t.accent}` : ""}">
${last ? qrBox(o, null, { color: t.qr, ink: t.footInk, border: t.foot === "#FFFFFF" || t.foot === t.bg ? t.line : "" }) : ""}<div style="display:flex;flex-direction:column;gap:5px;min-width:0;flex:1"><div style="font-size:11px;font-weight:700;letter-spacing:1.4px;color:${style === "1" ? "#FC5A1B" : t.footStrong}">LIÊN HỆ TƯ VẤN</div>${contacts(o, { name: t.footStrong, ink: t.footInk, accent: style === "1" ? "#FC5A1B" : style === "5" ? "#FF5C39" : t.footStrong, size: 11 })}</div>
${last ? "" : `<div style="flex-shrink:0;font-size:12px;font-weight:700;color:${t.footStrong}">${index + 1}/${total}</div>`}
</footer></div>`;
  }

  const pageCount = (c) => 1 + Math.min(2, (c.extra_pages || []).length);
  function renderPage(style, c, o, index) {
    BI = c && c.en && !c.bilingual_off && (!o || o.bilingual !== false) ? biMap(c) : null;
    try {
      if (index === 0) return STYLES[style].render(c, o);
      return renderExtra(style, c.extra_pages[index - 1], index, pageCount(c), c, o);
    } finally { BI = null; }
  }

  const fontsHref = (style) => `https://fonts.googleapis.com/css2?family=${STYLES[style].fonts}&display=swap`;
  globalThis.THTTemplates = { STYLES, TOKENS, fontsHref, renderPage, pageCount, thtLogo, OFFICES };
})();
