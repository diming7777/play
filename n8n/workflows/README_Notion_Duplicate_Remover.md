# Notion数据库去重工具使用说明

## 🎯 功能概述

这个n8n工作流专门用于清理Notion数据库中的重复记录。支持根据指定字段去重，可以灵活配置去重策略和安全模式。

## ✨ 主要特性

- **智能去重**: 支持单字段或多字段组合去重
- **灵活策略**: 可选择保留最早记录或最新记录
- **安全模式**: 预览模式让您先查看哪些记录会被删除
- **批量处理**: 自动处理分页，支持大量数据
- **详细报告**: 提供完整的执行分析和结果报告
- **错误处理**: 完善的错误处理和重试机制

## 📋 使用步骤

### 1. 导入工作流

将 `notion_duplicate_remover.json` 文件导入到您的n8n实例中。

### 2. 配置参数

在"配置去重参数"节点中，修改以下配置：

```javascript
const config = {
  // Notion 配置
  notionToken: 'YOUR_NOTION_TOKEN',              // ✏️ 填写您的Notion Integration Token
  notionDatabaseId: 'YOUR_DATABASE_ID',          // ✏️ 填写您的Notion数据库ID
  
  // 去重配置 - 专门针对视频链接去重
  deduplication: {
    keyField: '视频链接',          // 根据视频链接字段去重（避免重复采集相同视频）
    strategy: 'keep_last',        // 'keep_first'=保留最早记录, 'keep_last'=保留最新记录
    caseSensitive: false,         // 是否区分大小写（URL通常不区分）
    ignoreWhitespace: true,       // 是否忽略空白字符（建议开启）
    multiFieldKey: null,          // 多字段去重，例如：['视频链接', '标题'] 或 null
    dryRun: true                  // ⚠️ 安全模式：true=仅预览, false=实际删除
  }
};
```

### 3. 获取必要凭证

#### Notion Integration Token
1. 访问 https://www.notion.so/my-integrations
2. 点击"New integration"
3. 填写integration名称，选择workspace
4. 复制生成的"Internal Integration Token"

#### Notion数据库ID
1. 打开您的Notion数据库
2. 点击右上角的"Share"按钮
3. 复制链接，数据库ID是URL中的32位字符串
4. 例如：`https://notion.so/myworkspace/数据库名-26f73f82392480a596677f4654335a3f0`
   数据库ID就是：`26f73f82392480a596677f4654335a3f0`

#### 给Integration权限
1. 在Notion数据库页面，点击右上角的"..."
2. 选择"Add connections"
3. 搜索并添加您刚创建的integration

### 4. 配置去重字段

本工具已预配置为根据"视频链接"字段去重，这样可以避免重复采集相同的视频。

如需修改去重字段，确保`keyField`设置为您数据库中实际存在的属性名称。支持的字段类型：

- **文本类型**: `title`, `rich_text`, `url`, `email`, `phone_number`
- **数字类型**: `number`
- **选择类型**: `select`, `multi_select`
- **日期类型**: `date`
- **布尔类型**: `checkbox`

### 5. 选择去重策略

- **`keep_first`**: 保留最早创建的记录，删除后来的重复项
- **`keep_last`**: 保留最后编辑的记录，删除较早的重复项

### 6. 安全执行

**首次使用强烈建议启用安全模式！**

```javascript
dryRun: true  // 仅预览，不会实际删除任何记录
```

运行工作流后，查看执行日志，确认要删除的记录是否正确。

### 7. 实际执行

确认预览结果无误后，修改配置：

```javascript
dryRun: false  // 实际执行删除操作
```

再次运行工作流进行实际的去重操作。

## 💡 视频链接去重场景

### 典型使用场景
- **抖音/TikTok采集**: 避免重复采集相同的视频内容
- **视频数据库清理**: 清理重复的视频记录
- **内容去重**: 确保每个视频链接只保存一次

### 去重策略建议
- **`keep_last`**: 保留最新采集的记录（推荐），因为最新记录可能包含更准确的数据
- **`keep_first`**: 保留最早采集的记录，适合需要保留原始采集时间的场景

### URL链接处理特性
- 自动忽略URL中的空白字符
- 不区分大小写（caseSensitive: false）
- 支持各种视频平台的链接格式

## 🔧 高级配置

### 多字段组合去重

如果需要根据多个字段的组合来判断重复（例如：相同视频链接+相同标题）：

```javascript
deduplication: {
  keyField: null,                        // 设为null
  multiFieldKey: ['视频链接', '标题'],    // 视频链接和标题都相同才算重复
  // 或者：['视频链接', '作者'] - 相同链接和作者才算重复
  // ... 其他配置
}
```

### 文本匹配选项

```javascript
deduplication: {
  caseSensitive: false,      // false: "Hello"和"hello"视为相同
  ignoreWhitespace: true,    // true: "Hello "和"Hello"视为相同
  // ... 其他配置
}
```

## 📊 执行报告说明

工作流执行后会生成详细报告，包含：

### 数据分析结果
- 总记录数
- 唯一键数量
- 重复组数量
- 待处理记录数
- 无效记录数

### 执行结果
- 成功删除的记录数
- 删除失败的记录数
- 详细的失败原因

### 重复项详情
- 每个重复组的具体信息
- 哪些记录被保留，哪些被删除
- 记录的创建和编辑时间

## ⚠️ 注意事项

1. **备份数据**: 执行去重前请备份重要数据
2. **测试环境**: 建议先在测试数据库上验证配置
3. **权限检查**: 确保Integration有对应数据库的编辑权限
4. **字段名称**: 字段名必须与Notion数据库中的属性名完全一致
5. **频率限制**: 工具已内置延时机制，避免触发Notion API频率限制

## 🐛 常见问题

### 1. "字段值为空或无效"
- 检查`keyField`是否在数据库中存在
- 确认字段名称拼写正确（区分大小写）
- 某些记录的该字段可能为空

### 2. "删除失败"
- 检查Integration权限
- 确认数据库ID正确
- 可能存在API频率限制，工具会自动重试

### 3. "没有发现重复项"
- 检查去重配置是否正确
- 查看`caseSensitive`和`ignoreWhitespace`设置
- 确认数据确实存在重复

### 4. Token权限错误
- 重新检查Integration设置
- 确认已将Integration添加到对应数据库
- 检查Token是否复制完整

## 🚀 执行建议

1. **第一次使用**: 
   ```javascript
   dryRun: true
   ```

2. **小批量测试**:
   先在少量数据上测试配置

3. **观察日志**:
   仔细查看控制台输出的详细分析

4. **确认后执行**:
   ```javascript
   dryRun: false
   ```

5. **定期维护**:
   可以定期运行此工具保持数据库整洁

## 📈 性能说明

- 支持处理大量数据（自动分页处理）
- 批量删除机制减少API调用次数
- 内置延时避免频率限制
- 最多处理50页数据（可修改`maxPages`参数）

---

## 🎯 针对您的抖音采集场景

本工具已专门配置用于您的抖音视频采集去重需求：
- ✅ **去重字段**: 已设置为"视频链接"
- ✅ **保留策略**: 保留最新记录（keep_last）
- ✅ **安全模式**: 默认启用预览模式
- ✅ **URL处理**: 已优化URL链接匹配逻辑

**使用流程**:
1. 导入工作流到n8n
2. 填写您的Notion Token和数据库ID
3. 先运行预览模式查看要删除的重复视频
4. 确认无误后关闭安全模式执行实际删除

**联系支持**: 如有问题请检查n8n执行日志中的详细错误信息。
