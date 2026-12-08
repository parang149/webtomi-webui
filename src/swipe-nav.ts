/** 상세창 이전·다음 넘기기 판정(docs/fc2-paging-plan.md) */
/** 가로로 50px 넘게, 수평에서 40° 안쪽으로 밀면: 왼쪽 → 다음(1), 오른쪽 → 이전(-1) */
export function swipeStep(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.2) return 0
  return dx < 0 ? 1 : -1
}
type KeyLike = { key: string; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; target?: unknown }
const SKIP = 'input,textarea,select,[contenteditable="true"],[role="slider"],[role="listbox"],[role="menu"],[role="combobox"]'
/** ←·→ 키 → -1·1. 입력 칸·별점·메뉴에 포커스가 있거나 조합 키면 0 */
export function keyStep(e: KeyLike): -1 | 0 | 1 {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return 0
  const t = e.target as { closest?: (s: string) => unknown } | null
  if (t?.closest?.(SKIP)) return 0
  return e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
}
/** 스와이프를 무시할 시작 위치: 입력 칸·가로 스크롤 칸 */
export function swipeBlocked(t: unknown): boolean {
  let el = t as (HTMLElement & { closest?: (s: string) => unknown }) | null
  if (el?.closest?.(SKIP)) return true
  while (el && el.scrollWidth !== undefined) {
    if (el.scrollWidth > el.clientWidth + 2 && /(auto|scroll)/.test(getComputedStyle(el).overflowX)) return true
    el = el.parentElement
  }
  return false
}
/** 손가락이 10px 넘게 움직였을 때 방향 정하기: 가로(h, 40° 안쪽)·세로(v)·아직(null) */
export function swipeLock(dx: number, dy: number): 'h' | 'v' | null {
  if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return null
  return Math.abs(dx) >= Math.abs(dy) * 1.2 ? 'h' : 'v'
}
