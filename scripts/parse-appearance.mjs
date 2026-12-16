#!/usr/bin/env node
/**
 * parse-appearance.mjs · 《本草述校注》形色质地时解析器
 *
 * ════════════════════════════════════════════════════════════════════
 *  parse-qiwei.mjs 抽出「味 · 性 · 毒」，本脚本接着抽「色 · 形 · 质 · 地 · 时」。
 *
 *  五维都来自正文自身的描述句（释名段 / 首段 / 〔修治〕段），
 *  每条都带原文证据（evidence），命中不了就是命中不了 —— 不猜、不补。
 *
 *  产出：
 *    src/data/bencao/appearance.json  { slug: { se, xing, zhi, di, shi, evidence } }
 *
 *  用法：node scripts/parse-appearance.mjs [源文件路径]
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

/* ── 色 ───────────────────────────────────────────── */
const COLOR_RE =
  /色(?:深|浅|淡|纯)?(青|赤|黄|白|黑|紫|苍|朱|碧|绯|绀|黧|斑)/

/* ── 形 ───────────────────────────────────────────── */
const SHAPE_RE =
  /(形如[^，。；、：\s]{1,8}|状如[^，。；、：\s]{1,8}|[^，。；、：\s]{1,4}如(鹰爪|鸡腿|人参|卵|球|锥|扁圆|纺锤|纺锤形))/u

/* ── 质 ───────────────────────────────────────────── */
const TEXTURE_RE =
  /(质[坚实脆润燥滑沉重细粗松软干紧实黏糯酥清浊][^，。；、：\s]{0,3}|[^，。；、：\s]{0,4}极软滑|[^，。；、：\s]{0,4}而(质|性)[^，。；、：\s]{1,4}|白如凝脂|黄润而坚|坚白如粉)/u

/* ── 地（道地产地） ───────────────────────────────── */
const PLACE_RE =
  /(出[^，。；、：\s]{1,14}者(为|最)?(良|胜|佳)|产于[^，。；、：\s]{1,14}|(?:今|古)[^，。；、：\s]{0,6}取[^，。；、：\s]{1,12}者为良|出[^，。；、：\s]{1,10}(县|州|郡|山|府|谷))/u

/* ── 时（采收时令 / 物候） ───────────────────────── */
const SEASON_RE =
  /([一二三四五六七八九十冬夏]{1,3}月[^，。；、：\s]{0,4}采[^，。；、：\s]{0,6}|采[^，。；、：\s]{0,6}于[^，。；、：\s]{1,8}|春[^，。；、：\s]{0,3}采|秋[^，。；、：\s]{0,3}采)/u

/** 取正文前几段（药条标题之后的叙述段），《本草述》记形色产地的老地方 */
function headParagraphs(body, limit = 3) {
  const blocks = body.split(/\n\s*\n/)
  const out = []
  for (const b of blocks) {
    const t = b.trim()
    if (!t) continue
    if (/^(〔|---)/.test(t)) continue
    if (/^#{2,6}/.test(t)) continue
    if (/^\[\d+\]\s*〔/.test(t)) continue
    if (t.length < 12) continue
    out.push(t)
    if (out.length >= limit) break
  }
  return out
}

/** 〔修治〕段 —— 采收炮制，时令与质地常在此 */
function xiuZhi(body) {
  const m = body.match(/〔\s*\**\s*修治\s*\**\s*〕\s*([\s\S]*?)(?=\n\s*〔|$)/)
  return m ? m[1].replace(/<sup>〔\d+〕<\/sup>/g, '').trim() : ''
}

function firstHit(text, re) {
  const m = text.match(re)
  return m ? { value: m[1] ?? m[0], quote: m[0] } : null
}

function main() {
  const lines = readFileSync(SRC, 'utf8').split('\n')
  const bodyStart = lines.findIndex((l) => l.startsWith('# 《本草述》卷之一'))

  const herbs = JSON.parse(readFileSync(resolve(OUT, 'src/data/bencao/herbs.json'), 'utf8'))

  // 正文标题（与 parse-qiwei 同一套识别：md 标题 / 加粗行 / 同名纯文本行）
  const herbNames = new Set(herbs.map((h) => h.name))
  const titles = []
  const isBlank = (s) => !s || !s.trim()
  for (let i = bodyStart; i < lines.length; i++) {
    const raw = lines[i]
    const line = raw.trim()
    if (!line) continue
    const hm = raw.match(/^(#{2,6})\s*(.+?)\s*$/)
    if (hm) {
      titles.push({ line: i, text: hm[2] })
      continue
    }
    const bm = line.match(/^\*\*(.+?)\*\*$/)
    if (bm && bm[1].length <= 16 && !/[，。；：、（）()〔〕]/.test(bm[1])) {
      titles.push({ line: i, text: bm[1] })
      continue
    }
    if (
      line.length >= 2 &&
      line.length <= 12 &&
      !/[，。；：、（）()〔〕「」]/.test(line) &&
      herbNames.has(line) &&
      isBlank(lines[i - 1]) &&
      isBlank(lines[i + 1])
    ) {
      titles.push({ line: i, text: line })
    }
  }

  const byName = new Map()
  for (const t of titles) if (!byName.has(t.text)) byName.set(t.text, t)

  const out = {}
  let hit = { se: 0, xing: 0, zhi: 0, di: 0, shi: 0 }

  for (const h of herbs) {
    const t = byName.get(h.name)
    if (!t) continue
    // 药条正文：从标题到下一个标题
    let end = lines.length
    for (let i = t.line + 1; i < lines.length; i++) {
      if (/^(#{2,6})\s/.test(lines[i])) {
        end = i
        break
      }
    }
    const body = lines.slice(t.line, end).join('\n')
    const head = headParagraphs(body).join('\n')
    const xz = xiuZhi(body)
    const pool = `${head}\n${xz}`

    const rec = {}
    const evidence = {}

    const se = firstHit(head, COLOR_RE)
    if (se) {
      rec.se = se.value
      evidence.se = se.quote
      hit.se++
    }

    const xg = firstHit(head, SHAPE_RE)
    if (xg) {
      rec.xing = xg.value
      evidence.xing = xg.quote
      hit.xing++
    }

    const zhi = firstHit(pool, TEXTURE_RE)
    if (zhi) {
      rec.zhi = zhi.value
      evidence.zhi = zhi.quote
      hit.zhi++
    }

    const di = firstHit(pool, PLACE_RE)
    if (di) {
      rec.di = di.value
      evidence.di = di.quote
      hit.di++
    }

    const shi = firstHit(pool, SEASON_RE)
    if (shi) {
      rec.shi = shi.value
      evidence.shi = shi.quote
      hit.shi++
    }

    if (Object.keys(rec).length) {
      out[h.slug] = { ...rec, evidence }
    }
  }

  mkdirSync(resolve(OUT, 'src/data/bencao'), { recursive: true })
  writeFileSync(resolve(OUT, 'src/data/bencao/appearance.json'), JSON.stringify(out), 'utf8')

  console.log(
    `✓ 形色质地时：色 ${hit.se} · 形 ${hit.xing} · 质 ${hit.zhi} · 地 ${hit.di} · 时 ${hit.shi}（共 ${Object.keys(out).length} 味有据）`
  )
}

main()
