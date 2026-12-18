/** The order here follows the rows of the local illustration sheet. */
export const SUBJECTS = ['math', 'physics', 'chemistry', 'biology', 'ee', 'cs', 'data', 'ai', 'logic'] as const;
export type Subject = typeof SUBJECTS[number];

export function SubjectArt({ area }: { area?: string }) {
  const tile = SUBJECTS.findIndex((s) => s === area);
  if (tile < 0) return null;
  const x = area === 'logic' ? 99 : (tile % 3) * 50;
  return <span aria-hidden="true" className="subject-art" style={{ backgroundPosition: `${x}% ${Math.floor(tile / 3) * 50}%` }} />;
}
