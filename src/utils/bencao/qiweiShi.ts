/**
 * 本草 · 气味时三盘 · 纯逻辑
 *
 * ════════════════════════════════════════════════════════════════════
 *  三件事，全部无状态、无副作用：
 *
 *   气盘  五格（四气 + 盘心「平」）均可多选，不设上限；再点一次取消。
 *   味盘  五味多选，不设上限。
 *   时盘  时间落位 —— 按真实节气日期（`getSolarTermPositions` / `getDayOfYear`）
 *         把一个时刻放到「冬至正下、顺时针一周」的环上，得到它的节气格、
 *         月建格与针角。跨年的时间按回归月日落位，年份只用于算该日的真实节气与月建。
 *
 *  另：筛选计数（全选 = 不筛选）与时间条目的读数文案。
 *
 *  方位：罗盘古式「上南下北」，正下 = 子中 = 冬至（`TERM_ANCHOR`）。
 *  自检：`src/utils/bencao/__tests__/qiweiShi.spec.ts`
 * ════════════════════════════════════════════════════════════════════
 */
import { MESSAGE_GUA_12, TERM_INDEX, messageGuaOf, monthNameOf } from '@/data/bencao/guaqi'
import { isJieTerm } from '@/data/yixiang/solarTerms'
import type { HerbView } from '@/data/bencao'
import {
  dateFromDayOfYear,
  getDayOfYear,
  getSolarTermPositions,
  isGregorianLeapYear,
  type SolarTermPosition,
} from '@/utils/chineseCalendar'
import { QI_RING_VALUES, WEI_RING_VALUES } from '@/utils/bencao/dims'
import { TERM_ANCHOR } from '@/utils/bencao/rings'
import { bearingToSvg, inSector, normalizeAngle } from '@/utils/yixiang/geometry'

/* ── 气 / 味：选择 ──────────────────────────────────────────── */

export type QiKey = (typeof QI_RING_VALUES)[number]
export type WeiKey = (typeof WEI_RING_VALUES)[number]

/**
 * 点选一格气（四气 + 盘心「平」均可多选，不设上限）。
 *  · 已选 → 取消
 *  · 未选 → 加入（「平」可与任一四气同时选中）
 * 返回值按盘面位序（寒凉平温热）排列，便于稳定显示。
 */
export function toggleQi(selected: readonly QiKey[], key: QiKey): QiKey[] {
  const next = selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]
  return QI_RING_VALUES.filter((k) => next.includes(k))
}

/** 点选一格味：多选、不设上限，再点取消。返回值按盘面位序（酸苦甘辛咸）排列。 */
export function toggleWei(selected: readonly WeiKey[], key: WeiKey): WeiKey[] {
  const next = selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]
  return WEI_RING_VALUES.filter((k) => next.includes(k))
}

/** 实际生效的气筛选：五格全选 = 不筛选（与全不选等效）；否则按已选（含平）筛。 */
export function effectiveQi(selected: readonly QiKey[]): QiKey[] {
  return QI_RING_VALUES.every((k) => selected.includes(k)) ? [] : [...selected]
}

/** 实际生效的味筛选：五味全选 = 不筛选（与全不选等效）。 */
export function effectiveWei(selected: readonly WeiKey[]): WeiKey[] {
  return WEI_RING_VALUES.every((k) => selected.includes(k)) ? [] : [...selected]
}

/* ── 气 / 味：筛选计数 ──────────────────────────────────────── */

export interface QiWeiFilter {
  qi: readonly QiKey[]
  wei: readonly WeiKey[]
}

/** 一味药是否落在当前气 / 味筛选内（无据的维度不计入任何筛选） */
export function matchesQiWei(h: HerbView, filter: QiWeiFilter): boolean {
  const qi = effectiveQi(filter.qi)
  const wei = effectiveWei(filter.wei)
  if (qi.length > 0) {
    const key = h.qiValue?.key
    if (!key || !qi.includes(key as QiKey)) return false
  }
  if (wei.length > 0 && !h.qiwei.wei.some((w) => wei.includes(w as WeiKey))) return false
  return true
}

/** 落在当前气 / 味筛选内的药味数 */
export function countHerbs(views: readonly HerbView[], filter: QiWeiFilter): number {
  let n = 0
  for (const h of views) if (matchesQiWei(h, filter)) n++
  return n
}

/* ── 时：环与落位 ──────────────────────────────────────────── */

const DAY_MS = 86_400_000
const WINTER_SOLSTICE = '冬至'

