2026-12-16 建议整行点击与详情返回来源（已正式部署）：

- 用户当前正式浏览器实际仍运行index-WnvkrtcI.js，旧评论行class为空、cursor:auto且正文无链接；整页刷新后加载index-DgmfcZii.js，行具有comment-navigation/pointer。实际点击seed-commenter-bundle-06所在旧评论行的商家单元格空白，进入/feedback/seed-20261126-bundle并加载“希望新增组合销售功能”详情；该新版脚本没有对应控制台错误。没有创建、编辑或删除生产评论。
- 按用户新增要求，为需求与建议桌面表格整行增加点击进入详情，复用评论行的点击保护；手机沿用已可整卡点击的链接，保留现有页面外观。新增feedback-navigation复用cursor:pointer，未修改焦点规则。
- 原返回错误源于详情页返回链接固定指向/feedback。现在评论正文、整行、所属建议三种入口统一携带from=comments与原列表query字符串；详情显示“返回评论管理”，回到/feedback-comments。来自建议列表或无来源直接进入则显示“返回需求与建议”。搜索、商家、日期、状态、排序、offset等原URL条件保留；详情整页刷新后仍能返回来源。目标路由只从两个固定本地路径选择，返回参数只作为query使用。
- 未修改原有已读业务：只有详情成功加载才显式确认已读；新增返回来源参数不会创建额外API或影响删除。共用行导航保留链接、按钮、键盘链接访问、修饰键和文本选择的既有保护。
- 先复现桌面建议空白不跳转及两种设备缺少“返回评论管理”，再验证修正。前端26/26、后台55/55及生产构建通过；新覆盖桌面/手机建议空白跳转与原筛选返回，以及评论三种入口、详情刷新、返回原评论筛选。修正手机循环用例应等待可见手机卡片而非隐藏桌面表格的等待条件。
- 本地Chrome/Playwright+Vite夹具1440×1000、390×844；参考和截图/tmp/feedback-return-qa/suggestion-row-reference-1440.png、suggestion-row-reference-390.png、suggestion-detail-1440.png、suggestion-detail-390.png、comment-return-1440.png、comment-return-390.png。布局保持一致，新增来源对应返回文案。本地验收后已发布，并追加真实用户Chrome正式环境验证，见本批发布回执。
- 本批修改web/src/feedback.tsx、web/src/styles.css、web/test/feedback-unread.browser.test.mjs及本记录，无新增/删除源文件，商家仓库与数据库未改。用户批准后功能提交61fb5e8已推送origin/codex/feedback-unread；正式后台Worker版本ae9de9ac-9a4b-4fd5-876c-e3ea8f0903a2，保留线上变量、Secret及服务绑定。
- 发布回执：正式域名首页、/feedback、/feedback-comments均返回200，新JS index-ckJbtOjl.js及CSS index-BjiPU0ZG.css的SHA-256与本地受测构建一致。已整页刷新用户当前Chrome标签页载入新版：商家筛选seed-commenter-bundle-06 → 点击旧评论行空白 → 希望新增组合销售功能详情 → 整页刷新详情 → 返回评论管理，确认仍回到/feedback-comments?store=seed-commenter-bundle-06；建议列表点击“希望支持满件赠品活动”所在行的空白进入详情，返回需求与建议成功。随后恢复原始无筛选的评论管理页面，未创建、删除或修改评论内容。
- 浏览器记录两条现有通知请求取消产生的AbortError，堆栈位于通知hook的AbortController调用；该hook已有catch保留状态。实测详情和返回交互正常，无错误遮罩；本批没有扩展修改通知轮询逻辑。

2026-12-16 评论整行空白区域点击修正（已正式部署）：

