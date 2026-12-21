// Video.js 기본 화면 구성 손보기(모든 플레이어 공통): 오른쪽 위 PIP·전체화면을 아래 재생 막대 끝으로 옮기고, 캐스트·AirPlay·설정 메뉴의 재생 속도를 뺌.
// 화면이 처음 그려지기 전에 video-skin 틀(template)을 한 번 고침
import '@videojs/html/video/skin'
const Skin = customElements.get('video-skin') as unknown as { template?: HTMLTemplateElement | null } | undefined
const t = Skin?.template?.content
if (t && !t.querySelector('[data-app-tweaked]')) {
  const primary = t.querySelector('.video-controls-primary')
  const secondary = t.querySelector('.video-controls-secondary')
  if (primary && secondary) { primary.append(...secondary.childNodes); secondary.remove() }
  // 캐스트·AirPlay 버튼(과 그 설명 풍선) 뺌
  for (const b of t.querySelectorAll('media-cast-button, media-airplay-button')) { if (b.id) t.querySelector(`media-tooltip[trigger="${b.id}"]`)?.remove(); b.remove() }
  const speed = t.querySelector('media-text[token="menu.speed"]')?.closest('media-menu-item')
  const sub = speed && t.getElementById(speed.getAttribute('commandfor') || '')
  sub?.remove(); speed?.remove()
  primary?.setAttribute('data-app-tweaked', '')
}
