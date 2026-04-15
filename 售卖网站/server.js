const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { randomUUID } = require('crypto');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 3000);
const ADMIN_KEY = process.env.ADMIN_KEY || 'demo-admin-123';

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const PRODUCTS_FILE = path.join(DATA_DIR, 'products.json');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

const STATUS_OPTIONS = ['pending', 'paid', 'shipping', 'completed', 'canceled'];

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function sendText(res, statusCode, text) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(text)
  });
  res.end(text);
}

async function readJson(filePath, fallbackValue) {
  try {
    const content = await fsp.readFile(filePath, 'utf-8');
    return JSON.parse(content);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return fallbackValue;
    }
    throw error;
  }
}

async function writeJson(filePath, data) {
  await fsp.writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
}

async function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';

    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error('请求体过大'));
        req.destroy();
      }
    });

    req.on('end', () => {
      if (!raw) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON 格式不正确'));
      }
    });

    req.on('error', reject);
  });
}

function normalizeNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
}

function isAdminRequest(req, urlObj) {
  const headerKey = req.headers['x-admin-key'];
  const queryKey = urlObj.searchParams.get('adminKey');
  const key = headerKey || queryKey;
  return key === ADMIN_KEY;
}

function parseBoolean(value, fallback = false) {
  if (value === undefined || value === null) {
    return fallback;
  }

  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'string') {
    const lowered = value.trim().toLowerCase();
    if (['true', '1', 'yes', 'on'].includes(lowered)) {
      return true;
    }
    if (['false', '0', 'no', 'off'].includes(lowered)) {
      return false;
    }
  }

  return Boolean(value);
}

async function ensureDataFiles() {
  await fsp.mkdir(DATA_DIR, { recursive: true });

  if (!fs.existsSync(PRODUCTS_FILE)) {
    const now = new Date().toISOString();
    const initialProducts = [
      {
        id: randomUUID(),
        title: '智能降噪耳机 X2',
        price: 399,
        stock: 48,
        image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80',
        category: '数码',
        description: '40 小时续航，通勤和直播都能稳稳拿捏。',
        featured: true,
        active: true,
        createdAt: now
      },
      {
        id: randomUUID(),
        title: '便携破壁果汁杯',
        price: 129,
        stock: 80,
        image: 'https://images.unsplash.com/photo-1571687949920-5f4bd7d4f8b9?auto=format&fit=crop&w=900&q=80',
        category: '家居',
        description: '磁吸充电，一键自清洁，宿舍和办公室都方便。',
        featured: true,
        active: true,
        createdAt: now
      },
      {
        id: randomUUID(),
        title: '雾感速干防晒衣',
        price: 169,
        stock: 35,
        image: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=80',
        category: '服饰',
        description: 'UPF50+，轻薄不闷，夏天骑行和通勤都合适。',
        featured: false,
        active: true,
        createdAt: now
      },
      {
        id: randomUUID(),
        title: '氨基酸净澈洗面奶',
        price: 59,
        stock: 120,
        image: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=900&q=80',
        category: '个护',
        description: '温和不拔干，敏感肌也能日常使用。',
        featured: false,
        active: true,
        createdAt: now
      }
    ];

    await writeJson(PRODUCTS_FILE, initialProducts);
  }

  if (!fs.existsSync(ORDERS_FILE)) {
    await writeJson(ORDERS_FILE, []);
  }
}

function notFound(res) {
  sendJson(res, 404, { error: '未找到资源' });
}

