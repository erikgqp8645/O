/**
 * 本草 · 气味时三盘 · 纯逻辑自检
 *
 * 断言口径：
 *   · 气盘四气与盘心「平」均可多选（不互斥）、味盘多选、全选 = 不筛选
 *   · 时盘按真实节气日期落位：冬至正下、正月建寅、月建格界 = 节气点
 *   · 2026 年节气日期与实际一致（立春 2-04 … 冬至 12-22）
 *   · 针一定落在它所属的节气格与月建格之内（含跨年时间）
 */
import { describe, expect, it } from 'vitest'

import { HERB_VIEWS } from '@/data/bencao'
import { TERM_INDEX } from '@/data/bencao/guaqi'
import { isJieTerm } from '@/data/yixiang/solarTerms'
import { QI_RING_VALUES, WEI_RING_VALUES } from '@/utils/bencao/dims'
import {
  TIME_TAG_MAX_LENGTH,
  TIME_TAG_PRESETS,
  angleOfDay,
  buildTimeRing,
  countHerbs,
  describeTime,
  effectiveQi,
  effectiveWei,
  monthEntryOf,
  normalizeTag,
  placeOnRing,
  ringYearOf,
  solarTermAt,
  spanArcs,
  termEntryOf,
  toggleQi,
  toggleWei,
  type QiKey,
  type TimeInput,
  type TimeRing,
} from '@/utils/bencao/qiweiShi'
import { inSector } from '@/utils/yixiang/geometry'

const at = (year: number, month: number, day: number, hour = 0, minute = 0): TimeInput => ({
  year,
  month,
  day,
  hour,
  minute,
})

/** 2025 环年：冬至 2025-12-21 → 冬至 2026-12-22，环内含 2026 全年 */
const ring = buildTimeRing(2025)
const termByName = (name: string) => ring.terms.find((t) => t.name === name)!
/** 某格（日序 start → end）在环上的张角 */
const spanOf = (start: number, end: number) => ((end - start) * 360) / ring.days
/** 针角是否落在日序 [start, end) 这一格内 */
const inCell = (angle: number, start: number, end: number) =>
  inSector(angle, angleOfDay(ring, start), angleOfDay(ring, start) + spanOf(start, end))

describe('气盘 · 多选', () => {
  it('四气可多选，再点取消', () => {
    let s: QiKey[] = []
    s = toggleQi(s, '温')
    expect(s).toEqual(['温'])
    s = toggleQi(s, '热')
    expect(s).toEqual(['温', '热'])
    // 返回值按盘面位序（寒凉平温热）排列
    s = toggleQi(s, '寒')
    expect(s).toEqual(['寒', '温', '热'])
    s = toggleQi(s, '温')
    expect(s).toEqual(['寒', '热'])
    s = toggleQi(s, '寒')
    s = toggleQi(s, '热')
    expect(s).toEqual([])
  })

  it('「平」可与四气同时选中，再点取消', () => {
    let s = toggleQi([], '平')
    expect(s).toEqual(['平'])
    s = toggleQi(s, '温')
    expect(s).toEqual(['平', '温'])
    s = toggleQi(s, '热')
    expect(s).toEqual(['平', '温', '热'])
    s = toggleQi(s, '寒')
    expect(s).toEqual(['寒', '平', '温', '热'])
    s = toggleQi(s, '平')
    expect(s).toEqual(['寒', '温', '热'])
    s = toggleQi(s, '寒')
    s = toggleQi(s, '温')
    s = toggleQi(s, '热')
    expect(s).toEqual([])
  })

  it('五格全选后返回完整五格，再点取消其一', () => {
    let s: QiKey[] = []
    for (const k of ['平', '热', '凉', '温', '寒'] as QiKey[]) s = toggleQi(s, k)
    expect(s).toEqual(['寒', '凉', '平', '温', '热'])
  })
})