- 用户明确无法点击的是评论所在整行的空白区域。根因：9430fb0只给评论正文加链接，表格行/手机卡片没有点击处理，原测试也只点击文字；并非已证明的缓存问题。
- 评论管理的桌面整行与手机卡片增加点击跳转，目标仍是所属建议详情，成功加载后沿用现有已读确认。保留正文、所属建议的原生链接及键盘访问；忽略按钮/链接等控件、修饰键点击、已取消事件和文本选择，避免删除时误跳转或妨碍复制文本。
- 仅新增comment-navigation的cursor:pointer，不新增或修改焦点伪类，不改版式。删除按钮独立执行，未修改商家Worker、数据库、授权或订阅。
- 新增两个真实Chrome浏览器回归：1440px表格单元格的空白内边距、390px卡片空白均先复现不跳转，再验证进入详情和清除未读；返回列表确认删除操作成功后仍留在评论管理页面。前端22/22、后台55/55及生产构建通过。
- 本地Vite受控夹具页面；Browser插件browser技能未提供，按既有frontend-testing-debugging流程使用Playwright。参考和结果截图/tmp/comment-row-qa/comment-row-reference-1440.png、comment-row-reference-390.png、comment-row-1440.png、comment-row-390.png；布局保持一致，页面无运行错误和横向溢出。未操作真实评论。
- 本批修改web/src/feedback.tsx、web/src/styles.css、web/test/feedback-unread.browser.test.mjs及本记录，无新增/删除源文件。用户批准后修复提交43657cb已推送origin/codex/feedback-unread并部署正式后台，Worker版本a9e9a9c9-973c-4e18-9161-9b2d8c01104d。正式域名首页和/feedback-comments均返回200，新JS index-DgmfcZii.js及CSS index-Ajrm-n06.css的SHA-256与本地受测发布包一致。保留线上变量、Secret和服务绑定，商家Worker及数据库未变更。整行空白点击与删除隔离由本地真实Chrome回归验证，未操作生产评论。现有浏览器标签页需整页刷新以载入新脚本。

2026-12-16 单条评论文字直接跳转（已正式部署）：

- 评论管理桌面表格与手机卡片的评论正文改为React Router链接，目标为所属建议详情，复用现有table-link外观、悬停下划线与浏览器链接语义；删除按钮继续独立，未修改CSS或焦点伪类。
- 仍沿用现有已读规则：成功加载详情后，清除本次加载到的需求及新增评论；不是在点击评论时直接修改已读状态。失败重试和并发新增逻辑不变。
- 更新既有浏览器回归，先确认桌面/手机正文无链接，再验证正文href、实际点击进入对应详情、手机预览后两个菜单恢复。修正用例切换页面后需等待评论内容加载的等待条件，避免拿上一页面的旧表格断言。
- 前端20/20、后台55/55及生产构建通过。使用现有Chrome/Playwright、本地Vite受控夹具，1440×1000和390×844。未提供Browser插件browser技能，按frontend-testing-debugging回退Playwright。页面非空、无Vite遮罩、无页面运行异常，实际跳转与已读结果通过。
- 参考与结果截图位于/tmp/comment-direct-link-qa/：comment-link-reference-1440.png、comment-link-reference-390.png、comment-link-1440.png、comment-link-390.png。相较参考，仅评论文字增加链接语义，保留页面布局。
- 仅修改web/src/feedback.tsx、web/test/feedback-unread.browser.test.mjs及本记录，无新增/删除源文件；未修改商家应用仓库或数据库。用户授权后代码提交9430fb0已推送origin/codex/feedback-unread，并部署正式后台，Worker版本f6769bd9-f4ce-4281-8f5d-4d07987a4b94。保留线上变量、Secret及现有绑定。正式域名首页和/feedback-comments均返回200，入口JS/CSS哈希与本次构建一致，确认提供新JS index-EOOF8fYX.js。点击及已读交互由本地真实浏览器回归覆盖，未创建生产测试评论。

2026-12-16 需求与建议、评论管理新增状态（已正式部署）：