/** 冬至锚点换算到 SVG 空间（正下 = 90°） */
export const ORIGIN_SVG = bearingToSvg(TERM_ANCHOR.bearing)

/** 公历 y-m-d 的整数日序（UTC 算术；越界日期自动进位，如 2 月 29 日 → 3 月 1 日） */
export function dayNumber(year: number, month: number, day: number): number {
  return Math.round(Date.UTC(year, month - 1, day) / DAY_MS)
}

/** 某公历年的第 doy 日的整数日序 */
function dayNumberOfYear(year: number, doy: number): number {
  return Math.round(Date.UTC(year, 0, doy) / DAY_MS)
}

/** 节气定位按年缓存：同一年的节气日期是常量，不必每次点选都重算 */
const positionsCache = new Map<number, readonly SolarTermPosition[]>()
function positionsOf(year: number): readonly SolarTermPosition[] {
  let p = positionsCache.get(year)
  if (!p) {
    p = getSolarTermPositions(year)
    positionsCache.set(year, p)
  }
  return p
}

function termOf(year: number, name: string): SolarTermPosition {
  const t = positionsOf(year).find((p) => p.name === name)
  if (!t) throw new Error(`qiweiShi: ${year} 年缺节气「${name}」`)
  return t
}

export interface RingTerm {
  name: string
  /** 节气格序号（黄经序，春分 = 0） */
  index: number
  /** 节（true）/ 中气（false） */
  isJie: boolean
  /** 在环上的起始日序 */
  start: number
  /** 起始日（公历） */
  year: number
  month: number
  day: number
}

export interface RingMonth {
  /** 月建序号（子月 = 0，与十二消息卦同序） */
  index: number
  zhi: string
  name: string
  /** 起于该节令 */
  startTerm: string
  /** 止于下一节令 */
  endTerm: string
  /**
   * 该月建在环上的日序区间 [起, 止)。
   * 子月跨冬至，被环的起止点分成两段：环末的「大雪 → 冬至」与环首的「冬至 → 小寒」；
   * 其余月建各一段。
   */
  spans: readonly (readonly [number, number])[]
  /** 该月建的天数（跨年子月为两段之和） */
  days: number
}

export interface TimeRing {
  /** 环年：冬至(year) → 冬至(year + 1) */
  year: number
  /** 环的起止日序与总天数（365 / 366） */
  start: number
  end: number
  days: number
  /** 二十四节气，按环上顺序（冬至起，顺时针） */
  terms: readonly RingTerm[]
  /** 十二月建，按环上顺序（子月起）；格界 = 节气点，正月建寅 */
  months: readonly RingMonth[]
}

function ringTerm(p: SolarTermPosition, year: number): RingTerm {
  const d = dateFromDayOfYear(year, p.dayOfYear)
  return {
    name: p.name,
    index: TERM_INDEX[p.name] ?? -1,
    isJie: isJieTerm(p.name),
    start: dayNumberOfYear(year, p.dayOfYear),
    year,
    month: d.getMonth() + 1,
    day: d.getDate(),
  }
}

/**
 * 造某一环年的环：冬至(year) 在正下，顺时针走到冬至(year + 1) 回到正下。
 *
 * 节气格与月建格都按**真实节气日期**落位（与 365 日刻度同一把尺），
 * 故针一定落在它所属的节气格与月建格之内。
 */
export function buildTimeRing(year: number): TimeRing {
  const ws = termOf(year, WINTER_SOLSTICE)
  const start = dayNumberOfYear(year, ws.dayOfYear)
  const end = dayNumberOfYear(year + 1, termOf(year + 1, WINTER_SOLSTICE).dayOfYear)

  const terms: RingTerm[] = [ringTerm(ws, year)]
  for (const p of positionsOf(year + 1)) {
    if (p.name !== WINTER_SOLSTICE) terms.push(ringTerm(p, year + 1))
  }

  // 月建：节 → 节，格界 = 节气点，正月建寅。
  // 子月跨冬至，被环的起止点分成两段：环末「大雪 → 冬至」+ 环首「冬至 → 小寒」；
  // 其余月建整月落在环内：小寒起丑月（k = 1），立春起寅月（k = 3）……立冬起亥月（k = 21）。
  const months: RingMonth[] = MESSAGE_GUA_12.map((g, j) => {
    const s = terms[j === 0 ? 23 : 2 * j - 1]!
    const e = terms[j === 0 ? 1 : 2 * j + 1]!
    const spans: (readonly [number, number])[] =
      j === 0
        ? [
            [s.start, end],
            [start, e.start],
          ]
        : [[s.start, e.start]]
    return {
      index: j,
      zhi: g.zhi,
      name: monthNameOf(g.zhi),
      startTerm: s.name,
      endTerm: e.name,
      spans,
      days: spans.reduce((n, [a, b]) => n + (b - a), 0),
    }
  })

  return { year, start, end, days: end - start, terms, months }
}

