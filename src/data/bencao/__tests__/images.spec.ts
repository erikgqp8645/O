/**
 * 本草 · 药材图登记表自检
 *
 * 每条登记都必须有真实图片文件、正文、替代文字；
 * 图组 slug 必须能在本草药目（herbs.json）里找到。
 */
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import herbsRaw from '@/data/bencao/herbs.json'
import { HERB_IMAGE_GROUPS, herbImageGroupOf } from '@/data/bencao/images'

const PUBLIC_DIR = resolve(process.cwd(), 'docs/public')

describe('本草 · 药材图', () => {
  it('至少登记了一组图（黄芪示例）', () => {
    expect(HERB_IMAGE_GROUPS.length).toBeGreaterThanOrEqual(1)
    const group = herbImageGroupOf('黄耆')
    expect(group?.name).toBe('黄芪')
    expect(group?.images.length).toBe(5)
  })

  it('每条图片都有站内路径、图注、替代文字，且文件真实存在', () => {
    for (const g of HERB_IMAGE_GROUPS) {
      for (const img of g.images) {
        expect(img.src.startsWith('/bencao/images/'), `${img.src} 应在 /bencao/images/ 下`).toBe(true)
        expect(img.caption.trim().length, `${img.src} 缺图注`).toBeGreaterThan(0)
        expect(img.alt.trim().length, `${img.src} 缺替代文字`).toBeGreaterThan(0)
        const file = resolve(PUBLIC_DIR, `.${img.src}`)
        expect(existsSync(file), `图片文件不存在：${file}`).toBe(true)
      }
    }
  })

  it('图组 slug 都是药目里的药', () => {
    const slugs = new Set(herbsRaw.map((h) => h.slug))
    for (const g of HERB_IMAGE_GROUPS) {
      expect(slugs.has(g.slug), `药目里没有 ${g.slug}`).toBe(true)
    }
  })

  it('按 slug 取图组：有则返回，无则 null', () => {
    expect(herbImageGroupOf('黄耆')?.images).toHaveLength(5)
    expect(herbImageGroupOf('不存在')).toBeNull()
  })
})
