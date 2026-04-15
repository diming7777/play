# TikTok热门音乐抓取到Notion - 使用指南

## 🎵 功能概述

这个工作流可以自动抓取TikTok热门音乐数据并保存到Notion数据库中。支持的音乐数据包括：

- **音乐名称** - 歌曲标题
- **音乐作者** - 歌手/艺人名称  
- **音乐原创** - 是否为原创音乐
- **播放网址** - 音乐播放链接
- **时长** - 音乐时长（秒）
- **使用次数** - 在TikTok上的使用次数
- **热度** - 音乐热度评分
- **地区** - 热门地区
- **采集时间** - 数据采集时间

## 🚀 快速开始

### 1. 准备Notion数据库

在您的Notion工作区中创建一个数据库，包含以下属性：

| 属性名称 | 属性类型 | 说明 |
|---------|---------|------|
| 音乐名称 | 标题 | 主要标题字段 |
| 音乐作者 | 文本 | 歌手/艺人 |
| 音乐原创 | 复选框 | 是否原创 |
| 播放网址 | 链接 | 音乐播放URL |
| 时长 | 数字 | 音乐时长（秒） |
| 使用次数 | 数字 | TikTok使用次数 |
| 热度 | 数字 | 热度评分 |
| 音乐类型 | 文本 | 音乐分类 |
| 地区 | 文本 | 热门地区 |
| 音乐ID | 文本 | 音乐唯一标识 |
| 封面图 | 链接 | 音乐封面图片 |
| 创建时间 | 日期 | 音乐创建时间 |
| 采集时间 | 日期 | 数据采集时间 |
| 数据来源 | 文本 | 数据来源标识 |
| 批次ID | 文本 | 批次标识 |

### 2. 获取API密钥

#### 方案A：TikTok官方API（推荐）
1. 访问 [TikTok for Developers](https://developers.tiktok.com/)
2. 创建应用并获取API Key和Secret
3. 申请访问TikTok Music API权限

#### 方案B：第三方API服务（RapidAPI）
1. 访问 [RapidAPI](https://rapidapi.com/)
2. 搜索 "TikTok" 相关API服务
3. 订阅合适的TikTok数据抓取服务
4. 获取RapidAPI Key

### 3. 配置工作流

打开 `tiktok_trending_music_to_notion.json` 文件，在 "TikTok配置参数" 节点中填写以下信息：

```javascript
const config = {
  // Notion 配置（已预设）
  notionToken: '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',
  notionDatabaseId: '26f73f82392480a596677f4654335a3f0',
  
  // TikTok API配置 - 请填写实际值
  tiktokApiKey: 'YOUR_TIKTOK_API_KEY',           // ✏️ 填写您的API Key
  tiktokApiSecret: 'YOUR_TIKTOK_API_SECRET',     // ✏️ 填写您的API Secret
  
  // 或使用RapidAPI
  rapidApiKey: 'YOUR_RAPIDAPI_KEY',              // ✏️ 填写RapidAPI Key
  rapidApiHost: 'tiktok-scraper7.p.rapidapi.com',
  
  // 抓取配置
  maxMusicCount: 20,                             // 每次最多抓取音乐数
  trendingRegion: 'US',                          // 热门地区
  
  // 可选：Telegram通知
  telegramBotToken: 'YOUR_BOT_TOKEN',            // Telegram Bot Token
  telegramChatId: '-1001234567890',              // Telegram频道ID
  enableTelegramNotify: false                    // 是否启用通知
};
```

### 4. 导入和激活工作流

1. 在n8n中导入 `tiktok_trending_music_to_notion.json`
2. 检查所有配置参数
3. 测试工作流执行
4. 激活定时任务（每6小时执行一次）

## ⚙️ 配置选项详解

### 筛选配置

```javascript
filters: {
  enabled: true,                    // 是否启用筛选
  minDuration: 15,                 // 最小时长(秒)
  maxDuration: 180,                // 最大时长(秒)
  excludeKeywords: ['广告', '推销'], // 排除关键词
  requireOriginal: false           // 只要原创音乐
}
```

### 地区设置

支持的地区代码：
- `US` - 美国
- `CN` - 中国
- `JP` - 日本
- `KR` - 韩国
- `UK` - 英国
- `DE` - 德国

## 🛠️ 自定义修改

### 修改数据字段映射

在 "解析音乐数据" 节点中，您可以根据API返回的实际数据结构调整字段映射：

```javascript
const musicInfo = {
  musicName: music.title || music.name || '未知音乐',
  musicAuthor: music.author || music.artist || '未知作者',
  musicOriginal: music.original || true,
  playUrl: music.play_url || music.url || '',
  // ... 其他字段
};
```

### 修改Notion数据库结构

在 "保存音乐到 Notion" 节点中修改属性映射：

```json
{
  "properties": {
    "音乐名称": {
      "title": [{"text": {"content": "{{$json.musicName}}"}}]
    },
    "音乐作者": {
      "rich_text": [{"text": {"content": "{{$json.musicAuthor}}"}}]
    }
    // ... 其他属性
  }
}
```

## 🔧 故障排除

### 常见问题

1. **API调用失败**
   - 检查API密钥是否正确
   - 验证API服务是否可用
   - 查看API调用限制

2. **Notion保存失败**
   - 确认Notion Token有效
   - 检查数据库ID正确
   - 验证数据库属性匹配

3. **数据解析错误**
   - 检查API返回数据结构
   - 调整字段映射关系
   - 添加错误处理逻辑

### 调试方法

1. **查看执行日志**
   ```javascript
   console.log('API响应:', JSON.stringify(response, null, 2));
   ```

2. **测试单个节点**
   - 在n8n中单独执行每个节点
   - 检查数据流转是否正常

3. **验证数据格式**
   - 确保日期格式为ISO字符串
   - 检查数字类型转换
   - 验证URL格式有效性

## 📊 监控和优化

### 执行频率优化

根据需要调整执行频率：
```javascript
// 每小时执行
"value": "0 0 * * * *"

// 每天执行两次
"value": "0 0 */12 * * *"

// 每天凌晨3点执行
"value": "0 0 3 * * *"
```

### 性能优化建议

1. **限制抓取数量**
   - 根据需求调整 `maxMusicCount`
   - 避免单次抓取过多数据

2. **添加重试机制**
   - 在API调用节点添加重试配置
   - 设置合理的超时时间

3. **数据去重**
   - 在Notion中添加唯一性检查
   - 基于音乐ID避免重复保存

## 🚀 扩展功能

### 添加更多数据源

可以扩展工作流支持更多平台：
- YouTube Music热门
- Spotify排行榜
- Apple Music排行榜

### 增强筛选功能

- 基于播放量筛选
- 按音乐类型分类
- 支持多语言筛选

### 集成更多服务

- 添加邮件通知
- 集成Slack通知
- 支持Discord推送

---

## 💡 提示

- 定期检查API调用配额
- 监控Notion数据库容量
- 备份重要的音乐数据
- 遵守相关平台的使用条款

如有问题，请检查n8n执行日志或联系支持。

