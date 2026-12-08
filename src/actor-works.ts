// 배우 작품 목록: 라이브러리(영상 폴더) + DB 모드(DB 폴더) 작품을 품번 기준으로 합침
import { ppThumb } from './code'
import { facetOf } from './FacetBar.vue'

export type Work = { key: string; code: string; title: string; thumb: string | null; names: string[]; fc2: boolean; db: boolean }
export const toWorks = (info: Record<string, any> | undefined, db = false): Work[] => Object.entries(info || {}).map(([key, i]) => ({ key, title: i.title || i.fc2?.title || key, thumb: ppThumb(i.fc2?.thumb) || ppThumb(i.thumb) || (i.meta?.thumb || i.meta?.cover ? `/api/meta/cover/${encodeURIComponent(key)}` : null), names: facetOf(i.fc2, i.meta).actors, code: key, fc2: !!i.fc2 || /^\d+$/.test(key), db }))
export const mergeWorks = (a: Work[], b: Work[]) => { const s = new Set(a.map(w => w.key)); return [...a, ...b.filter(w => !s.has(w.key))] }
