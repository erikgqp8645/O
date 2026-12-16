/**
 * 编辑器 API 客户端 · 纯函数与错误语义自检
 *
 * fetch 用 stub 模拟：断言请求行（方法 / 路径 / 鉴权头 / 请求体），
 * 映射函数直接测纯函数。
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  ApiError,
  deleteImage,
  getHerb,
  patchCaption,
  getPasscode,
  imageSrcOf,
  listHerbs,
  putHerb,
  setPasscode,
  timesToEntries,
  uploadImages,
} from '@/utils/bencao/editorApi'

afterEach(() => {
  vi.unstubAllGlobals()
  window.sessionStorage.clear()
})

describe('纯函数', () => {
  it('timesToEntries：id 按 ord（下标）编为 1 起', () => {
    const entries = timesToEntries([
      { kind: 'date', year: 2026, month: 12, day: 16, hour: 14, minute: 30, termIndex: 17, monthIndex: 0, tag: '采' },
      { kind: 'term', year: 2026, month: 4, day: 5, hour: 0, minute: 0, termIndex: 3, monthIndex: 2, tag: null },
    ])
    expect(entries.map((e) => e.id)).toEqual([1, 2])
    expect(entries[1]).toMatchObject({ kind: 'term', year: 2026, month: 4, day: 5 })
  })

  it('imageSrcOf：slug 走 encodeURIComponent，索引直拼', () => {
    expect(imageSrcOf('黄耆', 0)).toBe('/api/herbs/%E9%BB%84%E8%80%86/images/0')
  })
})

describe('口令', () => {
  it('存取与清除走 sessionStorage', () => {
    expect(getPasscode()).toBe('')
    setPasscode('abc123')
    expect(getPasscode()).toBe('abc123')
    expect(window.sessionStorage.getItem('ysg:bencao:passcode')).toBe('abc123')
    setPasscode('')
    expect(getPasscode()).toBe('')
  })
})

describe('fetch 封装', () => {
  it('listHerbs：GET /api/herbs', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"herbs":[]}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await listHerbs()
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/herbs')
  })

  it('getHerb：slug 编码', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await getHerb('黄耆')
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/herbs/%E9%BB%84%E8%80%86')
  })

  it('putHerb：带口令头与 JSON 体', async () => {
    setPasscode('secret')
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await putHerb('黄耆', {
      name: '黄耆', qi: ['温'], wei: ['甘'], se: [], xing: [], zhi: [],
      di: null, xingqing_text: '补气', times: [],
    })
    const [, init] = fetchMock.mock.calls[0]!
    expect(init.method).toBe('PUT')
    expect(init.headers.Authorization).toBe('Bearer secret')
    expect(JSON.parse(init.body).xingqing_text).toBe('补气')
  })

  it('uploadImages：multipart、不手写 Content-Type（交给浏览器带 boundary）', async () => {
    setPasscode('p')
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true,"images":[]}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const file = new File(['png'], 'a.png', { type: 'image/png' })
    await uploadImages('黄耆', [file])
    const [, init] = fetchMock.mock.calls[0]!
    expect(init.method).toBe('POST')
    expect(init.body).toBeInstanceOf(FormData)
    expect(init.headers['Content-Type']).toBeUndefined()
  })

  it('deleteImage：DELETE 带口令', async () => {
    setPasscode('p')
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await deleteImage('黄耆', 2)
    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/herbs/%E9%BB%84%E8%80%86/images/2')
    expect(init.method).toBe('DELETE')
  })

  it('patchCaption：PATCH 带 JSON 体', async () => {
    setPasscode('p')
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await patchCaption('黄耆', 0, '药材与饮片')
    const [path, init] = fetchMock.mock.calls[0]!
    expect(path).toBe('/api/herbs/%E9%BB%84%E8%80%86/images/0')
    expect(init.method).toBe('PATCH')
    expect(JSON.parse(init.body)).toEqual({ caption: '药材与饮片' })
  })

  it('非 2xx：抛 ApiError 并带上服务器错误信息', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('{"error":"口令缺失或不正确"}', { status: 401 })),
    )
    const err = await putHerb('黄耆', {
      name: '黄耆', qi: [], wei: [], se: [], xing: [], zhi: [], di: null, xingqing_text: null, times: [],
    }).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(401)
    expect(err.message).toBe('口令缺失或不正确')
  })
})
