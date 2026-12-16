/**
 * 本草天地人 · 环层布局与方位锚点（两盘）
 *
 * ════════════════════════════════════════════════════════════════════
 *  本盘分作两盘平铺 —— 一个盘放不下，就分作两个：
 *
 *  〔盘一 · 本草三才〕  八卦 → 天地带 → 盘心
 *      讲「药」：这味药是什么性、什么味。
 *
 *  〔盘二 · 卦气七十二候〕  六十甲子 → 十二消息卦 → 七十二候 → 二十四节气 → 中心当令
 *      讲「时」：现在是什么候、什么卦、什么节。
 *      底本为卦氣七十二候圖（候应文字见《逸周书·时训解》《礼记·月令》）。
 *
 *  两盘同一时间源、同一视口、同一方位 —— 正下恒为子中（冬至），
 *  于是「当令」在两盘上指的是同一个点，可互相对看。
 *
 *  【方位基准】
 *  沿用站内罗盘古式「上南下北、左东右西」：
 *    正上 = 南（午）· 正下 = 北（子）· 正左 = 东（卯）· 正右 = 西（酉）
 *  与易象罗盘同源，于是两盘的冬至、子中永远同轴。
 *
 *  【锚点声明】
 *    八卦   乾在正上（南 = 天位），每格居中于先天方位
 *    节气   冬至格中心落在正下（子中）
 *    候     冬至二候居中于正下（与节气格严格三分）
 *    消息卦 复卦（子月）以冬至为中 —— 与节气同轴，月建分界落在节气点上
 *    甲子   甲子以冬至为中（京房「冬至日甲子」），故一月建恰为五个甲子
 *
 *  【自检】
 *  utils/bencao/__tests__/rings.spec.ts 断言：
 *    · 每一层都声明锚点，锚点顺／逆时针同位
 *    · 两盘的半径不交叠
 *    · 卦气盘四圈严格对位（候三分为节气、月建五分为甲子）
 * ════════════════════════════════════════════════════════════════════
 */

import { bearingToSvg, svgToBearing } from '@/utils/yixiang/geometry'
import { SOLAR_TERM_BY_LONGITUDE } from '@/data/yixiang/solarTerms'

/** 方位角（bearing）：0° = 正北，顺时针增加（地理罗盘标准） */
export type Bearing = number

/** 锚点落点方式 */
export type AnchorMode = 'center' | 'start'

/** 环的方位锚点 */
export interface RingAnchor {
  /** 锚点标签 */
  label: string
  /** 目标方位角（顺时针排布时） */
  bearing: Bearing
  /** 锚点在环内的格序号（0 起） */
  index: number
  /** 落点方式：center = 格心落在方位上；start = 格起点落在方位上 */
  mode?: AnchorMode
  /**
   * 逆时针排布时的方位角（缺省 = bearing）。
   *
   * 供「锚点落在格界而非格心」的环使用：逆时针排布会把整环绕锚点镜像，
   * 落在格起点的锚点会翻到该格的另一端，须另声明镜像方位（±半格）。
   * 消息卦与甲子已改为以冬至**格心**为中，顺／逆时针同位，不再需要镜像。
   */
  mirrorBearing?: Bearing
}

export interface BencaoRingLayout {
  /** 环标识 */
  key: string
  /** 环名 */
  label: string
  /** 对应维度 / 象 */
  dim: 'bagua' | 'shi' | 'hou' | 'gua' | 'jiazi'
  /** 内半径占比（相对盘面外接圆） */
  rInner: number
  /** 外半径占比 */
  rOuter: number
  /** 分格数 */
  count: number
  /** 起始角（SVG 空间；实际值由 resolveStartAngle 算出） */
  startAngle: number
  /** 方位锚点 */
  anchor: RingAnchor
  /** 环的读法说明 */
  description: string
}

/** 正上（南 · 午）方位角 */
export const BEARING_TOP = 180
/** 正下（北 · 子）方位角 */
export const BEARING_BOTTOM = 0

/** 二十四节气在黄经序中的格序号（索引 0 = 春分） */
const TERM_WINTER_SOLSTICE = SOLAR_TERM_BY_LONGITUDE.findIndex((t) => t.name === '冬至')

