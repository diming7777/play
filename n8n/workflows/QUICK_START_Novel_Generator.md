# 🚀 DeepSeek小说生成器 - 5分钟快速开始

## 第一步：准备Notion数据库 (2分钟)

### 创建源数据库

1. 在Notion中创建一个新的数据库页面
2. 添加以下字段：

| 字段名 | 类型 |
|--------|------|
| 标题 | Title |
| 内容 | Text |
| 作者 | Text |
| 类型 | Text |

3. 添加至少3篇小说样本（每篇500字以上）

**示例数据**：

| 标题 | 内容 | 作者 | 类型 |
|------|------|------|------|
| 时光倒流 | （完整小说内容2000字...） | 张三 | 科幻 |
| 月下独酌 | （完整小说内容3000字...） | 李四 | 文学 |
| 星际迷航 | （完整小说内容2500字...） | 王五 | 科幻 |

### 获取Database ID

1. 打开你的Notion数据库页面
2. 复制浏览器地址栏的URL
3. 提取Database ID（32位字符）

```
https://www.notion.so/workspace/26f73f82392480a596677f4654335a3f0?v=...
                                └─────────────────────────┘
                                    这就是Database ID
```

## 第二步：获取API凭据 (2分钟)

### Notion Token

1. 访问：https://www.notion.so/my-integrations
2. 点击 **"+ New integration"**
3. 填写名称：`Novel Generator`
4. 选择你的workspace
5. 点击 **Submit**
6. 复制 **Internal Integration Token**（以`secret_`开头）
7. 回到Notion数据库页面
8. 点击右上角 **"..."** → **"Connections"** → 添加你刚创建的integration

### DeepSeek API Key

1. 访问：https://platform.deepseek.com/
2. 注册/登录
3. 点击 **"API Keys"**
4. 点击 **"Create API Key"**
5. 复制API Key（以`sk-`开头）
6. 充值最少10元即可使用（实际每次使用约0.01-0.02元）

## 第三步：配置工作流 (1分钟)

1. 在n8n中导入 `notion_novel_deepseek_generator.json`
2. 打开 **"配置参数"** 节点
3. 只需修改这3项：

```javascript
const config = {
  // 必填项（修改这3个）
  notionToken: 'secret_你的Notion_Token',
  sourceNotionDatabaseId: '你的32位Database_ID',
  deepseekApiKey: 'sk-你的DeepSeek_API_Key',
  
  // 其他保持默认即可
  // ...
};
```

4. 保存

## 第四步：运行测试 (1分钟)

1. 点击 **"手动触发"** 按钮
2. 等待30-60秒
3. 检查执行日志
4. 查看Notion数据库，应该能看到新生成的小说！

## ✅ 完成！

现在你应该在Notion中看到一篇AI生成的新小说了！

---

## 📌 常见问题

### Q1: 为什么提示"未找到任何小说样本"？

**A:** 检查：
- Notion数据库中是否有数据
- Database ID是否正确（32位）
- Integration是否已添加到数据库

### Q2: 提示"DeepSeek API错误"？

**A:** 检查：
- API Key是否正确
- 账户是否有余额（至少充值10元）
- 是否可以访问DeepSeek网站（需要网络）

### Q3: 生成的小说质量不好？

**A:** 尝试：
- 增加样本数量（改为8-10篇）
- 提高样本质量（每篇至少2000字）
- 添加自定义提示词

```javascript
customPrompt: '写一个关于人工智能觉醒的科幻故事，要有悬念和反转',
```

### Q4: 想定期自动生成怎么办？

**A:** 将"手动触发"节点替换为"Cron"节点：

```javascript
{
  "parameters": {
    "rule": {
      "interval": [
        {
          "field": "cronExpression",
          "value": "0 9 * * *"  // 每天早上9点自动运行
        }
      ]
    }
  }
}
```

---

## 🎯 下一步

掌握基础后，可以尝试：

1. **启用Telegram通知**：每次生成后自动通知你
2. **自定义创作要求**：指定题材、风格、主题
3. **批量生成**：添加循环节点生成多篇
4. **定时任务**：设置每天自动生成

详细教程请查看：[README_Novel_DeepSeek_Generator.md](./README_Novel_DeepSeek_Generator.md)

---

**问题反馈**：如遇到问题，请查看详细文档或提交Issue

祝创作愉快！📚✨

