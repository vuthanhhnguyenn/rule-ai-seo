# Thiết kế: Bộ RULE cho mọi bước AI (bản nháp)

Ngày: 2026-12-03 · Trạng thái: nháp, chờ người dùng duyệt · Làm sau base, trước giai đoạn C

## 1. Mục đích

Mỗi lần tool chạy, mọi chỗ AI tham gia đều phải đi qua một bộ quy tắc. Người dùng quyết định bộ quy tắc, và đã nêu bốn yêu cầu gốc:

1. Bài viết không mang văn AI. Rule lấy theo tinh thần các skill humanize, anti-ai-writing và chống AI slop.
2. Dàn ý phải theo bộ quy tắc chuẩn (người dùng giao Claude soạn).
3. Viết bám tuyệt đối theo dàn ý.
4. Không có phần thừa: icon, emoji, mục tự thêm ngoài dàn ý.

Người dùng cũng yêu cầu **bước nào có AI làm thì bước đó phải có rule**. Tài liệu này phủ toàn bộ các bước như vậy.

## 2. Cách một rule hoạt động

Mỗi rule có các trường sau:

| Trường | Ý nghĩa |
|---|---|
| `id` | Ví dụ `G-01` (rule chung), `OL-05` (rule dàn ý) |
| `scope` | Các bước áp dụng |
| `enforce` | `prompt`: đưa vào prompt. `check`: code chấm. `judge`: một lượt AI riêng chấm. Một rule có thể dùng nhiều cách cùng lúc |
| `level` | `block`: không đạt thì phải sửa, không cho qua bước tiếp. `warn`: hiện cho người duyệt xem |
| `params` | Ngưỡng hoặc danh sách cấu hình được (từ cấm, độ dài…) |

Cách chạy:

- **Đầu mỗi lần chạy**, tool nạp phiên bản rule set hiện tại và ghi `ruleSetVersion` vào lần chạy đó. Sửa rule giữa chừng không làm ảnh hưởng lần đang chạy.
- **Kiểm tra trước khi chạy (preflight)**, gồm các rule `PF-*` ở mục 3. Thiếu dữ liệu nền thì báo ngay, không để chạy xong mới phát hiện.
- Mỗi đầu ra của AI được lưu kèm kết quả chấm từng rule (đạt / không đạt / lý do). UI hiện danh sách rule không đạt.
- Rule `block` không đạt → tool gửi lại cho AI sửa riêng phần lỗi, tối đa 2 lần. Vẫn không đạt thì dừng và hiện cho người dùng.
- Ưu tiên `check` (code, chắc chắn, không tốn tiền). Rule nào code không đo được mới dùng `judge`, và `judge` mặc định chỉ ở mức `warn`.
- Rule set được sửa trong tool và có lịch sử phiên bản. Phần trình bày dưới đây là bộ mặc định.

## 3. Kiểm tra trước khi chạy (PF)

| id | Rule | Level |
|---|---|---|
| PF-01 | Nhóm sản phẩm được chọn có ít nhất 1 bản ghi catalog | block |
| PF-02 | Thông tin công ty có tên thương hiệu và ít nhất 1 kênh liên hệ. Thiếu thì bài không có CTA | warn |
| PF-03 | Rule set hợp lệ (parse được, không có rule trùng id) | block |
| PF-04 | Catalog của nhóm sản phẩm có cột trống (quy cách, công dụng…) → liệt kê các cột thiếu | warn |
| PF-05 | Tài liệu trong folder chung đã được đọc lại sau lần thay đổi gần nhất | warn |

## 4. Rule chung cho mọi bước AI (G)

