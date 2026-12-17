# AGENTS.md

> 道由天观 · 古代天文与易学算法的可视化观测台（VitePress + Vue 3 + SVG 罗盘）。
> 仓库根：`C:\Users\hxst01\Documents\aicoding\O`，分支约定见「PR & commit」一节。
> 架构与五层分层细节见同目录 `CLAUDE.md`——任何涉及 `src/views`、`src/components/rings`、`src/components/centers` 的改动，先读 `CLAUDE.md` 第 0/1/2 节。

## Setup commands

- Install deps: `npm install`（Node `^20.19.0 || >=22.12.0`，包管理器固定 npm，锁文件 `package-lock.json`）
- Start dev:    `npm run dev`   # VitePress dev server，监听所有网卡
- Build:        `npm run build` # 产物输出到仓库根 `dist/`
- Preview:      `npm run preview`

> ⚠️ **`build` 之后必须重启 `preview`**。VitePress preview 启动时会把产物文件清单快照进内存，`build` 清空重建 `dist/` 后，HTML 路径没变（能读到新内容），但新哈希的 JS/CSS 不在快照里 → **404 → 页面黑屏**。排查顺序：`Invoke-WebRequest` 抓页面 HTML 里的 `<script src>`，逐个 HEAD 看是否 200。长期开发建议直接用 `npm run dev`（VitePress dev server 不缓存清单）。
- Test (unit):  `npm run test:unit` # Vitest
- Test (e2e):   `npm run test:e2e`  # Playwright，浏览器首次运行需 `npx playwright install`
- Lint:         `npm run lint`    # ESLint flat config，自带 `--fix`
- Format:       `npm run format`  # Prettier，仅作用于 `src/` 与 `docs/.vitepress/`
- Typecheck:    `npm run type-check` # `vue-tsc --build --noEmit`
- Deploy:       `npm run deploy`  # 触发本地 `gh-pages` 推送；CI 部署走 `.github/workflows/deploy.yml`

## Project layout

- `docs/` — VitePress 站点根（`docs/.vitepress/config.ts` 配 `base: '/O/'`，输出 `dist/`）；其中 `docs/compass/*.md` 走自定义 `layout: compass` 全屏布局，`docs/bencao/*.md` 是本草天地人的导读 / 模型 / 讲义 / 数据来源
- `src/views/` — 顶层罗盘 View（Layer 2，组合层；唯一持有 `controlledTime` 状态）
- `src/components/rings/` — 环组件（Layer 3，含 `qimen-dun-jia/`、`wuyun-liuqi/`、`conjunction-cycles/`、`guan-dou/` 等子目录）
- `src/components/centers/` — 圆心组件（Layer 3）
- `src/components/base/` — 基础渲染（`PolarCanvas` / `RingStack` / `DataRing` 等 Layer 4）
- `src/composables/` — 共享组合式函数（`useLiveClock`、`useAltDragPan` 等）
- `src/components/bencao/` — 卦气盘盘面（`GuaQiDial`，自带 800×800 坐标，不走 RingStack；`BencaoDial` 等本草盘组件已撤、留档）与气味时三盘组件（`QiDial` / `WeiDial` / `ShiDial`）
- `src/data/bencao/` — 本草底本（573 味 JSON）+ 卦气七十二候 / 讲义结构化数据
- `src/utils/bencao/` — 卦气盘锚点反解、气味时三盘逻辑与八维归类（纯函数，自检在同一目录 `__tests__/`）
- `src/utils/` — 纯函数工具层（Layer 5：`celestial.ts` / `geometry.ts` / `liushiJiazi.ts` / `qimenDunJia.ts` 等）
- `src/data/` — 静态数据（二十八宿、北斗恒星等）
- `src/compasses/` — 罗盘元数据注册表（驱动 `HomeView` 卡片列表）
- `src/types/` — 跨层共享类型
- `scripts/` — 数据抓取与生成脚本（中间产物在 `scripts/stellarium-data/`，已 `.gitignore`）
- `e2e/` — Playwright 用例
- `public/` — 静态资源

## Code style

- TypeScript 严格模式（`tsconfig.app.json` 继承 `@vue/tsconfig`）
- Prettier：半角分号关闭、单引号、`printWidth: 100`（见 `.prettierrc.json`）
- ESLint flat config（`eslint.config.ts`）：Vue + TS + Vitest + Playwright 插件；`@typescript-eslint/no-unused-vars` 允许 `_` 前缀
- 文件命名：组件 `PascalCase.vue`；工具/组合式 `camelCase.ts`；环组件位于专用罗盘时放进 `src/components/rings/<compass-id>/`，文件名**不带盘名前缀**
- 提交前跑一遍 `npm run lint && npm run type-check`