describe('味盘 · 多选', () => {
  it('五味多选、不设上限，再点取消', () => {
    let s = toggleWei([], '辛')
    expect(s).toEqual(['辛'])
    s = toggleWei(s, '酸')
    expect(s).toEqual(['酸', '辛'])
    s = toggleWei(s, '甘')
    expect(s).toEqual(['酸', '甘', '辛'])
    s = toggleWei(s, '辛')
    expect(s).toEqual(['酸', '甘'])
    s = toggleWei(s, '酸')
    s = toggleWei(s, '甘')
    expect(s).toEqual([])
  })

  it('五味全选与全不选等效（不筛选）', () => {
    const all = WEI_RING_VALUES.reduce((s, k) => toggleWei(s, k), [] as (typeof WEI_RING_VALUES)[number][])
    expect(all).toHaveLength(5)
    expect(effectiveWei(all)).toEqual([])
    expect(effectiveWei([])).toEqual([])
    expect(effectiveWei(['酸', '咸'])).toEqual(['酸', '咸'])
  })
})

describe('气 / 味 · 筛选计数', () => {
  const total = HERB_VIEWS.length
  const withQi = (key: string) => HERB_VIEWS.filter((h) => h.qiValue?.key === key).length
  const withWei = (key: string) => HERB_VIEWS.filter((h) => h.qiwei.wei.includes(key)).length

  it('不选 = 全选 = 全库', () => {
    expect(countHerbs(HERB_VIEWS, { qi: [], wei: [] })).toBe(total)
    expect(countHerbs(HERB_VIEWS, { qi: [...QI_RING_VALUES], wei: [...WEI_RING_VALUES] })).toBe(
      total
    )
    expect(effectiveQi([...QI_RING_VALUES])).toEqual([])
  })

  it('气多选含「平」按并集筛：平 + 温 = 平数 + 温数', () => {
    expect(countHerbs(HERB_VIEWS, { qi: ['平', '温'], wei: [] })).toBe(
      withQi('平') + withQi('温')
    )
    expect(effectiveQi(['平', '温'])).toEqual(['平', '温'])
  })

  it('单选一气 / 一味：计数与逐味核对一致', () => {
    for (const k of ['寒', '平', '温', '热'] as QiKey[]) {
      expect(countHerbs(HERB_VIEWS, { qi: [k], wei: [] })).toBe(withQi(k))
    }
    for (const k of WEI_RING_VALUES) {
      expect(countHerbs(HERB_VIEWS, { qi: [], wei: [k] })).toBe(withWei(k))
    }
    expect(withQi('寒')).toBeGreaterThan(0)
    expect(withQi('寒')).toBeLessThan(total)
  })

  it('气与味同时筛：不多于单独筛', () => {
    const qiOnly = countHerbs(HERB_VIEWS, { qi: ['温'], wei: [] })
    const weiOnly = countHerbs(HERB_VIEWS, { qi: [], wei: ['辛'] })
    const both = countHerbs(HERB_VIEWS, { qi: ['温'], wei: ['辛'] })
    expect(both).toBeLessThanOrEqual(qiOnly)
    expect(both).toBeLessThanOrEqual(weiOnly)
  })

  it('无据（待补）的气不计入任何气筛选', () => {
    const missing = HERB_VIEWS.filter((h) => !h.qiValue).length
    expect(missing).toBeGreaterThan(0)
    expect(countHerbs(HERB_VIEWS, { qi: ['平'], wei: [] })).toBe(withQi('平'))
    expect(countHerbs(HERB_VIEWS, { qi: ['平'], wei: [] }) + missing).toBeLessThan(total)
  })
})

