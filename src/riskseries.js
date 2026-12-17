// Chuỗi video "Rủi ro thuế theo ngành" – mỗi tập 1 rủi ro thuế hay gặp của 1 ngành cụ thể, video có giọng đọc.
// Mỗi ngày bot đưa 1 tập vào kho ứng viên (điểm 8) để Tổng biên tập chọn; /ruiro để làm ngay 1 tập.
// Chủ đề lấy lần lượt từ danh sách; hết danh sách thì quay vòng (có thể thêm bằng biến RISK_TOPICS, mỗi dòng "Ngành | Rủi ro").
export const RISK_TOPICS = [
  ["Xây dựng", "Thuê thợ thời vụ: khấu trừ 10% thuế TNCN và hồ sơ để chi phí được trừ"],
  ["Xây dựng", "Công trình ngoại tỉnh: khai, nộp thuế GTGT vãng lai"],
  ["Thương mại", "Hàng tồn kho chênh lệch giữa sổ sách và thực tế"],
  ["Nhà hàng, ăn uống", "Doanh thu bán lẻ không xuất hóa đơn cho khách"],
  ["Vận tải", "Chi phí nhiên liệu vượt định mức, xe đứng tên cá nhân"],
  ["Dịch vụ, tư vấn", "Chi phí thuê nhà, thuê xe của giám đốc"],
  ["Sản xuất", "Định mức nguyên vật liệu và hàng hao hụt"],
  ["Mọi ngành", "Mua hàng của hộ kinh doanh, cá nhân không có hóa đơn"],
  ["Mọi ngành", "Hóa đơn đầu vào của doanh nghiệp bỏ trốn"],
  ["Hộ kinh doanh", "Chuyển từ thuế khoán sang tự kê khai năm 2026"],
  ["Mọi ngành", "Chi tiền mặt cho hóa đơn giá trị lớn"],
  ["Bất động sản", "Ghi giá chuyển nhượng thấp hơn thực tế"],
];

function topics(env) {
  const extra = String(env.RISK_TOPICS || "").split("\n").map((l) => l.split("|").map((s) => s.trim())).filter((x) => x[0] && x[1]);
  return extra.length ? extra : RISK_TOPICS;
}

// Tập kế tiếp (chưa đánh dấu đã làm – chỉ đánh dấu khi bài thật sự được chọn)
export async function nextRiskTopic(env, kvGet) {
  const list = topics(env);
  const n = Number((await kvGet(env, "series:risk:n")) || 0);
  const [industry, risk] = list[n % list.length];
  return { ep: n + 1, industry, risk };
}
export async function markRiskTopicUsed(env, kvGet, kvSet) {
  const n = Number((await kvGet(env, "series:risk:n")) || 0);
  await kvSet(env, "series:risk:n", String(n + 1));
}

export function riskSeriesNote(t) {
  return `CHUỖI VIDEO "RỦI RO THUẾ THEO NGÀNH" – Tập ${t.ep}
Ngành: ${t.industry}
Rủi ro: ${t.risk}

Soạn 1 bài chia sẻ kinh nghiệm thực tế của THT về rủi ro thuế trên (định dạng video bản tin có giọng đọc, khoảng 60–90 giây, kèm poster và bài Facebook):
- story_hook: câu MỞ ĐẦU 3 GIÂY gây tò mò – một câu hỏi hoặc một con số đối lập, tối đa 12 từ, nói thẳng vào người làm ngành ${t.industry} (vd "Trả thợ 4,9 triệu và 5 triệu – khác nhau cả một khoản thuế!").
- title_line1/title_line2: tên rủi ro, có con số nếu có.
- points (3 ý, đúng thứ tự): (1) Tình huống doanh nghiệp ngành này hay làm; (2) Rủi ro: sai ở đâu, căn cứ quy định HIỆN HÀNH (số hiệu văn bản), hậu quả (truy thu, phạt, loại chi phí); (3) Lưu ý quan trọng nhất.
- actions: 3 việc nên làm ngay, bắt đầu bằng động từ.
- facebook_caption: mở bằng câu hook, kết bằng câu hỏi "Doanh nghiệp anh/chị đã gặp tình huống này chưa?", thêm hashtag #RuiRoThue và hashtag ngành.
- Dùng tìm kiếm web kiểm chứng quy định đang có hiệu lực (năm 2026); số hiệu, ngày, con số nào không chắc thì bỏ hoặc ghi vào uncertain, không bịa.
- Đây là kinh nghiệm chia sẻ chung, không phải tư vấn cho trường hợp cụ thể; không nêu tên khách hàng thật.`;
}
