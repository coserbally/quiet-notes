import destinations from '../data/travel-destinations.json';

export interface TravelEarthEntry {
  id: string;
  title: string;
  href: string;
  destination: string;
  /** Country / province name shown next to the lit flag. */
  label: string;
  lng: number;
  lat: number;
  /** Floating photo (cover or first image); empty when the post has none. */
  photo: string;
  /** Flag image for visited countries; province posts use the CN flag. */
  flag: string;
  /** Province glyph (e.g. 鲁) for CN-* destinations, empty otherwise. */
  glyph: string;
}

type LngLat = readonly [lng: number, lat: number];

/**
 * Representative coordinates per destination code. Country codes use the
 * capital / best-known city so the lit flag sits somewhere recognisable;
 * province codes use the provincial capital. Unknown codes simply do not
 * appear on the globe yet — add a line here to light them up.
 */
const COUNTRY_COORDS: Record<string, LngLat> = {
  CN: [116.4, 39.9],
  HK: [114.17, 22.32],
  MO: [113.54, 22.2],
  TW: [121.56, 25.03],
  JP: [139.69, 35.69],
  KR: [126.98, 37.57],
  KP: [125.75, 39.03],
  MN: [106.91, 47.92],
  SG: [103.82, 1.35],
  MY: [101.69, 3.14],
  TH: [100.5, 13.76],
  VN: [105.85, 21.03],
  PH: [120.98, 14.6],
  ID: [106.85, -6.21],
  BN: [114.94, 4.89],
  KH: [104.92, 11.54],
  LA: [102.63, 17.97],
  MM: [96.17, 16.84],
  IN: [77.21, 28.61],
  PK: [73.14, 33.73],
  BD: [90.41, 23.81],
  LK: [79.86, 6.93],
  NP: [85.32, 27.71],
  BT: [89.59, 27.47],
  MV: [73.51, 4.18],
  KZ: [71.43, 51.13],
  UZ: [69.24, 41.3],
  KG: [74.57, 42.87],
  TJ: [68.79, 38.54],
  TM: [58.38, 37.95],
  AF: [69.21, 34.53],
  IR: [51.39, 35.69],
  IQ: [44.37, 33.31],
  SA: [46.68, 24.71],
  AE: [55.27, 25.2],
  QA: [51.53, 25.29],
  KW: [47.98, 29.38],
  OM: [58.41, 23.59],
  BH: [50.59, 26.23],
  IL: [35.21, 31.78],
  JO: [35.93, 31.95],
  LB: [35.5, 33.89],
  TR: [32.86, 39.93],
  GE: [44.79, 41.72],
  AM: [44.51, 40.19],
  AZ: [49.87, 40.41],
  RU: [37.62, 55.76],
  UA: [30.52, 50.45],
  BY: [27.56, 53.9],
  PL: [21.01, 52.23],
  DE: [13.4, 52.52],
  FR: [2.35, 48.86],
  GB: [-0.13, 51.51],
  IE: [-6.26, 53.35],
  NL: [4.9, 52.37],
  BE: [4.35, 50.85],
  LU: [6.13, 49.61],
  CH: [7.45, 46.95],
  AT: [16.37, 48.21],
  CZ: [14.42, 50.07],
  SK: [17.11, 48.14],
  HU: [19.05, 47.5],
  ES: [-3.7, 40.42],
  PT: [-9.14, 38.72],
  IT: [12.5, 41.89],
  GR: [23.73, 37.98],
  HR: [15.98, 45.81],
  SI: [14.51, 46.05],
  BA: [18.41, 43.86],
  RS: [20.46, 44.82],
  ME: [19.26, 42.44],
  AL: [19.82, 41.33],
  MK: [21.43, 41.99],
  BG: [23.32, 42.7],
  RO: [26.1, 44.43],
  MD: [28.83, 47.01],
  LT: [25.28, 54.69],
  LV: [24.11, 56.95],
  EE: [24.75, 59.44],
  FI: [24.94, 60.17],
  SE: [18.07, 59.33],
  NO: [10.75, 59.91],
  DK: [12.57, 55.68],
  IS: [-21.94, 64.15],
  MT: [14.51, 35.9],
  CY: [33.38, 35.19],
  AD: [1.52, 42.51],
  MC: [7.42, 43.74],
  LI: [9.52, 47.14],
  SM: [12.47, 43.94],
  VA: [12.45, 41.9],
  US: [-77.04, 38.9],
  CA: [-75.7, 45.42],
  MX: [-99.13, 19.43],
  GT: [-90.51, 14.63],
  BZ: [-88.77, 17.25],
  HN: [-87.21, 14.1],
  SV: [-89.22, 13.69],
  NI: [-86.24, 12.11],
  CR: [-84.09, 9.93],
  PA: [-79.52, 8.98],
  CU: [-82.37, 23.11],
  JM: [-76.79, 17.99],
  BS: [-77.35, 25.04],
  DO: [-69.93, 18.49],
  HT: [-72.34, 18.54],
  PR: [-66.11, 18.47],
  TT: [-61.51, 10.65],
  BB: [-59.61, 13.1],
  BR: [-47.93, -15.79],
  AR: [-58.44, -34.6],
  CL: [-70.67, -33.45],
  PE: [-77.04, -12.05],
  CO: [-74.08, 4.71],
  VE: [-66.9, 10.48],
  EC: [-78.62, -0.18],
  BO: [-68.15, -16.49],
  PY: [-57.58, -25.26],
  UY: [-56.16, -34.9],
  GY: [-58.16, 6.8],
  SR: [-55.2, 5.85],
  EG: [31.24, 30.06],
  MA: [-6.84, 33.97],
  DZ: [3.04, 36.75],
  TN: [10.18, 36.8],
  LY: [13.19, 32.9],
  SD: [32.53, 15.5],
  ET: [38.76, 9.03],
  KE: [36.82, -1.29],
  TZ: [39.28, -6.79],
  UG: [32.58, 0.35],
  RW: [30.06, -1.94],
  ZA: [28.19, -25.75],
  NA: [17.07, -22.56],
  BW: [25.91, -24.63],
  ZW: [31.05, -17.83],
  ZM: [28.32, -15.42],
  MZ: [32.57, -25.97],
  MG: [47.52, -18.91],
  MU: [57.5, -20.16],
  SC: [55.45, -4.62],
  NG: [7.49, 9.06],
  GH: [-0.19, 5.6],
  CI: [-4.01, 5.36],
  SN: [-17.45, 14.72],
  CM: [11.52, 3.85],
  AO: [13.23, -8.81],
  AU: [149.13, -35.28],
  NZ: [174.78, -41.29],
  FJ: [178.44, -18.14],
  PG: [147.18, -9.44],
  PF: [-149.57, -17.68],
  NC: [166.46, -22.27],
  GU: [144.79, 13.44],
};

