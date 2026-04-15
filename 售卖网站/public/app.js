const state = {
  products: [],
  category: '全部',
  keyword: ''
};

const els = {
  productGrid: document.querySelector('#productGrid'),
  categoryFilters: document.querySelector('#categoryFilters'),
  searchInput: document.querySelector('#searchInput'),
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

function getVisibleProducts() {
  const keyword = state.keyword.trim().toLowerCase();

  return state.products.filter((item) => {
    if (state.category !== '全部' && item.category !== state.category) {
      return false;
    }

    if (!keyword) {
      return true;
    }

    const haystack = `${item.title || ''} ${item.description || ''}`.toLowerCase();
    return haystack.includes(keyword);
  });
}

function renderCategories() {
  const categories = ['全部', ...new Set(state.products.map((item) => item.category || '精选'))];
  els.categoryFilters.innerHTML = '';

  for (const category of categories) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `chip ${state.category === category ? 'active' : ''}`;
    button.textContent = category;
    button.addEventListener('click', () => {
      state.category = category;
      renderCategories();
      renderProducts();
    });
    els.categoryFilters.appendChild(button);
  }
}

function openProductDetail(productId) {
  if (!productId) {
    showToast('商品不存在');
    return;
  }
  window.location.href = `/product.html?id=${encodeURIComponent(productId)}`;
}

function renderProducts() {
  const list = getVisibleProducts();
  els.productGrid.innerHTML = '';

  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = '当前筛选下暂无商品';
    els.productGrid.appendChild(empty);
    return;
  }

  for (const item of list) {
    const stockTone = getStockTone(item.stock);

    const card = document.createElement('article');
    card.className = `product-card stock-${stockTone}`;
    card.tabIndex = item.stock > 0 ? 0 : -1;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', item.stock > 0 ? `查看 ${item.title} 详情` : `${item.title} 已售罄`);

    const media = document.createElement('div');
    media.className = 'product-media';

    const img = document.createElement('img');
    img.loading = 'lazy';
    img.src = normalizeImage(item.image);
    img.alt = item.title || '商品图片';
    img.addEventListener('error', () => {
      img.src = normalizeImage('');
    });
    media.appendChild(img);

    const body = document.createElement('div');
    body.className = 'product-body';

    const meta = document.createElement('div');
    meta.className = 'product-meta';

    const price = document.createElement('div');
    price.className = 'price';
    price.textContent = formatPrice(item.price);

    const tag = document.createElement('span');
    tag.className = 'category-tag';
    tag.textContent = item.category || '精选';

    meta.append(price, tag);

    const title = document.createElement('h3');
    title.className = 'product-title';
    title.textContent = item.title || '未命名商品';

    const desc = document.createElement('p');
    desc.className = 'product-desc';
    desc.textContent = item.description || '暂无描述';

    const facts = document.createElement('div');
    facts.className = 'product-facts';

    const remain = document.createElement('div');
    remain.className = 'fact-row';
    remain.innerHTML = `<span>余量</span><strong>${item.stock} 件</strong>`;

    const dispatch = document.createElement('div');
    dispatch.className = 'fact-row';
    dispatch.innerHTML = '<span>发货</span><strong>48小时内</strong>';

    const service = document.createElement('div');
    service.className = 'fact-row';
    service.innerHTML = '<span>售后</span><strong>7天无理由</strong>';

    facts.append(remain, dispatch, service);

    const cta = document.createElement('div');
    cta.className = 'product-cta';
    cta.textContent = item.stock > 0 ? '点击进入详情购买' : '已售罄';

    body.append(meta, title, desc, facts, cta);
    card.append(media, body);

    if (item.stock > 0) {
      card.addEventListener('click', () => openProductDetail(item.id));
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openProductDetail(item.id);
        }
      });
    }

    els.productGrid.appendChild(card);
  }
}

async function fetchProducts() {
  const response = await fetch('/api/products');
  if (!response.ok) {
    throw new Error('商品加载失败');
  }

  const products = await response.json();
  state.products = Array.isArray(products) ? products : [];
}

function bindEvents() {
  els.searchInput.addEventListener('input', (event) => {
    state.keyword = event.target.value || '';
    renderProducts();
  });
}

async function bootstrap() {
  bindEvents();

  try {
    await fetchProducts();
    renderCategories();
    renderProducts();
  } catch (error) {
    els.productGrid.innerHTML = '';
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = error.message || '加载失败，请刷新页面';
    els.productGrid.appendChild(empty);
  }
}

bootstrap();
