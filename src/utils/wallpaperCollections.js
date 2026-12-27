// 精选集只保存作品索引、出处与署名，图片在选中时按需加载。
const commons = [
  ['e/e9/Mount_Rainier_and_lake_reflection.jpg', '雷尼尔山倒影', 'US National Park Service', 'Public domain'],
  ['b/b6/Evening_pink_cloud_Oia.jpg', '伊亚晚霞', 'Dinkum', 'CC0'],
  ['9/95/Lake_Kawaguchiko_Sakura_Mount_Fuji_3.JPG', '河口湖樱花与富士山', 'Midori', 'CC BY 3.0'],
  ['7/76/Cathedral_Peak_and_Lake_in_Yosemite.jpg', '优胜美地 · 教堂峰', 'Frank Kovalchek', 'CC BY 2.0'],
  ['6/65/Cyclades_Mill.jpg', '基克拉泽斯风车', 'Wolfgang Staudt', 'CC BY 2.0'],
  ['b/b5/GothafossWinter.jpg', '冬日众神瀑布', 'Andreas Tille', 'CC BY-SA 4.0'],
  ['9/94/Mount_Fuji_from_Jurigi_Plateau.jpg', '十里木高原远眺富士山', 'Alpsdake', 'CC BY-SA 4.0'],
  ['0/0b/Bridalveil_Fall_-_Yosemite_National_Park.jpg', '新娘面纱瀑布', 'Rachot Moragraan', 'CC BY-SA 3.0'],
  ['2/2f/Cap_Vestrahorn_from_Vikurfjall_Ring_Road.JPG', '冰岛 · 西角山', 'Borvan53', 'CC BY-SA 3.0'],
  ['4/4d/Mount_Rainier_cloud_cover.jpg', '雷尼尔山云海', 'Jordan Goss', 'Public domain'],
  ['1/1e/Church_in_Santorin.jpg', '圣托里尼教堂', 'Thomas', 'CC BY 2.0'],
  ['8/8b/Buck_Mountain_Grand_Teton_NP1.jpg', '大提顿 · 巴克山', 'Acroterion', 'CC BY-SA 4.0'],
].map(([path, name, credit, license]) => {
  const file = path.split('/').pop();
  return {
    id: `commons:${file}`, name, credit, license, source: 'Wikimedia Commons',
    url: `https://upload.wikimedia.org/wikipedia/commons/thumb/${path}/1920px-${file}`,
    creditUrl: `https://commons.wikimedia.org/wiki/File:${file}`,
  };
});

// https://esahubble.org/copyright/  原样保留各作品页面的完整署名。
const hubble = [
  ['heic2007a', '宇宙珊瑚礁', 'NASA, ESA, and STScI'],
  ['heic1501a', '创生之柱', 'NASA, ESA/Hubble and the Hubble Heritage Team'],
  ['heic1608a', '气泡星云', 'NASA, ESA, Hubble Heritage Team'],
  ['potw1345a', '触须星系', 'ESA/Hubble & NASA'],
  ['heic1307a', '马头星云', 'NASA, ESA, and the Hubble Heritage Team (AURA/STScI)'],
  ['heic1808a', '礁湖星云', 'NASA, ESA, STScI'],
  ['heic0910h', '蝴蝶星云', 'NASA, ESA and the Hubble SM4 ERO Team'],
  ['opo0328a', '草帽星系', 'NASA/ESA and The Hubble Heritage Team (STScI/AURA)'],
  ['heic0817a', '英仙座星系团 · NGC 1275', 'NASA, ESA and Andy Fabian (University of Cambridge, UK)'],
  ['heic0406a', '哈勃超深场', 'NASA, ESA, and S. Beckwith (STScI) and the HUDF Team'],
  ['heic0715a', '星团 · NGC 3603', 'NASA, ESA and the Hubble Heritage (STScI/AURA)-ESA/Hubble Collaboration'],
  ['heic1917a', '土星', 'NASA, ESA, A. Simon (Goddard Space Flight Center), and M.H. Wong (University of California, Berkeley)'],
].map(([id, name, credit]) => ({
  id: `hubble:${id}`, name, credit, license: 'CC BY 4.0', source: 'ESA/Hubble',
  url: `https://cdn.esahubble.org/archives/images/wallpaper4/${id}.jpg`,
  creditUrl: `https://esahubble.org/images/${id}/`,
}));

const builtin = [
  ['alpine-dawn', '雪峰晨曦'],
  ['aurora-night', '极光夜空'],
  ['cloud-harbor', '云港晴空'],
  ['coastal-dusk', '海岸暮色'],
  ['desert-moon', '沙丘月夜'],
  ['emerald-mist', '青岚薄雾'],
  ['glacier-blue', '冰川蓝调'],
  ['lavender-bloom', '薰衣草花田'],
].map(([id, name]) => ({
  id: `builtin:${id}`, name, credit: 'Y-Tab 内置插画', source: 'Y-Tab',
  url: `./wallpapers/${id}.svg`, creditUrl: '',
}));

export const collections = { commons, hubble, builtin };

export const licenseLinks = {
  'CC0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC BY 2.0': 'https://creativecommons.org/licenses/by/2.0/',
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
};
