const state = {
  key: localStorage.getItem('shop_admin_key') || '',
  products: [],
  orders: []
};

const els = {
  authForm: document.querySelector('#authForm'),
  adminKey: document.querySelector('#adminKey'),
  adminWorkspace: document.querySelector('#adminWorkspace'),
  productForm: document.querySelector('#productForm'),
  productTitle: document.querySelector('#productTitle'),
  productCategory: document.querySelector('#productCategory'),
  productPrice: document.querySelector('#productPrice'),
  productStock: document.querySelector('#productStock'),
  productImage: document.querySelector('#productImage'),
  productDescription: document.querySelector('#productDescription'),
  productFeatured: document.querySelector('#productFeatured'),
  adminProducts: document.querySelector('#adminProducts'),
  adminOrders: document.querySelector('#adminOrders'),
  productCountBadge: document.querySelector('#productCountBadge'),
  orderCountBadge: document.querySelector('#orderCountBadge'),
  refreshDataBtn: document.querySelector('#refreshDataBtn'),
  toast: document.querySelector('#toast')
};

const STATUS_TEXT = {
  pending: '待付款',
  paid: '已付款',
  shipping: '配送中',
  completed: '已完成',
  canceled: '已取消'
};

function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2200);
}

function formatPrice(value) {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value || 0);
}

function statusChipClass(status) {
  if (!status) return 'status-chip status-pending';
  return `status-chip status-${status}`;
}

async function api(path, options = {}) {
  const headers = {
    ...(options.headers || {}),
    'x-admin-key': state.key
  };

  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(path, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || '请求失败');
  }

  return data;
}

async function loadProducts() {
  state.products = await api('/api/products/all');
}

async function loadOrders() {
  state.orders = await api('/api/orders');
}

