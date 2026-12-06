/* Rain is diagnosed from wind, moisture, lift, and monthly temperature.
   Named features (trough, front, squall, high) are labels for those fields,
   not templates that paint rain. No typhoon.
   Rates are millimeters per hour.
*/
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RainModel = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const PART_LABELS = [
    ["synoptic", "气流辐合"],
    ["oro", "地形抬升"],
    ["convect", "对流"]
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
    { name: "台湾山脉", lon: 121.0, lat: 23.7, sx: 0.42, sy: 1.2, peak: 12, side: "east" },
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
    [104.6, 33.55], [107.2, 33.25], [110.4, 32.95], [113.6, 32.55],
    [116.8, 32.85], [119.6, 32.55], [121.6, 32.15]
  ];

  const LON0 = 96;
  const LAT0 = 16;
  const DLON = 0.55;
  const DLAT = 0.5;
  const NI = Math.round((128 - LON0) / DLON) + 1;
  const NJ = Math.round((54 - LAT0) / DLAT) + 1;

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function hash(ix, iy, salt) {
    let n = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(salt | 0, 1440662689);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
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

  function isSea(lon, lat) {
    if (lat < 21.2 && lon > 109.2 && lon < 122.5) return true;
    if (lat < 17.6 && lon > 108) return true;
    if (lat < 21.2 && lon > 105.5 && lon < 109.6 && lat > 18.2) return true;
    if (lon > 119.6 && lat > 23 && lat < 33.2) return true;
    if (lon > 121.6 && lat >= 33 && lat < 37.2) return true;
    if (lon > 117.6 && lon < 122.4 && lat > 37.1 && lat < 40.9) return true;
    return false;
  }

  function seasonWave(month) {
    return 0.5 - 0.5 * Math.cos((month - 1) * Math.PI / 6);
  }

  function climTemp(lat, month, sea) {
    const x = lat;
    const jan = 14 - (x - 18) * 0.55 - Math.max(0, x - 26) * 0.72;
    const jul = 29.2 - Math.max(0, x - 33) * 0.32;
    let t = jan + (jul - jan) * seasonWave(month);
    if (sea) {
      const ocean = (jan + jul) * 0.5 + 3.5;
      t = t * 0.4 + ocean * 0.6;
    }
    return t;
  }

  function tAloft(lat, month) {
    const jan = -6 - (lat - 18) * 0.42;
    const jul = 9 - (lat - 18) * 0.22;
    return jan + (jul - jan) * seasonWave(month);
  }

  const PARAM_KEYS = [
    "moisture", "evap",
    "warm", "warmDir", "cold", "coldReach",
    "west", "trough", "troughLon",
    "high", "highWest", "highLat",
    "topo",
    "month", "day", "startHour"
  ];

  const PRESETS = {
    meiyu: {
      id: "meiyu",
      label: "梅雨相遇",
      blurb: "西南暖湿风和北侧偏北风在江南到江淮相遇，一时谁也推不走谁。雨只出现在两股气流交汇、而且水汽够的地方。",
      duration: 72,
      moisture: 80, evap: 72,
      warm: 74, warmDir: 16, cold: 40, coldReach: 31.2,
      west: 26, trough: 10, troughLon: 104,
      high: 58, highWest: 118, highLat: 21,
      topo: 52,
      month: 6, day: 18, startHour: 8
    },
    trough: {
      id: "trough",
      label: "南支槽影响",
      blurb: "南支西风里有一个向南的弯曲。弯曲本身不下雨，槽前气流辐合、又带得上水汽时才会下雨。槽随西风东移。",
      duration: 72,
      moisture: 72, evap: 48,
      warm: 58, warmDir: 8, cold: 14, coldReach: 36,
      west: 82, trough: 86, troughLon: 98,
      high: 28, highWest: 126, highLat: 19,
      topo: 50,
      month: 4, day: 14, startHour: 8
    },
    cold: {
      id: "cold",
      label: "冷空气南下",
      blurb: "冷空气在这里只是一股偏北风，从很北的地方开始，把暖湿气流往南抬。雨在两股风相遇的前缘，不在风的模板上。",
      duration: 72,
      moisture: 66, evap: 40,
      warm: 46, warmDir: 18, cold: 94, coldReach: 46.5,
      west: 32, trough: 12, troughLon: 108,
      high: 26, highWest: 128, highLat: 18,
      topo: 62,
      month: 4, day: 6, startHour: 8
    },
    monsoon: {
      id: "monsoon",
      label: "华南暖湿",
      blurb: "南海蒸发和西南风从中南半岛一带带来的水汽，碰上南岭、武夷和云贵的迎风坡。没有冷空气硬推时，雨主要在地形和暖湿气流里。",
      duration: 72,
      moisture: 86, evap: 90,
      warm: 88, warmDir: 12, cold: 6, coldReach: 40,
      west: 18, trough: 6, troughLon: 102,
      high: 36, highWest: 124, highLat: 17.5,
      topo: 78,
      month: 6, day: 6, startHour: 14
    },
    line: {
      id: "line",
      label: "强辐合",
      blurb: "盛夏暖湿气流碰上一条较窄的偏北风前缘。下层暖、上层相对冷时，辐合线可以收成一条窄的对流带；对不上就只是普通的风场交汇。",
      duration: 48,
      moisture: 92, evap: 84,
      warm: 80, warmDir: 14, cold: 76, coldReach: 28.5,
      west: 16, trough: 8, troughLon: 112,
      high: 22, highWest: 128, highLat: 19,
      topo: 36,
      month: 7, day: 22, startHour: 15
    }
  };

  const CONTROLS = [
    {
      id: "moist",
      title: "水汽与蒸发",
      hint: "水汽是空气里已经有的。蒸发在暖海上把水汽补进来，西南风再把它送上岸。雨一下，水汽就被消耗。",
      items: [
        { key: "moisture", label: "水汽", min: 0, max: 100, step: 1, unit: "" },
        { key: "evap", label: "海面蒸发", min: 0, max: 100, step: 1, unit: "" }
      ]
    },
    {
      id: "wind",
      title: "暖湿风与冷风",
      hint: "这是两股风，不是两个雨带开关。0 是西南风，100 是东南风。冷风是偏北风，南界越北，它从越北的地方开始南推。",
      items: [
        { key: "warm", label: "暖湿风", min: 0, max: 100, step: 1, unit: "" },
        { key: "warmDir", label: "暖湿风向", min: 0, max: 100, step: 1, unit: "0西南—100东南" },
        { key: "cold", label: "冷风", min: 0, max: 100, step: 1, unit: "" },
        { key: "coldReach", label: "冷风南界", min: 22, max: 50, step: 0.5, unit: "°N" }
      ]
    },
    {
      id: "west",
      title: "西风与南支弯曲",
      hint: "弯曲是西风气流向南凹进去的形状。没有弯曲就没有南支槽。雨只在槽前气流辐合并且有水汽时出现。",
      items: [
        { key: "west", label: "西风", min: 0, max: 100, step: 1, unit: "" },
        { key: "trough", label: "向南弯曲", min: 0, max: 100, step: 1, unit: "" },
        { key: "troughLon", label: "弯曲经度", min: 92, max: 118, step: 0.5, unit: "°E" }
      ]
    },
    {
      id: "high",
      title: "副高环流",
      hint: "一圈顺时针的风。高压内部气流散开，雨很难留下来；水汽和抬升留在它的北侧和西侧。",
      items: [
        { key: "high", label: "强度", min: 0, max: 100, step: 1, unit: "" },
        { key: "highWest", label: "西缘", min: 100, max: 132, step: 0.5, unit: "°E" },
        { key: "highLat", label: "脊线", min: 15, max: 32, step: 0.5, unit: "°N" }
      ]
    },
    {
      id: "ground",
      title: "地形抬升",
      hint: "低层风朝山上吹才会抬升。南岭、武夷、台湾山脉、云贵、太行、燕山、黄土高原、阴山、大兴安岭都在里面。",
      items: [
        { key: "topo", label: "抬升幅度", min: 0, max: 100, step: 1, unit: "" }
      ]
    },
    {
      id: "clock",
      title: "月份与时刻",
      hint: "月份决定各地的气候温度：夏天海更暖、蒸发更强，冬天北方近地面可以低于 0°C。时刻决定午后对流。",
      items: [
        { key: "month", label: "月份", min: 1, max: 12, step: 1, unit: "月" },
        { key: "day", label: "日期", min: 1, max: 28, step: 1, unit: "日" },
        { key: "startHour", label: "小时", min: 0, max: 23, step: 1, unit: "时" }
      ]
    }
  ];

  function physicsOf(preset) {
    const out = {};
    PARAM_KEYS.forEach(function (k) { out[k] = preset[k] != null ? preset[k] : 0; });
    return out;
  }
  const DEFAULT_PARAMS = physicsOf(PRESETS.meiyu);

  function normalize(params) {
    const p = Object.assign({}, DEFAULT_PARAMS, params || {});
    CONTROLS.forEach(function (group) {
      group.items.forEach(function (item) {
        const n = Number(p[item.key]);
        p[item.key] = clamp(Number.isFinite(n) ? n : DEFAULT_PARAMS[item.key], item.min, item.max);
      });
    });
    p._n = 1;
    return p;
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
      troughLon: span(1.1),
      cold: span(0.85),
      high: span(0.35),
      noise: 20 + ((rnd() * 4000) | 0),
      amp: 0.78 + rnd() * 0.44,
      moist: 0.82 + rnd() * 0.36
    };
  }

  function evolution(p, t, j) {
    const day = Math.max(0, t) / 24;
    const surge = smoothstep(0, 52, t);
    const push = (p.cold / 100) * Math.max(5, p.coldReach - 22);
    return {
      t: t,
      troughLon: p.troughLon + j.troughLon + (1.8 + (p.west / 100) * 5.2) * day,
      coldEdge: Math.max(20.4, p.coldReach + j.cold - push * surge),
      highWest: p.highWest + j.high + Math.sin(t / 18) * (0.6 + p.high / 180),
      highLat: p.highLat + Math.sin(t / 22 + 0.4) * 0.35
    };
  }

  function windParts(lon, lat, p, evol) {
    const wk = p.warm / 100;
    const dir = p.warmDir / 100;
    const southBand = smoothstep(17, 21, lat) * smoothstep(38, 30, lat);
    const uWarm = 0.78 * (1 - 2 * dir);
    const vWarm = 0.62 + 0.2 * (1 - dir);
    let u = uWarm * wk * 13 * southBand;
    let v = vWarm * wk * 11 * southBand;

    const westK = p.west / 100;
    const branch = Math.exp(-0.5 * Math.pow((lat - 27.2) / 5.5, 2));
    const mid = Math.exp(-0.5 * Math.pow((lat - 40) / 8, 2));
    u += westK * (7.5 * branch + 9 * mid);

    const dip = (p.trough / 100) * Math.max(0.25, westK);
    const dx = lon - evol.troughLon;
    const latEnv = Math.exp(-0.5 * Math.pow((lat - 27) / 6.5, 2));
    const along = Math.exp(-0.5 * Math.pow(dx / 4.2, 2));
    v += dip * 16 * Math.tanh(dx / 1.8) * latEnv;
    u -= dip * 7 * smoothstep(-0.4, 3.2, dx) * along * latEnv;
    const cyc = dip * 5.5 * along * latEnv;
    u += (lat - 27) / 6.5 * cyc;
    v += -dx / 4.2 * cyc;

    const width = 2.6 - 1.7 * (p.cold / 100);
    const coldK = (p.cold / 100) * smoothstep(evol.coldEdge - width, evol.coldEdge + width * 0.45, lat);
    u += -5.5 * coldK;
    v += -12.5 * coldK;

    const semiLon = 7.2 + (p.high / 100) * 2.4;
    const semiLat = 3.3 + (p.high / 100) * 1.15;
    const cx = evol.highWest + semiLon * 0.82;
    const cy = evol.highLat;
    const nx = (lon - cx) / semiLon;
    const ny = (lat - cy) / semiLat;
    const r = Math.hypot(nx, ny);
    const ring = Math.exp(-Math.pow((r - 0.78) / 0.42, 2));
    const hs = (p.high / 100) * 10.5 * Math.max(ring, r < 0.45 ? 0.28 : 0);
    u += ny * hs;
    v += -nx * hs * 0.85;
    const out = (p.high / 100) * 4.2 * Math.exp(-r * r / 0.32);
    u += nx * out;
    v += ny * out;

    const phi = (0.05 + 0.18 * smoothstep(18, 50, lat));
    const ca = Math.cos(phi);
    const sa = Math.sin(phi);
    const u2 = u * ca + v * sa;
    const v2 = -u * sa + v * ca;
    return {
      u: u2,
      v: v2,
      speed: Math.hypot(u2, v2),
      coldK: coldK,
      highR: r,
      highCx: cx,
      highCy: cy,
      semiLon: semiLon,
      semiLat: semiLat
    };
  }

  function coldExposure(lat, p, evol, coldK) {
    if (p.cold < 4) return 0;
    const depth = smoothstep(evol.coldEdge + 0.4, evol.coldEdge + 3.5, lat);
    return clamp(coldK * 0.65 + depth * (p.cold / 100) * 0.55, 0, 1);
  }

  function temperatures(lon, lat, p, evol, w) {
    const sea = isSea(lon, lat);
    const expo = coldExposure(lat, p, evol, w.coldK);
    const winter = p.month <= 3 || p.month >= 11;
    const Ts = climTemp(lat, p.month, sea) - expo * (winter ? 9 : 5.5);
    const northerly = smoothstep(1, 8, -w.v);
    const Tu = tAloft(lat, p.month) - northerly * (p.cold / 100) * 5;
    const nearEdge = expo * smoothstep(4.2, 0.3, lat - evol.coldEdge);
    const Tmid = Ts * 0.2 + Tu * 0.35 + 4 + nearEdge * (p.warm / 100) * (winter ? 14 : 2);
    const heat = smoothstep(13, 26, Ts);
    const lapse = smoothstep(15, 27, Ts - Tu);
    const unstable = heat * lapse;
    return { Ts: Ts, Tu: Tu, Tmid: Tmid, unstable: unstable, sea: sea };
  }

  function orographic(lon, lat, w, topoAmp) {
    if (topoAmp < 0.02) return 0;
    let lift = 0;
    for (let i = 0; i < TOPO.length; i++) {
      const z = TOPO[i];
      const dx = (lon - z.lon) / z.sx;
      const dy = (lat - z.lat) / z.sy;
      if (dx * dx + dy * dy > 8) continue;
      const g = Math.exp(-0.5 * (dx * dx + dy * dy));
      if (z.side === "east") {
        const on = smoothstep(-0.2, 0.9, (lon - z.lon) / z.sx);
        lift += g * z.peak * on * Math.max(0, -w.u) * 0.22;
      } else if (z.side === "south") {
        const on = smoothstep(-0.2, 0.9, (z.lat - lat) / z.sy);
        lift += g * z.peak * on * Math.max(0, -w.v) * 0.22;
      } else {
        const hx = g * (-(lon - z.lon) / (z.sx * z.sx));
        const hy = g * (-(lat - z.lat) / (z.sy * z.sy));
        const up = Math.max(0, -(w.u * hx + w.v * hy));
        lift += up * z.peak * 0.16;
      }
    }
    return lift * topoAmp;
  }

  function idx(ix, iy) { return iy * NI + ix; }
  function lonOf(ix) { return LON0 + ix * DLON; }
  function latOf(iy) { return LAT0 + iy * DLAT; }

  function sampleGrid(grid, lon, lat) {
    const x = (lon - LON0) / DLON;
    const y = (lat - LAT0) / DLAT;
    if (x < 0 || y < 0 || x > NI - 1 || y > NJ - 1) return 0;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(NI - 1, x0 + 1);
    const y1 = Math.min(NJ - 1, y0 + 1);
    const tx = x - x0;
    const ty = y - y0;
    return grid[idx(x0, y0)] * (1 - tx) * (1 - ty) +
      grid[idx(x1, y0)] * tx * (1 - ty) +
      grid[idx(x0, y1)] * (1 - tx) * ty +
      grid[idx(x1, y1)] * tx * ty;
  }

  function boundaryQ(lon, lat, p, w) {
    const inland = (p.moisture / 100) * 0.28;
    const fromSW = ((lon < 100 && w.u > 0.4) || (lat < 19.5 && w.v > 0.4))
      ? (p.moisture / 100) * (0.25 + 0.62 * p.warm / 100)
      : 0;
    return Math.max(inland * 0.4, fromSW);
  }

  function buildGrids(p, j, evol, prevQ) {
    const U = new Float32Array(NI * NJ);
    const V = new Float32Array(NI * NJ);
    const cold = new Float32Array(NI * NJ);
    for (let iy = 0; iy < NJ; iy++) {
      const lat = latOf(iy);
      for (let ix = 0; ix < NI; ix++) {
        const w = windParts(lonOf(ix), lat, p, evol);
        const k = idx(ix, iy);
        U[k] = w.u;
        V[k] = w.v;
        cold[k] = w.coldK;
      }
    }
    const conv = new Float32Array(NI * NJ);
    const q = new Float32Array(NI * NJ);
    let sumQ = 0;
    for (let iy = 0; iy < NJ; iy++) {
      const lat = latOf(iy);
      const cos = Math.cos(lat * Math.PI / 180) || 0.7;
      for (let ix = 0; ix < NI; ix++) {
        const lon = lonOf(ix);
        const k = idx(ix, iy);
        const iE = Math.min(NI - 1, ix + 1);
        const iW = Math.max(0, ix - 1);
        const jN = Math.min(NJ - 1, iy + 1);
        const jS = Math.max(0, iy - 1);
        const du = (U[idx(iE, iy)] - U[idx(iW, iy)]) / ((iE - iW) * DLON * 111000 * cos);
        const dv = (V[idx(ix, jN)] - V[idx(ix, jS)]) / ((jN - jS) * DLAT * 111000);
        conv[k] = -(du + dv) * 1e5;
        let qq;
        if (!prevQ) {
          const south = 1 - smoothstep(28, 42, lat);
          qq = (p.moisture / 100) * (0.62 + 0.34 * south);
          if (isSea(lon, lat)) qq += (p.moisture / 100) * 0.18 * smoothstep(8, 26, climTemp(lat, p.month, true));
          if (lon < 102 || lat < 20.5) qq = Math.max(qq, (p.moisture / 100) * (0.42 + 0.48 * p.warm / 100));
          qq *= j.moist * (0.9 + 0.2 * hash(ix, iy, j.noise));
        } else {
          const u = U[k];
          const v = V[k];
          const dlon = u * 3.6 / (111 * cos);
          const dlat = v * 3.6 / 111;
          qq = sampleGrid(prevQ, lon - dlon, lat - dlat);
          const inflow = boundaryQ(lon, lat, p, { u: u, v: v });
          if ((ix < 2 && u > 0) || (iy < 2 && v > 0)) qq = Math.max(qq, inflow);
          if (isSea(lon, lat)) {
            const sst = climTemp(lat, p.month, true);
            const room = Math.max(0, 1.08 - qq);
            qq += (p.evap / 100) * smoothstep(5, 27, sst) * room * 0.05;
          }
        }
        q[k] = clamp(qq, 0, 1.2);
        sumQ += q[k];
      }
    }
    if (prevQ) {
      for (let k = 0; k < q.length; k++) {
        const lift = Math.max(0, conv[k]);
        q[k] = Math.max(0, q[k] - lift * q[k] * 0.01);
      }
    }
    let mean = 0;
    for (let k = 0; k < q.length; k++) mean += q[k];
    return { q: q, conv: conv, U: U, V: V, cold: cold, meanQ: mean / q.length, sumHold: sumQ };
  }

  const cache = { key: "", states: [], p: null, j: null };

  function paramKey(p, seed) {
    let s = String(seed || 1);
    for (let i = 0; i < PARAM_KEYS.length; i++) s += "|" + p[PARAM_KEYS[i]];
    return s;
  }

  function ensure(p, j, hour) {
    const key = paramKey(p, j.seed);
    if (cache.key !== key) {
      cache.key = key;
      cache.p = p;
      cache.j = j;
      cache.states = [];
    }
    while (cache.states.length <= hour) {
      const n = cache.states.length;
      const evol = evolution(p, n, j);
      const prev = n === 0 ? null : cache.states[n - 1].q;
      const grids = buildGrids(p, j, evol, prev);
      grids.evol = evol;
      grids.t = n;
      cache.states.push(grids);
    }
    return cache.states[hour];
  }

  function mixGrid(a, b, f) {
    const g = new Float32Array(a.length);
    const o = 1 - f;
    for (let i = 0; i < a.length; i++) g[i] = a[i] * o + b[i] * f;
    return g;
  }

  function fieldAt(p, t, seed) {
    const j = realization(seed == null ? 1 : seed);
    const tt = Math.max(0, t || 0);
    const h = Math.floor(tt);
    const f = tt - h;
    const a = ensure(p, j, h);
    const evol = evolution(p, tt, j);
    let q = a.q;
    let conv = a.conv;
    let meanQ = a.meanQ;
    if (f > 0.02) {
      const b = ensure(p, j, h + 1);
      q = mixGrid(a.q, b.q, f);
      conv = mixGrid(a.conv, b.conv, f);
      meanQ = a.meanQ * (1 - f) + b.meanQ * f;
    }
    const q0 = cache.states[0].meanQ || 0.3;
    return {
      t: tt,
      hour: ((p.startHour + tt) % 24 + 24) % 24,
      j: j,
      q: q,
      conv: conv,
      evol: evol,
      meanQ: meanQ,
      life: clamp(meanQ / Math.max(0.15, q0), 0, 1.3),
      troughLon: evol.troughLon,
      coldEdge: evol.coldEdge,
      sthWest: evol.highWest,
      sthLat: evol.highLat
    };
  }

  function afternoon(hour) {
    const x = hour - 16;
    return Math.exp(-(x * x) / (2 * 3.1 * 3.1));
  }

  function compress(total) {
    if (total <= 55) return total;
    return 55 + 80 * (1 - Math.exp(-(total - 55) / 48));
  }

  function ptypeOf(temp, month) {
    if (temp.Ts >= 0) return "rain";
    if (month >= 5 && month <= 9) return "snow";
    if (temp.Tmid > 0.6 && temp.Ts < -0.2) return "freezing";
    return "snow";
  }

  function highInner(w, p) {
    if (p.high < 8 || !w) return 0;
    return smoothstep(1.05, 0.45, w.highR) * (p.high / 100);
  }

  function envelope(lon, lat, p, field, w) {
    const q = sampleGrid(field.q, lon, lat);
    const conv = sampleGrid(field.conv, lon, lat);
    const oro = orographic(lon, lat, w, p.topo / 100);
    const temp = temperatures(lon, lat, p, field.evol, w);
    const day = afternoon(field.hour);
    const qPow = Math.pow(clamp(q, 0, 1.2), 1.05);
    const syn = qPow * Math.max(0, conv) * 8.4;
    const hill = qPow * oro * 3.4;
    const buoy = temp.unstable * (0.28 + 0.72 * day) * qPow * (2.2 + Math.max(0, conv) * 3.6 + oro);
    const dryHigh = highInner(w, p);
    const kill = Math.min(0.92, dryHigh);
    return {
      q: q,
      conv: conv,
      oro: oro,
      temp: temp,
      syn: syn * (1 - kill),
      hill: hill * (1 - 0.55 * kill),
      buoy: buoy * (1 - 0.96 * kill),
      suppress: dryHigh
    };
  }

  const ZERO_WIND = { u: 0, v: 0, speed: 0 };
  const GRID_OUT = { total: 0, dominant: "none", suppress: 0, flux: 0, windU: 0, windV: 0, windS: 0 };

  function rain(lon, lat, params, field, opts) {
    const p = params && params._n ? params : normalize(params);
    if (!field || !field.q) field = fieldAt(p, 0, 1);
    if (lat < 16.2 || lat > 54.2 || lon < 96 || lon > 128) {
      if (opts && opts.out) {
        opts.out.total = 0;
        opts.out.dominant = "none";
        opts.out.suppress = 0;
        opts.out.flux = 0;
        opts.out.windU = 0;
        opts.out.windV = 0;
        opts.out.windS = 0;
        return opts.out;
      }
      return { total: 0, parts: { synoptic: 0, oro: 0, convect: 0 }, dominant: "none", suppress: 0, flux: 0, wind: ZERO_WIND, ptype: "rain" };
    }
    const w = windParts(lon, lat, p, field.evol);
    const env = envelope(lon, lat, p, field, w);
    const echo = radarEcho(lon, lat, field.t, field.j.noise, clamp(1 - field.life, 0, 1) * 0.8);
    const tex = 0.62 + 0.42 * clamp(echo, 0, 1.45);
    let syn = env.syn * tex * field.j.amp;
    let hill = env.hill * tex * field.j.amp;
    let buoy = env.buoy * (0.45 + 0.7 * clamp(echo, 0, 1.3)) * field.j.amp;
    const juicy = smoothstep(0.68, 0.96, env.q);
    const stacked = smoothstep(8, 20, env.syn + env.hill + env.buoy);
    const bright = smoothstep(1.02, 1.45, echo);
    if (env.q > 0.82 && env.temp.unstable > 0.5 && bright > 0.55 && (env.syn + env.buoy) > 12) {
      buoy += bright * juicy * env.temp.unstable * (80 + 140 * bright) * Math.max(0.55, field.life);
    }
    let sum = Math.max(0, syn + hill + buoy);
    const total = compress(sum);
    if (sum > 0) {
      const sc = total / sum;
      syn *= sc;
      hill *= sc;
      buoy *= sc;
    }
    const parts = { synoptic: syn, oro: hill, convect: buoy };
    let dominant = "none";
    let best = 0.2;
    if (syn > best) { best = syn; dominant = "synoptic"; }
    if (hill > best) { best = hill; dominant = "oro"; }
    if (buoy > best) { best = buoy; dominant = "convect"; }
    const ptype = total < 0.15 ? "rain" : ptypeOf(env.temp, p.month);
    const wind = (opts && opts.wind === false) ? ZERO_WIND : { u: w.u, v: w.v, speed: w.speed };
    if (opts && opts.out) {
      const o = opts.out;
      o.total = total;
      o.dominant = dominant;
      o.suppress = env.suppress;
      o.flux = env.q;
      o.windU = wind.u;
      o.windV = wind.v;
      o.windS = wind.speed;
      return o;
    }
    return { total: total, parts: parts, dominant: dominant, suppress: env.suppress, flux: env.q, wind: wind, ptype: ptype, temp: env.temp };
  }

  function windAt(lon, lat, params, field) {
    const p = params && params._n ? params : normalize(params);
    const evol = field && field.evol ? field.evol : evolution(p, field && field.t || 0, realization(1));
    const w = windParts(lon, lat, p, evol);
    return { u: w.u, v: w.v, speed: w.speed };
  }

  function lineBySamples(xs, ys) {
    const pts = [];
    for (let i = 0; i < xs.length; i++) {
      if (ys[i] == null) continue;
      pts.push([xs[i], ys[i]]);
    }
    return pts;
  }

  function geometry(params, field) {
    const p = params && params._n ? params : normalize(params);
    if (!field || !field.conv) field = fieldAt(p, 0, 1);
    const evol = field.evol;
    const cold = [];
    const squall = [];
    const gust = [];
    let sharp = 0;
    let broad = 0;
    let samples = 0;
    if (p.cold > 22) {
      for (let lon = 100; lon <= 124; lon += 0.7) {
        let best = 0;
        let blat = null;
        let side = 0;
        for (let lat = evol.coldEdge - 2.2; lat <= evol.coldEdge + 2.4; lat += 0.35) {
          const c = sampleGrid(field.conv, lon, lat);
          if (c > best) {
            best = c;
            blat = lat;
            side = sampleGrid(field.conv, lon, lat - 1.1);
          }
        }
        if (best > 0.28 && blat != null) {
          cold.push([lon, blat]);
          samples++;
          if (best > 0.7 && best > side * 1.7) {
            sharp++;
            squall.push([lon, blat]);
            gust.push([lon, blat - 0.38]);
          } else broad++;
        }
      }
    }
    const squallOn = p.month >= 5 && sharp >= 8 && sharp > broad && p.moisture > 55 && p.cold > 45;
    const meiyuOn = !squallOn && samples > 8 && p.warm > 28 && p.cold > 16 && p.cold < 68 && evol.coldEdge > 25 && evol.coldEdge < 35;
    const frontOn = cold.length > 8 && !meiyuOn && !squallOn;
    const trough = [];
    const troughOn = p.trough > 12 && p.west > 12;
    if (troughOn) {
      for (let lat = 22; lat <= 33.5; lat += 0.45) {
        const bow = -1.1 * (1 - Math.pow((lat - 27) / 6, 2));
        trough.push([evol.troughLon + bow * (p.trough / 100), lat]);
      }
    }
    let jet = [];
    if (p.warm > 22) {
      let lon = 105;
      let lat = 21.5;
      const pts = [];
      for (let i = 0; i < 9; i++) {
        const w = windParts(lon, lat, p, evol);
        if (w.speed < 5) break;
        pts.push([lon, lat]);
        lon += w.u * 0.11;
        lat += w.v * 0.07;
        if (lon > 124 || lat > 36 || lat < 18) break;
      }
      if (pts.length > 3) jet = pts;
    }
    const highOn = p.high > 10;
    const wC = windParts(evol.highWest, evol.highLat, p, evol);
    const sth588 = [];
    if (highOn) {
      const cx = wC.highCx;
      const cy = wC.highCy;
      for (let i = 0; i <= 72; i++) {
        const th = (i / 72) * Math.PI * 2;
        sth588.push([cx + wC.semiLon * Math.cos(th), cy + wC.semiLat * Math.sin(th)]);
      }
    }
    field.troughOn = troughOn;
    field.frontOn = frontOn;
    field.meiyuOn = meiyuOn;
    field.squallOn = squallOn;
    field.highOn = highOn;
    field.meiyuLat = evol.coldEdge;
    return {
      cold: frontOn ? cold : [],
      meiyu: meiyuOn ? cold.slice() : [],
      squall: squallOn ? squall : [],
      gust: squallOn ? gust : [],
      trough: trough,
      troughContours: [],
      shear: [],
      sth588: sth588,
      sth592: [],
      sthCenter: highOn ? [wC.highCx, wC.highCy] : null,
      sthWest: highOn ? [evol.highWest, evol.highLat] : null,
      jet: jet,
      ncJet: [],
      ncBand: [],
      vortices: [],
      mongo: null,
      coldVortex: null,
      qinhuai: QINHUAI,
      topo: TOPO.map(function (z) { return { name: z.name, lon: z.lon, lat: z.lat, rx: z.sx * 0.72, ry: z.sy * 0.72 }; })
    };
  }

  function seasonName(month) {
    if (month <= 2 || month === 12) return "隆冬";
    if (month <= 4) return "春季";
    if (month === 5) return "华南前汛期";
    if (month <= 7) return "梅雨到盛夏";
    if (month === 8) return "盛夏";
    if (month <= 10) return "秋季";
    return "初冬";
  }

  function dominantLabel(key) {
    if (key === "synoptic") return "气流辐合";
    if (key === "oro") return "地形抬升";
    if (key === "convect") return "对流";
    return "没有明显的抬升";
  }

  function category(mm) {
    if (mm < 0.1) return "无降水";
    if (mm < 1) return "小雨";
    if (mm < 2.5) return "小到中雨";
    if (mm < 8) return "中雨";
    if (mm < 16) return "大雨";
    if (mm < 30) return "暴雨";
    if (mm < 50) return "大暴雨";
    if (mm < 100) return "特大暴雨";
    return "极端短时强降水";
  }

  function typeLabel(ptype) {
    if (ptype === "freezing") return "冻雨";
    if (ptype === "snow") return "雪";
    return "雨";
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
    return dirs[Math.round(met / 45) % 8] + "风 " + spd.toFixed(0) + " m/s";
  }

  function prepare(params, tHours, seed) {
    const p = params && params._n ? params : normalize(params);
    return fieldAt(p, tHours || 0, seed);
  }

  function series(params, lon, lat, duration, step, seed) {
    const dt = step || 1;
    const out = [];
    const end = Math.max(0, duration || 0);
    const p = normalize(params);
    for (let t = 0; t <= end + 1e-6; t += dt) {
      const field = prepare(p, t, seed);
      const r = rain(lon, lat, p, field, { wind: false });
      out.push({ t: Math.round(t * 10) / 10, mm: r.total, dominant: r.dominant, ptype: r.ptype });
    }
    return out;
  }

  function summarize(params, field, points) {
    const p = params && params._n ? params : normalize(params);
    geometry(p, field);
    let sum = 0;
    let n = 0;
    let frz = 0;
    let snow = 0;
    const max = { mm: -1, name: "—", lon: 0, lat: 0 };
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      const r = rain(pt.lon, pt.lat, p, field, { wind: false });
      n++;
      sum += r.total;
      if (r.ptype === "freezing" && r.total >= 0.3) frz++;
      if (r.ptype === "snow" && r.total >= 0.3) snow++;
      if (r.total > max.mm) max.mm = r.total, max.name = pt.name || "该点", max.lon = pt.lon, max.lat = pt.lat;
    }
    const mean = n ? sum / n : 0;
    let headline;
    if (field.life < 0.45 && field.t > 8) {
      headline = "水汽被雨水消耗掉一截，雨势转弱，不会一直下到结束。";
    } else if (field.squallOn) {
      headline = "偏北风和暖湿风挤成一条窄的辐合带，下层又比上层暖，所以收成一条对流线。";
    } else if (field.meiyuOn) {
      headline = "暖湿风和冷风在 " + field.coldEdge.toFixed(0) + "°N 附近相遇，雨带停在交汇的地方。";
    } else if (field.troughOn && p.trough > 40) {
      headline = "南支西风向南弯曲，槽线大约在 " + field.troughLon.toFixed(1) + "°E。有水汽时，雨在槽前，不在一条画好的线上。";
    } else if (field.frontOn && p.cold > 55) {
      headline = "偏北风的前缘大约在 " + field.coldEdge.toFixed(1) + "°N，暖空气被抬起来的地方才有雨。";
    } else if (p.warm > 50 && p.topo > 40) {
      headline = "暖湿风把海上的水汽送上来，迎风的山地把气流抬升。";
    } else if (mean < 0.4) {
      headline = "水汽或抬升不够，大部分地方几乎没有雨。";
    } else {
      headline = "雨跟着风、水汽和抬升走，没有单独放上去的雨带。";
    }
    if (frz > 0) headline += " 其中有地方是冻雨：近地面低于 0°C，中层仍偏暖。";
    else if (snow > 0) headline += " 冷的地方下落的是雪。";
    const detail = "抽样城市平均 " + mean.toFixed(1) + " 毫米/小时，最大在" + max.name + "，约 " + Math.max(0, max.mm).toFixed(1) + " 毫米/小时。";
    return { headline: headline, detail: detail, mean: mean, max: max, frontLat: field.coldEdge, troughLon: field.troughLon, sthWest: field.sthWest, sthLat: field.sthLat, meiyuLat: field.coldEdge };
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
    typeLabel: typeLabel,
    windText: windText,
    series: series,
    geometry: geometry,
    summarize: summarize,
    clockLabel: clockLabel,
    seasonName: seasonName,
    dominantLabel: dominantLabel,
    physicsOf: physicsOf,
    isSea: isSea,
    climTemp: climTemp
  };
});
