import { describe, expect, it } from 'vitest'

import { layoutWuxingRings, type RingSpec } from '@/utils/wuxingLayout'

/** 与 `WuxingCircle.vue` 的十二环顺序一致：人体三块 + 自然三块 */
const SPECS: RingSpec[] = [
  { key: 'fu', group: 'human', block: 0 },
  { key: 'sense', group: 'human', block: 1 },
  { key: 'bodyForm', group: 'human', block: 1 },
  { key: 'manifestation', group: 'human', block: 1 },
  { key: 'liquid', group: 'human', block: 2 },
  { key: 'emotion', group: 'human', block: 2 },
  { key: 'flavor', group: 'nature', block: 3 },
  { key: 'color', group: 'nature', block: 3 },
  { key: 'direction', group: 'nature', block: 4 },
  { key: 'season', group: 'nature', block: 4 },
  { key: 'tone', group: 'nature', block: 5 },
  { key: 'transformation', group: 'nature', block: 5 },
]

describe('layoutWuxingRings · 五行盘外环落位', () => {
  const { bands, groupBoundary, rOuter } = layoutWuxingRings(SPECS)

  it('十二环依次落位，半径单调且宽度一致', () => {
    expect(bands).toHaveLength(SPECS.length)
    expect(bands.map((b) => b.key)).toEqual(SPECS.map((s) => s.key))

    const widths = bands.map((b) => b.rOut - b.rIn)
    expect(widths.every((w) => Math.abs(w - 21) < 1e-6)).toBe(true)

    const gaps = bands.slice(1).map((b, i) => b.rIn - bands[i]!.rOut)
    expect(Math.min(...gaps)).toBeGreaterThan(0)
  })

  it('三档间距递增：块内 < 块间 < 人体↔自然', () => {
    const gapBefore = (i: number) => bands[i]!.rIn - bands[i - 1]!.rOut
    expect(gapBefore(2)).toBeCloseTo(4, 6) // 五官 → 形体，同块
    expect(gapBefore(1)).toBeCloseTo(9, 6) // 五腑 → 五官，块间
    expect(gapBefore(6)).toBeCloseTo(20, 6) // 情志 → 五味，人体→自然
    expect(gapBefore(6)).toBeGreaterThan(gapBefore(1))
    expect(gapBefore(1)).toBeGreaterThan(gapBefore(2))
  })

  it('分界线落在人体 / 自然空档的中线上', () => {
    const lastHuman = bands.filter((b) => b.group === 'human').at(-1)!
    const firstNature = bands.find((b) => b.group === 'nature')!
    expect(groupBoundary).toBeCloseTo((lastHuman.rOut + firstNature.rIn) / 2, 6)
  })

  it('最外环留出画布边距（画布 1000、圆心 500）', () => {
    expect(rOuter).toBeLessThanOrEqual(500)
    expect(rOuter).toBeGreaterThan(430)
  })

  it('支持自定义口径（半径与间距全部可覆盖）', () => {
    const custom = layoutWuxingRings(SPECS, { start: 200, width: 20, gapInner: 6, gapBlock: 14, gapGroup: 30 })
    expect(custom.bands[0]!.rIn).toBe(200)
    expect(custom.bands[1]!.rIn - custom.bands[0]!.rOut).toBe(14)
    expect(custom.rOuter).toBe(200 + 12 * 20 + 6 * 6 + 4 * 14 + 30)
  })
})