## Testing instructions

- 单元测试：Vitest，文件放 `src/**/__tests__/*.spec.ts`（与 ESLint 配置一致）
- 端到端测试：Playwright，文件放 `e2e/**/*.{test,spec}.ts`
- 新增行为必须配测试，参考同目录现有用例
- 罗盘类 PR 必须至少通过 `npm run type-check` + `npm run test:unit`；涉及 UI 视觉或 DeviceOrientation/定位等浏览器能力时，必须同时通过 `npm run test:e2e`
- 严禁跳过测试提交

## Architecture invariants（违反需在 PR 描述中显式说明）

- **唯一时间真理源**：`src/views/*.vue` 持有 `controlledTime = ref<Date>()`，向下传 `time: controlledTime`，不解构 `.value`
- **时间驱动环三行范式**：`props: { time?: MaybeRef<Date> }` → `const timeRef = computed(() => unref(props.time) ?? new Date())` → 所有 `ringData` 派生自 `timeRef.value`。禁止直接 `watch` 父组件状态
- **层间单向数据流**：View 不算环数据；环/圆心不向 View `emit`；领域计算下沉到 `src/utils/*.ts` 纯函数
- **VitePress ↔ `src/` 融合**：`@` alias 指向 `src/`，通过 `docs/.vitepress/config.ts` 的 `vite.resolve.alias` 暴露；新增 View 后必须同步在 `docs/compass/<id>.md` 注册（`layout: compass` + 顶层 View 标签），并在 `src/compasses/index.ts` 登记元数据
- **新增罗盘五步走**：① `src/views/XxxView.vue` ② `src/compasses/index.ts` 注册 ③ `docs/compass/<id>.md`（layout: compass）④ `src/components/rings/<id>/` 放专用环（共享环放 `rings/` 根）⑤ 复杂计算下沉到 `src/utils/`

## 罗盘总览汇总页（2026-10-31 新增）

`/O/compass/overview` —— 把站内 15 个罗盘并排陈列在一页，每枚一枚**实况缩略盘**，点击进入对应全屏罗盘。入口在罗盘一览页（`src/views/HomeView.vue`）页尾。

- **不是罗盘，故不入 `compasses[]`**：注册表驱动首页卡片与 `useCompassMeta` 匹配，把汇总页注册进去会自我包含。汇总页走 `layout: page`（默认主题，可滚动），不是全屏盘用的 `layout: compass`（`position: fixed`、不可滚动）。
- **不复用各罗盘的 View**：15 个 View 各自绑定全屏专属副作用（`Teleport to="#sidebar-view-tools"` 抢挂载点、独立 `useLiveClock` 秒级定时器、`useAltDragPan` 滚轮 `preventDefault` 劫持页面滚动、`useGeolocation` 弹定位授权、`usePhoneOrientation` 传感器遮罩、`provideCompassContext` 模块级单例），并排挂载必然互相打架。
  缩略盘改用**底层环组件**另建一套小尺寸盘面：同样的 `RingStack` + 同样的环组件 + 同样的坐标系，只把 `viewBox` 缩小 —— 环层比例与锚点方位与全屏盘严格一致。
- **落点**：`src/components/overview/`（`CompassThumb` / `YixiangThumb` / `GuaQiHouThumb` / `QiWeiShiThumb` / `LazyThumb` / `XiantianSquareThumb` + `thumbSpecs.ts` 规格表）、`src/utils/overview/thumbGeometry.ts`（纯函数）、`src/views/CompassOverviewView.vue`、`docs/compass/overview.md`。
- **⚠️ 规格表是各全屏盘环配置的镜像**：改了某个全屏盘的环配置，`thumbSpecs.ts` 要同步改一次，否则缩略图与全屏盘对不上。`thumbSpecs.spec.ts` 有「每个罗盘都必须有缩略规格 + 环数」的一致性断言兜底。
- **⚠️ 时间分桶**：全页共用一个 1Hz 时钟，但 15 枚盘若都按秒重算，苏州星图 / 会合连线会被放大 15 倍。按「盘面实际变化粒度」分桶：六十甲子六环按**秒**（唯一按秒变化的盘），其余 14 枚按**分**。
  🔑 分桶必须**先取数字 key 再还原 Date**（`timeBucketKey` / `timeFromBucketKey`）——直接 `computed(() => new Date(...))` 每秒都返回新对象，下游 computed 会被逐秒唤醒，分桶白做。
