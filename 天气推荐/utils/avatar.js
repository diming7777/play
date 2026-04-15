const AVATAR_STORAGE_KEY = 'avatar_profile_v2';

const FACE_SHAPES = ['oval', 'round', 'square', 'heart'];
const SKIN_TONES = ['porcelain', 'warm', 'wheat', 'tan', 'deep'];
const HAIR_STYLES = ['buzz', 'short', 'parted', 'wavy'];
const HAIR_COLORS = ['black', 'brown', 'chestnut', 'blonde'];
const EYE_STYLES = ['natural', 'almond', 'sharp', 'smile'];
const EYE_COLORS = ['dark', 'brown', 'hazel', 'gray'];
const MOUTH_STYLES = ['neutral', 'soft-smile', 'smile', 'confident'];
const BODY_TYPES = ['slim', 'athletic', 'curvy'];

const AVATAR_OPTIONS = {
  faceShape: [
    { value: 'oval', label: '椭圆' },
    { value: 'round', label: '圆脸' },
    { value: 'square', label: '方脸' },
    { value: 'heart', label: '心形' }
  ],
  skinTone: [
    { value: 'porcelain', label: '冷白' },
    { value: 'warm', label: '暖白' },
    { value: 'wheat', label: '小麦' },
    { value: 'tan', label: '健康' },
    { value: 'deep', label: '深色' }
  ],
  hairStyle: [
    { value: 'buzz', label: '寸头' },
    { value: 'short', label: '短发' },
    { value: 'parted', label: '侧分' },
    { value: 'wavy', label: '微卷' }
  ],
  hairColor: [
    { value: 'black', label: '自然黑' },
    { value: 'brown', label: '深棕' },
    { value: 'chestnut', label: '栗棕' },
    { value: 'blonde', label: '浅金' }
  ],
  eyeStyle: [
    { value: 'natural', label: '自然眼' },
    { value: 'almond', label: '杏仁眼' },
    { value: 'sharp', label: '锐利眼' },
    { value: 'smile', label: '笑眼' }
  ],
  eyeColor: [
    { value: 'dark', label: '深黑' },
    { value: 'brown', label: '棕色' },
    { value: 'hazel', label: '琥珀' },
    { value: 'gray', label: '灰蓝' }
  ],
  mouthStyle: [
    { value: 'neutral', label: '平直' },
    { value: 'soft-smile', label: '微笑' },
    { value: 'smile', label: '笑容' },
    { value: 'confident', label: '自信' }
  ],
  bodyType: [
    { value: 'slim', label: '修长' },
    { value: 'athletic', label: '标准' },
    { value: 'curvy', label: '饱满' }
  ]
};

const AVATAR_SLIDERS = [
  { field: 'headScale', label: '头部大小', min: 90, max: 118 },
  { field: 'eyeScale', label: '眼睛大小', min: 85, max: 125 },
  { field: 'eyeDistance', label: '眼距', min: 0, max: 12 },
  { field: 'mouthHeight', label: '嘴位', min: 0, max: 12 }
];

const DEFAULT_AVATAR = {
  faceShape: 'oval',
  skinTone: 'warm',
  hairStyle: 'parted',
  hairColor: 'black',
  eyeStyle: 'natural',
  eyeColor: 'dark',
  mouthStyle: 'soft-smile',
  bodyType: 'athletic',
  headScale: 100,
  eyeScale: 100,
  eyeDistance: 6,
  mouthHeight: 6
};

const SKIN_PALETTE = {
  porcelain: { high: '#ffe6d6', low: '#f2c6aa', neckHigh: '#f8d8c4', neckLow: '#eab894', ear: '#e8b892' },
  warm: { high: '#f9d8bf', low: '#e8b48f', neckHigh: '#f0c7a8', neckLow: '#dcaa85', ear: '#e1ad87' },
  wheat: { high: '#eec7a7', low: '#d69b74', neckHigh: '#e3ba97', neckLow: '#cd956f', ear: '#d59d78' },
  tan: { high: '#ddb08d', low: '#c07f58', neckHigh: '#d49f7f', neckLow: '#b4744f', ear: '#c98964' },
  deep: { high: '#bf8a66', low: '#8f5839', neckHigh: '#a87453', neckLow: '#844d30', ear: '#9f6848' }
};

const HAIR_PALETTE = {
  black: { high: '#2b3242', low: '#121722' },
  brown: { high: '#58453f', low: '#322421' },
  chestnut: { high: '#785744', low: '#472e24' },
  blonde: { high: '#cfad75', low: '#9f7a47' }
};

const EYE_PALETTE = {
  dark: '#111827',
  brown: '#3a2b22',
  hazel: '#5f4a2f',
  gray: '#36465e'
};

function clamp(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  if (n < min) return min;
  if (n > max) return max;
  return Math.round(n);
}

function pickEnum(value, list, fallback) {
  return list.includes(value) ? value : fallback;
}

