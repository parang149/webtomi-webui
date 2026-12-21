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

// 사이트 별칭(이름 어디에 있든, 대소문자·공백·-·_·. 무시). 순서 중요: caribpr를 carib보다 먼저.
// 같은 표가 backend/src/fc2files.rs(code_of)와 확장 extension/code.js에 있음 — 고치면 함께.
const SITES: [string, string[]][] = [
  ['CARIBPR', ['caribbeancompr', 'caribbeanpr', 'caribpr', 'カリビアンコムプレミアム']],
  ['1PON', ['1pondo', '1pon', '一本道']],
  ['10MU', ['10musume', '10mu', '天然むすめ']],
  ['PACO', ['pacopacomama', 'paco', 'パコパコママ']],
  ['CARIB', ['caribbeancom', 'caribbean', 'carib', 'カリビアンコム']],
  ['HEYZO', ['heyzo']],
  ['HEYDOUGA', ['heydouga', 'hey動画', 'ヘイ動画']],
  ['H4610', ['h4610', 'エッチな4610']],
  ['H0930', ['h0930', 'エッチな0930']],
  ['C0930', ['c0930', '人妻斬り']],
  ['TH', ['tokyohot', '東京熱']],
  ['FC2', ['fc2']],
];
// 일반 품번으로 보지 않을 글자(화질·코덱·편 번호 등)
const NOT_LABEL = new Set(['hd', 'fhd', 'uhd', 'sd', 'mp', 'avc', 'hevc', 'aac', 'ac', 'dts', 'vol', 'part', 'cd', 'disc', 'ep', 'no', 'sp', 'ver', 'av', 'jav', 'cc', 'ch', 'x', 'h', 'p', 'fps', 'bit', 'web', 'dl', 'top', 'best']);
const pad = (n: string, w: number) => n.padStart(w, '0');

