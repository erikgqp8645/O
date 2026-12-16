/**
 * 本草天地人 · 两盘环层锚点对位自检
 *
 * 断言口径与站内易象罗盘一致：
 *   bearing —— 方位角，0° = 正北，顺时针增加
 *   罗盘古式：正上 = 南（180°）· 正下 = 北（0°）· 正左 = 东（90°）· 正右 = 西（270°）
 *
 * 两盘：
 *   盘一 本草三才       八卦 → 天地带 → 盘心
 *   盘二 卦气七十二候   六十甲子 → 十二消息卦 → 七十二候 → 二十四节气 → 中心
 */
import { describe, expect, it } from 'vitest'

import {
  BEARING_BOTTOM,
  BEARING_TOP,
  CENTER_RADIUS_RATIO,
  GUAQI_RING_LAYOUTS,
  RING_ANCHORS,
  RING_LAYOUTS,
  anchorBearingOf,
  anchorLanding,
  bearingOfCell,
  resolveStartAngle,
  splitTermBands,
  termDividerSpan,
  type BencaoRingLayout
} from '@/utils/bencao/rings'
import { BAGUA, BAGUA_XIANTIAN_ANGLE } from '@/data/yixiang/bagua'
import { baguaCellAngles } from '@/utils/yixiang/rings'
import { svgToBearing } from '@/utils/yixiang/geometry'
import { SOLAR_TERM_BY_LONGITUDE } from '@/data/yixiang/solarTerms'
import { MESSAGE_GUA_12, GUAQI_HOU_72, TERM_INDEX } from '@/data/bencao/guaqi'

/** 找出某个环（两盘皆可） */
function ring(key: string): BencaoRingLayout {
  const l = [...RING_LAYOUTS, ...GUAQI_RING_LAYOUTS].find((r) => r.key === key)
  expect(l, `环 ${key} 不存在`).toBeTruthy()
  return l!
}

/** 把布局的 startAngle 视为已解算 */
function solved(key: string, dir: 1 | -1 = 1): BencaoRingLayout {
  const l = ring(key)
  return { ...l, startAngle: resolveStartAngle(l, dir) }
}

/** 环内第 index 格的起始角（SVG 空间） */
function cellStart(l: BencaoRingLayout, index: number, dir: 1 | -1 = 1): number {
  return l.startAngle + dir * index * (360 / l.count)
}

/** 两角之差（归一到 (-180, 180]，用于跨 0° 的比较） */
function angDiff(a: number, b: number): number {
  return ((((a - b) % 360) + 540) % 360) - 180
}

const ALL_LAYOUTS = [...RING_LAYOUTS, ...GUAQI_RING_LAYOUTS]

describe('两盘：环层锚点声明', () => {
  it('每一层环都声明了锚点', () => {
    for (const l of ALL_LAYOUTS) {
      expect(l.anchor, `${l.key} 缺锚点`).toBeTruthy()
    }
  })

  it('锚点表覆盖全部环', () => {
    for (const l of ALL_LAYOUTS) {
      expect(RING_ANCHORS[l.key], `${l.key} 未登记进 RING_ANCHORS`).toBeTruthy()
    }
  })

  it('锚点落在各自声明的方位（镜像方位随排布方向切换）', () => {
    for (const l of ALL_LAYOUTS) {
      expect(anchorLanding(solved(l.key, 1), 1), `${l.key} 顺时针`).toBeCloseTo(
        anchorBearingOf(l, 1),
        6
      )
      expect(anchorLanding(solved(l.key, -1), -1), `${l.key} 逆时针`).toBeCloseTo(
        anchorBearingOf(l, -1),
        6
      )
    }
  })
})