- 两个菜单分别显示新增数量并变红；桌面表格、手机记录卡片显示“新增”。成功预览详情后才提交已读请求，持久化成功后清除已加载记录的标记并刷新菜单。列表浏览不清除，全部读完菜单恢复；预览期间新收到的评论仍新增。
- 商家 D1 保存唯一 Owner 的已读状态，新增 0026 迁移及索引计数。后台新增 Owner 认证的通知查询、带 CSRF 和审计的已读请求，复用内部 HMAC 服务绑定及字段白名单投影；不返回私有已读时间。菜单在页面可见时每30秒、路由切换及恢复焦点刷新，过期响应不覆盖新结果。失败保留状态并支持重试。
- 沿用原 UI 和红色 Design Token；补齐评论管理原本在手机断点隐藏表格后缺少的记录卡片，无焦点伪类改动。无商家 App 前端、app-block、Discount Function、订阅或授权逻辑变更。
- Worker 55/55、前端20/20（本功能4项Chrome交互）、Worker类型检查和前端生产构建通过。商家 Worker 全量527/527及类型检查通过。桌面1440×1000、手机390×844，验证非空、无框架遮罩、无页面运行异常、新增/已读/失败重试交互。现有Browser插件的browser技能未提供，使用项目Playwright/Chrome和Vite受控接口夹具，未操作生产数据。
- 参考 `/tmp/feedback-unread-qa/feedback-reference-1440.png`；结果 `feedback-new-1440.png`、`comments-new-1440.png`、`comments-records-390.png`、`comments-new-mobile-390.png`、`feedback-preview-read-390.png`、`feedback-read-retry-1440.png`。视觉对比保留布局，仅新增计数/标签与手机评论卡片。
- 用户批准后已推送并部署：代码8c11267已推送origin/codex/feedback-unread，后台Worker版本fe96c458-681d-4c87-b19a-9e86c6896374；商家代码31e6c5c与Worker版本d4614419-e56d-4559-af7b-9903789868f4。先执行正式0026迁移，再部署商家和后台；现有16条需求、49条评论初始化已读，两个索引已确认。线上HTML/入口JS/CSS为200且哈希与发布包一致，未授权计数请求返回JSON401；保留线上变量及Secret。真实生产新增内容完整已读交互未创建数据验证，由本地浏览器测试覆盖。

# Developer Admin Console 进度

更新日期：2026-12-07。

2026-12-07 Stores活动数量列（验收完成，已获推送部署授权）：

- 在“店铺 ID”右侧增加“活动数量”，桌面表头及手机排序选择均支持按数量升／降序；手机记录同时显示数量。统计该店铺在本应用中仍保留的全部活动，含草稿、生效、已失效，删除后不再计数。无活动显示0；旧接口未提供此字段时显示短横线，不能把未知当0。
- 商家Worker一次按shop_handle聚合活动表并关联店铺列表，在分页前排序，不逐店请求活动或SHOPLINE。后台白名单投影校验campaignCount为非负安全整数，兼容缺失字段，拒绝负数／小数／字符串／null等异常来源。
- 先红后绿验证新字段、零值、2与10数字排序、全部状态、分页和删除后计数；16项前端测试、53项后台Worker测试、42项生产商家Worker相关回归及类型检查／后台构建通过。已实际查看 `/tmp/qb-admin-store-count-20261207/stores-sorted-1440-top.png` 与 `stores-sorted-390-top.png`，均为本地夹具，不是线上验收。
- 按用户要求将上一批商家端排序及本批计数合并到测试分支codex/gifts-bundles-test，保留赠品规范化、offer-index仓储工厂、专用Function／域名／数据库配置和用户CSS；同一测试源码在临时英文路径通过88项回归，详情见测试目录docs/audits/2026-12-07-admin-list-sync.md。用户已明确授权本轮推送并部署；先前未跟踪的3份活动／反馈文档不在本批范围。生产95项相关回归、后台53项与前端16项重新通过，测试分支同源码临时副本88项重新通过；测试Worker前端资源从已提交源码构建，不带入用户未提交CSS。实际提交与版本以发布回执为准。

