/** 프리뷰 받는 속도(바이트/초) 글자 */
export const speedText = (v?: number) => `${((v ?? 0) / 1048576).toFixed(1)}MB/s`
/** supjav 본편 받는 중 글자: '2/3 받는 중 · 45% · 6.8MB/s', 올리기 전이면 서버가 알려 준 단계 */
export const fullText = (e: { message?: string | null; cd?: number; cds?: number; pct?: number; speed?: number }) =>
  e.message || `${(e.cds ?? 1) > 1 ? `${e.cd ?? 1}/${e.cds} ` : ''}받는 중 · ${e.pct ?? 0}% · ${speedText(e.speed)}`
