# Telegram Bot API 设置指南

## 🤖 为什么使用Bot API？

直接使用Telegram Bot API的优势：
- ✅ **完全控制** - 不依赖n8n的Telegram节点
- ✅ **私有频道支持** - 完美支持私有频道和群组
- ✅ **更多功能** - 支持HTML格式、按钮、回调等
- ✅ **无需凭据配置** - 直接在工作流中配置Token
- ✅ **更好的错误处理** - 直接处理API响应

## 📋 获取Bot Token和Chat ID

### 第一步：创建Telegram Bot
1. **在Telegram中搜索** `@BotFather`
2. **发送** `/newbot`
3. **按提示设置Bot名称和用户名**
4. **复制Bot Token**，格式类似：`123456789:ABCdefGHIjklMNOPqrsTUVwxyz`

### 第二步：获取私有频道/群组的Chat ID

#### 方法1：使用Bot获取 (推荐)
1. **将您的Bot添加到私有频道/群组**
   - 进入频道/群组设置
   - 添加成员 → 搜索您的Bot用户名
   - 添加Bot并设置为管理员（如果是频道）

2. **在频道/群组中发送消息**
   - @您的Bot并发送任意消息
   - 例如：`@your_bot_name 测试`

3. **获取Chat ID**
   - 浏览器访问：`https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getUpdates`
   - 替换`<YOUR_BOT_TOKEN>`为您的真实Token
   - 查找JSON响应中的`chat.id`字段

示例响应：
```json
{
  "ok": true,
  "result": [
    {
      "update_id": 123456,
      "message": {
        "chat": {
          "id": -1001234567890,  ← 这就是您需要的Chat ID
          "title": "我的私有频道",
          "type": "supergroup"
        }
      }
    }
  ]
}
```

#### 方法2：使用第三方Bot
1. **搜索并启动** `@userinfobot` 或 `@myidbot`
2. **将这些Bot添加到您的频道/群组**
3. **发送消息**，Bot会回复Chat ID

### 第三步：Chat ID 格式说明

Chat ID的不同格式：
- **私有频道/超级群组**: `-1001234567890` (负数，以-100开头)
- **普通群组**: `-123456789` (负数)
- **私人聊天**: `123456789` (正数)

## ⚙️ 在工作流中配置

在新的工作流文件 `douyin_mxnzp_botapi_to_notion_telegram.json` 中：

```javascript
const config = {
  // ... 其他配置

  // Telegram Bot API 配置
  telegramBotToken: '123456789:ABCdefGHIjklMNOPqrsTUVwxyz', // ✏️ 您的Bot Token
  telegramChatId: '-1001234567890',                          // ✏️ 您的Chat ID
  
  // ... 其他配置
};
```

## 🎨 消息格式特性

使用Bot API发送的消息支持：

### HTML格式化
- **粗体**: `<b>文本</b>`
- **斜体**: `<i>文本</i>`
- **代码**: `<code>文本</code>`
- **链接**: `<a href="URL">链接文本</a>`

### 示例消息格式
```html
<b>🎬 视频标题</b>
<b>👤 作者:</b> 用户名
<b>⏱️ 时长:</b> 60秒

<b>📊 数据统计:</b>
❤️ 点赞: <code>1234</code>
💬 评论: <code>56</code>
🔄 分享: <code>78</code>

<b>🔗 原链接:</b> <a href="https://v.douyin.com/xxx">查看原视频</a>
<b>📅 采集时间:</b> 2025-01-15 14:30:00

<i>🔍 数据来源: mxnzp API + Bot API</i>
```

## 🚨 常见问题解决

### Bot无法发送消息？
1. **检查Bot权限**
   - 确保Bot已加入频道/群组
   - 如果是频道，Bot需要管理员权限
   - 如果是群组，确保允许Bot发送消息

2. **验证Chat ID格式**
   - 私有频道/群组：负数格式 `-1001234567890`
   - 确保没有多余的字符或空格

3. **测试Bot Token**
   ```bash
   curl "https://api.telegram.org/bot<YOUR_TOKEN>/getMe"
   ```
   应该返回Bot信息

### API调用失败？
1. **检查Token格式** - 确保包含完整Token
2. **检查网络连接** - 确保能访问Telegram API
3. **查看错误信息** - Bot API会返回详细的错误描述

### 消息发送慢？
- 工作流已设置3秒延时避免频率限制
- Telegram Bot API限制：30条消息/秒
- 如果发送失败，考虑增加延时

## 🔒 安全建议

1. **保护Bot Token** - 不要在公开场合分享
2. **限制Bot权限** - 只授予必要的权限
3. **监控Bot活动** - 定期检查Bot的使用情况
4. **备份配置** - 保存好Token和Chat ID

## ✅ 测试步骤

1. **配置工作流**
   - 填入正确的Bot Token和Chat ID
   - 添加真实的抖音分享链接

2. **手动测试**
   - 运行工作流
   - 检查每个节点执行结果
   - 确认Telegram收到消息

3. **检查消息格式**
   - 验证HTML格式是否正确显示
   - 确认链接可以点击
   - 检查视频是否能正常播放

配置完成后，您就拥有了一个使用Bot API的完全自动化抖音视频采集和分发系统！
