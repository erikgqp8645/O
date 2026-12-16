#!/usr/bin/env node
/**
 * parse-qiwei.mjs · 《本草述校注》气味解析器
 *
 * ════════════════════════════════════════════════════════════════════
 *  目标：把《本草述校注》的 Markdown 转成本草板块的静态种子数据。
 *
 *  本阶段只干一件事 —— 抽出每味药的「味 · 性 · 毒」，
 *  外加卷 / 部 / 原书页码 / 药用部位，用于验证气味对位图的密度与筛选手感。
 *  八维的其余六维（色 / 形 / 质 / 性情 / 时 / 地）留空待补。
 *
 *  对位原理（结构级对齐，不做字符近似猜测）：
 *    1. 目录的每个药目行都带原书页码 P；
 *    2. 正文的 `---{page N}---` 是同一套页码，恒定偏移 N = P + 32；
 *    3. 于是「正文标题」可以精确落回「目录药目行」。
 *    4. 目录里的合并药目（铁(铁粉、针砂…)）展开成候选名，与正文标题互认。
 *
 *  正文标题有三态（Markdown 转换把部分药名压成了加粗行或纯文本行）：
 *    `### 滑石`  /  `**滑石**`  /  `滑石`（与目录药目同名）
 *
 *  产出：
 *    src/data/bencao/herbs.json     每味药一条（结构化八维骨架）
 *    src/data/bencao/notes.json     气味原文 / 诸家之说 / 愚按
 *    src/data/bencao/taxonomy.json  卷 → 部 树 + 天地人归属
 *    data/bencao/parse-report.md    解析质检报告
 *
 *  用法：node scripts/parse-qiwei.mjs [源文件路径]
 * ════════════════════════════════════════════════════════════════════
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const OUT = process.env.BENCAO_OUT ? resolve(process.env.BENCAO_OUT) : ROOT

const SRC =
  process.argv[2] ??
  '/Users/applemima1111/.minimax/v2/assets/2026/12/11/13-23-36-228-asset_20261211-132336-228_7a3f5d69d7d7_129c233e-本草述校注.md'

/** 正文页标记与目录页码的恒定偏移 */
const PAGE_OFFSET = 32

/* ──────────────────────────────────────────────
   归一
   ────────────────────────────────────────────── */

const VARIANTS = {
  黏: '粘',
  瑣: '琐',
  荶: '葶',
  茺: '芫',
  藁: '稿',
  鷄: '鸡',
  羣: '群',
  麪: '面',
  綫: '线',
  糉: '粽',
  彊: '强',
  廬: '庐',
  蟲: '虫',
  虵: '蛇',
  慾: '欲',
  洩: '泄',
  澁: '涩',
  飠: '食',
  飮: '饮',
  廣: '广',
  黃: '黄',
  鹽: '盐',
  鹹: '咸',
  涼: '凉',
  溫: '温',
  藥: '药',
  薑: '姜',
  羶: '羚',
  朮: '术',
  莖: '茎',
  葉: '叶',
  實: '实',
  麥: '麦',
  穀: '谷',
  穀: '谷',
  穀: '谷',
  豬: '猪',
  鷄: '鸡',
  鵝: '鹅',
  鴿: '鸽',
  鶴: '鹤',
  鶴: '鹤',
  藶: '苈',
  葎: '葶',
  纒: '缲',
  連: '连',
  蓮: '莲',
  橘: '橘',
  楡: '榆',
  鯉: '鲤',
  鰻: '鳗',
  鱉: '鳖',
  龜: '龟',
  鵠: '鹄',
  鶉: '鹑',
  鴟: '鸱',
  鳧: '凫',
  魴: '鲂',
  鮓: '鲊',
  鯽: '鲫',
  鱧: '鳢',
  鯿: '鳊',
  鱔: '鳝',
  鰹: '鲣',
  鱨: '鲿',
  鯤: '鲲',
  鰻: '鳗',
  鮑: '鲍',
  鰒: '鳆',
  鮭: '鲑',
  鱨: '鲿',
  鮋: '鲉',
  鰆: '鲳',
  鯿: '鳊',
  鱮: '鲴',
  鱤: '鳡',
  鯰: '鲶',
  鱔: '鳝',
  鱷: '鳄',
  鱉: '鳖',
  鱗: '鳞',
  鳥: '鸟',
  鴉: '鸦',
  鷹: '鹰',
  鸞: '鸾',
  鹹: '咸',
  鹽: '盐',
  麯: '曲',
  麴: '曲',
  麵: '面',
  黍: '黍',
  穀: '谷',
  穢: '秽',
  糞: '粪',
  鬚: '须',
  髮: '发',
  鬮: '阄',
  鬭: '斗',
  鬥: '斗',
  鬚: '须',
  鬯: '鬯',
  鬲: '鬲',
  鰓: '鳃',
  鱗: '鳞',
  鶩: '鹜',
  鶘: '鹕',
  鸕: '鸬',
  鶯: '莺',
  鶼: '鹣',
  鴰: '鸹',
  鶺鴒: '鹡鸰',
  鵂: '鸺',
  鵃: '鹪',
  鵏: '鹲',
  鵐: '鹀',
  鵑: '鹃',
  鵒: '鹆',
  鵓: '鹁',
  鵜: '鹈',
  鶘: '鹕',
  鵠: '鹄',
  鵪: '鹌',
  鵯: '鹎',
  鵲: '鹊',
  鵾: '鹍',
  鶊: '鹒',
  鵠: '鹄',
  鶯: '莺',
  鵙: '鹡',
  鵣: '鹪'
}

