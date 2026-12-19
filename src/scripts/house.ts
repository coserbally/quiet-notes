// Percentages relative to the artwork, first isometric, then front elevation.
type Spot = [
  action: string,
  x: number,
  y: number,
  frontX: number,
  frontY: number,
  zh: string,
  en: string,
];
export const rooms: { key: string; zh: string; en: string; spots: Spot[] }[] = [
  {
    key: 'entry',
    zh: '玄关',
    en: 'Entrance',
    spots: [
      ['home', 39, 37, 36, 44, '返回首页', 'Return home'],
      ['phone', 28.9, 36.7, 21.6, 31, '给我发邮件', 'Email me'],
      ['guest', 27.5, 55.5, 16, 61, '查看留言', 'Read messages'],
      ['pen', 33.5, 53.5, 20.6, 60, '写留言', 'Write a message'],
      ['livingDoor', 70, 43, 79, 44, '去客厅', 'Enter living room'],
    ],
  },
  {
    key: 'living',
    zh: '客厅',
    en: 'Living room',
    spots: [
      ['film', 68.5, 43, 70, 41, '电视 · 影像收藏', 'Television'],
      ['music', 79, 55, 89, 53, '唱片机', 'Turntable'],
      ['cabinet', 57.5, 43, 52, 53, '私人收藏', 'Keepsakes'],
      ['lamp', 49, 34, 40, 37, '落地灯', 'Floor lamp'],
    ],
  },
  {
    key: 'kitchen',
    zh: '厨房',
    en: 'Kitchen',
    spots: [
      ['kitchen', 67, 53, 77, 55, '食谱', 'Recipes'],
      ['coffee', 77, 57, 90, 52, '煮咖啡', 'Brew coffee'],
      ['lamp', 31, 43, 26, 38, '橱柜灯', 'Counter light'],
    ],
  },
  {
    key: 'dining',
    zh: '餐厅',
    en: 'Dining room',
    spots: [
      ['dining', 49, 53, 49, 57, '餐桌记忆', 'Meals & memories'],
      ['photo', 56, 57, 54, 62, '餐桌照片', 'Dining photos'],
      ['lamp', 18, 44, 7, 35, '落地灯', 'Floor lamp'],
    ],
  },
  {
    key: 'study',
    zh: '书房',
    en: 'Study',
    spots: [
      ['books', 48, 29, 51, 30, '研究书架', 'Research shelf'],
      ['drawer', 25, 63, 10, 70, '抽屉 · 方块游戏', 'Drawer · Blocks'],
      ['globe', 67, 45, 73, 49, '漫步世间', 'Travel the world'],
      ['computer', 53, 40, 52, 46, '星球导航', 'Planet navigation'],
    ],
  },
  {
    key: 'bath',
    zh: '浴室',
    en: 'Bathroom',
    spots: [
      ['water', 39, 41, 32, 47, '浴缸放水', 'Run the tap'],
      ['mirror', 64, 30, 58, 27, '镜面雾气', 'Mist the mirror'],
      ['lamp', 49, 19, 53, 14, '浴室灯', 'Light'],
    ],
  },
  {
    key: 'bedroom',
    zh: '卧室',
    en: 'Bedroom',
    spots: [
      ['cabinet', 26, 44, 23, 46, '衣柜 · 旧物', 'Wardrobe · Keepsakes'],
      ['oldest', 29, 62, 16, 75, '最早的随手记', 'First memory'],
      ['drawer', 51, 72, 70, 76, '童年游戏', 'Childhood game'],
      ['clock', 53, 47, 49, 58, '床头钟', 'Clock'],
      ['lamp', 82, 56, 90, 51, '床头灯', 'Bedside lamp'],
      ['desk', 68, 32, 70, 26, '旧相册', 'Photo album'],
      ['diary', 80, 63, 94, 61, '床头日记', 'Diary'],
    ],
  },
];

export const entrance = rooms.find((room) => room.key === 'entry')!;
