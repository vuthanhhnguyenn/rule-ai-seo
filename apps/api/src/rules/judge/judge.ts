import { z } from 'zod';
import type { Finding, Level } from '../engine/types';
import type { SourceRecord } from '../outline/outline.type';
import { nfc } from '../text/normalize';

/** Rules a separate AI pass checks (spec §8). Text copied from the spec tables. */
export const JUDGE_RULES: Record<string, { level: Level; text: string }> = {
  'WR-10': {
    level: 'B',
    text: '"Không chỉ… mà còn", "không phải X mà là Y" chỉ được dùng khi vế phủ định sửa một hiểu lầm có nguồn.',
  },
  'WR-11': {
    level: 'B',
    text: 'Không liệt kê đủ 3 tính từ hay 3 ý theo thói quen. Số ý liệt kê bằng số ý thật có.',
  },
  'WR-12': {
    level: 'B',
    text: 'Không mở bài hay mở mục bằng bối cảnh vĩ mô, không khí hay câu hỏi tu từ.',
  },
  'WR-15': {
    level: 'B',
    text: 'Mỗi mục có ít nhất 1 chi tiết cụ thể từ nguồn (thông số, tình huống khách hay gặp, mẹo dùng).',
  },
  'WR-21': {
    level: 'H',
    text: 'Không có tình huống, lời khách, trải nghiệm, thử nghiệm bịa ra nếu tài liệu nguồn không có.',
  },
  'WR-22': {
    level: 'B',
    text: 'Câu chứa dữ kiện phải đúng với nguồn. Nguồn không nói điều đó là vi phạm.',
  },
  'WR-26': {
    level: 'B',
    text: 'Không ước đoán thay dữ liệu ("thường khoảng", "có thể lên tới", "ước tính") khi nguồn không có con số đó.',
  },
  'WR-28': {
    level: 'B',
    text: 'Không so sánh với sản phẩm cùng loại của công ty khác, kể cả không nêu tên. So sánh giữa các loại hàng thì được.',
  },
  'WR-36': {
    level: 'B',
    text: 'Không đính đuôi giả sâu sắc sau câu ("…, góp phần nâng cao…", "…, mang lại hiệu quả…") khi phần đuôi không có dữ kiện.',
  },
  'WR-37': {
    level: 'B',
    text: '"Chất lượng cao", "uy tín", "đa dạng", "giá tốt", "hiệu quả"… chỉ được dùng khi cùng câu có dữ kiện từ nguồn.',
  },
  'WR-40': {
    level: 'B',
    text: 'Không đổi từ đồng nghĩa cho đỡ lặp. Gọi một thứ bằng một tên trong cả bài.',
  },
  'WR-42': {
    level: 'B',
    text: 'Không câu rút bài học hay giải thích ý nghĩa ở cuối mục hoặc cuối bài.',
  },
  // ME-02: judge scored 8/10 on golden samples (2026-12-04), warn only until it reaches 90%.
  'WR-43': {
    level: 'W',
    text: 'Không đoạn kết thừa: bỏ đoạn cuối mà không mất dữ kiện nào là vi phạm. Tóm lại, chúc, hy vọng, khen chung, lời khuyên chung hay lợi ích mơ hồ không phải dữ kiện. Dữ kiện là thông số, thao tác, điều kiện hoặc cách liên hệ cụ thể.',
  },
  'WR-44': {
    level: 'B',
    text: 'Không dòng chốt một câu lặp lại ý vừa nói ("Điều này rất quan trọng."). Câu đứng sau một dữ kiện chỉ để đánh giá hay khen dữ kiện đó mà không thêm thông tin mới là vi phạm, dù ngắn và nằm cùng đoạn.',
  },
  'WR-46': {
    level: 'B',
    text: 'Không tranh luận với không ai ("Nhiều người nghĩ rằng… nhưng thực tế…") trừ khi hiểu lầm có nguồn.',
  },
  'WR-47': {
    level: 'B',
    text: 'Không giải thích lại điều heading hoặc mục trước đã nói.',
  },
  'G-04': {
    level: 'B',
    text: 'Lý do của quyết định phải dẫn dữ kiện cụ thể, không chung chung kiểu "vì phù hợp".',
  },
  'G-17': {
    level: 'B',
    text: 'Tên sản phẩm và thuật ngữ phải khớp catalog, không đổi tên (màng co khác màng PE quấn).',
  },
};

const MAX_QUOTE_WORDS = 20;
const judgeSchema = z.object({
  findings: z.array(
    z.object({ ruleId: z.string(), quote: z.string(), message: z.string() }),
  ),
});

type AiCaller = {
  call<T>(o: {
    task: string;
    tier: 'lite';
    promptFile: string;
    vars: Record<string, string>;
    schema: z.ZodType<T>;
    temperature: number;
    maxOutputTokens?: number;
    ruleSetVersion?: string;
  }): Promise<T>;
};

/** Separate AI pass. A finding counts only if its quote really is in the text (spec §3). */
export async function judge(
  ai: AiCaller,
  ruleIds: string[],
  text: string,
  sources: SourceRecord[],
  ruleSetVersion: string,
): Promise<Finding[]> {
  const unknown = ruleIds.filter((id) => !JUDGE_RULES[id]);
  if (unknown.length)
    throw new Error(`Rule judge không tồn tại: ${unknown.join(', ')}`);
  if (ruleIds.length === 0) return [];

  try {
    const out = await ai.call({
      task: 'judge',
      tier: 'lite',
      promptFile: 'judge.md',
      vars: {
        luat: ruleIds.map((id) => `${id}: ${JUDGE_RULES[id].text}`).join('\n'),
        bai_viet: text,
        nguon:
          sources.map((s) => `[${s.id}] ${s.text}`).join('\n') ||
          '(không có nguồn)',
      },
      schema: judgeSchema,
      temperature: 0,
      maxOutputTokens: 1500,
      ruleSetVersion,
    });
    const haystack = nfc(text);
    return out.findings
      .filter((f) => ruleIds.includes(f.ruleId))
      .filter((f) => f.quote.trim() && haystack.includes(nfc(f.quote.trim())))
      .filter((f) => f.quote.trim().split(/\s+/).length <= MAX_QUOTE_WORDS)
      .map((f) => ({
        ruleId: f.ruleId,
        level: JUDGE_RULES[f.ruleId].level,
        quote: f.quote.trim(),
        message: f.message,
      }));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return ruleIds.map((id) => ({
      ruleId: id,
      level: JUDGE_RULES[id].level === 'H' ? 'H' : 'B',
      message: `CHECK_ERROR: ${reason}`,
    }));
  }
}
