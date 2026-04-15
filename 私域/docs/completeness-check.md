# 整体功能完整性检查（2026-03-01）

## 当前结论
- 已具备可演示的端到端网站：搜索聚合、商品导入、广告管理、投放模拟、曝光点击追踪均可运行。
- 在未配置 `DATABASE_URL` 的情况下，系统自动运行在样例模式；导入接口会提示需配置数据库。
- 管理接口已接入 RBAC + 商家范围隔离（`MERCHANT_SCOPE_ID` / `MERCHANT_SCOPE_NAME`），但生产化仍有缺口（见“待补齐项”）。

## 已完成功能（可用）
- 商品聚合搜索：
  - `GET /api/search` 支持关键词、排序、多来源报价聚合。
  - 首页可展示来源站点数、价格区间、跳转链接与数据源状态。
  - 首页已接入 Sponsored 搜索广告位，按查询词实时请求广告并自动上报曝光/点击。
- 商品导入后台：
  - `/admin.html` 支持 JSON 导入、结果回显、认证令牌配置。
  - `POST /api/import/products`（需管理角色）。
- 采集后台（/sources.html）：
  - 可配置站点连接器（域名、Feed/页面/Sitemap 地址、拉取间隔、鉴权请求头、采集参数）。
  - 支持“网站 URL 自动探测”，输入站点地址后自动推荐采集类型与地址并可回填到创建表单。
  - 支持“探测并创建”一键接入：可按策略跳过重复域名，并可选择创建后立即同步。
  - 支持“按网址批量探测并创建”：输入多个首页 URL 可自动完成冷启动批量接入。
  - 批量探测创建支持异步任务模式（提交任务 + 轮询状态），降低长请求超时风险。
  - 批量探测任务支持“仅重试失败项”，便于快速修复网络波动或单站异常。
  - 批量探测支持 txt/csv 文件导入 URL 清单，并可导出失败项 CSV 供复盘或二次处理。
  - 批量探测支持按失败错误码筛选并重试，便于针对性处理超时/限流类问题。
  - 批量探测支持“一键仅重试网络类错误”，并在界面显示失败码说明，便于运营同学快速判断。
  - 公共埋点限流支持 DB 共享计数（多实例可生效），并保留内存限流兜底。
  - 前台搜索页与广告后台关键渲染点已增加 HTML 转义，降低 XSS 注入风险。
  - 支持 `json_feed`、`html_listing`、`jsonld_page`、`sitemap_jsonld` 四种采集类型，覆盖有 API 与无 API 的自建站场景。
  - 支持连接器地址预验证（不入库预览解析结果），降低接入失败率。
  - 对无 API 的商品列表页新增 `html_listing` 解析，可直接从页面抓取标题/价格/库存/商品链接。
  - 支持批量初始化接入：JSON/CSV 一次性导入站点，批量预检后再一键批量创建连接器。
  - 采集地址仅允许 `http/https`；支持私网访问开关与 host allowlist（用于生产环境收敛 SSRF 风险）。
  - 支持单连接器同步、全量同步、到期同步，支持暂停/恢复与删除连接器。
  - 支持同步“到期连接器”（按 `pull_interval_minutes`），并提供后台自动轮询 worker。
  - worker 支持失败冷却时间，避免异常连接器高频重试。
  - 提供本地示例 Feed：`/feeds/demo-shop-a.json`。
- 广告管理后台（/ads.html）：
  - 广告计划：创建、列表、启动/暂停。
  - 广告位：创建、列表。
  - 广告位定向：slot-campaign 绑定创建与列表。
  - 广告素材：创建、列表、审核流转（pending/approved/rejected）。
  - 趋势报表：近 7/14/30 天曝光、点击、消耗、CTR 可视化。
  - 投放模拟：调用 `/internal/ad/serve`，并可触发曝光/点击追踪。
  - 公共曝光/点击埋点支持基础防刷：事件去重（request_id + 关键维度）与公共接口限流（按 IP + 路由窗口计数）。
  - 公共点击埋点会校验关联曝光一致性（request/slot/campaign/creative），不一致点击会标记为无效并不计费。
  - 点击风控增加同 IP 哈希窗口阈值，超阈值点击自动标记无效并不计费。
