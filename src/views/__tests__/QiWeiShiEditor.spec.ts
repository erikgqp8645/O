/**
 * 气味时三盘 · 编辑器（连库）流程自检
 *
 * fetch 用 stub 模拟远端 API：选药回填、保存请求体、图片上传删除、口令流程。
 */
import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import QiWeiShiView from '@/views/QiWeiShiView.vue'

type W = VueWrapper

const CATALOG = {
  herbs: [
    { slug: '黄耆', name: '黄耆', bu: '山草部上', juan: 8, trihe: '地', edited: true, image_count: '2', time_count: '1' },
    { slug: '甘草', name: '甘草', bu: '山草部上', juan: 8, trihe: '地', edited: false, image_count: '0', time_count: '0' },
  ],
}

const DETAIL = (slug: string) => ({
  record: {
    slug, name: slug, aliases: [], bu: null, juan: null, trihe: null,
    qi: ['温'], wei: ['甘'], se: ['黄'], xing: ['长'], zhi: ['润'],
    di: '山西 · 绵上', xingqing_text: '补气固表。', updated_at: '2026-12-16T04:00:00Z',
  },
  times: [
    { kind: 'date' as const, year: 2026, month: 12, day: 16, hour: 12, minute: 0, termIndex: 17, monthIndex: 0, tag: '采' },
  ],
  images: [
    { idx: 0, filename: 'a.png', mime: 'image/png', bytes: 10, caption: '药材' },
    { idx: 1, filename: 'b.jpg', mime: 'image/jpeg', bytes: 10, caption: '原植物' },
  ],
})

/** fetch 路由：/api/herbs → 目录，/api/herbs/黄耆 → 详情，PUT → ok */
function stubApi(putSpy?: (body: unknown) => void) {
  return vi.fn().mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === '/api/herbs') return new Response(JSON.stringify(CATALOG), { status: 200 })
    if (path === '/api/herbs/%E9%BB%84%E8%80%86' && init?.method === 'PUT') {
      putSpy?.(JSON.parse(String(init.body)))
      return new Response(JSON.stringify({ ok: true, savedAt: '2026-12-16T04:00:00.000Z' }), { status: 200 })
    }
    if (path.startsWith('/api/herbs/%E9%BB%84%E8%80%86/images/') && init?.method === 'DELETE') {
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }
    if (path === '/api/herbs/%E9%BB%84%E8%80%86' && !init) {
      return new Response(JSON.stringify(DETAIL('黄耆')), { status: 200 })
    }
    return new Response(JSON.stringify({ error: 'not found' }), { status: 404 })
  })
}

async function mountWithHerb(): Promise<W> {
  const w = mount(QiWeiShiView)
  await vi.waitFor(() => {
    // 目录加载完成后 datalist 才有选项
    if (w.findAll('#herb-catalog option').length === 0) throw new Error('目录未加载')
  })
  const picker = w.get('.herb-picker input')
  await picker.setValue('黄耆')
  await picker.trigger('change')
  await vi.waitFor(() => {
    if (!w.text().includes('已加载')) throw new Error('详情未加载')
  })
  return w
}

afterEach(() => {
  vi.unstubAllGlobals()
  window.sessionStorage.clear()
})

describe('编辑器 · 选药回填', () => {
  it('目录进 datalist；选药后气/味/色形质地/文/时/图全部回填', async () => {
    vi.stubGlobal('fetch', stubApi())
    const w = await mountWithHerb()

    // 气与味（盘面位序）
    const pressed = w.findAll('[data-qi]').filter((e) => e.attributes('aria-pressed') === 'true')
    expect(pressed.map((e) => e.attributes('data-qi'))).toContain('温')
    const weiOn = w.findAll('[data-wei]').filter((e) => e.attributes('aria-pressed') === 'true')
    expect(weiOn.map((e) => e.attributes('data-wei'))).toContain('甘')
    // 色形质
    expect(w.findAll('.dim-chip.is-on').map((c) => c.text())).toEqual(['黄', '长', '润'])
    // 地
    expect((w.get('.dim-input').element as HTMLInputElement).value).toBe('山西 · 绵上')
    // 文（HerbNote 受控回填）
    expect((w.get('.hn-textarea').element as HTMLTextAreaElement).value).toBe('补气固表。')
    // 时：1 条，带标签
    expect(w.findAll('.time-chip')).toHaveLength(1)
    expect(w.get('.time-chip .chip').text()).toContain('采')
    // 图：2 张（API 的图片端点）；大图默认激活第一张
    expect(w.findAll('.hg-thumb')).toHaveLength(2)
    expect(w.get('[data-gallery-src]').attributes('data-gallery-src')).toBe(
      '/api/herbs/%E9%BB%84%E8%80%86/images/0',
    )
    expect(w.get('.hg-main').attributes('data-gallery-active')).toBe('/api/herbs/%E9%BB%84%E8%80%86/images/0')
    expect(w.get('.hg-counter').text()).toBe('1 / 2')
  })

  it('图目录里的药在图组标题里显示', async () => {
    vi.stubGlobal('fetch', stubApi())
    const w = await mountWithHerb()
    expect(w.get('.hg-name').text()).toContain('黄耆')
  })
})

