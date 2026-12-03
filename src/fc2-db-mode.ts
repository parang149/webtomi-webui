// FC2 DB 모드 켜짐 여부(서버 fc2_settings). 켜면 설정에 'FC2 DB모드' 탭이 보임(docs/fc2-db-mode-plan.md)
import { ref } from 'vue'
export const fc2DbMode = ref(false)
export async function loadFc2DbMode() {
  try { const r = await fetch('/api/fc2/db-mode'); if (r.ok) fc2DbMode.value = !!(await r.json()).on } catch { /* 무시 */ }
}
export async function setFc2DbMode(on: boolean) {
  const r = await fetch('/api/fc2/db-mode', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) })
  if (r.ok) fc2DbMode.value = on
  return r.ok
}
