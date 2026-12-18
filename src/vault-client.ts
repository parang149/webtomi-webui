import { ref, watch } from 'vue'

export type VaultItem = {
  meta?: import('./code').MetaInfo | null
  id: string; url: string; title: string; status: 'unread' | 'reviewing' | 'done'; note: string; tags: string[]
  createdAt: number; updatedAt: number; completedAt: number | null; deletedAt: number | null
  supjav?: { id?: string; thumb?: string | null; date?: string | null; seq?: number }
  lastViewedAt?: number | null; urls?: string[]; code?: string | null; codeKey?: string | null; codeManual?: string | null
  recordOnly?: boolean; titleFrom?: string; urlTitles?: Record<string, string>; rating?: number | null; files?: { count: number; size: number; paths?: string[] } | null; fc2?: import('./code').Fc2Info | null; nyaa?: Record<string, NyaaStat | undefined> | null
}
export type NyaaStat = { count?: number; first?: string; last?: string; savepath?: string; slot?: string; torrents?: string[] }
export type VaultStatus = { token: string | null; count: number; clients: { id: string; name: string; last_seen: number }[] }

/** 탭 보관함 연동(토큰)이 켜져 있으면 주 메뉴에 TAPS 탭을 보인다. */
// 마지막으로 확인한 값으로 바로 보여 주고(새로 열 때 탭이 늦게 붙지 않게) 서버 응답으로 다시 맞춤
export const tapsEnabled = ref(localStorage.getItem('taps-enabled') === '1')
watch(tapsEnabled, v => localStorage.setItem('taps-enabled', v ? '1' : '0'))

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body?.error || `HTTP ${response.status}`)
  return body as T
}

export async function loadTaps(key?: string) {
  const result = await call<{ enabled: boolean; items: VaultItem[] }>('/api/taps/items' + (key ? '?key=' + encodeURIComponent(key) : ''))
  tapsEnabled.value = result.enabled
  return result.items
}
export function editTaps(id: string, fields: Partial<Pick<VaultItem, 'status' | 'note' | 'tags' | 'deletedAt' | 'completedAt' | 'codeManual' | 'code' | 'codeKey' | 'rating'>>) {
  return call<VaultItem>(`/api/taps/items/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(fields) })
}
export async function vaultSettings(method: 'GET' | 'POST' | 'DELETE' = 'GET') {
  const status = await call<VaultStatus>('/api/settings/vault', { method })
  tapsEnabled.value = !!status.token
  return status
}
/** 휴지통 비우기(완전 삭제, 다른 PC 확장에도 반영) */
export function emptyTapsTrash() {
  return call<{ deleted: number }>('/api/taps/trash', { method: 'DELETE' })
}
