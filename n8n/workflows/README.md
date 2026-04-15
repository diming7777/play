# n8n 工作流合集

这个目录包含了多个实用的n8n工作流，涵盖内容抓取、AI创作、数据管理等场景。

## 📚 目录

- [AI小说生成器](#ai小说生成器) ⭐ **最新**
- [抖音视频工作流](#抖音视频工作流)
- [TikTok音乐工作流](#tiktok音乐工作流)
- [Notion工具](#notion工具)
- [其他工作流](#其他工作流)

---

## 🤖 AI小说生成器

### 功能概述
从Notion数据库读取小说样本，让DeepSeek AI学习其写作风格，然后模仿创作出同等水平的新小说。

### 核心功能
- ✅ 智能学习多篇小说样本
- ✅ DeepSeek深度分析写作风格
- ✅ 自动生成指定长度的新小说
- ✅ 质量控制和评分系统
- ✅ 批量生成支持
- ✅ Telegram通知

### 成本
- 单篇3000字小说：¥0.01-0.02
- 批量生成100篇：¥1-2
- 节省成本：99%以上

### 相关文件

| 文件 | 说明 | 适合对象 |
|------|------|---------|
| `notion_novel_deepseek_generator.json` | 基础版工作流 | 所有用户 |
| `notion_novel_deepseek_batch_generator.json` | 批量生成高级版 | 进阶用户 |
| `QUICK_START_Novel_Generator.md` | 5分钟快速开始 | 新手 |
| `README_Novel_DeepSeek_Generator.md` | 完整使用文档 | 所有用户 |
| `README_Novel_Generator_Overview.md` | 项目总览 | 所有用户 |
| `novel_generator_config_template.js` | 配置模板 | 所有用户 |

### 快速开始
```bash
# 1. 准备Notion数据库（添加3-5篇小说样本）
# 2. 获取Notion Token和Database ID
# 3. 获取DeepSeek API Key（https://platform.deepseek.com/）
# 4. 导入工作流到n8n
# 5. 配置3个必填项并运行
```

📖 详细教程：[QUICK_START_Novel_Generator.md](./QUICK_START_Novel_Generator.md)

### 应用场景
- 📝 网文作家辅助创作
- 🎨 创意写作练习
- 📱 内容营销自动化
- 🎬 IP衍生作品创作
- 🌍 多语言改写

---

## 📱 抖音视频工作流

### 基础工作流

#### `douyin_simple_mxnzp_to_telegram.json`
**最简单**：抖音分享链接 → Telegram
- 无需环境变量
- 使用mxnzp API
- 适合快速测试

#### `douyin_mxnzp_to_telegram.json`
抖音 → Notion → Telegram（使用mxnzp API）
- 使用环境变量管理配置
- 自动保存到Notion
- Telegram通知

#### `douyin_douyinapi_to_notion_telegram.json`
抖音 → Notion → Telegram（使用DouyinApi）
- 支持关键词搜索
- 支持用户主页抓取
- 详细的视频信息
- 需要自建DouyinApi服务

📖 详细教程：[README_DouyinApi_Integration.md](./README_DouyinApi_Integration.md)

### 高级工作流

#### `douyin_mxnzp_auto_to_notion_telegram.json`
自动化抖音视频抓取
- 定时执行
- 批量处理
- 去重功能

#### `douyin_mxnzp_botapi_to_notion_telegram.json`
Telegram Bot API集成
- 支持Bot命令
- 交互式操作

#### `douyin_to_telegram_legacy.json` / `douyin_to_telegram.json`
旧版工作流（保留用于参考）

### 相关文档
- [DouyinApi集成指南](./README_DouyinApi_Integration.md)
- [mxnzp API使用说明](./README_mxnzp_usage.md)
- [Bot API设置指南](./README_Bot_API_Setup.md)
- [快速开始指南](./QUICK_START_GUIDE.md)

---

## 🎵 TikTok音乐工作流

### `tiktok_trending_music_to_notion.json`
TikTok热门音乐 → Notion
- 自动抓取热门音乐
- 保存到Notion数据库
- 支持筛选和去重
- 可选Telegram通知

### `simple_music_to_notion.json`
简化版音乐收集

### `tiktok 抓取热门视频.json`
TikTok热门视频抓取

### 相关文档
- [TikTok音乐抓取设置](./README_TikTok_Music_Setup.md)

---

## 📊 Notion工具

### `notion_duplicate_remover.json`
Notion数据库去重工具
- 自动检测重复记录
- 支持自定义去重规则
- 批量删除/合并

📖 详细教程：[README_Notion_Duplicate_Remover.md](./README_Notion_Duplicate_Remover.md)

---

## 🎨 其他工作流

### `复刻抖音爆款视频.json`
分析并复刻爆款视频
- 数据分析
- 创意提取
- 脚本生成

### `daily_news_to_comic_douyin.json`
新闻 → 漫画 → 抖音
- AI生成漫画
- 自动发布

---

## 🚀 通用快速开始

### 前置要求
- [n8n](https://n8n.io/) 已安装
- Notion账号（大部分工作流需要）
- 相应的API密钥

### 导入工作流
```bash
# 1. 下载所需的 .json 文件
# 2. 在n8n中点击 "Import from File"
# 3. 选择下载的文件
# 4. 根据提示配置参数
```

### 配置凭据

#### Notion
1. 访问 https://www.notion.so/my-integrations
2. 创建新的Integration
3. 复制Token（格式：`secret_xxxxx`）
4. 在Notion中将Integration添加到目标数据库

#### Telegram
1. 搜索 @BotFather
2. 发送 `/newbot` 创建机器人
3. 记录Bot Token
4. 获取Chat ID（通过@userinfobot）

#### DeepSeek（AI创作需要）
1. 访问 https://platform.deepseek.com/
2. 注册并创建API Key
3. 充值（最低10元，实际使用成本极低）

---

## 📖 文档索引

### 快速开始指南
- [QUICK_START_GUIDE.md](./QUICK_START_GUIDE.md) - DouyinApi快速开始
- [QUICK_START_Novel_Generator.md](./QUICK_START_Novel_Generator.md) - AI小说生成器快速开始

### 详细文档
- [README_DouyinApi_Integration.md](./README_DouyinApi_Integration.md) - DouyinApi集成
- [README_mxnzp_usage.md](./README_mxnzp_usage.md) - mxnzp API使用
- [README_Bot_API_Setup.md](./README_Bot_API_Setup.md) - Telegram Bot设置
- [README_TikTok_Music_Setup.md](./README_TikTok_Music_Setup.md) - TikTok音乐抓取
- [README_Notion_Duplicate_Remover.md](./README_Notion_Duplicate_Remover.md) - Notion去重工具
- [README_Novel_DeepSeek_Generator.md](./README_Novel_DeepSeek_Generator.md) - AI小说生成器完整文档
- [README_Novel_Generator_Overview.md](./README_Novel_Generator_Overview.md) - AI小说生成器总览

### 配置模板
- [novel_generator_config_template.js](./novel_generator_config_template.js) - AI小说生成器配置模板

---

## 💡 使用建议

### 新手推荐路径
1. **第一个工作流**：`douyin_simple_mxnzp_to_telegram.json`
   - 最简单，无需复杂配置
   - 快速体验n8n工作流

2. **第二个工作流**：`notion_novel_deepseek_generator.json`
   - 体验AI能力
   - 学习Notion集成

3. **进阶工作流**：批量处理和自动化
   - `douyin_mxnzp_auto_to_notion_telegram.json`
   - `notion_novel_deepseek_batch_generator.json`

### 实际应用场景

#### 内容创作者
```
抖音视频 → Notion管理 → 数据分析 → 内容创作
     ↓
AI小说生成 → 质量筛选 → 发布到平台
```

#### 运营团队
```
热点监控 → 内容收集 → 自动创作 → 多平台分发
```

#### 个人博主
```
灵感收集 → AI辅助创作 → Notion管理 → 定时发布
```

---

## 🔧 故障排查

### 常见问题

#### 1. 工作流导入失败
- 确保n8n版本 >= 0.200.0
- 检查JSON文件完整性
- 清除浏览器缓存

#### 2. API调用失败
- 验证API Key是否正确
- 检查账户余额
- 确认网络连接

#### 3. Notion集成问题
- Integration是否添加到数据库
- Token是否正确
- 数据库字段是否匹配

#### 4. Telegram发送失败
- Bot Token是否正确
- Chat ID是否正确
- 机器人是否在群组中

### 调试技巧
1. 使用n8n的"Execute Node"功能测试单个节点
2. 查看执行日志（Executions面板）
3. 添加Function节点打印中间数据
4. 使用Postman测试API端点

---

## 🌟 最佳实践

### 1. 配置管理
```javascript
// 使用环境变量存储敏感信息
const config = {
  notionToken: $env.NOTION_TOKEN,
  apiKey: $env.DEEPSEEK_API_KEY
};
```

### 2. 错误处理
- 添加错误捕获节点
- 设置重试机制
- 记录失败日志

### 3. 性能优化
- 批量处理数据
- 添加请求延迟
- 使用缓存机制

### 4. 成本控制
- 监控API使用量
- 设置每日限额
- 优化提示词降低token消耗

---

## 📊 工作流对比

| 工作流 | 难度 | 成本 | 自动化程度 | 推荐场景 |
|--------|------|------|-----------|---------|
| `douyin_simple_mxnzp_to_telegram` | ⭐ | 免费 | 手动 | 快速测试 |
| `notion_novel_deepseek_generator` | ⭐⭐ | ¥0.01/篇 | 半自动 | AI创作 |
| `notion_novel_deepseek_batch_generator` | ⭐⭐⭐ | ¥0.01/篇 | 全自动 | 批量生产 |
| `douyin_mxnzp_auto_to_notion_telegram` | ⭐⭐⭐ | 免费 | 全自动 | 内容收集 |
| `tiktok_trending_music_to_notion` | ⭐⭐ | 免费* | 全自动 | 音乐监控 |

*部分API可能需要付费

---

## 🤝 贡献

欢迎贡献新的工作流和改进建议！

**贡献方式**：
1. Fork本项目
2. 创建新的工作流
3. 编写使用文档
4. 提交Pull Request

**贡献内容**：
- 新的工作流
- 文档改进
- Bug修复
- 最佳实践分享

---

## 📄 许可

MIT License

---

## 🙏 致谢

感谢以下项目和服务：
- [n8n](https://n8n.io/) - 强大的工作流自动化平台
- [Notion](https://notion.so/) - 优秀的知识管理工具
- [DeepSeek](https://deepseek.com/) - 高性价比的AI服务
- [DouyinApi](https://github.com/ay1234567895/DouyinApi) - 抖音API服务
- [mxnzp](https://www.mxnzp.com/) - 免费API服务

---

## 📞 支持

如有问题：
1. 查看对应的README文档
2. 在GitHub提交Issue
3. 加入n8n社区讨论

---

**最后更新**：2025年10月  
**工作流数量**：15+  
**文档语言**：简体中文

---

## 🗺️ 快速导航

| 我想... | 推荐工作流 | 文档链接 |
|---------|-----------|---------|
| 快速体验n8n | `douyin_simple_mxnzp_to_telegram.json` | [快速开始](./QUICK_START_GUIDE.md) |
| AI创作小说 | `notion_novel_deepseek_generator.json` | [AI小说生成器](./QUICK_START_Novel_Generator.md) |
| 批量生成内容 | `notion_novel_deepseek_batch_generator.json` | [完整文档](./README_Novel_DeepSeek_Generator.md) |
| 抓取抖音视频 | `douyin_douyinapi_to_notion_telegram.json` | [DouyinApi集成](./README_DouyinApi_Integration.md) |
| 收集热门音乐 | `tiktok_trending_music_to_notion.json` | [TikTok音乐](./README_TikTok_Music_Setup.md) |
| 管理Notion数据 | `notion_duplicate_remover.json` | [去重工具](./README_Notion_Duplicate_Remover.md) |

---

开始你的自动化之旅吧！🚀✨

