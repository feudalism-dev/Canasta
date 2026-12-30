/** How much of each covered card shows in a table meld. */
export const MELD_STEP = 0.46

/**
 * Largest card width (px) at which every meld fits the area.
 * Melds flow left to right and wrap; each has a caption above it.
 */
export function fitMelds(
  lengths: number[],
  area: { w: number; h: number },
  opts: { max: number; min: number; caption: number; gap: number; pad: number },
): number {
  const { max, min, caption, gap, pad } = opts
  if (lengths.length === 0 || area.w <= 0 || area.h <= 0) return max
  for (let cw = Math.floor(max); cw > min; cw--) {
    const rowH = cw * 1.41 + caption + pad * 2
    let rows = 1
    let x = 0
    let tooWide = false
    for (const n of lengths) {
      const w = cw * (1 + (n - 1) * MELD_STEP) + pad * 2
      if (w > area.w) {
        tooWide = true
        break
      }
      if (x > 0 && x + gap + w > area.w) {
        rows += 1
        x = w
      } else {
        x += (x > 0 ? gap : 0) + w
      }
    }
    if (!tooWide && rows * rowH + (rows - 1) * gap <= area.h) return cw
  }
  return min
}
