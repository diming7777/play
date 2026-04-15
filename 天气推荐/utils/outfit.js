const CATEGORY_LIST = ['T恤', '衬衫', '外套', '羽绒服', '毛衣', '裤子', '裙子', '运动装', '鞋子', '配饰'];

const CATEGORY_ALIASES = {
  '短袖': 'T恤',
  '长袖': '衬衫',
  '衬衣': '衬衫',
  '卫衣': '毛衣',
  '针织': '毛衣',
  '毛衫': '毛衣',
  '夹克': '外套',
  '风衣': '外套',
  '大衣': '外套',
  '棉服': '外套',
  '羽绒': '羽绒服',
  '牛仔裤': '裤子',
  '长裤': '裤子',
  '休闲裤': '裤子',
  '运动裤': '裤子',
  '半身裙': '裙子',
  '连衣裙': '裙子',
  '运动鞋': '鞋子',
  '球鞋': '鞋子',
  '帽子': '配饰',
  '围巾': '配饰',
  '手套': '配饰',
  '配件': '配饰'
};

const SLOT_FALLBACK_COLORS = {
  inner: '#93c5fd',
  outer: '#1e3a8a',
  bottom: '#111827',
  shoes: '#475569',
  accessories: '#f59e0b'
};

const CATEGORY_COLORS = {
  'T恤': '#93c5fd',
  '衬衫': '#bfdbfe',
  '外套': '#5b21b6',
  '羽绒服': '#0f172a',
  '毛衣': '#f59e0b',
  '裤子': '#1f2937',
  '裙子': '#fb7185',
  '运动装': '#22c55e',
  '鞋子': '#64748b',
  '配饰': '#f97316'
};

function normalizeCategory(name) {
  if (!name) return '';
  const raw = String(name).trim();
  if (!raw) return '';
  if (CATEGORY_LIST.includes(raw)) return raw;
  for (const key in CATEGORY_ALIASES) {
    if (raw.includes(key)) return CATEGORY_ALIASES[key];
  }
  return '';
}

function normalizeOutfit(outfit) {
  if (!outfit || typeof outfit !== 'object') return emptyOutfit();
  return {
    inner: normalizeCategory(outfit.inner || ''),
    outer: normalizeCategory(outfit.outer || ''),
    bottom: normalizeCategory(outfit.bottom || ''),
    shoes: normalizeCategory(outfit.shoes || ''),
    accessories: normalizeCategory(outfit.accessories || '')
  };
}

function emptyOutfit() {
  return { inner: '', outer: '', bottom: '', shoes: '', accessories: '' };
}

function getAvailableCategories(wardrobe) {
  const available = [];
  if (!wardrobe) return available;
  CATEGORY_LIST.forEach((cat) => {
    const items = wardrobe[cat] || [];
    if (Array.isArray(items) && items.length > 0) available.push(cat);
  });
  return available;
}

function pickFirst(available, preferList) {
  for (const cat of preferList) {
    if (available.includes(cat)) return cat;
  }
  return '';
}

function buildOutfit({ weather, wardrobe }) {
  const available = getAvailableCategories(wardrobe);
  if (!available.length) return emptyOutfit();

  let baseTemp = 20;
  if (weather && weather.feelsLike !== undefined && weather.feelsLike !== null) {
    baseTemp = weather.feelsLike;
  } else if (weather && weather.temp !== undefined && weather.temp !== null) {
    baseTemp = weather.temp;
  }
  const tempRaw = Number(baseTemp);
  const temp = Number.isFinite(tempRaw) ? tempRaw : 20;
  const wind = Number((weather && weather.windScale) ?? 0);
  const precipitation = Number((weather && weather.precipitation) ?? 0);

  const innerList = temp <= 8
    ? ['毛衣', '衬衫', '运动装', 'T恤']
    : temp <= 18
      ? ['衬衫', 'T恤', '运动装', '毛衣']
      : ['T恤', '衬衫', '运动装', '毛衣'];

  const outerList = temp <= 6
    ? ['羽绒服', '外套']
    : temp <= 16
      ? ['外套', '羽绒服']
      : temp <= 22
        ? ['外套']
        : [];

  const bottomList = temp >= 24 ? ['裙子', '裤子'] : ['裤子', '裙子'];
  const shoesList = ['鞋子'];

  const inner = pickFirst(available, innerList);
  const outer = pickFirst(available, outerList);
  const bottom = pickFirst(available, bottomList);
  const shoes = pickFirst(available, shoesList);
  const accessories = (precipitation > 0 || wind >= 5 || temp <= 8)
    ? pickFirst(available, ['配饰'])
    : '';

  return { inner, outer, bottom, shoes, accessories };
}

function getOutfitColors(outfit) {
  const o = outfit || emptyOutfit();
  return {
    inner: CATEGORY_COLORS[o.inner] || SLOT_FALLBACK_COLORS.inner,
    outer: CATEGORY_COLORS[o.outer] || SLOT_FALLBACK_COLORS.outer,
    bottom: CATEGORY_COLORS[o.bottom] || SLOT_FALLBACK_COLORS.bottom,
    shoes: CATEGORY_COLORS[o.shoes] || SLOT_FALLBACK_COLORS.shoes,
    accessories: CATEGORY_COLORS[o.accessories] || SLOT_FALLBACK_COLORS.accessories
  };
}

function getOutfitSummary(outfit) {
  const o = outfit || emptyOutfit();
  const parts = [];
  if (o.inner) parts.push(`内搭:${o.inner}`);
  if (o.outer) parts.push(`外套:${o.outer}`);
  if (o.bottom) parts.push(`下装:${o.bottom}`);
  if (o.shoes) parts.push(`鞋子:${o.shoes}`);
  if (o.accessories) parts.push(`配饰:${o.accessories}`);
  return parts.length ? parts.join(' | ') : '暂无可展示搭配';
}

module.exports = {
  normalizeCategory,
  normalizeOutfit,
  buildOutfit,
  getOutfitColors,
  getOutfitSummary
};
