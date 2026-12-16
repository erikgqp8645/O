/**
 * 本草 · 药目目录与药名搜索（侧栏用纯函数）
 *
 * ════════════════════════════════════════════════════════════════
 *  · 目录：按《本草述校注》的「部」分组（34 部、573 味），
 *    卷号由 taxonomy.juan 反查（底本 herb.juan 个别条目不齐，不作准）。
 *    组序按卷号升序，同卷「上」在「下」前。
 *  · 搜索：药名 / slug / 目录药目（含括注别名，如「黄耆(一作黄芪)」）/
 *    别名，模糊包含匹配；同名精确 > 前缀 > 药名包含 > 目录药目 > 别名。
 * ════════════════════════════════════════════════════════════════
 */
import { HERB_VIEWS, TAXONOMY } from '@/data/bencao'

/** 可接受的输入形态（HerbView 或已整理的 entry，可空字段由 toEntry 归一） */
export interface HerbCatalogSource {
  slug: string
  name: string
  aliases: readonly string[]
  tocName?: string | null
  bu?: string | null
  juan?: number | null
}

export interface HerbCatalogEntry {
  slug: string
  name: string
  aliases: readonly string[]
  /** 目录药目原名（含括注别名，供搜索「黄芪 → 黄耆」） */
  tocName: string
  bu: string
  juan: number | null
}

export interface HerbCatalogGroup {
  /** 分组键（部名） */
  key: string
  bu: string
  juan: number | null
  /** 展示标题，如「卷之七 · 山草部上」 */
  label: string
  herbs: readonly HerbCatalogEntry[]
}

const CN_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']

/** 1–99 → 中文数字（卷之一 … 卷之三十二） */
export function chineseNumber(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 99) return String(n)
  if (n < 10) return CN_DIGITS[n] ?? String(n)
  const tens = Math.floor(n / 10)
  const ones = n % 10
  const head = tens === 1 ? '十' : `${CN_DIGITS[tens]}十`
  return ones ? `${head}${CN_DIGITS[ones]}` : head
}

export function juanTitle(no: number): string {
  return `卷之${chineseNumber(no)}`
}

function baseBu(bu: string): string {
  return bu.replace(/[上下]$/, '')
}

const JUAN_BY_BASE = new Map<string, number>()
for (const j of TAXONOMY.juan) {
  if (!j.bu) continue
  const k = baseBu(j.bu)
  if (!JUAN_BY_BASE.has(k)) JUAN_BY_BASE.set(k, j.no)
}

/** 部名 → 卷号（查 taxonomy.juan；山草部上/下同卷） */
export function juanOfBu(bu: string): number | null {
  return JUAN_BY_BASE.get(baseBu(bu)) ?? null
}

const BU_ORDER = new Map<string, number>()
TAXONOMY.bu.forEach((b, i) => BU_ORDER.set(b, i))

function buSuffixRank(bu: string): number {
  if (bu.endsWith('上')) return 0
  if (bu.endsWith('下')) return 1
  return 2
}

function toEntry(h: HerbCatalogSource): HerbCatalogEntry {
  return {
    slug: h.slug,
    name: h.name,
    aliases: h.aliases,
    tocName: h.tocName ?? '',
    bu: h.bu ?? '未分部',
    juan: h.juan ?? null
  }
}

/** 全库分组（默认 573 味；测试可传入子集） */
export function buildCatalogGroups(
  herbs: readonly HerbCatalogSource[] = HERB_VIEWS
): HerbCatalogGroup[] {
  const byBu = new Map<string, HerbCatalogEntry[]>()
  for (const h of herbs) {
    const e = toEntry(h)
    const list = byBu.get(e.bu)
    if (list) list.push(e)
    else byBu.set(e.bu, [e])
  }
  const groups: HerbCatalogGroup[] = []
  for (const [bu, list] of byBu) {
    const juan = juanOfBu(bu) ?? list.find((h) => h.juan != null)?.juan ?? null
    groups.push({
      key: bu,
      bu,
      juan,
      label: juan != null ? `${juanTitle(juan)} · ${bu}` : bu,
      herbs: list
    })
  }
  groups.sort((a, b) => {
    const ja = a.juan ?? 999
    const jb = b.juan ?? 999
    if (ja !== jb) return ja - jb
    const sa = buSuffixRank(a.bu)
    const sb = buSuffixRank(b.bu)
    if (sa !== sb) return sa - sb
    return (BU_ORDER.get(a.bu) ?? 999) - (BU_ORDER.get(b.bu) ?? 999)
  })
  return groups
}

/** 药名 / 目录药目 / 别名模糊搜索；空串返回 [] */
export function searchHerbs(
  query: string,
  herbs: readonly HerbCatalogSource[] = HERB_VIEWS
): HerbCatalogEntry[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const hits: { entry: HerbCatalogEntry; score: number; i: number }[] = []
  herbs.forEach((raw, i) => {
    const h = toEntry(raw)
    const name = h.name.toLowerCase()
    const slug = h.slug.toLowerCase()
    const toc = h.tocName.toLowerCase()
    let score = -1
    if (name === q || slug === q) score = 0
    else if (name.startsWith(q) || slug.startsWith(q)) score = 1
    else if (name.includes(q) || slug.includes(q)) score = 2
    else if (toc.includes(q)) score = 3
    else if (h.aliases.some((a) => a.toLowerCase().includes(q))) score = 4
    if (score >= 0) hits.push({ entry: h, score, i })
  })
  hits.sort((a, b) => a.score - b.score || a.i - b.i)
  return hits.map((x) => x.entry)
}