async function serveStaticFile(res, targetPath) {
  try {
    const stat = await fsp.stat(targetPath);
    if (!stat.isFile()) {
      return false;
    }

    const ext = path.extname(targetPath).toLowerCase();
    const mimeType = MIME_TYPES[ext] || 'application/octet-stream';
    const fileBuffer = await fsp.readFile(targetPath);

    res.writeHead(200, {
      'Content-Type': mimeType,
      'Content-Length': fileBuffer.length
    });
    res.end(fileBuffer);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

function sanitizeString(input, maxLength = 200) {
  if (typeof input !== 'string') {
    return '';
  }
  return input.trim().slice(0, maxLength);
}

async function handleApi(req, res, urlObj) {
  const { pathname } = urlObj;

  if (pathname === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      serverTime: new Date().toISOString()
    });
    return true;
  }

  if (pathname === '/api/products' && req.method === 'GET') {
    const allProducts = await readJson(PRODUCTS_FILE, []);
    const activeProducts = allProducts.filter((item) => item.active !== false);
    sendJson(res, 200, activeProducts);
    return true;
  }

  if (pathname === '/api/products/all' && req.method === 'GET') {
    if (!isAdminRequest(req, urlObj)) {
      sendJson(res, 401, { error: '管理员密钥无效' });
      return true;
    }

    const allProducts = await readJson(PRODUCTS_FILE, []);
    sendJson(res, 200, allProducts);
    return true;
  }

  if (pathname === '/api/products' && req.method === 'POST') {
    if (!isAdminRequest(req, urlObj)) {
      sendJson(res, 401, { error: '管理员密钥无效' });
      return true;
    }

    const body = await parseBody(req);
    const title = sanitizeString(body.title, 80);
    const description = sanitizeString(body.description, 300);
    const category = sanitizeString(body.category, 30) || '精选';
    const image = sanitizeString(body.image, 500);
    const price = normalizeNumber(body.price);
    const stock = Number.parseInt(body.stock, 10);

    if (!title) {
      sendJson(res, 400, { error: '商品标题不能为空' });
      return true;
    }

    if (!Number.isFinite(price) || price <= 0) {
      sendJson(res, 400, { error: '价格必须是大于 0 的数字' });
      return true;
    }

    if (!Number.isInteger(stock) || stock < 0) {
      sendJson(res, 400, { error: '库存必须是大于等于 0 的整数' });
      return true;
    }

    const products = await readJson(PRODUCTS_FILE, []);
    const newProduct = {
      id: randomUUID(),
      title,
      description,
      category,
      image,
      price: Number(price.toFixed(2)),
      stock,
      featured: parseBoolean(body.featured, false),
      active: parseBoolean(body.active, true),
      createdAt: new Date().toISOString()
    };

    products.unshift(newProduct);
    await writeJson(PRODUCTS_FILE, products);
    sendJson(res, 201, newProduct);
    return true;
  }

  if (pathname.startsWith('/api/products/') && (req.method === 'PUT' || req.method === 'DELETE')) {
    if (!isAdminRequest(req, urlObj)) {
      sendJson(res, 401, { error: '管理员密钥无效' });
      return true;
    }

    const id = decodeURIComponent(pathname.replace('/api/products/', ''));
    const products = await readJson(PRODUCTS_FILE, []);
    const index = products.findIndex((item) => item.id === id);

    if (index === -1) {
      sendJson(res, 404, { error: '商品不存在' });
      return true;
    }

    if (req.method === 'DELETE') {
      const [removed] = products.splice(index, 1);
      await writeJson(PRODUCTS_FILE, products);
      sendJson(res, 200, { removed });
      return true;
    }

    const body = await parseBody(req);
    const target = products[index];

    if (body.title !== undefined) {
      const title = sanitizeString(body.title, 80);
      if (!title) {
        sendJson(res, 400, { error: '商品标题不能为空' });
        return true;
      }
      target.title = title;
    }

    if (body.description !== undefined) {
      target.description = sanitizeString(body.description, 300);
    }

    if (body.category !== undefined) {
      target.category = sanitizeString(body.category, 30) || '精选';
    }

    if (body.image !== undefined) {
      target.image = sanitizeString(body.image, 500);
    }

    if (body.price !== undefined) {
      const price = normalizeNumber(body.price);
      if (!Number.isFinite(price) || price <= 0) {
        sendJson(res, 400, { error: '价格必须是大于 0 的数字' });
        return true;
      }
      target.price = Number(price.toFixed(2));
    }

    if (body.stock !== undefined) {
      const stock = Number.parseInt(body.stock, 10);
      if (!Number.isInteger(stock) || stock < 0) {
        sendJson(res, 400, { error: '库存必须是大于等于 0 的整数' });
        return true;
      }
      target.stock = stock;
    }

    if (body.active !== undefined) {
      target.active = parseBoolean(body.active, true);
    }

    if (body.featured !== undefined) {
      target.featured = parseBoolean(body.featured, false);
    }

    target.updatedAt = new Date().toISOString();
    products[index] = target;
    await writeJson(PRODUCTS_FILE, products);

    sendJson(res, 200, target);
    return true;
  }

  if (pathname === '/api/orders' && req.method === 'POST') {
    const body = await parseBody(req);
    const customerName = sanitizeString(body?.customer?.name, 40);
    const customerPhone = sanitizeString(body?.customer?.phone, 30);
    const customerAddress = sanitizeString(body?.customer?.address, 200);
    const customerNote = sanitizeString(body?.customer?.note || '', 200);
    const items = Array.isArray(body?.items) ? body.items : [];

    if (!customerName || !customerPhone || !customerAddress) {
      sendJson(res, 400, { error: '请填写完整的收货信息' });
      return true;
    }

    if (items.length === 0) {
      sendJson(res, 400, { error: '订单商品不能为空' });
      return true;
    }

    const products = await readJson(PRODUCTS_FILE, []);
    const normalizedItems = [];

    for (const item of items) {
      const productId = sanitizeString(item?.productId, 80);
      const quantity = Number.parseInt(item?.quantity, 10);

      if (!productId || !Number.isInteger(quantity) || quantity <= 0) {
        sendJson(res, 400, { error: '订单参数不合法' });
        return true;
      }

      const product = products.find((p) => p.id === productId && p.active !== false);
      if (!product) {
        sendJson(res, 400, { error: '存在已下架或不存在的商品' });
        return true;
      }

      if (product.stock < quantity) {
        sendJson(res, 400, { error: `${product.title} 库存不足` });
        return true;
      }

      normalizedItems.push({
        productId: product.id,
        title: product.title,
        price: product.price,
        quantity,
        lineTotal: Number((product.price * quantity).toFixed(2))
      });
    }

    let total = 0;
    for (const item of normalizedItems) {
      total += item.lineTotal;
    }

    for (const item of normalizedItems) {
      const idx = products.findIndex((p) => p.id === item.productId);
      if (idx >= 0) {
        products[idx].stock -= item.quantity;
        products[idx].updatedAt = new Date().toISOString();
      }
    }

    const orders = await readJson(ORDERS_FILE, []);
    const order = {
      id: `OD${Date.now().toString().slice(-8)}`,
      customer: {
        name: customerName,
        phone: customerPhone,
        address: customerAddress,
        note: customerNote
      },
      items: normalizedItems,
      total: Number(total.toFixed(2)),
      status: 'pending',
      createdAt: new Date().toISOString()
    };

    orders.unshift(order);
    await writeJson(PRODUCTS_FILE, products);
    await writeJson(ORDERS_FILE, orders);

    sendJson(res, 201, order);
    return true;
  }

  if (pathname === '/api/orders' && req.method === 'GET') {
    if (!isAdminRequest(req, urlObj)) {
      sendJson(res, 401, { error: '管理员密钥无效' });
      return true;
    }

    const orders = await readJson(ORDERS_FILE, []);
    sendJson(res, 200, orders);
    return true;
  }

  if (pathname.startsWith('/api/orders/') && pathname.endsWith('/status') && req.method === 'PATCH') {
    if (!isAdminRequest(req, urlObj)) {
      sendJson(res, 401, { error: '管理员密钥无效' });
      return true;
    }

    const orderId = decodeURIComponent(pathname.replace('/api/orders/', '').replace('/status', ''));
    const body = await parseBody(req);
    const status = sanitizeString(body?.status, 20);

    if (!STATUS_OPTIONS.includes(status)) {
      sendJson(res, 400, { error: `状态仅支持: ${STATUS_OPTIONS.join(', ')}` });
      return true;
    }

    const orders = await readJson(ORDERS_FILE, []);
    const idx = orders.findIndex((order) => order.id === orderId);

    if (idx === -1) {
      sendJson(res, 404, { error: '订单不存在' });
      return true;
    }

    orders[idx].status = status;
    orders[idx].updatedAt = new Date().toISOString();
    await writeJson(ORDERS_FILE, orders);
    sendJson(res, 200, orders[idx]);
    return true;
  }

  return false;
}