| id | Rule | Enforce | Level |
|---|---|---|---|
| G-01 | Không bịa: lượt tìm, giá, cam kết giao hàng/đổi trả, thông số, chứng nhận (an toàn thực phẩm, ISO…), số liệu thống kê, tên khách hàng. Thiếu dữ liệu → ghi `[CẦN BỔ SUNG: <thiếu gì>]` | prompt + check | block |
| G-02 | Mọi dữ kiện phải kèm id nguồn: catalog, đoạn tài liệu folder chung, URL đối thủ, lần lấy SERP | prompt + check | block |
| G-03 | Đầu ra là JSON đúng schema, không có chữ ngoài JSON. Parse lỗi → retry tối đa 2 lần | check | block |
| G-04 | Mỗi quyết định kèm lý do ≤ 2 câu, dẫn dữ kiện cụ thể. Cấm lý do chung chung kiểu "vì phù hợp", "vì liên quan" | prompt + judge | warn |
| G-05 | Phân loại và quyết định kèm độ chắc chắn 0–1. Dưới ngưỡng (mặc định 0.7) → đánh dấu cần người xem | prompt + check | block |
| G-06 | Khi các nguồn mâu thuẫn, thứ tự tin cậy là: catalog > tài liệu folder chung > website công ty > đối thủ/SERP. Gặp mâu thuẫn phải ghi lại, không được âm thầm tự chọn | prompt | warn |
| G-07 | Bản người dùng đã sửa (`Editable.edited`) là đầu vào bắt buộc, AI không được đảo lại | check | block |
| G-08 | Chỉ làm đúng nhiệm vụ của bước. Ví dụ bước dàn ý không viết thân bài | prompt | warn |
| G-09 | Không nêu tên hay thương hiệu đối thủ trong nội dung sẽ xuất bản, không chê đối thủ đích danh | check (danh sách đối thủ) | block |
| G-10 | Không đưa thông tin nội bộ ra nội dung xuất bản (giá nhập, chiết khấu, tên khách hàng, đoạn tài liệu gắn nhãn "nội bộ") | check | block |
| G-11 | Tiếng Việt có dấu chuẩn. Thuật ngữ và đơn vị đo viết theo bảng quy định (cấu hình) | prompt + check | warn |

## 5. Rule theo từng bước

### Bước 2: Sinh biến thể từ khóa (KW)

| id | Rule | Level |
|---|---|---|
| KW-01 | Chỉ sinh biến thể từ thuộc tính có thật trong catalog (quy cách, công dụng, chất liệu) và từ khu vực giao hàng có trong thông tin công ty | block |
| KW-02 | Mỗi từ khóa ghi nguồn sinh: `autocomplete`, `paa`, `related`, `ai`. Từ có nguồn `ai` bắt buộc phải qua kiểm tra SERP ở bước 4 | block |
| KW-03 | Tối đa 50 biến thể AI cho mỗi từ khóa gốc. Không sinh từ chứa tên đối thủ | block |

### Bước 3: Lọc từ khóa (FI)

| id | Rule | Level |
|---|---|---|
| FI-01 | Từ bị loại phải gắn đúng 1 lý do trong danh mục cố định: `khac_nganh`, `ten_doi_thu`, `khong_ban_san_pham_nay`, `trung_bien_the`, `luot_tim_thap`, `y_dinh_khong_phuc_vu` (ví dụ tuyển dụng, việc làm) | block |
| FI-02 | Từ được giữ phải gắn ít nhất 1 nhóm sản phẩm trong catalog | block |
| FI-03 | Không có file Keyword Planner thì không được loại từ vì lý do "lượt tìm thấp" | block |

### Bước 4: Phân cụm (CL)

| id | Rule | Level |
|---|---|---|
| CL-01 | AI chỉ quyết các cặp trùng 4–6 URL. Các cặp ≥7 và ≤3 do code quyết | block |
| CL-02 | Lý do gộp hoặc tách phải nêu số URL trùng và dạng trang đang đứng top (blog, danh mục, sản phẩm) | block |
| CL-03 | Head keyword là từ có lượt tìm cao nhất trong cụm. Không có dữ liệu lượt tìm thì chọn từ có SERP gần với cả cụm nhất, và ghi rõ đã chọn theo tiêu chí nào | block |
| CL-04 | Tên cụm tối đa 6 từ. Intent là 1 trong 4 giá trị: informational / commercial / transactional / navigational | block |