- 鉴权与角色：
  - `GET /api/auth/whoami` 可查看当前认证状态与角色。
  - `whoami` 不返回 token 明文，仅返回配置计数，避免敏感信息泄露。
  - 管理与内部接口已按角色限制访问。
  - merchant 角色被限制在自己的广告数据范围（campaign/creative/slot-target）。
  - 支持 `MERCHANT_TOKENS_JSON` 多商家 token 映射，便于多租户接入。
  - `POST /api/ad/slots` 为 operator-only。
  - 前端控制台已按角色动态隐藏/禁用无权限操作，减少误操作与 403 噪音。
  - 广告后台增加角色能力看板，当前 token 可执行能力可视化展示。
- 数据库迁移：
  - `0001_init.sql`（商品聚合核心）
  - `0002_ads.sql`（广告计划与统计）
  - `0003_ads_creatives.sql`（广告素材）
  - `0004_ad_slot_targets.sql`（广告位定向）
  - `0005_ad_delivery_events.sql`（曝光/点击事件）
  - `0006_ingestion_sources.sql`（采集连接器配置）
  - `0007_ingestion_source_options.sql`（采集参数配置）
  - `0008_ad_event_idempotency.sql`（曝光/点击事件幂等）
  - `0009_public_rate_limit_counters.sql`（公共接口共享限流计数）
  - `0010_source_batch_jobs.sql`（异步批量任务持久化）

## 本轮 Smoke Check 结果
- 方式：
  - 新增 `scripts/smoke.sh`，可一键回归核心链路。
- 页面：
  - 通过脚本 API 回归（当前环境不支持本地端口监听页面直连），接口层验证通过。
- API：
  - `GET /health`：通过
  - `POST /api/source/connectors/validate`（json_feed/jsonld_page/sitemap_jsonld）：通过
  - `POST /api/source/connectors/discover`：通过（能返回推荐采集器）
  - `POST /api/source/connectors/{id}/status/{active|paused}`：通过（无 DB 场景返回预期 `DATABASE_NOT_CONFIGURED`）
  - `DELETE /api/source/connectors/{id}`：通过（无 DB 场景返回预期 `DATABASE_NOT_CONFIGURED`）
  - `GET /api/ad/public/serve`（无需 token）：通过
  - `POST /api/ad/public/track/impression`（无需 token）：通过
  - `POST /api/ad/public/track/click`（无需 token）：通过
  - `GET /api/ad/overview`（无 token）：返回 `AUTH_REQUIRED`
  - `GET /api/ad/campaigns`（merchant token）：仅返回商家作用域数据
  - `POST /api/ad/campaigns`（merchant 越权写入）：返回 `PERMISSION_DENIED`
  - `POST /api/ad/campaigns`（merchant 合法写入）：通过
  - `POST /api/ad/slots`（merchant）：返回 `AUTH_FORBIDDEN`
  - `POST /api/ad/slots`（operator）：通过
  - `POST /api/ad/creatives`（merchant 跨商家计划）：返回 `PERMISSION_DENIED`
  - `POST /api/ad/creatives`（merchant 自有计划）：通过
  - `POST /internal/ad/serve`（merchant）：返回 `AUTH_FORBIDDEN`
  - `POST /internal/ad/serve`（internal）：通过
  - `GET /api/ad/overview`：通过
  - `GET /api/ad/trends`：通过（支持 merchant scope）

## 待补齐项（生产前建议）
- 真正登录体系：
  - 当前为 token-based 角色认证，尚未接入用户体系（账号、会话、密码策略、MFA）。
- 商家身份映射自动化：
  - 当前 merchant 作用域来自环境变量，尚未绑定真实用户-商家关系（需登录态 + 数据库映射）。
- 财务与对账：
  - 缺少账单冻结、发票、冲正流水、结算周期管理。
- 风控深化：
  - 缺少点击反作弊规则引擎、异常流量识别、自动熔断。
- 自动化测试：
  - 已有 `scripts/smoke.sh` 回归脚本，但缺少 CI 持续执行与系统化单测/集成测试。

## 建议下一步（优先顺序）
1. 接入正式登录与会话（并把角色绑定到用户体系）。
2. 把 merchant scope 从环境变量迁移到 DB 映射（每个商家独立 token/账号）。
3. 将 `scripts/smoke.sh` 纳入 CI，并补充单测/集成测试（搜索、导入、广告核心链路）。
