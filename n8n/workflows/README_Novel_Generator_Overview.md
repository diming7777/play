# 📚 AI小说生成器完整项目

## 项目简介

这是一个基于n8n工作流的AI小说生成系统，能够从Notion数据库读取小说样本，让DeepSeek AI学习其写作风格，然后模仿创作出同等水平的新小说。

### 核心功能

- ✅ 从Notion读取多篇小说作为学习样本
- ✅ DeepSeek深度分析写作风格、叙事手法、人物塑造
- ✅ 自动生成指定长度和类型的新小说
- ✅ 将生成的小说保存回Notion数据库
- ✅ 可选的Telegram通知功能
- ✅ 支持自定义创作主题、类型、长度

### 成本优势

- 💰 **极低成本**：每生成一篇3000字小说仅需 ¥0.01-0.02
- ⚡ **高效快速**：30-60秒即可生成一篇完整小说
- 🎯 **质量可控**：通过调整参数控制风格和创意度
- 🔄 **可批量化**：支持定时任务自动化生成

---

## 📁 项目文件

### 1. 核心工作流
**文件**：`notion_novel_deepseek_generator.json`  
**说明**：完整的n8n工作流定义文件，包含9个节点

**工作流节点**：
```
1. 手动触发 (Manual Trigger)
2. 配置参数 (Function)
3. 读取Notion样本小说 (HTTP Request)
4. 解析样本小说 (Function)
5. DeepSeek生成小说 (HTTP Request)
6. 解析生成结果 (Function)
7. 保存到Notion (HTTP Request)
8. 是否发送通知? (IF)
9. 发送Telegram通知 (HTTP Request)
10. 任务完成汇总 (Function)
```

### 2. 详细文档
**文件**：`README_Novel_DeepSeek_Generator.md`  
**说明**：完整的使用文档，包含：
- 功能特点详解
- 完整配置指南
- 故障排查
- 高级应用场景
- API使用说明

**适合对象**：需要详细了解每个功能和配置的用户

### 3. 快速开始指南
**文件**：`QUICK_START_Novel_Generator.md`  
**说明**：5分钟快速上手指南
- 4个简单步骤
- 常见问题FAQ
- 最小化配置

**适合对象**：想快速体验的新手用户

### 4. 配置模板
**文件**：`novel_generator_config_template.js`  
**说明**：详细注释的配置模板
- 每个参数的详细说明
- 多个实际配置示例
- 最佳实践建议

**适合对象**：需要自定义配置的用户

### 5. 项目总览（本文档）
**文件**：`README_Novel_Generator_Overview.md`  
**说明**：项目整体介绍和文件导航

---

## 🚀 快速开始（3步）

### 步骤1：准备工作（5分钟）

```
1. 创建Notion数据库，添加字段：标题、内容、作者、类型
2. 在数据库中添加3-5篇小说样本（每篇500字以上）
3. 获取Notion Token和Database ID
4. 注册DeepSeek账号，获取API Key
```

📖 详细步骤：见 [QUICK_START_Novel_Generator.md](./QUICK_START_Novel_Generator.md)

### 步骤2：导入配置（2分钟）

```
1. 在n8n中导入 notion_novel_deepseek_generator.json
2. 打开"配置参数"节点
3. 填写3个必填项：
   - notionToken
   - sourceNotionDatabaseId
   - deepseekApiKey
```

📝 配置模板：见 [novel_generator_config_template.js](./novel_generator_config_template.js)

### 步骤3：运行测试（1分钟）

```
1. 点击"手动触发"按钮
2. 等待执行完成（30-60秒）
3. 查看Notion数据库中的新小说
```

✅ 完成！

---

## 📊 使用流程图

```
用户操作
   │
   ├─> 准备Notion数据库（添加样本小说）
   │
   ├─> 获取API凭据（Notion + DeepSeek）
   │
   ├─> 配置n8n工作流
   │
   └─> 触发执行
         │
         ├─> n8n读取Notion样本
         │
         ├─> 发送给DeepSeek AI
         │      │
         │      ├─> AI分析写作风格
         │      │
         │      └─> AI生成新小说
         │
         ├─> n8n解析AI响应
         │
         ├─> n8n保存到Notion
         │
         └─> (可选) Telegram通知
               │
               └─> 完成！
```

---

## 🎯 应用场景

### 场景1：网文作家辅助
**需求**：每天需要产出大量章节  
**方案**：设置定时任务，每天自动生成2-3章  
**效果**：节省80%构思时间，提高产量

**配置示例**：
```javascript
learningSampleCount: 10,  // 学习最近10章
targetNovelLength: 2000,  // 每章2000字
customPrompt: '续写下一章，情节要有转折',
```

### 场景2：创意写作练习
**需求**：学习大师风格进行练习  
**方案**：导入大师作品作为样本，模仿创作  
**效果**：快速掌握不同写作风格

