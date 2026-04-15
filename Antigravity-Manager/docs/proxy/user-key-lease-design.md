# 用户 API Key 独占账号池设计（可售卖方案）

## 1. 背景与约束
- 目标：将账号池部署到云服务器，售卖用户 API Key（1 天 / 3 天 / 7 天 / 30 天等）。
- 用户能力边界：仅允许
  - 查看当前账号对应的平台额度
  - 点击切换账号
- 禁止向用户暴露：账号 refresh token、access token、管理端 API、账号配置能力。
- 严格规则：
  - 严格独占：一个用户 Key 同时只能绑定一个账号，一个账号同时只能绑定一个用户 Key。
  - 切换冷却：30 分钟。
  - 每日切换上限：5 次。
  - 分配策略：FIFO（优先分配“最久未被分配”的账号）。
  - 切换后自动指纹：账号无指纹时自动生成并绑定。

## 2. 目标与非目标
### 目标
- 支持可运营的用户 Key 生命周期（创建、过期、禁用、续期）。
- 用户请求进入代理后强制走“绑定账号”，不参与通用轮询。
- 用户面板只暴露最小能力面（额度 + 切换）。

### 非目标
- 不提供用户自助创建/删除 Key。
- 不开放用户侧模型策略、路由策略、系统设置。
- 不实现多账号并发给同一用户 Key。

## 3. 方案对比
### 方案 A：内置 SQLite 独占租约（当前采用）
- 优点：改动小、部署简单、单机一致性好、开发快。
- 缺点：多实例横向扩展时需要共享数据库或升级到中心化 DB。

### 方案 B：Redis 租约 + 关系库存档
- 优点：更适合多实例、抢占和 TTL 管理灵活。
- 缺点：引入新基础设施，复杂度和运维成本更高。

### 方案 C：纯内存租约
- 优点：实现最快。
- 缺点：重启丢状态、无法保证严格独占，不可用于售卖场景。

### 推荐
- 当前先用方案 A 快速上线；当并发和实例数上升后迁移到方案 B。

## 4. 目标架构
### 核心模块
- `user_token_db`：用户 Key 生命周期与校验。
- `user_lease_db`：用户 Key 与账号独占绑定、FIFO、切换风控。
- `token_manager`：新增“按指定账号取 token”的固定路径。
- `handlers/common`：统一 `get_scoped_token`，用户请求强制绑定账号。
- `server`：新增用户自助接口与用户面板入口。

### 请求流
1. 用户携带用户 Key 调用代理或用户面板接口。
2. 鉴权中间件识别用户 Key 并注入 `UserTokenIdentity`。
3. 通过 `user_lease_db` 获取或分配独占账号（FIFO）。
4. 自动确保账号指纹存在。
5. 代理请求固定走该账号，不参与账号轮换。
6. 用户主动切换时执行冷却与日限校验，再切换到下一个可用账号并写日志。

## 5. 数据模型
### `user_account_leases`
- `token_id`（PK）
- `account_id`（UNIQUE）
- `assigned_at` / `last_used_at` / `last_switch_at` / `updated_at`

约束意义：
- `token_id` 唯一：一个用户 Key 仅一个当前账号。
- `account_id` 唯一：一个账号仅一个当前用户。

### `account_fifo_state`
- `account_id`（PK）
- `last_assigned_at`
- `assign_count`

### `user_switch_logs`
- `id`（PK）
- `token_id`
- `from_account_id` / `to_account_id`
- `switched_at`
- `success`
- `reason`

## 6. 接口设计（用户侧）
### `GET /user/me/quota`
- 鉴权：必须是用户 Key。
- 行为：
  - 自动获取/分配独占账号。
  - 返回账号别名、额度、切换状态。
- 返回字段（示例）：
  - `accountAlias`
  - `accountId`
  - `quota`
  - `switch.canSwitch`
  - `switch.remainingSwitchesToday`
  - `switch.dailyLimit`
  - `switch.nextSwitchAt`
  - `switch.nextResetAt`

### `POST /user/me/switch-account`
- 鉴权：必须是用户 Key。
- 行为：
  - 校验冷却（30 分钟）和日限（5 次/天）。
  - 切换到 FIFO 下一个可用账号（且不与他人冲突）。
  - 返回切换后账号与最新额度状态。

### 错误模型
- `token_inactive`
- `switch_cooldown_active`
- `daily_switch_limit_reached`
- `no_alternative_account`
- `no_available_account`
- `internal_error`

## 7. 安全设计
- 不向用户返回任何上游 token、refresh token、管理密钥。
- 用户面板仅调用 `/user/me/quota` 与 `/user/me/switch-account`。
- 管理接口仍走管理员鉴权层，和用户侧逻辑隔离。
- 用户 Key 失效/禁用后，租约会在清理逻辑中回收。

## 8. 可观测与运营
- 关键监控指标：
  - 当前可用账号数
  - 已分配租约数
  - 切换成功率 / 被冷却拒绝数 / 被日限拒绝数
  - 无可用账号告警次数
- 建议告警：
  - 可分配账号低于阈值
  - 5xx 率异常升高
  - 切换拒绝率异常升高

## 9. 分阶段落地计划
### Phase 1（已落地）
- 独占租约数据库与 FIFO 分配。
- 冷却与日限。
- 用户代理请求绑定账号路径。
- 用户额度与切换接口。
- 用户面板（最小能力面）。

### Phase 2（建议）
- 增加管理员租约观测接口（只读）。
- 增加账号健康与分配容量看板。
- 增加自动回收策略（更细粒度 idle TTL）。

### Phase 3（扩展）
- 多实例部署迁移到 Redis/PostgreSQL 中心化租约。
- 按套餐做差异化并发与切换策略（例如高级套餐更高日限）。

## 10. 回滚策略
- 回滚入口：关闭用户面板路由与用户租约分配逻辑，恢复原通用轮询路径。
- 数据回滚：保留 `user_leases.db` 只读归档，不影响原账号池文件。
- 影响面：用户独占能力会失效，需提前公告。

## 11. 验收标准
- 功能
  - 用户 Key 首次请求可自动分配账号。
  - 同一时刻账号不会被两个用户 Key 同时占用。
  - 切换冷却 30 分钟严格生效。
  - 每天最多 5 次切换严格生效。
- 安全
  - 用户接口不返回敏感 token 信息。
  - 用户侧无管理 API 能力。
- 稳定性
  - 服务重启后租约状态可恢复。
  - 无可用账号时返回明确错误码，不崩溃。
