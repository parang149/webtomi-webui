// 서버 폴더 목록. 폴더 선택은 모두 FolderRow + 이 함수를 쓴다(기준: docs/CODEBASE.md 작업 규칙)
export async function serverDirs(path: string) {
  const r = await fetch('/api/fs/dirs?path=' + encodeURIComponent(path))
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || '서버 폴더를 열 수 없습니다.')
  return r.json()
}
/** 지금 보는 폴더 안에 새 폴더를 만들고 그 경로를 돌려줌(FolderRow의 create) */
export async function makeServerDir(path: string, name: string): Promise<string> {
  const r = await fetch('/api/fs/dirs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path, name }) })
  const d = await r.json().catch(() => null)
  if (!r.ok) throw new Error(r.status === 405 ? '서버를 0.8.38 이상으로 업데이트하세요.' : d?.error || '폴더를 만들지 못했습니다.')
  return d.path
}