- **⚠️ 汇总页刻意不用 `useUrlTime`**：`useUrlTime` 会把时刻写回 URL `?t=`，下次加载据此冻结时钟（其余罗盘页靠侧栏「回到实时」解开，本仓目前并无该按钮）。汇总页是实况陈列面且**没有侧栏**，冻结即死盘 —— 故自带实时时钟、不绑 URL。
- **懒渲染**：`LazyThumb` 用 `IntersectionObserver`，重计算的盘（苏州石刻图 / 会合周期 / 七曜入宿）滚到视口附近才挂载，挂载后不再卸载。
- **圆心按需取舍**：缩略尺寸下文字信息卡不可读，故奇门 / 五运六气 / 回归年的文字圆心略去；方图、箭头、北斗、星图、会合连线等图形圆心保留。易象罗盘的宣纸配色变量只挂 `.thumb-frame--yixiang`（**不写 `:root`**）。

## 易象罗盘 · 方位锚定口径（改盘面前先读）

**易象罗盘的唯一来源就是本仓库**（2026-10-30 决策）。独立仓 `C:\Users\hxst01\Documents\aicoding\yixiang-luopan` 曾是同一套逻辑的另一份拷贝，现已**冻结留档、不再同步、不再维护**——改易象罗盘只改本仓，**不要**把改动同步回独立仓。本仓相关落点：`src/data/yixiang/`（纯数据）、`src/utils/yixiang/`（口径与几何）、`src/components/yixiang/`（盘面）、`src/views/YixiangLuopanView.vue`（View）、`src/utils/yixiang/__tests__/`（自检）。

盘面为罗盘古式「**上南下北、左东右西**」：**正上 = 南（午）· 正下 = 北（子）· 正左 = 东（卯）· 正右 = 西（酉）**。
SVG 空间角 0° = 正右、顺时针增加；方位角 bearing 0° = 正北、顺时针增加；换算 `SVG = (bearing + 90) mod 360`（`src/utils/yixiang/geometry.ts`）。

各环**不是各自随意排布**，而是全部锚定到同一套方位基准。锚点声明在 `src/utils/yixiang/rings.ts` 的 `RING_ANCHORS`，起始角由 `resolveStartAngle()` 反解——**调整环的先后顺序或格数都不会破坏对位**。新增环层时必须同时声明锚点。

| 环 | 锚点 | 依据 |
|---|---|---|
| 周天三百六十度 | 0° 在正北（子中） | 传统度盘：子=0°、午=180°、卯=90°、酉=270° |
| 二十八宿分度 | 角宿起于巽（后天巽位在**东南**，bearing 135°），逆行二十四山 | 「巽中起角木蛟，逆行二十四山」 |
| 先天六十四卦 | **地雷复居正北（冬至）**、天风姤居正南（夏至），二者正对 | 伏羲圆图的阴阳转换点；与十二辟卦环的复/姤完全重合。圆图方位「上南见乾、下北见坤」，本盘整体旋转半格以让复/姤精确落在子/午，于是乾偏正南以东半格、坤偏正北以西半格 |
| 八卦 | 乾居正南，**卦格居中于该卦方位** | 先天方位：乾南坤北、离东坎西 |
| 二十四节气 | 冬至与子中同轴（二分二至落在子卯午酉） | 「节中气附于正针之下……冬至始于正针子中，而尽于正针癸中」 |
| 十二辟卦 | 复≡冬至（正北），大壮≡春分、姤≡夏至、观≡秋分 | 十二消息卦统摄十二月与二十四节气；四正卦落在子卯午酉 |
| 七十二候 | 与所属节气同轴 | 每节气三候 |
| 六十甲子 | 甲子与子中同轴 | |
| 纳甲六十四卦 | 坎为水直冬至 | 京房四正卦主二分二至：坎冬至、离夏至、震春分、兑秋分 |
| 十二时辰 | 子时与子中同轴 | |
| 二十四山 | 子在正北 | 传统度盘基准 |

自检：`src/utils/yixiang/__tests__/anchors.spec.ts`（对位断言 + 顺/逆时针同构 + 十二辟卦阴阳消长与节气覆盖）。

### 先天六十四卦圆图口径（2026-10-30 修正）

- **圆图次序由排布规则算出**（**唯一实现在 `src/utils/guaUtils.ts`** 的 `XIANTIAN_POS_BY_VALUE` / `getXiantianPos()`；易象罗盘与站内先天六十四卦盘共用同一份），不是位反转：
  - 左半（冬至→夏至，阳顺，天道左旋）：下卦卦主 **震→离→兑→乾**，每组内上卦依次 **坤→艮→坎→巽→震→离→兑→乾**
  - 右半（夏至→冬至，阴逆，地道右旋）：下卦卦主 **巽→坎→艮→坤**，每组内上卦依次 **乾→兑→离→震→巽→坎→艮→坤**
  - 圆周位次：`复(0) … 乾(31) 姤(32) … 坤(63)` → 复≡冬至、姤≡夏至正对；乾南坤北亦正对（各偏半格）
