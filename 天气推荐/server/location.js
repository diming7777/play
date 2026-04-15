async function reverseGeocode(lat, lon) {
  // 先尝试从内置城市库匹配（快速）
  const nearby = findNearbyCity(lat, lon);
  if (nearby) {
    console.log('[Location] 使用内置城市:', nearby.name);
    return { data: { city: nearby.name, district: '' } };
  }
  
  // 如果没有匹配，尝试调用 API（设置 3 秒超时）
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=zh-CN&namedetails=1`;
    const resp = await fetch(url, {
      headers: {
        'accept': 'application/json',
        'user-agent': 'weather-recommend/0.1 (miniapp)',
        'accept-language': 'zh-CN,zh;q=0.9'
      },
      signal: controller.signal
    });
    clearTimeout(timeout);
    
    if (!resp.ok) throw new Error(`nominatim http ${resp.status}`);
    const json = await resp.json();
    const addr = json.address || {};
    const namedetails = json.namedetails || {};
    const nameZh = namedetails['name:zh'] || namedetails['name:zh-CN'] || '';
    return {
      data: {
        city: addr.city || addr.town || addr.village || addr.state || nameZh || '未知',
        district: addr.city_district || addr.suburb || addr.county || addr.neighbourhood || ''
      }
    };
  } catch (e) {
    console.log('[Location] API 超时，使用默认城市');
    return { data: { city: '未知', district: '' } };
  }
}

// 内置主要城市坐标库（用于快速匹配）
const CITIES = [
  { name: '北京', lat: 39.9042, lon: 116.4074 },
  { name: '上海', lat: 31.2304, lon: 121.4737 },
  { name: '广州', lat: 23.1291, lon: 113.2644 },
  { name: '深圳', lat: 22.5431, lon: 114.0579 },
  { name: '杭州', lat: 30.2741, lon: 120.1551 },
  { name: '成都', lat: 30.5728, lon: 104.0668 },
  { name: '武汉', lat: 30.5928, lon: 114.3055 },
  { name: '西安', lat: 34.3416, lon: 108.9398 },
  { name: '南京', lat: 32.0603, lon: 118.7969 },
  { name: '重庆', lat: 29.5630, lon: 106.5516 },
  { name: '天津', lat: 39.3434, lon: 117.3616 },
  { name: '苏州', lat: 31.2990, lon: 120.5853 },
  { name: '郑州', lat: 34.7466, lon: 113.6253 },
  { name: '长沙', lat: 28.2282, lon: 112.9388 },
  { name: '青岛', lat: 36.0671, lon: 120.3826 },
  { name: '沈阳', lat: 41.8057, lon: 123.4315 },
  { name: '大连', lat: 38.9140, lon: 121.6147 },
  { name: '厦门', lat: 24.4798, lon: 118.0894 },
  { name: '福州', lat: 26.0745, lon: 119.2965 },
  { name: '济南', lat: 36.6512, lon: 116.9972 },
  { name: '哈尔滨', lat: 45.8038, lon: 126.5350 },
  { name: '长春', lat: 43.8171, lon: 125.3235 },
  { name: '昆明', lat: 24.8801, lon: 102.8329 },
  { name: '贵阳', lat: 26.6470, lon: 106.6302 },
  { name: '南宁', lat: 22.8170, lon: 108.3665 },
  { name: '兰州', lat: 36.0611, lon: 103.8343 },
  { name: '太原', lat: 37.8706, lon: 112.5489 },
  { name: '合肥', lat: 31.8206, lon: 117.2272 },
  { name: '南昌', lat: 28.6820, lon: 115.8579 },
  { name: '石家庄', lat: 38.0428, lon: 114.5149 },
  { name: '呼和浩特', lat: 40.8414, lon: 111.7519 },
  { name: '乌鲁木齐', lat: 43.8256, lon: 87.6168 },
  { name: '拉萨', lat: 29.6500, lon: 91.1000 },
  { name: '银川', lat: 38.4872, lon: 106.2309 },
  { name: '西宁', lat: 36.6171, lon: 101.7782 },
  { name: '海口', lat: 20.0440, lon: 110.1999 },
  { name: '三亚', lat: 18.2528, lon: 109.5120 },
  { name: '珠海', lat: 22.2710, lon: 113.5767 },
  { name: '东莞', lat: 23.0207, lon: 113.7518 },
  { name: '佛山', lat: 23.0218, lon: 113.1219 },
  { name: '无锡', lat: 31.4912, lon: 120.3119 },
  { name: '宁波', lat: 29.8683, lon: 121.5440 },
  { name: '温州', lat: 27.9939, lon: 120.6994 },
];

// 计算两点距离（km）
function getDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

// 查找最近的城市（50km 以内）
function findNearbyCity(lat, lon) {
  let nearest = null;
  let minDist = Infinity;
  
  for (const city of CITIES) {
    const dist = getDistance(lat, lon, city.lat, city.lon);
    if (dist < minDist) {
      minDist = dist;
      nearest = city;
    }
  }
  
  // 只返回 50km 以内的城市
  return minDist <= 50 ? nearest : null;
}

async function searchCity(query) {
  // 先从内置城市库搜索
  const builtinResults = builtinFallback(query);
  if (builtinResults.length > 0) {
    console.log('[Location] 使用内置城市搜索');
    return { data: builtinResults };
  }
  
  // 内置库没有匹配，尝试 API（3秒超时）
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(query)}&addressdetails=1&limit=10&accept-language=zh-CN&countrycodes=cn`;
    const resp = await fetch(url, {
      headers: {
        'accept': 'application/json',
        'user-agent': 'weather-recommend/0.1 (miniapp)',
        'accept-language': 'zh-CN,zh;q=0.9'
      },
      signal: controller.signal
    });
    clearTimeout(timeout);
    
    if (!resp.ok) {
      return { data: builtinResults };
    }
    const arr = await resp.json();
    const results = (Array.isArray(arr) ? arr : []).map((it) => {
      const addr = it.address || {};
      const city = addr.city || addr.town || addr.village || addr.state || '';
      const district = addr.suburb || addr.county || addr.neighbourhood || '';
      return {
        name: city || it.display_name || '未知',
        city,
        district,
        country: addr.country || '',
        lat: Number(it.lat),
        lon: Number(it.lon),
        displayName: it.display_name || ''
      };
    });
    return { data: results.length ? results : builtinResults };
  } catch (e) {
    console.log('[Location] 搜索 API 超时');
    return { data: builtinResults };
  }
}

function builtinFallback(query) {
  // 使用与 CITIES 相同的城市列表
  const lib = CITIES.map(c => ({
    name: c.name,
    city: c.name,
    lat: c.lat,
    lon: c.lon,
    displayName: `${c.name}, 中国`
  }));
  const q = (query || '').toLowerCase();
  return lib.filter(it => it.name.includes(q) || it.city.includes(q));
}

module.exports = { reverseGeocode, searchCity };

