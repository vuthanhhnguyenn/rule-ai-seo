export type Editable<T> = {
  ai: T;
  aiReason?: string;
  edited: T | null;
  editedBy: string | null;
  editedAt: string | null;
};

export function effective<T>(e: Editable<T>): T {
  return e.edited !== null ? e.edited : e.ai;
}

export function isEdited<T>(e: Editable<T>): boolean {
  return e.edited !== null;
}