- ⚠️ **圆图不是「相邻两卦变一爻」的次序**（那是方图的性质）。圆图 64 条相邻边中只有 34 条恰好变一爻 —— 别拿「每卦一变」去反推圆图。
- 权威依据（两处互证）：悟行阁《先天六十四卦方圆图解析》的圆图 64 卦名单 + 易象乾坤《伏羲先天六十四卦圆图规律》的排布规则；另以「左半 32 卦阳爻 112 / 阴爻 80，右半反之」交叉验证。
- 自检：`src/utils/yixiang/__tests__/gua.spec.ts`（11 条：名单逐字比对、位次、阴阳消长、半圆爻数统计）。
- ✅ 站内另一个页面「先天六十四卦盘」已于 2026-10-30 一并修正，与本罗盘共用同一套规则（见下节）。

### 站内先天六十四卦盘的圆图口径（2026-10-30 修正）

- **排布规则的唯一实现**在 `src/utils/guaUtils.ts`（`XIANTIAN_POS_BY_VALUE` / `getXiantianPos()`）：易象罗盘、站内先天六十四卦盘（`src/data/sixtyFourGua.ts`）、卦关系页的「先天圆图」布局（`src/utils/guaLayoutConstants.ts`）三处共用——**改规则只改这一个文件**。
- **圆周位次**：`复(0) … 乾(31) 姤(32) … 坤(63)`，与权威圆图名单逐字一致（自检 `src/utils/guaUtils.spec.ts` 16 条）。
- **盘面角度**（`getXiantianCenterAngle()`，SVG 空间 0°正右 / 90°正下 / 270°正上）：乾居**正上 270°**、姤紧右 275.625°、坤居**正下 90°**、复紧左 95.625°；阳仪（复…乾，pos≤31）在**左半**、阴仪（姤…坤，pos≥32）在**右半**。
- ⚠️ **位反转（`bitReverse6`）只用于综卦**（上下颠倒），与圆图位次是两回事——早前把二者混用，才把左右两个半圆对调（坤与乾首尾相邻、姤紧贴乾，阴阳两极挤在一侧）。

### 七十二候环的排版口径（2026-10-30）

- **锚点**：`hou` 锚在「冬至**二候**」居中于子中（`RING_ANCHORS.hou`），三候即 `[-7.5,-2.5] / [-2.5,2.5] / [2.5,7.5]`，恰好铺满冬至格。
  ⚠️ 若把锚设在「冬至初候」，整环后移一个候格（5°），冬至三候越入小寒格——看上去就是「一候二候三候顺序不对」。
- **环带**：候环宽 0.078（`rInner 0.532 / rOuter 0.610`），比六十甲子环多让出 0.020 给它——候环要同时容下「一/二/三」序号与当前候名，两者径向合计已占满 30 单位。
- **每格序号**「一/二/三」放**内圈**（10 单位、加粗）；当前节气的三格用朱砂，其余墨色 60%。
- **当前候名**放**外圈**，沿弧排布，字号上限 7.5 单位；位置由 `fitHouName()`（`src/utils/yixiang/geometry.ts`）计算——名字必须整体容于**所属节气格（15°）**之内，否则会压到邻节气的分隔线、且描边底色会盖错邻节颜色。自检见 `geometry.spec.ts` 的 `fitHouName` 组。
- **描边技巧**：候名用 `paint-order: stroke fill` + 描边色 = 该格底色（季节色），把穿过的朱砂分隔线让到字下面——这是「候名清楚」的关键。
- 全部 72 个候名不落盘（单格弧长仅 ~19 单位，8 字长名根本放不下）；完整名称在盘心「物候」栏与底部状态行。

⚠️ **二十八宿用的是「风水罗盘宿度」**（合计 358 度，巽起逆行），与站内星盘用的《汉书·律历志》汉代赤道宿度（`src/data/rings/twentyEightConstellations.ts`，合计 365.25 度）是**两套不同体系，不可混用**。

⚠️ **六十四卦卦名的字序**：卦名前字为**上卦（外卦）**、后字为**下卦（内卦）**，如「水火既济」＝上坎下离、「地雷复」＝上坤下震。`value` 编码为 `下卦值 + 上卦值 × 8`（bit0 = 初爻）。写断言时勿按「前字为下卦」的直觉反推。

