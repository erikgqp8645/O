/**
 * 五行 · 配属与生克 · 单一真理源
 *
 * ════════════════════════════════════════════════════════════════════
 *  来源
 *    播客《33. 五行养生指南：五色五味五脏五音五液五季…怎么都是五啊？》
 *    https://www.xiaoyuzhoufm.com/episode/67488bfdc3b2a2f33432c3da
 *    文字依据：《尚书·洪范》《素问·金匮真言论》《素问·灵兰秘典论》
 *
 *  结构
 *    order 为周天位序（顺时针相生）：
 *      0 木 → 1 火 → 2 土 → 3 金 → 4 水 →（回木）
 *    相克为五行星弦：
 *      木克土 · 土克水 · 水克火 · 火克金 · 金克木
 *
 *  ⚠️ 五行主配色不在此处定义 —— 统一取 `utils/wuxing.ts` 的
 *     WUXING_COLORS（全盘配色单一真理源）；本文件只放「配属」。
 * ════════════════════════════════════════════════════════════════════
 */

import type { WuxingElement } from '@/utils/wuxing'

export interface WuxingRow {
  /** 五行 */
  element: WuxingElement
  /** 周天位序（顺时针相生：木 0 → 火 1 → 土 2 → 金 3 → 水 4） */
  order: number
  /** 五行之名义（《尚书·洪范》） */
  definition: string
  /** 五季 */
  season: string
  /** 五音 */
  tone: string
  /** 五音唱名 */
  solfege: string
  /** 五色 */
  color: string
  /** 五色示意色值（取自传统色，供圆图色点使用） */
  colorHex: string
  /** 五味 */
  flavor: string
  /** 五味之用 */
  flavorAction: string
  /** 五脏 */
  organ: string
  /** 五腑（《灵枢·本输》脏腑相合） */
  fu: string
  /** 五官（《素问·阴阳应象大论》） */
  sense: string
  /** 形体 */
  bodyForm: string
  /** 其华 */
  manifestation: string
  /** 情志 */
  emotion: string
  /** 五方 */
  direction: string
  /** 五化 */
  transformation: string
  /** 五脏官职（《素问·灵兰秘典论》） */
  official: string
  /** 五液 */
  liquid: string
  /** 相生：本行生谁 */
  generates: WuxingElement
  /** 相克：本行克谁 */
  overcomes: WuxingElement
  /** 相克取象 */
  overcomingImage: string
}

export const WUXING_ROWS: readonly WuxingRow[] = Object.freeze([
  {
    element: '木',
    order: 0,
    definition: '木曰曲直',
    season: '春',
    tone: '角',
    solfege: 'mi',
    color: '青',
    colorHex: '#3FAE6B',
    flavor: '酸',
    flavorAction: '收',
    organ: '肝',
    fu: '胆',
    sense: '目',
    bodyForm: '筋',
    manifestation: '爪',
    emotion: '怒',
    direction: '东',
    transformation: '生',
    official: '将军之官 · 谋虑出焉',
    liquid: '泪',
    generates: '火',
    overcomes: '土',
    overcomingImage: '植物破土而出',
  },
  {
    element: '火',
    order: 1,
    definition: '火曰炎上',
    season: '夏',
    tone: '徵',
    solfege: 'so',
    color: '赤',
    colorHex: '#E74C3C',
    flavor: '苦',
    flavorAction: '坚',
    organ: '心',
    fu: '小肠',
    sense: '舌',
    bodyForm: '脉',
    manifestation: '面',
    emotion: '喜',
    direction: '南',
    transformation: '长',
    official: '君主之官 · 神明出焉',
    liquid: '汗',
    generates: '土',
    overcomes: '金',
    overcomingImage: '火熔金为金水',
  },
  {
    element: '土',
    order: 2,
    definition: '土爰稼穑',
    season: '长夏',
    tone: '宫',
    solfege: 'do',
    color: '黄',
    colorHex: '#E8C547',
    flavor: '甘',
    flavorAction: '缓',
    organ: '脾',
    fu: '胃',
    sense: '口',
    bodyForm: '肉',
    manifestation: '唇',
    emotion: '思',
    direction: '中',
    transformation: '化',
    official: '仓廪之官 · 五味出焉',
    liquid: '涎',
    generates: '金',
    overcomes: '水',
    overcomingImage: '堤坝挡水',
  },
  {
    element: '金',
    order: 3,
    definition: '金曰从革',
    season: '秋',
    tone: '商',
    solfege: 're',
    color: '白',
    colorHex: '#F2EAD8',
    flavor: '辛',
    flavorAction: '散',
    organ: '肺',
    fu: '大肠',
    sense: '鼻',
    bodyForm: '皮',
    manifestation: '毛',
    emotion: '悲',
    direction: '西',
    transformation: '收',
    official: '相傅之官 · 治节出焉',
    liquid: '涕',
    generates: '水',
    overcomes: '木',
    overcomingImage: '斧子砍树',
  },
  {
    element: '水',
    order: 4,
    definition: '水曰润下',
    season: '冬',
    tone: '羽',
    solfege: 'la',
    color: '黑',
    colorHex: '#3C3C4E',
    flavor: '咸',
    flavorAction: '软',
    organ: '肾',
    fu: '膀胱',
    sense: '耳',
    bodyForm: '骨',
    manifestation: '发',
    emotion: '恐',
    direction: '北',
    transformation: '藏',
    official: '作强之官 · 伎巧出焉',
    liquid: '唾',
    generates: '木',
    overcomes: '火',
    overcomingImage: '水灭火',
  },
] as const)

/** 五行 → 配属行 */
export const WUXING_BY_ELEMENT: Readonly<Record<WuxingElement, WuxingRow>> = Object.freeze(
  Object.fromEntries(WUXING_ROWS.map((r) => [r.element, r])) as Record<WuxingElement, WuxingRow>,
)

/** 相生序（顺时针一圈） */
export const WUXING_GENERATION: readonly WuxingElement[] = WUXING_ROWS.map((r) => r.element)

/** 相生链：木生火、火生土、土生金、金生水、水生木 */
export const generationOf = (e: WuxingElement): WuxingElement => WUXING_BY_ELEMENT[e].generates

/** 相克链：木克土、土克水、水克火、火克金、金克木 */
export const overcomingOf = (e: WuxingElement): WuxingElement => WUXING_BY_ELEMENT[e].overcomes
