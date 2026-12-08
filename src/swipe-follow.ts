// 상세창 좌우 넘기기(손가락 따라오기, docs/actor-detail-nav-plan.md): 가로로 밀기 시작하면 내용이 따라 움직이고 세로 스크롤은 막음,
// 놓을 때 기준(swipeStep)을 넘으면 밀려 나간 뒤 넘김, 아니면 제자리로. 넘길 수 없는 쪽은 덜 따라옴
import { onUnmounted, watch, type Ref } from 'vue'
import { swipeBlocked, swipeLock, swipeStep } from './swipe-nav'

export function useSwipeFollow(target: Ref<HTMLElement | undefined>, can: (d: -1 | 1) => boolean, go: (d: -1 | 1) => void) {
  let el: HTMLElement | undefined, st: { x: number; y: number; lock: 'h' | 'v' | null } | null = null, dx = 0
  const set = (x: number, op: number, ms: number) => { if (!el) return; el.style.transition = ms ? `transform ${ms}ms ease-out, opacity ${ms}ms ease-out` : 'none'; el.style.transform = x ? `translateX(${x}px)` : ''; el.style.opacity = op < 1 ? String(op) : '' }
  const start = (e: TouchEvent) => { const t = e.touches[0]; st = e.touches.length === 1 && t && !swipeBlocked(e.target) && (can(1) || can(-1)) ? { x: t.clientX, y: t.clientY, lock: null } : null; dx = 0 }
  const move = (e: TouchEvent) => {
    if (!st) return
    const t = e.touches[0]; if (!t || e.touches.length !== 1) { cancel(); return }
    const x = t.clientX - st.x, y = t.clientY - st.y
    if (!st.lock) { st.lock = swipeLock(x, y); if (st.lock === 'v') { st = null; return } if (!st.lock) return }
    if (e.cancelable) e.preventDefault()
    dx = x; const d: -1 | 1 = x < 0 ? 1 : -1
    set(can(d) ? x : x * 0.25, 1 - Math.min(Math.abs(x) / 600, 0.3), 0)
  }
  const end = (e: TouchEvent) => {
    if (!st) return
    const was = st.lock, t = e.changedTouches[0]; st = null
    if (was !== 'h' || !t) { set(0, 1, 0); return }
    const d = swipeStep(dx, 0)
    if (!d || !can(d) || !el) { set(0, 1, 180); return }
    const w = el.clientWidth || 300
    set(-d * w, 0.2, 140)
    setTimeout(() => { go(d); set(d * 60, 0.2, 0); void el?.offsetWidth; set(0, 1, 160) }, 140)
  }
  const cancel = () => { if (st?.lock === 'h') set(0, 1, 180); st = null }
  const on = (x?: HTMLElement) => { x?.addEventListener('touchstart', start, { passive: true }); x?.addEventListener('touchmove', move, { passive: false }); x?.addEventListener('touchend', end); x?.addEventListener('touchcancel', cancel) }
  const off = (x?: HTMLElement) => { x?.removeEventListener('touchstart', start); x?.removeEventListener('touchmove', move); x?.removeEventListener('touchend', end); x?.removeEventListener('touchcancel', cancel); if (x) { x.style.transform = ''; x.style.opacity = ''; x.style.transition = '' } }
  watch(target, x => { off(el); el = x; on(el) }, { immediate: true })
  onUnmounted(() => off(el))
}