### Bước 5: Keyword map (MP)

| id | Rule | Level |
|---|---|---|
| MP-01 | Chỉ ghép cụm vào bài cũ khi bài cũ khớp cả chủ đề lẫn intent. Lý do phải dẫn tiêu đề và URL bài cũ | block |
| MP-02 | Một trang gắn với đúng một cụm. Nếu một bài cũ hợp với 2 cụm thì cảnh báo, không tự ghép cả hai | block |
| MP-03 | Khi đề xuất trang mới, phải ghi loại trang (blog / danh mục / sản phẩm / khu vực), suy ra từ dạng trang đang đứng top | block |

### Bước 6: Lý do ưu tiên (PR)

| id | Rule | Level |
|---|---|---|
| PR-01 | Lý do là 1 dòng, dẫn số liệu thật (lượt tìm, vị trí hiện tại) | block |
| PR-02 | Không hứa kết quả, kiểu "sẽ lên top", "chắc chắn tăng traffic" | block |

### Bước 9: Phân tích đối thủ (CO)

| id | Rule | Level |
|---|---|---|
| CO-01 | Chỉ dựa vào nội dung đã thực sự đọc được. Bài nào không đọc được thì ghi rõ, không suy đoán nội dung | block |
| CO-02 | "Ý bắt buộc" là ý xuất hiện trong ít nhất 3/5 bài | block |
| CO-03 | Muốn nói "đối thủ viết sai" thì phải đối chiếu được với catalog hoặc tài liệu nội bộ và dẫn nguồn. Không kết luận sai chỉ dựa vào kiến thức chung | block |
| CO-04 | "Cơ hội khác biệt" phải dựa trên dữ liệu công ty có mà đối thủ không có | warn |

### Bước 10: Dàn ý (OL) — bộ quy tắc chuẩn

**Tiêu đề và meta**

| id | Rule | Level |
|---|---|---|
| OL-01 | 3 phương án title, mỗi phương án 50–60 ký tự, từ khóa chính nằm ở đầu | block |
| OL-02 | Title không giật tít, không viết hoa toàn bộ, không emoji hay ký hiệu, không ghi năm nếu nội dung không phụ thuộc thời gian | block |
| OL-03 | Meta description 120–160 ký tự, có từ khóa chính, nói rõ người đọc nhận được gì, không dùng "Click ngay" hay "Xem ngay" | block |

**Cấu trúc**

| id | Rule | Level |
|---|---|---|
| OL-04 | Đúng 1 H1 (trùng title đã chọn). H2 từ 4 đến 8 mục. Chỉ dùng H3 khi H2 có từ 2 ý con trở lên. Không có H4 | block |
| OL-05 | Thứ tự H2 theo intent. Informational: định nghĩa → phân loại/đặc điểm → cách dùng/chọn. Commercial: tiêu chí chọn → so sánh → gợi ý theo nhu cầu. Transactional: thông số → quy cách đóng gói → cách đặt hàng | warn |
| OL-06 | Mục đầu tiên trả lời thẳng câu hỏi chính của từ khóa, trong 40–60 từ đầu tiên của mục | block |
| OL-07 | Phủ 100% ý bắt buộc từ bước 9. Mỗi ý bắt buộc gắn vào một mục cụ thể | block |
| OL-08 | Có ít nhất 1 mục khác biệt so với đối thủ, gắn với nguồn nội bộ (catalog hoặc tài liệu folder chung) | block |
| OL-09 | Không có hai mục trùng ý | judge, warn |
| OL-10 | Phần FAQ có 3–6 câu, lấy từ PAA thật đã lấy về, không tự đặt câu hỏi | block |
| OL-11 | Không có mục "Kết luận" chung chung. Mục cuối phải có giá trị riêng, ví dụ checklist chọn mua hoặc tóm tắt cách chọn. CTA chỉ thêm khi thông tin công ty có kênh liên hệ | block |