// 품번 규칙(docs/av-meta-plan.md). 사이트 별칭 + 번호를 정식 모양으로.
// opts.general: 별칭 없을 때 일반 품번(ABC-123) 허용, opts.looseFc2: 이름 앞 6~10자리 숫자를 FC2로(서버 파일 스캔용)
export function extractCode(title = '', opts: { general?: boolean; looseFc2?: boolean } = {}): string | null {
  // 사이트 주소(xxx.com, xxx.com@) 지우기
  const s = String(title).replace(/[\w.]+\.(?:com|net|org|cc|tv|me|xyz|info|top|fun|vip|jp|cn)@?/gi, ' ');
  const flat = s.toLowerCase().replace(/[\s_.\-]/g, '');
  let site = SITES.find(([, names]) => names.some(n => flat.includes(n)))?.[0];
  // Heydouga 줄임 'hey-4080-2146'(docs/heydouga-plan.md)
  if (!site && /(?:^|[^a-z])hey[\s_-]+\d{4}[\s_-]*\d{3,6}/i.test(s)) site = 'HEYDOUGA';
  let m: RegExpMatchArray | null;
  if (site === 'FC2') {
    const at = s.toLowerCase().indexOf('fc2');
    return (m = s.slice(at).match(/(?<!\d)\d{6,10}(?!\d)/)) ? m[0] : null;
  }
  if (site === 'H4610' || site === 'H0930' || site === 'C0930') return (m = s.match(/(?:h4610|h0930|c0930|エッチな4610|エッチな0930|人妻斬り)[\s_\-\]]*([a-z]{2,12}\d{3,8})(?!\d)/i)) ? `${site}-${m[1].toLowerCase()}` : null;
  if (site === 'HEYDOUGA') return (m = s.match(/(?:heydouga|hey動画|ヘイ動画|hey)[\s_-]*(\d{4})[\s_-]*(?:ppv[\s_-]*)?(\d{3,6})(?!\d)/i)) ? `HEYDOUGA ${m[1]}-${m[2]}` : null;
  if (site === 'HEYZO') return (m = s.match(/heyzo[\s_-]*(\d{3,4})(?!\d)/i)) ? `HEYZO ${pad(m[1], 4)}` : null;
  if (site === 'TH') {
    const t = s.replace(/tokyo[\s_-]*hot|東京熱/gi, ' ');
    return (m = t.match(/(?<![a-z0-9])([a-z]{1,16})[-_]?(\d{1,5})(?!\d)/i)) ? `${m[1].toLowerCase()}${m[2].length <= 2 ? m[2].padStart(4, '0') : m[2]}` : null;
  }
  if (site) {
    if (!(m = s.match(/(?<!\d)(\d{6})[_\- ](\d{2,4})(?!\d)/) || (site === '10MU' ? s.match(/(?<!\d)(\d{6})(\d{2})(?!\d)/) : null))) return null;
    const [d, n] = [m[1], m[2]];
    if (site === '10MU') return `${d}_${pad(n, 2)}-10MU`;
    if (site === 'CARIB') return `${d}-${pad(n, 3)}-CARIB`;
    return `${d}_${pad(n, 3)}-${site}`;
  }
  if (opts.looseFc2 && (m = s.trim().match(/^(\d{6,10})(?=$|[\s_.([\-　])/)) && !(m[1].length === 8 && /^(19|20)/.test(m[1])) && !/^\d{6}[_\- ]\d{2,4}(?!\d)/.test(s.trim())) return m[1];
  if (opts.general) {
    // 숫자 3자리 + 영문 아마추어 품번(300NTK-098)
    if ((m = s.match(/(?<![a-z0-9])(\d{3})([a-z]{2,6})-(\d{3,5})(?!\d)/i))) return `${m[1]}${m[2].toUpperCase()}-${m[3]}`;
    for (const g of s.matchAll(/(?<![a-z0-9])([a-z]{2,6})[-_ ]?(\d{3,5})(?![0-9])/gi)) {
      if (!NOT_LABEL.has(g[1].toLowerCase())) return `${g[1].toUpperCase()}-${g[2]}`;
    }
    // 긴 영문 + 숫자 4~5자리 무수정 품번(shirotsuma0023, crazyasia00452)
    if ((m = s.match(/(?<![a-z0-9])([a-z]{7,16})[-_]?(\d{4,5})(?!\d)/i)) && !/^(uncensored|episode|chapter|version|session)$/i.test(m[1])) return `${m[1].toLowerCase()}${m[2]}`;
    // Tokyo-Hot n·k 시리즈(n0925)
    if ((m = s.match(/(?<![a-z0-9])([nk])(\d{4})(?!\d)/i))) return `${m[1].toLowerCase()}${m[2]}`;
  }
  return null;
}

export const codeKey = (code: string | null) => (code ? code.toUpperCase().replace(/-/g, '') : null)

/** 직접 입력값(비우면 제목에서 자동)으로 서버에 보낼 품번 칸 */
// keep: 원래 품번. 제목만 바꿔 품번이 비게 되면 원래 품번을 직접 지정으로 유지(파일과 연결이 끊기지 않게)
// 제목 칸 하나: title = 작품 제목(titleFrom 출처), 페이지 제목은 urlTitles{주소: 제목}(대표 주소 먼저)
export const urlTitleOf = (i: any): string => { const u = i?.urlTitles; if (!u || typeof u !== 'object') return ''; return u[i.url] || Object.values(u)[0] as string || '' }
export const titleOf = (i: any): string => (i?.title || '').trim() || urlTitleOf(i)
export function codeFields(title: string, manual: string, url = '', keep = '') {
  let m = manual.trim()
  let code = m || extractCode(title, { general: /supjav\.com/.test(url) })
  if (!code && keep.trim()) code = m = keep.trim()
  return { codeManual: m || null, code, codeKey: codeKey(code) }
}

type Stat = { count?: number; last?: string; savepath?: string; slot?: string; torrents?: string[] } | undefined
type DetailItem = { njavUrl?: string | null; files?: { count: number; size: number; paths?: string[] } | null; fc2?: Fc2Info | null; url: string; urls?: string[]; code?: string | null; status: string; deletedAt: number | null; tags?: string[]; note?: string
  createdAt?: number; completedAt?: number | null; lastViewedAt?: number | null; supjav?: { date?: string | null }; nyaa?: Record<string, Stat> | null; meta?: MetaInfo | null }
const when = (v?: number | string | null) => (v ? new Date(v).toLocaleString() : '')
const stat = (s: Stat) => (s?.count ? `${s.count}회 · 마지막 ${when(s.last)}` : '')
/** TAPS 상세 보기 줄 [이름, 값] — 확장 상세 보기와 같은 순서, 빈 값은 뺌 */
// nyaa 토렌트 번호(sukebei-123 / nyaa-123) → 토렌트 페이지 주소
export const torrentUrl = (t: string) => { const m = /^(sukebei|nyaa)-(\d+)$/.exec(t); return m ? `https://${m[1] === 'sukebei' ? 'sukebei.' : ''}nyaa.si/view/${m[2]}` : /^\d+$/.test(t) ? `https://nyaa.si/view/${t}` : '' }
// FC2DB 정보(확장이 fc2db.net에서 수집, firefox-extension/docs/fc2db-plan.md)
export type Fc2Info = { screenshots?: string[]; title?: string | null; missing?: boolean; hold?: boolean; source?: string; filledFrom?: string; date?: string | null; duration?: string | null; mosaic?: string | null; seller?: { name: string } | null; actors?: { name: string }[]; makerCodes?: { code: string; site?: string | null }[]; tags?: string[]; thumb?: string | null; filled?: boolean; edited?: string[]; javtenUrl?: string; actorsHidden?: boolean; sellerAlt?: { name: string }[]; from?: Partial<Record<'actors' | 'tags' | 'seller', Record<string, string[]>>> }
// MetaTube 작품 정보(서버가 FC2 외 품번에 채움, docs/av-meta-plan.md)
export type MetaInfo = { screenshots?: string[]; missing?: boolean; error?: string; provider?: string | null; title?: string | null; actors?: string[]; maker?: string | null; label?: string | null; series?: string | null; genres?: string[]; date?: string | null; duration?: string | null; thumb?: string | null; cover?: string | null }
const SRC: Record<string, string> = { fc2: 'FC2', javten: 'javten', paipancon: 'paipancon' }
// 바깥 그림은 서버가 대신 받아 보여 줌(저장 안 함)
export const ppThumb = (u?: string | null) => /^https?:\/\//.test(u || '') ? `/api/img?u=${encodeURIComponent(u!)}` : u || ''
/** 작품 대표 썸네일(서버 data/thumbs, 후보 중 해상도 큰 것): 후보가 하나라도 있을 때 */
export const hasThumb = (i: any) => !!(i?.supjav?.thumb || i?.fc2?.thumb || Object.keys(i?.fc2?.thumbs || {}).length || i?.meta?.thumb || i?.meta?.cover || i?.thumb)
export const workThumb = (key: string) => `/api/thumb/${encodeURIComponent(key)}`
export const thumbOf = (i: { supjav?: { thumb?: string | null }; fc2?: Fc2Info | null; meta?: MetaInfo | null; codeKey?: string | null }) =>
  i.codeKey && hasThumb(i) ? workThumb(i.codeKey) : ppThumb(i.supjav?.thumb) || ppThumb(i.fc2?.thumb)
function metaRows(m?: MetaInfo | null): [string, string][] {
  if (!m) return []
  if (m.missing) return [['작품 정보', '찾지 못함']]
  if (m.error) return [['작품 정보', `가져오기 실패: ${m.error}`]]
  return [['레이블', m.label || ''], ['시리즈', m.series || ''], ['판매일', m.date || ''], ['수록 시간', fmtDuration(m.duration)], ['출연자', (m.actors || []).join(', ')], ['정보 출처', m.provider ? `${m.provider} (MetaTube)` : '']]
}
function fc2Rows(f?: Fc2Info | null): [string, string][] {
  if (!f) return []
  if (f.hold) return [['FC2DB', '보류 (fc2db·FC2 모두 없음)']]
  if (f.missing) return [['FC2DB', '정보 없음']]
  return [['정보 출처', (SRC[f.source || ''] || 'FC2DB') + (f.filledFrom ? f.filledFrom.split('+').map(x => ` + ${SRC[x] || x}(빈 칸)`).join('') : '')], ['판매일', f.date || ''], ['수록 시간', fmtDuration(f.duration)], ['모자이크', f.mosaic || ''], ['판매자', [f.seller?.name, ...(f.sellerAlt || []).map(a => a.name)].filter(Boolean).join(' / ')], ['출연자', (f.actors || []).map(a => a.name).join(', ')], ['판매원 품번', (f.makerCodes || []).reduce((m: { code: string; sites: string[] }[], x) => { const o = m.find(y => y.code === x.code); if (o) { if (x.site) o.sites.push(x.site) } else m.push({ code: x.code, sites: x.site ? [x.site] : [] }); return m }, []).map(x => x.sites.length ? `${x.code} (${x.sites.join('/')})` : x.code).join(', ')], ['FC2HUB 주소', f.javtenUrl || '']]
}
// 수록 시간 ISO 8601(PT35M5S) → 35:05
export const fmtDuration = (v?: string | null) => { const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)(?:\.\d+)?S)?$/i.exec(String(v || '').trim()); if (!m || !(m[1] || m[2] || m[3])) return v || ''; const h = +(m[1] || 0), mi = +(m[2] || 0), s = +(m[3] || 0), p = (n: number) => String(n).padStart(2, '0'); return h ? `${h}:${p(mi)}:${p(s)}` : `${mi}:${p(s)}` }
// 상세 링크 글자(긴 주소 대신)
export const linkText = (k: string, u: string, i: number, n: number) => k === '다른 주소' ? (() => { try { return new URL(u).hostname } catch { return u.slice(0, 30) } })() : n > 1 ? `열기 ${i + 1}` : '새 탭에서 열기'
export const LINK_ROWS = ['supjav 주소', 'nJAV 주소', 'FC2HUB 주소', '다른 주소', 'nyaa 주소', 'FC2DB 주소', 'FC2 주소']
const gb = (n: number) => n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : `${(n / 1024 ** 2).toFixed(0)} MB`
export function detailRows(i: DetailItem): [string, string][] {
  const st = i.deletedAt !== null ? '휴지통' : ({ unread: '미확인', reviewing: '보류', done: '완료' } as Record<string, string>)[i.status] || i.status
  const n = i.nyaa || {}
  const rows: [string, string][] = [
    ['품번', i.code || ''], ['상태', st], ['supjav 주소', [...new Set([i.url, ...(i.urls || [])])].filter(u => typeof u === 'string' && u.startsWith('https://supjav.com/')).join('\n')], ['nJAV 주소', i.njavUrl || ''], ['다른 주소', (i.urls || []).filter(u => u !== i.url).join('\n')],
    ['태그', (i.tags || []).join(', ')], ['메모', i.note || ''],
    ['수집 날짜', when(i.createdAt)], ['포스트 날짜', i.supjav?.date || ''], ['완료 날짜', when(i.completedAt)],
    ['마지막 확인', when(i.lastViewedAt)], ['휴지통 날짜', when(i.deletedAt)],
    ['서버 파일', i.files?.count ? [`${i.files.count}개 · ${gb(i.files.size)}`, ...(i.files.paths || [])].join('\n') : ''],
    ['nyaa 열람', stat(n.viewed)], ['nyaa 검색', stat(n.searched)], ['nyaa 다운로드', stat(n.downloaded)], ['저장 경로', [n.downloaded?.slot, n.downloaded?.savepath].filter(Boolean).join(' · ')], ['nyaa 주소', (n.downloaded?.torrents || []).map(torrentUrl).filter(Boolean).join('\n')],
  ]
  const key = (i as { codeKey?: string | null }).codeKey || ''
  const links: [string, string][] = /^\d{6,10}$/.test(key) ? [['FC2DB 주소', `https://fc2db.net/work/${key}/`], ['FC2 주소', `https://adult.contents.fc2.com/article/${key}/`]] : []
  return [...rows, ...fc2Rows(i.fc2), ...metaRows(i.meta), ...links].filter(r => r[1])
}