/** 二十四节气环：冬至与子中同轴（与易象罗盘、本草三才盘一致） */
export const TERM_ANCHOR: RingAnchor = {
  label: '冬至',
  bearing: BEARING_BOTTOM,
  index: TERM_WINTER_SOLSTICE,
}
/** 七十二候环：冬至二候居中于子中 */
export const HOU_ANCHOR: RingAnchor = {
  label: '冬至二候',
  bearing: BEARING_BOTTOM,
  index: TERM_WINTER_SOLSTICE * 3 + 1,
}

/**
 * 八卦环：乾在正上（南 = 天位），坤在正下（北 = 地位）。
 *
 * 八卦格**不参与起始角排布** —— 每格居中于该卦的先天方位，
 * 与易象罗盘同一套算法（baguaCellAngles），顺／逆时针都不改其位。
 */
export const BAGUA_ANCHOR: RingAnchor = {
  label: '乾',
  bearing: BEARING_TOP,
  index: 0,
  mode: 'center',
}

/**
 * 十二消息卦环：复卦（子月）以冬至为中。
 *
 * 与节气环同轴（冬至格心 = 正下），于是子月跨冬至、寅月起于立春点 ——
 * 月建分界落在二十四节气点上，而不是节气格的格界上。
 */
export const MESSAGE_GUA_ANCHOR: RingAnchor = {
  label: '复',
  bearing: BEARING_BOTTOM,
  index: 0,
  mode: 'center',
}

/**
 * 六十甲子环：甲子以冬至为中（京房「冬至日甲子」）。
 *
 * 与消息卦同轴，30° 一月建 = 5 × 6° 甲子，干支格界与月建格界恒重合。
 */
export const JIAZI_ANCHOR: RingAnchor = {
  label: '甲子',
  bearing: BEARING_BOTTOM,
  index: 0,
  mode: 'center',
}

export const RING_ANCHORS: Readonly<Record<string, RingAnchor>> = Object.freeze({
  bagua: BAGUA_ANCHOR,
  terms: TERM_ANCHOR,
  hou: HOU_ANCHOR,
  gua: MESSAGE_GUA_ANCHOR,
  jiazi: JIAZI_ANCHOR,
})

/**
 * 盘一 · 本草三才盘 的环层顺序（由外向内）
 *
 * 只留八卦：二十四节气与七十二候已移入卦气盘（盘二），
 * 两处重复只会让两盘都变糊；天地带与盘心因此得以放大。
 */
export const RING_LAYOUTS: readonly BencaoRingLayout[] = Object.freeze([
  {
    key: 'bagua',
    label: '八卦',
    dim: 'bagua',
    rInner: 0.83,
    rOuter: 0.96,
    count: 8,
    startAngle: 0,
    anchor: RING_ANCHORS.bagua!,
    description: '八卦。乾居正上（南 = 天位）、坤居正下（北 = 地位），与天地轴同向',
  },
])

/**
 * 盘二 · 卦气七十二候盘 的环层顺序（由外向内）
 *
 * 径向层次照卦氣七十二候圖：六十甲子 → 十二消息卦 → 七十二候 → 二十四节气。
 * 四圈严格对位：月建分界 = 节气点（立春起寅月）；一月建 = 五个甲子；一节气 = 三候。
 *
 * ⚠️ 最外还有一圈**365 日发丝刻度**（不参与等分格布局，由 GuaQiDial 按真实
 * 节气日期自绘，故不入本表）—— 与回归年盘的外盘面同一做法。
 * 本表四个环收窄、贴紧，为刻度环与径向候应文字让出空间。
 */
export const GUAQI_RING_LAYOUTS: readonly BencaoRingLayout[] = Object.freeze([
  {
    key: 'jiazi',
    label: '六十甲子',
    dim: 'jiazi',
    rInner: 0.872,
    rOuter: 0.938,
    count: 60,
    startAngle: 0,
    anchor: RING_ANCHORS.jiazi!,
    description: '六十甲子。甲子以冬至为中（京房「冬至日甲子」），一月建恰为五个甲子',
  },
  {
    key: 'gua',
    label: '十二消息卦',
    dim: 'gua',
    rInner: 0.742,
    rOuter: 0.866,
    count: 12,
    startAngle: 0,
    anchor: RING_ANCHORS.gua!,
    description: '十二消息卦。一卦主一月建（节→节），复卦以冬至为中，寅月起于立春；格内画六爻',
  },
  {
    key: 'hou',
    label: '七十二候',
    dim: 'hou',
    rInner: 0.602,
    rOuter: 0.736,
    count: 72,
    startAngle: 0,
    anchor: RING_ANCHORS.hou!,
    description: '七十二候。每节气三候，与所属节气严格三分；候应文字沿半径竖排',
  },
  {
    key: 'terms',
    label: '二十四节气',
    dim: 'shi',
    rInner: 0.5,
    rOuter: 0.596,
    count: 24,
    startAngle: 0,
    anchor: RING_ANCHORS.terms!,
    description: '时之所在。冬至与子中同轴；外圈十二节、内圈十二中气交替，节字落格心、中气格界即月建线',
  },
])

