const { beaufortFromKmh, codeToText, degToDir } = require('./utils');

function readQWeatherKey() {
  const raw = String(process.env.QWEATHER_KEY || '').trim();
  const text = raw.toLowerCase();
  if (!text) return '';
  if (text === 'your_qweather_key_here' || text.startsWith('your_')) return '';
  return raw;
}

async function fetchJsonWithTimeout(url, timeoutMs) {
  const ms = Number(timeoutMs) > 0 ? Number(timeoutMs) : 8000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const resp = await fetch(url, {
      headers: { 'accept': 'application/json' },
      signal: controller.signal
    });
    if (!resp.ok) throw new Error(`weather_upstream_http_${resp.status}`);
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

async function getCurrentWeather(lat, lon, options) {
  const opts = options || {};
  const provider = (opts.provider || process.env.WEATHER_PROVIDER || 'open-meteo').toLowerCase();
  if (provider === 'qweather') {
    return await getFromQWeather(lat, lon);
  }
  return await getFromOpenMeteo(lat, lon);
}

async function getFromOpenMeteo(lat, lon) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m&windspeed_unit=kmh&timezone=auto`;
  const json = await fetchJsonWithTimeout(url, 8000);
  const c = json.current || {};
  const temp = c.temperature_2m;
  const feelsLike = c.apparent_temperature;
  const humidity = c.relative_humidity_2m;
  const precip = c.precipitation;
  const weatherCode = c.weather_code;
  const windSpeedKmh = c.wind_speed_10m;
  const windDirDeg = c.wind_direction_10m;

  return {
    data: {
      temp: Number.isFinite(temp) ? Math.round(temp) : null,
      feelsLike: Number.isFinite(feelsLike) ? Math.round(feelsLike) : null,
      humidity: Number.isFinite(humidity) ? Math.round(humidity) : null,
      precipitation: Number.isFinite(precip) ? precip : null,
      text: codeToText(weatherCode),
      windDir: degToDir(windDirDeg),
      windScale: beaufortFromKmh(windSpeedKmh),
      obsTime: new Date().toISOString(),
    }
  };
}

async function getFromQWeather(lat, lon) {
  const key = readQWeatherKey();
  if (!key) throw new Error('QWEATHER_KEY missing');
  // 1) get location id
  const locJson = await fetchJsonWithTimeout(`https://geoapi.qweather.com/v2/city/lookup?location=${lon},${lat}&key=${key}`, 8000);
  const locationId = locJson.location && locJson.location[0] && locJson.location[0].id;
  if (!locationId) throw new Error('qweather location id not found');
  // 2) get weather
  const wJson = await fetchJsonWithTimeout(`https://devapi.qweather.com/v7/weather/now?location=${locationId}&key=${key}`, 8000);
  const now = wJson.now || {};
  return {
    data: {
      temp: now.temp ? Number(now.temp) : null,
      feelsLike: now.feelsLike ? Number(now.feelsLike) : null,
      humidity: now.humidity ? Number(now.humidity) : null,
      precipitation: now.precip ? Number(now.precip) : null,
      text: now.text || '-',
      windDir: now.windDir || '-',
      windScale: now.windScale ? Number(now.windScale) : null,
      obsTime: now.obsTime || new Date().toISOString(),
    }
  };
}

module.exports = { getCurrentWeather };