/** 값 출처 색(docs: 출처별 합치기): 둘 이상=기본, FC2DB 파랑, paipancon 주황, MetaTube FC2 보라, FC2HUB 초록, 직접 넣음 회색 테두리, 기록 없음=기본 */
export const SRC_COLOR: Record<string, { color: string; label: string; dot: string }> = { fc2db: { color: 'male', label: 'FC2DB', dot: 'var(--color-blue-500)' }, paipancon: { color: 'ehManga', label: 'paipancon', dot: 'var(--color-orange-500)' }, fc2: { color: 'ehCosplay', label: 'FC2(MetaTube·공식)', dot: 'var(--color-purple-500)' }, javten: { color: 'ehGamecg', label: 'FC2HUB', dot: 'var(--color-green-500)' }, metatube: { color: 'ehNonh', label: 'MetaTube', dot: 'var(--color-cyan-500)' } }
const SRC_ORDER = ['fc2db', 'paipancon', 'fc2', 'javten', 'metatube']
/** 태그 출처 색(docs/tags-unify-plan.md): 항목 tagFrom{이름:[출처]}. MetaTube는 한 색(실제 출처는 제목에), 직접 넣음만이면 회색 테두리 */
export function tagSrc(item: { tagFrom?: Record<string, string[]> } | null | undefined, name: string): { color: string; variant: 'soft' | 'outline'; title: string; dots: string[] } | null {
  const fr = item?.tagFrom || {}
  const k = Object.keys(fr).find(x => x.toLowerCase() === name.trim().toLowerCase())
  const raw = k ? fr[k] || [] : []
  if (!raw.length) return null
  const label = (x: string) => x === 'manual' ? '직접 넣음' : x.startsWith('metatube:') ? `MetaTube ${x.slice(9)}` : SRC_COLOR[x]?.label || x
  const s = [...new Set(raw.map(x => x.startsWith('metatube') ? 'metatube' : x))].filter(x => SRC_COLOR[x] || x === 'manual').sort((a, b) => (SRC_ORDER.indexOf(a) + 1 || 99) - (SRC_ORDER.indexOf(b) + 1 || 99))
  const title = `출처: ${[...new Set(raw.map(label))].join(', ')}`
  const c = s.filter(x => x !== 'manual')
  if (!c.length) return { color: 'neutral', variant: 'outline', title, dots: [] }
  return { color: SRC_COLOR[c[0]].color, variant: 'soft', title, dots: s.length > 1 ? s.map(x => x === 'manual' ? 'var(--color-zinc-400)' : SRC_COLOR[x].dot) : [] }
}
/** 이름의 출처 색. 출처 여럿이면 바탕은 첫 출처(FC2DB 우선) 색, dots에 출처마다 색. 기록 없으면 작품 정보 출처로. */
export function srcOf(f: Fc2Info | null | undefined, field: 'actors' | 'tags' | 'seller', name: string): { color: string; variant: 'soft' | 'outline'; title: string; dots: string[] } | null {
  const m = f?.from?.[field]
  const k = m && Object.keys(m).find(x => x.toLowerCase() === name.trim().toLowerCase())
  let s = (k ? m![k] : []).filter(x => SRC_COLOR[x])
  let guess = false
  if (!s.length) {
    if (f?.edited?.includes(field)) return { color: 'neutral', variant: 'outline', title: '직접 넣음', dots: [] }
    if (!f) return null
    const src = String((f as any).source || 'fc2db')
    s = [SRC_COLOR[src] ? src : 'fc2db']; guess = true
  }
  s = [...new Set(s)].sort((a, b) => SRC_ORDER.indexOf(a) - SRC_ORDER.indexOf(b))
  return { color: SRC_COLOR[s[0]].color, variant: 'soft', title: `출처: ${s.map(x => SRC_COLOR[x].label).join(', ')}${guess ? ' (작품 정보 출처로 추정)' : ''}`, dots: s.length > 1 ? s.map(x => SRC_COLOR[x].dot) : [] }
}
