export type OutlineSection = {
  heading: string;
  level: 2 | 3;
  goal: string;
  secondary: string[];
  sourceIds: string[];
  targetWords: number;
};

export type Outline = {
  titles: [string, string, string];
  meta: string;
  slug: string;
  focusKeyword: string;
  sections: OutlineSection[];
  faq: string[];
};

export type SourceRecord = { id: string; text: string };