**配置示例**：
```javascript
learningSampleCount: 5,
customPrompt: '模仿鲁迅的写作风格，写一篇现代社会讽刺小说',
temperature: 0.7,  // 较保守，更贴近原风格
```

### 场景3：内容营销
**需求**：公众号/博客需要持续输出  
**方案**：每周生成3-5篇故事类软文  
**效果**：保持内容更新频率，降低成本

**配置示例**：
```javascript
learningSampleCount: 5,
targetNovelLength: 1500,
customPrompt: '写一个职场故事，自然融入产品使用场景',
```

### 场景4：IP衍生创作
**需求**：基于现有IP创作番外、前传  
**方案**：使用原作章节作为样本  
**效果**：保持世界观和人物一致性

**配置示例**：
```javascript
customPrompt: '使用原作的世界观和人物，创作一个发生在主线之前的前传故事',
preserveCharacterNames: true,
```

### 场景5：多语言翻译改写
**需求**：将外文小说改写为中文原创  
**方案**：学习中文小说风格，重新演绎外文故事  
**效果**：避免翻译腔，更符合中文阅读习惯

---

## 💰 成本分析

### DeepSeek API定价

| 服务 | 价格 | 说明 |
|------|------|------|
| DeepSeek-Chat | ¥0.001/1K tokens | 推荐使用 |
| DeepSeek-Coder | ¥0.001/1K tokens | 不推荐（专注代码） |

### 实际使用成本

| 场景 | Tokens消耗 | 单次成本 | 月度成本（按30次） |
|------|-----------|---------|-------------------|
| 生成1篇3000字小说 | 5,000-10,000 | ¥0.01-0.02 | ¥0.3-0.6 |
| 生成1篇5000字小说 | 8,000-15,000 | ¥0.02-0.03 | ¥0.6-0.9 |
| 批量生成10篇 | 50,000-100,000 | ¥0.1-0.2 | ¥3-6 |
| 每天自动生成1篇 | 150,000-300,000/月 | - | ¥0.3-0.6 |

**对比人工成本**：
- 人工写作3000字：2-4小时，成本¥100-300
- AI生成3000字：30-60秒，成本¥0.01-0.02
- **节省成本：99%以上**

---

## 🔧 技术架构

### 技术栈

```
┌─────────────────┐
│   用户界面      │
│   (n8n UI)      │
└────────┬────────┘
         │
┌────────▼────────┐
│  n8n工作流引擎  │
└────────┬────────┘
         │
    ┌────┴────┐
    │         │
┌───▼──┐  ┌──▼────┐
│Notion│  │DeepSeek│
│ API  │  │  API   │
└──────┘  └────────┘
```

### 数据流

```
1. Notion Database (样本小说)
   ↓
2. n8n查询API
   ↓
3. Function节点解析
   ↓
4. 构建Prompt
   ↓
5. DeepSeek API请求
   ↓
6. AI生成响应
   ↓
7. Function节点解析
   ↓
8. Notion API创建页面
   ↓
9. 保存完成
```

### 关键技术点

1. **Notion API集成**
   - Database Query API
   - Pages Create API
   - Rich Text处理（分块）

2. **DeepSeek API调用**
   - Chat Completions API
   - 提示词工程（Prompt Engineering）
   - 参数调优（temperature, top_p）

3. **数据处理**
   - JSON解析和转换
   - 文本分块和合并
   - 错误处理和重试

4. **工作流设计**
   - 模块化节点设计
   - 条件判断（IF节点）
   - 日志和监控

---

## 📈 性能指标

### 响应时间

| 操作 | 时间 |
|------|------|
| Notion读取样本 | 2-5秒 |
| DeepSeek生成 | 20-40秒 |
| Notion保存 | 2-3秒 |
| Telegram通知 | 1-2秒 |
| **总计** | **30-60秒** |

### 质量评估

| 指标 | 说明 | 提升方法 |
|------|------|---------|
| 风格相似度 | 与样本风格的匹配程度 | 增加样本数量，启用风格分析 |
| 情节连贯性 | 故事逻辑是否合理 | 启用大纲生成 |
| 创新性 | 是否有新颖的内容 | 提高temperature |
| 文学性 | 语言表达质量 | 使用高质量样本 |

---

## 🛡️ 安全建议

### API密钥安全

```
✅ 使用环境变量存储API Key
✅ 定期更换API Key
✅ 不要将配置文件提交到公开仓库
✅ 为不同项目使用不同的API Key
✅ 设置API使用量告警
```

### Notion权限控制

```
✅ 只授予必要的数据库权限
✅ 使用专用Integration，不要用个人Token
✅ 定期检查Integration访问日志
✅ 敏感内容使用独立数据库
```