const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host || `${HOST}:${PORT}`;
    const urlObj = new URL(req.url || '/', `http://${host}`);

    if ((req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') && req.headers['content-type']?.includes('application/json') === false) {
      sendJson(res, 415, { error: '请求 Content-Type 必须为 application/json' });
      return;
    }

    if (urlObj.pathname.startsWith('/api/')) {
      const handled = await handleApi(req, res, urlObj);
      if (!handled) {
        notFound(res);
      }
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendText(res, 405, 'Method Not Allowed');
      return;
    }

    let filePath = urlObj.pathname;
    if (filePath === '/') {
      filePath = '/index.html';
    }
    if (filePath === '/admin') {
      filePath = '/admin.html';
    }
    if (filePath === '/product') {
      filePath = '/product.html';
    }

    const safePath = path.normalize(path.join(PUBLIC_DIR, filePath));
    if (!safePath.startsWith(PUBLIC_DIR)) {
      sendJson(res, 400, { error: '非法路径' });
      return;
    }

    const served = await serveStaticFile(res, safePath);
    if (!served) {
      notFound(res);
    }
  } catch (error) {
    console.error('Server error:', error);
    sendJson(res, 500, { error: '服务器内部错误', detail: error.message });
  }
});

(async () => {
  await ensureDataFiles();
  server.listen(PORT, HOST, () => {
    console.log(`Shop platform is running at http://${HOST}:${PORT}`);
    console.log(`Admin key: ${ADMIN_KEY}`);
  });
})();