function renderProducts() {
  els.adminProducts.innerHTML = '';
  els.productCountBadge.textContent = `${state.products.length} 件`;

  if (state.products.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = '暂无商品，先上架一个吧。';
    els.adminProducts.appendChild(empty);
    return;
  }

  for (const item of state.products) {
    const card = document.createElement('article');
    card.className = 'admin-product-card';
    card.dataset.id = item.id;

    const head = document.createElement('div');
    head.className = 'admin-product-head';

    const titleWrap = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = item.title;
    const detail = document.createElement('p');
    detail.className = 'muted';
    detail.textContent = `${item.category || '精选'} · 库存 ${item.stock} · ${item.active === false ? '已下架' : '上架中'}`;
    titleWrap.append(title, detail);

    const status = document.createElement('span');
    status.className = statusChipClass(item.active === false ? 'canceled' : 'completed');
    status.textContent = item.active === false ? '已下架' : '上架中';

    head.append(titleWrap, status);

    const grid = document.createElement('div');
    grid.className = 'admin-product-grid';

    const priceInput = document.createElement('input');
    priceInput.type = 'number';
    priceInput.step = '0.01';
    priceInput.min = '0.01';
    priceInput.value = item.price;

    const stockInput = document.createElement('input');
    stockInput.type = 'number';
    stockInput.step = '1';
    stockInput.min = '0';
    stockInput.value = item.stock;

    const activeSelect = document.createElement('select');
    activeSelect.className = 'order-status-select';

    const activeOn = document.createElement('option');
    activeOn.value = 'true';
    activeOn.textContent = '上架';
    const activeOff = document.createElement('option');
    activeOff.value = 'false';
    activeOff.textContent = '下架';

    activeSelect.append(activeOn, activeOff);
    activeSelect.value = item.active === false ? 'false' : 'true';

    grid.append(priceInput, stockInput, activeSelect);

    const actions = document.createElement('div');
    actions.className = 'admin-actions';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn-soft';
    saveBtn.textContent = '保存修改';
    saveBtn.addEventListener('click', async () => {
      const price = Number(priceInput.value);
      const stock = Number(stockInput.value);
      const active = activeSelect.value === 'true';

      if (!Number.isFinite(price) || price <= 0) {
        showToast('价格不合法');
        return;
      }

      if (!Number.isInteger(stock) || stock < 0) {
        showToast('库存必须是非负整数');
        return;
      }

      try {
        await api(`/api/products/${encodeURIComponent(item.id)}`, {
          method: 'PUT',
          body: JSON.stringify({ price, stock, active })
        });
        showToast('商品已更新');
        await refreshData();
      } catch (error) {
        showToast(error.message || '更新失败');
      }
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn-danger';
    deleteBtn.textContent = '删除商品';
    deleteBtn.addEventListener('click', async () => {
      const ok = window.confirm(`确认删除商品「${item.title}」吗？`);
      if (!ok) return;

      try {
        await api(`/api/products/${encodeURIComponent(item.id)}`, {
          method: 'DELETE'
        });
        showToast('商品已删除');
        await refreshData();
      } catch (error) {
        showToast(error.message || '删除失败');
      }
    });

    actions.append(saveBtn, deleteBtn);

    card.append(head, grid, actions);
    els.adminProducts.appendChild(card);
  }
}

function renderOrders() {
  els.adminOrders.innerHTML = '';
  els.orderCountBadge.textContent = `${state.orders.length} 单`;

  if (state.orders.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = '暂无订单';
    els.adminOrders.appendChild(empty);
    return;
  }

  for (const order of state.orders) {
    const card = document.createElement('article');
    card.className = 'order-card';

    const head = document.createElement('div');
    head.className = 'order-head';

    const titleWrap = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = `订单 ${order.id}`;

    const meta = document.createElement('p');
    meta.className = 'muted';
    meta.textContent = `${order.customer?.name || '-'} · ${order.customer?.phone || '-'} · ${order.customer?.address || '-'}`;

    titleWrap.append(title, meta);

    const status = document.createElement('span');
    status.className = statusChipClass(order.status);
    status.textContent = STATUS_TEXT[order.status] || order.status;

    head.append(titleWrap, status);

    const items = document.createElement('ul');
    items.className = 'order-items';

    for (const item of order.items || []) {
      const li = document.createElement('li');
      li.textContent = `${item.title} × ${item.quantity} = ${formatPrice(item.lineTotal)}`;
      items.appendChild(li);
    }

    const foot = document.createElement('div');
    foot.className = 'order-foot';

    const total = document.createElement('strong');
    total.textContent = `合计 ${formatPrice(order.total)}`;

    const control = document.createElement('div');
    control.className = 'admin-actions';

    const select = document.createElement('select');
    select.className = 'order-status-select';

    const statuses = ['pending', 'paid', 'shipping', 'completed', 'canceled'];
    for (const code of statuses) {
      const op = document.createElement('option');
      op.value = code;
      op.textContent = STATUS_TEXT[code];
      select.appendChild(op);
    }
    select.value = order.status || 'pending';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn-soft';
    saveBtn.textContent = '更新状态';
    saveBtn.addEventListener('click', async () => {
      try {
        await api(`/api/orders/${encodeURIComponent(order.id)}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: select.value })
        });
        showToast('订单状态已更新');
        await refreshData();
      } catch (error) {
        showToast(error.message || '更新失败');
      }
    });

    control.append(select, saveBtn);
    foot.append(total, control);

    card.append(head, items, foot);
    els.adminOrders.appendChild(card);
  }
}

function renderWorkspace() {
  renderProducts();
  renderOrders();
}

async function refreshData() {
  await Promise.all([loadProducts(), loadOrders()]);
  renderWorkspace();
}

async function enterWorkspace() {
  if (!state.key) {
    els.adminWorkspace.hidden = true;
    return;
  }

  try {
    await refreshData();
    els.adminWorkspace.hidden = false;
    showToast('验证成功，欢迎回来');
  } catch (error) {
    els.adminWorkspace.hidden = true;
    showToast(error.message || '密钥无效');
  }
}

function bindEvents() {
  els.authForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const key = els.adminKey.value.trim();
    if (!key) {
      showToast('请输入管理员密钥');
      return;
    }

    state.key = key;
    localStorage.setItem('shop_admin_key', key);
    await enterWorkspace();
  });

  els.productForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const payload = {
      title: els.productTitle.value.trim(),
      category: els.productCategory.value.trim(),
      price: Number(els.productPrice.value),
      stock: Number(els.productStock.value),
      image: els.productImage.value.trim(),
      description: els.productDescription.value.trim(),
      featured: Boolean(els.productFeatured.checked),
      active: true
    };

    if (!payload.title || !payload.category) {
      showToast('商品标题和分类不能为空');
      return;
    }

    if (!Number.isFinite(payload.price) || payload.price <= 0) {
      showToast('价格必须大于 0');
      return;
    }

    if (!Number.isInteger(payload.stock) || payload.stock < 0) {
      showToast('库存必须是非负整数');
      return;
    }

    try {
      await api('/api/products', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      els.productForm.reset();
      showToast('商品上架成功');
      await refreshData();
    } catch (error) {
      showToast(error.message || '上架失败');
    }
  });

  els.refreshDataBtn.addEventListener('click', async () => {
    if (!state.key) {
      showToast('先输入管理员密钥');
      return;
    }

    try {
      await refreshData();
      showToast('数据已刷新');
    } catch (error) {
      showToast(error.message || '刷新失败');
    }
  });
}

async function bootstrap() {
  bindEvents();

  if (state.key) {
    els.adminKey.value = state.key;
    await enterWorkspace();
  }
}

bootstrap();