describe('时盘 · 环（真实节气日期）', () => {
  it('冬至在正下，顺时针一周回到冬至', () => {
    expect(angleOfDay(ring, ring.start)).toBeCloseTo(90, 9)
    expect(angleOfDay(ring, ring.end)).toBeCloseTo(90, 9)
    expect(ring.days).toBe(366) // 冬至 2025-12-21 → 冬至 2026-12-22
    expect(ring.terms).toHaveLength(24)
    expect(ring.terms[0]!.name).toBe('冬至')
    expect(ring.terms.map((t) => t.name)).toEqual([
      '冬至', '小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满',
      '芒种', '夏至', '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪',
    ])
  })

  it('2026 年节气日期与实际一致', () => {
    const md = (name: string) => {
      const t = termByName(name)
      return `${t.month}-${t.day}`
    }
    // 环内自小寒（2026-01）到大雪（2026-12）的 23 个节气
    expect(Object.fromEntries(ring.terms.slice(1).map((t) => [t.name, md(t.name)]))).toEqual({
      小寒: '1-5', 大寒: '1-20', 立春: '2-4', 雨水: '2-18', 惊蛰: '3-5', 春分: '3-20',
      清明: '4-5', 谷雨: '4-20', 立夏: '5-5', 小满: '5-21', 芒种: '6-5', 夏至: '6-21',
      小暑: '7-7', 大暑: '7-23', 立秋: '8-7', 处暑: '8-23', 白露: '9-7', 秋分: '9-23',
      寒露: '10-8', 霜降: '10-23', 立冬: '11-7', 小雪: '11-22', 大雪: '12-7',
    })
    // 环的终点 = 冬至 2026-12-22
    const endDate = new Date(ring.end * 86_400_000)
    expect([endDate.getUTCFullYear(), endDate.getUTCMonth() + 1, endDate.getUTCDate()]).toEqual([
      2026, 12, 22,
    ])
    // 环的起点 = 冬至 2025-12-21
    const startDate = new Date(ring.start * 86_400_000)
    expect([startDate.getUTCFullYear(), startDate.getUTCMonth() + 1, startDate.getUTCDate()]).toEqual([
      2025, 12, 21,
    ])
  })

  it('节与中气交替，节气格序号即黄经序', () => {
    expect(ring.terms.map((t) => t.isJie)).toEqual([
      false, true, false, true, false, true, false, true, false, true, false, true,
      false, true, false, true, false, true, false, true, false, true, false, true,
    ])
    for (const t of ring.terms) expect(t.index).toBe(TERM_INDEX[t.name])
  })

  it('月建格界 = 节气点，正月建寅，子月跨冬至', () => {
    expect(ring.months.map((m) => m.name)).toEqual([
      '十一月', '十二月', '正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月',
    ])
    const zheng = ring.months[2]!
    expect(zheng.zhi).toBe('寅')
    expect(zheng.startTerm).toBe('立春')
    expect(zheng.endTerm).toBe('惊蛰')
    expect(zheng.spans).toEqual([[termByName('立春').start, termByName('惊蛰').start]])
    expect(zheng.days).toBe(29)

    const zi = ring.months[0]!
    expect(zi.zhi).toBe('子')
    expect(zi.startTerm).toBe('大雪')
    expect(zi.endTerm).toBe('小寒')
    // 子月被环的起止点（冬至）分成环末、环首两段
    expect(zi.spans).toEqual([
      [termByName('大雪').start, ring.end],
      [ring.start, termByName('小寒').start],
    ])

    for (const m of ring.months) {
      expect(isJieTerm(m.startTerm)).toBe(true)
      expect(isJieTerm(m.endTerm)).toBe(true)
    }
    // 十二月建在角度上首尾相接，一圈不重不漏
    for (let j = 0; j < 12; j++) {
      const a = ring.months[j]!
      const b = ring.months[(j + 1) % 12]!
      expect(angleOfDay(ring, a.spans.at(-1)![1])).toBeCloseTo(angleOfDay(ring, b.spans[0]![0]), 6)
    }
  })

  it('某一天属于哪个环年', () => {
    expect(ringYearOf(new Date(2026, 11, 16))).toBe(2025)
    expect(ringYearOf(new Date(2026, 11, 21))).toBe(2025)
    expect(ringYearOf(new Date(2026, 11, 22))).toBe(2026)
    expect(ringYearOf(new Date(2027, 0, 4))).toBe(2026)
    expect(ringYearOf(new Date(2027, 0, 5))).toBe(2026)
  })
})

