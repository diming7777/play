// ========================
// DeepSeek 小说创作配置模板
// ========================
// 复制此文件内容到 n8n 工作流的"配置参数"节点

const config = {
  // ==========================================
  // 【必填】基础配置
  // ==========================================
  
  // Notion Integration Token
  // 获取方式：https://www.notion.so/my-integrations
  // 格式：secret_xxxxx
  notionToken: 'YOUR_NOTION_TOKEN',
  
  // Notion源数据库ID（存放参考小说的数据库）
  // 获取方式：打开数据库页面，从URL中提取32位字符
  // 示例：https://notion.so/workspace/26f73f82392480a5...
  sourceNotionDatabaseId: 'YOUR_SOURCE_DB_ID',
  
  // DeepSeek API Key
  // 获取方式：https://platform.deepseek.com/
  // 格式：sk-xxxxx
  deepseekApiKey: 'YOUR_DEEPSEEK_API_KEY',
  
  
  // ==========================================
  // 【可选】数据库配置
  // ==========================================
  
  // Notion目标数据库ID（存放生成小说的数据库）
  // 留空则使用源数据库
  targetNotionDatabaseId: '',
  
  // DeepSeek API配置
  deepseekApiUrl: 'https://api.deepseek.com/v1/chat/completions',
  deepseekModel: 'deepseek-chat',  // 或 'deepseek-coder'（不推荐用于文学创作）
  
  
  // ==========================================
  // 【可选】学习配置
  // ==========================================
  
  // 学习样本数量（建议3-10篇）
  // 太少：风格学习不够深入
  // 太多：耗时长，成本高
  learningSampleCount: 5,
  
  // 最小小说长度（字符数）
  // 低于此长度的样本会被过滤
  minNovelLength: 500,
  
  // 最大小说长度（字符数）
  // 超过此长度的样本会被截断（避免超出API限制）
  maxNovelLength: 50000,
  
  
  // ==========================================
  // 【可选】生成配置
  // ==========================================
  
  // 生成小说数量
  // 当前版本仅支持1篇，批量生成需要添加循环节点
  generateCount: 1,
  
  // 目标小说长度（字符数）
  // 实际生成长度可能有10-20%浮动
  targetNovelLength: 3000,
  
  // 创作温度（0.1-2.0）
  // 0.1-0.5：非常保守，高度遵循样本风格
  // 0.6-0.9：平衡创新与稳定（推荐）
  // 1.0-1.5：较有创意，风格可能偏离
  // 1.6-2.0：极具创意，不可预测
  temperature: 0.8,
  
  // 采样参数（0-1）
  // 控制生成的多样性，通常保持0.9-0.98即可
  topP: 0.95,
  
  
  // ==========================================
  // 【可选】创作指引
  // ==========================================
  
  // 自定义创作要求
  // 示例：
  // - '写一个关于时间旅行的故事，要有悬念和反转'
  // - '续写一个失忆侦探找回记忆的故事'
  // - '用轻松幽默的笔调写一个职场故事'
  customPrompt: '',
  
  // 指定小说类型
  // 示例：科幻、爱情、悬疑、武侠、仙侠、现实、历史等
  genre: '',
  
  // 指定创作主题
  // 示例：友情、成长、冒险、救赎、背叛、家庭等
  theme: '',
  
  
  // ==========================================
  // 【重要】Notion字段映射
  // ==========================================
  // 如果你的Notion数据库字段名与下面不同，请修改
  
  notionFields: {
    titleField: '标题',      // 标题字段名
    contentField: '内容',    // 内容字段名
    authorField: '作者',     // 作者字段名（可选）
    genreField: '类型',      // 类型字段名（可选）
    tagsField: '标签',       // 标签字段名（可选）
    statusField: '状态'      // 状态字段名（可选）
  },
  
  
  // ==========================================
  // 【可选】高级选项
  // ==========================================
  
  // 是否启用详细风格分析
  // true：AI会先分析样本风格再创作（更准确，但耗时更长）
  // false：直接基于样本创作（更快）
  enableStyleAnalysis: true,
  
  // 是否保留原作人物名
  // true：尽量使用样本中的人物名
  // false：创造新的人物
  preserveCharacterNames: false,
  
  // 是否先生成大纲
  // true：先生成故事大纲，再展开创作（结构更完整）
  // false：直接创作（更自然流畅）
  enableOutlineGeneration: true,
  
  
  // ==========================================
  // 【可选】Telegram通知
  // ==========================================
  
  // Telegram Bot Token
  // 获取方式：在Telegram搜索 @BotFather，发送 /newbot
  // 格式：123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11
  telegramBotToken: '',
  
  // Telegram Chat ID
  // 获取方式：在Telegram搜索 @userinfobot，发送任意消息
  // 格式：-1001234567890（群组）或 123456789（个人）
  telegramChatId: '',
  
  // 是否启用Telegram通知
  // true：生成完成后发送通知
  // false：不发送通知
  enableTelegramNotify: false
};

