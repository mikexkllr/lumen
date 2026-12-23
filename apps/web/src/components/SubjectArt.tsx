import { SUBJECTS } from '@lumen/engine';
export { SUBJECTS, type Subject } from '@lumen/engine';

export function SubjectArt({ area }: { area?: string }) {
  if (area === 'world') return (
    <svg aria-hidden="true" className="subject-art world-art" viewBox="0 0 100 100">
      <path d="M47 78h8v9l18 3v5H29v-5l18-3Z" fill="#184b70" />
      <path d="M30 7a42 42 0 1 1 40 74" fill="none" stroke="#f59d31" strokeWidth="6" strokeLinecap="round" />
      <circle cx="49" cy="44" r="36" fill="#1288cc" />
      <circle cx="46" cy="40" r="32" fill="#37bfee" />
      <path d="M19 25Q29 9 50 8l-5 10-10 4 2 6-7 6-1 7-11-6ZM43 39l15-3 10 12-9 5-6 15-7-2-2-11-9-6 1-7ZM51 24l9-13q18 5 23 23l-8 7-7-7-8 3-6-7-9 3 2-7Z" fill="#b0eb66" />
      <path d="M26 64q32 20 55-4a36 36 0 0 1-55 4" fill="#126296" opacity=".55" />
      <path d="M24 24q6-8 15-10" stroke="white" opacity=".55" strokeWidth="5" strokeLinecap="round" fill="none" />
    </svg>
  );
  // Remaining subjects follow the rows of the local illustration sheet.
  const tile = SUBJECTS.findIndex((s) => s === area);
  if (tile < 0) return null;
  const x = area === 'logic' ? 99 : (tile % 3) * 50;
  return <span aria-hidden="true" className="subject-art" style={{ backgroundPosition: `${x}% ${Math.floor(tile / 3) * 50}%` }} />;
}
