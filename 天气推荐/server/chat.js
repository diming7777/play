function normalizeBaseUrl(raw) {
  const text = String(raw || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/.+/i.test(text)) return 'https://api.deepseek.com';
  return text;
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const ms = Number(timeoutMs) > 0 ? Number(timeoutMs) : 12000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, Object.assign({}, options || {}, { signal: controller.signal }));
  } finally {
    clearTimeout(timer);
  }
}

async function chat(messages) {
  // DeepSeek proxy via OpenAI-compatible API if provided
  const apiKey = process.env.DEEPSEEK_API_KEY || process.env.OPENAI_API_KEY;
  const baseUrl = normalizeBaseUrl(process.env.DEEPSEEK_BASE_URL || process.env.OPENAI_BASE_URL || 'https://api.deepseek.com');
  if (!apiKey) {
    // Fallback: simple echo/heuristic reply
    const last = messages[messages.length - 1]?.content || '';
    return `（开发模式）你说：${last}`;
  }

  const payload = {
    model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
    messages: messages.map(m => ({ role: m.role, content: m.content })),
    stream: false,
  };

  const resp = await fetchWithTimeout(`${baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify(payload)
  }, 12000);

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    console.error(`deepseek http ${resp.status}`, text);
    const last = messages[messages.length - 1]?.content || '';
    return `（开发模式）你说：${last}`;
  }
  const json = await resp.json();
  const reply = json.choices?.[0]?.message?.content || '抱歉，我没有理解你的意思。';
  return reply;
}

module.exports = { chat };
