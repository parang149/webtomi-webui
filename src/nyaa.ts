export type Slot = { id: string; name: string; path: string }
export type NyaaSettings = { url: string; username: string; passwordSet: boolean; qbitRoot?: string; serverRoot?: string; slots: Slot[]; recent?: string[] }
export type Result = { kind?: 'normal' | 'trusted' | 'remake'; hash: string; title: string; size: string; seeds: number; peers: number; got?: boolean }

export type SearchHit = Result & { torrent: string; uploader?: string; sourcePage?: { query: string; page: number }; key: string; code: string | null; date: string; completed: number }
export const titleColor = (item: Result) => item.kind === 'trusted' ? 'text-success' : item.kind === 'remake' ? 'text-error' : ''

export type Transfer = {
  done?: boolean; key: string; /** 품번 없는 것만 */ name?: string; path: string; state: string; added: number
  progress: number | null; speed: number | null; eta: number | null
}
export async function nyaa<T>(action: 'uploader' | 'settings' | 'browse' | 'work' | 'search' | 'test' | 'dirs' | 'add' | 'remove-old' | 'add-selected' | 'marked' | 'view' | 'progress' | 'discover' | 'videos' | 'clear', body?: object | string, signal?: AbortSignal): Promise<T> {
  const res = await fetch('/api/nyaa/' + (action === 'clear' ? 'progress' : action), {
    method: action === 'clear' ? 'DELETE' : !body ? 'GET' : action === 'settings' ? 'PUT' : 'POST',
    signal, cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error((await res.text()) || 'Nyaa 요청 실패')
  return res.json()
}
