# 📚 Notion小说 → DeepSeek学习模仿创作工作流

这个n8n工作流能够从你的Notion数据库读取小说样本，让DeepSeek AI学习其写作风格，然后模仿创作出同等水平的新小说。

## ✨ 功能特点

- 📖 **智能学习**：从Notion数据库读取多篇小说作为学习样本
- 🤖 **风格模仿**：DeepSeek深度分析写作风格、叙事手法、人物塑造等
- ✍️ **自动创作**：生成指定长度和类型的新小说
- 💾 **自动保存**：将生成的小说保存回Notion数据库
- 📱 **Telegram通知**：可选的创作完成通知（含预览）
- 🎯 **灵活配置**：支持自定义创作主题、类型、长度等

## 🚀 快速开始

### 1. 准备Notion数据库

#### 源数据库（存放参考小说）

创建一个Notion数据库，包含以下字段：

| 字段名 | 类型 | 说明 | 必需 |
|--------|------|------|------|
| 标题 | Title | 小说标题 | ✅ |
| 内容 | Text | 小说正文 | ✅ |
| 作者 | Text/Select | 作者名称 | ❌ |
| 类型 | Text/Select | 小说类型（如：科幻、爱情等） | ❌ |
| 标签 | Multi-select | 标签 | ❌ |
| 状态 | Text | 状态标记 | ❌ |

**重要提示**：
- 内容字段至少要有500字以上的小说，太短的会被自动过滤
- 建议准备3-10篇高质量的参考小说
- 小说风格越统一，生成效果越好

#### 目标数据库（存放生成的小说）

可以使用与源数据库相同的数据库，或创建一个新的数据库（字段结构相同）。

### 2. 获取必要的凭据

#### Notion Integration

1. 访问 https://www.notion.so/my-integrations
2. 点击"+ New integration"
3. 填写名称（如：DeepSeek Novel Generator）
4. 选择关联的workspace
5. 复制 **Internal Integration Token**（格式：`secret_xxxxx`）
6. 在Notion中，打开你的数据库页面
7. 点击右上角 "..." → "Connections" → 添加你的Integration
8. 复制数据库URL中的Database ID（32位字符）
   - 格式：`https://notion.so/{workspace}/{DATABASE_ID}?v=...`

#### DeepSeek API Key

1. 访问 https://platform.deepseek.com/
2. 注册/登录账号
3. 进入"API Keys"页面
4. 创建新的API Key
5. 复制保存（格式：`sk-xxxxx`）

**费用说明**：
- DeepSeek-Chat 价格非常便宜（约￥0.001/1K tokens）
- 生成一篇3000字小说大约消耗5000-10000 tokens
- 单次创作成本约 ￥0.01-0.02

#### Telegram Bot（可选）

如果需要通知功能：

1. 在Telegram中搜索 `@BotFather`
2. 发送 `/newbot` 创建机器人
3. 按提示设置名称，获取 **Bot Token**
4. 获取Chat ID：
   - 搜索 `@userinfobot`
   - 发送任意消息，获取你的Chat ID

### 3. 配置工作流

在n8n中导入 `notion_novel_deepseek_generator.json`，然后：

1. 打开 **"配置参数"** 节点
2. 修改以下配置：

```javascript
const config = {
  // ===== 必须配置 =====
  notionToken: 'secret_xxxxx',              // 你的Notion Token
  sourceNotionDatabaseId: 'xxxxxxxx',       // 源数据库ID
  deepseekApiKey: 'sk-xxxxx',               // DeepSeek API Key
  
  // ===== 可选配置 =====
  targetNotionDatabaseId: '',               // 目标数据库ID（留空则使用源数据库）
  
  // 学习配置
  learningSampleCount: 5,                   // 学习几篇小说（3-10篇推荐）
  minNovelLength: 500,                      // 最小字数（过滤太短的）
  maxNovelLength: 50000,                    // 最大字数（过长会截断）
  
  // 生成配置
  targetNovelLength: 3000,                  // 目标生成字数
  temperature: 0.8,                         // 创造性 (0.1-2.0)
  
  // 创作指引
  customPrompt: '写一个关于时间旅行的故事',  // 自定义要求
  genre: '科幻',                            // 指定类型
  theme: '友情',                            // 指定主题
  
  // Telegram通知（可选）
  telegramBotToken: '',                     // Bot Token
  telegramChatId: '',                       // Chat ID
  enableTelegramNotify: false               // 是否启用
};
```