⚠️ `src/utils/yixiang/geometry.ts` 顶部的角度约定注释：SVG 0° = 正右、90° = 正下、180° = 正左、270° = 正上；因盘面是上南下北，**正上 = 南、正右 = 西**，别按现代地图习惯反推。

## 卦气七十二候盘 · 口径（改盘面前先读）

2026-12-12 起，本页由「本草三才 + 卦气」双盘改为**卦气单盘**，同日再把**五行盘**并到左侧（路由 `/compass/bencao-sancai` 不变）：左盘读「配属」（52% 宽，自带独立视口：滚轮缩放 / Alt·中键平移 / 双击回正），右盘读「时」（48% 宽，可缩放 / 平移），窄屏（≤860px）上下叠放。卦气盘面 800×800、R=380，由 View 以 `scale(1.06)`、画布 900×900 居中，盘面在 `src/components/bencao/GuaQiDial.vue`；五行盘在 `src/components/viz/WuxingCircle.vue`。

| 盘 | 由内向外 | 讲 |
|---|---|---|
| 五行盘（左） | 五行 / 五脏 → 人体（五腑 ｜ 五官 · 形体 · 其华 ｜ 五液 · 情志）→ 自然（五味 · 五色 ｜ 五方 · 五季 ｜ 五音 · 五化），块间留白 | 配属 · 生克 |
| 卦气盘（右） | 月建（正月建寅，刻度外一圈）→ 365 日刻度 → 六十甲子 → 十二消息卦（六爻）→ 七十二候（候应径向字）→ 二十四节气（外圈十二节 / 内圈十二中气交替）→ 中心当令 | 时 |

- **五行盘**：五格与内圈五行同角度对齐，实线顺时针相生、虚线五角弦相克；配属数据 `src/data/wuxing.ts`、配色 `src/utils/wuxing.ts` 的 `WUXING_COLORS`，自检 `src/components/viz/__tests__/WuxingCircle.spec.ts`。`/concepts/wuxing` 原「配属总表」已并入盘面，不要再单列表格。

- **外盘面**：365 道发丝刻度按真实节气日期落位（不是等分格），日 / 五日 / 节气三级；与回归年盘 `DayScaleRing` 同一手法。刻度之外再挂**月建名**（正月建寅：寅=正月…丑=十二月），与消息卦同格，当月高亮；缩略盘外缘相应放到 R≈394。
- **方位**：罗盘古式上南下北，正下恒为子中=冬至。节气环、消息卦、甲子**同轴按格心**锚定（复卦居冬至、甲子位冬至，京房「冬至日甲子」）；月建分界落在**节气点**上 —— 寅月严格起于立春、居中于雨水。锚点唯一实现在 `src/utils/bencao/rings.ts`，自检 `src/utils/bencao/__tests__/rings.spec.ts`（含「正月起于立春」断言）。
- **四圈对位**（硬约束）：月建起于节气点（寅月起于立春、居中于雨水）；一月建 = 五个甲子；一节气 = 三候。
- **节气环两圈交替**：外圈十二「节」、内圈十二「中气」，各格 30°、横排字落格心；中气格界即月建线。分格线单独画（`termDividers`）并朝另一圈内收 3 单位，节气环字号固定 11.5 不随 `compact` 放量 —— 横排两字在盘左右两侧沿半径外扩，整格描边或放大字号都会压到邻圈的字。
- **已撤**：本草三才盘（八卦 / 天地带 / 盘心）与寻药 / 八维面板已撤除；`BencaoDial.vue` 等组件保留但不再挂载。八维只作为 `/bencao/` 的读法文档存在，不要再接回盘面。
- **待补**：文档维度在底本中无据即留空并显示「待补」，不用默认值、不用假数据、不用相邻值顶替。
- **底本与重跑**：`src/data/bencao/*.json` 由 `scripts/parse-qiwei.mjs` + `scripts/parse-appearance.mjs` 生成。「对位原理」是目录药目页码 P 与正文 `---{page N}---` 的恒定偏移 N = P + 32 —— 结构级对齐，不做字符近似。
- **缩略盘**：`GuaQiHouThumb.vue`（`kind: 'guaqi'`），由总览页传入分钟级时间现算 `TimeSnapshot`；`thumbSpecs.ts` 与全屏盘同构，改盘面要同步改，`thumbSpecs.spec.ts` 有环数 / 半径断言兜底。

## 气味时三盘 · 口径（改盘面前先读）