**Heading**

| id | Rule | Level |
|---|---|---|
| OL-12 | Heading cụ thể, nói được nội dung của mục. Cấm mẫu "Tìm hiểu về X", "Tổng quan về X", "Những điều cần biết" | block |
| OL-13 | Heading không có emoji hay ký hiệu, không nhồi từ khóa (từ khóa chính có mặt tối đa ở 2 H2) | block |

**Từng mục**

| id | Rule | Level |
|---|---|---|
| OL-14 | Mỗi mục ghi: mục tiêu (người đọc biết thêm gì), từ khóa phụ được gán, nguồn dữ liệu sẽ dùng (id catalog hoặc tài liệu), độ dài dự kiến | block |
| OL-15 | Mỗi từ khóa phụ gán cho đúng 1 mục | block |
| OL-16 | Tổng độ dài dự kiến bằng trung vị độ dài 5 bài đối thủ ±20% | warn |

### Bước 11: Viết bài (WR)

**Bám dàn ý tuyệt đối (code chấm)**

| id | Rule | Level |
|---|---|---|
| WR-01 | Heading trùng từng chữ và trùng thứ tự với dàn ý đã duyệt. Không thêm, bớt hay đổi tên mục. Không tự thêm heading con | block |
| WR-02 | Mỗi mục chỉ dùng nguồn đã gán cho mục đó trong dàn ý. Mọi con số trong bài phải tìm thấy trong nguồn được gán | block |
| WR-03 | Độ dài mỗi mục nằm trong khoảng độ dài dự kiến ±25% | warn |

**Không phần thừa**

| id | Rule | Level |
|---|---|---|
| WR-04 | Không có emoji, icon hay ký hiệu trang trí (✅ 👉 🔥 ★ ✔ ➤ …), không có đường kẻ ngang | block |
| WR-05 | Không mục lục, không "Lời mở đầu", không lời chào, không câu nói về chính bài viết ("Bài viết này sẽ giúp bạn…", "Hy vọng bài viết hữu ích") | block |
| WR-06 | Mỗi đoạn in đậm tối đa 1 cụm, và chỉ dùng cho thuật ngữ hoặc từ khóa. Không có gạch đầu dòng mở bằng nhãn in đậm hàng loạt (`**Ưu điểm:** …`) | block |
| WR-07 | Chỉ dùng gạch đầu dòng khi có từ 3 ý song song thật. Chỉ dùng bảng khi so sánh thông số | warn |

**Chống văn AI** (danh sách tiếng Việt soạn từ tinh thần các skill humanize và anti-ai-writing, cấu hình được)

| id | Rule | Level |
|---|---|---|
| WR-08 | Cấm các cụm sáo rỗng: "trong thời đại ngày nay", "trong bối cảnh hiện nay", "đóng vai trò quan trọng", "không thể phủ nhận", "hãy cùng tìm hiểu", "cùng khám phá", "tóm lại", "nhìn chung", "có thể nói", "đáng chú ý là", "bên cạnh đó" (quá 1 lần), "một cách hiệu quả", "giải pháp tối ưu", "nâng tầm", "vượt trội" (nếu không có số liệu)… | check, block |
| WR-09 | Không dùng gạch ngang dài (—) hay gạch ngang giữa câu để chêm ý. Dùng dấu phẩy hoặc tách câu | check, block |
| WR-10 | Cấu trúc "không chỉ… mà còn…" và "không phải X mà là Y" tối đa 1 lần cho cả bài | check, block |
| WR-11 | Không liệt kê đủ 3 tính từ hay 3 ý theo thói quen. Số ý liệt kê đúng bằng số ý thật có | judge, warn |
| WR-12 | Không mở bài bằng bối cảnh vĩ mô hay câu hỏi tu từ. Không kết đoạn bằng câu chốt kiểu châm ngôn | judge, warn |
| WR-13 | Câu dài và ngắn đan xen. Không có quá 3 câu liền nhau dài xấp xỉ bằng nhau (lệch dưới 20%) | check, warn |
| WR-14 | Không dùng từ tuyệt đối hay phóng đại ("tốt nhất", "hàng đầu", "số 1", "hoàn hảo") khi không có nguồn | check, block |
| WR-15 | Mỗi mục có ít nhất 1 chi tiết cụ thể lấy từ nguồn (thông số, tình huống khách hay gặp, mẹo dùng), không viết chung chung | judge, warn |

