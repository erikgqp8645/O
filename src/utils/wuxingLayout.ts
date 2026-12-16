/**
 * 五行盘 · 外环落位（纯函数）
 *
 * ════════════════════════════════════════════════════════════════════
 *  十二条属性环由内向外排布，按「块」留出三档间距：
 *
 *    同块相邻环   gapInner   贴紧，读作一段
 *    块与块之间   gapBlock   留白，读作一类
 *    人体 ↔ 自然  gapGroup   最大空档，另画虚线分界与分组标签
 *
 *  只做几何，不碰数据、不碰颜色；半径口径改了只改这里，
 *  自检 `src/utils/__tests__/wuxingLayout.spec.ts`。
 * ════════════════════════════════════════════════════════════════════
 */

export type WuxingRingGroup = 'human' | 'nature'

export interface RingSpec {
  key: string
  group: WuxingRingGroup
  /** 块的序号（同一数字 = 同一块，必须沿由内向外的顺序递增） */
  block: number
}

export interface RingBand extends RingSpec {
  rIn: number
  rOut: number
}

export interface RingLayoutOptions {
  /** 最内环半径 */
  start?: number
  /** 环宽 */
  width?: number
  /** 同块相邻环的间隙 */
  gapInner?: number
  /** 块与块之间的间隙 */
  gapBlock?: number
  /** 人体 / 自然之间的间隙 */
  gapGroup?: number
}

export interface RingLayout {
  bands: RingBand[]
  /** 人体 / 自然分界的半径（取该空档的中线，用于虚线环） */
  groupBoundary: number
  /** 最外环半径 */
  rOuter: number
}

const DEFAULTS: Required<RingLayoutOptions> = {
  start: 155,
  width: 21,
  gapInner: 4,
  gapBlock: 9,
  gapGroup: 20,
}

export function layoutWuxingRings(
  specs: readonly RingSpec[],
  options: RingLayoutOptions = {},
): RingLayout {
  const { start, width, gapInner, gapBlock, gapGroup } = { ...DEFAULTS, ...options }

  const bands: RingBand[] = []
  let r = start
  let groupBoundary = 0
  let prev: RingSpec | null = null

  for (const spec of specs) {
    if (prev) {
      if (spec.block === prev.block) {
        r += gapInner
      } else if (spec.group !== prev.group) {
        r += gapGroup
        groupBoundary = r - gapGroup / 2
      } else {
        r += gapBlock
      }
    }
    bands.push({ ...spec, rIn: r, rOut: r + width })
    r += width
    prev = spec
  }

  return { bands, groupBoundary, rOuter: r }
}
