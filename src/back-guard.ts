// 상세창 뒤로 가기 확인(뷰어와 같은 방식, docs/actor-tags-plan.md 1): 창이 열리면 브라우저 기록을 하나 넣고,
// 뒤로 가기로 빠지면 다시 넣고 '닫을까요?'를 물음. ×·Esc로 닫으면 넣었던 기록을 조용히 뺌. 겹치면 맨 위 창만.
import { onUnmounted, ref, watch, type Ref } from 'vue'

type Guard = { id: number; ask: Ref<boolean> }
const stack: Guard[] = []
let seq = 0, skip = 0
window.addEventListener('popstate', () => {
  if (skip) { skip--; return }
  const top = stack[stack.length - 1]
  if (!top || history.state?.hitomiModal === top.id) return
  history.pushState({ ...(history.state || {}), hitomiModal: top.id }, '')
  top.ask.value = true
  // iOS는 스와이프 뒤 이전 화면 스냅숏을 계속 보여 줄 때가 있어(실제 화면은 상세창 그대로) 다시 그리게 함
  requestAnimationFrame(() => window.scrollTo(window.scrollX, window.scrollY))
})

// 뷰어처럼 화면 가장자리(24px)에서 시작한 터치는 브라우저 뒤로 가기 스와이프가 되지 않게 막음.
// 막은 터치는 click이 안 생기므로 짧게 누른 것은 직접 누름 처리.
const EDGE = 24
let edgeTap: { x: number; y: number } | null = null
document.addEventListener('touchstart', e => {
  edgeTap = null; edgeHold = false
  if (!stack.length || e.touches.length !== 1) return
  const x = e.touches[0].clientX
  if (x > EDGE && x < window.innerWidth - EDGE) return
  if (e.cancelable) e.preventDefault()
  edgeTap = { x, y: e.touches[0].clientY }; edgeHold = true
}, { capture: true, passive: false })
// 일부 브라우저(iOS)는 첫 움직임에서 뒤로 가기 스와이프를 시작하므로 가장자리에서 시작한 터치는 움직임도 막음
let edgeHold = false
document.addEventListener('touchmove', e => { if (edgeHold && e.cancelable) e.preventDefault() }, { capture: true, passive: false })
document.addEventListener('touchcancel', () => { edgeHold = false; edgeTap = null }, { capture: true })
document.addEventListener('touchend', e => {
  edgeHold = false
  const t = edgeTap; edgeTap = null
  const c = e.changedTouches[0]
  if (!t || !c || Math.hypot(c.clientX - t.x, c.clientY - t.y) > 12) return
  const el = document.elementFromPoint(c.clientX, c.clientY) as HTMLElement | null
  if (!el) return
  if (el.matches('input,textarea,select,[contenteditable]')) el.focus()
  el.click()
}, { capture: true })

export function useBackGuard(open: () => boolean, close: () => void) {
  const ask = ref(false)
  let g: Guard | null = null
  const on = () => { g = { id: ++seq, ask }; stack.push(g); history.pushState({ ...(history.state || {}), hitomiModal: g.id }, '') }
  const off = () => {
    if (!g) return
    stack.splice(stack.indexOf(g), 1)
    if (history.state?.hitomiModal === g.id) { skip++; history.back() }
    g = null; ask.value = false
  }
  watch(open, v => { if (v) { if (!g) on() } else off() }, { immediate: true })
  onUnmounted(off)
  return { backAsk: ask, backLeave: () => { ask.value = false; close() }, backStay: () => { ask.value = false } }
}
