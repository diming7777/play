function beaufortFromKmh(kmh) {
  const v = Number(kmh) || 0;
  const thresholds = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
  let scale = 0;
  for (let i = 0; i < thresholds.length; i++) {
    if (v < thresholds[i]) { scale = i; break; }
    scale = i + 1;
  }
  return scale; // 0-12级
}

function codeToText(code) {
  const c = Number(code);
  const map = {
    0: '晴',
    1: '多云',
    2: '阴',
    3: '阵雨',
    45: '雾',
    48: '雾',
    51: '小雨', 53: '中雨', 55: '大雨',
    61: '小雨', 63: '中雨', 65: '大雨',
    71: '小雪', 73: '中雪', 75: '大雪',
    95: '雷阵雨', 96: '雷阵雨', 99: '雷阵雨'
  };
  return map[c] || '多云';
}

function degToDir(deg) {
  const d = Number(deg);
  if (!Number.isFinite(d)) return '-';
  const dirs = ['北','北东北','东北','东东北','东','东东南','东南','南东南','南','南西南','西南','西西南','西','西西北','西北','北西北'];
  const idx = Math.round(((d % 360) / 22.5)) % 16;
  return dirs[idx] || '-';
}

module.exports = { beaufortFromKmh, codeToText, degToDir };

