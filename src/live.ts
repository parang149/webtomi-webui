// 앱 공통 실시간 알림 연결 하나(/api/events). 쓰는 화면이 있을 때만 열고, 다 빠지면 닫음.
// 'sync' = 연결됨·다시 연결됨·알림 놓침(resync)·화면 복귀 → 받는 쪽이 한 번 다시 맞춤
type Cb = (data: string) => void
const subs = new Map<string, Set<Cb>>()
let es: EventSource | null = null, users = 0
const fire = (k: string, d = '') => { for (const cb of [...(subs.get(k) || [])]) { try { cb(d) } catch { /* 무시 */ } } }
const KINDS = ['vault', 'thumb', 'frames', 'jobs', 'downloads', 'libjobs', 'reddit', 'rproxy', 'actorjob', 'thumbjob', 'nyaa', 'nyaajob', 'workdb', 'preview', 'supjav', 'work']
const onVisible = () => { if (document.visibilityState === 'visible') fire('sync') }
function open() {
  es = new EventSource('/api/events')
  for (const k of KINDS) es.addEventListener(k, e => fire(k, (e as MessageEvent).data))
  es.addEventListener('hello', () => fire('sync'))
  es.addEventListener('resync', () => fire('sync'))
  document.addEventListener('visibilitychange', onVisible)
}
/** 알림 받기. 돌려주는 함수를 부르면 그만 받음 */
export function onLive(kind: string, cb: Cb): () => void {
  if (!subs.has(kind)) subs.set(kind, new Set())
  subs.get(kind)!.add(cb)
  if (users++ === 0) open()
  return () => {
    subs.get(kind)?.delete(cb)
    if (--users === 0) { es?.close(); es = null; document.removeEventListener('visibilitychange', onVisible) }
  }
}
/** 알림이 오면 fn을 부르되 겹치지 않게(돌고 있으면 끝난 뒤 한 번 더) */
export function coalesce(fn: () => Promise<unknown> | unknown) {
  let running = false, again = false
  const run = async () => {
    if (running) { again = true; return }
    running = true
    try { await fn() } catch { /* 다음 알림 때 */ } finally { running = false; if (again) { again = false; void run() } }
  }
  return run
}
