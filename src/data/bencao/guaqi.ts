/**
 * 卦气七十二候 · 数据层
 *
 * ════════════════════════════════════════════════════════════════════
 *  出处与结构
 *
 *  底本：卦氣七十二候圖（传世图谱，文字见《逸周书·时训解》《礼记·月令》），
 *  取其径向层次，由外向内：
 *
 *    1  六十甲子    60 格，一格六度（京房六十卦：一卦五日）
 *    2  十二消息卦  12 格，一卦主一月建（节→节）
 *    3  七十二候    72 格，每节气三候，格内小字为候应
 *    4  二十四节气  24 格，一格十五度
 *    ─  中心（当令）
 *
 *  四圈严格对位：
 *    · 月建起于节气点（每 30° 一月建，两节气；立春起寅月）
 *    · 一月建 = 五个甲子（30° = 5 × 6°）
 *    · 一节气 = 三候（15° = 3 × 5°）
 *
 *  【消息卦的消长序】
 *  十二消息卦按「阳气消长」排，不是按卦序：
 *    子（复·一阳来复）→ 丑（临·二阳）→ 寅（泰·三阳开泰）→ 卯（大壮·四阳）
 *    → 辰（夬·五阳）→ 巳（乾·六爻纯阳）→ 午（姤·一阴始生）→ 未（遁·二阴）
 *    → 申（否·三阴否塞）→ 酉（观·四阴）→ 戌（剥·五阴剥阳）→ 亥（坤·六爻纯阴）
 *  冬至（子月中点）正是一阳来复的复卦，与京房「冬至日甲子」同源。
 * ════════════════════════════════════════════════════════════════════
 */

import { SOLAR_TERM_BY_LONGITUDE } from '@/data/yixiang/solarTerms'

/** 十二消息卦 */
export interface MessageGua {
  /** 卦名 */
  name: string
  /** 起于该节令（本卦主此节至下一节） */
  term: string
  /** 月建地支 */
  zhi: string
  /** 卦德 */
  virtue: string
  /** 上下卦（象） */
  trigram: string
  /** 六爻：1 = 阳（实线），0 = 阴（断线）；下标 0 = 初爻（下），5 = 上爻 */
  lines: readonly number[]
}

/**
 * 月建名（正月建寅）
 *
 * 十二辰配月：寅为正月、卯为二月……丑为十二月。
 * 卦气图的月建与消息卦同格（节→节，30° 一格），故盘上月建名直接由地支取。
 */
export const MONTH_NAME_BY_ZHI: Readonly<Record<string, string>> = Object.freeze({
  寅: '正月',
  卯: '二月',
  辰: '三月',
  巳: '四月',
  午: '五月',
  未: '六月',
  申: '七月',
  酉: '八月',
  戌: '九月',
  亥: '十月',
  子: '十一月',
  丑: '十二月',
})

/** 地支 → 月建名（正月建寅）；未知地支返回空串 */
export const monthNameOf = (zhi: string): string => MONTH_NAME_BY_ZHI[zhi] ?? ''

/**
 * 十二消息卦（按月建顺次，自大雪起）
 *
 * 大雪起子月，复卦居中于冬至 —— 一阳来复。
 */
