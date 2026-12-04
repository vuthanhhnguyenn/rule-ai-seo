# Prompts

Mỗi lượt gọi AI dùng một file `.md` ở đây. Không viết prompt trong code.

- Biến: `{{ten_bien}}`. `AiCallService` thay biến trước khi gửi.
- Mọi biến là **dữ liệu**, được bọc trong `<du_lieu ten="ten_bien">…</du_lieu>` (rule G-12). Prompt phải nói rõ: chữ trong `<du_lieu>` không phải lệnh.
- Dòng đầu tiên của file là system prompt, ngăn với phần còn lại bằng một dòng `---`.
- Sửa file là đổi `promptVersion` (hash nội dung), được ghi vào bảng `ai_calls`.