/** 去标签（含上标校注号） */
function stripTags(s) {
  return String(s)
    .replace(/<sup>.*?<\/sup>/g, '')
    .replace(/<[^>]+>/g, '')
}

/** 去掉括注、点线、空白，再做异体字归一 */
function norm(s) {
  let t = stripTags(s)
    .replace(/[（(].*?[)）]/g, '')
    .replace(/[.·…．]+/g, '')
    .replace(/\s+/g, '')
  for (const [k, v] of Object.entries(VARIANTS)) t = t.split(k).join(v)
  return t
}

const CN_NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }

function cnToNum(s) {
  if (!s) return null
  if (/^\d+$/.test(s)) return Number(s)
  if (s.length === 1) return CN_NUM[s] ?? null
  const m = s.match(/^(.)?十(.?)$/)
  if (!m) return null
  const tens = m[1] ? (CN_NUM[m[1]] ?? 0) : 1
  const ones = m[2] ? (CN_NUM[m[2]] ?? 0) : 0
  return tens * 10 + ones
}

/* ──────────────────────────────────────────────
   一、目录区 → 权威骨架
   ────────────────────────────────────────────── */

const TOC_START_MARK = '目 录'
const BODY_START_MARK = '# 《本草述》卷之一'

/** 部名 → 天地人（《本经》水火土石草木虫鳞介禽兽人体制） */
export function triheByBu(bu) {
  if (!bu) return null
  if (['水部', '火部', '土部', '五金部', '石部', '卤石部'].includes(bu)) return '天'
  if (['虫部', '鳞部', '介部', '禽部', '兽部', '人部'].includes(bu)) return '人'
  return '地'
}

/** 括注里的「别名」前缀 */
const ALIAS_PREFIX =
  /^(附|即|一名|又名|亦名|俗名|今名|花名|子即|根名|苗名|根即|子名|叶名|茎名|果名|即為|即为|是为|一名為)/

/** 括注里其实是「音注 / 校记」，不是药名 */
function isAnnotation(piece) {
  return (
    /^[音翰翕所力邪五參查實吐尺宅麥黍薑蔘术]/.test(piece) ||
    /^(一作|当作|原字|疑是|一云|一名為)/.test(piece)
  )
}

/**
 * 拆开目录里的「合并药目」，得到该条覆盖的全部药名。
 *   铁(铁粉、针砂、铁落饮…)  → ['铁','铁粉','针砂','铁落饮',…]
 *   独活 羌活                → ['独活','羌活']
 *   秦艽(音交)               → ['秦艽']（音注不算药名）
 */
