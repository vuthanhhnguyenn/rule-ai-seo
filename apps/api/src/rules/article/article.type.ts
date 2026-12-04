export type ArticleSection = {
  heading: string;
  level: 2 | 3;
  text: string;
  sourceIds: string[];
};

export type ArticleDraft = {
  title: string;
  meta: string;
  slug: string;
  focusKeyword: string;
  /** heading -> secondary keywords assigned to that section */
  secondary: Record<string, string[]>;
  intro: string;
  sections: ArticleSection[];
};

/** Paragraphs of the whole article, intro first. Paragraphs are separated by blank lines. */
export function paragraphs(a: ArticleDraft): string[] {
  return [a.intro, ...a.sections.map((s) => s.text)]
    .flatMap((t) => t.split(/\n\s*\n/))
    .map((p) => p.trim())
    .filter(Boolean);
}

export const fullText = (a: ArticleDraft): string => paragraphs(a).join('\n\n');
