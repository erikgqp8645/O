/**
 * 本草 · 药目目录与搜索纯函数自检
 */
import { describe, expect, it } from 'vitest'

import {
  buildCatalogGroups,
  chineseNumber,
  juanOfBu,
  juanTitle,
  searchHerbs,
  type HerbCatalogSource
} from '@/utils/bencao/herbCatalog'

const SAMPLE: HerbCatalogSource[] = [
  { slug: '甘草', name: '甘草', aliases: [], tocName: '甘草', bu: '山草部上', juan: 7 },
  { slug: '黄耆', name: '黄耆', aliases: [], tocName: '黄耆(一作黄芪)', bu: '山草部上', juan: 7 },
  { slug: '人参', name: '人参', aliases: ['人薓'], tocName: '人参', bu: '山草部上', juan: 7 },
  { slug: '山草根', name: '山草根', aliases: [], tocName: '山草根', bu: '山草部下', juan: 7 },
  { slug: '粳米', name: '粳米', aliases: ['浙二泔水'], tocName: '粳米', bu: '谷部', juan: 14 },
  { slug: '无名', name: '无名', aliases: [], bu: null, juan: null }
]

describe('chineseNumber / juanTitle', () => {
  it('1–32 的中文卷号', () => {
    expect(chineseNumber(1)).toBe('一')
    expect(chineseNumber(7)).toBe('七')
    expect(chineseNumber(10)).toBe('十')
    expect(chineseNumber(14)).toBe('十四')
    expect(chineseNumber(20)).toBe('二十')
    expect(chineseNumber(32)).toBe('三十二')
    expect(juanTitle(7)).toBe('卷之七')
  })
})

describe('buildCatalogGroups', () => {
  it('全库：34 部、573 味无遗漏不重复，按卷升序', () => {
    const groups = buildCatalogGroups()
    expect(groups).toHaveLength(34)
    const all = groups.flatMap((g) => g.herbs)
    expect(all).toHaveLength(573)
    expect(new Set(all.map((h) => h.slug)).size).toBe(573)
    // 卷号非降序（未分卷排最后）
    const juans = groups.map((g) => g.juan ?? 999)
    expect([...juans].sort((a, b) => a - b)).toEqual(juans)
    // 卷之一 水部 在最前；谷部归卷之十四
    expect(groups[0]?.label).toBe('卷之一 · 水部')
    expect(groups.find((g) => g.key === '谷部')?.juan).toBe(14)
    // 山草部上/下 同为卷之七，上在前
    const up = groups.findIndex((g) => g.key === '山草部上')
    const down = groups.findIndex((g) => g.key === '山草部下')
    expect(up).toBeGreaterThan(-1)
    expect(down).toBe(up + 1)
    expect(groups[up]?.label).toBe('卷之七 · 山草部上')
    expect(groups[down]?.label).toBe('卷之七 · 山草部下')
  })

  it('juanOfBu 按部反查卷号', () => {
    expect(juanOfBu('水部')).toBe(1)
    expect(juanOfBu('山草部上')).toBe(7)
    expect(juanOfBu('山草部下')).toBe(7)
    expect(juanOfBu('隰草部下')).toBe(9)
    expect(juanOfBu('谷部')).toBe(14)
    expect(juanOfBu('人部')).toBe(32)
    expect(juanOfBu('不存在部')).toBeNull()
  })

  it('空字段归一到「未分部」并排最后', () => {
    const groups = buildCatalogGroups(SAMPLE)
    const last = groups.at(-1)
    expect(last?.key).toBe('未分部')
    expect(last?.label).toBe('未分部')
    expect(last?.herbs[0]?.slug).toBe('无名')
  })
})

describe('searchHerbs', () => {
  it('空串 / 空白返回 []', () => {
    expect(searchHerbs('')).toEqual([])
    expect(searchHerbs('   ')).toEqual([])
  })

  it('药名精确命中排最前', () => {
    const hits = searchHerbs('甘', SAMPLE)
    expect(hits[0]?.slug).toBe('甘草')
  })

  it('目录药目括注别名也能搜到（黄芪 → 黄耆）', () => {
    const hits = searchHerbs('黄芪')
    expect(hits.some((h) => h.slug === '黄耆')).toBe(true)
    expect(searchHerbs('黄芪', SAMPLE).map((h) => h.slug)).toEqual(['黄耆'])
  })

  it('别名可搜，前后空白忽略', () => {
    expect(searchHerbs(' 浙二 ', SAMPLE).map((h) => h.slug)).toEqual(['粳米'])
    expect(searchHerbs('人薓', SAMPLE).map((h) => h.slug)).toEqual(['人参'])
  })

  it('无匹配返回 []', () => {
    expect(searchHerbs('不存在的药材名', SAMPLE)).toEqual([])
  })
})