`/compass/qiwei-shi` 是**选择页**，不绑 URL 时间、不起秒级时钟、不用 `#sidebar-view-tools`（只在侧栏顶部插槽注入本草搜索与目录，见下）：左栏上气盘、下味盘（盘面居中独占卡片，不再带右侧「标题 / 说明 / 已选 / 清空」文字栏），右栏时盘 + 添加任意时间 + 已选列表（时盘标题 / 说明行已删，直接从盘面开始，仅保留 `aria-label`）；三盘（`main`）之后是色形质地横向区块与底部本草内容；≤900px 上二下一（气/味两盘并排、时盘在下）。桌面 `main` 居中限宽 1200px、列 `39fr / 61fr`、gap 12px，左列两盘 gap 8px、卡片去多余纵向 padding，控件间距 tighten，1440 左列与时盘视觉留白 24–40px（盘面不缩小不裁切）。组件在 `src/components/bencao/{Qi,Wei,Shi}Dial.vue`，纯逻辑在 `src/utils/bencao/qiweiShi.ts`，页面自检 `src/views/__tests__/QiWeiShiView.spec.ts`、逻辑自检 `src/utils/bencao/__tests__/qiweiShi.spec.ts`。

〔持久化 · 2026-12-16 起〕本页已是**本草性情编辑器**：顶栏选药（573 味药目，`editorApi.ts` 连京东云 API）→ 回填三盘 / 色形质地 / 图 / 文；顶栏「保存」全量 PUT 到 PostgreSQL（读公开、写凭口令，口令存 sessionStorage）。API 与部署详见任务文档 `design/qiwei-editor/plan.md`；线上 <http://117.72.75.250:5400>。

- **API 客户端**：`src/utils/bencao/editorApi.ts`（类型 + fetch 封装 + 口令 sessionStorage + 纯映射），自检 `src/utils/bencao/__tests__/editorApi.spec.ts`；连库流程自检 `src/views/__tests__/QiWeiShiEditor.spec.ts`（fetch stub）。
- **⚠️ change 双发**：药选择器用 `@change` 触发 `selectHerb`；`page.fill` + 手动 dispatch change 后，真实点击还会让浏览器失焦补发一次原生 change —— `selectHerb` 对同一 slug 必须幂等短路（已修，勿回退），否则刚点选的盘面状态会被服务器值冲掉。
- **HerbNote / HerbGallery 已受控**：文本 `v-model`、图组 props 进 props；`HerbGallery` 加 `editable`（上传 / 删除只 emit，由 View 落库）。药材图归各药所有：未选药时不展示图组，选中某药才显示该药在数据库里的图片（黄芪 5 张已入库挂黄耆名下）。
- **独立部署的 base**：构建时 `BENCAO_BASE=/ npm run build`（默认仍 `/O/` 给 GitHub Pages），产物 rsync 到 `jdy24:/opt/bencao/web/`，API 同域托管。
- **编辑器健壮性（QA 修复）**：换药清自动保存定时器；`selectGen` 丢弃过期选药响应；保存中修改记脏并在结束后补存；401 的图注/上传/删图挂起，输对口令后按序重放再全量 PUT；删/传图后图片 URL 加 `?v=` 破缓存；选药后自动收起侧栏；错误走可见 `.notice` / `.passcode-error`（不再只 sr-only）；图注允许清空（空时回退文件名）。自检 `src/views/__tests__/QiWeiShiEditorRegression.spec.ts` 与 `e2e/bencao-editor.spec.ts`。

