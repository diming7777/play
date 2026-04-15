# DouyinApi 快速开始指南

本指南将帮助您快速部署和使用基于 [DouyinApi](https://github.com/ay1234567895/DouyinApi) 的 n8n 工作流。

## 🚀 快速部署步骤

### 第一步：部署 DouyinApi

```bash
# 1. 克隆项目
git clone https://github.com/ay1234567895/DouyinApi.git
cd DouyinApi

# 2. 安装Python依赖
pip install -r requirements.txt

# 3. 启动服务
python app.py
```

服务将在 `http://localhost:5000` 启动

### 第二步：设置 Notion

1. 访问 https://www.notion.so/my-integrations 创建 Integration
2. 复制 Integration Token (以 `secret_` 开头)
3. 创建数据库，包含以下列：

| 列名 | 类型 |
|------|------|
| 标题 | Title |
| 用户名 | Rich text |
| 分享链接 | URL |
| 视频链接 | URL |
| 点赞数 | Number |
| 评论数 | Number |
| 播放数 | Number |
| 创建时间 | Date |
| 搜索关键词 | Rich text |
| 标签 | Rich text |

4. 分享数据库给你的 Integration，并复制数据库 ID

### 第三步：设置 Telegram Bot

1. 在 Telegram 中搜索 @BotFather
2. 发送 `/newbot` 创建机器人
3. 记录 Bot Token
4. 获取 Chat ID：
   - 将机器人添加到目标群组/频道
   - 发送消息给机器人
   - 访问 `https://api.telegram.org/bot<YOUR_TOKEN>/getUpdates`
   - 从 JSON 中找到 chat.id

### 第四步：配置 n8n 工作流

1. 导入 `douyin_douyinapi_to_notion_telegram.json` 到 n8n
2. 在 "配置参数 (在此填写)" 节点中修改：

```javascript
const config = {
  // DouyinApi 配置
  douyinApiBaseUrl: 'http://localhost:5000',
  
  // Notion 配置 - 填写您的真实值
  notionToken: 'secret_YOUR_REAL_TOKEN',
  notionDatabaseId: 'YOUR_REAL_DATABASE_ID',
  
  // Telegram 配置 - 填写您的真实值
  telegramChatId: '@your_channel_name',
  
  // 搜索类型：'keyword', 'user', 或 'video'
  searchType: 'keyword',
  
  // 搜索关键词
  searchKeywords: ['搞笑', '舞蹈'],
  
  maxVideos: 3  // 建议先从少量开始测试
};
```

3. 配置 Telegram 凭据：
   - 在 n8n 中创建新的 Telegram 凭据
   - 输入您的 Bot Token

### 第五步：测试运行

1. 保存工作流
2. 点击 "Manual Trigger" 开始执行
3. 观察每个节点的执行结果
4. 检查 Notion 数据库是否有新记录
5. 检查 Telegram 是否收到视频

## ⚠️ 常见问题

### DouyinApi 连接失败
- 确保 DouyinApi 服务正在运行
- 检查端口 5000 是否被占用
- 确认 `douyinApiBaseUrl` 配置正确

### Notion 写入失败
- 检查 Integration Token 是否正确
- 确认数据库 ID 是否正确
- 验证数据库列名是否匹配（中文列名要完全一致）
- 确认 Integration 有数据库写入权限

### Telegram 发送失败
- 检查 Bot Token 是否正确
- 确认 Chat ID 是否正确
- 确保机器人已加入目标群组/频道
- 检查机器人是否有发送消息权限

### 视频下载失败
- 某些视频可能有地区限制
- 检查网络连接
- 视频文件可能过大（Telegram 限制 50MB）

## 🛠️ 调试技巧

1. **查看节点日志**：点击每个节点查看执行详情
2. **逐步执行**：先测试单个关键词
3. **检查数据格式**：在"解析视频数据"节点添加 console.log
4. **API 响应检查**：确认 DouyinApi 返回的数据结构

## 🔧 自定义配置

### 更改搜索类型
```javascript
// 关键词搜索
searchType: 'keyword',
searchKeywords: ['美食', '旅行'],

// 用户搜索  
searchType: 'user',
usernames: ['username1', 'username2'],

// 视频获取
searchType: 'video', 
videoIds: ['video_id_1', 'video_id_2']
```

### 修改 Notion 字段
在 "存储到 Notion" 节点中调整字段映射，确保与您的数据库结构匹配。

### 调整 Telegram 消息格式
在 "准备 Telegram 数据" 节点中修改 caption 变量的格式。

## 📊 性能建议

- 首次使用建议设置 `maxVideos: 1-3` 进行测试
- 避免同时处理大量视频，可能触发 API 限制
- 对于大量数据处理，考虑添加延时和重试机制

## 🎯 成功指标

如果以下都成功，说明配置正确：
- [x] DouyinApi 服务启动并可访问
- [x] n8n 工作流执行无错误
- [x] Notion 数据库中出现新记录
- [x] Telegram 收到视频消息
- [x] 视频可以正常播放

祝您使用愉快！如有问题，请查看详细的 README 文档。
