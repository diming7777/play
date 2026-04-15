# 私域商品聚合与广告变现平台设计文档

## 1. 背景（Context）
- 当前仓库为空，需要从 0 到 1 搭建平台。
- 目标：聚合多家商家私域商品，在一个站点内统一展示、搜索和跳转购买。
- 搜索目标：用户输入商品关键词后，平台返回同款商品在不同来源网站的价格、库存和跳转入口。
- 商业目标：通过广告位售卖、流量分发和增值服务实现收入。
- 时间基线：今日 2026-03-01，目标 2026 Q2 上线 MVP。
- 关键约束：
  - 必须获得商家授权接入数据，优先 API/Feed，避免违规抓取。
  - 首版不做站内支付和履约，先做导流与广告变现。
  - 技术栈：Next.js + NestJS + Postgres + OpenSearch + Redis + Kafka。

## 2. 业务模型（Business Model）
- 核心角色：
  - 平台方：提供流量和聚合能力，收取广告与服务费。
  - 商家：入驻并上传商品，购买广告位提升曝光。
  - 消费者：在平台统一找货，跳转至商家私域下单。
- 收入结构（首版）：
  - 广告位：按 CPC（点击付费）和 CPM（千次曝光）两种计费。
  - 增值服务：店铺装修位、专题页推荐位、数据报表订阅。
  - 联盟分成（可选）：与部分商家约定按有效线索/成交分成。
- 成本结构：
  - 基础设施（搜索、消息队列、CDN、数据库）。
  - 内容审核与运营人力。
  - 获客投放与渠道合作成本。

## 3. 目标与非目标（Goals / Non-Goals）
- 目标（MVP）：
  - 接入 30–50 商家，商品规模 20–50 万 SKU。
  - 搜索 P99 <= 300ms，商品详情 P99 <= 500ms。
  - 搜索结果支持同款聚合，单个结果下可展开多个来源网站报价。
  - 95% 价格/库存更新在 10 分钟内生效。
  - 广告系统支持创建广告位、投放计划、点击计费与账单导出。
- 非目标（MVP）：
  - 平台内支付、退款、物流履约。
  - 跨商家购物车。
  - 复杂推荐算法（后续迭代）。

## 4. 架构选型（Options）
- 方案 A（推荐）：Connector -> Kafka -> 归一化 -> Postgres/OpenSearch + Ad 服务独立化。
  - 优点：解耦、可扩展，便于增加平台连接器与广告策略。
  - 缺点：组件较多，初期运维要求高。
- 方案 B：Connector 直接写库，广告逻辑嵌在主 API。
  - 优点：实现快。
  - 缺点：耦合高，后续广告策略和结算升级风险大。

## 5. 目标架构（Target Architecture）
- 用户前台（Next.js）：
  - 首页、搜索页、商品详情页、专题页。
  - 页面内置广告插槽（banner、信息流、搜索置顶）。
  - 搜索卡片展示最低价、来源站点数、价格区间；展开后显示各来源报价。
- API Gateway/BFF（NestJS）：
  - 鉴权、限流、请求聚合。
  - 同时拉取商品结果和广告候选，统一返回前端。
- 商品聚合链路：
  - Connector 服务：对接微信小程序、抖音店、Shopify、CSV。
  - Kafka：`products.raw`、`inventory.raw`、`ads.events`。
  - 归一化服务：字段映射、分类映射、异常进入 DLQ。
  - 同款聚合服务（Entity Resolution）：按品牌、型号、条码、标题相似度将不同来源的商品聚成同款簇。
  - Catalog 服务：读写 Postgres，索引 OpenSearch。
- 广告链路：
  - Ad Inventory 服务：管理广告位定义、位置、规格、频控规则。
  - Ad Campaign 服务：管理广告主、预算、出价、投放时间、定向条件。
  - Ad Serving 服务：实时选广告（基础竞价 + 质量分），返回素材与追踪参数。
  - Billing 服务：根据曝光/点击日志汇总账单，生成日账单与月账单。
- 运营后台：
  - 商家入驻、商品审核、广告审核、账单与发票管理、风控告警。
- 观测：
  - 指标：搜索延迟、索引延迟、广告填充率、CTR、eCPM、无效点击率。
  - Trace：请求链路带 trace id。
  - 告警：滞后、异常点击、预算超耗。

## 6. 数据模型（Data Model）
- 商品域：
  - `merchants(id, name, platform_type, status, contact, auth_ref)`
  - `products(id, merchant_id, title, description, category_id, status, image_urls, source_ref)`
  - `offers(id, product_id, sku_code, list_price, sale_price, currency)`
  - `inventory(id, offer_id, stock, last_seen_at)`
  - `product_clusters(id, canonical_title, brand, model, category_id, confidence_score, updated_at)`
  - `product_cluster_items(id, cluster_id, product_id, match_source, match_score)`
  - `offer_price_history(id, offer_id, sale_price, captured_at)`