describe('时盘 · 落位', () => {
  it('某公历日的真实节气与第几日', () => {
    expect(solarTermAt(2026, 12, 16)).toEqual({ name: '大雪', dayNo: 10 })
    expect(solarTermAt(2026, 12, 22)).toEqual({ name: '冬至', dayNo: 1 })
    expect(solarTermAt(2026, 12, 21)).toEqual({ name: '大雪', dayNo: 15 })
    expect(solarTermAt(2026, 2, 4)).toEqual({ name: '立春', dayNo: 1 })
    // 1 月上旬仍属上一年的冬至（冬至 2025-12-21）
    expect(solarTermAt(2026, 1, 1)).toEqual({ name: '冬至', dayNo: 12 })
  })

  it('2026-12-16 14:30 落在大雪 · 十一月，针在冬至之前', () => {
    const p = placeOnRing(ring, at(2026, 12, 16, 14, 30))
    expect(p.termName).toBe('大雪')
    expect(p.monthName).toBe('十一月')
    expect(p.zhi).toBe('子')
    expect(p.dayNo).toBe(10)
    expect(inCell(p.angle, termByName('大雪').start, ring.end)).toBe(true)
    expect(p.angle).toBeGreaterThan(80)
    expect(p.angle).toBeLessThan(90)
  })

  it('立春当日进正月，前一日仍属十二月', () => {
    const li = placeOnRing(ring, at(2026, 2, 4))
    expect(li.termName).toBe('立春')
    expect(li.monthName).toBe('正月')
    expect(li.dayNo).toBe(1)

    const before = placeOnRing(ring, at(2026, 2, 3))
    expect(before.termName).toBe('大寒')
    expect(before.monthName).toBe('十二月')
    expect(before.dayNo).toBe(15)
  })

  it('环年内每一日、每一刻的针都落在自己的节气格与月建格之内', () => {
    const termCell = (index: number) => {
      const k = ring.terms.findIndex((t) => t.index === index)
      const t = ring.terms[k]!
      const end = k === 23 ? ring.end : ring.terms[k + 1]!.start
      return [t.start, end] as const
    }
    for (let dn = ring.start; dn < ring.end; dn++) {
      const d = new Date(dn * 86_400_000)
      const y = d.getUTCFullYear()
      const m = d.getUTCMonth() + 1
      const day = d.getUTCDate()
      for (const [h, min] of [[0, 0], [12, 0], [23, 59]] as const) {
        const p = placeOnRing(ring, at(y, m, day, h, min))
        const [ts, te] = termCell(p.termIndex)
        expect(inCell(p.angle, ts, te), `${y}-${m}-${day} ${h}:${min} 节气格`).toBe(true)
        const mo = ring.months[p.monthIndex]!
        expect(
          mo.spans.some(([a, b]) => inCell(p.angle, a, b)),
          `${y}-${m}-${day} ${h}:${min} 月建格`,
        ).toBe(true)
      }
    }
  })

  it('跨年的时间按回归月日落位，节气与月建取该年的真实值', () => {
    const p = placeOnRing(ring, at(2000, 3, 15, 9, 0))
    expect(p.termName).toBe('惊蛰')
    expect(p.monthName).toBe('二月')
    const t = termByName('惊蛰')
    expect(inCell(p.angle, t.start, termByName('春分').start)).toBe(true)
  })
})

