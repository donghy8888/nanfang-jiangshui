/* Idealized southern-China rainfall model.
   Parametric weather systems, not a numerical forecast and not typhoon rain.
   Rain rates are millimeters per hour.
*/
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RainModel = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const PART_LABELS = [
    ["meiyu", "梅雨锋"],
    ["cold", "冷锋"],
    ["returnFlow", "回流"],
    ["trough", "南支槽"],
    ["shear", "切变线"],
    ["vortex", "西南低涡"],
    ["llj", "低空急流"],
    ["conv", "对流"],
    ["topo", "地形"],
    ["sthEdge", "副高边缘"]
  ];

  const STOPS = [
    { v: 0, c: [0, 0, 0, 0] },
    { v: 0.15, c: [186, 224, 248, 50] },
    { v: 0.6, c: [110, 196, 236, 95] },
    { v: 1.5, c: [48, 144, 224, 140] },
    { v: 3, c: [24, 116, 210, 165] },
    { v: 6, c: [16, 168, 156, 185] },
    { v: 10, c: [78, 186, 72, 200] },
    { v: 16, c: [196, 214, 48, 215] },
    { v: 24, c: [244, 196, 28, 225] },
    { v: 34, c: [242, 132, 24, 235] },
    { v: 46, c: [226, 68, 42, 242] },
    { v: 60, c: [176, 24, 72, 248] },
    { v: 80, c: [168, 72, 214, 252] },
    { v: 100, c: [248, 244, 255, 255] }
  ];

  const TOPO = [
    { name: "南岭", lon: 112.2, lat: 25.15, sx: 2.35, sy: 0.62, peak: 9 },
    { name: "南岭东段", lon: 114.2, lat: 24.65, sx: 1.15, sy: 0.48, peak: 6 },
    { name: "武夷山", lon: 117.55, lat: 26.7, sx: 0.85, sy: 1.35, peak: 10 },
    { name: "云贵东坡", lon: 106.6, lat: 26.7, sx: 1.55, sy: 1.55, peak: 8 },
    { name: "雪峰山", lon: 110.6, lat: 27.5, sx: 0.7, sy: 1.25, peak: 6 },
    { name: "雅安", lon: 103.05, lat: 29.95, sx: 0.55, sy: 0.72, peak: 14 },
    { name: "巫山", lon: 109.6, lat: 30.85, sx: 0.95, sy: 0.62, peak: 7 },
    { name: "大巴山", lon: 107.4, lat: 32.15, sx: 1.7, sy: 0.42, peak: 5 },
    { name: "大别山", lon: 115.9, lat: 31.25, sx: 1.05, sy: 0.5, peak: 5 },
    { name: "五指山", lon: 109.55, lat: 18.95, sx: 0.38, sy: 0.32, peak: 4 },
    { name: "哀牢山", lon: 102.0, lat: 23.9, sx: 0.85, sy: 1.15, peak: 6 }
  ];

  const QINHUAI = [
    [104.6, 33.55],
    [107.2, 33.25],
    [110.4, 32.95],
    [113.6, 32.55],
    [116.8, 32.85],
    [119.6, 32.55],
    [121.6, 32.15]
  ];

  function clamp(x, a, b) {
    return Math.max(a, Math.min(b, x));
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function gaussian(lon, lat, lon0, lat0, sx, sy) {
    const dx = (lon - lon0) / sx;
    const dy = (lat - lat0) / sy;
    return Math.exp(-0.5 * (dx * dx + dy * dy));
  }

  function hash(ix, iy, salt) {
    let n = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(salt | 0, 1440662689);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  const PRESETS = {
    meiyu: {
      id: "meiyu",
      label: "典型梅雨",
      blurb: "副高脊线偏南，梅雨锋横在长江中下游，低空急流指向锋区。",
      duration: 72,
      sthStrength: 70,
      sthWest: 118.5,
      sthRidge: 21,
      coldIntensity: 46,
      coldSouth: 31.6,
      coldSize: 76,
      coldCenter: 114,
      troughIntensity: 30,
      troughLon: 98,
      troughTilt: -16,
      troughDepth: 58,
      convIntensity: 34,
      diurnalAmp: 68,
      meiyuIntensity: 86,
      meiyuLat: 30.2,
      meiyuWidth: 46,
      monsoon: 76,
      llj: 80,
      shearIntensity: 68,
      shearLat: 29.8,
      vortexIntensity: 28,
      vortexLon: 104.8,
      vortexLat: 28.9,
      moisture: 82,
      topo: 62,
      month: 6,
      day: 15,
      startHour: 14
    },
    sthWest: {
      id: "sthWest",
      label: "副高西伸",
      blurb: "副高强盛并西伸，华南处于脊内，雨带被推到高压北缘。",
      duration: 72,
      sthStrength: 92,
      sthWest: 106,
      sthRidge: 26,
      coldIntensity: 22,
      coldSouth: 33.2,
      coldSize: 60,
      coldCenter: 112,
      troughIntensity: 16,
      troughLon: 96,
      troughTilt: -8,
      troughDepth: 40,
      convIntensity: 22,
      diurnalAmp: 70,
      meiyuIntensity: 36,
      meiyuLat: 32.2,
      meiyuWidth: 40,
      monsoon: 42,
      llj: 28,
      shearIntensity: 30,
      shearLat: 31.8,
      vortexIntensity: 22,
      vortexLon: 105.2,
      vortexLat: 30.2,
      moisture: 58,
      topo: 48,
      month: 7,
      day: 20,
      startHour: 14
    },
    sthEast: {
      id: "sthEast",
      label: "副高东退",
      blurb: "副高退到海上，季风和南支槽得以进入南方，雨区明显扩大。",
      duration: 72,
      sthStrength: 42,
      sthWest: 130,
      sthRidge: 24,
      coldIntensity: 36,
      coldSouth: 30.5,
      coldSize: 70,
      coldCenter: 112,
      troughIntensity: 72,
      troughLon: 100,
      troughTilt: -18,
      troughDepth: 70,
      convIntensity: 48,
      diurnalAmp: 64,
      meiyuIntensity: 64,
      meiyuLat: 28.4,
      meiyuWidth: 52,
      monsoon: 84,
      llj: 74,
      shearIntensity: 58,
      shearLat: 28,
      vortexIntensity: 40,
      vortexLon: 105.5,
      vortexLat: 29,
      moisture: 86,
      topo: 66,
      month: 6,
      day: 8,
      startHour: 8
    },
    cold: {
      id: "cold",
      label: "冷空气南下",
      blurb: "冷锋从江淮一路压到南岭，锋面雨带随之南移，锋后转干。",
      duration: 72,
      sthStrength: 48,
      sthWest: 124,
      sthRidge: 18.5,
      coldIntensity: 92,
      coldSouth: 25.4,
      coldSize: 88,
      coldCenter: 111,
      troughIntensity: 34,
      troughLon: 99,
      troughTilt: -12,
      troughDepth: 60,
      convIntensity: 18,
      diurnalAmp: 40,
      meiyuIntensity: 28,
      meiyuLat: 26.2,
      meiyuWidth: 42,
      monsoon: 48,
      llj: 36,
      shearIntensity: 32,
      shearLat: 26,
      vortexIntensity: 18,
      vortexLon: 106,
      vortexLat: 29.2,
      moisture: 74,
      topo: 70,
      month: 4,
      day: 12,
      startHour: 8
    },
    trough: {
      id: "trough",
      label: "南支槽活跃",
      blurb: "南支槽深厚东移，槽前西南气流在云贵到江南制造成片降水。",
      duration: 72,
      sthStrength: 28,
      sthWest: 129,
      sthRidge: 20,
      coldIntensity: 18,
      coldSouth: 32.5,
      coldSize: 50,
      coldCenter: 114,
      troughIntensity: 94,
      troughLon: 99.5,
      troughTilt: -24,
      troughDepth: 86,
      convIntensity: 40,
      diurnalAmp: 55,
      meiyuIntensity: 18,
      meiyuLat: 29,
      meiyuWidth: 40,
      monsoon: 72,
      llj: 58,
      shearIntensity: 24,
      shearLat: 27.5,
      vortexIntensity: 26,
      vortexLon: 104.8,
      vortexLat: 28.6,
      moisture: 80,
      topo: 68,
      month: 4,
      day: 22,
      startHour: 8
    },
    vortex: {
      id: "vortex",
      label: "西南低涡",
      blurb: "低涡在四川盆地东部生成，沿切变线东移，东南象限雨强最大。",
      duration: 72,
      sthStrength: 55,
      sthWest: 120,
      sthRidge: 22,
      coldIntensity: 30,
      coldSouth: 32,
      coldSize: 64,
      coldCenter: 112,
      troughIntensity: 48,
      troughLon: 101,
      troughTilt: -14,
      troughDepth: 64,
      convIntensity: 36,
      diurnalAmp: 50,
      meiyuIntensity: 42,
      meiyuLat: 30,
      meiyuWidth: 44,
      monsoon: 78,
      llj: 86,
      shearIntensity: 74,
      shearLat: 29.4,
      vortexIntensity: 94,
      vortexLon: 105.6,
      vortexLat: 29.3,
      moisture: 88,
      topo: 78,
      month: 6,
      day: 18,
      startHour: 20
    },
    warm: {
      id: "warm",
      label: "暖区对流",
      blurb: "锋面留在南岭北侧，华南暖区高不稳定，午后对流雨成团发展。",
      duration: 48,
      sthStrength: 36,
      sthWest: 126,
      sthRidge: 19,
      coldIntensity: 16,
      coldSouth: 32.4,
      coldSize: 48,
      coldCenter: 115,
      troughIntensity: 22,
      troughLon: 97,
      troughTilt: -10,
      troughDepth: 46,
      convIntensity: 94,
      diurnalAmp: 92,
      meiyuIntensity: 48,
      meiyuLat: 27.2,
      meiyuWidth: 40,
      monsoon: 82,
      llj: 76,
      shearIntensity: 36,
      shearLat: 26.8,
      vortexIntensity: 12,
      vortexLon: 106,
      vortexLat: 29.5,
      moisture: 88,
      topo: 58,
      month: 6,
      day: 5,
      startHour: 16
    },
    preflood: {
      id: "preflood",
      label: "华南前汛期",
      blurb: "锋面压在南岭到华南沿海，冷暖空气对峙，沿海和内陆同时多雨。",
      duration: 72,
      sthStrength: 44,
      sthWest: 122,
      sthRidge: 18,
      coldIntensity: 64,
      coldSouth: 26,
      coldSize: 82,
      coldCenter: 110,
      troughIntensity: 52,
      troughLon: 100,
      troughTilt: -18,
      troughDepth: 68,
      convIntensity: 72,
      diurnalAmp: 74,
      meiyuIntensity: 82,
      meiyuLat: 24.6,
      meiyuWidth: 58,
      monsoon: 74,
      llj: 70,
      shearIntensity: 60,
      shearLat: 25,
      vortexIntensity: 20,
      vortexLon: 105.5,
      vortexLat: 28.4,
      moisture: 86,
      topo: 76,
      month: 5,
      day: 20,
      startHour: 15
    },
    returnFlow: {
      id: "returnFlow",
      label: "回流阴雨",
      blurb: "冷空气从东路南下后折向西，江南以回流的小到中雨为主。",
      duration: 60,
      sthStrength: 58,
      sthWest: 117,
      sthRidge: 23,
      coldIntensity: 70,
      coldSouth: 26.6,
      coldSize: 72,
      coldCenter: 116,
      troughIntensity: 14,
      troughLon: 97,
      troughTilt: -6,
      troughDepth: 36,
      convIntensity: 8,
      diurnalAmp: 20,
      meiyuIntensity: 16,
      meiyuLat: 28.6,
      meiyuWidth: 36,
      monsoon: 22,
      llj: 12,
      shearIntensity: 18,
      shearLat: 28.2,
      vortexIntensity: 8,
      vortexLon: 106,
      vortexLat: 29.4,
      moisture: 70,
      topo: 40,
      month: 3,
      day: 18,
      startHour: 8
    },
    autumn: {
      id: "autumn",
      label: "华西秋雨",
      blurb: "副高仍控华南，华西多地形雨和低涡切变，盆地西缘持续湿润。",
      duration: 96,
      sthStrength: 74,
      sthWest: 112,
      sthRidge: 25.5,
      coldIntensity: 34,
      coldSouth: 32.4,
      coldSize: 66,
      coldCenter: 108,
      troughIntensity: 36,
      troughLon: 100,
      troughTilt: -12,
      troughDepth: 55,
      convIntensity: 16,
      diurnalAmp: 30,
      meiyuIntensity: 26,
      meiyuLat: 29.2,
      meiyuWidth: 42,
      monsoon: 46,
      llj: 40,
      shearIntensity: 58,
      shearLat: 29.2,
      vortexIntensity: 62,
      vortexLon: 105.2,
      vortexLat: 29.6,
      moisture: 72,
      topo: 92,
      month: 9,
      day: 12,
      startHour: 8
    }
  };

  const PARAM_KEYS = [
    "sthStrength", "sthWest", "sthRidge",
    "coldIntensity", "coldSouth", "coldSize", "coldCenter",
    "troughIntensity", "troughLon", "troughTilt", "troughDepth",
    "convIntensity", "diurnalAmp",
    "meiyuIntensity", "meiyuLat", "meiyuWidth",
    "monsoon", "llj",
    "shearIntensity", "shearLat",
    "vortexIntensity", "vortexLon", "vortexLat",
    "moisture", "topo",
    "month", "day", "startHour"
  ];

  function physicsOf(preset) {
    const out = {};
    PARAM_KEYS.forEach(function (k) { out[k] = preset[k]; });
    return out;
  }

  const DEFAULT_PARAMS = physicsOf(PRESETS.meiyu);

  const CONTROLS = [
    {
      id: "sth",
      title: "副热带高压",
      hint: "西脊点越小，高压越向西伸；脊线是高压轴线所在的纬度。",
      items: [
        { key: "sthStrength", label: "强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "sthWest", label: "西脊点", min: 100, max: 132, step: 0.5, unit: "°E" },
        { key: "sthRidge", label: "脊线纬度", min: 16, max: 32, step: 0.5, unit: "°N" }
      ]
    },
    {
      id: "cold",
      title: "冷空气",
      hint: "南界是开始时的冷锋纬度。强度越大，模拟中冷空气越往南推，锋面雨越强。",
      items: [
        { key: "coldIntensity", label: "强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "coldSouth", label: "初始南界", min: 22, max: 34, step: 0.5, unit: "°N" },
        { key: "coldSize", label: "东西范围", min: 10, max: 100, step: 1, unit: "" },
        { key: "coldCenter", label: "路径中心", min: 100, max: 122, step: 0.5, unit: "°E" }
      ]
    },
    {
      id: "trough",
      title: "南支槽",
      hint: "槽线经度以 27°N 为基准。负的倾斜表示槽的南段更偏西，这是常见的东北—西南走向。",
      items: [
        { key: "troughIntensity", label: "强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "troughLon", label: "槽线经度", min: 90, max: 118, step: 0.5, unit: "°E" },
        { key: "troughTilt", label: "倾斜", min: -40, max: 40, step: 1, unit: "°" },
        { key: "troughDepth", label: "经向深度", min: 10, max: 100, step: 1, unit: "" }
      ]
    },
    {
      id: "meiyu",
      title: "梅雨锋",
      hint: "准静止锋雨带的强度、所在纬度和宽度。与冷锋靠近时会相互加强。",
      items: [
        { key: "meiyuIntensity", label: "强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "meiyuLat", label: "锋面纬度", min: 23, max: 33.5, step: 0.5, unit: "°N" },
        { key: "meiyuWidth", label: "雨带宽度", min: 10, max: 100, step: 1, unit: "" }
      ]
    },
    {
      id: "conv",
      title: "对流雨",
      hint: "控制暖区里的不稳定程度。日变化越大，午后越强、夜间越弱。",
      items: [
        { key: "convIntensity", label: "不稳定度", min: 0, max: 100, step: 1, unit: "" },
        { key: "diurnalAmp", label: "日变化", min: 0, max: 100, step: 1, unit: "" }
      ]
    },
    {
      id: "monsoon",
      title: "西南季风与低空急流",
      hint: "季风提供大范围西南风和水汽，急流是其中更窄、更强的一支，夜里常在锋前加强。",
      items: [
        { key: "monsoon", label: "季风强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "llj", label: "急流强度", min: 0, max: 100, step: 1, unit: "" }
      ]
    },
    {
      id: "shear",
      title: "切变线与西南低涡",
      hint: "切变线是风场辐合带。低涡默认从盆地东部出发，模拟中会向东北方向移动并再度生成。",
      items: [
        { key: "shearIntensity", label: "切变强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "shearLat", label: "切变纬度", min: 23, max: 33.5, step: 0.5, unit: "°N" },
        { key: "vortexIntensity", label: "低涡强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "vortexLon", label: "低涡经度", min: 100, max: 116, step: 0.5, unit: "°E" },
        { key: "vortexLat", label: "低涡纬度", min: 26, max: 32.5, step: 0.5, unit: "°N" }
      ]
    },
    {
      id: "moist",
      title: "水汽与地形",
      hint: "水汽偏低时，各系统都很难下出大雨。地形增幅作用在南岭、武夷、云贵东坡和雅安一带。",
      items: [
        { key: "moisture", label: "水汽", min: 0, max: 100, step: 1, unit: "" },
        { key: "topo", label: "地形增幅", min: 0, max: 100, step: 1, unit: "" }
      ]
    },
    {
      id: "clock",
      title: "起始时刻",
      hint: "只影响日变化落在哪些小时，以及季节背景水汽。不是某一年的真实天气。",
      items: [
        { key: "month", label: "月份", min: 3, max: 10, step: 1, unit: "月" },
        { key: "day", label: "日期", min: 1, max: 28, step: 1, unit: "日" },
        { key: "startHour", label: "小时", min: 0, max: 23, step: 1, unit: "时" }
      ]
    }
  ];

  function normalize(params) {
    const p = Object.assign({}, DEFAULT_PARAMS, params || {});
    CONTROLS.forEach(function (group) {
      group.items.forEach(function (item) {
        const n = Number(p[item.key]);
        p[item.key] = clamp(Number.isFinite(n) ? n : DEFAULT_PARAMS[item.key], item.min, item.max);
      });
    });
    return p;
  }

  function seasonFactor(month) {
    const table = { 3: 0.84, 4: 0.9, 5: 0.98, 6: 1.05, 7: 1.1, 8: 1.02, 9: 0.9, 10: 0.78 };
    return table[month] || 1;
  }

  function seasonName(month) {
    if (month <= 4) return "春季锋面";
    if (month === 5) return "华南前汛期";
    if (month === 6 || month === 7) return "梅雨季";
    if (month === 8) return "盛夏季风";
    return "华西秋雨背景";
  }

  function frontLatAt(lon, p, field) {
    const wave = Math.sin((lon - p.coldCenter) * 0.48 - field.t * 0.11) * (0.16 + p.coldIntensity / 380);
    return field.frontLat + wave;
  }

  function meiyuLatAt(lon, p, field) {
    const wave = Math.sin((lon - 112) * 0.62 - field.t * 0.16) * (0.18 + p.meiyuIntensity / 420);
    let bow = 0;
    const vortices = field.vortices;
    for (let i = 0; i < vortices.length; i++) {
      const vx = vortices[i];
      bow += Math.exp(-0.5 * Math.pow((lon - vx.lon) / 2.3, 2)) * 0.55 * vx.w * (p.vortexIntensity / 100);
    }
    return field.meiyuLat + wave - bow;
  }

  function shearLatAt(lon, p, field) {
    return field.shearLat + Math.sin((lon - 108) * 0.7 - field.t * 0.13) * 0.2;
  }

  function troughAxisLon(lat, p, field) {
    const half = 3 + (p.troughDepth / 100) * 6.2;
    if (Math.abs(lat - 27) > half) return null;
    const tilt = clamp(p.troughTilt, -40, 40) * Math.PI / 180;
    return field.troughLon + Math.tan(tilt) * (lat - 27);
  }

  function coldFootprint(lon, p) {
    const half = 4.2 + (p.coldSize / 100) * 13.5;
    const d = Math.abs(lon - p.coldCenter);
    return smoothstep(half, half * 0.62, d);
  }

  const STH = { r: 0, nx: 0, ny: 0, cx: 0, cy: 0, semiLon: 0, semiLat: 0, suppress: 0, strength: 0 };
  function sthMetrics(lon, lat, p, field) {
    const strength = p.sthStrength / 100;
    const semiLon = 12.2 + strength * 2.4;
    const semiLat = 5.15 + strength * 1.25;
    const cx = field.sthWest + semiLon;
    const cy = field.sthLat;
    const nx = (lon - cx) / semiLon;
    const ny = (lat - cy) / semiLat;
    const r = Math.hypot(nx, ny);
    STH.r = r;
    STH.nx = nx;
    STH.ny = ny;
    STH.cx = cx;
    STH.cy = cy;
    STH.semiLon = semiLon;
    STH.semiLat = semiLat;
    STH.suppress = smoothstep(1.04, 0.55, r) * strength;
    STH.strength = strength;
    return STH;
  }

  function jetGeometry(p, field) {
    const noseLon = clamp(109.5 + (p.meiyuLat - 25) * 0.55 + (120 - field.sthWest) * 0.08, 106, 121);
    const noseLat = meiyuLatAt(noseLon, p, field) - 0.85;
    const tailLon = noseLon - 8.2;
    const tailLat = Math.min(noseLat - 5.8, 21.4);
    const ctrlLon = (tailLon + noseLon) / 2 - 1.1;
    const ctrlLat = (tailLat + noseLat) / 2 - 0.35;
    const samples = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const omt = 1 - t;
      samples.push([
        omt * omt * tailLon + 2 * omt * t * ctrlLon + t * t * noseLon,
        omt * omt * tailLat + 2 * omt * t * ctrlLat + t * t * noseLat,
        t
      ]);
    }
    return { samples: samples, noseLon: noseLon, noseLat: noseLat, tailLon: tailLon, tailLat: tailLat };
  }

  const NEAR = { distKm: 0, along: 0 };
  function nearestOnPolyline(lon, lat, samples) {
    const cos = Math.cos(lat * Math.PI / 180);
    let best = 1e9;
    let along = 0;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const dx = (lon - s[0]) * 111 * cos;
      const dy = (lat - s[1]) * 111;
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        along = s[2];
      }
    }
    NEAR.distKm = Math.sqrt(best);
    NEAR.along = along;
    return NEAR;
  }

  function cellField(lon, lat, t) {
    const x = (lon - t * 0.05) * 1.25;
    const y = (lat - t * 0.02) * 1.25;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const h1 = hash(ix, iy, 1);
    const h2 = hash(ix, iy, 2);
    const dx = x - (ix + 0.18 + h1 * 0.64);
    const dy = y - (iy + 0.18 + h2 * 0.64);
    const blob = Math.exp(-(dx * dx + dy * dy) * 3.4);
    const amp = hash(ix, iy, 3);
    const h3 = hash(ix + 3, iy - 2, 4);
    const dx2 = x - (ix + 0.5 + h3);
    const dy2 = y - (iy - 0.2 + hash(ix, iy, 5));
    const blob2 = Math.exp(-(dx2 * dx2 + dy2 * dy2) * 2.6) * (h3 > 0.55 ? h3 : 0.2);
    return clamp(blob * (0.25 + 0.75 * amp) + blob2 * 0.65, 0, 1);
  }

  function prepare(params, tHours) {
    const p = params && params._n ? params : normalize(params);
    const t = Math.max(0, tHours || 0);
    const day = t / 24;
    const strength = p.sthStrength / 100;
    const sthWest = p.sthWest + Math.sin(day * 1.25) * (0.65 + strength * 1.45);
    const sthLat = p.sthRidge + Math.sin(day * 0.82 + 0.4) * (0.28 + strength * 0.4);
    const surge = smoothstep(0, 40, t);
    const frontLat = Math.max(18.6, p.coldSouth - (p.coldIntensity / 100) * 4.0 * surge);

    const speed = 4.0 + (p.troughIntensity / 100) * 5.2;
    const barrier = p.sthWest - 1.2;
    let troughLon;
    if (p.sthStrength > 32 && p.troughLon < barrier) {
      const tHit = (barrier - p.troughLon) / speed;
      if (day <= tHit) troughLon = p.troughLon + speed * day;
      else troughLon = barrier + speed * (1 - 0.7 * strength) * (day - tHit);
    } else if (p.sthStrength > 32) {
      troughLon = p.troughLon + speed * (1 - 0.7 * strength) * day;
    } else {
      troughLon = p.troughLon + speed * day;
    }
    const covered = clamp((troughLon - (sthWest - 4)) / 8, 0, 1) * strength;
    const troughAmp = p.troughIntensity * (0.8 + 0.2 * Math.sin(day * 2.3)) * (1 - 0.8 * covered);

    const meiyuLat = p.meiyuLat + Math.sin(day * 1.55) * 0.26;
    const shearLat = p.shearLat + Math.sin(day * 1.85 + 0.5) * 0.18;

    const cycle = 36;
    const phase = (t % cycle) / cycle;
    const run = 5.0 + (p.troughIntensity / 100) * 3.0 + (p.llj / 100) * 1.6;
    const mainW = phase < 0.68 ? 1 : Math.cos(((phase - 0.68) / 0.32) * Math.PI / 2);
    const regen = clamp((phase - 0.55) / 0.45, 0, 1);
    const vortices = [
      { lon: p.vortexLon + phase * run, lat: Math.min(33.2, p.vortexLat + phase * 1.25), w: mainW }
    ];
    if (regen > 0.05 && p.vortexIntensity > 8) {
      vortices.push({ lon: p.vortexLon + regen * 0.55, lat: p.vortexLat, w: regen });
    }

    const hour = ((p.startHour + t) % 24 + 24) % 24;
    const amp = p.diurnalAmp / 100;
    const gConv = Math.exp(-((hour - 16) * (hour - 16)) / (2 * 3.05 * 3.05));
    const diurnalConv = (1 - amp) * 0.58 + amp * gConv;
    let dh = hour - 3;
    if (dh > 12) dh -= 24;
    if (dh < -12) dh += 24;
    const gJet = Math.exp(-(dh * dh) / (2 * 2.7 * 2.7));
    const nocturnal = 0.4 + 0.6 * gJet;

    const field = {
      t: t,
      hour: hour,
      sthWest: sthWest,
      sthLat: sthLat,
      frontLat: frontLat,
      troughLon: troughLon,
      troughAmp: troughAmp,
      meiyuLat: meiyuLat,
      shearLat: shearLat,
      vortices: vortices,
      diurnalConv: diurnalConv,
      nocturnal: nocturnal,
      season: seasonFactor(p.month)
    };
    const jet = jetGeometry(p, field);
    field.jetSamples = jet.samples;
    field.jetNose = [jet.noseLon, jet.noseLat];
    field.jetTail = [jet.tailLon, jet.tailLat];
    return field;
  }

  function windAt(lon, lat, params, field) {
    const p = params && params._n ? params : normalize(params);
    const front = frontLatAt(lon, p, field);
    const warm = smoothstep(front + 1.8, front - 1.4, lat);
    const coldSide = smoothstep(front - 0.05, front + 0.9, lat);
    const mon = p.monsoon / 100;
    const ci = p.coldIntensity / 100;
    let u = warm * (2.2 + mon * 7.2);
    let v = warm * (1.0 + mon * 5.2);

    const jet = nearestOnPolyline(lon, lat, field.jetSamples);
    const jetCore = Math.exp(-0.5 * Math.pow(jet.distKm / 125, 2)) * Math.pow(jet.along, 1.15);
    const llj = p.llj / 100;
    u += jetCore * llj * (6.5 + 4.5 * field.nocturnal);
    v += jetCore * llj * (3.4 + 2.4 * field.nocturnal);

    const side = clamp((lon - p.coldCenter) / 8, -1, 1);
    const cU = side * 5.2 * ci * coldSide;
    const cV = -8.2 * ci * coldSide;
    const mix = clamp(coldSide * (0.35 + 0.65 * ci), 0, 1);
    u = u * (1 - mix) + cU;
    v = v * (1 - mix) + cV;

    const ret = Math.exp(-0.5 * Math.pow((lat - (front + 1.15)) / 1.05, 2)) * smoothstep(111, 115.5, lon) * ci * coldFootprint(lon, p);
    u += -6.5 * ret;
    v += -0.8 * ret;

    const sth = sthMetrics(lon, lat, p, field);
    if (sth.strength > 0.04 && sth.r < 1.7 && sth.r > 0.15) {
      const ring = Math.exp(-Math.pow(sth.r - 0.84, 2) / 0.07);
      const inner = sth.r < 0.72 ? 0.32 : 0;
      const mag = sth.strength * 10.5 * Math.max(ring, inner);
      u += sth.ny * mag;
      v += -sth.nx * mag;
    }

    for (let i = 0; i < field.vortices.length; i++) {
      const vx = field.vortices[i];
      const cos = Math.cos(lat * Math.PI / 180);
      const dx = (lon - vx.lon) * 111 * cos;
      const dy = (lat - vx.lat) * 111;
      const r = Math.hypot(dx, dy) + 30;
      const mag = (p.vortexIntensity / 100) * vx.w * 16 * Math.exp(-Math.pow(r / 260, 2));
      u += (-dy / r) * mag;
      v += (dx / r) * mag;
    }

    const axis = troughAxisLon(lat, p, field);
    if (axis != null) {
      const ahead = lon - axis;
      const lift = Math.exp(-0.5 * Math.pow((ahead - 1.6) / 2.2, 2)) * (field.troughAmp / 100);
      u += lift * 3.5;
      v += lift * 2.2;
    }

    return { u: u, v: v, speed: Math.hypot(u, v) };
  }

  function emptyParts() {
    return {
      meiyu: 0, cold: 0, returnFlow: 0, trough: 0, shear: 0,
      vortex: 0, llj: 0, conv: 0, topo: 0, sthEdge: 0
    };
  }
  const POOL_PARTS = emptyParts();
  const ZERO_WIND = { u: 0, v: 0, speed: 0 };
  const GRID_OUT = { total: 0, dominant: "none", suppress: 0, flux: 0, windU: 0, windV: 0, windS: 0 };

  function compress(total) {
    if (total <= 46) return total;
    return 46 + 38 * (1 - Math.exp(-(total - 46) / 42));
  }

  function rain(lon, lat, params, field, opts) {
    const p = params && params._n ? params : normalize(params);
    const pooled = !!(opts && opts.out);
    const parts = pooled ? POOL_PARTS : emptyParts();
    if (pooled) {
      parts.meiyu = 0; parts.cold = 0; parts.returnFlow = 0; parts.trough = 0; parts.shear = 0;
      parts.vortex = 0; parts.llj = 0; parts.conv = 0; parts.topo = 0; parts.sthEdge = 0;
    }
    if (lat < 16.2 || lat > 36.2 || lon < 96 || lon > 126.5) {
      if (pooled) {
        opts.out.total = 0;
        opts.out.dominant = "none";
        opts.out.suppress = 0;
        opts.out.flux = 0;
        opts.out.windU = 0;
        opts.out.windV = 0;
        opts.out.windS = 0;
        return opts.out;
      }
      return { total: 0, parts: parts, dominant: "none", suppress: 0, flux: 0, wind: ZERO_WIND };
    }
    const moist = Math.pow(clamp(p.moisture / 100, 0, 1), 0.92) * field.season;
    const sth = sthMetrics(lon, lat, p, field);
    const suppress = sth.suppress;
    const sthR = sth.r;
    const sthNx = sth.nx;
    const sthNy = sth.ny;
    const sthStr = sth.strength;
    const front = frontLatAt(lon, p, field);
    const foot = coldFootprint(lon, p);
    const meiyuLine = meiyuLatAt(lon, p, field);
    const shearLine = shearLatAt(lon, p, field);

    const width = 0.95 + (p.meiyuWidth / 100) * 1.25;
    const meiyuDelta = lat - meiyuLine;
    const meiyuScale = meiyuDelta >= 0 ? width * 0.7 : width * 1.22;
    const meiyuBand = Math.exp(-0.5 * Math.pow(meiyuDelta / meiyuScale, 2));
    const meiyuZonal = smoothstep(105.5, 110.2, lon) * smoothstep(125, 121.4, lon);
    const core = 0.55 + 0.45 * Math.pow(Math.max(0, Math.sin((lon - 104) * 0.78 - field.t * 0.2)), 1.05);
    const feed = 0.22 + 0.4 * (p.monsoon / 100) + 0.38 * (p.llj / 100);
    parts.meiyu = meiyuBand * meiyuZonal * core * (p.meiyuIntensity / 100) * feed * moist * 22;

    const dFront = front - lat;
    const coldBand = Math.exp(-0.5 * Math.pow((dFront - 0.7) / 1.12, 2));
    const coldCore = 0.62 + 0.38 * Math.pow(Math.max(0, Math.sin((lon - p.coldCenter) * 0.66 - field.t * 0.15)), 1.15);
    parts.cold = coldBand * foot * coldCore * (p.coldIntensity / 100) * moist * 17;

    const merger = Math.exp(-0.5 * Math.pow((front - meiyuLine) / 1.35, 2));
    const mergerBoost = 1 + 0.55 * merger * (p.coldIntensity / 100) * (p.meiyuIntensity / 100);
    parts.meiyu *= mergerBoost;
    parts.cold *= 1 + 0.35 * merger * (p.meiyuIntensity / 100);

    const retBand = Math.exp(-0.5 * Math.pow((lat - (front + 1.25)) / 0.95, 2));
    const retEast = smoothstep(110.5, 114.5, lon) * smoothstep(123.5, 120.5, lon);
    parts.returnFlow = retBand * retEast * foot * (p.coldIntensity / 100) * moist * 6.2;

    const axis = troughAxisLon(lat, p, field);
    if (axis != null) {
      const ahead = lon - axis;
      const band = Math.exp(-0.5 * Math.pow((ahead - 3.1) / 2.45, 2));
      const edgeFade = 1 - smoothstep(0.55, 1, Math.abs(lat - 27) / (3 + p.troughDepth / 100 * 6.2));
      parts.trough = band * edgeFade * (field.troughAmp / 100) * moist * (0.42 + 0.58 * p.monsoon / 100) * 15;
    }

    const shearBand = Math.exp(-0.5 * Math.pow((lat - shearLine) / 0.46, 2));
    const shearZonal = smoothstep(102, 106.5, lon) * smoothstep(123, 118.5, lon);
    parts.shear = shearBand * shearZonal * (p.shearIntensity / 100) * moist * (0.48 + 0.52 * p.monsoon / 100) * 11;

    for (let i = 0; i < field.vortices.length; i++) {
      const vx = field.vortices[i];
      const cos = Math.cos(lat * Math.PI / 180);
      const dx = (lon - vx.lon) * 111 * cos;
      const dy = (lat - vx.lat) * 111;
      const r = Math.hypot(dx, dy);
      const sigma = 145 + p.vortexIntensity * 0.55;
      const coreV = Math.exp(-0.5 * Math.pow(r / sigma, 2));
      const se = clamp(0.62 + 0.38 * ((dx - dy) / (r + 80)), 0.45, 1);
      const coupleAxis = troughAxisLon(vx.lat, p, field);
      const couple = coupleAxis == null ? 0 : Math.exp(-0.5 * Math.pow((vx.lon - coupleAxis) / 4.2, 2));
      parts.vortex += coreV * se * vx.w * (p.vortexIntensity / 100) * moist * (30 + 8 * p.llj / 100) * (1 + 0.45 * couple * field.troughAmp / 100);
    }

    const jetHit = nearestOnPolyline(lon, lat, field.jetSamples);
    const jetDist = jetHit.distKm;
    const jetAlong = Math.pow(jetHit.along, 1.35);
    const jetAcross = Math.exp(-0.5 * Math.pow(jetDist / 115, 2));
    parts.llj = jetAcross * jetAlong * (p.llj / 100) * moist * (4 + 20 * field.nocturnal) * (0.4 + 0.6 * p.monsoon / 100);

    const frontSouth = Math.min(meiyuLine, front);
    const warmSector = smoothstep(frontSouth + 0.55, frontSouth - 1.5, lat) * smoothstep(17.2, 19.2, lat) * smoothstep(100, 104, lon);
    const cells = cellField(lon, lat, field.t);
    parts.conv = warmSector * (p.convIntensity / 100) * moist * field.diurnalConv * (5.2 + 24 * cells);

    const post = smoothstep(front - 0.05, front + 1.2, lat) * clamp(p.coldIntensity / 72, 0, 1);
    parts.meiyu *= 1 - 0.84 * post;
    parts.conv *= 1 - 0.92 * post;
    parts.llj *= 1 - 0.72 * post;
    parts.shear *= 1 - 0.45 * post;

    let topo = 0;
    const topoK = (p.topo / 100) * moist * (0.35 + 0.65 * p.monsoon / 100);
    if (topoK > 0.01) {
      for (let i = 0; i < TOPO.length; i++) {
        const z = TOPO[i];
        if (Math.abs(lon - z.lon) > z.sx * 3.2 || Math.abs(lat - z.lat) > z.sy * 3.2) continue;
        topo += gaussian(lon, lat, z.lon, z.lat, z.sx, z.sy) * z.peak;
      }
    }
    const stall = Math.exp(-0.5 * Math.pow((front - 25.15) / 1.05, 2))
      * gaussian(lon, lat, 112.2, 25.15, 2.4, 0.7)
      * (p.coldIntensity / 100) * (p.topo / 100) * moist * 8;
    const synoptic = parts.meiyu + parts.cold + parts.trough + parts.shear + parts.vortex + parts.llj + parts.conv * 0.45;
    parts.topo = topo * topoK * (0.18 + 0.82 * clamp(synoptic / 8, 0, 1)) + stall;

    const ring = Math.exp(-0.5 * Math.pow((sthR - 1.0) / 0.13, 2));
    const nw = clamp(0.25 + 0.75 * clamp(-sthNx * 0.65 + sthNy * 0.9, 0, 1), 0, 1);
    parts.sthEdge = ring * nw * sthStr * moist * (0.45 + 0.55 * p.monsoon / 100) * 11;

    const s = suppress;
    parts.meiyu *= 1 - 0.9 * s;
    parts.cold *= 1 - 0.72 * s;
    parts.returnFlow *= 1 - 0.35 * s;
    parts.trough *= 1 - 0.78 * s;
    parts.shear *= 1 - 0.8 * s;
    parts.vortex *= 1 - 0.5 * s;
    parts.llj *= 1 - 0.84 * s;
    parts.conv *= 1 - 0.95 * s;
    parts.topo *= 1 - 0.8 * s;

    let sum = 0;
    for (const k in parts) sum += parts[k];
    const total = Math.max(0, compress(sum));
    if (sum > 0) {
      const scale = total / sum;
      for (const k in parts) parts[k] *= scale;
    }

    let dominant = "none";
    let best = 0.15;
    for (let i = 0; i < PART_LABELS.length; i++) {
      const key = PART_LABELS[i][0];
      if (parts[key] > best) {
        best = parts[key];
        dominant = key;
      }
    }

    const wantWind = !opts || opts.wind !== false;
    const wind = wantWind ? windAt(lon, lat, p, field) : ZERO_WIND;
    const warm = smoothstep(front + 1.6, front - 1.0, lat);
    const flux = clamp(moist * warm * (0.35 + 0.65 * p.monsoon / 100) * (0.25 + 0.75 * jetAlong) * (1 - 0.85 * s), 0, 1.4);

    if (opts && opts.out) {
      const out = opts.out;
      out.total = total;
      out.dominant = dominant;
      out.suppress = s;
      out.flux = flux;
      out.windU = wind.u;
      out.windV = wind.v;
      out.windS = wind.speed;
      return out;
    }
    return {
      total: total,
      parts: parts,
      dominant: dominant,
      suppress: s,
      flux: flux,
      wind: wind
    };
  }

  function dominantLabel(key) {
    for (let i = 0; i < PART_LABELS.length; i++) {
      if (PART_LABELS[i][0] === key) return PART_LABELS[i][1];
    }
    return "无明显降水";
  }

  function category(mm) {
    if (mm < 0.1) return "无降水";
    if (mm < 1) return "毛毛雨";
    if (mm < 2.5) return "小雨";
    if (mm < 8) return "中雨";
    if (mm < 16) return "大雨";
    if (mm < 30) return "暴雨";
    if (mm < 50) return "大暴雨";
    return "特大暴雨";
  }

  function color(v) {
    if (!(v > 0.08)) return [0, 0, 0, 0];
    let i = 1;
    while (i < STOPS.length && STOPS[i].v < v) i++;
    if (i >= STOPS.length) return STOPS[STOPS.length - 1].c.slice();
    const a = STOPS[i - 1];
    const b = STOPS[i];
    const t = clamp((v - a.v) / (b.v - a.v), 0, 1);
    return [
      Math.round(a.c[0] + (b.c[0] - a.c[0]) * t),
      Math.round(a.c[1] + (b.c[1] - a.c[1]) * t),
      Math.round(a.c[2] + (b.c[2] - a.c[2]) * t),
      Math.round(a.c[3] + (b.c[3] - a.c[3]) * t)
    ];
  }

  function windText(u, v) {
    const spd = Math.hypot(u, v);
    if (spd < 0.8) return "静风";
    const met = (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360;
    const dirs = ["北", "东北", "东", "东南", "南", "西南", "西", "西北"];
    const idx = Math.round(met / 45) % 8;
    return dirs[idx] + "风 " + spd.toFixed(0) + " m/s";
  }

  function series(params, lon, lat, duration, step) {
    const dt = step || 1;
    const out = [];
    const end = Math.max(0, duration || 0);
    const p = normalize(params);
    for (let t = 0; t <= end + 1e-6; t += dt) {
      const field = prepare(p, t);
      const r = rain(lon, lat, p, field, { wind: false });
      out.push({ t: Math.round(t * 10) / 10, mm: r.total, dominant: r.dominant });
    }
    return out;
  }

  function ellipse(cx, cy, a, b, n) {
    const pts = [];
    const count = n || 80;
    for (let i = 0; i <= count; i++) {
      const th = (i / count) * Math.PI * 2;
      pts.push([cx + a * Math.cos(th), cy + b * Math.sin(th)]);
    }
    return pts;
  }

  function lineByLon(lon0, lon1, step, fn) {
    const pts = [];
    for (let lon = lon0; lon <= lon1 + 1e-6; lon += step) pts.push([lon, fn(lon)]);
    return pts;
  }

  function geometry(params, field) {
    const p = normalize(params);
    const half = 4.2 + (p.coldSize / 100) * 13.5;
    const lon0 = clamp(p.coldCenter - half, 98, 124);
    const lon1 = clamp(p.coldCenter + half, 98, 124);
    const cold = p.coldIntensity > 2 ? lineByLon(lon0, lon1, 0.45, function (lon) { return frontLatAt(lon, p, field); }) : [];
    const meiyu = p.meiyuIntensity > 2 ? lineByLon(103.5, 123.2, 0.4, function (lon) { return meiyuLatAt(lon, p, field); }) : [];
    const shear = p.shearIntensity > 2 ? lineByLon(103, 122.4, 0.45, function (lon) { return shearLatAt(lon, p, field); }) : [];
    const trough = [];
    if (p.troughIntensity > 2) {
      const halfLat = 3 + (p.troughDepth / 100) * 6.2;
      for (let lat = 27 - halfLat; lat <= 27 + halfLat + 1e-6; lat += 0.35) {
        const lon = troughAxisLon(lat, p, field);
        if (lon != null) trough.push([lon, lat]);
      }
    }
    const sth = sthMetrics(field.sthWest, field.sthLat, p, field);
    const sth588 = p.sthStrength > 4 ? ellipse(sth.cx, sth.cy, sth.semiLon, sth.semiLat, 90) : [];
    const sth592 = p.sthStrength > 62 ? ellipse(sth.cx, sth.cy, sth.semiLon * 0.62, sth.semiLat * 0.62, 72) : [];
    return {
      cold: cold,
      meiyu: meiyu,
      shear: shear,
      trough: trough,
      sth588: sth588,
      sth592: sth592,
      sthLabel: p.sthStrength > 4 ? [field.sthWest, field.sthLat] : null,
      jet: field.jetSamples.map(function (s) { return [s[0], s[1]]; }),
      vortices: field.vortices.filter(function (v) { return v.w > 0.2 && p.vortexIntensity > 3; }),
      qinhuai: QINHUAI,
      topo: TOPO.map(function (z) { return { name: z.name, lon: z.lon, lat: z.lat, rx: z.sx, ry: z.sy }; })
    };
  }

  function summarize(params, field, points) {
    const p = normalize(params);
    let sum = 0;
    let covered = 0;
    let n = 0;
    const partSum = emptyParts();
    let max = { mm: -1, name: "—", lon: 0, lat: 0 };
    const heavy = { 10: 0, 20: 0, 40: 0 };
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      const r = rain(pt.lon, pt.lat, p, field, { wind: false });
      n++;
      sum += r.total;
      if (r.suppress > 0.55) covered++;
      for (const k in partSum) partSum[k] += r.parts[k] || 0;
      if (r.total >= 10) heavy[10]++;
      if (r.total >= 20) heavy[20]++;
      if (r.total >= 40) heavy[40]++;
      if (r.total > max.mm) max = { mm: r.total, name: pt.name || "该点", lon: pt.lon, lat: pt.lat };
    }
    const mean = n ? sum / n : 0;
    const coverFrac = n ? covered / n : 0;
    let topKey = "none";
    let topVal = 0;
    let second = 0;
    for (const k in partSum) {
      if (partSum[k] > topVal) {
        second = topVal;
        topVal = partSum[k];
        topKey = k;
      } else if (partSum[k] > second) second = partSum[k];
    }
    const frontNow = field.frontLat;
    const moist = p.moisture / 100;
    let secondKey = "none";
    let secondVal = 0;
    for (const k in partSum) {
      if (k === topKey) continue;
      if (partSum[k] > secondVal) {
        secondVal = partSum[k];
        secondKey = k;
      }
    }
    let headline;
    if (moist < 0.12 || mean < 0.25) {
      headline = "水汽或系统强迫不足，南方大部雨强接近于无。";
    } else if (p.sthStrength > 55 && coverFrac > 0.28 && mean < 7) {
      headline = "副高主体覆盖南方不少地区，脊内降水受到抑制，雨主要留在高压北侧和西侧。";
    } else if (topKey === "meiyu") {
      headline = "梅雨锋雨带是主角，强降水集中在锋区和低空急流指向的位置。";
    } else if (topKey === "cold") {
      headline = "冷锋雨带明显，当前锋线大约在 " + frontNow.toFixed(1) + "°N，锋后风力转偏北。";
    } else if (topKey === "returnFlow") {
      headline = "冷空气底部的偏东风制造回流降水，雨强以小到中雨为主。";
    } else if (topKey === "trough") {
      headline = "南支槽前的西南气流正在组织降水，槽线目前约在 " + field.troughLon.toFixed(1) + "°E。";
    } else if (topKey === "vortex") {
      headline = "西南低涡附近雨强最大，强中心偏向低涡的东侧和南侧。";
    } else if (topKey === "conv") {
      headline = "暖区对流占优，雨团呈块状分布，午后会比清晨更强。";
    } else if (topKey === "llj") {
      headline = "低空急流出口附近出现集中降水，夜间通常比午后更明显。";
    } else if (topKey === "topo") {
      headline = "大范围系统不强，雨主要出现在南岭、武夷和盆地西缘等地形抬升区。";
    } else if (topKey === "sthEdge") {
      headline = "副高西北缘的辐合带上有一条降水，高压内部则比较干。";
    } else if (topKey === "shear") {
      headline = "切变线附近有一条狭长雨带，风在这里汇合。";
    } else {
      headline = "几个系统同时在起作用，雨区随着时间移动和强弱变化。";
    }
    if (topKey !== "none" && secondKey !== "none" && secondVal > topVal * 0.78 && mean >= 1.2 && coverFrac < 0.28) {
      headline += " " + dominantLabel(secondKey) + "的贡献也很大。";
    }
    let detail = "抽样城市平均 " + mean.toFixed(1) + " 毫米/小时，最大在" + max.name + "，约 " + Math.max(0, max.mm).toFixed(1) + " 毫米/小时。";
    if (heavy[20] > 0) detail += " 其中 " + heavy[20] + " 个城市达到暴雨以上量级。";
    return {
      headline: headline,
      detail: detail,
      mean: mean,
      max: max,
      heavy: heavy,
      coverFrac: coverFrac,
      frontLat: field.frontLat,
      troughLon: field.troughLon,
      sthWest: field.sthWest,
      sthLat: field.sthLat,
      meiyuLat: field.meiyuLat
    };
  }

  function clockLabel(params, tHours) {
    const p = normalize(params);
    const dim = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let totalMin = Math.round((p.startHour + Math.max(0, tHours || 0)) * 60);
    let day = p.day;
    let month = p.month;
    let hour = Math.floor(totalMin / 60);
    const minute = totalMin % 60;
    day += Math.floor(hour / 24);
    hour = hour % 24;
    while (day > dim[month]) {
      day -= dim[month];
      month += 1;
      if (month > 12) month = 1;
    }
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    return month + "月" + day + "日 " + pad(hour) + ":" + pad(minute);
  }

  return {
    PRESETS: PRESETS,
    CONTROLS: CONTROLS,
    DEFAULT_PARAMS: DEFAULT_PARAMS,
    PART_LABELS: PART_LABELS,
    STOPS: STOPS,
    TOPO: TOPO,
    normalize: normalize,
    prepare: prepare,
    rain: rain,
    gridOut: function () { return GRID_OUT; },
    windAt: windAt,
    color: color,
    category: category,
    windText: windText,
    series: series,
    geometry: geometry,
    summarize: summarize,
    clockLabel: clockLabel,
    seasonName: seasonName,
    dominantLabel: dominantLabel,
    physicsOf: physicsOf
  };
});
