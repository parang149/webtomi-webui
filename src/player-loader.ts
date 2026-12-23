// 재생할 때만 불러오는 플레이어. 서버가 업데이트되면 열어 둔 화면은 예전 파일 이름을 찾아 실패하므로 한 번 새로고침해 새 화면을 받는다.
import { defineAsyncComponent, h } from 'vue'
const KEY = 'player-reload'
/** 1분 안에 이미 새로고침했으면 다시 하지 않음(서버 꺼짐·연결 끊김 때 반복 방지) */
export const mayReload = (last: string | null, now: number) => !(Number(last) > now - 60_000)
export const Fc2Player = defineAsyncComponent({
  loader: () => import('./Fc2Player.vue').catch(e => {
    try {
      if (!mayReload(sessionStorage.getItem(KEY), Date.now())) throw e
      sessionStorage.setItem(KEY, String(Date.now()))
    } catch { throw e }
    location.reload()
    return new Promise<never>(() => {})
  }),
  errorComponent: { render: () => h('p', { class: 'w-full p-4 text-center text-muted' }, '플레이어를 불러오지 못했습니다. 서버 연결을 확인하고 화면을 새로고침해 주세요.') },
})