const PROVINCE_COORDS: Record<string, LngLat> = {
  'CN-110000': [116.4, 39.9],
  'CN-120000': [117.2, 39.13],
  'CN-130000': [114.51, 38.04],
  'CN-140000': [112.55, 37.87],
  'CN-150000': [111.75, 40.84],
  'CN-210000': [123.43, 41.81],
  'CN-220000': [125.32, 43.89],
  'CN-230000': [126.64, 45.76],
  'CN-310000': [121.47, 31.23],
  'CN-320000': [118.8, 32.06],
  'CN-330000': [120.21, 30.25],
  'CN-340000': [117.28, 31.86],
  'CN-350000': [119.3, 26.08],
  'CN-360000': [115.86, 28.68],
  'CN-370000': [117.12, 36.65],
  'CN-410000': [113.63, 34.75],
  'CN-420000': [114.3, 30.59],
  'CN-430000': [112.94, 28.23],
  'CN-440000': [113.26, 23.13],
  'CN-450000': [108.37, 22.82],
  'CN-460000': [110.32, 20.03],
  'CN-500000': [106.55, 29.56],
  'CN-510000': [104.07, 30.66],
  'CN-520000': [106.63, 26.65],
  'CN-530000': [102.71, 25.04],
  'CN-540000': [91.14, 29.65],
  'CN-610000': [108.94, 34.34],
  'CN-620000': [103.83, 36.06],
  'CN-630000': [101.78, 36.62],
  'CN-640000': [106.23, 38.49],
  'CN-650000': [87.62, 43.83],
  'CN-710000': [121.56, 25.03],
  'CN-810000': [114.17, 22.32],
  'CN-820000': [113.54, 22.2],
};