- 广告域：
  - `ad_slots(id, code, page, position, pricing_model, status, floor_price)`
  - `ad_campaigns(id, merchant_id, name, objective, budget_total, budget_daily, bid, start_at, end_at, status)`
  - `ad_creatives(id, campaign_id, type, asset_url, title, landing_url, audit_status)`
  - `ad_impressions(id, slot_id, campaign_id, request_id, user_id, ts, cost_estimated)`
  - `ad_clicks(id, impression_id, ts, ip_hash, ua_hash, valid_flag, cost_final)`
  - `ad_bills(id, merchant_id, period_start, period_end, amount, status)`
- 运营域：
  - `moderation_tasks(id, entity_type, entity_id, status, reason, operator_id)`
  - `risk_events(id, event_type, entity_id, score, detail, created_at)`

## 7. API 设计（Interfaces）
- 商品接口：
  - `GET /api/products?query=&category=&merchant=&min_price=&max_price=&in_stock=`
  - `GET /api/products/{id}`
  - `GET /api/search?query=&sort=price_asc|relevance&page=1&page_size=20`
  - 搜索响应按同款聚合返回：每个 cluster 含 `min_price`、`max_price`、`sources_count`、`offers[]`（每个来源的网站名、价格、库存、更新时间、跳转链接）。
- 广告管理接口（商家后台）：
  - `POST /api/ad/campaigns`
  - `POST /api/ad/campaigns/{id}/creatives`
  - `POST /api/ad/campaigns/{id}/start`
  - `GET /api/ad/campaigns/{id}/stats`
  - `GET /api/ad/bills?month=2026-03`
- 广告投放接口（前台服务内部调用）：
  - `POST /internal/ad/serve` 入参：页面、广告位、上下文。
  - `POST /internal/ad/track/impression`
  - `POST /internal/ad/track/click`
- 错误模型：
  - 业务错误统一返回 `{code, message, request_id}`。
  - 广告投放失败降级为空广告，不阻塞商品列表。
  - 搜索聚合失败时降级为单来源列表，不影响基础检索可用性。

## 8. 广告计费与结算（Monetization Design）
- 计费方式：
  - CPC：点击计费，适合中小商家，按有效点击扣费。
  - CPM：曝光计费，适合品牌商家，按千次展示计费。
- 竞价与排序（MVP 简化）：
  - `ad_rank = bid * quality_score * relevance_score`
  - 质量分依据：素材审核通过率、历史 CTR、落地页可用性。
- 预算控制：
  - 支持总预算与日预算。
  - 达预算即自动暂停，次日自动恢复（仅日预算）。
- 结算流程：
  - T+1 产生日账单，月末合并月账单。
  - 异常点击在风控复核后冲正。

## 9. 风控与合规（Risk & Compliance）
- 防作弊：
  - 点击去重（同设备/同 IP/短时间频繁点击）。
  - UA 指纹 + 行为规则识别疑似机器人流量。
  - 异常阈值触发自动暂停广告并告警运营。
- 内容审核：
  - 商品和广告素材均需审核状态机（待审/通过/拒绝）。
  - 敏感类目强制人工复核。
- 合规：
  - 商家授权留痕（合同编号、授权时间）。
  - 最小化存储 PII，支持用户删除请求。

## 10. 分阶段落地（Rollout）
- Phase 0（1 周）：需求冻结、平台清单、数据与广告模型定稿。
- Phase 1（3 周）：商品聚合 MVP（入驻、导入、搜索、详情、跳转）。
- Phase 2（3 周）：广告 MVP（广告位、计划、素材、投放、曝光点击日志）。
- Phase 3（2 周）：账单与风控（T+1 账单、无效点击判定、运营看板）。
- Phase 4（2 周）：性能压测与试运营（10 家商家、5 个广告主）。

## 11. 测试计划（Testing）
- 单测：
  - Connector 映射、价格库存更新、广告排序、预算扣减。
  - 同款聚合匹配（品牌型号精确匹配 + 标题相似度阈值）。
- 集成测试：
  - 商品导入 -> 搜索 -> 广告返回 -> 点击追踪 -> 账单生成。
  - 同一商品多来源接入后，搜索结果可正确合并并展示多条报价。
- 回归测试：
  - 广告服务异常时页面可正常展示商品。
  - 风控误杀率与漏杀率抽样校验。
- 压测：
  - 搜索 1k RPS，广告请求并发 300 RPS，P99 达标。

## 12. 验收标准（Acceptance）
- 功能验收：
  - 可完成商家入驻、商品接入、搜索展示、同款多来源比价、广告投放、账单导出。
- 商业验收：
  - 首月可支持 >= 5 个广告主投放，账单金额可对账。
- 性能验收：
  - 搜索 P99 <= 300ms，广告接口 P99 <= 150ms。
- 运营验收：
  - 异常点击可识别并处理；投诉商品可在 5 分钟内下架。
  - 商品同款聚合准确率可抽检，明显错配率低于约定阈值（例如 2%）。
