/* Two-layer evolution on the lon/lat grid.
   Wind, thickness and moisture at the next step come from the previous step.
   Monthly temperature is only a heating target and a rain-type rule.
   No typhoon. Rates are millimeters per hour.
*/
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RainModel = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const PART_LABELS = [
    ["synoptic", "风场抬升"],
    ["oro", "山地抬升"],
    ["convect", "近地面偏暖"]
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
    { name: "台湾山脉", lon: 121.0, lat: 23.7, sx: 0.42, sy: 1.2, peak: 12 },
    { name: "云贵东坡", lon: 106.6, lat: 26.7, sx: 1.55, sy: 1.55, peak: 8 },
    { name: "雪峰山", lon: 110.6, lat: 27.5, sx: 0.7, sy: 1.25, peak: 6 },
    { name: "雅安", lon: 103.05, lat: 29.95, sx: 0.55, sy: 0.72, peak: 14 },
    { name: "巫山", lon: 109.6, lat: 30.85, sx: 0.95, sy: 0.62, peak: 7 },
    { name: "大巴山", lon: 107.4, lat: 32.15, sx: 1.7, sy: 0.42, peak: 5 },
    { name: "大别山", lon: 115.9, lat: 31.25, sx: 1.05, sy: 0.5, peak: 5 },
    { name: "五指山", lon: 109.55, lat: 18.95, sx: 0.38, sy: 0.32, peak: 4 },
    { name: "哀牢山", lon: 102.0, lat: 23.9, sx: 0.85, sy: 1.15, peak: 6 },
    { name: "太行山", lon: 113.7, lat: 38.0, sx: 0.55, sy: 2.5, peak: 12 },
    { name: "燕山", lon: 117.4, lat: 40.55, sx: 1.7, sy: 0.42, peak: 8 },
    { name: "黄土高原", lon: 111.4, lat: 37.1, sx: 1.7, sy: 1.25, peak: 6 },
    { name: "阴山", lon: 110.2, lat: 41.25, sx: 2.4, sy: 0.38, peak: 7 },
    { name: "大兴安岭", lon: 121.8, lat: 48.6, sx: 0.7, sy: 2.6, peak: 6 }
  ];

  const QINHUAI = [
    [104.6, 33.55], [107.2, 33.25], [110.4, 32.95], [113.6, 32.55],
    [116.8, 32.85], [119.6, 32.55], [121.6, 32.15]
  ];

  const LON0 = 86;
  const LAT0 = 16;
  const DLON = 1.05;
  const DLAT = 1.2;
  const NI = 52;
  const NJ = 32;
  const N = NI * NJ;
  const DX = DLON * 111000 * Math.cos(32 * Math.PI / 180);
  const DY = DLAT * 111000;
  const DX2 = DX * DX;
  const DY2 = DY * DY;
  const INV_SUM = 2 / DX2 + 2 / DY2;
  const F0 = 8.2e-5;
  const BETA = 1.8e-11;
  const LD = 500000;
  const LAM = 1 / (LD * LD);
  const MU = 2 * LAM;
  const INV_H = 1 / (INV_SUM + MU);
  const INV_P = 1 / INV_SUM;
  const DT = 1800;
  const SUBS = 12;
  const R_EK = 1 / (22 * 86400);
  const R_UP = 1 / (40 * 86400);
  const NU = 1.1e5;
  const TAU = 14 * 86400;
  const U_BAR = 9;
  const STEP_H = 6;
  const SEASON_HOURS = 122 * 24;
  const SOR_N = 30;
  const SOR_W = 1.62;
  const PVA_REF = 8e-10;
  const SYN_K = 28;
  const ORO_K = 6;

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function idx(i, j) { return j * NI + i; }
  function lonOf(i) { return LON0 + i * DLON; }
  function latOf(j) { return LAT0 + j * DLAT; }

  function isSea(lon, lat) {
    if (lat > 18.1 && lat < 20.3 && lon > 108.6 && lon < 111.3) return false;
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

  function dateOf(tHours) {
    let day = Math.floor(Math.max(0, tHours) / 24);
    let hour = Math.floor(Math.max(0, tHours) % 24);
    const lens = [30, 31, 31, 30];
    let month = 9;
    let dom = 30;
    for (let i = 0; i < 4; i++) {
      if (day < lens[i]) {
        month = 6 + i;
        dom = day + 1;
        break;
      }
      day -= lens[i];
    }
    if (day >= 0 && month === 9 && dom === 30 && tHours >= SEASON_HOURS) {
      month = 9;
      dom = 30;
      hour = 24;
    }
    return { month: month, day: dom, hour: hour };
  }

  function pile(x) {
    const a = Math.max(0, x);
    return a / (0.8 + 0.42 * a);
  }

  function compress(total) {
    if (total <= 55) return total;
    return 55 + 80 * (1 - Math.exp(-(total - 55) / 48));
  }

  const land = new Float32Array(N);
  const topoH = new Float32Array(N);
  const gradX = new Float32Array(N);
  const gradY = new Float32Array(N);
  const sea = new Uint8Array(N);
  (function buildGeo() {
    for (let j = 0; j < NJ; j++) {
      const lat = latOf(j);
      for (let i = 0; i < NI; i++) {
        const lon = lonOf(i);
        const k = idx(i, j);
        sea[k] = isSea(lon, lat) ? 1 : 0;
        land[k] = sea[k] ? 0 : 1;
        let h = 0;
        let hx = 0;
        let hy = 0;
        for (let t = 0; t < TOPO.length; t++) {
          const z = TOPO[t];
          const dx = (lon - z.lon) / z.sx;
          const dy = (lat - z.lat) / z.sy;
          const g = Math.exp(-0.5 * (dx * dx + dy * dy));
          const amp = z.peak / 14;
          h += amp * g;
          hx += amp * g * (-(lon - z.lon) / (z.sx * z.sx));
          hy += amp * g * (-(lat - z.lat) / (z.sy * z.sy));
        }
        topoH[k] = h;
        gradX[k] = hx / (111000 * Math.cos(lat * Math.PI / 180));
        gradY[k] = hy / 111000;
      }
    }
    const tmp = new Float32Array(N);
    for (let pass = 0; pass < 3; pass++) {
      for (let j = 1; j < NJ - 1; j++) {
        for (let i = 1; i < NI - 1; i++) {
          const k = idx(i, j);
          tmp[k] = (land[k] * 4 + land[k - 1] + land[k + 1] + land[k - NI] + land[k + NI]) / 8;
        }
      }
      for (let k = 0; k < N; k++) land[k] = tmp[k] || land[k];
    }
  })();

  function lap(arr, i, j) {
    const k = idx(i, j);
    const c = arr[k];
    return (arr[k + 1] + arr[k - 1] - 2 * c) / DX2 + (arr[k + NI] + arr[k - NI] - 2 * c) / DY2;
  }

  function jacob(psi, qq, i, j) {
    const k = idx(i, j);
    const pE = psi[k + 1], pW = psi[k - 1], pN = psi[k + NI], pS = psi[k - NI];
    const qE = qq[k + 1], qW = qq[k - 1], qN = qq[k + NI], qS = qq[k - NI];
    const pNE = psi[k + NI + 1], pNW = psi[k + NI - 1], pSE = psi[k - NI + 1], pSW = psi[k - NI - 1];
    const qNE = qq[k + NI + 1], qNW = qq[k + NI - 1], qSE = qq[k - NI + 1], qSW = qq[k - NI - 1];
    const j1 = (pE - pW) * (qN - qS) - (pN - pS) * (qE - qW);
    const j2 = pE * (qNE - qSE) - pW * (qNW - qSW) - pN * (qNE - qNW) + pS * (qSE - qSW);
    const j3 = qN * (pNE - pNW) - qS * (pSE - pSW) - qE * (pNE - pSE) + qW * (pNW - pSW);
    return (j1 + j2 + j3) / (12 * DX * DY);
  }

  function zonalMean(arr, out) {
    for (let j = 0; j < NJ; j++) {
      let s = 0;
      let n = 0;
      for (let i = 1; i < NI - 1; i++) { s += arr[idx(i, j)]; n++; }
      out[j] = s / n;
    }
  }

  function thermalWind(lat, month) {
    const dlat = 1.2;
    const south = climTemp(lat - dlat * 0.5, month, false);
    const north = climTemp(lat + dlat * 0.5, month, false);
    const dTdy = (north - south) / (dlat * 111000);
    const shear = -(9.8 * 11000 / (F0 * 295)) * dTdy;
    return clamp(shear, 0, 28);
  }

  const psiTstar = new Float64Array(N);
  const psiCstar = new Float64Array(N);
  const q1star = new Float64Array(N);
  const q2star = new Float64Array(N);
  const landMode = new Float64Array(N);
  const zrow = new Float64Array(NJ);

  function rebuildTarget(month) {
    for (let j = 0; j < NJ; j++) {
      const lat = latOf(j);
      const shear = thermalWind(lat, month);
      const dyc = j === 0 ? 0 : (-shear / 2) * DY;
      const prev = j === 0 ? 0 : psiCstar[idx(0, j - 1)];
      const zc = prev + dyc;
      const zt = -U_BAR * j * DY;
      for (let i = 0; i < NI; i++) {
        const k = idx(i, j);
        const tLand = climTemp(lat, month, false);
        const tSea = climTemp(lat, month, true);
        const lon = lonOf(i);
        const bowl = Math.exp(-0.5 * (Math.pow((lon - 97) / 14, 2) + Math.pow((lat - 27) / 11, 2)));
        landMode[k] = Math.max(0, tLand - tSea) * land[k] * (0.2 + 1.4 * bowl);
        psiCstar[k] = zc;
        psiTstar[k] = zt;
      }
    }
    const tmpH = new Float64Array(N);
    for (let pass = 0; pass < 14; pass++) {
      for (let j = 1; j < NJ - 1; j++) {
        for (let i = 1; i < NI - 1; i++) {
          const k = idx(i, j);
          tmpH[k] = landMode[k] * 0.4 + (landMode[k - 1] + landMode[k + 1] + landMode[k - NI] + landMode[k + NI]) * 0.15;
        }
      }
      for (let j = 1; j < NJ - 1; j++) {
        for (let i = 1; i < NI - 1; i++) landMode[idx(i, j)] = tmpH[idx(i, j)];
      }
    }
    for (let k = 0; k < N; k++) {
      landMode[k] *= 5.4e5;
      psiCstar[k] += landMode[k];
    }
    for (let j = 1; j < NJ - 1; j++) {
      for (let i = 1; i < NI - 1; i++) {
        const k = idx(i, j);
        const p1 = psiTstar[k] - psiCstar[k];
        const p2 = psiTstar[k] + psiCstar[k];
        const l1 = lap(psiTstar, i, j) - lap(psiCstar, i, j);
        const l2 = lap(psiTstar, i, j) + lap(psiCstar, i, j);
        q1star[k] = l1 + 2 * LAM * psiCstar[k];
        q2star[k] = l2 - 2 * LAM * psiCstar[k];
      }
    }
    for (let j = 0; j < NJ; j++) {
      for (let i = 0; i < NI; i++) {
        if (i > 0 && j > 0 && i < NI - 1 && j < NJ - 1) continue;
        const ii = clamp(i, 1, NI - 2);
        const jj = clamp(j, 1, NJ - 2);
        q1star[idx(i, j)] = q1star[idx(ii, jj)];
        q2star[idx(i, j)] = q2star[idx(ii, jj)];
      }
    }
  }

  function invert(q1, q2, psiT, psiC) {
    for (let j = 0; j < NJ; j++) {
      for (let i = 0; i < NI; i++) {
        const edge = i === 0 || j === 0 || i === NI - 1 || j === NJ - 1;
        if (!edge) continue;
        const k = idx(i, j);
        psiT[k] = psiTstar[k];
        psiC[k] = psiCstar[k];
      }
    }
    for (let it = 0; it < SOR_N; it++) {
      for (let j = 1; j < NJ - 1; j++) {
        for (let i = 1; i < NI - 1; i++) {
          const k = idx(i, j);
          const qt = 0.5 * (q1[k] + q2[k]);
          const qc = 0.5 * (q2[k] - q1[k]);
          const nbT = (psiT[k + 1] + psiT[k - 1]) / DX2 + (psiT[k + NI] + psiT[k - NI]) / DY2;
          const nbC = (psiC[k + 1] + psiC[k - 1]) / DX2 + (psiC[k + NI] + psiC[k - NI]) / DY2;
          const gT = (nbT - qt) * INV_P;
          const gC = (nbC - qc) * INV_H;
          psiT[k] = psiT[k] * (1 - SOR_W) + SOR_W * gT;
          psiC[k] = psiC[k] * (1 - SOR_W) + SOR_W * gC;
        }
      }
    }
  }

  function projectLand(arr) {
    zonalMean(arr, zrow);
    let num = 0;
    let den = 0;
    for (let j = 2; j < NJ - 2; j++) {
      for (let i = 2; i < NI - 2; i++) {
        const k = idx(i, j);
        const anom = landMode[k] - zrowLand[j];
        const f = arr[k] - zrow[j];
        num += f * anom;
        den += anom * anom;
      }
    }
    return den > 1 ? num / den : 0;
  }

  const zrowLand = new Float64Array(NJ);
  const zrowC = new Float64Array(NJ);
  const zrowT = new Float64Array(NJ);
  const zrowCs = new Float64Array(NJ);
  const zrowTs = new Float64Array(NJ);

  function heating(psiT, psiC, dest1, dest2) {
    zonalMean(psiC, zrowC);
    zonalMean(psiT, zrowT);
    zonalMean(psiCstar, zrowCs);
    zonalMean(psiTstar, zrowTs);
    zonalMean(landMode, zrowLand);
    const amp = projectLand(psiC);
    const ampS = projectLand(psiCstar);
    const dampC = (amp - ampS) / (1.2 * 86400);
    for (let j = 2; j < NJ - 2; j++) {
      const pullC = (zrowC[j] - zrowCs[j]) / TAU;
      const pullT = (zrowT[j] - zrowTs[j]) / TAU;
      for (let i = 2; i < NI - 2; i++) {
        const k = idx(i, j);
        const dPsiC = -pullC - dampC * (landMode[k] - zrowLand[j]);
        const dqc = -MU * dPsiC;
        dest1[k] += -dqc;
        dest2[k] += dqc;
      }
    }
  }

  function imposeMeanFlow(psiT, psiC) {
    zonalMean(psiT, zrowT);
    zonalMean(psiTstar, zrowTs);
    zonalMean(psiC, zrowC);
    zonalMean(psiCstar, zrowCs);
    const a = Math.min(0.08, DT / (3.5 * 86400));
    for (let j = 0; j < NJ; j++) {
      const addT = a * (zrowTs[j] - zrowT[j]);
      const addC = a * (zrowCs[j] - zrowC[j]);
      if (addT === 0 && addC === 0) continue;
      for (let i = 0; i < NI; i++) {
        const k = idx(i, j);
        psiT[k] += addT;
        psiC[k] += addC;
      }
    }
  }

  function windsInto(psiT, psiC, u1, v1, u2, v2) {
    for (let j = 1; j < NJ - 1; j++) {
      for (let i = 1; i < NI - 1; i++) {
        const k = idx(i, j);
        const p1E = psiT[k + 1] - psiC[k + 1];
        const p1W = psiT[k - 1] - psiC[k - 1];
        const p1N = psiT[k + NI] - psiC[k + NI];
        const p1S = psiT[k - NI] - psiC[k - NI];
        const p2E = psiT[k + 1] + psiC[k + 1];
        const p2W = psiT[k - 1] + psiC[k - 1];
        const p2N = psiT[k + NI] + psiC[k + NI];
        const p2S = psiT[k - NI] + psiC[k - NI];
        u1[k] = -(p1N - p1S) / (2 * DY);
        v1[k] = (p1E - p1W) / (2 * DX);
        u2[k] = -(p2N - p2S) / (2 * DY);
        v2[k] = (p2E - p2W) / (2 * DX);
      }
    }
  }

  function sampleBilinear(grid, lon, lat) {
    const x = (lon - LON0) / DLON;
    const y = (lat - LAT0) / DLAT;
    if (x < 0 || y < 0 || x > NI - 1 || y > NJ - 1) return 0;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(NI - 1, x0 + 1);
    const y1 = Math.min(NJ - 1, y0 + 1);
    const tx = x - x0;
    const ty = y - y0;
    const i00 = idx(x0, y0);
    const i10 = idx(x1, y0);
    const i01 = idx(x0, y1);
    const i11 = idx(x1, y1);
    return grid[i00] * (1 - tx) * (1 - ty) + grid[i10] * tx * (1 - ty) + grid[i01] * (1 - tx) * ty + grid[i11] * tx * ty;
  }

  function sampleScalar(grid, lon, lat) {
    return sampleBilinear(grid, lon, lat);
  }

  const tend1 = new Float64Array(N);
  const tend2 = new Float64Array(N);
  const tendA = new Float64Array(N);
  const tendB = new Float64Array(N);
  const q1a = new Float64Array(N);
  const q2a = new Float64Array(N);
  const psiTa = new Float64Array(N);
  const psiCa = new Float64Array(N);
  const u1w = new Float64Array(N);
  const v1w = new Float64Array(N);
  const u2w = new Float64Array(N);
  const v2w = new Float64Array(N);
  const zeta = new Float64Array(N);
  const moistWork = new Float64Array(N);
  const p1buf = new Float64Array(N);
  const p2buf = new Float64Array(N);

  function fillLayers(psiT, psiC) {
    for (let k = 0; k < N; k++) {
      p1buf[k] = psiT[k] - psiC[k];
      p2buf[k] = psiT[k] + psiC[k];
    }
  }

  function rates(q1, q2, psiT, psiC, dest1, dest2, moist) {
    dest1.fill(0);
    dest2.fill(0);
    fillLayers(psiT, psiC);
    windsInto(psiT, psiC, u1w, v1w, u2w, v2w);
    heating(psiT, psiC, dest1, dest2);
    for (let j = 1; j < NJ - 1; j++) {
      for (let i = 1; i < NI - 1; i++) {
        const k = idx(i, j);
        const z1 = lap(p1buf, i, j);
        zeta[k] = z1;
        const rough = (sea[k] ? 0.4 : 1) * (1 + 2.4 * Math.min(1.2, topoH[k]));
        dest1[k] += -jacob(p1buf, q1, i, j) - BETA * v1w[k] + NU * lap(q1, i, j) - R_EK * rough * z1;
        dest2[k] += -jacob(p2buf, q2, i, j) - BETA * v2w[k] + NU * lap(q2, i, j) - R_UP * lap(p2buf, i, j);
      }
    }
  }

  function dynamics(q1, q2, psiT, psiC, moist, month, hour) {
    rates(q1, q2, psiT, psiC, tend1, tend2, moist);
    for (let k = 0; k < N; k++) {
      q1a[k] = q1[k] + DT * tend1[k];
      q2a[k] = q2[k] + DT * tend2[k];
    }
    sponge(q1a, q2a);
    invert(q1a, q2a, psiTa, psiCa);
    rates(q1a, q2a, psiTa, psiCa, tendA, tendB, moist);
    for (let k = 0; k < N; k++) {
      const n1 = q1[k] + 0.5 * DT * (tend1[k] + tendA[k]);
      const n2 = q2[k] + 0.5 * DT * (tend2[k] + tendB[k]);
      q1[k] = Number.isFinite(n1) ? n1 : q1star[k];
      q2[k] = Number.isFinite(n2) ? n2 : q2star[k];
    }
    sponge(q1, q2);
    invert(q1, q2, psiT, psiC);
    for (let k = 0; k < N; k++) {
      if (!Number.isFinite(psiT[k]) || !Number.isFinite(psiC[k]) || !Number.isFinite(q1[k]) || !Number.isFinite(q2[k])) {
        psiT[k] = psiTstar[k];
        psiC[k] = psiCstar[k];
        q1[k] = q1star[k];
        q2[k] = q2star[k];
      }
    }
    imposeMeanFlow(psiT, psiC);
    fillLayers(psiT, psiC);
    windsInto(psiT, psiC, u1w, v1w, u2w, v2w);
    let hot = false;
    for (let k = 0; k < N; k++) {
      if (Math.hypot(u1w[k], v1w[k]) > 48 || Math.hypot(u2w[k], v2w[k]) > 60) {
        q1[k] = q1star[k];
        q2[k] = q2star[k];
        hot = true;
      }
    }
    if (hot) {
      invert(q1, q2, psiT, psiC);
      imposeMeanFlow(psiT, psiC);
      fillLayers(psiT, psiC);
      windsInto(psiT, psiC, u1w, v1w, u2w, v2w);
    }
    for (let j = 1; j < NJ - 1; j++) {
      for (let i = 1; i < NI - 1; i++) zeta[idx(i, j)] = lap(p1buf, i, j);
    }
    advectMoist(moist, month, hour || 0);
  }

  function sponge(q1, q2) {
    for (let j = 0; j < NJ; j++) {
      for (let i = 0; i < NI; i++) {
        const edge = Math.min(i, j, NI - 1 - i, NJ - 1 - j);
        if (edge >= 3) continue;
        const s = 0.025 * (1 - edge / 3);
        const k = idx(i, j);
        q1[k] = q1[k] * (1 - s) + q1star[k] * s;
        q2[k] = q2[k] * (1 - s) + q2star[k] * s;
      }
    }
  }

  function afternoon(hour) {
    const x = ((hour % 24) + 24) % 24 - 15.5;
    return Math.exp(-(x * x) / (2 * 3.4 * 3.4));
  }

  function rainAtCell(i, j, moist, month, hour) {
    const k = idx(i, j);
    if (i < 1 || j < 1 || i > NI - 2 || j > NJ - 2) return { syn: 0, oro: 0, total: 0 };
    const zE = zeta[k + 1] || zeta[k];
    const zW = zeta[k - 1] || zeta[k];
    const zN = zeta[k + NI] || zeta[k];
    const zS = zeta[k - NI] || zeta[k];
    const pva = -(u1w[k] * (zE - zW) / (2 * DX) + v1w[k] * (zN - zS) / (2 * DY));
    const zNb = (zE + zW + zN + zS) * 0.25;
    const zCore = Math.max(0, zeta[k] - Math.max(0, zNb));
    const up = -(u1w[k] * gradX[k] + v1w[k] * gradY[k]);
    const oro = Math.max(0, up) * 70000;
    const q = clamp(moist[k], 0, 1.2);
    const qPow = Math.pow(q, 1.8);
    const lat = latOf(j);
    const Ts = climTemp(lat, month || 7, sea[k] ? true : false);
    const Tu = tAloft(lat, month || 7);
    const warmCol = smoothstep(8, 18, Ts - Tu) * smoothstep(15, 26, Ts);
    const day = afternoon(hour || 0);
    const core = zCore / 8e-6;
    const pvaN = Math.max(0, pva) / PVA_REF;
    const lift = pvaN * 0.7 + oro * 0.45 + core;
    const syn = qPow * pile(pvaN) * SYN_K;
    const hill = qPow * pile(oro) * ORO_K;
    let buoy = warmCol * (0.15 + 0.85 * day) * qPow * pile(lift) * 22;
    const peaked = zeta[k] > 1.5e-6 && zeta[k] >= zE && zeta[k] >= zW && zeta[k] >= zN && zeta[k] >= zS;
    if (peaked && q > 0.55 && warmCol > 0.5 && day > 0.4) buoy += 24;
    const total = compress(Math.max(0, syn + hill + buoy));
    return { syn: syn + buoy, oro: hill, total: total };
  }

  function advectMoist(moist, month, hour) {
    for (let j = 0; j < NJ; j++) {
      const lat = latOf(j);
      const cos = Math.cos(lat * Math.PI / 180) || 0.7;
      for (let i = 0; i < NI; i++) {
        const k = idx(i, j);
        const u = u1w[k];
        const v = v1w[k];
        const dlon = u * DT / (111000 * cos);
        const dlat = v * DT / 111000;
        let qq = sampleScalar(moist, lonOf(i) - dlon, lat - dlat);
        if (!qq && (i < 2 || j < 2)) qq = moist[k];
        const lon = lonOf(i);
        if (sea[k]) {
          const sst = climTemp(lat, month, true);
          const qsat = 0.4 + 0.38 * smoothstep(18, 29, sst);
          qq += (qsat - qq) * (DT / (26 * 3600));
        } else {
          const qland = 0.04 + 0.5 * smoothstep(50, 27, lat);
          qq += (qland - qq) * (DT / (70 * 3600));
        }
        const rr = rainAtCell(i, j, moist, month, hour);
        qq *= Math.exp(-rr.total * (DT / 3600) / 14);
        moistWork[k] = clamp(qq, 0, 1.15);
      }
    }
    for (let k = 0; k < N; k++) moist[k] = moistWork[k];
  }

  function mulberry(seed) {
    let a = (seed || 1) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const live = {
    seed: 0,
    q1: new Float64Array(N),
    q2: new Float64Array(N),
    psiT: new Float64Array(N),
    psiC: new Float64Array(N),
    moist: new Float64Array(N),
    ready: false
  };

  function initLive(seed) {
    const rnd = mulberry(seed || 1);
    const date = dateOf(0);
    rebuildTarget(date.month);
    for (let k = 0; k < N; k++) {
      live.psiT[k] = psiTstar[k];
      live.psiC[k] = psiCstar[k];
      live.q1[k] = q1star[k];
      live.q2[k] = q2star[k];
    }
    for (let n = 0; n < 5; n++) {
      const kx = 1 + Math.floor(rnd() * 3);
      const ky = 1 + Math.floor(rnd() * 2);
      const ph = rnd() * Math.PI * 2;
      const amp = 1.1e-5 * (0.75 + rnd());
      for (let j = 1; j < NJ - 1; j++) {
        const sy = Math.sin(Math.PI * ky * j / (NJ - 1));
        for (let i = 1; i < NI - 1; i++) {
          const s = Math.sin(2 * Math.PI * kx * i / NI + ph) * sy;
          live.q1[idx(i, j)] += amp * s;
          live.q2[idx(i, j)] += amp * 0.65 * s;
        }
      }
    }
    const moistScale = 0.96 + 0.08 * rnd();
    for (let j = 0; j < NJ; j++) {
      const lat = latOf(j);
      for (let i = 0; i < NI; i++) {
        const k = idx(i, j);
        const south = 1 - smoothstep(26, 48, lat);
        let qq = (0.28 + 0.5 * south) * moistScale;
        if (sea[k]) qq += 0.22 * smoothstep(16, 28, climTemp(lat, 6, true));
        qq += 0.03 * Math.sin(i * 0.35 + rnd() * 0.2) * Math.sin(j * 0.28);
        live.moist[k] = clamp(qq, 0.05, 1.1);
      }
    }
    invert(live.q1, live.q2, live.psiT, live.psiC);
    live.seed = seed || 1;
    live.ready = true;
    live.month = date.month;
  }

  function snapshot(hourIndex) {
    const t = hourIndex * STEP_H;
    const date = dateOf(t);
    windsInto(live.psiT, live.psiC, u1w, v1w, u2w, v2w);
    for (let j = 1; j < NJ - 1; j++) {
      for (let i = 1; i < NI - 1; i++) zeta[idx(i, j)] = lap(live.psiT, i, j) - lap(live.psiC, i, j);
    }
    const u = new Float32Array(N);
    const v = new Float32Array(N);
    const u2 = new Float32Array(N);
    const v2 = new Float32Array(N);
    const moist = new Float32Array(N);
    const rain = new Float32Array(N);
    const rainO = new Float32Array(N);
    const meanR = new Float32Array(N);
    const meanO = new Float32Array(N);
    let sumQ = 0;
    for (let k = 0; k < N; k++) {
      u[k] = u1w[k];
      v[k] = v1w[k];
      u2[k] = u2w[k];
      v2[k] = v2w[k];
      moist[k] = live.moist[k];
      sumQ += live.moist[k];
      const i = k % NI;
      const j = (k / NI) | 0;
      if (hourIndex > 0) {
        rain[k] = peakR[k];
        rainO[k] = accR[k] > 0 ? peakR[k] * (accO[k] / accR[k]) : 0;
        meanR[k] = accR[k] / STEP_H;
        meanO[k] = accO[k] / STEP_H;
      } else {
        const rr = rainAtCell(i, j, live.moist, date.month, date.hour);
        rain[k] = rr.total;
        rainO[k] = Math.min(rr.total, Math.max(0, rr.oro));
        meanR[k] = rr.total;
        meanO[k] = rainO[k];
      }
    }
    return {
      t: t,
      u: u,
      v: v,
      u2: u2,
      v2: v2,
      moist: moist,
      rain: rain,
      rainO: rainO,
      meanR: meanR,
      meanO: meanO,
      meanQ: sumQ / N,
      month: date.month,
      day: date.day,
      hour: date.hour
    };
  }

  const accR = new Float32Array(N);
  const accO = new Float32Array(N);
  const peakR = new Float32Array(N);

  function step6h() {
    const t0 = (cache.states.length - 1) * STEP_H;
    const month = dateOf(Math.max(0, t0)).month;
    if (month !== live.month) {
      rebuildTarget(month);
      live.month = month;
    }
    accR.fill(0);
    accO.fill(0);
    peakR.fill(0);
    const dh = DT / 3600;
    for (let s = 0; s < SUBS; s++) {
      const hour = t0 + s * dh;
      dynamics(live.q1, live.q2, live.psiT, live.psiC, live.moist, live.month, hour);
      for (let j = 1; j < NJ - 1; j++) {
        for (let i = 1; i < NI - 1; i++) {
          const k = idx(i, j);
          const rr = rainAtCell(i, j, live.moist, live.month, hour);
          const rate = Number.isFinite(rr.total) ? Math.min(rr.total, 140) : 0;
          const oro = Number.isFinite(rr.oro) ? Math.max(0, rr.oro) : 0;
          accR[k] += rate * dh;
          accO[k] += Math.min(rate, oro) * dh;
          if (rate > peakR[k]) peakR[k] = rate;
        }
      }
    }
  }

  const cache = { seed: null, states: [] };
  const totals = { prov: {}, city: {}, samples: null };

  function resetTotals() {
    totals.prov = {};
    totals.city = {};
  }

  function ensure(seed, step) {
    if (cache.seed !== seed) {
      cache.seed = seed;
      cache.states = [];
      live.ready = false;
      resetTotals();
    }
    if (!live.ready) initLive(seed);
    while (cache.states.length <= step) {
      const n = cache.states.length;
      if (n > 0) step6h();
      const frame = snapshot(n);
      cache.states.push(frame);
      if (n > 0 && totals.samples) addTotals(frame, STEP_H);
    }
    return cache.states[step];
  }

  function mix(a, b, f) {
    const g = new Float32Array(a.length);
    const o = 1 - f;
    for (let i = 0; i < a.length; i++) g[i] = a[i] * o + b[i] * f;
    return g;
  }

  function fieldAt(t, seed) {
    const sd = seed == null ? 1 : seed;
    const tt = clamp(t || 0, 0, SEASON_HOURS);
    const step = Math.floor(tt / STEP_H);
    const f = (tt - step * STEP_H) / STEP_H;
    const a = ensure(sd, step);
    let u = a.u, v = a.v, u2 = a.u2, v2 = a.v2, moist = a.moist, rain = a.rain, rainO = a.rainO, meanR = a.meanR, meanO = a.meanO, meanQ = a.meanQ;
    let month = a.month, day = a.day, hour = a.hour;
    if (f > 0.02 && step + 1 <= Math.floor(SEASON_HOURS / STEP_H)) {
      const b = ensure(sd, step + 1);
      u = mix(a.u, b.u, f);
      v = mix(a.v, b.v, f);
      u2 = mix(a.u2, b.u2, f);
      v2 = mix(a.v2, b.v2, f);
      moist = mix(a.moist, b.moist, f);
      rain = mix(a.rain, b.rain, f);
      rainO = mix(a.rainO, b.rainO, f);
      meanR = mix(a.meanR, b.meanR, f);
      meanO = mix(a.meanO, b.meanO, f);
      meanQ = a.meanQ * (1 - f) + b.meanQ * f;
      const date = dateOf(tt);
      month = date.month;
      day = date.day;
      hour = date.hour;
    }
    const clim = { _n: 1, month: month, day: day, startHour: hour === 24 ? 0 : hour, t: tt };
    return {
      t: tt,
      hour: clim.startHour,
      u: u,
      v: v,
      u2: u2,
      v2: v2,
      moist: moist,
      rain: rain,
      rainO: rainO,
      meanR: meanR,
      meanO: meanO,
      meanQ: meanQ,
      life: clamp(meanQ / 0.55, 0, 1.4),
      clim: clim,
      evol: clim,
      j: { seed: sd }
    };
  }

  function addTotals(frame, dt) {
    const field = {
      t: frame.t,
      rain: frame.rain,
      rainO: frame.rainO,
      moist: frame.moist,
      u: frame.u,
      v: frame.v,
      clim: { _n: 1, month: frame.month, day: frame.day, startHour: frame.hour }
    };
    const bucket = {};
    const count = {};
    for (let i = 0; i < totals.samples.length; i++) {
      const s = totals.samples[i];
      const mm = Math.max(0, sampleScalar(frame.meanR, s.lon, s.lat)) * dt;
      totals.city[s.name] = (totals.city[s.name] || 0) + mm;
      bucket[s.prov] = (bucket[s.prov] || 0) + mm;
      count[s.prov] = (count[s.prov] || 0) + 1;
    }
    Object.keys(bucket).forEach(function (prov) {
      totals.prov[prov] = (totals.prov[prov] || 0) + bucket[prov] / count[prov];
    });
  }

  function ptypeOf(temp, month) {
    if (temp.Ts >= 0) return "rain";
    if (month >= 5 && month <= 9) return "snow";
    if (temp.Tmid > 0.6 && temp.Ts < -0.2) return "freezing";
    return "snow";
  }

  const ZERO_WIND = { u: 0, v: 0, speed: 0 };
  const GRID_OUT = { total: 0, dominant: "none", suppress: 0, flux: 0, windU: 0, windV: 0, windS: 0 };

  function rain(lon, lat, params, field, opts) {
    if (!field || !field.rain) field = fieldAt(0, 1);
    const total = Math.max(0, sampleScalar(field.rain, lon, lat));
    const hill = Math.max(0, sampleScalar(field.rainO, lon, lat));
    const syn = Math.max(0, total - hill);
    const moist = sampleScalar(field.moist, lon, lat);
    const u = sampleScalar(field.u, lon, lat);
    const v = sampleScalar(field.v, lon, lat);
    const month = field.clim ? field.clim.month : 7;
    const Ts = climTemp(lat, month, isSea(lon, lat));
    const Tu = tAloft(lat, month);
    const Tmid = Ts * 0.35 + Tu * 0.45 + 2;
    const temp = { Ts: Ts, Tu: Tu, Tmid: Tmid };
    const ptype = total < 0.15 ? "rain" : ptypeOf(temp, month);
    const parts = { synoptic: syn, oro: hill, convect: 0 };
    let dominant = "none";
    if (syn >= hill && syn > 0.2) dominant = "synoptic";
    else if (hill > 0.2) dominant = "oro";
    const wind = (opts && opts.wind === false) ? ZERO_WIND : { u: u, v: v, speed: Math.hypot(u, v) };
    if (opts && opts.out) {
      const o = opts.out;
      o.total = total;
      o.dominant = dominant;
      o.suppress = 0;
      o.flux = moist;
      o.windU = wind.u;
      o.windV = wind.v;
      o.windS = wind.speed;
      return o;
    }
    return { total: total, parts: parts, dominant: dominant, suppress: 0, flux: moist, wind: wind, ptype: ptype, temp: temp };
  }

  function upperWindAt(lon, lat, params, field) {
    if (!field || !field.u2) field = fieldAt(0, 1);
    const u = sampleScalar(field.u2, lon, lat);
    const v = sampleScalar(field.v2, lon, lat);
    return { u: u, v: v, speed: Math.hypot(u, v) };
  }

  function windAt(lon, lat, params, field) {
    if (!field || !field.u) field = fieldAt(0, 1);
    const u = sampleScalar(field.u, lon, lat);
    const v = sampleScalar(field.v, lon, lat);
    return { u: u, v: v, speed: Math.hypot(u, v) };
  }

  function geometry() {
    return {
      qinhuai: QINHUAI,
      topo: TOPO.map(function (z) { return { name: z.name, lon: z.lon, lat: z.lat, rx: z.sx * 0.72, ry: z.sy * 0.72 }; })
    };
  }

  function seasonName(month) {
    if (month <= 2 || month === 12) return "隆冬";
    if (month <= 4) return "春季";
    if (month === 5) return "初夏";
    if (month <= 8) return "盛夏";
    if (month <= 10) return "秋季";
    return "初冬";
  }

  function dominantLabel(key) {
    if (key === "synoptic") return "风场里的上升";
    if (key === "oro") return "山地把风抬起来";
    if (key === "convect") return "近地面偏暖";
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

  function prepare(a, b, c) {
    if (typeof a === "number" || a == null) return fieldAt(a || 0, b == null ? 1 : b);
    return fieldAt(b || 0, c == null ? 1 : c);
  }

  function watch(list) {
    totals.samples = (list || []).map(function (c) {
      return { name: c.name, prov: c.prov, lon: c.lon, lat: c.lat };
    });
    cache.seed = null;
    live.ready = false;
    resetTotals();
  }

  function regionTotals() {
    const rows = [];
    Object.keys(totals.prov).forEach(function (name) {
      rows.push({ name: name, mm: totals.prov[name] });
    });
    rows.sort(function (a, b) { return b.mm - a.mm; });
    return rows;
  }

  function series(params, lon, lat, duration, step, seed) {
    const dt = step || 6;
    const out = [];
    const end = Math.max(0, duration || 0);
    for (let t = 0; t <= end + 1e-6; t += dt) {
      const field = fieldAt(t, seed == null ? 1 : seed);
      const r = rain(lon, lat, field.clim, field, { wind: false });
      out.push({ t: Math.round(t * 10) / 10, mm: r.total, dominant: r.dominant, ptype: r.ptype });
    }
    return out;
  }

  function summarize(params, field, points) {
    let sum = 0;
    let n = 0;
    let frz = 0;
    let snow = 0;
    const max = { mm: -1, name: "—", lon: 0, lat: 0 };
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      const r = rain(pt.lon, pt.lat, field.clim, field, { wind: false });
      n++;
      sum += r.total;
      if (r.ptype === "freezing" && r.total >= 0.3) frz++;
      if (r.ptype === "snow" && r.total >= 0.3) snow++;
      if (r.total > max.mm) {
        max.mm = r.total;
        max.name = pt.name || "该点";
        max.lon = pt.lon;
        max.lat = pt.lat;
      }
    }
    const mean = n ? sum / n : 0;
    let headline = mean < 0.4
      ? "眼下大部分地方水汽或上升不够，几乎没有雨。"
      : "雨落在水汽和上升叠在一起的地方。";
    if (field.life < 0.45 && field.t > 12) headline = "水汽被雨水用掉一截，这一阵雨会弱下去。";
    if (frz > 0) headline += " 有的地方近地面低于 0°C、中层仍偏暖，是冻雨。";
    else if (snow > 0) headline += " 冷的地方落下来的是雪。";
    const detail = "抽样城市平均 " + mean.toFixed(1) + " 毫米/小时，最大在" + max.name + "，约 " + Math.max(0, max.mm).toFixed(1) + " 毫米/小时。";
    return { headline: headline, detail: detail, mean: mean, max: max };
  }

  function clockLabel(params, tHours) {
    const t = typeof params === "number" ? params : tHours;
    const d = dateOf(t || 0);
    function pad(n) { return (n < 10 ? "0" : "") + Math.floor(n); }
    if (d.hour >= 24) return d.month + "月" + d.day + "日 24:00";
    return d.month + "月" + d.day + "日 " + pad(d.hour) + ":00";
  }

  const DEFAULT_PARAMS = { _n: 1, month: 6, day: 1, startHour: 0 };

  return {
    PRESETS: {},
    CONTROLS: [],
    DEFAULT_PARAMS: DEFAULT_PARAMS,
    SEASON_HOURS: SEASON_HOURS,
    STEP_H: STEP_H,
    watch: watch,
    regionTotals: regionTotals,
    dateOf: dateOf,
    PART_LABELS: PART_LABELS,
    STOPS: STOPS,
    TOPO: TOPO,
    normalize: function (p) { return Object.assign({ _n: 1, month: 6, day: 1, startHour: 0 }, p || {}); },
    prepare: prepare,
    rain: rain,
    gridOut: function () { return GRID_OUT; },
    windAt: windAt,
    upperWindAt: upperWindAt,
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
    physicsOf: function (p) { return Object.assign({}, p || {}); },
    isSea: isSea,
    climTemp: climTemp
  };
});