2026-12-07 Stores／活动与排障列排序（本地验收完成，已获推送部署授权）：

- Stores的9个数据列和“活动与排障”的8个数据列增加上下箭头，点击列名切换升／降序并以aria-sort公告当前方向；“查看”作为操作列保留详情链接。Stores列名“稳定 ID”改为“店铺 ID”。手机端记录视图增加同一字段／方向的排序选择。
- 复用共享排序字段契约和表头组件；排序写入URL，保留搜索、状态和商家筛选，并重置分页。活动与排障增加每页25条的完整分页，避免原固定前100条截断。既有店铺详情活动列表随本批发布。
- 管理后台校验排序白名单，经HMAC代理给商家Worker，后者在SQL分页前排序。店铺按handle字母顺序，长店铺ID保持精度，档位／版本按数值，时间按先后，空值均置后；订阅排序沿用现有摘要时间口径。源码不增加或修改焦点伪类、SHOPLINE写入或数据库迁移。
- 16项前端测试（7项真实浏览器交互夹具＋9项展示回归）、52项管理后台Worker回归、商家Worker相关94项回归及两侧TypeScript检查通过。已实际查看1440px两页表头／方向截图，390px验证排序选择、方向切换与无整页横向溢出；截图位于 `/tmp/qb-admin-store-20261207/stores-sorted-1440.png`、`stores-sorted-390.png`、`campaigns-sorted-1440.png`、`campaigns-sorted-390.png`，均为测试数据。
- 用户已在本轮明确授权推送并部署。本批仅提交店铺详情列表及本次排序相关源码、测试与进度；先前未跟踪的3份活动／反馈文档不提交。商家Worker需同步发布内部排序支持，实际提交与版本以发布回执为准。建议管理后台提交 `feat(admin): list store campaigns and sort data tables`，商家应用提交 `feat(admin): sort store and campaign queries before pagination`。

2026-12-07 店铺详情内嵌活动列表（本地完成，待推送部署）：

- 按用户确认的页面方案，将店铺详情的“查看该商家的活动”跳转按钮替换为该店铺活动列表，复用现有Owner只读 `/admin-api/v1/campaigns?storeId=…&limit=25&offset=…`，不传状态筛选。展示活动总数、名称／ID、状态（含启动待确认）、适用范围、档位数、开始时间、结束时间、最近更新及带当前storeId的详情链接。只读取应用现有活动记录，不修改商家活动或SHOPLINE折扣。
- 每页25条，前后翻页及末页判断使用服务端total；分页单独保存为URL的campaignOffset，保留返回商家列表的原搜索参数。刷新后活动减少、当前页越界时自动回到最后一个有效页。每个店铺／页码独立挂载请求状态，迟到响应不覆盖新店铺活动；活动加载、刷新、错误重试独立于店铺身份和订阅信息。
- 保持现有中性表格／状态标签样式；移动端改为带字段名的记录列表。修正原移动端section-heading规则会隐藏新活动计数的问题，仅增加店铺活动区域的局部规则，未新增或修改焦点伪类。
- 新增 `web/test/store-campaigns.browser.test.mjs` 和 `npm run test:web`；浏览器回归先确认旧页面因缺少列表失败，再验证全部状态、27条记录分页、详情链接、错误后局部重试／空列表、跨店迟到响应丢弃、刷新后页码越界恢复及返回筛选保留。前端测试14/14通过（5项浏览器交互＋9项既有展示测试）；既有活动管理API回归9/9通过；TypeScript检查和前端生产构建通过。
- Browser插件及其browser技能未提供，使用项目已有Playwright＋本地Chrome与Vite夹具服务验证1440×1000、390×844；首屏非空、无Vite错误遮罩、无非预期控制台错误，移动端无整页横向溢出。503是测试主动模拟的局部失败。参考与修改后截图保存在 `/tmp/qb-admin-store-20261207/`：`store-detail-reference-1440.png`、`store-detail-list-1440.png`、`store-detail-last-page-1440.png`、`store-detail-list-390.png`、`store-detail-last-page-390.png`、`store-detail-error-1440.png`；已实际查看参考图及两端末页截图。截图和接口响应均为测试数据，不是目标生产店铺实测。
- 本批仅开发者后台仓库：`web/src/pages.tsx`、`web/src/campaigns.tsx`、`web/src/styles.css`、`web/test/store-campaigns.browser.test.mjs`、`package.json`及本进度文件，无删除。保留并排除先前未跟踪的3份活动／反馈计划文档；商家应用仓库原有赠品设计改动未动。未提交、推送、部署、执行数据库迁移或调用真实SHOPLINE写接口。建议提交 `feat(admin): show paginated campaigns on store detail pages`；目标线上店铺验收待用户授权发布后执行。

