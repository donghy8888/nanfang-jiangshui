/* Idealized rainfall model for southern China and all of North China.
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
    ["ncBand", "华北雨带"],
    ["mongo", "蒙古气旋"],
    ["coldVortex", "冷涡"],
    ["llj", "低空急流"],
    ["squall", "飑线"],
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
    { v: 100, c: [255, 150, 214, 255] },
    { v: 130, c: [255, 252, 255, 255] }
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
    { name: "哀牢山", lon: 102.0, lat: 23.9, sx: 0.85, sy: 1.15, peak: 6 },
    { name: "太行山", lon: 113.7, lat: 38.0, sx: 0.55, sy: 2.5, peak: 12, side: "east" },
    { name: "燕山", lon: 117.4, lat: 40.55, sx: 1.7, sy: 0.42, peak: 8, side: "south" },
    { name: "黄土高原", lon: 111.4, lat: 37.1, sx: 1.7, sy: 1.25, peak: 6, side: "east" },
    { name: "阴山", lon: 110.2, lat: 41.25, sx: 2.4, sy: 0.38, peak: 7, side: "south" },
    { name: "大兴安岭", lon: 121.8, lat: 48.6, sx: 0.7, sy: 2.6, peak: 6, side: "east" }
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
      blurb: "冷锋从内蒙古中东部和冀北起步，锋面雨带随时间南压，锋后转干，强冷空气可以一直推到华南。",
      duration: 72,
      sthStrength: 42,
      sthWest: 126,
      sthRidge: 22,
      coldIntensity: 94,
      coldSouth: 47.2,
      coldSize: 90,
      coldCenter: 116,
      troughIntensity: 10,
      troughLon: 98,
      troughTilt: -12,
      troughDepth: 40,
      convIntensity: 16,
      diurnalAmp: 36,
      meiyuIntensity: 6,
      meiyuLat: 30,
      meiyuWidth: 36,
      monsoon: 42,
      llj: 28,
      shearIntensity: 14,
      shearLat: 40,
      vortexIntensity: 8,
      vortexLon: 106,
      vortexLat: 29,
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
    },
    huabei: {
      id: "huabei",
      label: "华北雨季",
      blurb: "副高脊线北抬，雨带移到华北平原，低空急流指向太行山东侧。",
      duration: 72,
      sthStrength: 78,
      sthWest: 114,
      sthRidge: 32,
      coldIntensity: 28,
      coldSouth: 42,
      coldSize: 70,
      coldCenter: 116,
      troughIntensity: 12,
      troughLon: 96,
      troughTilt: -10,
      troughDepth: 40,
      convIntensity: 55,
      diurnalAmp: 70,
      meiyuIntensity: 18,
      meiyuLat: 30,
      meiyuWidth: 40,
      monsoon: 72,
      llj: 78,
      shearIntensity: 64,
      shearLat: 38.5,
      vortexIntensity: 18,
      vortexLon: 106,
      vortexLat: 29,
      ncBand: 88,
      ncLat: 38.6,
      mongo: 22,
      mongoLon: 108,
      mongoLat: 44,
      coldVortex: 36,
      cvLon: 116,
      cvLat: 41,
      moisture: 86,
      topo: 74,
      month: 7,
      day: 20,
      startHour: 14
    },
    mongo: {
      id: "mongo",
      label: "蒙古气旋",
      blurb: "气旋在蒙古高原生成后向东南移动，冷锋扫过华北，雨在气旋东南侧。",
      duration: 72,
      sthStrength: 36,
      sthWest: 128,
      sthRidge: 27,
      coldIntensity: 72,
      coldSouth: 44,
      coldSize: 80,
      coldCenter: 112,
      troughIntensity: 8,
      troughLon: 96,
      troughTilt: -8,
      troughDepth: 30,
      convIntensity: 30,
      diurnalAmp: 40,
      meiyuIntensity: 8,
      meiyuLat: 30,
      meiyuWidth: 36,
      monsoon: 48,
      llj: 42,
      shearIntensity: 40,
      shearLat: 40,
      vortexIntensity: 10,
      vortexLon: 105,
      vortexLat: 29,
      ncBand: 36,
      ncLat: 39,
      mongo: 92,
      mongoLon: 106,
      mongoLat: 46.5,
      coldVortex: 12,
      cvLon: 118,
      cvLat: 42,
      moisture: 70,
      topo: 58,
      month: 5,
      day: 8,
      startHour: 8
    },
    coldLow: {
      id: "coldLow",
      label: "华北冷涡",
      blurb: "冷涡盘踞华北上空，午后对流成团，雨核分散，水汽足时可以很强。",
      duration: 60,
      sthStrength: 28,
      sthWest: 130,
      sthRidge: 26,
      coldIntensity: 22,
      coldSouth: 43,
      coldSize: 60,
      coldCenter: 116,
      troughIntensity: 6,
      troughLon: 98,
      troughTilt: -6,
      troughDepth: 24,
      convIntensity: 92,
      diurnalAmp: 88,
      meiyuIntensity: 6,
      meiyuLat: 30,
      meiyuWidth: 30,
      monsoon: 40,
      llj: 55,
      shearIntensity: 48,
      shearLat: 39.5,
      vortexIntensity: 8,
      vortexLon: 105,
      vortexLat: 29,
      ncBand: 30,
      ncLat: 39,
      mongo: 16,
      mongoLon: 110,
      mongoLat: 45,
      coldVortex: 94,
      cvLon: 115.5,
      cvLat: 40.5,
      moisture: 92,
      topo: 66,
      month: 6,
      day: 18,
      startHour: 8
    },
    squall: {
      id: "squall",
      label: "飑线",
      blurb: "华南前汛期锋前暖区里的一条窄对流线，从南岭一带向偏东快移，前面是阵风锋，几小时后自己减弱。水汽、不稳定和低空急流都要高。把起始纬度降到华南沿海，或抬到华北并配上冷涡、蒙古气旋，也能组织起来。",
      duration: 72,
      sthStrength: 34,
      sthWest: 128,
      sthRidge: 16,
      coldIntensity: 22,
      coldSouth: 34.2,
      coldSize: 70,
      coldCenter: 112,
      troughIntensity: 6,
      troughLon: 97,
      troughTilt: -10,
      troughDepth: 30,
      convIntensity: 94,
      diurnalAmp: 80,
      meiyuIntensity: 0,
      meiyuLat: 30,
      meiyuWidth: 30,
      monsoon: 66,
      llj: 90,
      shearIntensity: 0,
      shearLat: 26,
      vortexIntensity: 0,
      vortexLon: 105,
      vortexLat: 29,
      ncBand: 0,
      ncLat: 39,
      mongo: 0,
      mongoLon: 110,
      mongoLat: 45,
      coldVortex: 0,
      cvLon: 116,
      cvLat: 41,
      sql: 94,
      sqlLat: 27.6,
      sqlLon: 108.2,
      sqlHead: 28,
      moisture: 97,
      topo: 34,
      month: 5,
      day: 16,
      startHour: 15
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
    "ncBand", "ncLat", "mongo", "mongoLon", "mongoLat", "coldVortex", "cvLon", "cvLat",
    "sql", "sqlLat", "sqlLon", "sqlHead",
    "moisture", "topo",
    "month", "day", "startHour"
  ];

  function physicsOf(preset) {
    const out = {};
    PARAM_KEYS.forEach(function (k) { out[k] = preset[k] != null ? preset[k] : 0; });
    return out;
  }

  const DEFAULT_PARAMS = physicsOf(PRESETS.meiyu);

  const CONTROLS = [
    {
      id: "sth",
      title: "副热带高压",
      hint: "高压内部少雨。西伸会把干区推进华南，东退则把雨区放回来。",
      items: [
        { key: "sthStrength", label: "强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "sthWest", label: "西脊点", min: 100, max: 132, step: 0.5, unit: "°E" },
        { key: "sthRidge", label: "脊线纬度", min: 16, max: 40, step: 0.5, unit: "°N" }
      ]
    },
    {
      id: "cold",
      title: "冷空气",
      hint: "这是开始时锋面所在的纬度。位置越北，雨带越从北边起步；强度越大，之后越往南压，锋后变干。",
      items: [
        { key: "coldIntensity", label: "强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "coldSouth", label: "初始南界", min: 22, max: 48, step: 0.5, unit: "°N" },
        { key: "coldSize", label: "东西范围", min: 10, max: 100, step: 1, unit: "" },
        { key: "coldCenter", label: "路径中心", min: 100, max: 122, step: 0.5, unit: "°E" }
      ]
    },
    {
      id: "trough",
      title: "南支槽",
      hint: "槽前（东侧）有雨，槽后较干。按下开始后槽向东移。负的倾斜是常见的东北—西南走向。",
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
      hint: "一条窄雨带，不是整片华南。纬度决定它横在江南还是江淮。",
      items: [
        { key: "meiyuIntensity", label: "强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "meiyuLat", label: "锋面纬度", min: 23, max: 33.5, step: 0.5, unit: "°N" },
        { key: "meiyuWidth", label: "雨带宽度", min: 10, max: 100, step: 1, unit: "" }
      ]
    },
    {
      id: "conv",
      title: "对流雨",
      hint: "暖区里分散的雨团。日变化大时，午后出现、夜里消散。",
      items: [
        { key: "convIntensity", label: "不稳定度", min: 0, max: 100, step: 1, unit: "" },
        { key: "diurnalAmp", label: "日变化", min: 0, max: 100, step: 1, unit: "" }
      ]
    },
    {
      id: "monsoon",
      title: "西南季风与低空急流",
      hint: "雨集中在急流轴和出口附近，夜里往往更强，不会铺满整个南方。",
      items: [
        { key: "monsoon", label: "季风强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "llj", label: "急流强度", min: 0, max: 100, step: 1, unit: "" }
      ]
    },
    {
      id: "sql",
      title: "飑线",
      hint: "比梅雨锋窄得多的对流线，几小时内向偏东或东南移走，然后减弱。0 是偏东，100 是东南。午后到前半夜最容易出现；清晨几乎组织不起来。",
      items: [
        { key: "sql", label: "强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "sqlLat", label: "起始纬度", min: 18, max: 46, step: 0.5, unit: "°N" },
        { key: "sqlLon", label: "起始经度", min: 100, max: 122, step: 0.5, unit: "°E" },
        { key: "sqlHead", label: "移向", min: 0, max: 100, step: 1, unit: "0东—100东南" }
      ]
    },
    {
      id: "shear",
      title: "切变线与西南低涡",
      hint: "切变是细长雨带。低涡是一块逗号状雨区，按下开始后向东北移动。",
      items: [
        { key: "shearIntensity", label: "切变强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "shearLat", label: "切变纬度", min: 23, max: 46, step: 0.5, unit: "°N" },
        { key: "vortexIntensity", label: "低涡强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "vortexLon", label: "低涡经度", min: 100, max: 116, step: 0.5, unit: "°E" },
        { key: "vortexLat", label: "低涡纬度", min: 26, max: 32.5, step: 0.5, unit: "°N" }
      ]
    },
    {
      id: "north",
      title: "华北与蒙古气旋",
      hint: "雨带纬度北抬就是华北雨季。蒙古气旋向东南走，冷涡在午后甩出分散雨核。",
      items: [
        { key: "ncBand", label: "华北雨带", min: 0, max: 100, step: 1, unit: "" },
        { key: "ncLat", label: "雨带纬度", min: 34, max: 46, step: 0.5, unit: "°N" },
        { key: "mongo", label: "蒙古气旋", min: 0, max: 100, step: 1, unit: "" },
        { key: "mongoLon", label: "气旋经度", min: 100, max: 122, step: 0.5, unit: "°E" },
        { key: "mongoLat", label: "气旋纬度", min: 38, max: 50, step: 0.5, unit: "°N" },
        { key: "coldVortex", label: "冷涡强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "cvLon", label: "冷涡经度", min: 108, max: 126, step: 0.5, unit: "°E" },
        { key: "cvLat", label: "冷涡纬度", min: 36, max: 50, step: 0.5, unit: "°N" }
      ]
    },
    {
      id: "moist",
      title: "水汽与地形",
      hint: "水汽调低，整张图变干。地形只在迎风坡把已有的雨加重。",
      items: [
        { key: "moisture", label: "水汽", min: 0, max: 100, step: 1, unit: "" },
        { key: "topo", label: "地形增幅", min: 0, max: 100, step: 1, unit: "" }
      ]
    },
    {
      id: "clock",
      title: "起始时刻",
      hint: "决定午后对流和夜间急流落在哪些小时，不是某一年的真实天气。",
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
    const wave = Math.sin((lon - p.coldCenter) * 0.42 - field.t * 0.2) * (0.32 + p.coldIntensity / 240);
    return field.frontLat + wave;
  }

  function meiyuLatAt(lon, p, field) {
    const wave = Math.sin((lon - 110) * 0.5 - field.t * 0.24) * (0.38 + p.meiyuIntensity / 260);
    let bow = 0;
    const vortices = field.vortices;
    for (let i = 0; i < vortices.length; i++) {
      const vx = vortices[i];
      bow += Math.exp(-0.5 * Math.pow((lon - vx.lon) / 2.1, 2)) * 0.7 * vx.w * (p.vortexIntensity / 100);
    }
    return field.meiyuLat + wave - bow;
  }

  function shearLatAt(lon, p, field) {
    return field.shearLat + Math.sin((lon - 108) * 0.85 - field.t * 0.22) * (0.28 + p.shearIntensity / 420);
  }

  function squallTiming(p, t) {
    const h0 = ((p.startHour % 24) + 24) % 24;
    const delay = (h0 >= 14 && h0 <= 23) ? 0 : (14 - h0 + 24) % 24;
    const moist = clamp(p.moisture / 100, 0, 1);
    const conv = clamp(p.convIntensity / 100, 0, 1);
    const llj = clamp(p.llj / 100, 0, 1);
    const duration = Math.min(7.6, 2.4 + 1.8 * moist + 1.5 * conv + 1.3 * llj + 1.1 * (p.sql / 100));
    const age = t - delay;
    let shape = 0;
    if (age >= 0 && age <= duration) {
      const spin = 0.74 + 0.26 * smoothstep(0, 0.9, age);
      shape = spin * (1 - smoothstep(duration * 0.5, duration, age));
    }
    const hour = ((p.startHour + t) % 24 + 24) % 24;
    let diur = 0.08;
    if (hour >= 14 && hour < 21) diur = 0.9 + 0.1 * Math.sin(((hour - 14) / 7) * Math.PI);
    else if (hour >= 21 || hour < 1.5) diur = 0.7;
    else if (hour < 4) diur = 0.28;
    return { delay: delay, duration: duration, age: age, shape: shape, diur: diur };
  }

  function squallSupport(p, field, cLon, cLat) {
    const moist = clamp(p.moisture / 100, 0, 1);
    const conv = clamp(p.convIntensity / 100, 0, 1);
    const llj = clamp(p.llj / 100, 0, 1);
    const raw = smoothstep(0.32, 0.9, moist) * smoothstep(0.25, 0.85, conv) * smoothstep(0.2, 0.8, llj);
    const env = Math.pow(raw, 0.55);
    const shearLine = shearLatAt(cLon, p, field);
    const shearTrig = (p.shearIntensity / 100) * Math.exp(-0.5 * Math.pow((cLat - shearLine) / 1.7, 2));
    const front = frontLatAt(cLon, p, field);
    const coldTrig = (p.coldIntensity / 100) * Math.exp(-0.5 * Math.pow((front - cLat - 2.0) / 2.4, 2));
    let vortexTrig = 0;
    function near(vx, scale) {
      if (!vx || scale < 8) return 0;
      const cos = Math.cos(cLat * Math.PI / 180) || 0.7;
      const dx = (cLon - vx.lon) * 111 * cos;
      const dy = (cLat - vx.lat) * 111;
      return (scale / 100) * Math.exp(-0.5 * Math.pow(Math.hypot(dx, dy) / 330, 2));
    }
    vortexTrig = Math.max(near(field.mongo, p.mongo), near(field.coldVortex, p.coldVortex));
    const trigger = clamp(0.92 + 0.35 * Math.max(shearTrig, coldTrig, vortexTrig), 0, 1.25);
    return env * trigger;
  }

  function squallFrame(p, field) {
    const timing = squallTiming(p, field.t);
    const j = field.j || realization(1);
    const lat0 = p.sqlLat + (j.sqlLat || 0);
    const lon0 = p.sqlLon + (j.sqlLon || 0);
    const ang = (clamp(p.sqlHead, 0, 100) / 100) * 52 * Math.PI / 180;
    const kmh = 46 + (p.sql / 100) * 30;
    const travel = Math.max(0, timing.age) * kmh;
    const ex = Math.cos(ang);
    const ny = -Math.sin(ang);
    const cos0 = Math.cos(lat0 * Math.PI / 180) || 0.7;
    const cLon = lon0 + (ex * travel) / (111 * cos0);
    const cLat = lat0 + (ny * travel) / 111;
    const support = squallSupport(p, field, cLon, cLat);
    const amp = (p.sql / 100) * timing.shape * timing.diur * support * (j.sql || 1);
    return {
      cLon: cLon,
      cLat: cLat,
      ex: ex,
      ny: ny,
      cos: Math.cos(cLat * Math.PI / 180) || 0.7,
      halfKm: 145 + (p.sql / 100) * 95,
      bowKm: smoothstep(48, 88, p.sql) * timing.shape * 36,
      gustKm: 20 + (p.sql / 100) * 12,
      cellDrift: 18 + (p.sql / 100) * 8,
      amp: amp,
      support: support,
      shape: timing.shape,
      delay: timing.delay,
      duration: timing.duration,
      age: timing.age,
      kmh: kmh
    };
  }

  function squallOffset(lon, lat, fr) {
    const dx = (lon - fr.cLon) * 111 * fr.cos;
    const dy = (lat - fr.cLat) * 111;
    const along = dx * (-fr.ny) + dy * fr.ex;
    const fwd = dx * fr.ex + dy * fr.ny;
    const norm = along / fr.halfKm;
    const bow = fr.bowKm * (1 - Math.min(1, norm * norm));
    return { along: along, lead: fwd - bow };
  }

  function squallPoint(fr, along, lead) {
    const norm = along / (fr.halfKm || 1);
    const bow = fr.bowKm * (1 - Math.min(1, norm * norm));
    const fwd = bow + lead;
    const east = -fr.ny * along + fr.ex * fwd;
    const north = fr.ex * along + fr.ny * fwd;
    return [fr.cLon + east / (111 * fr.cos), fr.cLat + north / 111];
  }

  function squallPolyline(fr, aheadKm) {
    const pts = [];
    const ax = -fr.ny;
    const ay = fr.ex;
    const n = 26;
    for (let i = 0; i <= n; i++) {
      const s = -fr.halfKm + (2 * fr.halfKm * i) / n;
      const norm = s / fr.halfKm;
      const bow = fr.bowKm * (1 - norm * norm);
      const fwd = bow + aheadKm;
      const east = ax * s + fr.ex * fwd;
      const north = ay * s + fr.ny * fwd;
      pts.push([fr.cLon + east / (111 * fr.cos), fr.cLat + north / 111]);
    }
    return pts;
  }

  function troughHalfLat(p) {
    return 2.5 + (p.troughDepth / 100) * 5.5;
  }

  function troughAxisLon(lat, p, field) {
    const half = troughHalfLat(p);
    const x = (lat - 26.2) / half;
    if (Math.abs(x) > 1.05) return null;
    const tilt = clamp(p.troughTilt, -40, 40) * Math.PI / 180;
    const linear = Math.tan(tilt) * (lat - 26.2);
    const bow = -2.5 * (1 - x * x);
    return field.troughLon + linear + bow * (0.65 + p.troughDepth / 180);
  }

  function coldFootprint(lon, p) {
    const half = 4.2 + (p.coldSize / 100) * 13.5;
    const d = Math.abs(lon - p.coldCenter);
    return smoothstep(half, half * 0.62, d);
  }

  const STH = { r: 0, nx: 0, ny: 0, cx: 0, cy: 0, semiLon: 0, semiLat: 0, suppress: 0, strength: 0 };
  function sthMetrics(lon, lat, p, field) {
    const strength = p.sthStrength / 100;
    const semiLon = 7.2 + strength * 2.6;
    const semiLat = 3.35 + strength * 1.15;
    const cx = field.sthWest + semiLon * 0.84;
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
    STH.suppress = smoothstep(1.05, 0.7, r) * Math.pow(strength, 0.8);
    STH.strength = strength;
    return STH;
  }

  function jetGeometry(p, field) {
    const noseLon = clamp(111.2 + (field.sthWest - 116) * 0.32 + Math.sin(field.t / 11) * 1.15, 105, 123);
    const noseLat = meiyuLatAt(noseLon, p, field) - 0.62;
    const tailLon = noseLon - 9.6;
    const tailLat = Math.min(noseLat - 6.4, 20.6);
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

  function beads(x) {
    const s = Math.sin(x);
    return s > 0 ? Math.pow(s, 1.5) : 0;
  }

  function cellField(lon, lat, t, spawn, salt) {
    const x = (lon - t * 0.22) * 0.92;
    const y = (lat - t * 0.015) * 0.92;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const h = hash(ix, iy, 7 + (salt || 0));
    if (h < spawn) return 0;
    const dx = x - (ix + 0.5);
    const dy = y - (iy + 0.5);
    const r2 = dx * dx + dy * dy;
    const core = Math.exp(-r2 * 16);
    const fringe = Math.exp(-r2 * 2.2) * 0.2;
    return (core + fringe) * (0.55 + 0.45 * hash(ix, iy, 8 + (salt || 0)));
  }

  function valueNoise(x, y, salt) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const s00 = hash(ix, iy, salt);
    const s10 = hash(ix + 1, iy, salt);
    const s01 = hash(ix, iy + 1, salt);
    const s11 = hash(ix + 1, iy + 1, salt);
    return s00 * (1 - u) * (1 - v) + s10 * u * (1 - v) + s01 * (1 - u) * v + s11 * u * v;
  }

  function radarEcho(lon, lat, t, salt, fragment) {
    const drift = t * 0.2;
    const n1 = valueNoise(lon * 1.45 - drift, lat * 1.65 - t * 0.05, salt);
    const n2 = valueNoise(lon * 3.1 - drift * 1.4, lat * 2.7 + t * 0.1, salt + 23);
    const n3 = valueNoise(lon * 6.2 - t * 0.34, lat * 5.4 - t * 0.14, salt + 47);
    const weave = n1 * 0.42 + n2 * 0.36 + n3 * 0.22;
    const cross = Math.abs(n1 - n2) * 0.35 + Math.abs(n2 - n3) * 0.2;
    const gate = 0.24 + (fragment || 0) * 0.36;
    const open = smoothstep(gate, gate + 0.16, weave + cross);
    const core = Math.pow(clamp((weave - (gate + 0.02)) / (0.96 - gate), 0, 1), 1.2);
    return open * (0.08 + 1.85 * core);
  }

  function rainLife(p, t) {
    const moist = clamp(p.moisture / 100, 0, 1);
    const force = clamp((
      p.meiyuIntensity + p.coldIntensity + p.troughIntensity + p.shearIntensity +
      p.vortexIntensity + p.llj + p.convIntensity + p.monsoon * 0.55
    ) / 680, 0, 1);
    const endurance = 28 + moist * 42 + force * 36;
    const spin = 0.68 + 0.32 * smoothstep(0, 8, t);
    const fade = smoothstep(endurance * 0.38, endurance, t);
    return {
      life: spin * (1 - 0.92 * fade),
      fragment: smoothstep(endurance * 0.32, endurance * 0.92, t),
      endurance: endurance
    };
  }

  function realization(seed) {
    let a = (seed || 1) >>> 0;
    function rnd() {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function span(w) { return (rnd() * 2 - 1) * w; }
    return {
      seed: seed || 1,
      meiyuLat: span(0.55),
      frontLat: span(0.4),
      shearLat: span(0.4),
      troughLon: span(0.85),
      sthWest: span(0.45),
      sthLat: span(0.3),
      vortexLon: span(0.55),
      vortexLat: span(0.35),
      sqlLon: span(0.85),
      sqlLat: span(0.4),
      width: 0.86 + rnd() * 0.28,
      bead: rnd() * Math.PI * 2,
      bead2: rnd() * Math.PI * 2,
      cell: (rnd() * 900) | 0,
      noise: 20 + ((rnd() * 4000) | 0),
      vortexPhase: rnd() * 0.45,
      meiyu: 0.76 + rnd() * 0.48,
      cold: 0.76 + rnd() * 0.48,
      trough: 0.74 + rnd() * 0.52,
      shear: 0.76 + rnd() * 0.48,
      vortex: 0.74 + rnd() * 0.52,
      llj: 0.76 + rnd() * 0.48,
      conv: 0.7 + rnd() * 0.6,
      sql: 0.78 + rnd() * 0.4,
      topo: 0.8 + rnd() * 0.4,
      edge: 0.76 + rnd() * 0.48
    };
  }

  function prepare(params, tHours, seed) {
    const p = params && params._n ? params : normalize(params);
    const t = Math.max(0, tHours || 0);
    const j = realization(seed == null ? 1 : seed);
    const day = t / 24;
    const strength = p.sthStrength / 100;
    const sthWest = p.sthWest + j.sthWest + Math.sin(t / 14) * (1.35 + strength * 2.15);
    const sthLat = p.sthRidge + j.sthLat + Math.sin(t / 18 + 0.5) * (0.55 + strength * 0.9);
    const surge = smoothstep(0, 58, t);
    const southward = (p.coldIntensity / 100) * Math.max(8, p.coldSouth - 22);
    const frontLat = Math.max(20.2, p.coldSouth + j.frontLat - southward * surge);

    const gap = (p.sthWest + 1.5) - p.troughLon;
    const closing = smoothstep(12, 1.2, gap) * strength;
    const speed = (3.6 + (p.troughIntensity / 100) * 7.4) * (1 - 0.48 * closing);
    const troughLon = p.troughLon + j.troughLon + speed * day;
    const covered = smoothstep(7, 0, troughLon - (sthWest - 1.5)) * strength;
    const troughAmp = p.troughIntensity * j.trough * (0.7 + 0.3 * Math.sin(day * 2.5 + j.bead)) * (1 - 0.72 * covered);

    const meiyuLat = p.meiyuLat + j.meiyuLat + Math.sin(day * 1.65) * 0.9 - surge * (p.coldIntensity / 100) * 1.35;
    const shearLat = p.shearLat + j.shearLat + Math.sin(day * 1.85 + 0.4) * 0.75 - surge * (p.coldIntensity / 100) * 0.95;
    const ncLat = p.ncLat + j.meiyuLat * 0.6 + Math.sin(day * 1.4) * 0.55 - surge * (p.coldIntensity / 100) * 1.15;

    const cycle = 42;
    const phase = ((t / cycle) + j.vortexPhase) % 1;
    const run = 6.5 + (p.vortexIntensity / 100) * 5.5 + (p.llj / 100) * 2;
    const mainW = phase < 0.7
      ? 0.42 + 0.58 * Math.sin((phase / 0.7) * Math.PI)
      : Math.cos(((phase - 0.7) / 0.3) * Math.PI / 2);
    const regen = clamp((phase - 0.62) / 0.38, 0, 1);
    const lived = rainLife(p, t);
    const fadeW = 0.3 + 0.7 * lived.life;
    const vortices = [
      { lon: p.vortexLon + j.vortexLon + phase * run, lat: Math.min(33.6, p.vortexLat + j.vortexLat + phase * 2.6), w: Math.max(0, mainW) * fadeW }
    ];
    if (regen > 0.08 && p.vortexIntensity > 8 && lived.life > 0.48) {
      vortices.push({ lon: p.vortexLon + j.vortexLon * 0.3 + regen * 0.35, lat: p.vortexLat + 0.15, w: regen * 0.8 * fadeW });
    }

    const hour = ((p.startHour + t) % 24 + 24) % 24;
    const amp = p.diurnalAmp / 100;
    const gConv = Math.exp(-((hour - 16) * (hour - 16)) / (2 * 2.3 * 2.3));
    const diurnalConv = (1 - amp) * 0.22 + amp * gConv;
    let dh = hour - 3;
    if (dh > 12) dh -= 24;
    if (dh < -12) dh += 24;
    const gJet = Math.exp(-(dh * dh) / (2 * 2.45 * 2.45));
    const nocturnal = 0.25 + 0.75 * gJet;

    const mPhase = ((t / 40) + j.vortexPhase * 0.4) % 1;
    const mRun = 4.5 + (p.mongo / 100) * 7;
    const mW = (mPhase < 0.7
      ? 0.45 + 0.55 * Math.sin((mPhase / 0.7) * Math.PI)
      : Math.cos(((mPhase - 0.7) / 0.3) * Math.PI / 2)) * fadeW;
    const mongo = {
      lon: p.mongoLon + j.vortexLon * 0.4 + mPhase * mRun,
      lat: Math.max(36.5, p.mongoLat + j.vortexLat * 0.4 - mPhase * 2.4),
      w: Math.max(0, mW)
    };
    const coldVortex = {
      lon: p.cvLon + j.troughLon * 0.25 + (t / 30) * (2.2 + p.coldVortex / 90),
      lat: Math.max(35, p.cvLat - (t / 42) * 1.4),
      w: fadeW * (0.55 + 0.45 * diurnalConv)
    };

    const field = {
      t: t,
      hour: hour,
      sthWest: sthWest,
      sthLat: sthLat,
      frontLat: frontLat,
      coldSurge: surge,
      troughLon: troughLon,
      troughAmp: troughAmp,
      meiyuLat: meiyuLat,
      shearLat: shearLat,
      ncLat: ncLat,
      mongo: mongo,
      coldVortex: coldVortex,
      vortices: vortices,
      diurnalConv: diurnalConv,
      nocturnal: nocturnal * (0.45 + 0.55 * lived.life),
      season: seasonFactor(p.month),
      life: lived.life,
      fragment: lived.fragment,
      endurance: lived.endurance,
      j: j
    };
    const jet = jetGeometry(p, field);
    const northJet = ncJetGeometry(p, field);
    field.jetSamples = jet.samples.concat(northJet.samples);
    field.southJet = jet.samples;
    field.ncJet = northJet.samples;
    field.jetNose = [jet.noseLon, jet.noseLat];
    field.jetTail = [jet.tailLon, jet.tailLat];
    field.squall = squallFrame(p, field);
    return field;
  }

  function ncJetGeometry(p, field) {
    if (p.ncBand < 6 && p.llj < 20) return { samples: [] };
    if (p.ncBand < 6) return { samples: [] };
    const noseLon = clamp(112 + (field.sthWest - 116) * 0.15 + Math.sin(field.t / 13) * 0.8, 110, 122);
    const noseLat = field.ncLat - 0.45;
    const tailLon = noseLon - 7.2;
    const tailLat = noseLat - 3.6;
    const ctrlLon = (tailLon + noseLon) / 2 - 0.6;
    const ctrlLat = (tailLat + noseLat) / 2 - 0.2;
    const samples = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const omt = 1 - u;
      samples.push([
        omt * omt * tailLon + 2 * omt * u * ctrlLon + u * u * noseLon,
        omt * omt * tailLat + 2 * omt * u * ctrlLat + u * u * noseLat,
        u
      ]);
    }
    return { samples: samples };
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
    [field.mongo, field.coldVortex].forEach(function (vx, idx) {
      if (!vx) return;
      const scale = idx === 0 ? p.mongo : p.coldVortex;
      if (scale < 4) return;
      const cos = Math.cos(lat * Math.PI / 180);
      const dx = (lon - vx.lon) * 111 * cos;
      const dy = (lat - vx.lat) * 111;
      const r = Math.hypot(dx, dy) + 40;
      const mag = (scale / 100) * vx.w * 14 * Math.exp(-Math.pow(r / 280, 2));
      u += (-dy / r) * mag;
      v += (dx / r) * mag;
    });

    const frW = field.squall;
    if (frW && frW.amp > 0.08) {
      const off = squallOffset(lon, lat, frW);
      const taper = smoothstep(frW.halfKm, frW.halfKm * 0.72, Math.abs(off.along));
      const gustLead = off.lead - frW.gustKm;
      const shift = smoothstep(18, -8, gustLead) * smoothstep(-130, -30, gustLead) * taper;
      const mix = clamp(shift, 0, 0.86) * clamp(frW.amp / 0.35, 0, 1);
      if (mix > 0.02) {
        const gust = (8 + 7 * (p.sql / 100)) * mix;
        u = u * (1 - mix) + frW.ex * gust;
        v = v * (1 - mix) + frW.ny * gust;
      }
    }

    const axis = troughAxisLon(lat, p, field);
    if (axis != null) {
      const ahead = lon - axis;
      const ampT = field.troughAmp / 100;
      if (ahead >= 0) {
        const lift = Math.exp(-0.5 * Math.pow((ahead - 1.7) / 1.8, 2)) * ampT;
        u += lift * 5.2;
        v += lift * 4.4;
      } else {
        const behind = Math.exp(-0.5 * Math.pow(ahead / 1.5, 2)) * ampT;
        u += behind * 4.2;
        v -= behind * 5.4;
      }
    }

    return { u: u, v: v, speed: Math.hypot(u, v) };
  }

  function emptyParts() {
    return {
      meiyu: 0, cold: 0, returnFlow: 0, trough: 0, shear: 0,
      vortex: 0, ncBand: 0, mongo: 0, coldVortex: 0, llj: 0, squall: 0, conv: 0, topo: 0, sthEdge: 0
    };
  }
  const POOL_PARTS = emptyParts();
  const ZERO_WIND = { u: 0, v: 0, speed: 0 };
  const GRID_OUT = { total: 0, dominant: "none", suppress: 0, flux: 0, windU: 0, windV: 0, windS: 0 };

  function compress(total) {
    if (total <= 55) return total;
    const x = total - 55;
    return 55 + 80 * (1 - Math.exp(-x / 48));
  }

  function rain(lon, lat, params, field, opts) {
    const p = params && params._n ? params : normalize(params);
    const pooled = !!(opts && opts.out);
    const parts = pooled ? POOL_PARTS : emptyParts();
    if (pooled) {
      parts.meiyu = 0; parts.cold = 0; parts.returnFlow = 0; parts.trough = 0; parts.shear = 0;
      parts.vortex = 0; parts.ncBand = 0; parts.mongo = 0; parts.coldVortex = 0;
      parts.llj = 0; parts.squall = 0; parts.conv = 0; parts.topo = 0; parts.sthEdge = 0;
    }
    if (lat < 16.2 || lat > 54.2 || lon < 96 || lon > 128) {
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

    const j = field.j || realization(1);
    const width = (0.36 + (p.meiyuWidth / 100) * 0.4) * j.width;
    const meiyuDelta = lat - meiyuLine;
    const meiyuBand = Math.exp(-0.5 * Math.pow(meiyuDelta / width, 2));
    const meiyuZonal = smoothstep(106.2, 109.4, lon) * smoothstep(124.5, 121.2, lon);
    const meiyuCores = 0.22 + 0.78 * beads((lon - 102) * 1.05 - field.t * 0.42 + j.bead);
    const feed = 0.34 + 0.34 * (p.monsoon / 100) + 0.32 * (p.llj / 100);
    parts.meiyu = meiyuBand * meiyuZonal * meiyuCores * (p.meiyuIntensity / 100) * feed * moist * j.meiyu * 30;

    const dFront = front - lat;
    const coldBand = Math.exp(-0.5 * Math.pow((dFront - 0.38) / (0.42 * j.width), 2));
    const coldCores = 0.2 + 0.8 * beads((lon - p.coldCenter) * 0.95 - field.t * 0.33 + j.bead2);
    const coldPush = 0.4 + 0.6 * (p.coldIntensity / 100);
    parts.cold = coldBand * foot * coldCores * coldPush * (p.coldIntensity / 100) * moist * j.cold * 34;

    const merger = Math.exp(-0.5 * Math.pow((front - meiyuLine) / 0.85, 2));
    const mergerBoost = 1 + 0.45 * merger * (p.coldIntensity / 100) * (p.meiyuIntensity / 100);
    parts.meiyu *= mergerBoost;
    parts.cold *= 1 + 0.28 * merger * (p.meiyuIntensity / 100);

    const retBand = Math.exp(-0.5 * Math.pow((lat - (front + 0.85)) / 0.42, 2));
    const retEast = smoothstep(112, 115.5, lon) * smoothstep(122.5, 120.2, lon);
    parts.returnFlow = retBand * retEast * foot * (p.coldIntensity / 100) * moist * 7;

    const axis = troughAxisLon(lat, p, field);
    if (axis != null) {
      const ahead = lon - axis;
      const sigma = ahead >= 0 ? 0.95 : 0.48;
      const band = Math.exp(-0.5 * Math.pow((ahead - 1.7) / sigma, 2));
      const edgeFade = 1 - smoothstep(0.62, 1.02, Math.abs(lat - 26.2) / troughHalfLat(p));
      const cores = 0.25 + 0.75 * beads((lat - 22) * 1.35 - field.t * 0.18 + j.bead);
      parts.trough = band * edgeFade * cores * (field.troughAmp / 100) * moist * (0.3 + 0.7 * p.monsoon / 100) * 20;
    }

    const shearBand = Math.exp(-0.5 * Math.pow((lat - shearLine) / 0.24, 2));
    const shearZonal = smoothstep(103.5, 106.8, lon) * smoothstep(122, 118.6, lon);
    const shearCores = 0.18 + 0.82 * beads((lon - 100) * 1.2 - field.t * 0.36 + j.bead2);
    parts.shear = shearBand * shearZonal * shearCores * (p.shearIntensity / 100) * moist * j.shear * (0.4 + 0.6 * p.monsoon / 100) * 16;

    for (let i = 0; i < field.vortices.length; i++) {
      const vx = field.vortices[i];
      const cos = Math.cos(lat * Math.PI / 180);
      const dx = (lon - vx.lon) * 111 * cos;
      const dy = (lat - vx.lat) * 111;
      const r = Math.hypot(dx, dy);
      const sigma = 95 + p.vortexIntensity * 0.35;
      const coreV = Math.exp(-0.5 * Math.pow(r / sigma, 2));
      const se = clamp(0.28 + 0.72 * Math.max(0, (dx * 0.75 - dy * 0.35) / (r + 40)), 0, 1);
      const coupleAxis = troughAxisLon(vx.lat, p, field);
      const couple = coupleAxis == null ? 0 : Math.exp(-0.5 * Math.pow((vx.lon - coupleAxis) / 3.2, 2));
      parts.vortex += coreV * (0.35 + 0.65 * se) * vx.w * (p.vortexIntensity / 100) * moist * j.vortex * (22 + 6 * p.llj / 100) * (1 + 0.35 * couple * field.troughAmp / 100);
    }

    const jetHit = nearestOnPolyline(lon, lat, field.jetSamples);
    const jetDist = jetHit.distKm;
    const jetAlong = jetHit.along;
    const alongGate = smoothstep(0.12, 0.32, jetAlong) * smoothstep(1, 0.62, jetAlong);
    const plumeBeads = 0.16 + 0.84 * beads((lon + lat) * 0.75 - field.t * 0.31 + j.bead);
    const jetCore = Math.exp(-0.5 * Math.pow(jetDist / 72, 2)) * alongGate * plumeBeads;
    const monRibbon = Math.exp(-0.5 * Math.pow(jetDist / 120, 2)) * alongGate * plumeBeads * (1 - 0.65 * p.llj / 100);
    parts.llj = jetCore * (p.llj / 100) * moist * j.llj * (5 + 18 * field.nocturnal) * (0.35 + 0.65 * p.monsoon / 100);
    parts.llj += monRibbon * (p.monsoon / 100) * moist * j.llj * 9;

    const warmSector = smoothstep(front + 0.15, front - 2.4, lat) * smoothstep(18.2, 20.8, lat) * smoothstep(101, 104.5, lon);
    const spawn = 0.9 - 0.22 * (p.convIntensity / 100);
    const cells = cellField(lon, lat, field.t, spawn, j.cell);
    parts.conv = warmSector * cells * (p.convIntensity / 100) * moist * field.diurnalConv * j.conv * 32;

    const ncLine = field.ncLat + Math.sin((lon - 114) * 0.48 - field.t * 0.22) * 0.32;
    const ncWidth = 0.36 + (p.ncBand / 100) * 0.28;
    const ncGauss = Math.exp(-0.5 * Math.pow((lat - ncLine) / ncWidth, 2));
    const ncZonal = smoothstep(108.5, 111.2, lon) * smoothstep(125, 121.2, lon);
    const ncCores = 0.18 + 0.82 * beads((lon - 110) * 1.15 - field.t * 0.38 + j.bead);
    parts.ncBand = ncGauss * ncZonal * ncCores * (p.ncBand / 100) * (0.35 + 0.65 * p.monsoon / 100) * moist * 30;

    const mx = field.mongo;
    if (mx && p.mongo > 3) {
      const cosM = Math.cos(lat * Math.PI / 180);
      const dx = (lon - mx.lon) * 111 * cosM;
      const dy = (lat - mx.lat) * 111;
      const r = Math.hypot(dx, dy);
      const disk = Math.exp(-0.5 * Math.pow(r / 190, 2));
      const se = clamp(0.22 + 0.78 * Math.max(0, (dx * 0.85 - dy * 0.15) / (r + 50)), 0, 1);
      parts.mongo = disk * (0.3 + 0.7 * se) * mx.w * (p.mongo / 100) * moist * 32;
    }
    const cv = field.coldVortex;
    if (cv && p.coldVortex > 3) {
      const cosC = Math.cos(lat * Math.PI / 180);
      const dx = (lon - cv.lon) * 111 * cosC;
      const dy = (lat - cv.lat) * 111;
      const r = Math.hypot(dx, dy);
      const near = Math.exp(-0.5 * Math.pow(r / 240, 2));
      const cellsV = cellField(lon, lat, field.t, 0.7 - 0.18 * (p.coldVortex / 100), j.cell + 11);
      parts.coldVortex = near * (0.15 + 0.85 * cellsV) * cv.w * (p.coldVortex / 100) * moist * j.conv * 36;
    }

    const fr = field.squall;
    let squallLead = 0;
    let squallTaper = 0;
    if (fr && fr.amp > 0.02) {
      const off = squallOffset(lon, lat, fr);
      squallLead = off.lead;
      squallTaper = smoothstep(fr.halfKm, fr.halfKm * 0.78, Math.abs(off.along));
      const alongN = off.along / fr.halfKm;
      const flank = 0.78 + 0.22 * smoothstep(-0.15, 0.9, -alongN);
      const cell = off.along - field.t * (fr.cellDrift || 20);
      const hump = Math.exp(-0.5 * Math.pow((cell + 30) / 78, 2));
      const ripple = 0.72 + 0.28 * hump;
      const core = Math.exp(-0.5 * Math.pow(off.lead / 22, 2));
      const notch = Math.exp(-0.5 * Math.pow((off.lead + 34) / 9, 2));
      const strato = off.lead < -38 ? Math.exp(-0.5 * Math.pow((off.lead + 70) / 28, 2)) * 0.32 : 0;
      const cross = Math.max(0, core * (1 - 0.78 * notch) + strato);
      parts.squall = cross * squallTaper * flank * ripple * fr.amp * 70;
      parts.conv *= 1 - Math.min(0.88, fr.amp);
    }

    const post = smoothstep(front - 0.15, front + 0.85, lat) * clamp(p.coldIntensity / 55, 0, 1);
    parts.meiyu *= 1 - 0.92 * post;
    parts.conv *= 1 - 0.96 * post;
    parts.llj *= 1 - 0.8 * post;
    parts.shear *= 1 - 0.55 * post;
    parts.trough *= 1 - 0.35 * post;
    parts.squall *= 1 - 0.88 * post;
    if (fr && fr.amp > 0.05 && squallTaper > 0.05) {
      const wake = smoothstep(6, -18, squallLead) * smoothstep(-150, -45, squallLead) * squallTaper * clamp(fr.amp / 0.35, 0, 1);
      const dry = 0.82 * wake;
      parts.meiyu *= 1 - dry;
      parts.conv *= 1 - Math.min(0.95, dry + 0.06 * wake);
      parts.llj *= 1 - 0.7 * wake;
      parts.shear *= 1 - 0.45 * wake;
      parts.trough *= 1 - 0.25 * wake;
      parts.ncBand *= 1 - 0.55 * wake;
      parts.vortex *= 1 - 0.35 * wake;
      parts.mongo *= 1 - 0.4 * wake;
      parts.coldVortex *= 1 - 0.45 * wake;
    }

    let topo = 0;
    const topoK = (p.topo / 100) * moist * (0.3 + 0.7 * p.monsoon / 100);
    if (topoK > 0.02) {
      for (let i = 0; i < TOPO.length; i++) {
        const z = TOPO[i];
        if (Math.abs(lon - z.lon) > z.sx * 2.4 || Math.abs(lat - z.lat) > z.sy * 2.4) continue;
        const along = z.side === "east"
          ? smoothstep(0.05, 0.85, (lon - z.lon) / (z.sx + 0.15))
          : smoothstep(0.05, 0.9, (z.lon - lon) / (z.sx + 0.15)) * smoothstep(-0.15, 0.75, (z.lat - lat) / (z.sy + 0.15));
        const southOnly = z.side === "south" ? smoothstep(-0.1, 0.8, (z.lat - lat) / (z.sy + 0.15)) : along;
        topo += gaussian(lon, lat, z.lon, z.lat, z.sx * 0.72, z.sy * 0.72) * z.peak * (z.side === "south" ? southOnly : along);
      }
    }
    const synoptic = parts.meiyu + parts.cold + parts.trough + parts.shear + parts.vortex + parts.llj + parts.conv;
    parts.topo = topo * topoK * j.topo * clamp(synoptic / 6, 0, 1);
    if (Math.abs(front - 25.1) < 0.9) {
      parts.topo += gaussian(lon, lat, 112.2, 25.05, 0.85, 0.32) * (p.coldIntensity / 100) * (p.topo / 100) * moist * 12;
    }

    const ring = Math.exp(-0.5 * Math.pow((sthR - 1.02) / 0.065, 2));
    const nw = smoothstep(0.02, 0.72, -sthNx * 0.1 + sthNy);
    parts.sthEdge = ring * nw * sthStr * moist * j.edge * (0.4 + 0.6 * p.monsoon / 100) * 16;

    const s = suppress;
    const kill = Math.min(0.98, s);
    parts.meiyu *= 1 - kill;
    parts.cold *= 1 - 0.9 * kill;
    parts.returnFlow *= 1 - 0.45 * kill;
    parts.trough *= 1 - 0.92 * kill;
    parts.shear *= 1 - 0.92 * kill;
    parts.vortex *= 1 - 0.75 * kill;
    parts.llj *= 1 - 0.94 * kill;
    parts.conv *= 1 - 0.98 * kill;
    parts.squall *= 1 - 0.96 * kill;
    parts.topo *= 1 - 0.9 * kill;
    parts.sthEdge *= 1 - 0.35 * kill;
    let envelope = 0;
    for (const k in parts) envelope += parts[k];
    const echo = radarEcho(lon, lat, field.t, j.noise, field.fragment || 0);
    const lifeK = field.life == null ? 1 : field.life;
    const tex = echo * lifeK;
    const bright = smoothstep(0.95, 1.5, echo);
    const stacked = smoothstep(12, 30, envelope);
    const juicy = smoothstep(0.9, 1, p.moisture / 100);
    const burst = bright * stacked * juicy * lifeK * (55 + 85 * bright);
    parts.meiyu *= tex;
    parts.cold *= tex;
    const marching = 1 - smoothstep(0.82, 1, field.coldSurge || 0);
    const coldKeep = Math.max(lifeK, marching * 0.92);
    if (lifeK > 0.02) parts.cold *= coldKeep / lifeK;
    parts.returnFlow *= tex;
    parts.trough *= tex;
    parts.shear *= tex;
    parts.vortex *= tex;
    parts.llj *= tex;
    parts.squall *= (0.78 + 0.22 * clamp(echo / 1.15, 0, 1)) * lifeK;
    parts.conv *= tex;
    parts.topo *= tex;
    parts.sthEdge *= tex;
    if (burst > 0.5) {
      let host = "conv";
      let hostV = -1;
      for (const k in parts) {
        if (parts[k] > hostV) { hostV = parts[k]; host = k; }
      }
      parts[host] += burst;
    }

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
    if (mm < 100) return "特大暴雨";
    return "极端短时强降水";
  }

  function color(v) {
    if (!(v > 0.85)) return [0, 0, 0, 0];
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

  function series(params, lon, lat, duration, step, seed) {
    const dt = step || 1;
    const out = [];
    const end = Math.max(0, duration || 0);
    const p = normalize(params);
    for (let t = 0; t <= end + 1e-6; t += dt) {
      const field = prepare(p, t, seed);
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
    const lon0 = clamp(p.coldCenter - half, 98, 126);
    const lon1 = clamp(p.coldCenter + half, 98, 126);
    const cold = p.coldIntensity > 2 ? lineByLon(lon0, lon1, 0.55, function (lon) { return frontLatAt(lon, p, field); }) : [];
    const ncBand = p.ncBand > 2 ? lineByLon(109, 123.5, 0.45, function (lon) {
      return field.ncLat + Math.sin((lon - 114) * 0.48 - field.t * 0.22) * 0.32;
    }) : [];
    const meiyu = p.meiyuIntensity > 2 ? lineByLon(103.5, 123.2, 0.4, function (lon) { return meiyuLatAt(lon, p, field); }) : [];
    const shear = p.shearIntensity > 2 ? lineByLon(103, 122.4, 0.45, function (lon) { return shearLatAt(lon, p, field); }) : [];
    const trough = [];
    const troughContours = [];
    if (p.troughIntensity > 2) {
      const halfLat = troughHalfLat(p);
      for (let lat = 26.2 - halfLat; lat <= 26.2 + halfLat + 1e-6; lat += 0.28) {
        const lon = troughAxisLon(lat, p, field);
        if (lon != null) trough.push([lon, lat]);
      }
      [-5.2, -2.6, 2.6, 5.2].forEach(function (off) {
        const line = [];
        for (let lat = 19.5; lat <= 34; lat += 0.4) {
          const axis = troughAxisLon(lat, p, field);
          const anchor = axis == null ? field.troughLon + (lat - 26.2) * 0.04 : axis;
          const pinch = axis == null ? 0.22 : 1;
          line.push([anchor + off * (0.28 + 0.72 * pinch), lat]);
        }
        troughContours.push(line);
      });
    }
    const sth = sthMetrics(field.sthWest, field.sthLat, p, field);
    const sthCx = sth.cx;
    const sthCy = sth.cy;
    const sthA = sth.semiLon;
    const sthB = sth.semiLat;
    const sth588 = p.sthStrength > 4 ? ellipse(sthCx, sthCy, sthA, sthB, 96) : [];
    const sth592 = p.sthStrength > 58 ? ellipse(sthCx, sthCy, sthA * 0.58, sthB * 0.58, 72) : [];
    return {
      cold: cold,
      ncBand: ncBand,
      mongo: p.mongo > 4 ? field.mongo : null,
      coldVortex: p.coldVortex > 4 ? field.coldVortex : null,
      meiyu: meiyu,
      shear: shear,
      squall: field.squall && p.sql > 3 && field.squall.amp > 0.08 ? squallPolyline(field.squall, 0) : [],
      gust: field.squall && p.sql > 3 && field.squall.amp > 0.08 ? squallPolyline(field.squall, field.squall.gustKm) : [],
      trough: trough,
      troughContours: troughContours,
      sth588: sth588,
      sth592: sth592,
      sthCenter: p.sthStrength > 4 ? [sthCx, sthCy] : null,
      sthWest: p.sthStrength > 4 ? [field.sthWest, field.sthLat] : null,
      jet: (field.southJet || field.jetSamples).map(function (s) { return [s[0], s[1]]; }),
      ncJet: (field.ncJet || []).map(function (s) { return [s[0], s[1]]; }),
      vortices: field.vortices.filter(function (v) { return v.w > 0.18 && p.vortexIntensity > 3; }),
      qinhuai: QINHUAI,
      topo: TOPO.map(function (z) { return { name: z.name, lon: z.lon, lat: z.lat, rx: z.sx * 0.72, ry: z.sy * 0.72 }; })
    };
  }

  function summarize(params, field, points) {
    const p = normalize(params);
    let sum = 0;
    let covered = 0;
    let n = 0;
    const partSum = emptyParts();
    let max = { mm: -1, name: "—", lon: 0, lat: 0, dominant: "none" };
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
      if (r.total > max.mm) max = { mm: r.total, name: pt.name || "该点", lon: pt.lon, lat: pt.lat, dominant: r.dominant };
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
    const squallNow = field.squall && field.squall.amp > 0.32;
    let headline;
    if (squallNow) {
      headline = "飑线快速移过，强降水挤在窄对流线上，阵风锋在前，线后转干。线心大约在 " + field.squall.cLon.toFixed(1) + "°E。";
    } else if (p.sql > 15 && field.squall && field.squall.age > field.squall.duration && mean < 3) {
      headline = "飑线已经过去。这条窄对流线只维持了几个小时，线后转干，不会像梅雨那样停着下一整天。";
    } else if (field.t > 6 && field.life != null && field.life < 0.4) {
      headline = field.life < 0.22
        ? "水汽已经消耗得差不多，只剩下零星、很快会消失的回波。"
        : "雨势转入衰减：回波变碎、变弱，强中心不再连成一片。";
    } else if (moist < 0.12 || mean < 0.25) {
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
    } else if (topKey === "ncBand") {
      headline = "华北雨带是主角，强降水集中在副高北侧和低空急流出口。";
    } else if (topKey === "mongo") {
      headline = "蒙古气旋东南侧雨强最大，冷锋正带着雨区向偏南方向移动。";
    } else if (topKey === "coldVortex") {
      headline = "冷涡周围是分散的对流雨核，午后更强，不是一整片均匀的雨。";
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
    physicsOf: physicsOf,
    squallOffset: squallOffset,
    squallPoint: squallPoint
  };
});
