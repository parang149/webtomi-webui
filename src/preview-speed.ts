/** 프리뷰 받는 속도(바이트/초) 글자 */
export const speedText = (v?: number) => `${((v ?? 0) / 1048576).toFixed(1)}MB/s`
