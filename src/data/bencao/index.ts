/**
 * 本草数据层
 *
 * ════════════════════════════════════════════════════════════════════
 *  把《本草述校注》解析出的四份底本合成一份可直接消费的记录：
 *
 *    herbs.json      573 味：卷 / 部 / 页码 / 味性毒 / 药用部位
 *    notes.json      气味原文 + 诸家之说
 *    yuan.json       〔愚按〕全文（篇幅大，按需加载）
 *    appearance.json 由释名段自动提取的色 / 形 / 质 / 地 / 时（带证据原文）
 *    taxonomy.json   卷部树
 *
 *  【待补】
 *  任一维度在底本中无据时，返回 null —— 界面据此显示「待补」，
 *  不用默认值、不用假数据填坑。
 * ════════════════════════════════════════════════════════════════════
 */

import herbsRaw from './herbs.json'
import notesRaw from './notes.json'
import appearanceRaw from './appearance.json'
import taxonomyRaw from './taxonomy.json'
import {
  qiOf,
  seOf,
  xingOf,
  zhiOf,
  type QiValue
} from '@/utils/bencao/dims'

export type Trihe = '天' | '地' | '人'

/** 味性毒 */
export interface HerbQiwei {
  /** 味：酸苦甘辛咸（可兼多味） */
  wei: string[]
  /** 性：寒凉平温热（保留「微」「大」程度） */
  xing: string | null
  /** 毒：无毒小毒有毒 */
  du: string | null
}

/** 底本条目 */
export interface HerbRecord {
  slug: string
  name: string
  aliases: string[]
  /** 所属目录药目行原名 */
  tocName: string | null
  /** 部 */
  bu: string | null
  /** 卷 */
  juan: number | null
  /** 原书页码 */
  page: number | null
  /** 三才归属 */
  trihe: Trihe | null
  /** 药用部位小节 */
  parts: string[]
  qiwei: HerbQiwei
  /** 气味参照：本格无〔气味〕段，但同目录药目下别格有 */
  qiweiRef: string | null
}

/** 形色质地时的原文抽取 */
export interface Appearance {
  se?: string
  xing?: string
  zhi?: string
  di?: string
  shi?: string
  evidence?: Partial<Record<'se' | 'xing' | 'zhi' | 'di' | 'shi', string>>
}

/** 气味原文 */
export interface HerbNote {
  qiwei?: string | null
  schools?: string | null
}

/** 合成后的完整记录 */
export interface HerbView extends HerbRecord {
  /** 形色质地时原文抽取 */
  appearance: Appearance | null
  /** 气味原文与诸家之说 */
  note: HerbNote | null
  /** 气的归类（气之向） */
  qiValue: QiValue | null
  /** 色归类 */
  seClass: string | null
  /** 形归类 */
  xingClass: string | null
  /** 质归类 */
  zhiClass: string | null
  /** 地（原文短语） */
  diText: string | null
  /** 时（原文短语） */
  shiText: string | null
}

export const HERBS: readonly HerbRecord[] = herbsRaw as unknown as HerbRecord[]
export const NOTES: Readonly<Record<string, HerbNote>> = notesRaw as unknown as Record<
  string,
  HerbNote
>
export const APPEARANCE: Readonly<Record<string, Appearance>> =
  appearanceRaw as unknown as Record<string, Appearance>

export const TAXONOMY = taxonomyRaw as unknown as {
  juanTitles: { no: number; suffix: string; title: string; bu: string | null; trihe: Trihe | null }[]
  juan: { no: number; bu: string | null; trihe: Trihe | null; count: number }[]
  bu: string[]
}

/** slug → 记录 */
const BY_SLUG = new Map(HERBS.map((h) => [h.slug, h]))

/** 药名 → 记录（含别名） */
const BY_NAME = new Map<string, HerbRecord>()
for (const h of HERBS) {
  if (!BY_NAME.has(h.name)) BY_NAME.set(h.name, h)
  for (const a of h.aliases) if (!BY_NAME.has(a)) BY_NAME.set(a, h)
}

export function herbBySlug(slug: string): HerbRecord | undefined {
  return BY_SLUG.get(slug)
}

export function herbByName(name: string): HerbRecord | undefined {
  return BY_NAME.get(name)
}

/** 合成视图：把四份底本并到一条记录上 */
export function herbView(h: HerbRecord): HerbView {
  const ap = APPEARANCE[h.slug] ?? null
  return {
    ...h,
    appearance: ap,
    note: NOTES[h.slug] ?? null,
    qiValue: qiOf(h.qiwei.xing),
    seClass: seOf(ap?.se),
    xingClass: xingOf(ap?.xing),
    zhiClass: zhiOf(ap?.zhi),
    diText: ap?.di ?? null,
    shiText: ap?.shi ?? null
  }
}

/** 全库视图（一次性算好，573 条开销可忽略） */
export const HERB_VIEWS: readonly HerbView[] = HERBS.map(herbView)

/** 愚按全文按需加载（583 KB，不进首屏包） */
export async function loadYuan(): Promise<Record<string, string>> {
  const mod = await import('./yuan.json')
  return mod.default as unknown as Record<string, string>
}

/* ──────────────────────────────────────────────
   筛选
   ────────────────────────────────────────────── */

export interface HerbFilter {
  /** 关键词（药名 / 别名 / 目录药目） */
  keyword?: string
  /** 气的原字（寒 / 大寒 / 微温 …） */
  qi?: string | null
  /** 味 */
  wei?: string | null
  /** 部 */
  bu?: string | null
  /** 三才 */
  trihe?: Trihe | null
  /** 毒性 */
  du?: string | null
}

function matchKeyword(h: HerbRecord, kw: string): boolean {
  const k = kw.trim()
  if (!k) return true
  return (
    h.name.includes(k) ||
    h.slug.includes(k) ||
    (h.tocName ?? '').includes(k) ||
    h.aliases.some((a) => a.includes(k))
  )
}

/** 按条件筛选全库 */
export function filterHerbs(
  views: readonly HerbView[],
  filter: HerbFilter
): HerbView[] {
  const kw = filter.keyword ?? ''
  return views.filter((h) => {
    if (!matchKeyword(h, kw)) return false
    if (filter.qi && h.qiwei.xing !== filter.qi) return false
    if (filter.wei && !h.qiwei.wei.includes(filter.wei)) return false
    if (filter.bu && h.bu !== filter.bu) return false
    if (filter.trihe && h.trihe !== filter.trihe) return false
    if (filter.du && h.qiwei.du !== filter.du) return false
    return true
  })
}

/** 某一维在全库里的取值集合（用于筛选项） */
export function distinctValues(
  views: readonly HerbView[],
  pick: (h: HerbView) => string | null | undefined
): string[] {
  const set = new Set<string>()
  for (const h of views) {
    const v = pick(h)
    if (v) set.add(v)
  }
  return [...set].sort()
}