3. **调整Notion字段映射**（如果你的字段名不同）：

```javascript
notionFields: {
  titleField: '标题',      // 改成你的标题字段名
  contentField: '内容',    // 改成你的内容字段名
  authorField: '作者',     // 改成你的作者字段名
  genreField: '类型',      // 改成你的类型字段名
  tagsField: '标签',       // 改成你的标签字段名
  statusField: '状态'      // 改成你的状态字段名
}
```

### 4. 运行工作流

1. 确保Notion数据库中已有至少3篇小说样本
2. 点击 **"手动触发"** 按钮
3. 等待执行完成（通常需要30-120秒）
4. 检查Notion数据库，查看生成的新小说

## 📊 工作流程图

```
手动触发
  ↓
配置参数
  ↓
读取Notion样本小说 (查询源数据库)
  ↓
解析样本小说 (提取标题、内容、作者等)
  ↓
DeepSeek生成小说 (AI学习并创作)
  ↓
解析生成结果 (提取标题和正文)
  ↓
保存到Notion (创建新页面)
  ↓
是否发送通知? (条件判断)
  ↓ (是)           ↓ (否)
发送Telegram通知    任务完成汇总
  ↓
任务完成汇总
```

## 🎯 高级配置

### 调整创作风格

在 **"配置参数"** 节点中：

```javascript
// 更保守、稳重的风格
temperature: 0.3,
topP: 0.9,

// 更大胆、创新的风格
temperature: 1.5,
topP: 0.98,
```

### 启用风格分析

```javascript
enableStyleAnalysis: true,  // DeepSeek会先分析风格再创作
```

这会让AI更深入地理解样本小说的特点，但会消耗更多tokens。

### 自定义创作要求

```javascript
customPrompt: '写一个发生在赛博朋克世界的侦探故事，主角是一个AI',
genre: '科幻',
theme: '人工智能',
```

### 生成多篇小说

如果想批量生成，可以添加循环节点：

1. 在"解析生成结果"和"保存到Notion"之间添加 **Loop Over Items** 节点
2. 设置循环次数
3. 每次循环会生成一篇新小说

### 定时自动运行

将"手动触发"节点替换为"Cron"节点：

```javascript
{
  "parameters": {
    "rule": {
      "interval": [
        {
          "field": "cronExpression",
          "value": "0 9 * * *"  // 每天早上9点
        }
      ]
    }
  }
}
```

## 🔧 故障排查

### 问题1：提示"未找到任何小说样本"

**原因**：
- Notion数据库为空
- Database ID错误
- Integration未添加到数据库

**解决**：
1. 检查Notion数据库中是否有内容
2. 确认Database ID正确（32位字符）
3. 在Notion中添加Integration权限

### 问题2：提示"DeepSeek未返回生成内容"

**原因**：
- API Key无效或余额不足
- 网络问题
- 请求超时

**解决**：
1. 检查DeepSeek账户余额
2. 验证API Key是否正确
3. 增加超时时间（在HTTP节点中设置）

### 问题3：生成的内容太短或质量不好

**原因**：
- 样本小说质量不高
- 样本数量太少
- 样本风格差异太大
- temperature参数不合适

**解决**：
1. 增加样本数量（5-10篇）
2. 确保样本小说都是高质量的
3. 选择风格相似的样本
4. 调整temperature参数（推荐0.7-1.0）
5. 使用自定义提示词明确要求

### 问题4：Notion保存失败

**原因**：
- 字段名不匹配
- 数据库结构不兼容
- 内容过长（超过Notion限制）

**解决**：
1. 检查`notionFields`配置是否与数据库匹配
2. 确保目标数据库有相应字段
3. 内容会自动分块处理，但如果还是失败，尝试减少`targetNovelLength`

### 问题5：执行超时

