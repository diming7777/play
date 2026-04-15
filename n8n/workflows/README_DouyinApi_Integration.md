# Douyin API → Notion + Telegram 集成工作流

这个 n8n 工作流使用 DouyinApi 搜索抖音视频，将视频信息存储到 Notion 数据库，并将视频文件发送到 Telegram。

## 功能特性

- 🔍 使用 DouyinApi 搜索抖音视频
- 📊 将视频信息（用户名、链接、统计数据）存储到 Notion
- 📱 自动下载并发送视频到 Telegram
- 🏷️ 支持多关键词搜索
- ⚡ 自动处理 API 限制和延时

## 前置要求

### 1. DouyinApi 设置

#### 安装和部署
1. 克隆项目：
   ```bash
   git clone https://github.com/ay1234567895/DouyinApi.git
   cd DouyinApi
   ```

2. 安装依赖：
   ```bash
   pip install -r requirements.txt
   ```

3. 启动服务：
   ```bash
   python app.py
   ```

4. 默认服务会在 `http://localhost:5000` 运行

#### 可用的 API 端点
根据 DouyinApi 项目，主要支持以下端点：
- `/api/topic/recommend` - 话题推荐和关键词搜索
- `/api/user/search` - 用户搜索
- `/api/video/get` - 获取特定视频
- `/api/video/download` - 视频下载
- `/api/comments/collect` - 评论采集
- `/api/live/broadcast` - 直播数据

### 2. Notion 设置
1. 创建 Notion Integration：
   - 访问 https://www.notion.so/my-integrations
   - 点击 "New integration"
   - 填写基本信息并创建
   - 复制 "Internal Integration Token"

2. 创建 Notion 数据库：
   创建一个新的数据库，包含以下属性：
   
   | 属性名 | 类型 | 说明 |
   |--------|------|------|
   | 标题 | Title | 视频标题（主键） |
   | 用户名 | Rich text | 视频作者用户名 |
   | 分享链接 | URL | 抖音分享链接 |
   | 视频链接 | URL | 直接视频下载链接 |
   | 点赞数 | Number | 视频点赞数 |
   | 评论数 | Number | 视频评论数 |
   | 播放数 | Number | 视频播放数 |
   | 创建时间 | Date | 视频创建时间 |
   | 搜索关键词 | Rich text | 使用的搜索关键词 |
   | 标签 | Rich text | 视频相关标签 |

3. 分享数据库给 Integration：
   - 在数据库页面点击右上角 "Share"
   - 搜索并添加你的 Integration
   - 赋予编辑权限

4. 获取数据库 ID：
   - 打开数据库页面
   - URL 中 `notion.so/` 后面的32位字符串就是数据库 ID

### 3. Telegram 设置
1. 创建 Telegram Bot：
   - 在 Telegram 中搜索 @BotFather
   - 发送 `/newbot` 创建新机器人
   - 记录 Bot Token

2. 获取 Chat ID：
   - 将机器人添加到目标频道或群组
   - 发送一条消息给机器人
   - 访问 `https://api.telegram.org/bot<BOT_TOKEN>/getUpdates`
   - 从返回的 JSON 中找到 chat id

3. 在 n8n 中配置 Telegram 凭据：
   - 在 n8n 中创建新的 Telegram 凭据
   - 填入 Bot Token

## 配置说明

在 "配置参数 (在此填写)" 节点中，需要修改以下参数：

```javascript
const config = {
  // DouyinApi 配置 - 本地部署的 Flask 应用
  douyinApiBaseUrl: 'http://localhost:5000', // 替换为您部署的DouyinApi地址
  
  // Notion 配置
  notionToken: 'secret_xxxxxxxxxxxxxxxxx', // 替换为您的Notion Integration Token
  notionDatabaseId: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', // 替换为您的Notion数据库ID
  
  // Telegram 配置
  telegramChatId: '@your_channel_or_chat_id', // 替换为您的Telegram频道或聊天ID
  
  // 搜索方式选择: 'keyword' 或 'user' 或 'video'
  searchType: 'keyword',
  
  // 搜索参数
  searchKeywords: [
    '搞笑', // 关键词搜索
    '舞蹈',
    // '美食'
  ],
  
  // 用户搜索（当searchType为'user'时使用）
  usernames: [
    // 'some_username',
  ],
  
  // 视频ID搜索（当searchType为'video'时使用）
  videoIds: [
    // 'video_id_1',
  ],
  
  // 视频数量限制
  maxVideos: 5
};
```

## 使用方法

1. 导入工作流文件到 n8n
2. 在 "配置参数" 节点中填写所有必要的凭据和参数
3. 配置 Telegram Bot 凭据
4. 保存并激活工作流
5. 点击 "Manual Trigger" 开始执行

## 工作流程

1. **手动触发** → 启动工作流
2. **配置参数** → 读取配置信息，支持多种搜索类型
3. **构建API请求** → 根据搜索类型构建对应的 DouyinApi 请求
4. **调用 DouyinApi** → 向本地部署的 DouyinApi 发送请求
5. **解析视频数据** → 智能解析不同格式的 API 响应数据
6. **存储到 Notion** → 保存视频信息到数据库
7. **下载视频** → 下载视频文件
8. **准备 Telegram 数据** → 格式化视频描述信息
9. **发送到 Telegram** → 发送视频和描述信息
10. **执行汇总** → 输出执行结果统计

## 搜索类型说明

### 关键词搜索 (keyword)
使用 `/api/topic/recommend` 端点，根据关键词搜索相关视频

### 用户搜索 (user)  
使用 `/api/user/search` 端点，搜索特定用户的视频

### 视频获取 (video)
使用 `/api/video/get` 端点，获取特定视频ID的详细信息

## 注意事项

### API 限制
- 合理设置搜索频率，避免触发 API 限制
- Telegram Bot API 有文件大小限制（50MB）
- 大型视频文件可能需要额外处理

### 法律合规
- 确保遵守抖音服务条款
- 尊重视频作者的版权
- 合理使用下载的内容

### 故障排除
- 检查所有 API 凭据是否正确
- 确认 Notion 数据库结构匹配
- 验证 DouyinApi 服务可用性
- 查看 n8n 执行日志获取详细错误信息

### 性能优化
- 根据需要调整视频数量限制
- 考虑添加重试逻辑
- 监控 API 使用量

## 自定义扩展

### 添加新的搜索参数
在配置节点中添加更多搜索选项，如用户ID搜索、话题搜索等。

### 增强 Notion 存储
添加更多视频属性，如封面图片、音频信息等。

### Telegram 功能扩展
- 发送到多个频道
- 添加互动按钮
- 创建视频合集

## 支持

如果遇到问题，请检查：
1. API 凭据是否正确
2. 网络连接是否正常
3. n8n 版本是否兼容
4. 相关服务是否在线

建议在测试环境中先验证工作流，确认无误后再在生产环境使用。