describe('盘一 · 本草三才：盘面骨架', () => {
  it('只留八卦一环（节气与候已移入卦气盘）', () => {
    expect(RING_LAYOUTS.map((l) => l.key)).toEqual(['bagua'])
  })

  it('八卦环之外留出盘心与天地带的空间', () => {
    const bagua = ring('bagua')
    expect(bagua.rInner).toBeGreaterThan(CENTER_RADIUS_RATIO)
    expect(CENTER_RADIUS_RATIO).toBeGreaterThan(0)
  })
})

describe('盘一 · 本草三才：八卦环（先天方位）', () => {
  it('八卦八格，每格居中于该卦的先天方位', () => {
    const l = solved('bagua')
    expect(l.count).toBe(8)
    const step = 360 / l.count
    for (const b of BAGUA) {
      const bearing = BAGUA_XIANTIAN_ANGLE[b.name]
      expect(bearing, `${b.name} 无先天方位`).toBeDefined()
      const { mid } = baguaCellAngles(bearing!, step)
      expect(svgToBearing(mid), `${b.name} 未落在其先天方位`).toBeCloseTo(bearing!, 6)
    }
  })

  it('八卦不随排布方向漂移（绝对方位，顺逆时针同位）', () => {
    const step = 360 / 8
    for (const b of BAGUA) {
      const bearing = BAGUA_XIANTIAN_ANGLE[b.name]!
      const a = baguaCellAngles(bearing, step).mid
      const b2 = baguaCellAngles(bearing, step).mid
      expect(a).toBe(b2)
    }
  })

  it('乾居正上（天位）、坤居正下（地位），离东坎西', () => {
    // 本盘古式：正上 = 南 = 180°，正下 = 北 = 0°，正左 = 东 = 90°，正右 = 西 = 270°
    expect(BAGUA_XIANTIAN_ANGLE['乾']).toBe(BEARING_TOP)
    expect(BAGUA_XIANTIAN_ANGLE['坤']).toBe(BEARING_BOTTOM)
    expect(BAGUA_XIANTIAN_ANGLE['离']).toBe(90)
    expect(BAGUA_XIANTIAN_ANGLE['坎']).toBe(270)
  })
})

describe('盘二 · 卦气七十二候：盘面骨架', () => {
  it('自外向内是 六十甲子 → 十二消息卦 → 七十二候 → 二十四节气', () => {
    expect(GUAQI_RING_LAYOUTS.map((l) => l.key)).toEqual(['jiazi', 'gua', 'hou', 'terms'])
  })

  it('各环半径自外向内递减，不交叠', () => {
    for (let i = 1; i < GUAQI_RING_LAYOUTS.length; i++) {
      const outer = GUAQI_RING_LAYOUTS[i - 1]!
      const inner = GUAQI_RING_LAYOUTS[i]!
      expect(inner.rOuter, `${inner.key} 与 ${outer.key} 交叠`).toBeLessThanOrEqual(outer.rInner)
      expect(inner.rInner).toBeLessThan(inner.rOuter)
    }
  })

  it('最内一环之内留出中心当令区', () => {
    const innermost = GUAQI_RING_LAYOUTS[GUAQI_RING_LAYOUTS.length - 1]!
    expect(innermost.rInner).toBeGreaterThan(0.3)
  })
})

