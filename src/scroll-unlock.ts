// 화면 잠금 남음 막기: 상세창(UModal)·뷰어가 열리고 닫히는 순서가 꼬이면 body의 스크롤 잠금(overflow hidden)·
// 누름 막기(pointer-events none)가 남아 새로고침 전까지 아무것도 안 움직임. 화면이 바뀔 때마다(0.4초 모아서)
// 열린 창·뷰어가 하나도 없는데 잠겨 있으면 풂.
const OPEN = '[role=dialog],[role=alertdialog],.reader'
let timer = 0
function check() {
  timer = 0
  if (document.querySelector(OPEN)) return
  const s = document.body.style
  if (s.overflow === 'hidden') s.overflow = ''
  if (s.pointerEvents === 'none') s.pointerEvents = ''
}
export function installScrollUnlock() {
  const later = () => { if (!timer) timer = window.setTimeout(check, 400) }
  // 창은 body 아래 어디든 붙었다 빠짐(childList), 잠금은 body 자신의 style만 봄(자식 style 변화는 안 봄)
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true })
  new MutationObserver(later).observe(document.body, { attributes: true, attributeFilter: ['style'] })
}