- **气盘**：四气按四时四方落位（春温左、夏热上、秋凉右、冬寒下），盘心「平」可点选；**五格均可多选**（「平」可与四气同时选中），选中态只由盘面高亮（`is-on` / `aria-pressed` / 辉光）表达，再点取消；选中项按盘面位序（寒凉平温热）返回。旧右侧文字栏（标题 / 说明 / 已选 chips / 清空）已整体移除。筛选按并集；五格全选 = 不筛选（与全不选等效）。
- **味盘**：五味与五行盘同角度（酸木 198°、苦火 270°、甘土 342°、辛金 54°、咸水 126°），多选、不设上限；同样无右侧文字栏；**同一盘内全选 = 不筛选**（与全不选等效）。
- **色 / 形 / 质 / 地（八维补全）**：移出左列，作为三盘（`main`）之后、本草内容（`note-wrap`）之前的横向区块 `.dims-wrap > .card--dims`，与 1040 容器对齐（1px 紫边 + 12px 圆角 + 浅底）；内含 4 组 `.dim-group`（色 6 / 形 6 / 质 6 chips + 地输入框），桌面 `flex` 一行或放不下时自然换行，容器级 `dim-chip` 28px 高、圆角 14；`v-model` 与保存 payload（`se/xing/zhi/di`）不变。≤520px 边距 12px、chips 流式紧凑排布（约两行）且 320–430px 无横向溢出。
- **时盘**：不再渲染上方标题 / 说明行（无 `.card-head` / `#shi-title`，仅 `aria-label="时 · 二十四节气与月建"`），直接从盘面开始；容器无内边距，`.controls` 收紧（padding-top 6px、gap 8px），SVG 不缩小不裁切。外圈十二月建（正月建寅，节为月之始）、内圈二十四节气、最外 365 日刻度；冬至正下，月建格界 = 节气点。节气落位与刻度一律按 `getSolarTermPositions` / `getDayOfYear` 算**真实节气日期**（不用近似日期），环布局复用 `utils/bencao/rings.ts` 的锚点口径。
- **环年与跨年**：环年 = 焦点时间所在环年（冬至之前属上一环年），无焦点时取今日环年；跨年时间按回归月日落位（取落在该时间真实节气格里的那个同月同日），年份只用于算该日的真实节气与月建。
- **所选时间**：可点节气格 / 月建格，也可添加任意日期时刻、不限个数、可删除；所有已选时间在环上同时高亮（节气格 + 月建格 + 外缘编号针），焦点 = 最近一次点选 / 添加，点列表任意一条可切换焦点。
- **标签**：添加时间时可带一个标签（`tag`，常用预设 `TIME_TAG_PRESETS`：种 / 开花 / 结果 / 采摘，也可自由输入，`normalizeTag` 去空白、限 8 字）；列表 chip、盘心读数、针提示、**盘外编号针旁**都显示标签；盘外标签沿半径排（文字方向与轴心对齐，左侧半盘翻转 180° 保持正立可读；盘外最长 3 字，超长取前 2 字 + 省略号，完整标签在针提示与列表里）；同一时刻重复添加时，新标签覆盖旧标签。
- **顺时针高亮区间**：相邻两条（按列表顺序 ①→②、②→③……）在环上顺时针连一段半透明金弧并带尾箭头（`spanArcs` 纯函数；跨 0° 时 `to > 360`，同角度跳过，最后一条不绕回第一条）；弧段画在格之下、不遮文字。
- **药材图（页面内容顶部 · 大图轮播）**：选药后展示该药在 PostgreSQL 里的图片（`/api/herbs/:slug/images`，可上传/删图/改图注）；未选药不展示图组。`HerbGallery.vue` 在**顶栏 / 状态条之后、三盘之前**：内容居中限宽 `min(1040px, 100vw - 48px)`（≤520px 为 `100vw - 24px`），黑底不整宽描边。桌面 ≥900px 两列：左媒体框 + 右信息栏 232px（计数胶囊 `01/05`、图注 / 唯一输入框、2 列缩略图竖列 96×68 gap 8，最多 6 张可见 / 多余栏内滚动）；≤899px 上下布局，缩略图改底部横条（768 为 80×56，≤520 为 64×48 横滑）。媒体框高桌面 `clamp(260px,36vh,380px)`、≤899px `clamp(200px,32vh,280px)`、≤520px `min(62vw,250px)`，宽 = 高 × 原图比例、上限 720px；图片 onload 后按 `naturalWidth/Height` 写 `--hg-ar`（未加载 / jsdom 按 4:3 兜底），框随图比例、基本消除两侧死黑；仅媒体框保留 1px 紫边 + 12px 圆角。箭头 40px 圆钮叠框内左右 8px，计数胶囊 11px（桌面在信息栏顶、窄屏叠框左上），删除按钮 28px 热区（`pointer: coarse` 扩到 44px）；点大图开原有放大层（Teleport body，← → 切换、Esc / 遮罩关闭、打开时锁 body 滚动）。同组多图时约 4.5s 自动轮动；悬停舞台 / 焦点在舞台内、放大层打开、`prefers-reduced-motion: reduce` 时暂停，手动切图后重置计时，单张不轮动，卸载清理定时器。图注只显示一份（editable 时当前图输入框，单行截断 60 字、聚焦显下划线，清空即 emit `''`，空图注用文件名 / 占位兜底）；editable 时每张缩略图带删除按钮（`data-gallery-del="ii"`），删掉当前激活图后激活索引收敛到合法范围（删末尾取新末张，删空回 0）。仓库静态登记 `src/data/bencao/images.ts`（`HERB_IMAGE_GROUPS`，黄芪底本作「黄耆」）与 `docs/public/bencao/images/<拼音>/` 作为底图来源与单测数据（`src/data/bencao/__tests__/images.spec.ts` 校验文件存在 + slug 在药目里）；黄芪 5 张图已入库挂在 `黄耆` 名下（图注同 `images.ts`）。
- **本草内容框**：页面底部单独一块（已不再与药材图并排），`HerbNote.vue`；**受控组件**（`v-model`），文本由 View 持有、点顶栏「保存」写 PostgreSQL（读库回填；不再写 localStorage），有复制与二次确认清空。
- **侧栏搜索 + 药目目录（仅本页）**：`CompassSidebar.vue` 的 `.sidebar__scroll` 顶部常驻 `#sidebar-top-slot`（空时 `display:none`，其它罗盘页不受影响）；本页 `QiWeiShiView` 用 `<Teleport v-if="sidebarSlotReady" to="#sidebar-top-slot">` 注入 `HerbCatalogNav.vue`（`slotReady` 在 `onMounted` 检查目标存在，单测单独挂 View 时不渲染不告警）。组件只 emit `select(slug)` → `selectHerb`（幂等），当前 `slug` 高亮并自动展开所在部：
  - **搜索框**：573 味药名 / slug / 目录药目（含括注别名，如搜「黄芪」命中「黄耆」）/ 别名模糊包含匹配；排序＝药名精确 > 前缀 > 药名包含 > 目录药目 > 别名；结果最多渲染 60 条，点结果 emit 并清空搜索回到目录。
  - **药目目录**：按底本「部」分 34 组（573 味），标题 `卷之N · 部` 的卷号由 `TAXONOMY.juan` 反查（`herbs.json` 里 `juan` 个别条目不齐，不作准；同卷「上」在「下」前）；分组默认折叠可点开/收起。
  - 纯函数在 `src/utils/bencao/herbCatalog.ts`（`buildCatalogGroups` / `searchHerbs` / `juanOfBu`），自检 `src/utils/bencao/__tests__/herbCatalog.spec.ts`、`src/components/bencao/__tests__/HerbCatalogNav.spec.ts`、`src/views/__tests__/QiWeiShiSidebarNav.spec.ts`。