2026-11-13 活动详情返回与市场金额排查（本地实现，待推送部署）：活动详情的“返回活动列表”不再携带当前商家 `storeId`，返回全量活动列表；共享回归测试覆盖该路由。指定市场金额继续只在展示层按币种精度格式化，已有回归覆盖 USD `250 -> 2.50`、CNY `8000 -> 80.00` 与 JPY `800 -> 800`；不改商家端、活动配置、保存值或折扣计算。开发者后台 Worker 全量测试 33/33、Worker TypeScript 检查和前端生产构建通过；构建环境 Node `20.17.0` 低于 Vite 建议版本但本次构建退出码为 0。

2026-11-13 折扣详情中文展示（本地实现，待推送部署）：活动详情表格现在优先显示商家 Worker 返回的 `discountTypeDisplay`、`discountValueDisplay`，并兼容尚未返回展示字段的旧响应。六种折扣类型显示为原价、百分比折扣、每件固定减免、每件固定价格、整单固定减免和整单固定价格；百分比基点 `1000` 显示为 `10%`、`1234` 显示为 `12.34%`，四种固定类型保持原始整数，例如 `200` 显示为 `200`。共享展示函数回归测试 5/5、管理后台 Worker 33/33、Worker TypeScript 检查和前端生产构建通过；尚未部署，生产页面视觉验收待部署后执行。

2026-11-13 折扣详情名称、叠加与指定市场金额（本地实现，待推送部署）：详情新增“折扣信息”只读区，显示活动名称、购物车/结账折扣名称，以及订单、商品、运费折扣是否可叠加；折扣档位表格新增“指定市场金额”列，仅显示 `specified_amount` 市场的市场名称、市场 ID 与原始配置金额，例如 `USD 250`。活动列表不读取新增字段。共享展示回归测试 6/6、管理后台 Worker 全量 33/33、Worker TypeScript 检查和前端生产构建均通过；构建环境 Node `20.17.0` 低于 Vite 建议版本但本次构建退出码为 0。实际生产页面验证仍待部署后执行。

2026-11-13 指定市场金额币种精度展示（本地实现，待推送部署）：活动详情不再直接显示内部 `amountMinor`。指定市场金额按该市场币种标准精度格式化：CNY/USD 的 `8000` 显示为 `80.00`，JPY 的 `800` 显示为 `800`；保存值、商家端输入、活动发布和折扣计算均未改变。共享展示回归测试覆盖 USD、CNY、JPY，管理后台 Worker 全量测试、类型检查和生产构建通过；实际生产页面验证待部署后执行。

