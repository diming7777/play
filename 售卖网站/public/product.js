const state = {
  product: null
};

const els = {
  detailGrid: document.querySelector('#detailGrid'),
  detailEmpty: document.querySelector('#detailEmpty'),
  detailImage: document.querySelector('#detailImage'),
  detailTitle: document.querySelector('#detailTitle'),
  detailDesc: document.querySelector('#detailDesc'),
  detailCategory: document.querySelector('#detailCategory'),
  detailStock: document.querySelector('#detailStock'),
  detailPrice: document.querySelector('#detailPrice'),
  buyForm: document.querySelector('#buyForm'),
  buyQuantity: document.querySelector('#buyQuantity'),
  buyQuantityHint: document.querySelector('#buyQuantityHint'),
  customerName: document.querySelector('#customerName'),
  customerPhone: document.querySelector('#customerPhone'),
  customerAddress: document.querySelector('#customerAddress'),
  customerNote: document.querySelector('#customerNote'),
  buyTotal: document.querySelector('#buyTotal'),
  confirmBuyBtn: document.querySelector('#confirmBuyBtn'),
  toast: document.querySelector('#toast')
};

function showToast(message) {
  if (!els.toast) return;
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

function normalizeImage(url) {
  if (typeof url !== 'string' || !url.trim()) {
    return 'https://images.unsplash.com/photo-1556742393-d75f468bfcb0?auto=format&fit=crop&w=900&q=80';
  }
  return url;
}

function getStockTone(stock) {
  if (stock <= 0) return 'out';
  if (stock <= 10) return 'low';
  if (stock <= 30) return 'medium';
  return 'high';
}

function getProductIdFromQuery() {
  const url = new URL(window.location.href);
  const id = url.searchParams.get('id');
  return typeof id === 'string' ? id.trim() : '';
}

async function fetchProductById(productId) {
  const response = await fetch('/api/products');
  if (!response.ok) {
    throw new Error('商品加载失败');
  }

  const products = await response.json();
  if (!Array.isArray(products)) {
    return null;
  }

  return products.find((item) => item.id === productId) || null;
}

function getSafeQuantity() {
  const product = state.product;
  if (!product) return 1;

  const raw = Number.parseInt(els.buyQuantity.value, 10);
  const candidate = Number.isInteger(raw) ? raw : 1;
  const clamped = Math.max(1, Math.min(candidate, product.stock));

  if (String(clamped) !== els.buyQuantity.value) {
    els.buyQuantity.value = String(clamped);
  }

  return clamped;
}

function updateTotal() {
  const product = state.product;
  if (!product) {
    els.buyTotal.textContent = formatPrice(0);
    return;
  }

  const quantity = getSafeQuantity();
  const total = Number(product.price) * quantity;

  els.buyTotal.textContent = formatPrice(total);
  els.buyQuantityHint.textContent = `当前余量 ${product.stock} 件，可购买 ${quantity} 件`;
}

function renderProduct(product) {
  state.product = product;

  if (!product) {
    els.detailGrid.hidden = true;
    els.detailEmpty.hidden = false;
    return;
  }

  els.detailGrid.hidden = false;
  els.detailEmpty.hidden = true;

  els.detailImage.src = normalizeImage(product.image);
  els.detailImage.alt = product.title || '商品图片';
  els.detailImage.addEventListener('error', () => {
    els.detailImage.src = normalizeImage('');
  });

  els.detailTitle.textContent = product.title || '未命名商品';
  els.detailDesc.textContent = product.description || '暂无描述';
  els.detailCategory.textContent = product.category || '精选';
  els.detailPrice.textContent = formatPrice(product.price);

  els.detailStock.textContent = `余量 ${product.stock} 件`;
  els.detailStock.className = `stock-pill stock-pill-${getStockTone(product.stock)}`;

  if (product.stock <= 0) {
    els.buyQuantity.value = '0';
    els.buyQuantity.disabled = true;
    els.confirmBuyBtn.disabled = true;
    els.confirmBuyBtn.textContent = '已售罄';
    els.buyQuantityHint.textContent = '该商品已售罄';
    els.buyTotal.textContent = formatPrice(0);
    return;
  }

  els.buyQuantity.disabled = false;
  els.confirmBuyBtn.disabled = false;
  els.confirmBuyBtn.textContent = '立即下单';
  els.buyQuantity.min = '1';
  els.buyQuantity.max = String(product.stock);
  els.buyQuantity.value = '1';
  updateTotal();
}

async function submitOrder(event) {
  event.preventDefault();

  const product = state.product;
  if (!product) {
    showToast('商品不存在');
    return;
  }

  if (product.stock <= 0) {
    showToast('商品已售罄');
    return;
  }

  const quantity = getSafeQuantity();
  const customer = {
    name: els.customerName.value.trim(),
    phone: els.customerPhone.value.trim(),
    address: els.customerAddress.value.trim(),
    note: els.customerNote.value.trim()
  };

  if (!customer.name || !customer.phone || !customer.address) {
    showToast('请填写完整收货信息');
    return;
  }

  els.confirmBuyBtn.disabled = true;
  els.confirmBuyBtn.textContent = '下单中...';

  try {
    const response = await fetch('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        customer,
        items: [
          {
            productId: product.id,
            quantity
          }
        ]
      })
    });

    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || '下单失败，请稍后重试');
    }

    showToast(`下单成功，订单号：${result.id}`);
    els.buyForm.reset();

    const latest = await fetchProductById(product.id);
    renderProduct(latest);
  } catch (error) {
    showToast(error.message || '下单失败');
  } finally {
    if (state.product && state.product.stock > 0) {
      els.confirmBuyBtn.textContent = '立即下单';
      els.confirmBuyBtn.disabled = false;
    }
  }
}

function bindEvents() {
  els.buyQuantity.addEventListener('input', updateTotal);
  els.buyForm.addEventListener('submit', submitOrder);
}

async function bootstrap() {
  bindEvents();

  const productId = getProductIdFromQuery();
  if (!productId) {
    renderProduct(null);
    return;
  }

  try {
    const product = await fetchProductById(productId);
    renderProduct(product);
  } catch (error) {
    showToast(error.message || '商品加载失败');
    renderProduct(null);
  }
}

bootstrap();
