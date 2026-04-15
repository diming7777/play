/**
 * 根据天气条件生成穿衣建议
 * @param {number} temperatureCelsius - 实际温度（摄氏度）
 * @param {number} feelsLikeCelsius - 体感温度（摄氏度）
 * @param {number} humidityPercent - 湿度百分比
 * @param {number} precipitationMm - 降水量（毫米）
 * @param {number} windScale - 风力等级
 * @param {string} conditionText - 天气状况描述
 * @returns {string} 穿衣建议文本
 */
function getClothingRecommendation({ temperatureCelsius, windScale, conditionText, feelsLikeCelsius, humidityPercent, precipitationMm }) {
  const rawT = Number.isFinite(temperatureCelsius) ? temperatureCelsius : 20;
  const t = Number.isFinite(feelsLikeCelsius) ? feelsLikeCelsius : rawT;
  const w = Number.isFinite(windScale) ? windScale : 2;
  const c = (conditionText || '').toLowerCase();
  const h = Number.isFinite(humidityPercent) ? humidityPercent : null;
  const p = Number.isFinite(precipitationMm) ? precipitationMm : 0;

  let layers = '';
  if (t >= 30) layers = '短袖短裤，注意补水与防晒';
  else if (t >= 24) layers = '短袖长裤或薄裙，防晒为主';
  else if (t >= 18) layers = '薄长袖+长裤，早晚可加薄外套';
  else if (t >= 12) layers = '薄外套/卫衣+长裤';
  else if (t >= 6) layers = '夹克+长袖+长裤，注意保暖';
  else if (t >= 0) layers = '厚外套/羽绒+毛衣+长裤';
  else layers = '厚羽绒+帽子手套围巾，尽量减少外出';

  let notes = [];
  if (c.includes('雨') || c.includes('rain') || p > 0) notes.push('携带雨具');
  if (c.includes('雪') || c.includes('snow')) notes.push('路滑防滑');
  if (c.includes('雾') || c.includes('霾') || c.includes('haze') || c.includes('fog')) notes.push('佩戴口罩');
  if (w >= 5) notes.push('大风注意防风保暖');
  if (h !== null && h >= 80 && t >= 26) notes.push('闷热，尽量选择速干透气材质');
  if (h !== null && h <= 30 && t <= 5) notes.push('空气干燥，注意皮肤保湿');

  return [layers, notes.length ? `提示：${notes.join('、')}` : ''].filter(Boolean).join('；');
}

module.exports = { getClothingRecommendation };