## PR & commit conventions

- 默认分支：`main`；从 `main` 切功能分支，**禁止**直接 push 到 `main`
- 提交信息：Conventional Commits（`feat:` / `fix:` / `docs:` / `refactor:` / `chore:` / `test:` / `build:`），中文一句话 subject 即可
- 每个罗盘 / 概念 / 工具函数变更独立一个 commit，便于回溯
- 推送后通过 GitHub PR 合入；CI 检查（lint + typecheck + test）全绿方可 review
- 部署：合入 `main` 后由 `.github/workflows/deploy.yml` 自动发布

### 远端与部署（2026-10-30 起）

| remote | 指向 | 用途 |
|---|---|---|
| `origin` | `github.com/erikgqp8645/O`（**本仓自有仓库，可写**） | 推送、开 PR、合入 |
| `upstream` | `github.com/andaoai/O`（**只读参照**） | 拉取对照，**不推送** |

- 公网站点：**<https://erikgqp8645.github.io/O/>**（由 `origin` 的 `main` 推送触发 `deploy.yml` 发布）
- ⚠️ **URL 不带尾斜杠**：VitePress `cleanUrls` + GitHub Pages 的既有行为 —— `/compass/yixiang-luopan` ✅，`/compass/yixiang-luopan/` ❌ 404（上游站点同样如此，非本仓引入）
- ⚠️ `deploy.yml` 的部署步骤带 `if: github.ref == 'refs/heads/main'` —— **PR 触发的运行不会发布**，只有合入 main 后的 push 才发布
- ⚠️ **`gh` 命令必须显式 `--repo erikgqp8645/O`**：本仓有 `upstream`（andaoai/O）只读远端，`gh` 会把它当成默认仓库，导致 `gh pr create` 报「Head sha can't be blank / No commits between main and …」（分支其实在 fork 上、push 正常）
- fork 首次创建后，GitHub 需一次真实 push 才会索引并注册 `deploy.yml`（此前 workflow 列表为空、push 不生成 run）；`deploy.yml` 已加 `workflow_dispatch`，可手动重发

## Security

- 仓库 License：`CC-BY-NC-4.0`（README 顶部已声明）；不得引入与该协议冲突的依赖
- 严禁提交任何隐私数据（设备 ID、个人经纬度历史等）；`.env*` 一律 `.gitignore`
- 第三方数据源（Stellarium / SIMBAD 抓取）走 `scripts/` 中转，原始产物不入 git；提交前确认 `scripts/stellarium-data/` 未被追踪
- 部署密钥仅放在 GitHub Actions Secrets；本地 `gh-pages` 部署需自备 `GITHUB_TOKEN` 环境变量
