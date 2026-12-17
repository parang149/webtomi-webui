export type Slot = { id: string; name: string; path: string }
export type NyaaSettings = { url: string; username: string; passwordSet: boolean; slots: Slot[] }
export type Result = { kind?: 'normal' | 'trusted' | 'remake'; hash: string; title: string; size: string; seeds: number; peers: number }

export type Transfer = {
  done?: boolean; key: string; path: string; state: string; added: number
  progress: number | null; speed: number | null; eta: number | null
}
export async function nyaa<T>(action: 'settings' | 'search' | 'test' | 'dirs' | 'add' | 'progress' | 'clear', body?: object): Promise<T> {
  const res = await fetch('/api/nyaa/' + (action === 'clear' ? 'progress' : action), {
    method: action === 'clear' ? 'DELETE' : !body ? 'GET' : action === 'settings' ? 'PUT' : 'POST',
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error((await res.text()) || 'Nyaa 요청 실패')
  return res.json()
}