2026-11-12 首页与活动读取修复：概览页直接读取并展示最多十家已安装商家，包含 handle、安装状态、订阅状态、套餐、到期/宽限时间和最近同步时间；概览指标与商家列表分别加载、报错和刷新。商家 Worker 的店铺内部读取接口只返回订阅状态、套餐和时间字段的白名单摘要，不返回订阅 ID、自动续费标识或会话数据。全局活动列表不再透传指定市场金额的内部对象结构，避免管理后台安全投影拒绝带市场覆盖的活动并返回 503；指定市场详情仍只经详情接口提供。`.overview-section` 的 `max-width: 780px` 已移除。应用 Worker 287 项测试、管理后台 Worker 33 项测试及生产构建已通过；本地 Playwright 已检查 1440px 与 390px 概览布局，后者无横向溢出。

2026-11-03 活动运营与混合诊断增量：商家 Worker 新增应用级 `X-Trace-Id`、30 天 D1 诊断事件和 Owner 内部活动读取/紧急暂停接口；管理后台只经 `MERCHANT_APP` Service Binding 提供活动列表、活动详情、紧急暂停确认和诊断查询。暂停必须携带活动版本，过期版本不会调用 SHOPLINE；SHOPLINE 删除结果不确定时保留活动状态并返回待确认。活动和诊断响应只投影白名单字段，不返回会话或 token。管理后台本地 Playwright 验收已覆盖桌面活动列表、暂停确认框、Trace ID 查询与移动活动列表，未使用真实商家数据。当前 Cloudflare 账户尚未启用 R2（API 返回 `10042`），所以 7 天原始 Worker Logpush 尚未配置；D1 30 天业务诊断正常可用。`scripts/verify-diagnostics-resources.mjs` 只读检查 R2、生命周期和 Logpush 状态。

2026-11-02 Cloudflare 原生迁移：管理后台运行于 Cloudflare Worker，使用独立 Admin D1 数据模型与 `MERCHANT_APP` Service Binding。它只保留一个固定 Owner 账户，不提供 MFA、邀请、多管理员或角色导航。认证使用 PBKDF2 密码记录、HttpOnly 会话、CSRF、共享 D1 登录限流和审计；新建与重置密码写入适配 Workers Free CPU 限额的 `v2/25000`，仍可识别旧 `v1/600000` 记录。商家只读数据经 HMAC 签名和字段白名单投影获得，管理后台不绑定商家 App D1。

| 项目 | 状态 |
| --- | --- |
| 当前阶段 | Admin D1、唯一 Owner、共享 Secret、Service Binding、Workers.dev 与自定义域名已完成；免费套餐下的远程登录接口冒烟验证已通过 |
| 已完成 | 单 Owner 认证、会话、CSRF、登录限流、审计、HMAC Service Binding、字段投影、SPA 回退、离线 Owner SQL 生成、Admin D1 迁移、Owner 初始化与 Worker 部署、免费套餐兼容密码重置 |
| 验证 | Worker 测试、密码 SQL 脚本、类型检查和前端生产构建通过；远程 D1 迁移与 Worker 部署成功；`https://admin.vswwy.cn` 的 Owner 登录接口返回 HTTP 200。浏览器 UI E2E 未执行 |
| 阻塞事项 | 订阅、建议审核及真实活动/折扣契约尚未接入 |
| 下一步 | 执行浏览器 UI E2E，再进行真实店铺联调 |

2026-10-14 对接增量：按 SHOPLINE 文档将店铺信息 REST 查询切换到 `v20260601`；卸载按 Webhook 的 `store_id` 和事件发生时间处理，并增加迟到事件回归测试。商家活动仓库已有草稿持久化，但商家页面仍用原型数据，因此后台 Bundles 继续明确显示未接入。逐项证据见 `DEVELOPER_ADMIN_ACCEPTANCE_REPORT.md`。`docs/qa/` 截图只包含测试夹具，不是实际商家数据。

2026-10-15 管理后台代码审查与优化重点、剩余依赖及验收口径见 `DEVELOPER_ADMIN_IMPROVEMENT_AUDIT.md`。