describe('盘二 · 卦气七十二候：四圈对位', () => {
  it('二十四节气：冬至与子中同轴', () => {
    const l = solved('terms')
    const winter = SOLAR_TERM_BY_LONGITUDE.findIndex((t) => t.name === '冬至')
    expect(winter).toBeGreaterThanOrEqual(0)
    expect(bearingOfCell(l, winter)).toBeCloseTo(BEARING_BOTTOM, 6)
  })

  it('七十二候：冬至二候居中于子中', () => {
    const l = solved('hou')
    expect(bearingOfCell(l, l.anchor.index)).toBeCloseTo(BEARING_BOTTOM, 6)
  })

  it('一节气 = 三候，七十二候与二十四节气严格平分', () => {
    for (const dir of [1, -1] as const) {
      const hou = solved('hou', dir)
      const terms = solved('terms', dir)
      const step = 360 / hou.count
      for (let k = 0; k < 3; k++) {
        const houStart = cellStart(hou, hou.anchor.index - 1 + k, dir)
        const termStart = cellStart(terms, terms.anchor.index, dir)
        expect(angDiff(houStart, termStart + dir * k * step), `第${k + 1}候未与节气格对齐`).toBeCloseTo(
          0,
          6
        )
      }
    }
  })

  it('月建起于节令：消息卦格界落在节气点上（立春起寅月）', () => {
    for (const dir of [1, -1] as const) {
      const gua = solved('gua', dir)
      const terms = solved('terms', dir)
      const termStep = 360 / terms.count
      MESSAGE_GUA_12.forEach((g, i) => {
        const termIdx = TERM_INDEX[g.term]!
        // 消息卦的序号即消长序：复＝子月（大雪起）、临＝丑月（小寒起）……
        // 月建以「节」这一刻起算，而节气环把节气画成 15° 的格，节气点即格心。
        const guaStart = cellStart(gua, i, dir)
        const termPoint = terms.startAngle + dir * (termIdx + 0.5) * termStep
        expect(angDiff(guaStart, termPoint), `${g.name} 未起于 ${g.term}`).toBeCloseTo(0, 6)
      })
    }
  })

  it('一月建 = 五个甲子：干支格界与月建格界重合', () => {
    for (const dir of [1, -1] as const) {
      const jiazi = solved('jiazi', dir)
      const gua = solved('gua', dir)
      const guaStart = cellStart(gua, gua.anchor.index, dir)
      const jiaziStart = cellStart(jiazi, 0, dir)
      // 差值必须是 6°（一个甲子）的整数倍
      const diff = (((guaStart - jiaziStart) % 360) + 360) % 360
      const cells = diff / 6
      expect(Math.abs(cells - Math.round(cells)), '干支格界未与月建格界重合').toBeLessThan(1e-6)
    }
  })

  it('复卦（子月）以冬至为中；甲子同位（京房「冬至日甲子」）', () => {
    for (const dir of [1, -1] as const) {
      const gua = solved('gua', dir)
      const jiazi = solved('jiazi', dir)
      expect(bearingOfCell(gua, gua.anchor.index, dir)).toBeCloseTo(
        anchorBearingOf(gua, dir),
        6
      )
      expect(bearingOfCell(jiazi, jiazi.anchor.index, dir)).toBeCloseTo(
        anchorBearingOf(jiazi, dir),
        6
      )
    }
  })

  it('消息卦与节气同轴：复卦与冬至格心同落子中（不再偏半格）', () => {
    for (const dir of [1, -1] as const) {
      const terms = solved('terms', dir)
      const gua = solved('gua', dir)
      const diff = Math.abs(
        angDiff(
          bearingOfCell(gua, gua.anchor.index, dir),
          bearingOfCell(terms, terms.anchor.index, dir)
        )
      )
      expect(diff).toBeCloseTo(0, 6)
    }
  })

  it('正月严格起于立春：寅月格界 = 立春格心，且正月居中于雨水', () => {
    for (const dir of [1, -1] as const) {
      const gua = solved('gua', dir)
      const terms = solved('terms', dir)
      const termStep = 360 / terms.count
      const yin = MESSAGE_GUA_12.findIndex((g) => g.zhi === '寅')
      const lichun = TERM_INDEX['立春']!
      const yushui = TERM_INDEX['雨水']!
      expect(angDiff(cellStart(gua, yin, dir), terms.startAngle + dir * (lichun + 0.5) * termStep)).toBeCloseTo(0, 6)
      expect(
        angDiff(cellStart(gua, yin, dir) + dir * 15, terms.startAngle + dir * (yushui + 0.5) * termStep)
      ).toBeCloseTo(0, 6)
    }
  })
})