function expandNames(raw) {
  const out = []
  const text = raw.replace(/[.·…．]+/g, ' ').trim()
  if (!text) return out

  const pm = text.match(/^([^（(]*)[（(]([^)）]*)[)）]?\s*(.*)$/)
  const head = pm ? pm[1].trim() : text
  const tail = pm ? pm[3].trim() : ''

  for (const chunk of [head, tail]) {
    if (!chunk) continue
    for (const piece of chunk.split(/[\s、，,/]+/)) {
      const p = piece.trim()
      if (p && p.length <= 10) out.push(p)
    }
  }

  if (pm) {
    for (const piece of pm[2].split(/[、，,/。；;]+/)) {
      let p = piece.trim()
      if (!p) continue
      p = p.replace(ALIAS_PREFIX, '')
      if (!p || p.length > 10) continue
      if (isAnnotation(p)) continue
      out.push(p)
    }
  }
  return [...new Set(out)]
}

/** 目录表格里一个 <tr> → { name, page } */
function parseTr(trInner) {
  const cells = [...trInner.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((m) =>
    stripTags(m[1]).replace(/[.·…．]+/g, ' ').trim()
  )
  if (!cells.length) return null
  const names = []
  let page = null
  for (const c of cells) {
    const pm = c.match(/\((\d+)\)\s*$/)
    if (pm) {
      const head = c.slice(0, pm.index).trim()
      if (!head) {
        page = Number(pm[1])
        continue
      }
      names.push(head)
      page = Number(pm[1])
      continue
    }
    names.push(c)
  }
  const name = names.join(' ').replace(/\s+/g, ' ').trim()
  if (!name || page === null) return null
  return { name, page }
}

function parseToc(lines) {
  const tocStart = lines.findIndex((l) => l.startsWith(TOC_START_MARK))
  const tocEnd = lines.findIndex((l) => l.startsWith(BODY_START_MARK))
  if (tocStart < 0 || tocEnd < 0) throw new Error('未找到目录区边界')

  // 逐行推进「卷 / 部」上下文
  const ctx = []
  const juanTitles = new Map()
  let juanNo = null
  let bu = null

  for (let i = tocStart; i < tocEnd; i++) {
    const line = lines[i]

    const jm = line.match(/卷之?([一二三四五六七八九十]+)\s*(上|下)?\s*(.{0,8}部)?/)
    if (jm && /卷/.test(line)) {
      const n = cnToNum(jm[1])
      if (n) juanNo = n
      const suffix = jm[2] ?? ''
      const buInline = jm[3]
      if (buInline && buInline.endsWith('部')) bu = buInline.trim()
      const key = `${jm[1]}${suffix}`
      if (!juanTitles.has(key)) {
        juanTitles.set(key, {
          no: n,
          suffix,
          title: `卷之${jm[1]}${suffix}`,
          bu: buInline ?? bu,
          trihe: triheByBu(buInline ?? bu)
        })
      }
      ctx.push({ juanNo, bu })
      continue
    }

    const bm = line.match(/^#{0,4}\s*(.{2,8}部(?:上|下)?)(?:[（(].*?[)）])?\s*$/)
    if (bm) {
      bu = bm[1].trim()
      // 部名多写在卷题之后，回填给当前卷
      const lastKey = [...juanTitles.keys()].pop()
      const last = lastKey ? juanTitles.get(lastKey) : undefined
      if (last && !last.bu) {
        last.bu = bu
        last.trihe = triheByBu(bu)
      }
      ctx.push({ juanNo, bu })
      continue
    }

    ctx.push({ juanNo, bu })
  }

  const rows = []
  // ⚠️ 页标记要从行文本里抹掉（否则它会被当成药目行尾的页码），
  //    但抹掉会改变行长度 —— regionText 与 lineStarts 必须用同一份改过的行，
  //    否则「tr 偏移 → 行号」的映射会逐行漂移，卷部归属跟着错位。
  const tocLines = lines.slice(tocStart, tocEnd).map((l) => l.replace(/---{page \d+}---/g, ''))
  const regionText = tocLines.join('\n')

  const lineStarts = []
  {
    let acc = 0
    for (const l of tocLines) {
      lineStarts.push(acc)
      acc += l.length + 1
    }
  }
  const lineOf = (offset) => {
    let lo = 0
    let hi = lineStarts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (lineStarts[mid] <= offset) lo = mid
      else hi = mid - 1
    }
    return tocStart + lo
  }

  // 表格行（可能跨行）
  for (const tr of regionText.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const parsed = parseTr(tr[1])
    if (!parsed) continue
    const li = lineOf(tr.index)
    const c = ctx[li - tocStart] ?? { juanNo: null, bu: null }
    rows.push({ raw: parsed.name, page: parsed.page, juanNo: c.juanNo, bu: c.bu })
  }

  // 非表格行：「灯火..... (6)」
  for (let i = tocStart; i < tocEnd; i++) {
    const line = lines[i]
    if (line.includes('<td>')) continue
    const lm = line.match(/^#{0,4}\s*(.{1,30}?)\.{2,}\s*\((\d+)\)\s*$/)
    if (!lm) continue
    const name = stripTags(lm[1]).replace(/[.·…．]+/g, ' ').trim()
    if (!name) continue
    const c = ctx[i - tocStart]
    rows.push({ raw: name, page: Number(lm[2]), juanNo: c.juanNo, bu: c.bu })
  }

  rows.sort((a, b) => a.page - b.page)
  return { rows, juanTitles }
}

/**
 * 正文小标题 → 目录药目 的同物异名。
 * 目录把多个别名合成一条，正文却分开立目；这里只登记《本草述》自身可见的对应关系。
 */
const SYNONYM_TO_TOC = {
  粳米浙二泔水: '粳',
  大盐: '食盐',
  赤石脂: '五色石脂',
  白石脂: '五色石脂',
  白油麻: '胡麻',
  藕豆: '白扁豆',
  白藕豆: '白扁豆',
  麦藁: '小麦',
  稻粟: '稻',
  秣: '粟',
  秣米: '粟',
  干饴糟: '饴糖',
  米酒: '酒',
  葱茎白: '葱',
  茄子: '茄',
  荷蒂: '莲藕',
  莲蕊须: '莲藕',
  藕: '莲藕',
  金樱根: '金樱子',
  枸杞: '枸杞根',
  原蚕蛾: '原蚕',
  蚕连: '原蚕',
  蚰蛇: '蚺蛇',
  鳧鱼: '鳢鱼',
  海螵蛸: '乌贼鱼',
  廬虫: '虻虫',
  蜥螬: '蛻螂',
  蚱蜢: '蚱蝉',
  鲖: '石首鱼',
  头中石鲖: '石首鱼',
  香脂: '白胶香',
  稀荳: '稀莖',
  庵藁: '菴苈',
  翘根: '连翘',
  玄参: '玄参',
  楮桃: '楮实',
  白旗檀: '降真香',
  荠苨: '沙参',
  藁耳: '藁耳',
  藁本: '藁本',
  昆布: '昆布',
  白鹇: '鸡',
  黄雌鸡肉: '鸡',
  黑雌鸡肉: '鸡',
  乌骨鸡肉: '鸡',
  鸡冠血: '鸡',
  鸡胗脛: '鸡',
  鸡屎白: '鸡',
  水龟甲: '龟',
  下甲: '龟',
  白马阴茎: '马',
  胫骨: '马',
  悬蹄: '马',
  黄牛肉: '牛',
  犛牛白羊酥: '酪',
  猪肤: '豕',
  母猪乳: '豕',
  阴茎: '狗',
  溺: '人部'
}

/* ──────────────────────────────────────────────
   二、正文区 → 标题（Markdown / 加粗 / 纯文本）
   ────────────────────────────────────────────── */

const NOT_A_DRUG = new Set([
  '附方',
  '附案',
  '附余',
  '正误',
  '颂曰',
  '注',
  '方',
  '清',
  '修治',
  '气味',
  '主治',
  '愚按',
  '诸本草主治',
  '释名',
  '形状',
  '产地',
  '发明',
  '总论',
  '补遗',
  '凡例',
  '附说'
])

/** 药用部位字（只由这些字构成的名字 = 部位小节，不是药） */
const PART_CHARS = new Set(
  '根子苗花叶茎枝皮木心核衣霜汁液油粉灰末屑砂仁柴果瓜鳞骨角血肉脑脂胆髓筋爪尾羽卵粪蒂荚穗瓣萼实草刺绵枣壳皮屑瓤瓠瓣核仁'.split(
    ''
  )
)

/** 部位小节名里允许夹的连接字 */
const PART_JOINERS = new Set('及与和的并又枯老白赤紫青黑黄'.split(''))

function isNoiseHeading(text) {
  const t = stripTags(text).trim()
  if (!t) return true
  if (NOT_A_DRUG.has(t)) return true
  if (/^[〔【（(《「]/.test(t)) return true
  if (/卷之/.test(t)) return true
  if (/^(总论|补遗|凡例|跋|序)$/.test(t)) return true
  if (/部(上|下)?$/.test(t) && t.length <= 6) return true
  if (/总论$/.test(t) && t.length <= 10) return true
  return false
}

/** 只由部位字构成 → 部位小节标题 */
function isPartHeading(text) {
  const t = norm(text)
  if (!t) return true
  const cleaned = [...t].filter((c) => !PART_JOINERS.has(c)).join('')
  if (!cleaned) return false
  return [...cleaned].every((c) => PART_CHARS.has(c))
}

/* ──────────────────────────────────────────────
   三、〔气味〕段抽取与「味 · 性 · 毒」解析
   ────────────────────────────────────────────── */

const WEI_VALUES = ['酸', '苦', '甘', '辛', '咸', '淡', '涩', '腻']
const XING_VALUES = ['大寒', '大热', '微温', '微凉', '寒', '热', '温', '凉', '平']
const DU_VALUES = ['无毒', '小毒', '有毒']

const SECTION_RE = /〔\s*\**\s*(气味|主治|诸本草主治|愚按|附方|释名|形状|产地|发明)\s*\**\s*〕/

/** 〔附方〕块标记 —— 块内标题是方名，不是药条 */
const FANG_MARK_RE = /〔\s*\**\s*附[^\]〔]{0,4}方[^\]〔]{0,3}\s*\**\s*〕/

const SCHOOL_RE =
  /(《[^》]{1,8}》曰|[一-龥]{2,4}曰|时珍曰|杲曰|海藏曰|好古曰|成无己曰|宗奭曰|类明曰|嘉谟曰|嵩曰|之颐曰|机曰|曰：)/

function sectionText(content, name) {
  const re = new RegExp(
    `〔\\s*\\**\\s*${name}\\s*\\**\\s*〕\\s*([\\s\\S]*?)(?=\\n\\s*〔|$)`
  )
  const m = content.match(re)
  if (!m) return null
  const t = m[1]
    .replace(/<sup>〔\d+〕<\/sup>/g, '')
    .trim()
  return t || null
}

function extractQiwei(content) {
  const raw = sectionText(content, '气味')
  if (!raw) return null

  const sm = raw.match(SCHOOL_RE)
  const own = sm ? raw.slice(0, sm.index).trim() : raw
  const schools = sm ? raw.slice(sm.index).trim() : ''

  const wei = WEI_VALUES.filter((w) => own.includes(w))
  const xm = own.match(new RegExp(`(${XING_VALUES.join('|')})`))
  const dm = own.match(new RegExp(`(${DU_VALUES.join('|')})`))

  return {
    own,
    schools,
    wei,
    xing: xm ? xm[1] : null,
    du: dm ? dm[1] : null,
    raw
  }
}

/* ──────────────────────────────────────────────
   主流程
   ────────────────────────────────────────────── */

function main() {
  const lines = readFileSync(SRC, 'utf8').split('\n')
  const bodyStart = lines.findIndex((l) => l.startsWith(BODY_START_MARK))
  const { rows, juanTitles } = parseToc(lines)

  // ── 目录药目 → 候选名集合
  const tocRows = rows.map((r, i) => ({
    ...r,
    id: i,
    aliases: expandNames(r.raw).map(norm).filter(Boolean)
  }))
  const aliasSet = new Set()
  for (const r of tocRows) for (const a of r.aliases) aliasSet.add(a)

  // ── 正文页标记
  const markers = []
  for (let i = bodyStart; i < lines.length; i++) {
    const m = lines[i].match(/^---{page (\d+)}---/)
    if (m) markers.push({ bodyPage: Number(m[1]), line: i })
  }
  /** 某行所属的目录页码（页标记前一段的起点） */
  const tocPageOf = (line) => {
    let p = 1
    for (const m of markers) {
      if (m.line < line) p = m.bodyPage - PAGE_OFFSET
      else break
    }
    return p
  }

  // ── 正文标题（三态）
  const titles = []
  const isBlank = (s) => !s || !s.trim()
  for (let i = bodyStart; i < lines.length; i++) {
    const raw = lines[i]
    const line = raw.trim()
    if (!line) continue

    const hm = raw.match(/^(#{2,6})\s*(.+?)\s*$/)
    if (hm) {
      titles.push({ line: i, text: hm[2].trim(), kind: 'md' })
      continue
    }
    const bm = line.match(/^\*\*(.+?)\*\*$/)
    if (bm && bm[1].length <= 16 && !/[，。；：、（）()〔〕]/.test(bm[1])) {
      titles.push({ line: i, text: bm[1].trim(), kind: 'bold' })
      continue
    }
    if (
      line.length >= 2 &&
      line.length <= 12 &&
      !/[，。；：、（）()〔〕「」]/.test(line) &&
      aliasSet.has(norm(line)) &&
      isBlank(lines[i - 1]) &&
      isBlank(lines[i + 1])
    ) {
      titles.push({ line: i, text: line, kind: 'plain' })
    }
  }

  // ── 标题归类
  const info = titles.map((t, idx) => ({
    ...t,
    idx,
    key: norm(t.text),
    part: isPartHeading(t.text)
  }))

  // 下一个「非部位小节」标题 → 段落的右边界
  const nextNonPart = new Array(info.length).fill(info.length)
  for (let i = info.length - 1; i >= 0; i--) {
    let j = i + 1
    while (j < info.length && info[j].part) j++
    nextNonPart[i] = j
  }

  // ── 顺序判定：〔附方〕块内的标题是方名，不是药条
  const classified = []
  let inFang = false
  let prevLine = bodyStart
  for (let i = 0; i < info.length; i++) {
    const t = info[i]
    const gap = lines.slice(prevLine, t.line).join('\n')
    if (FANG_MARK_RE.test(gap)) inFang = true

    // 紧邻范围：到下一个任意标题；放宽范围：跳过部位小节
    const midEnd = i + 1 < info.length ? info[i + 1].line : lines.length
    const looseEnd = nextNonPart[i] < info.length ? info[nextNonPart[i]].line : lines.length
    const spanMid = lines.slice(t.line, midEnd).join('\n')
    const spanLoose = lines.slice(t.line, looseEnd).join('\n')
    const hasMid = SECTION_RE.test(spanMid)
    const hasLoose = SECTION_RE.test(spanLoose)
    const hasSection = hasMid || (info[i + 1]?.part && hasLoose)

    const isAlias = aliasSet.has(t.key)
    const noise = isNoiseHeading(t.text)

    let drug = false
    if (!noise) {
      if (isAlias) {
        drug = true
        // 只有自己带〔气味〕的才算另起新条，才结束〔附方〕状态
        if (/〔\s*\**\s*气味\s*\**\s*〕/.test(spanLoose)) inFang = false
      } else if (inFang) {
        drug = false
      } else {
        drug = hasSection && !t.part
      }
    }
    classified.push({ ...t, body: spanLoose, hasSection, isAlias, noise, drug })
    prevLine = t.line
  }

  // ── 药条：按「下一个药条标题」切出正文范围
  const drugIdx = classified.map((c, i) => (c.drug ? i : -1)).filter((i) => i >= 0)
  const entries = []
  for (let d = 0; d < drugIdx.length; d++) {
    const c = classified[drugIdx[d]]
    const nextIdx = drugIdx[d + 1]
    const endLine = nextIdx !== undefined ? classified[nextIdx].line : lines.length
    const body = lines.slice(c.line, endLine).join('\n')

    // 该药条下面挂的部位小节
    const parts = []
    for (let i = drugIdx[d] + 1; i < (nextIdx ?? info.length); i++) {
      if (classified[i].part && !classified[i].noise) parts.push(stripTags(classified[i].text).trim())
    }

    entries.push({
      title: c,
      body,
      parts,
      tocPage: tocPageOf(c.line)
    })
  }

  // ── 落回目录药目行
  // 目录页码 P ↔ 正文页标记 P+32；目录里的合并药目展开成候选名，
  // 与正文标题互认；互认不上的，按正文先后归到最近的一条已认领药目。
  const aliasRow = new Map()
  for (const r of tocRows) for (const a of r.aliases) if (!aliasRow.has(a)) aliasRow.set(a, r)
  const aliasKeys = [...aliasRow.keys()].sort((a, b) => b.length - a.length)

  const rowFor = (key) => {
    const exact = aliasRow.get(key)
    if (exact) return exact
    for (const k of aliasKeys) {
      if (k.length < 2) continue
      if (key.includes(k) || k.includes(key)) {
        if (Math.abs(key.length - k.length) > 4) continue
        return aliasRow.get(k)
      }
    }
    const syn = SYNONYM_TO_TOC[key]
    if (syn && aliasRow.has(syn)) return aliasRow.get(syn)
    return null
  }

  // 第一轮：能互认的直接认领
  const hits = entries.map((e) => rowFor(e.title.key))
  // 第二轮：剩下的归到正文里最近的前一条已认领药目
  const out = []
  let lastHit = null
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]
    let hit = hits[i]
    if (!hit) {
      hit = lastHit
      if (!hit) {
        for (let j = i + 1; j < hits.length; j++) {
          if (hits[j]) {
            hit = hits[j]
            break
          }
        }
      }
    }
    if (hit) lastHit = hit

    const qw = extractQiwei(e.body)
    const yuan = sectionText(e.body, '愚按')
    const displayName = stripTags(e.title.text)
      .replace(/[（(].*?[)）]/g, '')
      .trim()
    const aliases = [...stripTags(e.title.text).matchAll(/[（(]([^)）]+)[)）]/g)].map((x) => x[1])

    out.push({
      slug: e.title.key,
      name: displayName || e.title.key,
      aliases,
      tocName: hit?.raw ?? null,
      bu: hit?.bu ?? null,
      juan: hit?.juanNo ?? null,
      page: hit?.page ?? e.tocPage,
      trihe: triheByBu(hit?.bu),
      parts: e.parts,
      qiwei: qw
        ? { wei: qw.wei, xing: qw.xing, du: qw.du }
        : { wei: [], xing: null, du: null },
      qiweiRef: null,
      _qiweiOwn: qw?.own ?? null,
      _schools: qw?.schools ?? null,
      _yuan: yuan
    })
  }

  // 去重（同名同页只留一条）
  const seen = new Map()
  const herbs = []
  for (const h of out) {
    const k = `${h.slug}@${h.page}`
    if (seen.has(k)) {
      const prev = seen.get(k)
      if (!prev.qiwei.wei.length && h.qiwei.wei.length) {
        prev.qiwei = h.qiwei
        prev._qiweiOwn = h._qiweiOwn
        prev._schools = h._schools
      }
      if (!prev._yuan && h._yuan) prev._yuan = h._yuan
      continue
    }
    seen.set(k, h)
    herbs.push(h)
  }

  // 气味下标：本条没有〔气味〕段，但同一目录药目下的别目有 —— 标注参照，不伪造
  {
    const byToc = new Map()
    for (const h of herbs) {
      if (!h.tocName) continue
      if (!byToc.has(h.tocName)) byToc.set(h.tocName, [])
      byToc.get(h.tocName).push(h)
    }
    for (const group of byToc.values()) {
      const withQiwei = group.find((h) => h._qiweiOwn)
      if (!withQiwei) continue
      for (const h of group) {
        if (!h._qiweiOwn && h.slug !== withQiwei.slug) h.qiweiRef = withQiwei.slug
      }
    }
  }

  // ── 统计
  const stats = {
    total: herbs.length,
    withQiwei: herbs.filter((h) => h._qiweiOwn).length,
    withWei: herbs.filter((h) => h.qiwei.wei.length).length,
    withXing: herbs.filter((h) => h.qiwei.xing).length,
    withDu: herbs.filter((h) => h.qiwei.du).length,
    withBu: herbs.filter((h) => h.bu).length,
    withParts: herbs.filter((h) => h.parts.length).length
  }

  const byJuan = new Map()
  for (const h of herbs) {
    if (!h.bu || !h.juan) continue
    if (!byJuan.has(h.juan)) byJuan.set(h.juan, { no: h.juan, bu: h.bu, trihe: h.trihe, count: 0 })
    byJuan.get(h.juan).count++
  }
  const juanList = [...byJuan.values()].sort((a, b) => a.no - b.no)
  const buList = [...new Set(herbs.map((h) => h.bu).filter(Boolean))]

  // ── 写出
  mkdirSync(resolve(OUT, 'src/data/bencao'), { recursive: true })
  mkdirSync(resolve(OUT, 'data/bencao'), { recursive: true })

  const notes = {}
  const yuan = {}
  const clean = herbs.map((h) => {
    const { _qiweiOwn, _schools, _yuan, ...rest } = h
    if (_qiweiOwn || _schools) {
      notes[h.slug] = { qiwei: _qiweiOwn, schools: _schools }
    }
    if (_yuan) yuan[h.slug] = _yuan
    return rest
  })

  writeFileSync(resolve(OUT, 'src/data/bencao/herbs.json'), JSON.stringify(clean), 'utf8')
  writeFileSync(resolve(OUT, 'src/data/bencao/notes.json'), JSON.stringify(notes), 'utf8')
  // 愚按篇幅大，单独成卷，按需加载
  writeFileSync(resolve(OUT, 'src/data/bencao/yuan.json'), JSON.stringify(yuan), 'utf8')
  writeFileSync(
    resolve(OUT, 'src/data/bencao/taxonomy.json'),
    JSON.stringify(
      { juanTitles: [...juanTitles.values()], juan: juanList, bu: buList },
      null,
      2
    ),
    'utf8'
  )

  const noQiwei = herbs.filter((h) => !h._qiweiOwn).map((h) => `${h.name}（p${h.page}）`)
  const report = [
    '# 《本草述校注》气味解析 · 质检报告',
    '',
    `- 目录药目行：**${rows.length}** 行 → 展开候选名 **${aliasSet.size}** 个`,
    `- 正文切出药条：**${stats.total}** 条`,
    `- 带〔气味〕段：**${stats.withQiwei}**（${((stats.withQiwei / stats.total) * 100).toFixed(1)}%）`,
    `- 抽出味：**${stats.withWei}**（${((stats.withWei / stats.total) * 100).toFixed(1)}%）`,
    `- 抽出性：**${stats.withXing}**（${((stats.withXing / stats.total) * 100).toFixed(1)}%）`,
    `- 抽出毒：**${stats.withDu}**（${((stats.withDu / stats.total) * 100).toFixed(1)}%）`,
    `- 有卷部归属：**${stats.withBu}**`,
    `- 带部位小节：**${stats.withParts}**`,
    `- 目录候选未在正文命中：**${aliasSet.size - matchedAliasCount(herbs, aliasSet)}**`,
    '',
    '## 无〔气味〕段的药条（待补）',
    '',
    noQiwei.length ? noQiwei.map((n) => `- ${n}`).join('\n') : '（无）',
    ''
  ].join('\n')
  writeFileSync(resolve(OUT, 'data/bencao/parse-report.md'), report, 'utf8')

  console.log(
    `✓ ${stats.total} 味 | 气味段 ${stats.withQiwei} | 味 ${stats.withWei} | 性 ${stats.withXing} | 毒 ${stats.withDu} | 卷部 ${stats.withBu} | 部位 ${stats.withParts}`
  )
  console.log(`  目录 ${rows.length} 行 / 候选 ${aliasSet.size} · 正文标题 ${titles.length}`)
}

function matchedAliasCount(herbs, aliasSet) {
  const hit = new Set()
  for (const h of herbs) if (aliasSet.has(h.slug)) hit.add(h.slug)
  for (const h of herbs) for (const a of h.aliases) if (aliasSet.has(norm(a))) hit.add(norm(a))
  return hit.size
}

main()