/** 本草三才盘中心区半径占比（天地带的内缘） */
export const CENTER_RADIUS_RATIO = 0.4

/* ── 节气环：节 / 中气两圈交替 ─────────────────────────────── */

/** 两圈之间的空档（半径单位） */
export const TERM_BAND_GAP = 5

/** 分格线朝另一圈的一端内收量：横排两字在盘左右两侧沿半径外扩 ~8 单位，线要让开 */
export const TERM_DIVIDER_INSET = 3

export interface TermBands {
  /** 内圈：十二中气，格界即月建线 */
  zhongqi: readonly [number, number]
  /** 外圈：十二节，字落格心 */
  jie: readonly [number, number]
}

/** 把节气环按「内中气 / 外节」一分为二，中间留空档 */
export function splitTermBands(ri: number, ro: number, gap: number = TERM_BAND_GAP): TermBands {
  const mid = (ri + ro) / 2
  return {
    zhongqi: [ri, mid - gap / 2],
    jie: [mid + gap / 2, ro],
  }
}

/**
 * 分格线的径向区间。
 *  - 节角 = 月建线，画在中气圈内，外端内收，够不着节圈的字；
 *  - 中气角 = 节圈分格线，内端内收，够不着中气圈的字。
 */
export function termDividerSpan(
  bands: TermBands,
  isJie: boolean,
  inset: number = TERM_DIVIDER_INSET,
): readonly [number, number] {
  if (isJie) return [bands.zhongqi[0], bands.zhongqi[1] - inset]
  return [bands.jie[0] + inset, bands.jie[1]]
}

/**
 * 由锚点反解环的起始角。
 *
 * 等分格（mode = center）：锚点格圆心 = startAngle + dir × (index + 0.5) × step
 * 起算格（mode = start）  ：锚点格起点 = startAngle + dir × index × step
 *
 * 逆时针排布时，若锚点声明了 mirrorBearing，则改用镜像方位
 * （见 RingAnchor.mirrorBearing 的说明）。
 */
export function resolveStartAngle(layout: BencaoRingLayout, dir: 1 | -1 = 1): number {
  const a = layout.anchor
  if (!a) return layout.startAngle
  const step = 360 / layout.count
  const bearing = dir === -1 && a.mirrorBearing !== undefined ? a.mirrorBearing : a.bearing
  const svgAnchor = bearingToSvg(bearing)
  const offset = a.mode === 'start' ? a.index : a.index + 0.5
  const raw = svgAnchor - dir * offset * step
  return ((raw % 360) + 360) % 360
}

/** 锚点在给定排布方向下实际使用的方位角 */
export function anchorBearingOf(layout: BencaoRingLayout, dir: 1 | -1 = 1): Bearing {
  const a = layout.anchor
  if (dir === -1 && a.mirrorBearing !== undefined) return a.mirrorBearing
  return a.bearing
}

/** 环内第 index 格的圆心方位角 */
export function bearingOfCell(layout: BencaoRingLayout, index: number, dir: 1 | -1 = 1): number {
  const step = 360 / layout.count
  return svgToBearing(layout.startAngle + dir * (index + 0.5) * step)
}

/** 锚点实际落点（等分格算圆心，起算格算起点） */
export function anchorLanding(layout: BencaoRingLayout, dir: 1 | -1 = 1): number {
  const a = layout.anchor
  const step = 360 / layout.count
  const offset = a.mode === 'start' ? a.index : a.index + 0.5
  return svgToBearing(layout.startAngle + dir * offset * step)
}
