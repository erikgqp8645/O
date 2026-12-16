/**
 * 本草 · 侧栏「搜索药材 + 药目目录」组件自检
 */
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'

import HerbCatalogNav from '@/components/bencao/HerbCatalogNav.vue'
import type { HerbCatalogSource } from '@/utils/bencao/herbCatalog'

const HERBS: HerbCatalogSource[] = [
  { slug: '甘草', name: '甘草', aliases: [], tocName: '甘草', bu: '山草部上', juan: 7 },
  { slug: '黄耆', name: '黄耆', aliases: [], tocName: '黄耆(一作黄芪)', bu: '山草部上', juan: 7 },
  { slug: '粳米', name: '粳米', aliases: [], tocName: '粳米', bu: '谷部', juan: 14 }
]

let wrappers: VueWrapper[] = []
function mountNav(props: { current?: string } = {}): VueWrapper {
  const w = mount(HerbCatalogNav, { props: { ...props, herbs: HERBS } })
  wrappers.push(w)
  return w
}

afterEach(() => {
  for (const w of wrappers) w.unmount()
  wrappers = []
})

describe('HerbCatalogNav', () => {
  it('渲染搜索框与目录头，默认全部分组折叠', () => {
    const w = mountNav()
    expect(w.get('input').attributes('placeholder')).toContain('搜索药材')
    expect(w.get('.hcn-tree-head').text()).toContain('药目目录')
    expect(w.get('.hcn-total').text()).toBe('3 味')
    const btns = w.findAll('.hcn-group-btn')
    expect(btns.map((b) => b.text())).toEqual([
      '▸卷之七 · 山草部上2',
      '▸卷之十四 · 谷部1'
    ])
    expect(w.findAll('.hcn-herb')).toHaveLength(0)
  })

  it('点分组展开 / 收起，点药名 emit select', async () => {
    const w = mountNav()
    const btn = w.findAll('.hcn-group-btn')[0]!
    await btn.trigger('click')
    expect(btn.attributes('aria-expanded')).toBe('true')
    const herbs = w.findAll('.hcn-herb')
    expect(herbs.map((b) => b.text())).toEqual(['甘草', '黄耆'])
    await herbs[1]!.trigger('click')
    expect(w.emitted('select')?.[0]).toEqual(['黄耆'])
    // 再点收起
    await btn.trigger('click')
    expect(btn.attributes('aria-expanded')).toBe('false')
    expect(w.findAll('.hcn-herb')).toHaveLength(0)
  })

  it('current 所在分组自动展开并高亮', () => {
    const w = mountNav({ current: '粳米' })
    const btns = w.findAll('.hcn-group-btn')
    expect(btns[0]!.attributes('aria-expanded')).toBe('false')
    expect(btns[1]!.attributes('aria-expanded')).toBe('true')
    const cur = w.findAll('.hcn-herb')
    expect(cur).toHaveLength(1)
    expect(cur[0]!.classes()).toContain('is-current')
    expect(cur[0]!.attributes('aria-current')).toBe('true')
  })

  it('输入搜索显示匹配结果，点击结果 emit select 并清空搜索回到目录', async () => {
    const w = mountNav()
    await w.get('input').setValue('黄芪')
    expect(w.find('.hcn-tree').exists()).toBe(false)
    expect(w.get('.hcn-meta').text()).toBe('匹配 1 味')
    const results = w.findAll('.hcn-result')
    expect(results).toHaveLength(1)
    expect(results[0]!.text()).toContain('黄耆')
    expect(results[0]!.text()).toContain('山草部上')
    await results[0]!.trigger('click')
    expect(w.emitted('select')?.[0]).toEqual(['黄耆'])
    expect((w.get('input').element as HTMLInputElement).value).toBe('')
    expect(w.find('.hcn-tree').exists()).toBe(true)
  })

  it('无匹配提示；点 × 清空搜索', async () => {
    const w = mountNav()
    await w.get('input').setValue('没有这味')
    expect(w.get('.hcn-meta').text()).toBe('没有匹配的药名')
    expect(w.findAll('.hcn-result')).toHaveLength(0)
    await w.get('.hcn-clear').trigger('click')
    expect((w.get('input').element as HTMLInputElement).value).toBe('')
    expect(w.find('.hcn-tree').exists()).toBe(true)
  })
})