**Giọng văn và từ khóa**

| id | Rule | Level |
|---|---|---|
| WR-16 | Xưng hô theo cấu hình (mặc định xưng "Hupuna", gọi người đọc là "bạn"), nhất quán trong cả bài | check, block |
| WR-17 | Từ khóa chính có mặt trong 100 từ đầu và đoạn cuối. Mật độ 0.5–1.5%, không nhồi | check, block |
| WR-18 | Không sao chép đối thủ: không có chuỗi 8 từ liên tiếp nào trùng với bài đối thủ đã đọc | check, block |

**Lượt biên tập**

| id | Rule | Level |
|---|---|---|
| WR-19 | Lượt biên tập chỉ được sửa, không thêm ý mới, không đổi heading. Phải trả về danh sách những gì đã sửa | check, block |
| WR-20 | Câu có số liệu mà không có nguồn → đánh dấu để người duyệt xem, không tự xoá | block |

### Bước 12: Sửa theo onpage, FAQ, alt ảnh (OP)

| id | Rule | Level |
|---|---|---|
| OP-01 | Chỉ viết lại mục không đạt, giữ nguyên heading và các mục khác. Bản viết lại vẫn phải qua toàn bộ rule WR | block |
| OP-02 | Câu trả lời FAQ dài 40–80 từ, trả lời thẳng ngay câu đầu, dùng nguồn giống thân bài | block |
| OP-03 | Alt ảnh mô tả đúng nội dung ảnh, tối đa 125 ký tự, không mở bằng "hình ảnh", "ảnh về". Chỉ thêm từ khóa khi đọc thấy tự nhiên | block |

### Bước 13: Phương án title/meta, gợi ý ảnh (EX)

| id | Rule | Level |
|---|---|---|
| EX-01 | Phương án title và meta phải đạt OL-01 đến OL-03 | block |
| EX-02 | Chỉ gợi ý ảnh có thể chụp thật ở công ty (sản phẩm, kho, đóng gói, thao tác dùng). Không gợi ý ảnh stock | warn |

### Folder chung, tài liệu nội bộ (KB)

| id | Rule | Level |
|---|---|---|
| KB-01 | Chỉ dùng các đoạn tài liệu đã truy xuất, và dẫn tên file cùng vị trí đoạn | block |
| KB-02 | Tài liệu mâu thuẫn với catalog thì theo catalog, và ghi cảnh báo | warn |
| KB-03 | Tài liệu hoặc đoạn gắn nhãn "nội bộ" không được đưa vào nội dung xuất bản (xem G-10) | block |

## 6. Dữ liệu cấu hình đi kèm

Các danh sách sau sửa được trong tool:

- danh sách từ cấm và cụm sáo rỗng (WR-08, WR-14);
- danh sách đối thủ;
- xưng hô;
- bảng thuật ngữ và đơn vị đo;
- các ngưỡng: độ chắc chắn, độ dài, mật độ từ khóa, n-gram trùng.

## 7. Còn chờ người dùng quyết

- Xưng hô mặc định: "Hupuna"/"chúng tôi" và "bạn"/"quý khách".
- Rule nào hạ từ `block` xuống `warn` hoặc ngược lại.
- Bổ sung hoặc bớt cụm trong WR-08.

## 8. Để lại cho người build

- Cách lưu rule set: bảng trong SQLite hay file JSON có version.
- Cách cài từng `check`.
- Prompt template cho `judge`.
