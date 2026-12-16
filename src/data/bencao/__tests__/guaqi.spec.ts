import { describe, expect, it } from 'vitest'

import {
  GUAQI_HOU_72,
  HOU_ORDER_NAME,
  JIAZI_60,
  MESSAGE_GUA_12,
  MONTH_NAME_BY_ZHI,
  monthNameOf,
} from '@/data/bencao/guaqi'

describe('十二消息卦', () => {
  it('十二卦，每卦六爻，爻值只有 0 / 1', () => {
    expect(MESSAGE_GUA_12).toHaveLength(12)
    for (const g of MESSAGE_GUA_12) {
      expect(g.lines).toHaveLength(6)
      for (const v of g.lines) expect([0, 1]).toContain(v)
    }
  })

  it('阳爻数随消息消长：复 1 → 乾 6 → 姤 5 → 坤 0', () => {
    const yang = MESSAGE_GUA_12.map((g) => g.lines.reduce((n, v) => n + v, 0))
    expect(yang).toEqual([1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1, 0])
  })

  it('复一阳在下、乾纯阳、坤纯阴、姤一阴在下', () => {
    const by = (name: string) => MESSAGE_GUA_12.find((g) => g.name === name)!
    expect(by('复').lines).toEqual([1, 0, 0, 0, 0, 0])
    expect(by('乾').lines).toEqual([1, 1, 1, 1, 1, 1])
    expect(by('坤').lines).toEqual([0, 0, 0, 0, 0, 0])
    expect(by('姤').lines).toEqual([0, 1, 1, 1, 1, 1])
  })

  it('月建地支按子丑寅…亥顺序排列', () => {
    expect(MESSAGE_GUA_12.map((g) => g.zhi)).toEqual([
      '子',
      '丑',
      '寅',
      '卯',
      '辰',
      '巳',
      '午',
      '未',
      '申',
      '酉',
      '戌',
      '亥',
    ])
  })
})

describe('七十二候', () => {
  it('共七十二候，序号连续无重复', () => {
    expect(GUAQI_HOU_72).toHaveLength(72)
    expect(GUAQI_HOU_72.map((h) => h.index)).toEqual(Array.from({ length: 72 }, (_, i) => i))
    expect(HOU_ORDER_NAME).toEqual(['初候', '二候', '三候'])
  })

  it('每节气恰三候，候序轮流初/二/三', () => {
    const terms = [...new Set(GUAQI_HOU_72.map((h) => h.term))]
    expect(terms).toHaveLength(24)
    for (const term of terms) {
      const hs = GUAQI_HOU_72.filter((h) => h.term === term)
      expect(hs.map((h) => h.order)).toEqual([0, 1, 2])
      for (const h of hs) expect(h.name.length).toBeGreaterThan(1)
    }
  })
})

describe('六十甲子', () => {
  it('六十项，甲子起首，无重复', () => {
    expect(JIAZI_60).toHaveLength(60)
    expect(JIAZI_60[0]).toBe('甲子')
    expect(new Set(JIAZI_60).size).toBe(60)
  })
})

describe('月建（正月建寅）', () => {
  it('十二辰各配一月，正月在寅、十一月在子', () => {
    expect(monthNameOf('寅')).toBe('正月')
    expect(monthNameOf('子')).toBe('十一月')
    expect(monthNameOf('丑')).toBe('十二月')
    expect(Object.keys(MONTH_NAME_BY_ZHI)).toHaveLength(12)
    expect(new Set(Object.values(MONTH_NAME_BY_ZHI)).size).toBe(12)
  })

  it('十二消息卦的月建自子（十一月）顺行至亥（十月）', () => {
    expect(MESSAGE_GUA_12.map((g) => monthNameOf(g.zhi))).toEqual([
      '十一月',
      '十二月',
      '正月',
      '二月',
      '三月',
      '四月',
      '五月',
      '六月',
      '七月',
      '八月',
      '九月',
      '十月',
    ])
  })

  it('正月（寅）起于立春，与消息卦泰同格', () => {
    const tai = MESSAGE_GUA_12.find((g) => g.name === '泰')!
    expect(tai.zhi).toBe('寅')
    expect(tai.term).toBe('立春')
    expect(monthNameOf(tai.zhi)).toBe('正月')
  })
})
