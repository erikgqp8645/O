import { describe, expect, it } from 'vitest'

import { WUXING_BY_ELEMENT, WUXING_ROWS, generationOf, overcomingOf } from '@/data/wuxing'
import type { WuxingElement } from '@/utils/wuxing'

const ELEMENTS: WuxingElement[] = ['木', '火', '土', '金', '水']

/** 沿某条关系链走五步，返回途经序列（不含起点重复） */
function walk(start: WuxingElement, next: (e: WuxingElement) => WuxingElement) {
  const seen: WuxingElement[] = [start]
  let cur = start
  for (let i = 0; i < 5; i++) {
    cur = next(cur)
    seen.push(cur)
  }
  return seen
}

describe('五行配属表', () => {
  it('五行各一行，位序唯一且连续', () => {
    expect(WUXING_ROWS).toHaveLength(5)
    expect(WUXING_ROWS.map((r) => r.element).sort()).toEqual([...ELEMENTS].sort())
    expect(WUXING_ROWS.map((r) => r.order).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4])
  })

  it('相生一圈五步回到本行，且恰好覆盖五行', () => {
    for (const e of ELEMENTS) {
      const chain = walk(e, generationOf)
      expect(chain).toHaveLength(6)
      expect(chain[5]).toBe(e)
      expect(new Set(chain.slice(0, 5))).toEqual(new Set(ELEMENTS))
    }
    expect(generationOf('木')).toBe('火')
    expect(generationOf('火')).toBe('土')
    expect(generationOf('土')).toBe('金')
    expect(generationOf('金')).toBe('水')
    expect(generationOf('水')).toBe('木')
  })

  it('相克一圈五步回到本行，且恰好覆盖五行', () => {
    for (const e of ELEMENTS) {
      const chain = walk(e, overcomingOf)
      expect(chain[5]).toBe(e)
      expect(new Set(chain.slice(0, 5))).toEqual(new Set(ELEMENTS))
    }
    expect(overcomingOf('木')).toBe('土')
    expect(overcomingOf('土')).toBe('水')
    expect(overcomingOf('水')).toBe('火')
    expect(overcomingOf('火')).toBe('金')
    expect(overcomingOf('金')).toBe('木')
  })

  it('相生与相克不指向自身', () => {
    for (const r of WUXING_ROWS) {
      expect(r.generates).not.toBe(r.element)
      expect(r.overcomes).not.toBe(r.element)
    }
  })

  it('中医五行归类表全表（人体 · 自然）与底本一致', () => {
    expect(
      WUXING_ROWS.map((r) => [
        r.element,
        r.organ,
        r.fu,
        r.sense,
        r.bodyForm,
        r.manifestation,
        r.emotion,
        r.flavor,
        r.color,
        r.direction,
        r.season,
        r.tone,
        r.transformation,
      ]),
    ).toEqual([
      ['木', '肝', '胆', '目', '筋', '爪', '怒', '酸', '青', '东', '春', '角', '生'],
      ['火', '心', '小肠', '舌', '脉', '面', '喜', '苦', '赤', '南', '夏', '徵', '长'],
      ['土', '脾', '胃', '口', '肉', '唇', '思', '甘', '黄', '中', '长夏', '宫', '化'],
      ['金', '肺', '大肠', '鼻', '皮', '毛', '悲', '辛', '白', '西', '秋', '商', '收'],
      ['水', '肾', '膀胱', '耳', '骨', '发', '恐', '咸', '黑', '北', '冬', '羽', '藏'],
    ])
  })

  it('配属字段齐全（不留空）', () => {
    const fields = [
      'definition',
      'season',
      'tone',
      'solfege',
      'color',
      'colorHex',
      'flavor',
      'flavorAction',
      'organ',
      'fu',
      'sense',
      'bodyForm',
      'manifestation',
      'emotion',
      'direction',
      'transformation',
      'official',
      'liquid',
      'overcomingImage',
    ] as const
    for (const r of WUXING_ROWS) {
      for (const f of fields) expect(r[f].trim(), `${r.element}.${f}`).not.toBe('')
    }
  })

  it('五音唱名与配属表一致（角 mi · 徵 so · 宫 do · 商 re · 羽 la）', () => {
    expect(WUXING_ROWS.map((r) => `${r.tone}=${r.solfege}`)).toEqual([
      '角=mi',
      '徵=so',
      '宫=do',
      '商=re',
      '羽=la',
    ])
  })

  it('五液依《素问》：肝泪 · 心汗 · 脾涎 · 肺涕 · 肾唾', () => {
    expect(Object.fromEntries(WUXING_ROWS.map((r) => [r.organ, r.liquid]))).toEqual({
      肝: '泪',
      心: '汗',
      脾: '涎',
      肺: '涕',
      肾: '唾',
    })
  })

  it('五色色值互不相同', () => {
    expect(new Set(WUXING_ROWS.map((r) => r.colorHex)).size).toBe(5)
    expect(new Set(WUXING_ROWS.map((r) => r.color)).size).toBe(5)
  })

  it('按五行取行与遍历顺序一致', () => {
    for (const r of WUXING_ROWS) expect(WUXING_BY_ELEMENT[r.element]).toBe(r)
  })
})