describe('时盘 · 条目与读数', () => {
  it('点选节气格 / 月建格得到条目', () => {
    expect(termEntryOf(ring, TERM_INDEX['清明']!, 1)).toEqual({
      id: 1, kind: 'term', year: 2026, month: 4, day: 5, hour: 0, minute: 0,
    })
    expect(monthEntryOf(ring, 2, 2)).toEqual({
      id: 2, kind: 'month', year: 2026, month: 2, day: 4, hour: 0, minute: 0,
    })
    expect(termEntryOf(ring, -1, 3)).toBeNull()
    expect(monthEntryOf(ring, 12, 3)).toBeNull()
  })

  it('节气 / 月建 / 日期三类条目的读数', () => {
    const term = describeTime(ring, termEntryOf(ring, TERM_INDEX['清明']!, 1)!)
    expect(term.title).toBe('清明')
    expect(term.sub).toBe('节气 · 三月')
    expect(term.big).toBe('清明')
    expect(term.line2).toBe('三月 · 辰月')

    const month = describeTime(ring, monthEntryOf(ring, 2, 2)!)
    expect(month.title).toBe('正月')
    expect(month.sub).toBe('月建 · 寅月')
    expect(month.line2).toBe('立春 → 惊蛰')
    expect(month.line3).toBe('02-04 起 · 29 日')

    const date = describeTime(ring, { id: 3, kind: 'date', ...at(2026, 12, 16, 14, 30) })
    expect(date.title).toBe('12-16 14:30')
    expect(date.sub).toBe('大雪 · 十一月')
    expect(date.big).toBe('大雪')
    expect(date.line2).toBe('十一月 · 大雪第 10 日')
    expect(date.line3).toBe('2026-12-16 14:30')
  })

  it('环年随焦点切换后，旧条目按月日落位仍在自己的格里', () => {
    const next: TimeRing = buildTimeRing(2026)
    const old = describeTime(next, { id: 1, kind: 'date', ...at(2026, 12, 16, 14, 30) })
    expect(old.termName).toBe('大雪')
    const t = next.terms.find((x) => x.name === '大雪')!
    const a0 = angleOfDay(next, t.start)
    expect(inSector(old.angle, a0, a0 + ((next.end - t.start) * 360) / next.days)).toBe(true)
  })
})

describe('时盘 · 标签与顺时针区间', () => {
  it('常用标签：种 / 开花 / 结果 / 采摘', () => {
    expect(TIME_TAG_PRESETS).toEqual(['种', '开花', '结果', '采摘'])
  })

  it('标签归一：去首尾空白、限长；空串 = 无标签', () => {
    expect(normalizeTag('  种  ')).toBe('种')
    expect(normalizeTag('')).toBe('')
    expect(normalizeTag('   ')).toBe('')
    expect(normalizeTag('一二三四五六七八九十')).toHaveLength(TIME_TAG_MAX_LENGTH)
  })

  it('条目带标签时读数与列表都保留标签', () => {
    const entry = { ...termEntryOf(ring, TERM_INDEX['芒种']!, 1)!, tag: '  种 ' }
    const r = describeTime(ring, entry)
    expect(r.tag).toBe('种')
    expect(r.title).toBe('芒种')
    const plain = describeTime(ring, termEntryOf(ring, TERM_INDEX['芒种']!, 2)!)
    expect(plain.tag).toBe('')
  })

  it('顺时针区间：相邻两条依次连弧，零条 / 一条不出区间', () => {
    expect(spanArcs([])).toEqual([])
    expect(spanArcs([90])).toEqual([])
    expect(spanArcs([30, 90, 150])).toEqual([
      { from: 30, to: 90 },
      { from: 90, to: 150 },
    ])
  })

  it('顺时针区间跨过 0°（冬至）时 to > 360；同角度跳过；最后一条不绕回第一条', () => {
    expect(spanArcs([300, 60])).toEqual([{ from: 300, to: 420 }])
    expect(spanArcs([300, 300, 60])).toEqual([{ from: 300, to: 420 }])
    expect(spanArcs([90, 30])).toEqual([{ from: 90, to: 390 }])
  })
})
