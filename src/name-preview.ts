// 설정 › 다운로드 파일명 규칙 미리보기(서버 archive.rs render_name·validate_template, maintenance.rs bucket과 같은 규칙)
const TOKEN = /\{(id|title|artists|language|language_localname|type_field)\}/g
const SAMPLE = {
  hitomi: { id: 1234567, title: '작품 제목', artists: ['sample artist'], language: 'korean', language_localname: '한국어', type_field: 'doujinshi' },
  ehentai: { id: 3456789, title: '작품 제목', artists: ['sample artist'], language: 'Korean', language_localname: 'Korean', type_field: 'Doujinshi' },
}
function component(v: string, limit: number) {
  const map: Record<string, string> = { ':': '：', '*': '⭐', '?': '？', '<': '《', '>': '》', '|': '丨' }
  v = v.replace(/[\x00-\x1f\\/"]/g, ' ').replace(/[:*?<>|]/g, c => map[c]).replace(/^[ .]+|[ .]+$/g, '')
  const bytes = new TextEncoder().encode(v).length
  return bytes <= limit ? v : v.slice(0, Math.floor(limit / 3)) + '...'
}
export function previewName(t: string, site: 'hitomi' | 'ehentai', bucket: boolean): { ok: boolean, text: string } {
  const parts = t.split('/')
  const rest = t.replace(TOKEN, '')
  if (!t || t.length > 512 || /[{}\\]/.test(rest) || parts.length > 8 || !parts[parts.length - 1].includes('{id}') || parts.some(p => ['', '.', '..'].includes(p.trim())))
    return { ok: false, text: '파일명 규칙의 마지막 부분에 {id}를 넣고 지원하는 변수만 사용하세요.' }
  const s = SAMPLE[site]
  const artist = s.artists[0].replace(/(^|[\s-])(\S)/g, (_, a, c) => a + c.toUpperCase()) + (s.artists.length > 1 ? ' Etc' : '')
  const id = String(s.id).padStart(4, '0')
  const out = parts.map(p => component(p.replace(TOKEN, (_, f: string) => f === 'id' ? id : component(f === 'artists' ? artist : String((s as Record<string, unknown>)[f]), 180)), 220)).filter(Boolean)
  if (bucket) { const b = Math.floor(s.id / 50000) * 50000; out.unshift(`${b}-${b + 49999}`) }
  return { ok: true, text: out.join('/') }
}