### 成本控制

```
✅ 设置DeepSeek账户余额告警
✅ 监控每日API调用量
✅ 对定时任务设置执行上限
✅ 测试时使用较小的targetNovelLength
```

---

## 🔍 常见问题

### Q1: 生成的小说质量不稳定？

**原因分析**：
- 样本质量参差不齐
- temperature设置不当
- 样本数量太少

**解决方案**：
```javascript
// 1. 增加高质量样本
learningSampleCount: 8-10,

// 2. 启用风格分析
enableStyleAnalysis: true,

// 3. 调整temperature
temperature: 0.7-0.9,  // 根据需求调整

// 4. 添加明确的创作要求
customPrompt: '详细的创作要求...',
```

### Q2: 如何实现连载小说的续写？

**方案1：手动续写**
```javascript
customPrompt: '续写以下故事的下一章节：[粘贴前文]',
```

**方案2：自动续写**
- 在"解析样本小说"节点中，自动读取最新章节
- 在prompt中加入"续写下一章"的指令
- 设置定时任务每天自动生成

### Q3: 如何批量生成多篇小说？

在"解析生成结果"和"保存到Notion"之间添加**Loop Over Items**节点：

```javascript
// 在配置中设置
generateCount: 10,  // 生成10篇

// 添加循环节点
{
  "parameters": {
    "options": {
      "loopCount": "={{$json.generateCount}}"
    }
  },
  "type": "n8n-nodes-base.splitInBatches"
}
```

### Q4: 如何定时自动生成？

将"手动触发"替换为"Cron"节点：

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
  },
  "type": "n8n-nodes-base.cron"
}
```

### Q5: DeepSeek API报错怎么办？

**常见错误**：

| 错误代码 | 原因 | 解决方案 |
|---------|------|---------|
| 401 | API Key无效 | 检查API Key是否正确 |
| 429 | 请求过于频繁 | 增加请求间隔 |
| 500 | 服务器错误 | 稍后重试 |
| timeout | 请求超时 | 增加超时时间 |

---

## 📚 学习资源

### 官方文档

- [n8n官方文档](https://docs.n8n.io/)
- [Notion API文档](https://developers.notion.com/)
- [DeepSeek API文档](https://platform.deepseek.com/docs)

### 相关教程

- [n8n工作流基础教程](#)
- [Notion API快速入门](#)
- [DeepSeek提示词工程](#)
- [AI小说创作技巧](#)

### 社区支持

- [n8n中文社区](#)
- [DeepSeek开发者论坛](#)
- [项目GitHub仓库](#)

---

## 🚧 未来规划

### v1.1（计划中）
- [ ] 支持多模型切换（OpenAI, Claude, 文心一言等）
- [ ] 增加小说质量评分功能
- [ ] 支持自定义写作模板
- [ ] 增加A/B测试功能（生成多个版本）

### v1.2（计划中）
- [ ] 可视化配置界面
- [ ] 小说数据分析面板
- [ ] 自动优化参数建议
- [ ] 支持图片插图生成

### v2.0（规划中）
- [ ] Web界面管理后台
- [ ] 多用户支持
- [ ] 小说版本管理
- [ ] 协作编辑功能

---

## 🤝 贡献指南

欢迎提交Issue和Pull Request！

**贡献方向**：
- 🐛 Bug修复
- ✨ 新功能开发
- 📝 文档改进
- 🌍 多语言支持
- 🎨 界面优化

---

## 📄 许可证

MIT License

---

## 👨‍💻 作者

AI工作流爱好者

**联系方式**：
- GitHub: [你的GitHub](#)
- Email: [你的邮箱]
- Telegram: [@你的用户名]

---

## 🙏 致谢

感谢以下项目和服务：
- [n8n](https://n8n.io/) - 强大的工作流自动化平台
- [Notion](https://notion.so/) - 优秀的知识管理工具
- [DeepSeek](https://deepseek.com/) - 高性价比的AI服务

---

**最后更新**：2025年10月  
**版本**：v1.0  
**文档语言**：简体中文

---

## 📖 文档导航

| 文档 | 适合对象 | 阅读时间 |
|------|---------|---------|
| [快速开始](./QUICK_START_Novel_Generator.md) | 新手用户 | 5分钟 |
| [完整文档](./README_Novel_DeepSeek_Generator.md) | 进阶用户 | 30分钟 |
| [配置模板](./novel_generator_config_template.js) | 所有用户 | 10分钟 |
| [项目总览](./README_Novel_Generator_Overview.md) | 所有用户 | 10分钟 |

**建议阅读顺序**：
1. 新手：快速开始 → 配置模板 → 完整文档
2. 进阶：配置模板 → 完整文档 → 项目总览

---

祝你使用愉快！如有问题欢迎反馈。📚✨

