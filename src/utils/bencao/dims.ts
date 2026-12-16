/**
 * 本草八维模型 · 词表 · 归类
 *
 * ════════════════════════════════════════════════════════════════════
 *  一味药的「性情」由八个维度共同决定，缺一则判读失据：
 *
 *   气（天）  四气寒热温平凉 + 升浮走表／冲和守中／沉降入里
 *   味（地）  五味酸苦甘辛咸（兼淡涩）
 *   时（天）  物候 · 当令 · 采收时令
 *   色（地）  青赤黄白黑（兼苍）
 *   形（地）  圆方长扁尖（兼块）
 *   质（地）  润燥坚脆轻重
 *   地（地）  道地产地（《本草述》三十四部）
 *   性情（人） 升降浮沉之偏 —— 盘心
 *
 *  三才分色（紫金二元内区分，不引入新色相）：
 *   天 = 冷紫 --ysg-brand-glow   地 = 老金 --ysg-gold-500   人 = 亮金 --ysg-gold-300
 *
 *  【数据真实性】
 *  词表是**分类学**（把散在书里的描述归到可比的格子里），
 *  具体到某一味药落在哪一格，全部来自《本草述校注》原文，
 *  没有原文依据的一律「待补」，不填默认值。
 * ════════════════════════════════════════════════════════════════════
 */

/** 三才 */
export type Trihe = '天' | '地' | '人'

/** 八维标识 */
export type DimId = 'qi' | 'wei' | 'shi' | 'se' | 'xing' | 'zhi' | 'di' | 'xingqing'

/** 维度说明 */
export interface DimMeta {
  id: DimId
  /** 单字维名（盘面节点上的字） */
  label: string
  /** 术语（学理层用词） */
  term: string
  /** 所属三才 */
  zone: Trihe
  /** 盘面落点 */
  landing: string
  /** 是否可展开为完整面板 */
  expandable: boolean
}

/**
 * 八维落点表。
 *
 * 气／味／时复用天地带与物候，不重复造环；
 * 色／形／质／地新增 4 环；
 * 性情入盘心（叠在太极上）。
 */
export const DIMS: readonly DimMeta[] = Object.freeze([
  {
    id: 'qi',
    label: '气',
    term: '四气',
    zone: '天',
    landing: '天带 · 气印 + 三栏气方向',
    expandable: true
  },
  {
    id: 'shi',
    label: '时',
    term: '物候',
    zone: '天',
    landing: '天带 · 节气环与当令',
    expandable: true
  },
  {
    id: 'wei',
    label: '味',
    term: '五味',
    zone: '地',
    landing: '地带 · 味印',
    expandable: true
  },
  {
    id: 'se',
    label: '色',
    term: '五色',
    zone: '地',
    landing: '新增「色」环',
    expandable: true
  },
  {
    id: 'xing',
    label: '形',
    term: '形貌',
    zone: '地',
    landing: '新增「形」环',
    expandable: true
  },
  {
    id: 'zhi',
    label: '质',
    term: '质地',
    zone: '地',
    landing: '新增「质」环',
    expandable: true
  },
  {
    id: 'di',
    label: '地',
    term: '道地',
    zone: '地',
    landing: '新增「地」环（三十四部）',
    expandable: true
  },
  {
    id: 'xingqing',
    label: '性情',
    term: '八维药用',
    zone: '人',
    landing: '盘心（叠在太极上）',
    expandable: true
  }
])

export const DIM_BY_ID: Readonly<Record<DimId, DimMeta>> = Object.freeze(
  Object.fromEntries(DIMS.map((d) => [d.id, d])) as Record<DimId, DimMeta>
)

/* ──────────────────────────────────────────────
   四气
   ────────────────────────────────────────────── */

/** 气之三向：升浮走表 / 冲和守中 / 沉降入里 */
export type QiDirection = '升浮走表' | '冲和守中' | '沉降入里'

export interface QiValue {
  /** 归一后的气名 */
  key: string
  /** 书上写法（保留「微」「大」等程度） */
  raw: string
  /** 气之向 */
  direction: QiDirection
  /** 判读要点 */
  note: string
}

const QI_TABLE: readonly QiValue[] = Object.freeze([
  { key: '寒', raw: '大寒', direction: '沉降入里', note: '阴寒之极，主沉降入里，泻火除烦' },
  { key: '寒', raw: '寒', direction: '沉降入里', note: '主沉降入里，泻火除烦' },
  { key: '凉', raw: '微凉', direction: '沉降入里', note: '寒之微者，沉降之力亦微' },
  { key: '平', raw: '平', direction: '冲和守中', note: '性味和平，不偏不倚，冲和守中' },
  { key: '温', raw: '微温', direction: '升浮走表', note: '温之微者，升浮之力亦微' },
  { key: '温', raw: '温', direction: '升浮走表', note: '主升浮走表，温通经脉' },
  { key: '热', raw: '大热', direction: '升浮走表', note: '阳热之极，主升浮走表' },
  { key: '热', raw: '热', direction: '升浮走表', note: '主升浮走表，峻烈助阳' }
])

export const QI_VALUES: readonly QiValue[] = QI_TABLE

/** 把原文里的性（寒/大寒/微温…）归到气之格 */
export function qiOf(raw: string | null | undefined): QiValue | null {
  if (!raw) return null
  return QI_TABLE.find((q) => q.raw === raw) ?? null
}