/** 某公历日落在哪个环年（冬至之前属上一环年） */
export function ringYearOfDate(year: number, month: number, day: number): number {
  const ws = dayNumberOfYear(year, termOf(year, WINTER_SOLSTICE).dayOfYear)
  return dayNumber(year, month, day) >= ws ? year : year - 1
}

/** 某一天落在哪个环年（冬至之前属上一环年） */
export function ringYearOf(date: Date): number {
  return ringYearOfDate(date.getFullYear(), date.getMonth() + 1, date.getDate())
}

/** 环上第 k 个节气格的日序区间 [起, 止) */
export function termSpan(ring: TimeRing, k: number): readonly [number, number] {
  return [ring.terms[k]!.start, k === ring.terms.length - 1 ? ring.end : ring.terms[k + 1]!.start]
}

/** 环上某一日序的角度（SVG 空间；冬至正下，顺时针） */
export function angleOfDay(ring: TimeRing, dn: number): number {
  return normalizeAngle(ORIGIN_SVG + (dn - ring.start) * (360 / ring.days))
}

/**
 * 某公历日的真实节气（按该日所属年份的节气日期算）与它是该节气第几日。
 * 1 月上旬、小寒之前，仍属上一年的冬至。
 */
export function solarTermAt(
  year: number,
  month: number,
  day: number,
): { name: string; dayNo: number } {
  const terms = positionsOf(year)
  const doy = getDayOfYear(new Date(year, month - 1, day))
  let cur = terms[terms.length - 1]!
  for (const p of terms) {
    if (p.dayOfYear > doy) break
    cur = p
  }
  if (cur.name === WINTER_SOLSTICE && doy < terms[0]!.dayOfYear) {
    const prev = termOf(year - 1, WINTER_SOLSTICE)
    const prevDays = isGregorianLeapYear(year - 1) ? 366 : 365
    return { name: WINTER_SOLSTICE, dayNo: doy + prevDays - prev.dayOfYear + 1 }
  }
  return { name: cur.name, dayNo: doy - cur.dayOfYear + 1 }
}

export interface TimeInput {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

export interface PlacedTime {
  /** 针角（SVG 空间，0° 正右、90° 正下，顺时针） */
  angle: number
  /** 节气格序号（黄经序） */
  termIndex: number
  termName: string
  /** 月建格序号（子月 = 0） */
  monthIndex: number
  monthName: string
  zhi: string
  /** 该节气第几日 */
  dayNo: number
}

/**
 * 把一个时刻放到环上。
 *
 *  · 节气与月建：按该日**所属年份**的真实节气算（跨年亦然）。
 *  · 针角：
 *      - 本环年的时间用真实日期；
 *      - 跨年的时间按回归月日落位 —— 环年的冬至年与下一公历年里各有一个同月同日，
 *        取落在该时间真实节气格内的那个（冬至落在 12-21 还是 12-22 各年不同，
 *        这样针不会因差一天而落到邻格）。
 */
export function placeOnRing(ring: TimeRing, t: TimeInput): PlacedTime {
  const { name, dayNo } = solarTermAt(t.year, t.month, t.day)
  const gua = messageGuaOf(name)
  const monthIndex = gua ? MESSAGE_GUA_12.findIndex((g) => g.zhi === gua.zhi) : -1
  const termIndex = TERM_INDEX[name] ?? -1
  const frac = (t.hour * 60 + t.minute) / 1440

  let dn: number
  if (ringYearOfDate(t.year, t.month, t.day) === ring.year) {
    dn = dayNumber(t.year, t.month, t.day) + frac
  } else {
    const k = ring.terms.findIndex((x) => x.index === termIndex)
    const [ts, te] = termSpan(ring, k)
    const a0 = angleOfDay(ring, ts)
    const a1 = a0 + ((te - ts) * 360) / ring.days
    const candidates = [dayNumber(ring.year, t.month, t.day), dayNumber(ring.year + 1, t.month, t.day)]
    const hit = candidates.find((c) => inSector(angleOfDay(ring, c + frac), a0, a1))
    dn = (hit ?? candidates[0]!) + frac
  }

  return {
    angle: angleOfDay(ring, dn),
    termIndex,
    termName: name,
    monthIndex,
    monthName: gua ? monthNameOf(gua.zhi) : '',
    zhi: gua?.zhi ?? '',
    dayNo,
  }
}

/* ── 时：条目与读数 ────────────────────────────────────────── */

export type TimeKind = 'term' | 'month' | 'date'

/** 添加时间时的常用标签（可自由输入其它标签） */
export const TIME_TAG_PRESETS: readonly string[] = Object.freeze(['种', '开花', '结果', '采摘'])

/** 标签最长字数 */
export const TIME_TAG_MAX_LENGTH = 8

/** 标签归一：去首尾空白，最多 8 字；空串 = 无标签 */
export function normalizeTag(raw: string): string {
  return raw.trim().slice(0, TIME_TAG_MAX_LENGTH)
}

/**
 * 相邻两条（按列表顺序 ①→②、②→③……）之间的顺时针弧段。
 *
 * 输入为各条目在环上的 SVG 角度（0..360），返回 `[from, to]`（顺时针递增，to 可 > 360）。
 * 只有一条或相邻两条同角度（弧长 ≈ 0）时跳过；最后一条不绕回第一条。
 */
export function spanArcs(angles: readonly number[]): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = []
  for (let i = 0; i + 1 < angles.length; i++) {
    const from = normalizeAngle(angles[i]!)
    const b = normalizeAngle(angles[i + 1]!)
    const diff = (b - from + 360) % 360
    if (diff < 1e-6) continue
    out.push({ from, to: from + diff })
  }
  return out
}

