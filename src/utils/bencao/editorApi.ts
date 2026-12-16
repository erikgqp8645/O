/**
 * 本草性情编辑器 · API 客户端
 *
 * ════════════════════════════════════════════════════════════════════
 *  与京东云上的 API（bencao-api，express + pg）对接：
 *    · 读公开；写要 `Authorization: Bearer <口令>`（口令存 sessionStorage）
 *    · 同域部署（页面由 API 托管），默认走相对路径 /api；
 *      本地 dev 可用 VITE_BENCAO_API 指到远端
 *
 *  纯函数（映射 / 校验）单独导出，可独立测试；
 *  fetch 封装薄而不包错误 —— 错误带 status 抛给调用方决定 UI。
 * ════════════════════════════════════════════════════════════════════
 */

/* ── 类型 ─────────────────────────────────────────────────────── */

/** 药目条目（列表用，不含八维内容） */
export interface HerbCatalogItem {
  slug: string
  name: string
  bu: string | null
  juan: number | null
  trihe: '天' | '地' | '人' | null
  edited: boolean
  image_count: string
  time_count: string
}

/** 服务器存的时间条目（ord 决定显示顺序） */
export interface TimeEntryDto {
  kind: 'term' | 'month' | 'date'
  year: number
  month: number
  day: number
  hour: number
  minute: number
  termIndex: number | null
  monthIndex: number | null
  tag: string | null
}

/** 图片元数据（不含二进制） */
export interface ImageMeta {
  idx: number
  filename: string
  mime: string
  bytes: number
  caption: string
}

export interface HerbDetail {
  record: {
    slug: string
    name: string
    aliases: string[]
    bu: string | null
    juan: number | null
    trihe: '天' | '地' | '人' | null
    qi: string[]
    wei: string[]
    se: string[]
    xing: string[]
    zhi: string[]
    di: string | null
    xingqing_text: string | null
    updated_at: string
  }
  times: TimeEntryDto[]
  images: ImageMeta[]
}

/** PUT 的请求体（时序整体替换） */
export interface HerbPutPayload {
  name: string
  qi: string[]
  wei: string[]
  se: string[]
  xing: string[]
  zhi: string[]
  di: string | null
  xingqing_text: string | null
  times: TimeEntryDto[]
}

/* ── 纯函数：映射与图片地址 ───────────────────────────────────── */

/** 服务器时序 → 页面 entries（id = ord + 1，稳定可重排） */
export function timesToEntries(times: readonly TimeEntryDto[]): (TimeEntryDto & { id: number })[] {
  return times.map((t, i) => ({ ...t, id: i + 1 }))
}

/** 图片元数据 → 前端可用的图组（src 指向 API 的二进制端点） */
export function imageSrcOf(slug: string, idx: number): string {
  return `/api/herbs/${encodeURIComponent(slug)}/images/${idx}`
}

/* ── 口令（sessionStorage；关标签页即忘） ─────────────────────── */

const PASSCODE_KEY = 'ysg:bencao:passcode'

export function getPasscode(): string {
  try {
    return window.sessionStorage.getItem(PASSCODE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setPasscode(code: string): void {
  try {
    if (code) window.sessionStorage.setItem(PASSCODE_KEY, code)
    else window.sessionStorage.removeItem(PASSCODE_KEY)
  } catch {
    // 无痕模式等存不进：仅本次会话内存可用
  }
}

/* ── fetch 封装 ───────────────────────────────────────────────── */

const API_BASE = (import.meta.env.VITE_BENCAO_API ?? '').replace(/\/+$/, '')

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`)
  if (!res.ok) throw new ApiError(res.status, `${res.status} ${res.statusText}`)
  return (await res.json()) as T
}

async function apiWrite<T>(path: string, method: 'PUT' | 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${getPasscode()}` }
  if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`
    try {
      const j = (await res.json()) as { error?: string }
      if (j.error) msg = j.error
    } catch {
      // 非 JSON 错误体：用状态行
    }
    throw new ApiError(res.status, msg)
  }
  return (await res.json()) as T
}

/** 药目列表（573 味） */
export const listHerbs = (): Promise<{ herbs: HerbCatalogItem[] }> => apiGet('/api/herbs')

/** 单条完整记录 */
export const getHerb = (slug: string): Promise<HerbDetail> =>
  apiGet(`/api/herbs/${encodeURIComponent(slug)}`)

/** 全量保存（口令） */
export const putHerb = (slug: string, payload: HerbPutPayload): Promise<{ ok: true; savedAt: string }> =>
  apiWrite(`/api/herbs/${encodeURIComponent(slug)}`, 'PUT', payload)

/** 上传图片（口令；multipart，字段 files） */
export function uploadImages(slug: string, files: File[]): Promise<{ ok: true; images: ImageMeta[] }> {
  const form = new FormData()
  for (const f of files) form.append('files', f)
  return apiWrite(`/api/herbs/${encodeURIComponent(slug)}/images`, 'POST', form)
}

/** 删除一张图（口令；后面的图前移补位） */
export const deleteImage = (slug: string, idx: number): Promise<{ ok: true }> =>
  apiWrite(`/api/herbs/${encodeURIComponent(slug)}/images/${idx}`, 'DELETE')

/** 改图注（口令） */
export const patchCaption = (slug: string, idx: number, caption: string): Promise<{ ok: true }> =>
  apiWrite(`/api/herbs/${encodeURIComponent(slug)}/images/${idx}`, 'PATCH', { caption })