// ==========================================
// 配置验证（不要修改）
// ==========================================

if (!config.notionToken || config.notionToken === 'YOUR_NOTION_TOKEN') {
  throw new Error('❌ 请配置 Notion Token！');
}
if (!config.sourceNotionDatabaseId || config.sourceNotionDatabaseId === 'YOUR_SOURCE_DB_ID') {
  throw new Error('❌ 请配置源 Notion Database ID！');
}
if (!config.deepseekApiKey || config.deepseekApiKey === 'YOUR_DEEPSEEK_API_KEY') {
  throw new Error('❌ 请配置 DeepSeek API Key！');
}

console.log('🚀 DeepSeek小说创作任务开始');
console.log(`📚 将学习 ${config.learningSampleCount} 篇样本小说`);
console.log(`✍️  目标生成 ${config.generateCount} 篇新小说`);

return [{ 
  json: {
    ...config,
    taskId: `novel_gen_${Date.now()}`,
    startTime: new Date().toISOString()
  }
}];


// ==========================================
// 配置示例
// ==========================================

/*

示例1：基础配置（最简单）
─────────────────────────
const config = {
  notionToken: 'secret_xxxxx',
  sourceNotionDatabaseId: '26f73f82392480a5',
  deepseekApiKey: 'sk-xxxxx',
  
  // 其他全部保持默认
  learningSampleCount: 5,
  targetNovelLength: 3000,
  temperature: 0.8,
  // ...
};


示例2：科幻小说创作
─────────────────────────
const config = {
  notionToken: 'secret_xxxxx',
  sourceNotionDatabaseId: '26f73f82392480a5',
  deepseekApiKey: 'sk-xxxxx',
  
  learningSampleCount: 8,
  targetNovelLength: 5000,
  temperature: 1.0,
  
  customPrompt: '写一个关于人工智能觉醒自我意识的故事，背景设定在2050年的赛博朋克城市',
  genre: '科幻',
  theme: '人工智能',
  
  enableStyleAnalysis: true,
  enableOutlineGeneration: true
};


示例3：古风言情小说
─────────────────────────
const config = {
  notionToken: 'secret_xxxxx',
  sourceNotionDatabaseId: '26f73f82392480a5',
  deepseekApiKey: 'sk-xxxxx',
  
  learningSampleCount: 5,
  targetNovelLength: 4000,
  temperature: 0.7,
  
  customPrompt: '写一个发生在古代江南的爱情故事，男主是落魄书生，女主是大家闺秀',
  genre: '言情',
  theme: '爱情',
  
  enableStyleAnalysis: true
};


示例4：网文连载（带通知）
─────────────────────────
const config = {
  notionToken: 'secret_xxxxx',
  sourceNotionDatabaseId: '26f73f82392480a5',
  deepseekApiKey: 'sk-xxxxx',
  
  learningSampleCount: 10,
  targetNovelLength: 2000,
  temperature: 0.8,
  
  customPrompt: '续写下一章，需要有情节转折和悬念',
  
  telegramBotToken: '123456:ABC-xxx',
  telegramChatId: '-1001234567890',
  enableTelegramNotify: true
};


示例5：风格转换
─────────────────────────
const config = {
  notionToken: 'secret_xxxxx',
  sourceNotionDatabaseId: '26f73f82392480a5',
  deepseekApiKey: 'sk-xxxxx',
  
  learningSampleCount: 3,
  targetNovelLength: 3000,
  temperature: 0.6,
  
  customPrompt: '用现代都市背景改写一个古代武侠故事，保持原有的侠义精神',
  genre: '现代',
  theme: '侠义',
  
  enableStyleAnalysis: true,
  preserveCharacterNames: true
};

*/


// ==========================================
// 注意事项
// ==========================================

/*

1. 成本估算
   - 每次生成约消耗 5,000-10,000 tokens
   - DeepSeek价格：约 ¥0.001/1K tokens
   - 单次成本：约 ¥0.01-0.02
   - 批量生成100篇：约 ¥1-2

2. 质量提升技巧
   - 使用高质量、风格统一的样本
   - 样本数量控制在5-10篇
   - 每个样本至少2000字
   - 添加明确的创作要求（customPrompt）
   - 多次迭代调整temperature

3. 常见问题
   - 如果生成太短：增加targetNovelLength
   - 如果风格不像：增加样本数量，启用enableStyleAnalysis
   - 如果太保守：提高temperature（0.9-1.2）
   - 如果太发散：降低temperature（0.5-0.7）

4. Notion字段说明
   - 标题(Title)：必需
   - 内容(Text)：必需，至少500字
   - 其他字段：可选，但建议都设置

5. DeepSeek模型选择
   - deepseek-chat：推荐，适合文学创作
   - deepseek-coder：不推荐，专注于代码

6. 安全提醒
   - 不要将API Key提交到公开仓库
   - 定期更换API Key
   - 监控API使用量和费用

*/

