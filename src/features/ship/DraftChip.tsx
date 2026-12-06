// '가안' 표시 — 출하실적종합 전, 등판서 일괄 올리기에서 고른 그룹 (보라 점선)
export const DRAFT_BG = '#ECE8F5', DRAFT_FG = '#4E3F7F';
export function DraftChip({ text = '가안' }: { text?: string }) {
  return <span style={{ display: 'inline-block', padding: '1px 8px', borderRadius: 999, border: '1px dashed #8C7BB8', background: DRAFT_BG, color: DRAFT_FG, fontSize: 12, fontWeight: 700, lineHeight: '18px', verticalAlign: 'middle' }}>{text}</span>;
}