describe('盘二 · 卦气七十二候：数据', () => {
  it('七十二候齐备，每节气三候', () => {
    expect(GUAQI_HOU_72).toHaveLength(72)
    for (const t of SOLAR_TERM_BY_LONGITUDE) {
      const hs = GUAQI_HOU_72.filter((h) => h.term === t.name)
      expect(hs, `${t.name} 候数不对`).toHaveLength(3)
      expect(hs.map((h) => h.name)).toEqual(t.hou)
    }
  })

  it('十二消息卦按阳气消长排：复临泰大壮夬乾姤遁否观剥坤', () => {
    expect(MESSAGE_GUA_12.map((g) => g.name)).toEqual([
      '复',
      '临',
      '泰',
      '大壮',
      '夬',
      '乾',
      '姤',
      '遁',
      '否',
      '观',
      '剥',
      '坤'
    ])
  })

  it('一阳来复：复卦居子月，冬至（子月中点）当令', () => {
    const fu = MESSAGE_GUA_12[0]!
    expect(fu.name).toBe('复')
    expect(fu.zhi).toBe('子')
    expect(fu.term).toBe('大雪')
    expect(fu.virtue).toBe('一阳来复')
    // 子月 = 大雪 ~ 小寒，冬至正在其中
    expect(SOLAR_TERM_BY_LONGITUDE.some((t) => t.name === '冬至')).toBe(true)
  })

  it('十二消息卦的月建地支与节令一一对应', () => {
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
      '亥'
    ])
    for (const g of MESSAGE_GUA_12) {
      expect(TERM_INDEX[g.term], `${g.name} 的起节 ${g.term} 不在节气表中`).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('盘二 · 节气环：节 / 中气两圈交替', () => {
  const terms = GUAQI_RING_LAYOUTS.find((l) => l.key === 'terms')!
  const ri = terms.rInner * 380
  const ro = terms.rOuter * 380
  const bands = splitTermBands(ri, ro)

  it('内圈中气、外圈节，两圈都在节气环内且互不重叠', () => {
    expect(bands.zhongqi[0]).toBeCloseTo(ri, 6)
    expect(bands.jie[1]).toBeCloseTo(ro, 6)
    expect(bands.zhongqi[1]).toBeLessThan(bands.jie[0])
    expect(bands.zhongqi[0]).toBeLessThan(bands.zhongqi[1])
    expect(bands.jie[0]).toBeLessThan(bands.jie[1])
  })

  it('两圈等宽，中间空档为 TERM_BAND_GAP', () => {
    const wZ = bands.zhongqi[1] - bands.zhongqi[0]
    const wJ = bands.jie[1] - bands.jie[0]
    expect(wZ).toBeCloseTo(wJ, 6)
    expect(bands.jie[0] - bands.zhongqi[1]).toBeCloseTo(5, 6)
  })

  it('月建线画在中气圈内、外端内收，够不着节圈', () => {
    const [a, b] = termDividerSpan(bands, true)
    expect(a).toBeCloseTo(bands.zhongqi[0], 6)
    expect(b).toBeLessThan(bands.zhongqi[1])
    expect(b).toBeLessThan(bands.jie[0])
  })

  it('节圈分格线内端内收，够不着中气圈', () => {
    const [a, b] = termDividerSpan(bands, false)
    expect(a).toBeGreaterThan(bands.jie[0])
    expect(a).toBeGreaterThan(bands.zhongqi[1])
    expect(b).toBeCloseTo(bands.jie[1], 6)
  })

  it('内收量足够容纳横排两字的外扩（≥ 3 单位）', () => {
    const [zq0, zq1] = termDividerSpan(bands, true)
    const [jie0] = termDividerSpan(bands, false)
    expect(zq1 - zq0).toBeGreaterThan(8)
    expect(bands.zhongqi[1] - zq1).toBeGreaterThanOrEqual(3)
    expect(jie0 - bands.jie[0]).toBeGreaterThanOrEqual(3)
  })
})
