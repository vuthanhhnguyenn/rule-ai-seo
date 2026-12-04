# rule-ai-seo

Bộ rule kiểm soát đầu ra của AI khi lập dàn ý và viết bài SEO tiếng Việt.

Mô tả đầy đủ: [docs/ai-rules-design.md](docs/ai-rules-design.md).

## Bộ rule hoạt động thế nào

Khi AI viết xong một bản nháp, bản đó chưa được dùng ngay. Nó phải đi qua bộ rule trước.

Đầu tiên là phần code kiểm tra. Code soi những lỗi đếm được hoặc so được, ví dụ bài có emoji, có câu dài quá 35 từ, hay có con số không tìm thấy trong tài liệu nguồn.

Nếu code không thấy lỗi gì, bài mới được đưa cho một AI khác chấm. AI này lo những chỗ phải đọc mới hiểu, như đoạn kết nói cho có, hai mục trùng ý, hoặc một câu chuyện khách hàng bịa ra. Khi bắt lỗi, nó phải chép lại đúng câu bị sai trong bài. Nếu câu nó chép không có trong bài thì lỗi đó không được tính.

Còn nếu một trong hai bước phát hiện lỗi, bộ rule gửi danh sách lỗi lại cho AI viết và bảo sửa đúng những chỗ đó. Sửa xong thì kiểm tra lại từ đầu. Bản sửa nào làm phát sinh lỗi mới sẽ bị bỏ, và bản trước đó được giữ lại.

AI chỉ được sửa tối đa hai lần. Qua hết các bước kiểm tra thì bài đạt. Sau hai lần mà vẫn còn lỗi thì quy trình dừng lại để người xem và quyết định.

Gói này có sẵn phần chấm và vòng sửa (`runWithFixes`). Phần để AI viết bài thì bạn tự cắm vào.

## Chạy

```bash
npm install
npm test
npm run build
```

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `src/outline` | Rule dàn ý (OL) |
| `src/article` | Rule bài viết (WR) và rule chung (G) |
| `src/edit` | Rule cho bước biên tập |
| `src/export` | Rule cho HTML xuất ra |
| `src/judge` | Rule do một lượt AI riêng chấm, kèm mẫu đo |
| `src/engine` | Bộ chạy rule (lỗi thì chặn) và vòng sửa |
| `src/config/phrases.vi.json` | Danh sách cụm từ, sửa được |
| `prompts/judge.md` | Prompt cho lượt chấm |

## Dùng

```ts
import { articleTextRules, loadRuleConfig, runRules } from 'rule-ai-seo';

const report = await runRules(articleTextRules, draft, loadRuleConfig());
// report.passed, report.findings
```

Rule do AI chấm: gọi `judge(ai, ids, text, sources, version)`. `ai` là đối tượng bạn tự cung cấp, có hàm `call()` gửi prompt `prompts/judge.md` tới model và trả JSON đã kiểm theo schema. Gói này không kèm phần gọi model.

## Giới hạn

- Mức H và B chặn bài, mức W chỉ cảnh báo.
- Rule do AI chấm có thể sai. Mới đo 5 rule trên bộ mẫu nhỏ.
- Chưa có rule cho tài liệu nội bộ (KB) và rule giữa các bài (XA).
