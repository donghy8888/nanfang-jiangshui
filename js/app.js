(function () {
  if (!window.L || !window.RainModel || typeof SOUTH_CITIES === "undefined") {
    document.body.innerHTML = "<p style='padding:24px;font-family:sans-serif'>页面脚本没有载入完整。请在本目录启动本地静态服务器后再打开。</p>";
    return;
  }

  const M = RainModel;
  const SPEC = {};
  M.CONTROLS.forEach(function (group) {
    group.items.forEach(function (item) { SPEC[item.key] = item; });
  });
  const CITY_BY_ID = {};
  SOUTH_CITIES.forEach(function (city) { CITY_BY_ID[city.id] = city; });

  const LAYERS = [
    ["rain", "降水"], ["iso", "等值线"], ["systems", "系统"], ["jet", "急流"],
    ["wind", "风"], ["cities", "城市"], ["rivers", "河流"], ["provinces", "省界"],
    ["qinhuai", "秦淮线"]
  ];
  const BASEMAPS = [
    {
      id: "terrain",
      label: "地形",
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}",
      attribution: "Tiles © Esri — Sources: Esri, USGS, NOAA",
      klass: "base-terrain"
    },
    {
      id: "imagery",
      label: "影像",
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      attribution: "Tiles © Esri — Sources: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
      klass: "base-imagery"
    },
    {
      id: "dark",
      label: "暗色",
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      attribution: "Tiles © Esri — Sources: Esri, HERE, Garmin, FAO, NOAA, USGS",
      klass: "base-dark"
    }
  ];
  const RIVER_LABELS = { "长江": 1, "珠江": 1, "西江": 1, "金沙江": 1, "洞庭湖": 1, "鄱阳湖": 1, "太湖": 1, "滇池": 1, "黄河": 1, "海拉尔河": 1, "西辽河": 1, "呼伦湖": 1 };
  const ISO_CASES = {
    1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]],
    5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]],
    9: [[0, 2]], 10: [[0, 1], [2, 3]], 11: [[1, 2]], 12: [[1, 3]],
    13: [[0, 1]], 14: [[0, 3]]
  };

  const state = {
    params: M.normalize(M.DEFAULT_PARAMS),
    duration: 72,
    speed: 1,
    t: 0,
    playing: false,
    phase: "idle",
    started: false,
    presetId: "meiyu",
    basemap: "terrain",
    layers: {
      rain: true, iso: false, systems: false, wind: false, jet: false,
      flux: false, topo: false, rivers: false, provinces: false, qinhuai: false, cities: false
    },
    seed: 1,
    run: 0,
    focus: { type: "city", id: "wuhan" },
    interacting: false,
    scrubbing: false,
    dirty: true,
    chartDirty: true,
    series: [],
    mapMoving: false,
    gridMax: null,
    story: null
  };

  const ui = {
    controls: document.getElementById("controls"),
    inspector: document.getElementById("inspector"),
    phase: document.getElementById("phasePill"),
    clock: document.getElementById("clock"),
    lead: document.getElementById("lead"),
    start: document.getElementById("startBtn"),
    pause: document.getElementById("pauseBtn"),
    play: document.getElementById("playBtn"),
    timeRange: document.getElementById("timeRange"),
    storyTitle: document.getElementById("storyTitle"),
    storyDetail: document.getElementById("storyDetail"),
    facts: document.getElementById("facts"),
    scrubNow: document.getElementById("scrubNow"),
    scrubEnd: document.getElementById("scrubEnd"),
    maxBadge: document.getElementById("maxBadge"),
    mapEl: document.getElementById("map"),
    toast: document.getElementById("toast")
  };

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }
  function fmt(v, step) {
    if (step >= 1) return String(Math.round(v));
    return (Math.round(v * 2) / 2).toFixed(1);
  }
  function showToast(text) {
    ui.toast.textContent = text;
    ui.toast.classList.add("on");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { ui.toast.classList.remove("on"); }, 3200);
  }

  function focusPoint() {
    if (state.focus.type === "city") {
      const city = CITY_BY_ID[state.focus.id] || SOUTH_CITIES[0];
      return city;
    }
    return state.focus;
  }

  function buildControls() {
    const presets = document.createElement("div");
    presets.className = "group";
    presets.innerHTML = "<h2>形势</h2><p class='hint'>先选形势或拖动数值，地图立刻重画。按下开始模拟，才换一次新的演算并随时间演变。</p>";
    const row = document.createElement("div");
    row.className = "presets";
    row.id = "presets";
    Object.keys(M.PRESETS).forEach(function (id) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = M.PRESETS[id].label;
      btn.dataset.id = id;
      btn.addEventListener("click", function () { applyPreset(id); });
      row.appendChild(btn);
    });
    const blurb = document.createElement("p");
    blurb.id = "presetBlurb";
    presets.appendChild(row);
    presets.appendChild(blurb);
    ui.controls.appendChild(presets);

    M.CONTROLS.forEach(function (group) {
      const box = document.createElement("section");
      box.className = "group";
      box.innerHTML =
        "<button type='button' class='group-head' aria-expanded='false'>" +
        "<span class='gt'><b>" + group.title + "</b><em data-status='" + group.id + "'></em></span>" +
        "</button><div class='group-body'><p class='hint'>" + group.hint + "</p></div>";
      const body = box.querySelector(".group-body");
      group.items.forEach(function (item) { body.appendChild(controlRow(item)); });
      if (group.id === "clock") {
        body.appendChild(controlRow({ key: "duration", label: "模拟时长", min: 24, max: 120, step: 6, unit: "小时", special: "duration" }));
      }
      box.querySelector(".group-head").addEventListener("click", function () {
        const open = box.classList.toggle("open");
        this.setAttribute("aria-expanded", open ? "true" : "false");
      });
      ui.controls.appendChild(box);
    });

    const note = document.createElement("p");
    note.className = "fine";
    note.textContent = "理想化教学模型，不是数值预报，不含台风。同一次演算里拖动数值，格局跟着变；再按开始模拟，会换一组雨核和城市雨量。";
    ui.controls.appendChild(note);
  }

  function controlRow(item) {
    const wrap = document.createElement("div");
    wrap.className = "ctrl";
    const value = item.special === "duration" ? state.duration : state.params[item.key];
    const pct = ((value - item.min) / (item.max - item.min)) * 100;
    wrap.innerHTML =
      "<div class='ctrl-top'><label>" + item.label + "<span class='unit'>" + (item.unit || "") + "</span></label>" +
      "<input type='number' inputmode='decimal' data-k='" + item.key + "' data-role='num' min='" + item.min + "' max='" + item.max + "' step='" + item.step + "' value='" + fmt(value, item.step) + "'></div>" +
      "<input type='range' data-k='" + item.key + "' data-role='slider' min='" + item.min + "' max='" + item.max + "' step='" + item.step + "' value='" + value + "' style='--p:" + pct + "%'>";
    const slider = wrap.querySelector("[data-role='slider']");
    const num = wrap.querySelector("[data-role='num']");
    function commit(raw) {
      const v = clamp(Number(raw), item.min, item.max);
      if (!Number.isFinite(v)) return;
      if (item.special === "duration") {
        state.duration = v;
        if (state.t > v) state.t = v;
      } else {
        state.params[item.key] = v;
        state.presetId = null;
      }
      paintControl(item.key, v);
      state.dirty = true;
      state.chartDirty = true;
      markCustom();
      paintScene();
    }
    slider.addEventListener("pointerdown", function () { state.interacting = true; });
    function release() {
      state.interacting = false;
      state.chartDirty = true;
      state.dirty = true;
      paintScene();
    }
    slider.addEventListener("pointerup", release);
    slider.addEventListener("touchend", release);
    slider.addEventListener("pointercancel", function () { state.interacting = false; });
    slider.addEventListener("input", function () {
      const pct = ((Number(slider.value) - item.min) / (item.max - item.min)) * 100;
      slider.style.setProperty("--p", pct + "%");
      commit(slider.value);
    });
    num.addEventListener("change", function () { commit(num.value); });
    return wrap;
  }

  function paintControl(key, value) {
    document.querySelectorAll("[data-k='" + key + "']").forEach(function (el) {
      if (document.activeElement === el) return;
      const spec = key === "duration"
        ? { min: 24, max: 120, step: 6 }
        : SPEC[key];
      if (!spec) return;
      if (el.dataset.role === "slider") {
        el.value = value;
        el.style.setProperty("--p", ((value - spec.min) / (spec.max - spec.min) * 100) + "%");
      } else {
        el.value = fmt(value, spec.step);
      }
    });
  }

  function syncAllControls() {
    Object.keys(SPEC).forEach(function (key) { paintControl(key, state.params[key]); });
    paintControl("duration", state.duration);
    document.querySelectorAll("#presets button").forEach(function (btn) {
      btn.classList.toggle("on", btn.dataset.id === state.presetId);
    });
    const blurb = document.getElementById("presetBlurb");
    if (state.presetId && M.PRESETS[state.presetId]) blurb.textContent = M.PRESETS[state.presetId].blurb;
    else blurb.textContent = "当前是自定义配置。数值会立刻反映到初始场；已经在播放时也会马上改变演变。";
    const season = document.getElementById("seasonNote");
    if (season) season.textContent = "季节背景：" + M.seasonName(state.params.month) + "。月份只轻微改变水汽背景，具体雨带仍由上面的系统决定。";
  }

  function markCustom() { syncAllControls(); }

  function applyPreset(id) {
    const preset = M.PRESETS[id];
    state.params = M.normalize(M.physicsOf(preset));
    state.duration = preset.duration || 72;
    state.presetId = id;
    state.t = 0;
    state.playing = false;
    state.phase = "idle";
    state.started = false;
    state.dirty = true;
    state.chartDirty = true;
    syncAllControls();
    updateChrome();
    paintScene();
  }

  const FULL_BOUNDS = [[17.5, 97.0], [53.5, 127.2]];

  function buildLayers() {
    const host = document.getElementById("layers");
    LAYERS.forEach(function (pair) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chip" + (state.layers[pair[0]] ? " on" : "");
      btn.textContent = pair[1];
      btn.dataset.layer = pair[0];
      btn.addEventListener("click", function () {
        state.layers[pair[0]] = !state.layers[pair[0]];
        btn.classList.toggle("on", state.layers[pair[0]]);
        ui.mapEl.classList.toggle("hide-cities", !state.layers.cities);
        applyVectorVisibility();
        state.dirty = true;
        paintScene();
      });
      host.appendChild(btn);
    });
    const bases = document.getElementById("basemap");
    BASEMAPS.forEach(function (base) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = base.label;
      btn.className = base.id === state.basemap ? "on" : "";
      btn.addEventListener("click", function () { setBasemap(base.id); });
      bases.appendChild(btn);
    });
    const speeds = document.getElementById("speeds");
    [0.5, 1, 2, 4, 8].forEach(function (s) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = s + "×";
      btn.className = s === state.speed ? "on" : "";
      btn.addEventListener("click", function () {
        state.speed = s;
        speeds.querySelectorAll("button").forEach(function (b) { b.classList.toggle("on", b.textContent === s + "×"); });
      });
      speeds.appendChild(btn);
    });
  }

  function buildInspector() {
    ui.inspector.innerHTML =
      "<div class='side-head'><h2 id='placeName'>武汉</h2><span class='kicker' id='placeMeta'>湖北 · 江南</span></div>" +
      "<div class='readout'><div><strong id='placeMm'>0.0</strong><em>毫米/小时</em></div><span class='badge' id='placeCat'>无降水</span></div>" +
      "<p class='windline' id='placeWind'>示意风 —</p>" +
      "<p class='fine' id='placeWhy'></p>" +
      "<div class='search'><input id='citySearch' type='search' placeholder='搜索城市，例如 北京、桂林、海拉尔' autocomplete='off'><div class='suggest' id='suggest' hidden></div></div>" +
      "<div class='parts' id='parts'></div>" +
      "<canvas id='chart' width='320' height='148'></canvas>" +
      "<p class='fine'>曲线是这一点在本次演算里的小时雨强，竖线是当前时刻。换一次演算，曲线会变。</p>" +
      "<h2 style='font-size:14px;margin:12px 0 0'>雨强靠前的城市</h2>" +
      "<ul class='rank' id='rank'></ul>" +
      "<p class='fine'>点城市或点地图空白处。底图需要联网；失败时仍可用省界和河流。</p>";
    const search = document.getElementById("citySearch");
    const suggest = document.getElementById("suggest");
    search.addEventListener("input", function () {
      const q = search.value.trim();
      suggest.innerHTML = "";
      if (!q) { suggest.hidden = true; return; }
      const hits = SOUTH_CITIES.filter(function (c) { return c.name.indexOf(q) >= 0 || c.prov.indexOf(q) >= 0; }).slice(0, 8);
      if (!hits.length) { suggest.hidden = true; return; }
      hits.forEach(function (c) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = c.name + " · " + c.prov;
        btn.addEventListener("click", function () {
          selectCity(c.id, true);
          search.value = "";
          suggest.hidden = true;
        });
        suggest.appendChild(btn);
      });
      suggest.hidden = false;
    });
    document.addEventListener("click", function (e) {
      if (!suggest.contains(e.target) && e.target !== search) suggest.hidden = true;
    });
  }

  function drawLegend() {
    const canvas = document.getElementById("legendBar");
    const ctx = canvas.getContext("2d");
    const h = canvas.height;
    const img = ctx.createImageData(canvas.width, h);
    for (let y = 0; y < h; y++) {
      const v = (1 - y / (h - 1)) * 120;
      const c = M.color(v);
      for (let x = 0; x < canvas.width; x++) {
        const p = (y * canvas.width + x) * 4;
        img.data[p] = c[0]; img.data[p + 1] = c[1]; img.data[p + 2] = c[2]; img.data[p + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const ticks = document.getElementById("legendTicks");
    [2, 10, 30, 60, 100, 120].forEach(function (v) {
      const i = document.createElement("i");
      i.textContent = String(v);
      i.style.bottom = (v / 120 * 100) + "%";
      ticks.appendChild(i);
    });
  }

  const map = L.map("map", {
    zoomControl: false,
    minZoom: 4,
    maxZoom: 11,
    maxBounds: [[12, 90], [56, 140]],
    maxBoundsViscosity: 0.65,
    zoomSnap: 0.25,
    wheelPxPerZoomLevel: 90,
    attributionControl: true
  });
  L.control.zoom({ position: "bottomright" }).addTo(map);
  L.control.scale({ imperial: false, position: "bottomleft", maxWidth: 140 }).addTo(map);
  map.createPane("geo");
  map.getPane("geo").style.zIndex = 350;
  map.getPane("geo").style.pointerEvents = "none";

  let tileLayer = null;
  let tileErrors = 0;
  let triedFallback = false;

  function setBasemap(id) {
    const base = BASEMAPS.filter(function (b) { return b.id === id; })[0] || BASEMAPS[0];
    state.basemap = base.id;
    ui.mapEl.classList.remove("base-terrain", "base-imagery", "base-dark");
    ui.mapEl.classList.add(base.klass);
    document.querySelectorAll("#basemap button").forEach(function (btn) {
      btn.classList.toggle("on", btn.textContent === base.label);
    });
    if (tileLayer) map.removeLayer(tileLayer);
    tileErrors = 0;
    tileLayer = L.tileLayer(base.url, {
      attribution: base.attribution + " · 降水为理想化模拟",
      maxZoom: 11,
      minZoom: 4
    });
    tileLayer.on("tileerror", onTileError);
    tileLayer.on("load", function () {
      if (tileErrors < 6) ui.mapEl.classList.remove("tiles-failed");
      restyleVectors();
    });
    tileLayer.addTo(map);
    restyleVectors();
    state.dirty = true;
  }

  function onTileError() {
    tileErrors += 1;
    if (tileErrors < 8) return;
    if (!triedFallback) {
      triedFallback = true;
      const order = ["terrain", "imagery", "dark"];
      const idx = order.indexOf(state.basemap);
      const next = order[(idx + 1) % order.length];
      showToast("当前底图加载不顺，正在切换备用底图。");
      setBasemap(next);
      return;
    }
    ui.mapEl.classList.add("tiles-failed");
    state.layers.provinces = true;
    state.layers.rivers = true;
    document.querySelectorAll("#layers button").forEach(function (btn) {
      if (btn.dataset.layer === "provinces" || btn.dataset.layer === "rivers") btn.classList.add("on");
    });
    applyVectorVisibility();
    restyleVectors();
    showToast("在线底图不可用，已改用省界与河流矢量地图。降水仍然可以看。");
  }

  let provinces, rivers, lakes;
  function addVectors() {
    if (typeof SOUTH_GEO === "undefined") return;
    provinces = L.geoJSON(SOUTH_GEO.provinces, { pane: "geo", interactive: false, style: provinceStyle }).addTo(map);
    lakes = L.geoJSON(SOUTH_GEO.lakes, { pane: "geo", interactive: false, style: lakeStyle }).addTo(map);
    rivers = L.geoJSON(SOUTH_GEO.rivers, { pane: "geo", interactive: false, style: riverStyle }).addTo(map);
    (SOUTH_GEO.labels || []).forEach(function (label) {
      if (!RIVER_LABELS[label.name]) return;
      const marker = L.marker([label.lat, label.lon], {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: "plain-icon",
          html: "<span class='river-label'>" + label.name + "</span>",
          iconSize: [0, 0]
        })
      });
      marker._riverLabel = true;
      marker.addTo(map);
    });
  }
  function provinceStyle() {
    const failed = ui.mapEl.classList.contains("tiles-failed");
    const dark = state.basemap === "dark";
    return {
      weight: failed ? 1.15 : 0.8,
      color: failed ? "#8a7044" : (dark ? "rgba(232,220,196,.45)" : "rgba(70,54,30,.5)"),
      fillColor: failed ? "#efe6d2" : "#c6a15a",
      fillOpacity: failed ? 0.94 : 0
    };
  }
  function riverStyle(feat) {
    const major = feat.properties.major;
    const dark = state.basemap === "dark" || ui.mapEl.classList.contains("tiles-failed");
    return { weight: major ? 1.7 : 1, color: dark ? "#9fd4ee" : "#1d6494", opacity: major ? 0.9 : 0.7 };
  }
  function lakeStyle() {
    const dark = state.basemap === "dark";
    return { weight: 0.6, color: dark ? "#9fd4ee" : "#2d6f9a", fillColor: dark ? "#1d4e6e" : "#8ec4e0", fillOpacity: 0.55 };
  }
  function restyleVectors() {
    if (provinces) provinces.setStyle(provinceStyle);
    if (rivers) rivers.setStyle(riverStyle);
    if (lakes) lakes.setStyle(lakeStyle);
  }
  function setMapLayer(layer, on) {
    if (!layer) return;
    if (on) { if (!map.hasLayer(layer)) map.addLayer(layer); }
    else if (map.hasLayer(layer)) map.removeLayer(layer);
  }
  function applyVectorVisibility() {
    setMapLayer(provinces, state.layers.provinces);
    setMapLayer(rivers, state.layers.rivers);
    setMapLayer(lakes, state.layers.rivers);
    map.eachLayer(function (layer) {
      if (layer._riverLabel) setMapLayer(layer, state.layers.rivers);
    });
    ui.mapEl.classList.toggle("hide-cities", !state.layers.cities);
  }

  const markers = {};
  function addCities() {
    SOUTH_CITIES.forEach(function (city) {
      const marker = L.marker([city.lat, city.lon], {
        icon: L.divIcon({
          className: "plain-icon",
          html: "<div class='city a-" + (city.anchor || "right") + " t" + city.tier + "'><i></i><b>" + city.name + "</b></div>",
          iconSize: [0, 0],
          iconAnchor: [0, 0]
        }),
        zIndexOffset: city.tier === 1 ? 200 : 0,
        keyboard: false
      });
      marker.on("click", function (e) {
        L.DomEvent.stopPropagation(e);
        selectCity(city.id, false);
      });
      marker.addTo(map);
      markers[city.id] = marker;
    });
  }

  const probeMarker = L.marker([30.593, 114.305], {
    interactive: false,
    keyboard: false,
    zIndexOffset: 800,
    icon: L.divIcon({ className: "plain-icon", html: "<div class='probe'><i></i></div>", iconSize: [28, 28], iconAnchor: [14, 14] })
  });

  function openReadout() {
    if (window.innerWidth < 1240) {
      document.getElementById("side").classList.add("open");
      document.getElementById("dock").classList.remove("open");
    }
  }
  function selectCity(id, fly) {
    state.focus = { type: "city", id: id };
    state.chartDirty = true;
    state.dirty = true;
    const city = CITY_BY_ID[id];
    if (fly && city) map.flyTo([city.lat, city.lon], Math.max(map.getZoom(), 6.5), { duration: 0.7 });
    openReadout();
    paintScene();
  }

  map.on("click", function (e) {
    state.focus = {
      type: "point",
      lon: e.latlng.lng,
      lat: e.latlng.lat,
      name: "地图选点",
      prov: "任意地点",
      region: ""
    };
    state.chartDirty = true;
    state.dirty = true;
    openReadout();
    paintScene();
  });
  map.on("zoomend", syncZoomClass);
  function syncZoomClass() {
    const z = map.getZoom();
    ui.mapEl.classList.toggle("zoom-mid", z >= 5.6);
    ui.mapEl.classList.toggle("zoom-close", z >= 7.1);
  }

  const rainLayer = L.Layer.extend({
    onAdd: function (m) {
      this._map = m;
      this._canvas = L.DomUtil.create("canvas", "rain-layer");
      this._canvas.style.pointerEvents = "none";
      m.getPanes().overlayPane.appendChild(this._canvas);
      m.on("moveend zoomend resize", this._reset, this);
      this._reset();
    },
    onRemove: function (m) {
      m.getPanes().overlayPane.removeChild(this._canvas);
      m.off("moveend zoomend resize", this._reset, this);
    },
    _reset: function () {
      const size = this._map.getSize();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      this._dpr = dpr;
      this._canvas.width = Math.max(1, Math.round(size.x * dpr));
      this._canvas.height = Math.max(1, Math.round(size.y * dpr));
      this._canvas.style.width = size.x + "px";
      this._canvas.style.height = size.y + "px";
      L.DomUtil.setPosition(this._canvas, this._map.containerPointToLayerPoint([0, 0]));
      state.dirty = true;
    },
    paint: function (draw) {
      if (!this._canvas || state.mapMoving) return;
      L.DomUtil.setPosition(this._canvas, this._map.containerPointToLayerPoint([0, 0]));
      draw(this._canvas, this._dpr || 1);
    }
  });
  const rain = new rainLayer();
  rain.addTo(map);

  map.on("dragstart", function () { state.mapMoving = true; });
  map.on("moveend", function () { state.mapMoving = false; state.dirty = true; });

  function bilerp(grid, cols, rows, gx, gy) {
    if (cols < 2 || rows < 2) return 0;
    const x0 = clamp(Math.floor(gx), 0, cols - 2);
    const y0 = clamp(Math.floor(gy), 0, rows - 2);
    const tx = clamp(gx - x0, 0, 1);
    const ty = clamp(gy - y0, 0, 1);
    const i = y0 * cols + x0;
    return grid[i] * (1 - tx) * (1 - ty) + grid[i + 1] * tx * (1 - ty) + grid[i + cols] * (1 - tx) * ty + grid[i + cols + 1] * tx * ty;
  }

  function blurGrid(src, cols, rows) {
    const dst = new Float32Array(src.length);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        let acc = 0, w = 0;
        for (let dj = -1; dj <= 1; dj++) {
          const jj = j + dj;
          if (jj < 0 || jj >= rows) continue;
          for (let di = -1; di <= 1; di++) {
            const ii = i + di;
            if (ii < 0 || ii >= cols) continue;
            const k = (di === 0 && dj === 0) ? 4 : ((di === 0 || dj === 0) ? 2 : 1);
            acc += src[jj * cols + ii] * k;
            w += k;
          }
        }
        dst[j * cols + i] = acc / w;
      }
    }
    return dst;
  }

  function buildSquallSheet(p, field, fr) {
    const along0 = -fr.halfKm - 18;
    const along1 = fr.halfKm + 18;
    const lead0 = -116;
    const lead1 = 42;
    const da = 12;
    const dl = 8;
    const na = Math.ceil((along1 - along0) / da) + 1;
    const nl = Math.ceil((lead1 - lead0) / dl) + 1;
    const values = new Float32Array(na * nl);
    const sample = M.gridOut();
    let max = 0;
    let maxLon = fr.cLon;
    let maxLat = fr.cLat;
    for (let ia = 0; ia < na; ia++) {
      const along = along0 + ia * da;
      for (let il = 0; il < nl; il++) {
        const lead = lead0 + il * dl;
        const ll = M.squallPoint(fr, along, lead);
        const r = M.rain(ll[0], ll[1], p, field, { wind: false, out: sample });
        values[ia * nl + il] = r.total;
        if (r.total > max) { max = r.total; maxLon = ll[0]; maxLat = ll[1]; }
      }
    }
    return { along0: along0, lead0: lead0, da: da, dl: dl, na: na, nl: nl, values: values, max: max, maxLon: maxLon, maxLat: maxLat };
  }

  function drawMap(p, field) {
    rain.paint(function (canvas, dpr) {
      const ctx = canvas.getContext("2d");
      const size = map.getSize();
      const bounds = map.getBounds();
      const west = bounds.getWest(), east = bounds.getEast();
      const south = bounds.getSouth(), north = bounds.getNorth();
      const coarse = state.interacting || state.playing;
      const step = coarse ? 0.42 : 0.18;
      const cols = clamp(Math.round((east - west) / step), 32, coarse ? 52 : 120);
      const rows = clamp(Math.round((north - south) / step), 24, coarse ? 40 : 92);
      const out = M.gridOut();
      const grid = new Float32Array(cols * rows);
      const flux = state.layers.flux ? new Float32Array(cols * rows) : null;
      let max = -1, maxLon = west, maxLat = south;
      for (let j = 0; j < rows; j++) {
        const lat = north - (north - south) * (j / (rows - 1));
        for (let i = 0; i < cols; i++) {
          const lon = west + (east - west) * (i / (cols - 1));
          const r = M.rain(lon, lat, p, field, { wind: false, out: out });
          grid[j * cols + i] = r.total;
          if (flux) flux[j * cols + i] = r.flux;
          if (r.total > max) { max = r.total; maxLon = lon; maxLat = lat; }
        }
      }
      state.gridMax = { mm: Math.max(0, max), lon: maxLon, lat: maxLat };
      const stride = coarse ? 3 : 2;
      const ow = Math.max(2, Math.ceil(size.x / stride));
      const oh = Math.max(2, Math.ceil(size.y / stride));
      const frBand = field.squall;
      const squallOn = !!(state.layers.rain && frBand && frBand.amp > 0.12 && p.sql > 8);
      const squallSheet = squallOn ? buildSquallSheet(p, field, frBand) : null;
      if (squallSheet && squallSheet.max > state.gridMax.mm) {
        state.gridMax = { mm: squallSheet.max, lon: squallSheet.maxLon, lat: squallSheet.maxLat };
      }
      if (!drawMap.scratch) drawMap.scratch = document.createElement("canvas");
      const off = drawMap.scratch;
      off.width = ow;
      off.height = oh;
      const octx = off.getContext("2d");
      const img = octx.createImageData(ow, oh);
      const data = img.data;
      for (let y = 0; y < oh; y++) {
        const cssY = Math.min(size.y - 1, (y + 0.5) * stride);
        const lat = map.containerPointToLatLng(L.point(size.x * 0.5, cssY)).lat;
        const gy = (north - lat) / (north - south) * (rows - 1);
        for (let x = 0; x < ow; x++) {
          const lon = west + (east - west) * (x / (ow - 1));
          const gx = (lon - west) / (east - west) * (cols - 1);
          let R = 0, G = 0, B = 0, A = 0;
          if (flux) {
            const f = bilerp(flux, cols, rows, gx, gy);
            A = Math.min(100, f * 78);
            R = 64; G = 138; B = 186;
          }
          if (state.layers.rain) {
            let v = bilerp(grid, cols, rows, gx, gy);
            if (squallSheet && Math.abs(lat - frBand.cLat) < 4.4 && Math.abs(lon - frBand.cLon) < 6.8) {
              const band = M.squallOffset(lon, lat, frBand);
              const ga = (band.along - squallSheet.along0) / squallSheet.da;
              const gl = (band.lead - squallSheet.lead0) / squallSheet.dl;
              if (ga >= 0 && gl >= 0 && ga <= squallSheet.na - 1 && gl <= squallSheet.nl - 1) {
                v = bilerp(squallSheet.values, squallSheet.nl, squallSheet.na, gl, ga);
              }
            }
            const c = M.color(v);
            const aa = c[3] / 255;
            const ba = A / 255;
            const oa = aa + ba * (1 - aa);
            if (oa > 0) {
              R = (c[0] * aa + R * ba * (1 - aa)) / oa;
              G = (c[1] * aa + G * ba * (1 - aa)) / oa;
              B = (c[2] * aa + B * ba * (1 - aa)) / oa;
              A = oa * 255;
            }
          }
          const q = (y * ow + x) * 4;
          data[q] = R; data[q + 1] = G; data[q + 2] = B; data[q + 3] = A;
        }
      }
      octx.putImageData(img, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0, size.x, size.y);
      if (state.layers.iso) drawIsolines(ctx, grid, cols, rows, west, south, east, north);
      drawSystems(ctx, p, field, west, south, east, north);
    });
  }

  function toScreen(lon, lat) {
    const pt = map.latLngToContainerPoint([lat, lon]);
    return [pt.x, pt.y];
  }
  function pathOf(ctx, points) {
    if (!points || points.length < 2) return false;
    ctx.beginPath();
    for (let i = 0; i < points.length; i++) {
      const s = toScreen(points[i][0], points[i][1]);
      if (i === 0) ctx.moveTo(s[0], s[1]);
      else ctx.lineTo(s[0], s[1]);
    }
    return true;
  }
  function haloStroke(ctx, points, color, width, dash) {
    if (!pathOf(ctx, points)) return;
    ctx.setLineDash(dash || []);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = state.basemap === "dark" ? "rgba(8,10,12,.75)" : "rgba(255,255,255,.88)";
    ctx.lineWidth = width + 2.4;
    ctx.stroke();
    pathOf(ctx, points);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function ink() { return state.basemap === "dark" ? "#f4efe6" : "#1c1914"; }
  const labelQueue = [];
  function labelAt(ctx, lon, lat, text, opt) {
    const s = toScreen(lon, lat);
    if (s[0] < -40 || s[1] < -20 || s[0] > map.getSize().x + 40 || s[1] > map.getSize().y + 20) return;
    labelQueue.push({
      x: s[0] + 6,
      y: s[1] - 6,
      text: text,
      size: (opt && opt.size) || 12,
      weight: (opt && opt.weight) || 600,
      priority: (opt && opt.priority) || 1,
      strong: !!(opt && opt.strong)
    });
  }
  function flushLabels(ctx) {
    if (!labelQueue.length) return;
    labelQueue.sort(function (a, b) { return b.priority - a.priority; });
    const placed = [];
    ctx.textAlign = "left";
    ctx.lineJoin = "round";
    for (let i = 0; i < labelQueue.length; i++) {
      const lab = labelQueue[i];
      let x = lab.x;
      let y = lab.y;
      const nearX = lab.strong ? 78 : 62;
      const nearY = lab.strong ? 26 : 20;
      for (let n = 0; n < 7; n++) {
        let hit = false;
        for (let k = 0; k < placed.length; k++) {
          const p = placed[k];
          if (Math.abs(p.x - x) < nearX && Math.abs(p.y - y) < nearY) { hit = true; break; }
        }
        if (!hit) break;
        y -= 18;
        x += n % 2 ? 14 : -8;
      }
      placed.push({ x: x, y: y });
      ctx.font = lab.weight + " " + lab.size + "px PingFang SC, WenQuanYi Micro Hei, Microsoft YaHei, sans-serif";
      ctx.lineWidth = lab.strong ? 7 : 3.5;
      ctx.strokeStyle = "rgba(255,252,248,.96)";
      ctx.strokeText(lab.text, x, y);
      if (lab.strong) {
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = "rgba(24,14,12,.9)";
        ctx.strokeText(lab.text, x, y);
        ctx.fillStyle = lab.text === "阵风锋" ? "#163044" : "#9d1024";
      } else {
        ctx.fillStyle = ink();
      }
      ctx.fillText(lab.text, x, y);
    }
    labelQueue.length = 0;
  }

  function fillPath(ctx, points, color) {
    if (!pathOf(ctx, points)) return;
    ctx.fillStyle = color;
    ctx.fill();
  }
  function chevrons(ctx, points, color) {
    if (!points || points.length < 8) return;
    ctx.fillStyle = color;
    const every = Math.max(6, Math.floor(points.length / 9));
    for (let i = every; i < points.length - 2; i += every) {
      const a = toScreen(points[i][0], points[i][1]);
      const b = toScreen(points[Math.max(0, i - 2)][0], points[Math.max(0, i - 2)][1]);
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      ctx.beginPath();
      ctx.moveTo(a[0] + Math.cos(ang) * 2, a[1] + Math.sin(ang) * 2);
      ctx.lineTo(a[0] - Math.cos(ang - 0.5) * 10, a[1] - Math.sin(ang - 0.5) * 10);
      ctx.lineTo(a[0] - Math.cos(ang + 0.5) * 10, a[1] - Math.sin(ang + 0.5) * 10);
      ctx.fill();
    }
  }
  function drawShearTicks(ctx, points) {
    if (!points || points.length < 4) return;
    ctx.strokeStyle = "#8a5a28";
    ctx.lineWidth = 1.2;
    for (let i = 2; i < points.length - 1; i += 3) {
      const a = toScreen(points[i - 1][0], points[i - 1][1]);
      const b = toScreen(points[i][0], points[i][1]);
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const px = -Math.sin(ang);
      const py = Math.cos(ang);
      ctx.beginPath();
      ctx.moveTo(b[0] + px * 8, b[1] + py * 8);
      ctx.lineTo(b[0] - px * 8, b[1] - py * 8);
      ctx.stroke();
    }
  }
  function drawVortexMark(ctx, v, label) {
    ctx.beginPath();
    ctx.strokeStyle = "#c0392b";
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    const cos = Math.cos(v.lat * Math.PI / 180) || 0.8;
    for (let i = 0; i <= 34; i++) {
      const th = (i / 34) * Math.PI * 3.3;
      const rad = 0.1 + (i / 34) * (0.55 + v.w * 0.45);
      const lon = v.lon - (rad * Math.sin(th)) / cos;
      const lat = v.lat + rad * Math.cos(th);
      const s = toScreen(lon, lat);
      if (i === 0) ctx.moveTo(s[0], s[1]);
      else ctx.lineTo(s[0], s[1]);
    }
    ctx.stroke();
    labelAt(ctx, v.lon, v.lat + 0.55, label || "低涡");
  }

  function drawSystems(ctx, p, field, west, south, east, north) {
    labelQueue.length = 0;
    const geo = M.geometry(p, field);
    const dark = state.basemap === "dark";
    if (state.layers.topo) {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = dark ? "rgba(232,220,196,.7)" : "rgba(90,70,40,.75)";
      ctx.lineWidth = 1;
      geo.topo.forEach(function (z) {
        ctx.beginPath();
        for (let i = 0; i <= 36; i++) {
          const th = (i / 36) * Math.PI * 2;
          const s = toScreen(z.lon + Math.cos(th) * z.rx, z.lat + Math.sin(th) * z.ry);
          if (i === 0) ctx.moveTo(s[0], s[1]);
          else ctx.lineTo(s[0], s[1]);
        }
        ctx.stroke();
        labelAt(ctx, z.lon, z.lat, z.name);
      });
      ctx.restore();
    }
    if (state.layers.qinhuai) {
      haloStroke(ctx, geo.qinhuai, dark ? "rgba(220,220,220,.8)" : "rgba(70,70,70,.75)", 1.1, [2, 4]);
      labelAt(ctx, 113.2, 32.7, "秦岭—淮河线");
    }
    if (state.layers.systems) {
      if (geo.sth588.length) {
        fillPath(ctx, geo.sth588, dark ? "rgba(192,57,43,0.18)" : "rgba(176,48,36,0.14)");
        haloStroke(ctx, geo.sth588, "#c0392b", 2.3);
        chevrons(ctx, geo.sth588, "#8e241c");
      }
      if (geo.sth592.length) haloStroke(ctx, geo.sth592, "#922b21", 1.35);
      if (geo.sthCenter) {
        labelAt(ctx, geo.sthCenter[0], geo.sthCenter[1] + 0.35, "副高", { size: 16, weight: 700 });
        labelAt(ctx, geo.sthCenter[0], geo.sthCenter[1] - 0.55, "高");
      }
      if (geo.sthWest) labelAt(ctx, geo.sthWest[0], geo.sthWest[1], "西脊");
      (geo.troughContours || []).forEach(function (line) {
        haloStroke(ctx, line, dark ? "rgba(214,176,120,.8)" : "rgba(92,58,28,.78)", 1.15);
      });
      haloStroke(ctx, geo.trough, "#5c3314", 2.7);
      if (geo.trough.length > 2) {
        const mid = geo.trough[Math.floor(geo.trough.length * 0.58)];
        labelAt(ctx, mid[0] - 0.3, mid[1], "南支槽");
        labelAt(ctx, mid[0] + 2.4, mid[1] - 0.15, "槽前");
      }
      haloStroke(ctx, geo.shear, "#a56b32", 1.7, [2, 3]);
      drawShearTicks(ctx, geo.shear);
      if (geo.shear.length) labelAt(ctx, geo.shear[Math.floor(geo.shear.length / 2)][0], geo.shear[Math.floor(geo.shear.length / 2)][1], "切变线");
      if (geo.gust && geo.gust.length > 2) {
        haloStroke(ctx, geo.gust, "#24384a", 2.6, [9, 5]);
        const g = geo.gust[Math.floor(geo.gust.length * 0.22)];
        labelAt(ctx, g[0] + 0.95, g[1] - 0.15, "阵风锋", { size: 17, weight: 800, priority: 90, strong: true });
      }
      if (geo.squall && geo.squall.length > 2) {
        haloStroke(ctx, geo.squall, "#b01028", 4.4);
        const a = geo.squall[Math.floor(geo.squall.length * 0.78)];
        labelAt(ctx, a[0] - 0.85, a[1] + 0.45, "飑线", { size: 20, weight: 800, priority: 100, strong: true });
      }
      haloStroke(ctx, geo.cold, "#2f6fdb", 2.2);
      drawFrontSymbols(ctx, geo.cold, "cold");
      if (geo.cold.length) labelAt(ctx, geo.cold[Math.floor(geo.cold.length * 0.72)][0], geo.cold[Math.floor(geo.cold.length * 0.72)][1], "冷锋");
      haloStroke(ctx, geo.ncBand, "#1d6a8a", 2.3);
      if (geo.ncBand && geo.ncBand.length) {
        const mid = geo.ncBand[Math.floor(geo.ncBand.length * 0.55)];
        labelAt(ctx, mid[0], mid[1], "华北雨带");
      }
      haloStroke(ctx, geo.meiyu, "#7a4ea3", 2.4);
      drawFrontSymbols(ctx, geo.meiyu, "stationary");
      if (geo.meiyu.length) labelAt(ctx, geo.meiyu[Math.floor(geo.meiyu.length * 0.62)][0], geo.meiyu[Math.floor(geo.meiyu.length * 0.62)][1], "梅雨锋");
      geo.vortices.forEach(function (v) { drawVortexMark(ctx, v, "低涡"); });
      if (geo.mongo) drawVortexMark(ctx, geo.mongo, "蒙古气旋");
      if (geo.coldVortex) drawVortexMark(ctx, geo.coldVortex, "冷涡");
    }
    if (state.layers.jet && geo.ncJet && geo.ncJet.length > 2 && p.ncBand > 8) {
      haloStroke(ctx, geo.ncJet, "#c47b2b", 1.4);
      const tip = geo.ncJet[geo.ncJet.length - 1];
      labelAt(ctx, tip[0], tip[1], "急流");
    }
    if (state.layers.jet && p.llj > 8 && geo.jet.length > 2) {
      haloStroke(ctx, geo.jet, "#d0893a", 1.2 + p.llj / 28);
      const a = geo.jet[geo.jet.length - 2];
      const b = geo.jet[geo.jet.length - 1];
      const sa = toScreen(a[0], a[1]);
      const sb = toScreen(b[0], b[1]);
      const ang = Math.atan2(sb[1] - sa[1], sb[0] - sa[0]);
      ctx.beginPath();
      ctx.fillStyle = "#d0893a";
      ctx.moveTo(sb[0], sb[1]);
      ctx.lineTo(sb[0] - Math.cos(ang - 0.4) * 12, sb[1] - Math.sin(ang - 0.4) * 12);
      ctx.lineTo(sb[0] - Math.cos(ang + 0.4) * 12, sb[1] - Math.sin(ang + 0.4) * 12);
      ctx.fill();
      const mid = geo.jet[Math.floor(geo.jet.length * 0.55)];
      labelAt(ctx, mid[0], mid[1], "低空急流");
    }
    if (state.layers.wind) drawBarbs(ctx, p, field, west, south, east, north);
    flushLabels(ctx);
  }

  function drawFrontSymbols(ctx, points, kind) {
    if (!points || points.length < 2) return;
    let carry = 0;
    let n = 0;
    const spacing = 26;
    for (let i = 1; i < points.length; i++) {
      const a = toScreen(points[i - 1][0], points[i - 1][1]);
      const b = toScreen(points[i][0], points[i][1]);
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      let dist = spacing - carry;
      while (dist < len) {
        const t = dist / len;
        const x = a[0] + dx * t, y = a[1] + dy * t;
        const ang = Math.atan2(dy, dx);
        const px = -Math.sin(ang), py = Math.cos(ang);
        if (kind === "cold") {
          ctx.beginPath();
          ctx.fillStyle = "#2f6fdb";
          ctx.moveTo(x + px * 8, y + py * 8);
          ctx.lineTo(x + Math.cos(ang) * 5, y + Math.sin(ang) * 5);
          ctx.lineTo(x - Math.cos(ang) * 5, y - Math.sin(ang) * 5);
          ctx.fill();
        } else if (n % 2 === 0) {
          ctx.beginPath();
          ctx.fillStyle = "#2f6fdb";
          ctx.moveTo(x - px * 7, y - py * 7);
          ctx.lineTo(x + Math.cos(ang) * 4, y + Math.sin(ang) * 4);
          ctx.lineTo(x - Math.cos(ang) * 4, y - Math.sin(ang) * 4);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.fillStyle = "#c0392b";
          ctx.arc(x + px * 4, y + py * 4, 4.5, Math.atan2(py, px) - 1.2, Math.atan2(py, px) + 1.2);
          ctx.fill();
        }
        n += 1;
        dist += spacing;
      }
      carry = len - (dist - spacing);
      if (carry < 0) carry = 0;
    }
  }

  function drawBarbs(ctx, p, field, west, south, east, north) {
    const step = map.getSize().x < 760 ? 2.6 : 1.85;
    ctx.lineWidth = 1.15;
    ctx.strokeStyle = state.basemap === "dark" ? "#e7f2f8" : "#1c2430";
    ctx.fillStyle = ctx.strokeStyle;
    for (let lat = Math.ceil(south / step) * step; lat < north; lat += step) {
      for (let lon = Math.ceil(west / step) * step; lon < east; lon += step) {
        if (lat < 17 || lat > 53.5 || lon < 97 || lon > 127) continue;
        const w = M.windAt(lon, lat, p, field);
        const s = toScreen(lon, lat);
        drawBarb(ctx, s[0], s[1], w.u, w.v);
      }
    }
  }

  function drawBarb(ctx, x, y, u, v) {
    const spd = Math.hypot(u, v);
    if (spd < 1.2) {
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    const ang = Math.atan2(-v, u) + Math.PI;
    const len = 18;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    const ux = Math.cos(ang), uy = Math.sin(ang);
    const px = -uy, py = ux;
    let remain = spd;
    let place = 0;
    while (remain >= 18) {
      const bx = x2 - ux * place, by = y2 - uy * place;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + px * 8 - ux * 6, by + py * 8 - uy * 6);
      ctx.lineTo(bx - ux * 6, by - uy * 6);
      ctx.closePath();
      ctx.fill();
      place += 7;
      remain -= 20;
    }
    while (remain >= 3.5) {
      const bx = x2 - ux * place, by = y2 - uy * place;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + px * 8 - ux * 3, by + py * 8 - uy * 3);
      ctx.stroke();
      place += 4;
      remain -= 4;
    }
    if (remain >= 1.6) {
      const bx = x2 - ux * place, by = y2 - uy * place;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + px * 4.5 - ux * 2, by + py * 4.5 - uy * 2);
      ctx.stroke();
    }
  }

  function drawIsolines(ctx, grid, cols, rows, west, south, east, north) {
    [16, 30, 50, 100].forEach(function (level) {
      ctx.beginPath();
      ctx.lineWidth = level >= 100 ? 1.6 : (level >= 50 ? 1.4 : 1);
      ctx.strokeStyle = level >= 100 ? "rgba(255,236,250,.95)" : (level >= 50 ? "rgba(90,20,20,.8)" : "rgba(40,40,40,.55)");
      let count = 0;
      for (let j = 0; j < rows - 1; j++) {
        for (let i = 0; i < cols - 1; i++) {
          const v00 = grid[j * cols + i];
          const v10 = grid[j * cols + i + 1];
          const v11 = grid[(j + 1) * cols + i + 1];
          const v01 = grid[(j + 1) * cols + i];
          let idx = 0;
          if (v00 >= level) idx |= 1;
          if (v10 >= level) idx |= 2;
          if (v11 >= level) idx |= 4;
          if (v01 >= level) idx |= 8;
          const pairs = ISO_CASES[idx];
          if (!pairs) continue;
          for (let k = 0; k < pairs.length; k++) {
            const a = edgePoint(i, j, pairs[k][0], level, v00, v10, v11, v01, cols, rows, west, south, east, north);
            const b = edgePoint(i, j, pairs[k][1], level, v00, v10, v11, v01, cols, rows, west, south, east, north);
            const sa = toScreen(a[0], a[1]);
            const sb = toScreen(b[0], b[1]);
            ctx.moveTo(sa[0], sa[1]);
            ctx.lineTo(sb[0], sb[1]);
            count++;
          }
        }
      }
      if (count) ctx.stroke();
    });
  }

  function edgePoint(i, j, edge, level, v00, v10, v11, v01, cols, rows, west, south, east, north) {
    const vals = [v00, v10, v11, v01, v00];
    const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1], [i, j]];
    const e0 = [0, 1, 2, 3][edge];
    const a = corners[e0], b = corners[e0 + 1];
    const va = vals[e0], vb = vals[e0 + 1];
    const t = clamp((level - va) / ((vb - va) || 1e-6), 0, 1);
    const gi = a[0] + (b[0] - a[0]) * t;
    const gj = a[1] + (b[1] - a[1]) * t;
    return [
      west + (east - west) * (gi / (cols - 1)),
      north - (north - south) * (gj / (rows - 1))
    ];
  }

  function updateCities(p, field) {
    const z = map.getZoom();
    let bestRank = [];
    for (let i = 0; i < SOUTH_CITIES.length; i++) {
      const city = SOUTH_CITIES[i];
      const r = M.rain(city.lon, city.lat, p, field, { wind: false });
      const marker = markers[city.id];
      const el = marker && marker.getElement();
      if (el) {
        const dot = el.querySelector("i");
        const name = el.querySelector("b");
        const c = M.color(Math.max(r.total, 0.3));
        const fill = r.total < 0.1 ? "#d9e2ea" : "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";
        if (dot && dot._fill !== fill) { dot.style.background = fill; dot._fill = fill; }
        const showNum = (city.tier === 1 && z >= 6) || z >= 7.1;
        const text = showNum ? city.name + " " + r.total.toFixed(0) : city.name;
        if (name && name._text !== text) { name.textContent = text; name._text = text; }
        el.querySelector(".city").classList.toggle("on", state.focus.type === "city" && state.focus.id === city.id);
      }
      bestRank.push({ city: city, mm: r.total, dominant: r.dominant });
    }
    bestRank.sort(function (a, b) { return b.mm - a.mm; });
    const rank = document.getElementById("rank");
    const top = bestRank.slice(0, 8);
    const sig = top.map(function (row) { return row.city.id + ":" + row.mm.toFixed(0); }).join("|") + state.focus.type + (state.focus.id || "");
    if (rank._sig !== sig) {
      rank._sig = sig;
      rank.innerHTML = top.map(function (row) {
        const on = state.focus.type === "city" && state.focus.id === row.city.id ? " on" : "";
        return "<li><button type='button' class='" + on + "' data-id='" + row.city.id + "'><span>" + row.city.name + "</span><span>" + row.mm.toFixed(1) + "</span></button></li>";
      }).join("");
      rank.querySelectorAll("button").forEach(function (btn) {
        btn.addEventListener("click", function () { selectCity(btn.dataset.id, false); });
      });
    }
  }

  function updateInspector(p, field) {
    const pt = focusPoint();
    const full = M.rain(pt.lon, pt.lat, p, field);
    document.getElementById("placeName").textContent = pt.name;
    document.getElementById("placeMeta").textContent = (pt.prov || "选点") + (pt.region ? " · " + pt.region : "") + "  " + pt.lat.toFixed(2) + "°N " + pt.lon.toFixed(2) + "°E";
    document.getElementById("placeMm").textContent = full.total.toFixed(1);
    const cat = document.getElementById("placeCat");
    cat.textContent = M.category(full.total);
    const col = M.color(Math.max(full.total, 0.4));
    cat.style.background = full.total < 0.1 ? "#d7d1c6" : "rgb(" + col[0] + "," + col[1] + "," + col[2] + ")";
    document.getElementById("placeWind").textContent = "示意风 " + M.windText(full.wind.u, full.wind.v);
    const locusName = document.getElementById("locusName");
    const locusMm = document.getElementById("locusMm");
    if (locusName) locusName.textContent = pt.name;
    if (locusMm) locusMm.textContent = full.total.toFixed(1) + " 毫米/小时";
    const why = document.getElementById("placeWhy");
    why.textContent = full.total < 0.1
      ? "这里目前几乎没有降水。"
      : "主导系统是" + M.dominantLabel(full.dominant) + (full.suppress > 0.45 ? "，同时受到副高主体抑制。" : "。");
    const entries = M.PART_LABELS.map(function (pair) {
      return { key: pair[0], label: pair[1], v: full.parts[pair[0]] || 0 };
    }).filter(function (d) { return d.v >= 0.15; }).sort(function (a, b) { return b.v - a.v; });
    const maxPart = entries.length ? entries[0].v : 1;
    const partsEl = document.getElementById("parts");
    const partsSig = entries.map(function (d) { return d.key + d.v.toFixed(0); }).join("|");
    if (partsEl._sig !== partsSig) {
      partsEl._sig = partsSig;
      partsEl.innerHTML = entries.map(function (d) {
        return "<div class='part'><span>" + d.label + "</span><b style='width:" + Math.max(6, d.v / maxPart * 100) + "%'></b><i>" + d.v.toFixed(1) + "</i></div>";
      }).join("") || "<p class='fine'>各系统在这里的贡献都很小。</p>";
    }
    if (!map.hasLayer(probeMarker)) probeMarker.addTo(map);
    probeMarker.setLatLng([pt.lat, pt.lon]);
    if (state.chartDirty && !state.interacting) {
      state.series = M.series(p, pt.lon, pt.lat, state.duration, 1, state.seed);
      state.chartDirty = false;
    }
    drawChart(state.series, state.t, state.duration);
  }

  function drawChart(series, t, duration) {
    const canvas = document.getElementById("chart");
    if (!canvas) return;
    const w = canvas.clientWidth || 300;
    if (w < 20) return;
    const h = 148;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const pad = { l: 32, r: 8, t: 12, b: 22 };
    let ymax = 10;
    for (let i = 0; i < series.length; i++) ymax = Math.max(ymax, series[i].mm);
    const steps = [10, 15, 20, 30, 40, 60, 80, 100, 120];
    for (let i = 0; i < steps.length; i++) { if (steps[i] >= ymax) { ymax = steps[i]; break; } }
    ctx.strokeStyle = "rgba(214,186,122,.25)";
    ctx.fillStyle = "#b7b0a2";
    ctx.font = "11px sans-serif";
    ctx.textAlign = "right";
    [0, 0.5, 1].forEach(function (g) {
      const y = pad.t + (1 - g) * (h - pad.t - pad.b);
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(w - pad.r, y);
      ctx.stroke();
      ctx.fillText(String(Math.round(ymax * g)), pad.l - 4, y + 3);
    });
    if (!series.length) return;
    function xOf(tt) { return pad.l + (tt / Math.max(duration, 1)) * (w - pad.l - pad.r); }
    function yOf(mm) { return pad.t + (1 - mm / ymax) * (h - pad.t - pad.b); }
    ctx.beginPath();
    series.forEach(function (pt, i) {
      const x = xOf(pt.t), y = yOf(pt.mm);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.lineTo(xOf(series[series.length - 1].t), yOf(0));
    ctx.lineTo(xOf(series[0].t), yOf(0));
    ctx.closePath();
    ctx.fillStyle = "rgba(198,161,90,.18)";
    ctx.fill();
    ctx.beginPath();
    series.forEach(function (pt, i) {
      const x = xOf(pt.t), y = yOf(pt.mm);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = "#e7c98a";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    const x = xOf(t);
    ctx.beginPath();
    ctx.moveTo(x, pad.t);
    ctx.lineTo(x, h - pad.b);
    ctx.strokeStyle = "#f6f1e7";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#b7b0a2";
    ctx.textAlign = "left";
    ctx.fillText("0h", pad.l, h - 6);
    ctx.textAlign = "right";
    ctx.fillText(duration + "h", w - pad.r, h - 6);
  }

  function updateStory(p, field) {
    const points = [];
    for (let i = 0; i < SOUTH_CITIES.length; i++) {
      const c = SOUTH_CITIES[i];
      if (c.tier <= 2) points.push(c);
    }
    const story = M.summarize(p, field, points);
    state.story = story;
    setText(ui.storyTitle, story.headline);
    setText(ui.storyDetail, " " + story.detail);
    const g = state.gridMax;
    let where = "";
    if (g) {
      let nearest = null, best = 1.3;
      for (let i = 0; i < SOUTH_CITIES.length; i++) {
        const c = SOUTH_CITIES[i];
        const d = Math.hypot(c.lon - g.lon, c.lat - g.lat);
        if (d < best) { best = d; nearest = c; }
      }
      where = nearest ? nearest.name + "附近" : g.lat.toFixed(1) + "°N";
      setText(ui.maxBadge, "画面最大 " + g.mm.toFixed(1) + " 毫米/小时 · " + where);
    }
    const stage = field.life == null ? "" : (field.life > 0.82 ? "旺盛" : field.life > 0.48 ? "维持" : "衰减");
    let sqlBit = "";
    if (p.sql > 5 && field.squall) {
      const fr = field.squall;
      sqlBit = fr.amp > 0.08
        ? " · 飑线 " + fr.cLon.toFixed(1) + "°E"
        : (fr.age < 0 ? " · 飑线午后" : " · 飑线已减弱");
    }
    setText(ui.facts,
      "冷锋 " + field.frontLat.toFixed(1) + "°N · 梅雨锋 " + field.meiyuLat.toFixed(1) + "°N · 南支槽 " +
      field.troughLon.toFixed(1) + "°E · 副高西脊 " + field.sthWest.toFixed(1) + "°E · 低涡 " +
      field.vortices[0].lon.toFixed(1) + "°E" + sqlBit + (stage ? " · 雨势" + stage : ""));
  }

  function updateChrome() {
    const phaseText = { idle: "待模拟", playing: "模拟中", paused: "已暂停", done: "模拟完成" };
    setText(ui.phase, phaseText[state.phase] || "待模拟");
    const phaseClass = "pill " + state.phase;
    if (ui.phase.className !== phaseClass) ui.phase.className = phaseClass;
    setText(ui.clock, M.clockLabel(state.params, state.t));
    setText(ui.lead, "T+" + state.t.toFixed(1) + " h");
    setText(ui.scrubNow, "T+" + state.t.toFixed(1) + " h");
    setText(ui.scrubEnd, state.duration + " h");
    const durationMax = String(state.duration);
    if (ui.timeRange.max !== durationMax) ui.timeRange.max = durationMax;
    if (!state.scrubbing && document.activeElement !== ui.timeRange) {
      if (Math.abs(Number(ui.timeRange.value) - state.t) > 0.05) ui.timeRange.value = String(state.t);
    }
    setText(ui.start, (state.started || state.phase === "done") ? "重新模拟" : "开始模拟");
    setText(ui.pause, state.playing ? "暂停" : (state.phase === "done" ? "重播" : "播放"));
    setText(ui.play, state.playing ? "Ⅱ" : "▶");
    const playLabel = state.playing ? "暂停" : "播放";
    if (ui.play.getAttribute("aria-label") !== playLabel) ui.play.setAttribute("aria-label", playLabel);
    const tabPlay = document.getElementById("tabPlay");
    if (tabPlay) setText(tabPlay, state.playing ? "暂停" : "开始");
    const tag = document.getElementById("runTag");
    if (tag) setText(tag, state.run ? "第 " + state.run + " 次演算" : "预览");
    const season = document.getElementById("seasonNote");
    if (!season) {
      const clockGroup = ui.controls.querySelectorAll(".group");
      const last = clockGroup[clockGroup.length - 1];
      if (last) {
        const p = document.createElement("p");
        p.id = "seasonNote";
        p.className = "fine";
        last.appendChild(p);
      }
    }
    const note = document.getElementById("seasonNote");
    if (note) setText(note, "季节背景：" + M.seasonName(state.params.month) + "。它只轻微改水汽，雨带位置仍由各系统的数值决定。");
  }

  function startFresh() {
    state.seed = (Math.random() * 0x7fffffff) | 0 || 1;
    state.run += 1;
    state.t = 0;
    state.playing = true;
    state.phase = "playing";
    state.started = true;
    state.dirty = true;
    state.chartDirty = true;
    updateChrome();
    paintScene();
    showToast("第 " + state.run + " 次演算。大形势照你的设置，雨核和各城雨量已重新抽取。");
  }
  function togglePlay() {
    if (!state.playing && (state.phase === "done" || state.t >= state.duration - 0.05)) {
      startFresh();
      return;
    }
    if (!state.playing && state.phase === "idle" && state.t <= 0.05) {
      startFresh();
      return;
    }
    state.playing = !state.playing;
    state.phase = state.playing ? "playing" : "paused";
    if (state.playing) state.started = true;
    state.dirty = true;
    updateChrome();
  }

  ui.start.addEventListener("click", startFresh);
  ui.pause.addEventListener("click", togglePlay);
  ui.play.addEventListener("click", togglePlay);
  ui.timeRange.addEventListener("pointerdown", function () {
    state.scrubbing = true;
    if (state.playing) { state.playing = false; state.phase = "paused"; }
  });
  ui.timeRange.addEventListener("input", function () {
    state.t = Number(ui.timeRange.value);
    state.dirty = true;
    if (state.phase === "idle") state.phase = "paused";
  });
  ui.timeRange.addEventListener("pointerup", function () { state.scrubbing = false; });
  ui.timeRange.addEventListener("change", function () { state.scrubbing = false; });
  const locusBtn = document.getElementById("locus");
  if (locusBtn) locusBtn.addEventListener("click", openReadout);
  document.getElementById("cityToggle").addEventListener("click", function () {
    document.getElementById("side").classList.toggle("open");
  });
  document.getElementById("tabbar").addEventListener("click", function (e) {
    const btn = e.target.closest("button");
    if (!btn) return;
    const tab = btn.dataset.tab;
    const dock = document.getElementById("dock");
    const side = document.getElementById("side");
    if (tab === "play") { togglePlay(); return; }
    if (tab === "params") {
      const open = !dock.classList.contains("open");
      dock.classList.toggle("open", open);
      side.classList.remove("open");
    } else {
      const open = !side.classList.contains("open");
      side.classList.toggle("open", open);
      dock.classList.remove("open");
      state.chartDirty = true;
    }
  });
  document.addEventListener("keydown", function (e) {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (e.code === "Space") { e.preventDefault(); togglePlay(); }
    if (e.code === "ArrowRight") { state.t = Math.min(state.duration, state.t + 1); state.dirty = true; }
    if (e.code === "ArrowLeft") { state.t = Math.max(0, state.t - 1); state.dirty = true; }
  });
  window.addEventListener("resize", function () {
    map.invalidateSize();
    state.dirty = true;
    state.chartDirty = true;
  });

  let last = performance.now();
  let lastPaint = 0;
  let paintQueued = false;
  function schedulePaint(now) {
    if (paintQueued || state.mapMoving || !state.dirty) return;
    const gap = state.playing ? 180 : 0;
    if (now - lastPaint < gap) return;
    paintQueued = true;
    setTimeout(function () {
      paintQueued = false;
      if (state.mapMoving || !state.dirty) return;
      lastPaint = performance.now();
      paintScene();
    }, 0);
  }
  function frame(now) {
    const dt = Math.min(0.12, (now - last) / 1000);
    last = now;
    if (state.playing && !state.scrubbing) {
      state.t = Math.min(state.duration, state.t + dt * state.speed);
      if (state.t >= state.duration - 0.02) {
        state.t = state.duration;
        state.playing = false;
        state.phase = "done";
      }
      state.dirty = true;
    }
    updateChrome();
    schedulePaint(now);
    requestAnimationFrame(frame);
  }

  function updateGroupStatus(p, field) {
    const text = {
      sth: "西脊 " + field.sthWest.toFixed(0) + "°E",
      cold: "锋 " + field.frontLat.toFixed(0) + "°N",
      trough: "槽 " + field.troughLon.toFixed(0) + "°E",
      meiyu: "雨带 " + field.meiyuLat.toFixed(0) + "°N",
      conv: field.diurnalConv > 0.55 ? "午后雨团" : "此刻偏弱",
      monsoon: field.nocturnal > 0.7 ? "夜间偏强" : "急流轴",
      shear: "低涡 " + field.vortices[0].lon.toFixed(0) + "°E",
      sql: (function () {
        const fr = field.squall;
        if (!fr || p.sql < 3) return "未设";
        if (fr.amp < 0.08) return fr.age < 0 ? "午后起步" : "已减弱";
        return fr.cLon.toFixed(0) + "°E " + fr.cLat.toFixed(0) + "°N";
      })(),
      north: "雨带 " + field.ncLat.toFixed(0) + "°N",
      moist: "水汽 " + Math.round(p.moisture),
      clock: M.seasonName(p.month)
    };
    document.querySelectorAll("[data-status]").forEach(function (el) {
      const next = text[el.dataset.status] || "";
      if (el.textContent !== next) el.textContent = next;
    });
  }
  function paintScene() {
    if (!map.getSize || map.getSize().x < 30) return;
    const p = M.normalize(state.params);
    try {
      const field = M.prepare(p, state.t, state.seed);
      drawMap(p, field);
      updateCities(p, field);
      updateInspector(p, field);
      updateStory(p, field);
      updateGroupStatus(p, field);
    } catch (err) {
      console.error(err);
      if (!paintScene._told) { showToast("画面绘制时出错，请刷新后再试。"); paintScene._told = true; }
    }
    state.dirty = false;
  }

  buildControls();
  buildLayers();
  buildInspector();
  drawLegend();
  applyPreset("meiyu");
  setBasemap("terrain");
  addVectors();
  addCities();
  applyVectorVisibility();
  map.fitBounds(FULL_BOUNDS, { padding: [24, 24], animate: false });
  syncZoomClass();
  state.dirty = true;
  requestAnimationFrame(frame);
})();
