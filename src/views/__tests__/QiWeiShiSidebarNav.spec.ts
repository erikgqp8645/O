/**
 * 气味时三盘 · 侧栏「搜索药材 + 药目目录」接入自检
 *
 * 布局侧栏提供 #sidebar-top-slot；View 通过 Teleport 注入目录组件，
 * 搜索 / 点目录 → selectHerb → 回填编辑器。
 */
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import QiWeiShiView from '@/views/QiWeiShiView.vue'

const CATALOG = {
  herbs: [
    { slug: '黄耆', name: '黄耆', bu: '山草部上', juan: 7, trihe: '地', edited: true, image_count: 0, time_count: 0 }
  ]
}

const DETAIL = {
  record: {
    slug: '黄耆', name: '黄耆', aliases: [], bu: '山草部上', juan: 7, trihe: '地',
    qi: ['温'], wei: ['甘'], se: [], xing: [], zhi: [],
    di: '', xingqing_text: '补气固表。', updated_at: '2026-12-16T04:00:00Z'
  },
  times: [],
  images: []
}

function stubApi() {
  return vi.fn().mockImplementation(async (path: string) => {
    if (path === '/api/herbs') return new Response(JSON.stringify(CATALOG), { status: 200 })
    if (path === '/api/herbs/%E9%BB%84%E8%80%86') {
      return new Response(JSON.stringify(DETAIL), { status: 200 })
    }
    return new Response(JSON.stringify({ error: 'not found' }), { status: 404 })
  })
}

let slot: HTMLDivElement | null = null

afterEach(() => {
  slot?.remove()
  slot = null
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

function setupSlot() {
  slot = document.createElement('div')
  slot.id = 'sidebar-top-slot'
  document.body.appendChild(slot)
}

describe('气味时三盘 · 侧栏目录', () => {
  it('注入 #sidebar-top-slot；搜索「黄芪」点结果回填编辑器并高亮当前药', async () => {
    setupSlot()
    vi.stubGlobal('fetch', stubApi())
    const w = mount(QiWeiShiView, { attachTo: document.body })

    await vi.waitFor(() => {
      if (!slot?.querySelector('.hcn')) throw new Error('目录组件未注入侧栏插槽')
    })
    const input = slot!.querySelector<HTMLInputElement>('.hcn-input')!
    input.value = '黄芪'
    input.dispatchEvent(new Event('input'))
    await vi.waitFor(() => {
      if (!slot?.querySelector('.hcn-result')) throw new Error('搜索结果未出现')
    })
    slot!.querySelector<HTMLButtonElement>('.hcn-result')!.click()

    await vi.waitFor(() => {
      if (!w.text().includes('已加载')) throw new Error('详情未加载')
    })
    expect((w.get('.hn-textarea').element as HTMLTextAreaElement).value).toBe('补气固表。')
    // 搜索清空回到目录，黄耆所在部自动展开并高亮
    await vi.waitFor(() => {
      const cur = slot?.querySelector('.hcn-herb.is-current')
      if (!cur) throw new Error('当前药未高亮')
      expect(cur.textContent?.trim()).toBe('黄耆')
    })
    expect((input as HTMLInputElement).value).toBe('')
    w.unmount()
  })

  it('没有插槽（单测单独挂 View）时不报错、不渲染目录', async () => {
    vi.stubGlobal('fetch', stubApi())
    const w = mount(QiWeiShiView)
    await vi.waitFor(() => {
      if (w.findAll('#herb-catalog option').length === 0) throw new Error('目录未加载')
    })
    expect(document.querySelector('.hcn')).toBeNull()
    w.unmount()
  })
})
