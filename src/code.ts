// 품번 규칙: 확장 extension/code.js와 똑같이 유지 (AHK ExtractByTitle, 제목만). 규칙 문서: fc-nyaa/docs/query-normalization.md
// 최신순 = 포스트 날짜순(확장 model.js newestCompare와 같은 규칙). 같은 날짜: 둘 다 날짜별 번호(seq)면 큰 것, 둘 다 목록 수집 항목이면 저장 시각, 아니면 글 번호 큰 것. 날짜 없으면 맨 뒤 저장 시각 최신순.
type Sortable = { id: string; createdAt: number; sources?: unknown[]; supjav?: { id?: string; date?: string | null; seq?: number } }
export function newestCompare(a: Sortable, b: Sortable): number {
  const da = a.supjav?.date || '', db = b.supjav?.date || ''
  if (da !== db) return !da ? 1 : !db ? -1 : db.localeCompare(da)
  if (da) {
    const ra = a.supjav?.seq, rb = b.supjav?.seq
    if (ra != null && rb != null) { if (ra !== rb) return rb - ra }
    else if (!a.sources?.length && !b.sources?.length && a.createdAt !== b.createdAt) return b.createdAt - a.createdAt
    if (!a.sources?.length && !b.sources?.length && a.createdAt !== b.createdAt) return b.createdAt - a.createdAt
    const ia = Number(a.supjav?.id) || 0, ib = Number(b.supjav?.id) || 0
    if (ia !== ib) return ib - ia
  }
  return b.createdAt - a.createdAt || b.id.localeCompare(a.id)
}

export function extractCode(title = ''): string | null {
  const s = String(title)
  const t = s.toLowerCase()
  let m: RegExpMatchArray | null
  if (t.includes('1pondo') || s.includes('一本道')) return (m = s.match(/\d{6}[_-]\d{3}/)) ? `${m[0]}-1PON` : null
  if (t.includes('10musume') || s.includes('天然むすめ')) return (m = s.match(/\d{6}[_-]\d{2,3}/)) ? `${m[0]}-10MU` : null
  if (t.includes('caribbeancom') || s.includes('カリビアンコム')) return (m = s.match(/\d{6}[_-]\d{3}/)) ? `${m[0]}-CARIB` : null
  if (t.includes('pacopacomama') || s.includes('パコパコママ')) return (m = s.match(/\d{6}[_-]\d{3}/)) ? `${m[0]}-PACO` : null
  if (t.includes('heyzo')) return (m = s.match(/HEYZO\s+(\d{3,4})/i)) ? `HEYZO ${m[1]}` : null
  if (t.includes('fc2')) return (m = s.match(/(?<!\d)\d{7,10}(?!\d)/)) ? m[0] : null
  return null
}
export const codeKey = (code: string | null) => (code ? code.toUpperCase().replace(/-/g, '') : null)

/** 직접 입력값(비우면 제목에서 자동)으로 서버에 보낼 품번 칸 */
export function codeFields(title: string, manual: string) {
  const m = manual.trim()
  const code = m || extractCode(title)
  return { codeManual: m || null, code, codeKey: codeKey(code) }
}

type Stat = { count?: number; last?: string; savepath?: string; slot?: string; torrents?: string[] } | undefined
type DetailItem = { url: string; urls?: string[]; code?: string | null; status: string; deletedAt: number | null; tags?: string[]; note?: string
  createdAt?: number; completedAt?: number | null; lastViewedAt?: number | null; supjav?: { date?: string | null }; nyaa?: Record<string, Stat> | null }
const when = (v?: number | string | null) => (v ? new Date(v).toLocaleString() : '')
const stat = (s: Stat) => (s?.count ? `${s.count}회 · 마지막 ${when(s.last)}` : '')
/** TAPS 상세 보기 줄 [이름, 값] — 확장 상세 보기와 같은 순서, 빈 값은 뺌 */
// nyaa 토렌트 번호(sukebei-123 / nyaa-123) → 토렌트 페이지 주소
export const torrentUrl = (t: string) => { const m = /^(sukebei|nyaa)-(\d+)$/.exec(t); return m ? `https://${m[1] === 'sukebei' ? 'sukebei.' : ''}nyaa.si/view/${m[2]}` : /^\d+$/.test(t) ? `https://nyaa.si/view/${t}` : '' }
export function detailRows(i: DetailItem): [string, string][] {
  const st = i.deletedAt !== null ? '휴지통' : ({ unread: '미확인', reviewing: '확인 중', done: '완료' } as Record<string, string>)[i.status] || i.status
  const n = i.nyaa || {}
  const rows: [string, string][] = [
    ['품번', i.code || ''], ['상태', st], ['다른 주소', (i.urls || []).filter(u => u !== i.url).join('\n')],
    ['태그', (i.tags || []).join(', ')], ['메모', i.note || ''],
    ['수집 날짜', when(i.createdAt)], ['포스트 날짜', i.supjav?.date || ''], ['완료 날짜', when(i.completedAt)],
    ['마지막 확인', when(i.lastViewedAt)], ['휴지통 날짜', when(i.deletedAt)],
    ['nyaa 열람', stat(n.viewed)], ['nyaa 검색', stat(n.searched)], ['nyaa 다운로드', stat(n.downloaded)], ['저장 경로', [n.downloaded?.slot, n.downloaded?.savepath].filter(Boolean).join(' · ')], ['nyaa 주소', (n.downloaded?.torrents || []).map(torrentUrl).filter(Boolean).join('\n')],
  ]
  return rows.filter(r => r[1])
}
