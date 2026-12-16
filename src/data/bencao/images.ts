/**
 * 本草 · 药材图
 *
 * ════════════════════════════════════════════════════════════════════
 *  每味药一个图组（一张或几张图），图片文件放在 `docs/public/bencao/images/` 下，
 *  `src` 写站内绝对路径（不带 base；组件里用 `withBase` 拼）。
 *
 *  〔加图〕
 *    1. 把图片放进 `docs/public/bencao/images/<slug拼音>/`
 *    2. 在 `HERB_IMAGE_GROUPS` 里加一组 / 往 images 追加一项（src / caption / alt）
 *    3. `src/data/bencao/__tests__/images.spec.ts` 会校验文件真实存在、slug 在药目里
 *
 *  显示名与底本名可能不同：药目里「黄耆」即今之黄芪 —— 两者都记，界面显示今名。
 * ════════════════════════════════════════════════════════════════════
 */

export interface HerbImage {
  /** 站内绝对路径（不含 base），如 /bencao/images/huangqi/01.png */
  src: string
  /** 图注（缩略图与放大视图都显示）；可为空，空时用 fallbackCaption 兜底 */
  caption: string
  /** 图注为空时的兜底显示（如服务器上的文件名），避免缩略图 / 放大层出现空白 */
  fallbackCaption?: string
  /** 替代文字（读屏用） */
  alt: string
}

export interface HerbImageGroup {
  /** 对应 herbs.json 的 slug（底本药名） */
  slug: string
  /** 界面显示名（今名） */
  name: string
  /** 底本名；与显示名相同则省略 */
  sourceName?: string
  images: readonly HerbImage[]
}

export const HERB_IMAGE_GROUPS: readonly HerbImageGroup[] = Object.freeze([
  {
    slug: '黄耆',
    name: '黄芪',
    sourceName: '黄耆',
    images: [
      {
        src: '/bencao/images/huangqi/01-yaocai-yinpian.png',
        caption: '药材与饮片：纵皱纹、横长皮孔，断面「金盏银盘」',
        alt: '黄芪药材与饮片',
      },
      {
        src: '/bencao/images/huangqi/02-gen-tiao.jpg',
        caption: '药材（根条）',
        alt: '黄芪药材根条',
      },
      {
        src: '/bencao/images/huangqi/03-yuanzhiwu.jpg',
        caption: '原植物 · 花期',
        alt: '黄芪原植物，黄色花',
      },
      {
        src: '/bencao/images/huangqi/04-jing-ye-rongmao.jpg',
        caption: '茎枝密被柔毛',
        alt: '黄芪茎枝细节，密被柔毛',
      },
      {
        src: '/bencao/images/huangqi/05-shouhui.png',
        caption: '手绘图',
        alt: '黄芪手绘植物图',
      },
    ],
  },
])

/** 某味药（按底本 slug）的图组；没有则 null */
export function herbImageGroupOf(slug: string): HerbImageGroup | null {
  return HERB_IMAGE_GROUPS.find((g) => g.slug === slug) ?? null
}