export interface TimeEntry extends TimeInput {
  id: number
  kind: TimeKind
  /** 标签（种 / 开花 / 结果 / 采摘……）；省略 = 无标签 */
  tag?: string
}

/** 点选节气格得到的条目：该节气在环上的起始日 00:00 */
export function termEntryOf(ring: TimeRing, termIndex: number, id: number): TimeEntry | null {
  const t = ring.terms.find((x) => x.index === termIndex)
  if (!t) return null
  return { id, kind: 'term', year: t.year, month: t.month, day: t.day, hour: 0, minute: 0 }
}

/** 点选月建格得到的条目：该月建在环上的起始日（节令当日）00:00 */
export function monthEntryOf(ring: TimeRing, monthIndex: number, id: number): TimeEntry | null {
  const m = ring.months[monthIndex]
  if (!m) return null
  const s = ring.terms.find((x) => x.name === m.startTerm)!
  return { id, kind: 'month', year: s.year, month: s.month, day: s.day, hour: 0, minute: 0 }
}

export interface TimeReading extends PlacedTime {
  /** 列表标题 */
  title: string
  /** 列表副题 */
  sub: string
  /** 盘心大字 */
  big: string
  line2: string
  line3: string
  /** 标签；空串 = 无标签 */
  tag: string
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** 条目在环上的落位 + 列表 / 盘心读数文案 */
export function describeTime(ring: TimeRing, entry: TimeEntry): TimeReading {
  const p = placeOnRing(ring, entry)
  const md = `${pad2(entry.month)}-${pad2(entry.day)}`
  const hm = `${pad2(entry.hour)}:${pad2(entry.minute)}`
  const tag = normalizeTag(entry.tag ?? '')

  if (entry.kind === 'month') {
    const m = ring.months[p.monthIndex]
    return {
      ...p,
      tag,
      title: p.monthName,
      sub: `月建 · ${p.zhi}月`,
      big: p.monthName,
      line2: m ? `${m.startTerm} → ${m.endTerm}` : '',
      line3: `${md} 起 · ${m ? m.days : 0} 日`,
    }
  }
  if (entry.kind === 'term') {
    return {
      ...p,
      tag,
      title: p.termName,
      sub: `节气 · ${p.monthName}`,
      big: p.termName,
      line2: `${p.monthName} · ${p.zhi}月`,
      line3: `${md} 起 · 第 ${p.dayNo} 日`,
    }
  }
  return {
    ...p,
    tag,
    title: `${md} ${hm}`,
    sub: `${p.termName} · ${p.monthName}`,
    big: p.termName,
    line2: `${p.monthName} · ${p.termName}第 ${p.dayNo} 日`,
    line3: `${entry.year}-${md} ${hm}`,
  }
}