export const MESSAGE_GUA_12: readonly MessageGua[] = Object.freeze([
  {
    name: '复',
    term: '大雪',
    zhi: '子',
    virtue: '一阳来复',
    trigram: '地雷',
    lines: [1, 0, 0, 0, 0, 0],
  },
  {
    name: '临',
    term: '小寒',
    zhi: '丑',
    virtue: '二阳渐长',
    trigram: '地泽',
    lines: [1, 1, 0, 0, 0, 0],
  },
  {
    name: '泰',
    term: '立春',
    zhi: '寅',
    virtue: '三阳开泰',
    trigram: '地天',
    lines: [1, 1, 1, 0, 0, 0],
  },
  {
    name: '大壮',
    term: '惊蛰',
    zhi: '卯',
    virtue: '四阳大壮',
    trigram: '雷天',
    lines: [1, 1, 1, 1, 0, 0],
  },
  {
    name: '夬',
    term: '清明',
    zhi: '辰',
    virtue: '五阳决去',
    trigram: '泽天',
    lines: [1, 1, 1, 1, 1, 0],
  },
  {
    name: '乾',
    term: '立夏',
    zhi: '巳',
    virtue: '六爻纯阳',
    trigram: '乾',
    lines: [1, 1, 1, 1, 1, 1],
  },
  {
    name: '姤',
    term: '芒种',
    zhi: '午',
    virtue: '一阴始生',
    trigram: '天风',
    lines: [0, 1, 1, 1, 1, 1],
  },
  {
    name: '遁',
    term: '小暑',
    zhi: '未',
    virtue: '二阴渐长',
    trigram: '天山',
    lines: [0, 0, 1, 1, 1, 1],
  },
  {
    name: '否',
    term: '立秋',
    zhi: '申',
    virtue: '三阴否塞',
    trigram: '天地',
    lines: [0, 0, 0, 1, 1, 1],
  },
  {
    name: '观',
    term: '白露',
    zhi: '酉',
    virtue: '四阴观仰',
    trigram: '风地',
    lines: [0, 0, 0, 0, 1, 1],
  },
  {
    name: '剥',
    term: '寒露',
    zhi: '戌',
    virtue: '五阴剥阳',
    trigram: '山地',
    lines: [0, 0, 0, 0, 0, 1],
  },
  {
    name: '坤',
    term: '立冬',
    zhi: '亥',
    virtue: '六爻纯阴',
    trigram: '坤',
    lines: [0, 0, 0, 0, 0, 0],
  },
])

/** 一候 */
export interface HouEntry {
  /** 全局序号 0–71 */
  index: number
  /** 所属节气 */
  term: string
  /** 第几候：0 初候 / 1 二候 / 2 三候 */
  order: 0 | 1 | 2
  /** 候应（物候名） */
  name: string
}

/** 候序名 */
export const HOU_ORDER_NAME: readonly string[] = Object.freeze(['初候', '二候', '三候'])

/** 七十二候（按节气黄经序，每节气三候） */
export const GUAQI_HOU_72: readonly HouEntry[] = Object.freeze(
  SOLAR_TERM_BY_LONGITUDE.flatMap((t, ti) =>
    t.hou.map((name, k) => ({
      index: ti * 3 + k,
      term: t.name,
      order: k as 0 | 1 | 2,
      name,
    })),
  ),
)

/** 六十甲子（外圈；甲子起于子月，与冬至同轴） */
export const JIAZI_60: readonly string[] = Object.freeze(
  Array.from({ length: 60 }, (_, i) => {
    const stems = '甲乙丙丁戊己庚辛壬癸'
    const branches = '子丑寅卯辰巳午未申酉戌亥'
    return stems[i % 10]! + branches[i % 12]!
  }),
)

/** 节气名 → 在黄经序中的下标 */
export const TERM_INDEX: Readonly<Record<string, number>> = Object.freeze(
  SOLAR_TERM_BY_LONGITUDE.reduce<Record<string, number>>((acc, t, i) => {
    acc[t.name] = i
    return acc
  }, {}),
)

/** 节令（十二节，月建之分界）→ 在黄经序中的下标 */
export const MONTH_TERM_INDEX: Readonly<Record<string, number>> = Object.freeze(
  MESSAGE_GUA_12.reduce<Record<string, number>>((acc, g) => {
    acc[g.term] = TERM_INDEX[g.term] ?? 0
    return acc
  }, {}),
)

/**
 * 当前月建对应的消息卦。
 *
 * 月建自「节令」起算：某节令到下一节令之间，卦气主该卦。
 * @param termName 当前节气名
 */
export function messageGuaOf(termName: string): MessageGua | null {
  const idx = TERM_INDEX[termName]
  if (idx === undefined) return null
  // 从当前节气往回找最近的一个节令（节令即十二消息卦的起点）
  for (let back = 0; back < 24; back++) {
    const i = (((idx - back) % 24) + 24) % 24
    const term = SOLAR_TERM_BY_LONGITUDE[i]!.name
    const gua = MESSAGE_GUA_12.find((g) => g.term === term)
    if (gua) return gua
  }
  return null
}

/**
 * 当前候在七十二候中的序号。
 * @param termName 当前节气名
 * @param houIndex 当前是第几候（0/1/2）
 */
export function houIndexOf(termName: string, houIndex: number): number {
  const ti = TERM_INDEX[termName]
  if (ti === undefined) return -1
  return ti * 3 + houIndex
}
