import { describe, expect, it } from 'vitest'

import { JIE_TERM_NAMES, SOLAR_TERMS, isJieTerm } from '@/data/yixiang/solarTerms'

describe('二十四节气 · 节与中气', () => {
  it('二十四节气齐备，黄经每 15° 一格', () => {
    expect(SOLAR_TERMS).toHaveLength(24)
    expect(new Set(SOLAR_TERMS.map((t) => t.name)).size).toBe(24)
    const longitudes = SOLAR_TERMS.map((t) => t.longitude).sort((a, b) => a - b)
    expect(longitudes).toEqual(Array.from({ length: 24 }, (_, i) => i * 15))
  })

  it('十二节 + 十二中气', () => {
    const byLongitude = [...SOLAR_TERMS].sort((a, b) => a.longitude - b.longitude)
    const jie = byLongitude.filter((t) => isJieTerm(t.name)).map((t) => t.name)
    const zhongqi = byLongitude.filter((t) => !isJieTerm(t.name)).map((t) => t.name)
    expect(JIE_TERM_NAMES.size).toBe(12)
    expect(jie).toHaveLength(12)
    expect(zhongqi).toHaveLength(12)
    expect(jie).toEqual([
      '清明',
      '立夏',
      '芒种',
      '小暑',
      '立秋',
      '白露',
      '寒露',
      '立冬',
      '大雪',
      '小寒',
      '立春',
      '惊蛰',
    ])
    expect(zhongqi).toEqual([
      '春分',
      '谷雨',
      '小满',
      '夏至',
      '大暑',
      '处暑',
      '秋分',
      '霜降',
      '小雪',
      '冬至',
      '大寒',
      '雨水',
    ])
  })

  it('沿黄经序节与中气严格交替（一节一气）', () => {
    const sorted = [...SOLAR_TERMS].sort((a, b) => a.longitude - b.longitude)
    // 自春分（中气）起，应是 中气、节、中气、节……
    expect(sorted.map((t) => (isJieTerm(t.name) ? '节' : '中')).join('')).toBe(
      '中节中节中节中节中节中节中节中节中节中节中节中节',
    )
  })

  it('每节之后 15° 恰为中气，冬至、夏至皆中气', () => {
    const byLongitude = new Map(SOLAR_TERMS.map((t) => [t.longitude, t]))
    for (const t of SOLAR_TERMS) {
      if (!isJieTerm(t.name)) continue
      const next = byLongitude.get((t.longitude + 15) % 360)!
      expect(isJieTerm(next.name), `${t.name} 之后应为中气`).toBe(false)
    }
    expect(isJieTerm('冬至')).toBe(false)
    expect(isJieTerm('夏至')).toBe(false)
    expect(isJieTerm('立春')).toBe(true)
  })
})
