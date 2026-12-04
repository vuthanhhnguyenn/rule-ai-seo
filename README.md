# rule-ai-seo

Bộ rule kiểm soát đầu ra của AI khi lập dàn ý và viết bài SEO tiếng Việt.

Mô tả đầy đủ: [docs/ai-rules-design.md](docs/ai-rules-design.md).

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