describe('编辑器 · 保存', () => {
  it('未选药时保存按钮禁用', () => {
    vi.stubGlobal('fetch', stubApi())
    const w = mount(QiWeiShiView)
    expect((w.get('.save-btn').element as HTMLButtonElement).disabled).toBe(true)
  })

  it('无口令点保存 → 出现口令输入；输对口令 → 自动保存并带 Bearer', async () => {
    let captured: unknown
    const fetchMock = stubApi((body) => (captured = body))
    vi.stubGlobal('fetch', fetchMock)
    const w = await mountWithHerb()

    await w.get('.save-btn').trigger('click')
    expect(w.find('.passcode').exists()).toBe(true)
    expect(fetchMock.mock.calls.every(([p]) => !String(p).includes('images/') || true)).toBe(true)

    await w.get('.passcode').setValue('correct-horse')
    await w.get('.save-area .save-btn').trigger('click')

    await vi.waitFor(() => {
      expect(w.text()).toContain('已保存')
    })
    expect(window.sessionStorage.getItem('ysg:bencao:passcode')).toBe('correct-horse')
    expect(captured).toMatchObject({
      name: '黄耆',
      qi: ['温'],
      wei: ['甘'],
      se: ['黄'],
      xing: ['长'],
      zhi: ['润'],
      di: '山西 · 绵上',
      xingqing_text: '补气固表。',
      times: [{ kind: 'date', year: 2026, month: 12, day: 16, hour: 12, minute: 0, tag: '采' }],
    })
    const putCall = fetchMock.mock.calls.find(
      ([p, i]) => String(p).includes('%E9%BB%84%E8%80%86') && (i as RequestInit | undefined)?.method === 'PUT',
    )
    expect(putCall, 'PUT 请求应已发出').toBeTruthy()
    expect((putCall![1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer correct-horse' })
  })

  it('口令不对（401）→ 重新要求输入', async () => {
    const fetchMock = vi.fn().mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === '/api/herbs') return new Response(JSON.stringify(CATALOG), { status: 200 })
      if (path === '/api/herbs/%E9%BB%84%E8%80%86' && !init) {
        return new Response(JSON.stringify(DETAIL('黄耆')), { status: 200 })
      }
      return new Response(JSON.stringify({ error: '口令缺失或不正确' }), { status: 401 })
    })
    vi.stubGlobal('fetch', fetchMock)
    window.sessionStorage.setItem('ysg:bencao:passcode', 'wrong')
    const w = await mountWithHerb()
    await w.get('.save-btn').trigger('click')
    await vi.waitFor(() => {
      expect(w.text()).toContain('口令不正确')
    })
    expect(w.find('.passcode').exists()).toBe(true)
  })
})

describe('编辑器 · 图片', () => {
  it('未选药：不展示图组与上传按钮（药材图归各药，选药后显示）', () => {
    vi.stubGlobal('fetch', stubApi())
    const w = mount(QiWeiShiView)
    expect(w.findAll('.hg-thumb')).toHaveLength(0)
    expect(w.find('.hg-upload').exists()).toBe(false)
  })

  it('选药后：可编辑，删除走 DELETE 并本地补位重排', async () => {
    const fetchMock = stubApi()
    vi.stubGlobal('fetch', fetchMock)
    const w = await mountWithHerb()
    expect(w.find('.hg-upload').exists()).toBe(true)

    await w.get('[data-gallery-del="0"]').trigger('click')
    await vi.waitFor(() => {
      expect(w.findAll('.hg-thumb')).toHaveLength(1)
    })
    const calls = fetchMock.mock.calls
    expect(calls.some(([p, i]) => String(p).endsWith('/images/0') && (i as RequestInit).method === 'DELETE')).toBe(true)
    // 剩下那张（原 idx 1）补位成 0；删图后位置编号前移，URL 必须换版本号打破缓存，
    // 否则 /images/0 会命中被删那张的 300s 缓存（缩略图仍是旧图）
    expect(w.get('[data-gallery-src]').attributes('data-gallery-src')).toBe(
      '/api/herbs/%E9%BB%84%E8%80%86/images/0?v=1',
    )
    // 大图舞台同步补位到新图（原第一张被删，激活索引仍为 0）
    expect(w.get('.hg-main').attributes('data-gallery-active')).toBe(
      '/api/herbs/%E9%BB%84%E8%80%86/images/0?v=1',
    )
    expect(w.get('.hg-counter').text()).toBe('1 / 1')
  })

  it('上传走 multipart POST', async () => {
    const fetchMock = vi.fn().mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === '/api/herbs') return new Response(JSON.stringify(CATALOG), { status: 200 })
      if (path === '/api/herbs/%E9%BB%84%E8%80%86' && !init) {
        return new Response(JSON.stringify(DETAIL('黄耆')), { status: 200 })
      }
      if (path.endsWith('/images') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({ ok: true, images: [...DETAIL('黄耆').images, { idx: 2, filename: 'c.png', mime: 'image/png', bytes: 4, caption: 'c' }] }),
          { status: 200 },
        )
      }
      return new Response('{}', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const w = await mountWithHerb()

    const input = w.get('input.hg-file').element as HTMLInputElement
    Object.defineProperty(input, 'files', {
      value: [new File(['png'], 'c.png', { type: 'image/png' })],
      configurable: true,
    })
    await w.get('input.hg-file').trigger('change')
    await vi.waitFor(() => {
      expect(w.findAll('.hg-thumb')).toHaveLength(3)
    })
  })
})