/**
 * City-level hints matched against the post title / place, so a post about
 * a specific city lands on that city instead of the country capital.
 * Extend freely; the first matching hint wins.
 */
const CITY_HINTS: { match: string; coords: LngLat }[] = [
  { match: '亚庇', coords: [116.07, 5.98] },
  { match: 'Kota Kinabalu', coords: [116.07, 5.98] },
  { match: '东京', coords: [139.69, 35.69] },
  { match: 'Tokyo', coords: [139.69, 35.69] },
  { match: 'Singapore', coords: [103.82, 1.35] },
  { match: '新加坡', coords: [103.82, 1.35] },
  { match: '吉隆坡', coords: [101.69, 3.14] },
  { match: '曼谷', coords: [100.5, 13.76] },
  { match: '清迈', coords: [98.98, 18.79] },
  { match: '首尔', coords: [126.98, 37.57] },
  { match: '济州', coords: [126.53, 33.5] },
  { match: '大阪', coords: [135.5, 34.69] },
  { match: '京都', coords: [135.77, 35.01] },
  { match: '北海道', coords: [141.35, 43.06] },
  { match: '冲绳', coords: [127.68, 26.21] },
  { match: '台北', coords: [121.56, 25.03] },
  { match: '香港', coords: [114.17, 22.32] },
  { match: '澳门', coords: [113.54, 22.2] },
  { match: '深圳', coords: [114.06, 22.55] },
  { match: '广州', coords: [113.26, 23.13] },
  { match: '上海', coords: [121.47, 31.23] },
  { match: '北京', coords: [116.4, 39.9] },
  { match: '成都', coords: [104.07, 30.66] },
  { match: '西安', coords: [108.94, 34.34] },
  { match: '杭州', coords: [120.21, 30.25] },
  { match: '青岛', coords: [120.38, 36.07] },
  { match: '济南', coords: [117.12, 36.65] },
  { match: '巴黎', coords: [2.35, 48.86] },
  { match: '伦敦', coords: [-0.13, 51.51] },
  { match: '冰岛', coords: [-21.94, 64.15] },
  { match: '悉尼', coords: [151.21, -33.87] },
  { match: '纽约', coords: [-74.01, 40.71] },
  { match: '洛杉矶', coords: [-118.24, 34.05] },
  { match: '旧金山', coords: [-122.42, 37.77] },
  { match: '夏威夷', coords: [-157.86, 21.31] },
  { match: '巴厘', coords: [115.09, -8.34] },
  { match: '马尔代夫', coords: [73.51, 4.18] },
  { match: '迪拜', coords: [55.27, 25.2] },
  { match: '开罗', coords: [31.24, 30.06] },
  { match: '撒哈拉', coords: [-5.9, 31.15] },
];

const countries = destinations.countries as Record<string, string>;
const provinces = destinations.provinces as Record<
  string,
  { name: string; glyph: string; path: string }
>;

export interface TravelEarthPost {
  id: string;
  title: string;
  href: string;
  destination: string;
  place: string;
  photo: string;
  flag: string;
}

/**
 * Turn travel posts into globe entries. Posts without a destination, or
 * with a destination we have no coordinates for, are skipped (never a
 * build error) and simply stay in the regular list below the globe.
 */
export function travelEarthEntries(
  posts: TravelEarthPost[],
): TravelEarthEntry[] {
  const entries: TravelEarthEntry[] = [];
  for (const post of posts) {
    const destination = post.destination.trim();
    if (!destination) continue;
    const province = provinces[destination];
    const countryName = countries[destination];
    const hint = CITY_HINTS.find(
      (h) => post.title.includes(h.match) || post.place.includes(h.match),
    );
    const coords =
      hint?.coords ??
      PROVINCE_COORDS[destination] ??
      COUNTRY_COORDS[destination];
    if (!coords) continue;
    entries.push({
      id: post.id,
      title: post.title,
      href: post.href,
      destination,
      label: province?.name ?? countryName ?? post.place ?? destination,
      lng: coords[0],
      lat: coords[1],
      photo: post.photo,
      flag: post.flag,
      glyph: province?.glyph ?? '',
    });
  }
  return entries;
}