**原因**：
- 样本太多或太长
- 目标长度过大
- 网络延迟

**解决**：
1. 减少`learningSampleCount`（推荐5篇）
2. 减少`targetNovelLength`（推荐3000字）
3. 在工作流设置中增加`executionTimeout`

## 💡 使用技巧

### 1. 准备高质量样本

- ✅ 选择风格统一的小说
- ✅ 确保每篇都有完整的故事结构
- ✅ 长度适中（2000-10000字）
- ❌ 避免混合不同风格
- ❌ 避免碎片化的内容

### 2. 优化提示词

好的提示词示例：
```
写一个关于机器人觉醒自我意识的故事，要有悬疑感，
结局要出人意料但合理，人物心理描写要细腻
```

不好的提示词：
```
写个故事
```

### 3. 迭代改进

如果第一次生成效果不理想：
1. 调整temperature（降低=更保守，升高=更创新）
2. 增加样本数量
3. 添加更具体的提示词
4. 启用`enableStyleAnalysis`

### 4. 批量生成

如果需要大量小说：
1. 准备10-20篇高质量样本
2. 使用不同的`customPrompt`
3. 设置定时任务每天自动生成
4. 创建专门的"AI生成"数据库

### 5. 成本控制

- 每次生成约消耗5000-10000 tokens
- DeepSeek价格：~￥0.001/1K tokens
- 单篇成本：~￥0.01-0.02
- 如果批量生成，建议设置每日限额

## 📈 进阶应用

### 应用场景1：小说续写

修改提示词：
```javascript
customPrompt: '续写以下故事：[粘贴故事前半部分]'
```

### 应用场景2：风格转换

```javascript
customPrompt: '用现代都市的背景重写这个古代仙侠故事'
```

### 应用场景3：多角度创作

生成3个版本：
- 第一人称视角
- 第三人称全知视角
- 书信体

### 应用场景4：自动运营

1. 每天自动生成1-3篇小说
2. 通过Telegram发送预览
3. 人工筛选后发布到博客/公众号
4. 建立AI小说库

## 📝 API使用说明

### DeepSeek API

- 官网：https://platform.deepseek.com/
- 文档：https://platform.deepseek.com/docs
- 定价：https://platform.deepseek.com/docs#pricing

模型选择：
- `deepseek-chat`：通用对话模型，适合小说创作（推荐）
- `deepseek-coder`：代码模型，不适合文学创作

参数说明：
- `temperature`：0.1-2.0，控制随机性
- `top_p`：0-1，控制采样范围
- `max_tokens`：最大生成长度

### Notion API

- 官网：https://developers.notion.com/
- 文档：https://developers.notion.com/reference/intro
- 限制：每个请求最多100个结果

## 🎓 示例场景

### 场景1：网文作家辅助

**目标**：基于自己的已发表作品，生成新的章节大纲

**配置**：
```javascript
learningSampleCount: 10,        // 学习最近10章
targetNovelLength: 2000,        // 每章2000字
customPrompt: '续写下一章，情节要有转折',
enableOutlineGeneration: true
```

### 场景2：创意写作练习

**目标**：学习大师作品风格进行练习

**配置**：
```javascript
learningSampleCount: 5,
customPrompt: '模仿鲁迅的写作风格，写一篇现代社会讽刺小说',
temperature: 0.7,               // 较保守，更贴近原风格
```

### 场景3：IP衍生创作

**目标**：基于原作设定创作番外

**配置**：
```javascript
customPrompt: '使用原作的世界观和人物，创作一个发生在主线之前的前传故事',
preserveCharacterNames: true,
```

## 📚 相关资源

- [n8n官方文档](https://docs.n8n.io/)
- [Notion API文档](https://developers.notion.com/)
- [DeepSeek API文档](https://platform.deepseek.com/docs)
- [工作流演示视频](#)（待添加）

## 🤝 贡献

欢迎提交Issue和Pull Request！

## 📄 许可

MIT License

---

**创建时间**：2025年10月  
**版本**：v1.0  
**作者**：AI工作流爱好者

如有问题，欢迎在GitHub Issue中讨论！

