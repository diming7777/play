# 抖音自动采集工作流使用指南 (基于mxnzp API)

基于[mxnzp API](https://www.mxnzp.com/doc/detail?id=42)的完整抖音视频自动采集工作流，实现每30分钟自动抓取、筛选、存储到Notion并发送到Telegram。

## 🎯 核心功能

- ✅ **自动定时执行** - 每30分钟自动运行
- ✅ **智能视频筛选** - 按类型、时长、关键词筛选
- ✅ **Notion数据存储** - 完整视频信息记录
- ✅ **Telegram自动分发** - 视频+详细信息推送
- ✅ **基于mxnzp API** - 稳定的抖音解析服务

## 📋 前置要求

### 1. mxnzp API 账户
访问 [mxnzp官网](https://www.mxnzp.com/doc/detail?id=42) 注册账户：
- 获取 `app_id`
- 获取 `app_secret`
- 确认账户有足够的API调用配额

### 2. Notion 配置
1. 创建Integration: https://www.notion.so/my-integrations
2. 获取Integration Token (以`secret_`开头)
3. 创建数据库，必须包含以下列：

| 列名 | 类型 | 说明 |
|------|------|------|
| 标题 | Title | 视频标题 (必须) |
| 作者 | Rich text | 作者名称 |
| 分享链接 | URL | 抖音分享链接 |
| 视频链接 | URL | 视频下载直链 |
| 时长 | Number | 视频时长(秒) |
| 点赞数 | Number | 点赞数量 |
| 评论数 | Number | 评论数量 |
| 分享数 | Number | 分享数量 |
| 创建时间 | Date | 视频发布时间 |
| 采集时间 | Date | 数据采集时间 |
| 封面图 | URL | 视频封面链接 |
| 数据来源 | Rich text | 标记数据来源 |

4. 将数据库分享给Integration (设置为"Can edit"权限)
5. 复制数据库ID (URL中的32位字符串)

### 3. Telegram Bot 配置
1. 创建Bot: 向@BotFather发送`/newbot`
2. 获取Bot Token
3. 获取Chat ID (频道或群组ID)
4. 在n8n中配置Telegram凭据

## ⚙️ 配置参数

在工作流的"配置参数"节点中填写：

```javascript
const config = {
  // mxnzp API 配置 - 在 https://www.mxnzp.com/ 获取
  mxnzpAppId: 'YOUR_MXNZP_APP_ID',           // ✏️ 填写您的APP ID
  mxnzpAppSecret: 'YOUR_MXNZP_APP_SECRET',   // ✏️ 填写您的APP SECRET
  
  // Notion 配置
  notionToken: 'secret_xxxxxxxxxxxxxxxx',     // ✏️ 填写Integration Token
  notionDatabaseId: '26f73f82392480798d29c26972530a28', // ✏️ 您的数据库ID
  
  // Telegram 配置
  telegramChatId: '@your_channel_or_chat_id', // ✏️ 填写频道或群组ID
  
  // 抖音分享链接列表 - 可以添加多个
  douyinShareUrls: [
    'https://v.douyin.com/ieFjkzGa/',         // ✏️ 替换为真实的抖音分享链接
    'https://v.douyin.com/ieFjBX2v/',         // ✏️ 可以添加更多链接...
    // 'https://v.douyin.com/another_url/'
  ],
  
  // 视频类型筛选配置
  videoFilters: {
    enabled: true,                              // 是否启用筛选
    allowedTypes: ['搞笑', '舞蹈', '美食', '音乐', '教学'], // 允许的视频类型关键词
    minDuration: 5,                            // 最小时长(秒)
    maxDuration: 180,                          // 最大时长(秒，3分钟)
    blockKeywords: ['广告', '推销', '直播']      // 屏蔽关键词
  },
  
  // 其他设置
  maxVideosPerRun: 5,                         // 每次执行最多处理的视频数
  enableNotionStorage: true,                  // 是否存储到Notion
  enableTelegramSend: true                    // 是否发送到Telegram
};
```

## 🚀 使用步骤

### 第一步：导入工作流
1. 在n8n中导入 `douyin_mxnzp_auto_to_notion_telegram.json`
2. 检查所有节点连接正确

### 第二步：配置参数
1. 打开"配置参数 (请在此填写)"节点
2. 替换所有`YOUR_*`占位符为真实值
3. 添加真实的抖音分享链接
4. 根据需要调整筛选规则

### 第三步：设置凭据
1. 配置Telegram Bot凭据
2. 测试API连接

### 第四步：测试运行
1. 手动执行工作流测试
2. 检查每个节点的执行结果
3. 验证Notion数据库是否有新记录
4. 确认Telegram是否收到视频

### 第五步：激活自动执行
1. 保存工作流
2. 激活工作流 (toggle开关)
3. 工作流将每30分钟自动执行

## 📊 筛选规则详解

### 视频类型筛选
```javascript
allowedTypes: ['搞笑', '舞蹈', '美食', '音乐', '教学']
```
只保留标题包含这些关键词的视频

### 时长筛选
```javascript
minDuration: 5,    // 最短5秒
maxDuration: 180   // 最长3分钟
```
过滤掉太短或太长的视频

### 屏蔽关键词
```javascript
blockKeywords: ['广告', '推销', '直播']
```
过滤掉包含这些关键词的视频

## 🔄 工作流程

```
每30分钟触发 → 读取配置和分享链接 → 调用mxnzp API解析
     ↓
视频筛选 → Notion存储检查 → 存储到数据库
     ↓
Telegram发送检查 → 下载视频 → 发送到频道 → 执行汇总
```

## 📈 Telegram消息格式

发送到Telegram的消息包含：
```
🎬 视频标题
👤 作者: 作者名称
⏱️ 时长: XXX秒

📊 数据统计:
❤️ 点赞: XXX
💬 评论: XXX
🔄 分享: XXX

🔗 原链接: https://v.douyin.com/...
📅 采集时间: 2025-01-15 14:30:00
🔍 数据来源: mxnzp API
```

## 🚨 常见问题

### mxnzp API问题
- **响应code不是1**: 检查app_id和app_secret是否正确
- **配额不足**: 检查账户余额和调用次数限制
- **链接解析失败**: 确认抖音分享链接格式正确

### Notion存储问题
- **403 Forbidden**: 确认数据库已分享给Integration
- **属性不存在**: 检查数据库列名与配置是否完全匹配
- **格式错误**: 确认数据库列类型设置正确

### Telegram发送问题
- **Bot权限**: 确认Bot已加入目标群组/频道
- **文件过大**: 视频文件超过50MB会失败
- **频率限制**: 自动添加了2秒延时避免限制

## 🎛️ 自定义配置

### 修改执行频率
在cron触发器中修改：
```javascript
"cronExpression": "0 */30 * * * *"  // 每30分钟
// "0 */60 * * * *"  // 每60分钟
// "0 0 */2 * * *"   // 每2小时
```

### 添加更多筛选条件
可以在解析节点中添加：
- 作者筛选
- 点赞数门槛
- 发布时间限制

### 自定义Notion字段
根据需要在存储节点中添加更多字段

## 📞 技术支持

如果遇到问题：
1. 检查所有API凭据是否正确
2. 查看n8n执行日志
3. 测试单个节点执行
4. 确认网络连接正常

记住：首次使用建议设置少量视频链接进行测试，确认一切正常后再扩大规模。