/** 四气格（环上五格：寒凉平温热） */
export const QI_RING_VALUES = ['寒', '凉', '平', '温', '热'] as const
export type QiRingValue = (typeof QI_RING_VALUES)[number]

/* ──────────────────────────────────────────────
   五味
   ────────────────────────────────────────────── */

export interface WeiValue {
  key: string
  /** 味之能 */
  action: string
  /** 判读要点 */
  note: string
}

export const WEI_VALUES: readonly WeiValue[] = Object.freeze([
  { key: '酸', action: '收', note: '酸主收敛，入肝，能涩能固' },
  { key: '苦', action: '泄', note: '苦主泄降，入心，能燥能坚' },
  { key: '甘', action: '补', note: '甘主补益，入脾，能和能缓' },
  { key: '辛', action: '散', note: '辛主发散，入肺，能行能润' },
  { key: '咸', action: '软', note: '咸主软坚，入肾，能下能润' },
  { key: '淡', action: '渗', note: '淡主渗利，入膀胱，导水下行' },
  { key: '涩', action: '固', note: '涩主固摄，酸之变味，止泄止汗' },
  { key: '腻', action: '润', note: '腻主滑利，厚味缓补' }
])

export const WEI_BY_KEY: Readonly<Record<string, WeiValue>> = Object.freeze(
  Object.fromEntries(WEI_VALUES.map((w) => [w.key, w]))
)

/** 五味格（环上五格：酸苦甘辛咸；淡涩为兼味，置于括号内） */
export const WEI_RING_VALUES = ['酸', '苦', '甘', '辛', '咸'] as const

/* ──────────────────────────────────────────────
   色 / 形 / 质
   ────────────────────────────────────────────── */

export interface ClassValue {
  key: string
  note: string
}

export const SE_VALUES: readonly ClassValue[] = Object.freeze([
  { key: '青', note: '青属木，入肝' },
  { key: '赤', note: '赤属火，入心' },
  { key: '黄', note: '黄属土，入脾' },
  { key: '白', note: '白属金，入肺' },
  { key: '黑', note: '黑属水，入肾' },
  { key: '苍', note: '苍，青之老色，兼入肝胆' }
])

export const XING_VALUES: readonly ClassValue[] = Object.freeze([
  { key: '圆', note: '圆者，象天，气聚而不散' },
  { key: '方', note: '方者，象地，棱角分明' },
  { key: '长', note: '长者，象木，条达有梢' },
  { key: '扁', note: '扁者，象簿片，敷布之用' },
  { key: '尖', note: '尖者，象火，锐而先达' },
  { key: '块', note: '块者，象土，结聚成团' }
])

export const ZHI_VALUES: readonly ClassValue[] = Object.freeze([
  { key: '润', note: '润者，滋而滑，利窍通津' },
  { key: '燥', note: '燥者，夺津而涩，燥湿健脾' },
  { key: '坚', note: '坚者，实而重，降而能下' },
  { key: '脆', note: '脆者，薄而易折，宣散轻扬' },
  { key: '轻', note: '轻者，浮而能升，走表宣窍' },
  { key: '重', note: '重者，沉而能降，潜镇安神' }
])

/**
 * 形／质归类：书里写的是「形如鹰爪」「质坚实」这类短语，
 * 这里按关键字把它落到可比的格子里。归类规则公开，证据原文一并保留。
 */
const XING_KEYWORDS: readonly (readonly [string, RegExp])[] = Object.freeze([
  ['圆', /圆|丸|团|珠|卵|球|环/],
  ['方', /方|棱|角|正方|块方/],
  ['长', /长|条|鞭|须|茎|纟|纤|直立|苗/],
  ['扁', /扁|平|片|薄|斜生/],
  ['尖', /尖|锥|锐|鹰爪|芒|刺|角/],
  ['块', /块|片|屑|粗|不规则/]
])

const ZHI_KEYWORDS: readonly (readonly [string, RegExp])[] = Object.freeze([
  ['润', /润|滑|腻|油|津|润/],
  ['燥', /燥|干|粗|松|枯/],
  ['坚', /坚|硬|实|紧|致|密/],
  ['脆', /脆|酥|易碎|折|薄/],
  ['轻', /轻|浮|松散/],
  ['重', /重|沉|稠|浓/]
])

function classify(text: string | undefined, table: readonly (readonly [string, RegExp])[]): string | null {
  if (!text) return null
  for (const [key, re] of table) if (re.test(text)) return key
  return null
}

/** 由原文短语归出「形」 */
export function xingOf(text: string | undefined): string | null {
  return classify(text, XING_KEYWORDS)
}

/** 由原文短语归出「质」 */
export function zhiOf(text: string | undefined): string | null {
  return classify(text, ZHI_KEYWORDS)
}

/** 色：书里写「色深黄」这类，取第一个颜色字 */
export function seOf(text: string | undefined): string | null {
  if (!text) return null
  const m = text.match(/青|赤|黄|白|黑|紫|苍|朱|碧|绯|绀|黧|斑/)
  if (!m) return null
  const raw = m[0]
  if (raw === '紫' || raw === '朱' || raw === '碧' || raw === '绯' || raw === '绀' || raw === '黧') {
    return raw === '紫' ? '苍' : null
  }
  return raw
}