function normalizeAvatar(profile) {
  const src = profile && typeof profile === 'object' ? profile : {};
  return {
    faceShape: pickEnum(src.faceShape, FACE_SHAPES, DEFAULT_AVATAR.faceShape),
    skinTone: pickEnum(src.skinTone, SKIN_TONES, DEFAULT_AVATAR.skinTone),
    hairStyle: pickEnum(src.hairStyle, HAIR_STYLES, DEFAULT_AVATAR.hairStyle),
    hairColor: pickEnum(src.hairColor, HAIR_COLORS, DEFAULT_AVATAR.hairColor),
    eyeStyle: pickEnum(src.eyeStyle, EYE_STYLES, DEFAULT_AVATAR.eyeStyle),
    eyeColor: pickEnum(src.eyeColor, EYE_COLORS, DEFAULT_AVATAR.eyeColor),
    mouthStyle: pickEnum(src.mouthStyle, MOUTH_STYLES, DEFAULT_AVATAR.mouthStyle),
    bodyType: pickEnum(src.bodyType, BODY_TYPES, DEFAULT_AVATAR.bodyType),
    headScale: clamp(src.headScale, 90, 118, DEFAULT_AVATAR.headScale),
    eyeScale: clamp(src.eyeScale, 85, 125, DEFAULT_AVATAR.eyeScale),
    eyeDistance: clamp(src.eyeDistance, 0, 12, DEFAULT_AVATAR.eyeDistance),
    mouthHeight: clamp(src.mouthHeight, 0, 12, DEFAULT_AVATAR.mouthHeight)
  };
}

function styleToString(styleObj) {
  return Object.keys(styleObj).map((key) => `${key}:${styleObj[key]}`).join(';');
}

function getAvatarRender(profile) {
  const avatar = normalizeAvatar(profile);
  const skin = SKIN_PALETTE[avatar.skinTone] || SKIN_PALETTE.warm;
  const hair = HAIR_PALETTE[avatar.hairColor] || HAIR_PALETTE.black;
  const eye = EYE_PALETTE[avatar.eyeColor] || EYE_PALETTE.dark;

  const headScaleRate = avatar.headScale / 100;
  const headWidth = Math.round(64 * headScaleRate);
  const headHeight = Math.round(74 * headScaleRate);
  const headTop = Math.round(18 - (avatar.headScale - 100) * 0.24);
  const neckTop = headTop + headHeight - 4;

  const eyeGap = avatar.eyeDistance - 6;
  const eyeLeft = 8 - eyeGap;
  const eyeRight = 26 + eyeGap;
  const eyeHighlightLeft = eyeLeft + 1;
  const eyeHighlightRight = eyeRight + 1;

  const eyeScaleRate = avatar.eyeScale / 100;
  const eyeTop = 32 - Math.round((avatar.eyeScale - 100) * 0.05);

  const mouthTop = 55 + (avatar.mouthHeight - 6);

  return {
    avatar: avatar,
    classes: {
      wrap: `body-${avatar.bodyType}`,
      head: `shape-${avatar.faceShape}`,
      hair: `style-${avatar.hairStyle}`,
      eyes: `style-${avatar.eyeStyle}`,
      mouth: `style-${avatar.mouthStyle}`
    },
    styles: {
      head: styleToString({
        top: `${headTop}px`,
        width: `${headWidth}px`,
        height: `${headHeight}px`,
        color: skin.ear,
        background: `linear-gradient(180deg, ${skin.high} 0%, ${skin.low} 100%)`,
        border: `1px solid ${skin.low}`
      }),
      hair: styleToString({
        background: `linear-gradient(180deg, ${hair.high} 0%, ${hair.low} 100%)`
      }),
      eyes: styleToString({
        top: `${eyeTop}px`,
        transform: `translateX(-50%) scale(${eyeScaleRate})`,
        background: `radial-gradient(circle at ${eyeLeft}px 5px, ${eye} 2.6px, transparent 3.4px),radial-gradient(circle at ${eyeRight}px 5px, ${eye} 2.6px, transparent 3.4px),radial-gradient(circle at ${eyeHighlightLeft}px 4px, rgba(255,255,255,0.65) 0.8px, transparent 1.4px),radial-gradient(circle at ${eyeHighlightRight}px 4px, rgba(255,255,255,0.65) 0.8px, transparent 1.4px)`
      }),
      mouth: styleToString({
        top: `${mouthTop}px`
      }),
      neck: styleToString({
        top: `${neckTop}px`,
        background: `linear-gradient(180deg, ${skin.neckHigh} 0%, ${skin.neckLow} 100%)`
      }),
      arm: styleToString({
        background: `linear-gradient(180deg, #d4ddeb 0%, #c6d1e3 74%, ${skin.high} 74%, ${skin.low} 100%)`
      })
    }
  };
}

module.exports = {
  AVATAR_STORAGE_KEY,
  AVATAR_OPTIONS,
  AVATAR_SLIDERS,
  DEFAULT_AVATAR,
  normalizeAvatar,
  getAvatarRender
};
