(function () {
  "use strict";

  const STORAGE_KEY = "trinktracker_entries_v1";
  const METRIC_STORAGE_KEY = "trinktracker_metric_v1";
  const VALID_TYPES = new Set(["drink", "urine", "salt"]);
  const VALID_METRICS = new Set(["drink", "urine", "diff", "salt"]);
  const METRIC_META = {
    drink: { axis: "ml", color: "#1d4ed8" },
    urine: { axis: "ml", color: "#b45309" },
    diff:  { axis: "± ml", color: "#0f766e" },
    salt:  { axis: "g", color: "#be185d" }
  };
  const MONTH_NAMES = [
    "Januar", "Februar", "März", "April", "Mai", "Juni",
    "Juli", "August", "September", "Oktober", "November", "Dezember"
  ];
  const WEEKDAY_SHORT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

  const TYPE_CONFIG = {
    drink: {
      label: "Trinken",
      icon: "💧",
      unit: "ml",
      presets: [100, 200, 300, 400, 500, 1000],
      step: 50,
      defaultCustom: 250,
      min: 10,
      max: 3000,
      accent: "#2563eb",
      stops: [
        { val: 100, rgb: [186, 230, 253] },  // #bae6fd
        { val: 200, rgb: [96, 165, 250] },   // #60a5fa
        { val: 300, rgb: [37, 99, 235] },    // #2563eb
        { val: 400, rgb: [29, 78, 216] },    // #1d4ed8
        { val: 500, rgb: [30, 58, 138] },    // #1e3a8a
        { val: 1000, rgb: [15, 23, 72] }     // #0f1748
      ]
    },
    urine: {
      label: "Klo",
      icon: "●",
      unit: "ml",
      presets: [100, 200, 300, 400, 500],
      step: 50,
      defaultCustom: 250,
      min: 10,
      max: 3000,
      accent: "#d97706",
      stops: [
        { val: 100, rgb: [254, 240, 138] }, // #fef08a
        { val: 200, rgb: [250, 204, 21] },  // #facc15
        { val: 300, rgb: [245, 158, 11] },  // #f59e0b
        { val: 400, rgb: [217, 119, 6] },   // #d97706
        { val: 500, rgb: [146, 64, 14] }    // #92400e
      ]
    },
    salt: {
      label: "Salz",
      icon: "◆",
      unit: "g",
      presets: [0.5, 1, 2, 3, 5],
      step: 0.5,
      defaultCustom: 1.5,
      min: 0.1,
      max: 30,
      accent: "#db2777",
      stops: [
        { val: 0.5, rgb: [251, 207, 232] }, // #fbcfe8
        { val: 1, rgb: [244, 114, 182] },   // #f472b6
        { val: 2, rgb: [219, 39, 119] },    // #db2777
        { val: 3, rgb: [190, 24, 93] },     // #be185d
        { val: 5, rgb: [131, 24, 67] }      // #831843
      ]
    }
  };

  // App state
  let entries = loadEntries();
  let selectedMetric = loadSelectedMetric();
  let visibleDays = computeInitialVisibleDays();
  let lastAction = null;
  let toastTimer = null;

  // Quick-entry sheet state
  const entryState = {
    open: false,
    editId: null,
    dateKey: "",
    type: "drink",
    minutes: 720,
    multiMode: false,
    lastManualMinutes: 720
  };

  // Day-detail sheet state
  let openDayKey = null;

  // DOM references
  const axisTotalLabel = document.getElementById("axisTotalLabel");
  const timelineList = document.getElementById("timelineList");
  const loadMoreBtn = document.getElementById("loadMoreBtn");
  const quickDockGrid = document.getElementById("quickDockGrid");

  const toastEl = document.getElementById("toast");
  const toastTextEl = document.getElementById("toastText");
  const toastUndoBtn = document.getElementById("toastUndoBtn");

  // Entry sheet DOM
  const entryBackdrop = document.getElementById("entryBackdrop");
  const entryTitle = document.getElementById("entryTitle");
  const entryDateLabel = document.getElementById("entryDateLabel");
  const multiModeBtn = document.getElementById("multiModeBtn");
  const entryCloseBtn = document.getElementById("entryCloseBtn");
  const typeSwitch = document.getElementById("typeSwitch");
  const timeDisplay = document.getElementById("timeDisplay");
  const nativeTimeInput = document.getElementById("nativeTimeInput");
  const timeNowBtn = document.getElementById("timeNowBtn");
  const timeScrubber = document.getElementById("timeScrubber");
  const scrubberFill = document.getElementById("scrubberFill");
  const scrubberThumb = document.getElementById("scrubberThumb");
  const amountPresetsEl = document.getElementById("amountPresets");
  const customAmountInput = document.getElementById("customAmountInput");
  const customUnitLabel = document.getElementById("customUnitLabel");
  const customMinusBtn = document.getElementById("customMinusBtn");
  const customPlusBtn = document.getElementById("customPlusBtn");
  const customSaveBtn = document.getElementById("customSaveBtn");
  const entryDeleteBtn = document.getElementById("entryDeleteBtn");

  // Day detail sheet DOM
  const dayBackdrop = document.getElementById("dayBackdrop");
  const daySheetTitle = document.getElementById("daySheetTitle");
  const daySheetSummary = document.getElementById("daySheetSummary");
  const dayEntriesList = document.getElementById("dayEntriesList");
  const dayCloseBtn = document.getElementById("dayCloseBtn");
  const dayAddDrinkBtn = document.getElementById("dayAddDrinkBtn");
  const dayAddUrineBtn = document.getElementById("dayAddUrineBtn");
  const dayAddSaltBtn = document.getElementById("dayAddSaltBtn");

  // Menu sheet DOM
  const menuBtn = document.getElementById("menuBtn");
  const menuBackdrop = document.getElementById("menuBackdrop");
  const menuCloseBtn = document.getElementById("menuCloseBtn");
  const drinkScalePreview = document.getElementById("drinkScalePreview");
  const urineScalePreview = document.getElementById("urineScalePreview");
  const saltScalePreview = document.getElementById("saltScalePreview");
  const exportCsvBtn = document.getElementById("exportCsvBtn");
  const checkUpdateBtn = document.getElementById("checkUpdateBtn");
  const exportJsonBtn = document.getElementById("exportJsonBtn");
  const importJsonInput = document.getElementById("importJsonInput");
  const loadDemoBtn = document.getElementById("loadDemoBtn");
  const clearAllBtn = document.getElementById("clearAllBtn");

  /* ==================== FORMATTING & DATE HELPERS ==================== */
  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function formatNumberDE(num) {
    const rounded = Math.round(num * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(".", ",");
  }

  function formatAmountWithUnit(type, amount) {
    const cfg = TYPE_CONFIG[type] || TYPE_CONFIG.drink;
    return `${formatNumberDE(amount)} ${cfg.unit}`;
  }

  function dateToKey(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function keyToDate(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function getOffsetDateKey(daysAgo) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - daysAgo);
    return dateToKey(d);
  }

  function getCurrentMinutes() {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  }

  function formatMinutes(mins) {
    const clamped = Math.max(0, Math.min(1439, Math.round(mins)));
    const h = Math.floor(clamped / 60);
    const m = clamped % 60;
    return `${pad2(h)}:${pad2(m)}`;
  }

  function parseTimeString(str) {
    if (!str || !str.includes(":")) return null;
    const [h, m] = str.split(":").map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return Math.max(0, Math.min(1439, h * 60 + m));
  }

  function formatShortDate(key) {
    const d = keyToDate(key);
    return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.`;
  }

  function formatDayLabel(key) {
    const todayKey = getOffsetDateKey(0);
    const yesterdayKey = getOffsetDateKey(1);
    const dayBeforeKey = getOffsetDateKey(2);
    const short = formatShortDate(key);
    if (key === todayKey) return `Heute, ${short}`;
    if (key === yesterdayKey) return `Gestern, ${short}`;
    if (key === dayBeforeKey) return `Vorgestern, ${short}`;
    const d = keyToDate(key);
    return `${WEEKDAY_SHORT[d.getDay()]}, ${pad2(d.getDate())}. ${MONTH_NAMES[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;
  }

  function formatFullDate(key) {
    const d = keyToDate(key);
    const prefix =
      key === getOffsetDateKey(0)
        ? "Heute · "
        : key === getOffsetDateKey(1)
        ? "Gestern · "
        : key === getOffsetDateKey(2)
        ? "Vorgestern · "
        : "";
    return `${prefix}${WEEKDAY_SHORT[d.getDay()]}, ${pad2(d.getDate())}. ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
  }

  /* ==================== COLOR INTERPOLATION ==================== */
  function getRgbForAmount(type, amount) {
    const cfg = TYPE_CONFIG[type] || TYPE_CONFIG.drink;
    const stops = cfg.stops;
    const v = Math.max(stops[0].val, Number(amount) || stops[0].val);
    if (v <= stops[0].val) {
      return stops[0].rgb;
    }
    const last = stops[stops.length - 1];
    if (v >= last.val) {
      return last.rgb;
    }
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (v >= a.val && v <= b.val) {
        const t = (v - a.val) / (b.val - a.val);
        return [
          Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * t),
          Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * t),
          Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * t)
        ];
      }
    }
    return last.rgb;
  }

  function getColorForAmount(type, amount) {
    return `rgb(${getRgbForAmount(type, amount).join(",")})`;
  }

  function getFadeGradientForAmount(type, amount) {
    const [r, g, b] = getRgbForAmount(type, amount);
    return `linear-gradient(to right, rgba(${r},${g},${b},1) 0%, rgba(${r},${g},${b},1) 12%, rgba(${r},${g},${b},0.65) 38%, rgba(${r},${g},${b},0.22) 72%, rgba(${r},${g},${b},0) 100%)`;
  }

  function getTextColorForAmount(type, amount) {
    if (type === "drink") {
      return amount <= 200 ? "#0c4a6e" : "#ffffff";
    }
    if (type === "urine") {
      return amount <= 300 ? "#451a03" : "#ffffff";
    }
    return amount <= 1 ? "#831843" : "#ffffff";
  }

  /* ==================== STORAGE ==================== */
  function loadSelectedMetric() {
    try {
      const saved = localStorage.getItem(METRIC_STORAGE_KEY);
      if (saved && VALID_METRICS.has(saved)) return saved;
    } catch {
      // Ignore storage errors
    }
    return "diff";
  }

  function saveSelectedMetric(metric) {
    selectedMetric = metric;
    try {
      localStorage.setItem(METRIC_STORAGE_KEY, metric);
    } catch {
      // Ignore storage errors
    }
  }

  function loadEntries() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (e) =>
          e &&
          typeof e.id === "string" &&
          typeof e.date === "string" &&
          VALID_TYPES.has(e.type) &&
          typeof e.minutes === "number" &&
          typeof e.amount === "number"
      );
    } catch {
      return [];
    }
  }

  function saveEntries() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch {
      showToast("Speicher voll – bitte Backup exportieren", false);
    }
  }

  function computeInitialVisibleDays() {
    let minDays = 31;
    if (entries.length > 0) {
      const today = keyToDate(getOffsetDateKey(0));
      let oldest = today;
      for (const e of entries) {
        const d = keyToDate(e.date);
        if (d < oldest) oldest = d;
      }
      const diff = Math.ceil((today - oldest) / 86400000) + 5;
      if (diff > minDays) minDays = diff;
    }
    return minDays;
  }

  function generateId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  /* ==================== RENDERING ==================== */
  function groupEntriesByDate() {
    const map = new Map();
    for (const e of entries) {
      if (!map.has(e.date)) map.set(e.date, []);
      map.get(e.date).push(e);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.minutes - b.minutes);
    }
    return map;
  }

  function renderTimeline(flashDateKey) {
    const byDate = groupEntriesByDate();
    const todayKey = getOffsetDateKey(0);
    const yesterdayKey = getOffsetDateKey(1);
    const nowPct = (getCurrentMinutes() / 1440) * 100;

    const metricInfo = METRIC_META[selectedMetric] || METRIC_META.diff;
    axisTotalLabel.textContent = metricInfo.axis;
    axisTotalLabel.style.color = metricInfo.color;

    const frag = document.createDocumentFragment();
    let prevMonthKey = "";

    for (let i = 0; i < visibleDays; i++) {
      const key = getOffsetDateKey(i);
      const dateObj = keyToDate(key);
      const monthKey = `${dateObj.getFullYear()}-${dateObj.getMonth()}`;

      if (monthKey !== prevMonthKey) {
        if (i > 0) {
          const divider = document.createElement("div");
          divider.className = "month-divider";
          divider.innerHTML = `<span class="month-divider-label">${MONTH_NAMES[dateObj.getMonth()]} ${dateObj.getFullYear()}</span><span class="month-divider-line"></span>`;
          frag.appendChild(divider);
        }
        prevMonthKey = monthKey;
      }

      const dayItems = byDate.get(key) || [];
      let drinkSum = 0;
      let urineSum = 0;
      let saltSum = 0;

      const row = document.createElement("div");
      row.className = "day-row";
      row.dataset.date = key;
      const dow = dateObj.getDay();
      if (dow === 0 || dow === 6) row.classList.add("is-weekend");
      if (key === todayKey) row.classList.add("is-today");
      else if (key === yesterdayKey) row.classList.add("is-yesterday");
      if (flashDateKey && key === flashDateKey) row.classList.add("flash-row");

      const edge = document.createElement("div");
      edge.className = "day-edge";
      row.appendChild(edge);

      const track = document.createElement("div");
      track.className = "day-track";

      const drinkLane = document.createElement("div");
      drinkLane.className = "lane lane-drink";

      const urineLane = document.createElement("div");
      urineLane.className = "lane lane-urine";

      const saltLane = document.createElement("div");
      saltLane.className = "lane lane-salt";

      for (const item of dayItems) {
        const mark = document.createElement("span");
        mark.className = "event-mark";
        const pct = Math.max(0, Math.min(98.5, (item.minutes / 1440) * 100));
        mark.style.left = `${pct}%`;
        mark.style.background = getFadeGradientForAmount(item.type, item.amount);

        if (item.type === "drink") {
          drinkSum += item.amount;
          if (item.amount <= 140) mark.classList.add("is-pale-drink");
          drinkLane.appendChild(mark);
        } else if (item.type === "urine") {
          urineSum += item.amount;
          if (item.amount <= 160) mark.classList.add("is-pale-urine");
          urineLane.appendChild(mark);
        } else if (item.type === "salt") {
          saltSum += item.amount;
          if (item.amount <= 0.8) mark.classList.add("is-pale-salt");
          saltLane.appendChild(mark);
        }
      }

      track.appendChild(drinkLane);
      track.appendChild(urineLane);
      track.appendChild(saltLane);

      if (key === todayKey) {
        const nowLine = document.createElement("div");
        nowLine.className = "now-indicator";
        nowLine.style.left = `${nowPct}%`;
        track.appendChild(nowLine);
      }

      row.appendChild(track);

      // Single selected value right next to the 24h stripes
      const totals = document.createElement("div");
      totals.className = "day-totals";

      const drinkRounded = Math.round(drinkSum);
      const urineRounded = Math.round(urineSum);
      const valSpan = document.createElement("span");

      if (selectedMetric === "drink") {
        valSpan.className = `total-val ${drinkRounded > 0 ? "total-drink" : "total-empty"}`;
        valSpan.textContent = drinkRounded > 0 ? String(drinkRounded) : "·";
      } else if (selectedMetric === "urine") {
        valSpan.className = `total-val ${urineRounded > 0 ? "total-urine" : "total-empty"}`;
        valSpan.textContent = urineRounded > 0 ? String(urineRounded) : "·";
      } else if (selectedMetric === "salt") {
        valSpan.className = `total-val ${saltSum > 0 ? "total-salt" : "total-empty"}`;
        valSpan.textContent = saltSum > 0 ? formatNumberDE(saltSum) : "·";
      } else {
        if (drinkRounded === 0 && urineRounded === 0) {
          valSpan.className = "total-val total-empty";
          valSpan.textContent = "·";
        } else {
          const diff = drinkRounded - urineRounded;
          if (diff > 0) {
            valSpan.className = "total-val total-diff-pos";
            valSpan.textContent = `+${diff}`;
          } else if (diff < 0) {
            valSpan.className = "total-val total-diff-neg";
            valSpan.textContent = `−${Math.abs(diff)}`;
          } else {
            valSpan.className = "total-val total-diff-zero";
            valSpan.textContent = "0";
          }
        }
      }

      totals.appendChild(valSpan);
      row.appendChild(totals);

      frag.appendChild(row);
    }

    timelineList.innerHTML = "";
    timelineList.appendChild(frag);
  }

  function renderQuickDock() {
    const days = [
      { offset: 0, label: "Heute", isToday: true },
      { offset: 1, label: "Gestern", isToday: false }
    ];

    quickDockGrid.innerHTML = "";
    for (const d of days) {
      const dateKey = getOffsetDateKey(d.offset);
      const card = document.createElement("div");
      card.className = `day-field${d.isToday ? " is-today-field" : ""}`;
      card.innerHTML = `
        <div class="day-field-header">
          <span class="day-field-name">${d.label}</span>
          <span class="day-field-date">${formatShortDate(dateKey)}</span>
        </div>
        <button type="button" class="quick-btn quick-btn-drink" data-date="${dateKey}" data-type="drink">
          <span class="quick-btn-left"><span>💧</span><span>Trinken</span></span>
          <span class="quick-btn-plus">+</span>
        </button>
        <button type="button" class="quick-btn quick-btn-urine" data-date="${dateKey}" data-type="urine">
          <span class="quick-btn-left"><span>●</span><span>Klo</span></span>
          <span class="quick-btn-plus">+</span>
        </button>
        <button type="button" class="quick-btn quick-btn-salt" data-date="${dateKey}" data-type="salt">
          <span class="quick-btn-left"><span>◆</span><span>Salz</span></span>
          <span class="quick-btn-plus">+</span>
        </button>
      `;
      quickDockGrid.appendChild(card);
    }

    // 3rd column: single displayed metric selector
    const metrics = [
      { id: "drink", icon: "💧", label: "Trinken" },
      { id: "urine", icon: "●", label: "Klo" },
      { id: "diff", icon: "±", label: "Diff" },
      { id: "salt", icon: "◆", label: "Salz" }
    ];
    const metricCard = document.createElement("div");
    metricCard.className = "day-field";
    const metricButtonsHtml = metrics
      .map((m) => {
        const activeClass = selectedMetric === m.id ? ` active-${m.id}` : "";
        return `<button type="button" class="metric-btn${activeClass}" data-metric="${m.id}">
          <span class="metric-btn-icon">${m.icon}</span>
          <span class="metric-btn-label">${m.label}</span>
        </button>`;
      })
      .join("");
    metricCard.innerHTML = `
      <div class="day-field-header">
        <span class="day-field-name">Wert</span>
        <span class="day-field-date">Spalte</span>
      </div>
      <div class="metric-grid">${metricButtonsHtml}</div>
    `;
    quickDockGrid.appendChild(metricCard);
  }

  function renderScalePreviews() {
    const targets = [
      { type: "drink", el: drinkScalePreview },
      { type: "urine", el: urineScalePreview },
      { type: "salt", el: saltScalePreview }
    ];
    for (const t of targets) {
      const presets = TYPE_CONFIG[t.type].presets;
      t.el.innerHTML = "";
      t.el.style.gridTemplateColumns = `repeat(${presets.length}, 1fr)`;
      for (const val of presets) {
        const pill = document.createElement("span");
        pill.className = "legend-swatch-pill";
        pill.textContent = t.type === "drink" && val === 1000 ? "1L" : formatNumberDE(val);
        pill.style.backgroundColor = getColorForAmount(t.type, val);
        pill.style.color = getTextColorForAmount(t.type, val);
        t.el.appendChild(pill);
      }
    }
  }

  /* ==================== QUICK ENTRY SHEET ==================== */
  function openQuickEntry(dateKey, type, editEntry) {
    entryState.open = true;
    entryState.dateKey = dateKey;
    entryState.type = VALID_TYPES.has(type) ? type : "drink";
    entryState.editId = editEntry ? editEntry.id : null;

    const cfg = TYPE_CONFIG[entryState.type];
    const isToday = dateKey === getOffsetDateKey(0);
    if (editEntry) {
      entryState.minutes = editEntry.minutes;
      customAmountInput.value = String(editEntry.amount);
      entryState.multiMode = false;
    } else {
      entryState.minutes = isToday ? getCurrentMinutes() : entryState.lastManualMinutes;
      customAmountInput.value = String(cfg.defaultCustom);
    }

    syncEntrySheetUI();
    entryBackdrop.classList.remove("hidden");
    entryBackdrop.setAttribute("aria-hidden", "false");
  }

  function closeQuickEntry() {
    entryState.open = false;
    entryBackdrop.classList.add("hidden");
    entryBackdrop.setAttribute("aria-hidden", "true");
  }

  function syncEntrySheetUI() {
    const cfg = TYPE_CONFIG[entryState.type];
    const isToday = entryState.dateKey === getOffsetDateKey(0);

    entryTitle.textContent = entryState.editId
      ? `${cfg.label} bearbeiten`
      : `${cfg.label} eintragen`;
    entryDateLabel.textContent = formatDayLabel(entryState.dateKey);

    multiModeBtn.classList.toggle("active", entryState.multiMode);
    multiModeBtn.style.display = entryState.editId ? "none" : "";

    entryDeleteBtn.classList.toggle("hidden", !entryState.editId);
    timeNowBtn.style.display = isToday ? "" : "none";

    // Type switcher
    typeSwitch.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.classList.remove("active-drink", "active-urine", "active-salt");
      if (btn.dataset.type === entryState.type) {
        btn.classList.add(`active-${entryState.type}`);
      }
    });

    // Time display & scrubber
    const timeStr = formatMinutes(entryState.minutes);
    timeDisplay.textContent = timeStr;
    nativeTimeInput.value = timeStr;
    const pct = (entryState.minutes / 1439) * 100;
    scrubberThumb.style.left = `${pct}%`;
    scrubberThumb.style.backgroundColor = cfg.accent;
    scrubberFill.style.width = `${pct}%`;
    scrubberFill.style.backgroundColor = cfg.accent;
    timeScrubber.setAttribute("aria-valuenow", String(entryState.minutes));

    // Custom stepper controls & unit
    customUnitLabel.textContent = cfg.unit;
    customMinusBtn.textContent = `−${formatNumberDE(cfg.step)}`;
    customPlusBtn.textContent = `+${formatNumberDE(cfg.step)}`;
    customAmountInput.min = String(cfg.min);
    customAmountInput.max = String(cfg.max);
    customAmountInput.step = entryState.type === "salt" ? "0.1" : "10";

    // Render color-graded 1-tap amount buttons
    amountPresetsEl.innerHTML = "";
    amountPresetsEl.style.gridTemplateColumns = `repeat(${cfg.presets.length}, 1fr)`;
    for (const val of cfg.presets) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "amount-btn";
      btn.dataset.amount = String(val);
      btn.style.backgroundColor = getColorForAmount(entryState.type, val);
      btn.style.color = getTextColorForAmount(entryState.type, val);
      const isOneLiter = entryState.type === "drink" && val === 1000;
      const valLabel = isOneLiter ? "1" : formatNumberDE(val);
      const unitLabel = isOneLiter ? "L" : cfg.unit;
      btn.innerHTML = `<span class="amount-btn-val">${valLabel}</span><span class="amount-btn-unit">${unitLabel}</span>`;
      amountPresetsEl.appendChild(btn);
    }
  }

  function commitEntry(rawAmount) {
    const cfg = TYPE_CONFIG[entryState.type];
    const parsed = Number(String(rawAmount).replace(",", "."));
    if (!parsed || Number.isNaN(parsed)) return;
    const clamped = Math.max(cfg.min, Math.min(cfg.max, parsed));
    const cleanAmount =
      entryState.type === "salt" ? Math.round(clamped * 10) / 10 : Math.round(clamped);

    const isToday = entryState.dateKey === getOffsetDateKey(0);
    if (!isToday) {
      entryState.lastManualMinutes = entryState.minutes;
    }

    if (entryState.editId) {
      const idx = entries.findIndex((e) => e.id === entryState.editId);
      if (idx !== -1) {
        const previous = { ...entries[idx] };
        entries[idx] = {
          ...entries[idx],
          type: entryState.type,
          minutes: entryState.minutes,
          amount: cleanAmount
        };
        lastAction = { kind: "edit", previous };
        saveEntries();
        renderTimeline(entryState.dateKey);
        if (openDayKey === entryState.dateKey) renderDayDetail(openDayKey);
        showToast("Eintrag aktualisiert", true);
      }
      closeQuickEntry();
      return;
    }

    const newEntry = {
      id: generateId(),
      date: entryState.dateKey,
      type: entryState.type,
      minutes: entryState.minutes,
      amount: cleanAmount
    };
    entries.push(newEntry);
    lastAction = { kind: "add", entry: newEntry };
    saveEntries();
    renderTimeline(entryState.dateKey);
    if (openDayKey === entryState.dateKey) renderDayDetail(openDayKey);

    showToast(
      `${cfg.icon} ${formatAmountWithUnit(newEntry.type, newEntry.amount)} · ${formatMinutes(newEntry.minutes)}`,
      true
    );

    if (entryState.multiMode) {
      entryState.minutes = Math.min(1435, entryState.minutes + 60);
      syncEntrySheetUI();
    } else {
      closeQuickEntry();
    }
  }

  function deleteEntryById(id) {
    const idx = entries.findIndex((e) => e.id === id);
    if (idx === -1) return;
    const removed = entries[idx];
    entries.splice(idx, 1);
    lastAction = { kind: "delete", entry: removed };
    saveEntries();
    renderTimeline(removed.date);
    if (openDayKey === removed.date) renderDayDetail(openDayKey);
    showToast("Eintrag gelöscht", true);
  }

  /* ==================== TIME SCRUBBER INTERACTION ==================== */
  function updateTimeFromClientX(clientX) {
    const rect = timeScrubber.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const rawMins = Math.round((ratio * 1435) / 15) * 15;
    entryState.minutes = Math.max(0, Math.min(1435, rawMins));
    syncEntrySheetUI();
  }

  let isScrubbing = false;
  timeScrubber.addEventListener("pointerdown", (e) => {
    isScrubbing = true;
    timeScrubber.setPointerCapture(e.pointerId);
    updateTimeFromClientX(e.clientX);
  });

  timeScrubber.addEventListener("pointermove", (e) => {
    if (!isScrubbing) return;
    updateTimeFromClientX(e.clientX);
  });

  timeScrubber.addEventListener("pointerup", () => {
    isScrubbing = false;
  });

  timeScrubber.addEventListener("pointercancel", () => {
    isScrubbing = false;
  });

  /* ==================== DAY DETAIL SHEET ==================== */
  function openDayDetail(dateKey) {
    openDayKey = dateKey;
    renderDayDetail(dateKey);
    dayBackdrop.classList.remove("hidden");
    dayBackdrop.setAttribute("aria-hidden", "false");
  }

  function closeDayDetail() {
    openDayKey = null;
    dayBackdrop.classList.add("hidden");
    dayBackdrop.setAttribute("aria-hidden", "true");
  }

  function renderDayDetail(dateKey) {
    const dayItems = entries
      .filter((e) => e.date === dateKey)
      .sort((a, b) => a.minutes - b.minutes);

    let drinkSum = 0;
    let urineSum = 0;
    let saltSum = 0;
    for (const item of dayItems) {
      if (item.type === "drink") drinkSum += item.amount;
      else if (item.type === "urine") urineSum += item.amount;
      else if (item.type === "salt") saltSum += item.amount;
    }

    const drinkR = Math.round(drinkSum);
    const urineR = Math.round(urineSum);
    const diff = drinkR - urineR;
    const diffStr = diff > 0 ? `+${diff}` : diff < 0 ? `−${Math.abs(diff)}` : "0";

    daySheetTitle.textContent = formatFullDate(dateKey);
    daySheetSummary.textContent = `💧 ${drinkR} · ● ${urineR} (Bilanz ${diffStr} ml) · ◆ ${formatNumberDE(saltSum)} g`;

    dayEntriesList.innerHTML = "";
    if (dayItems.length === 0) {
      dayEntriesList.innerHTML = `<div class="day-empty">Noch keine Einträge für diesen Tag.</div>`;
      return;
    }

    for (const item of dayItems) {
      const cfg = TYPE_CONFIG[item.type] || TYPE_CONFIG.drink;
      const el = document.createElement("div");
      el.className = "day-entry-item";
      el.dataset.id = item.id;
      const swatchColor = getColorForAmount(item.type, item.amount);
      el.innerHTML = `
        <div class="day-entry-left">
          <span class="entry-swatch" style="background:${swatchColor}"></span>
          <span class="entry-time">${formatMinutes(item.minutes)}</span>
          <span class="entry-type">${cfg.label}</span>
        </div>
        <div class="day-entry-right">
          <span class="entry-amount">${formatAmountWithUnit(item.type, item.amount)}</span>
          <button type="button" class="entry-delete-icon" data-delete-id="${item.id}" aria-label="Löschen">✕</button>
        </div>
      `;
      dayEntriesList.appendChild(el);
    }
  }

  /* ==================== MENU / EXPORT / DEMO ==================== */
  function openMenu() {
    menuBackdrop.classList.remove("hidden");
    menuBackdrop.setAttribute("aria-hidden", "false");
  }

  function closeMenu() {
    menuBackdrop.classList.add("hidden");
    menuBackdrop.setAttribute("aria-hidden", "true");
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportCSV() {
    const sorted = [...entries].sort((a, b) =>
      a.date === b.date ? a.minutes - b.minutes : b.date.localeCompare(a.date)
    );
    const rows = [["Datum", "Uhrzeit", "Typ", "Menge", "Einheit"]];
    for (const e of sorted) {
      const cfg = TYPE_CONFIG[e.type] || TYPE_CONFIG.drink;
      rows.push([
        e.date,
        formatMinutes(e.minutes),
        cfg.label,
        formatNumberDE(e.amount),
        cfg.unit
      ]);
    }
    const csv = "\uFEFF" + rows.map((r) => r.join(";")).join("\n");
    downloadFile(`trinktracker_${getOffsetDateKey(0)}.csv`, csv, "text/csv;charset=utf-8");
    showToast("CSV exportiert", false);
  }

  function exportJSON() {
    const payload = {
      app: "TrinkTracker",
      version: 2,
      exportedAt: new Date().toISOString(),
      entries
    };
    downloadFile(
      `trinktracker_backup_${getOffsetDateKey(0)}.json`,
      JSON.stringify(payload, null, 2),
      "application/json"
    );
    showToast("Backup gespeichert", false);
  }

  function loadDemoData() {
    if (entries.length > 0 && !confirm("Bestehende Daten durch 35 Tage Beispieldaten ersetzen?")) {
      return;
    }
    const demo = [];
    const drinkHours = [7.5, 9.5, 11.5, 13.5, 16, 18.5, 20.5];
    const urineHours = [7, 10.5, 13, 15.5, 18, 21, 22.8];
    const saltHours = [8, 12.8, 19];
    const liquidAmounts = [100, 150, 200, 250, 300, 350, 400, 500];
    const saltAmounts = [0.5, 1, 1.5, 2, 3, 4];
    const nowMins = getCurrentMinutes();

    for (let dayOffset = 0; dayOffset < 35; dayOffset++) {
      const dateKey = getOffsetDateKey(dayOffset);
      for (const h of drinkHours) {
        if (Math.random() < 0.14) continue;
        const mins = Math.max(15, Math.min(1420, Math.round(h * 60 + (Math.random() * 50 - 25))));
        if (dayOffset === 0 && mins > nowMins) continue;
        demo.push({
          id: generateId(),
          date: dateKey,
          type: "drink",
          minutes: mins,
          amount: liquidAmounts[Math.floor(Math.random() * liquidAmounts.length)]
        });
      }
      for (const h of urineHours) {
        if (Math.random() < 0.16) continue;
        const mins = Math.max(15, Math.min(1425, Math.round(h * 60 + (Math.random() * 50 - 25))));
        if (dayOffset === 0 && mins > nowMins) continue;
        demo.push({
          id: generateId(),
          date: dateKey,
          type: "urine",
          minutes: mins,
          amount: liquidAmounts[Math.floor(Math.random() * 6)]
        });
      }
      for (const h of saltHours) {
        if (Math.random() < 0.22) continue;
        const mins = Math.max(15, Math.min(1420, Math.round(h * 60 + (Math.random() * 60 - 30))));
        if (dayOffset === 0 && mins > nowMins) continue;
        demo.push({
          id: generateId(),
          date: dateKey,
          type: "salt",
          minutes: mins,
          amount: saltAmounts[Math.floor(Math.random() * saltAmounts.length)]
        });
      }
    }

    entries = demo;
    visibleDays = Math.max(visibleDays, 36);
    saveEntries();
    renderTimeline();
    closeMenu();
    showToast("35 Tage Beispieldaten geladen", false);
  }

  /* ==================== TOAST & UNDO ==================== */
  function showToast(text, withUndo) {
    toastTextEl.textContent = text;
    toastUndoBtn.classList.toggle("hidden", !withUndo);
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add("hidden");
    }, 3400);
  }

  function handleUndo() {
    if (!lastAction) return;
    const action = lastAction;
    lastAction = null;

    if (action.kind === "add") {
      entries = entries.filter((e) => e.id !== action.entry.id);
      saveEntries();
      renderTimeline(action.entry.date);
      if (openDayKey === action.entry.date) renderDayDetail(openDayKey);
    } else if (action.kind === "delete") {
      entries.push(action.entry);
      saveEntries();
      renderTimeline(action.entry.date);
      if (openDayKey === action.entry.date) renderDayDetail(openDayKey);
    } else if (action.kind === "edit") {
      const idx = entries.findIndex((e) => e.id === action.previous.id);
      if (idx !== -1) entries[idx] = action.previous;
      saveEntries();
      renderTimeline(action.previous.date);
      if (openDayKey === action.previous.date) renderDayDetail(openDayKey);
    }

    toastEl.classList.add("hidden");
  }

  /* ==================== EVENT WIRING ==================== */
  quickDockGrid.addEventListener("click", (e) => {
    const metricBtn = e.target.closest(".metric-btn");
    if (metricBtn) {
      const nextMetric = metricBtn.dataset.metric;
      if (VALID_METRICS.has(nextMetric) && nextMetric !== selectedMetric) {
        saveSelectedMetric(nextMetric);
        renderQuickDock();
        renderTimeline();
      }
      return;
    }
    const btn = e.target.closest(".quick-btn");
    if (!btn) return;
    openQuickEntry(btn.dataset.date, btn.dataset.type, null);
  });

  timelineList.addEventListener("click", (e) => {
    const row = e.target.closest(".day-row");
    if (!row) return;
    openDayDetail(row.dataset.date);
  });

  loadMoreBtn.addEventListener("click", () => {
    visibleDays += 30;
    renderTimeline();
  });

  // Entry Sheet events
  entryCloseBtn.addEventListener("click", closeQuickEntry);
  entryBackdrop.addEventListener("click", (e) => {
    if (e.target === entryBackdrop) closeQuickEntry();
  });

  multiModeBtn.addEventListener("click", () => {
    entryState.multiMode = !entryState.multiMode;
    syncEntrySheetUI();
  });

  typeSwitch.addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;
    const nextType = btn.dataset.type;
    if (!VALID_TYPES.has(nextType) || nextType === entryState.type) return;
    entryState.type = nextType;
    if (!entryState.editId) {
      customAmountInput.value = String(TYPE_CONFIG[nextType].defaultCustom);
    }
    syncEntrySheetUI();
  });

  function handleNativeTimeUpdate() {
    const parsed = parseTimeString(nativeTimeInput.value);
    if (parsed !== null) {
      entryState.minutes = parsed;
      syncEntrySheetUI();
    }
  }
  nativeTimeInput.addEventListener("input", handleNativeTimeUpdate);
  nativeTimeInput.addEventListener("change", handleNativeTimeUpdate);

  document.querySelector(".time-nudges").addEventListener("click", (e) => {
    const btn = e.target.closest(".nudge-btn");
    if (!btn) return;
    const delta = btn.dataset.delta;
    if (delta === "now") {
      entryState.minutes = getCurrentMinutes();
    } else {
      entryState.minutes = Math.max(0, Math.min(1439, entryState.minutes + Number(delta)));
    }
    syncEntrySheetUI();
  });

  amountPresetsEl.addEventListener("click", (e) => {
    const btn = e.target.closest(".amount-btn");
    if (!btn) return;
    commitEntry(Number(btn.dataset.amount));
  });

  customMinusBtn.addEventListener("click", () => {
    const cfg = TYPE_CONFIG[entryState.type];
    const current = Number(String(customAmountInput.value).replace(",", ".")) || cfg.defaultCustom;
    const next = Math.max(cfg.min, Math.round((current - cfg.step) * 10) / 10);
    customAmountInput.value = String(next);
  });

  customPlusBtn.addEventListener("click", () => {
    const cfg = TYPE_CONFIG[entryState.type];
    const current = Number(String(customAmountInput.value).replace(",", ".")) || cfg.defaultCustom;
    const next = Math.min(cfg.max, Math.round((current + cfg.step) * 10) / 10);
    customAmountInput.value = String(next);
  });

  customSaveBtn.addEventListener("click", () => {
    commitEntry(customAmountInput.value);
  });

  customAmountInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitEntry(customAmountInput.value);
    }
  });

  entryDeleteBtn.addEventListener("click", () => {
    if (!entryState.editId) return;
    const id = entryState.editId;
    closeQuickEntry();
    deleteEntryById(id);
  });

  // Day Detail Sheet events
  dayCloseBtn.addEventListener("click", closeDayDetail);
  dayBackdrop.addEventListener("click", (e) => {
    if (e.target === dayBackdrop) closeDayDetail();
  });

  dayEntriesList.addEventListener("click", (e) => {
    const delBtn = e.target.closest(".entry-delete-icon");
    if (delBtn) {
      e.stopPropagation();
      deleteEntryById(delBtn.dataset.deleteId);
      return;
    }
    const itemEl = e.target.closest(".day-entry-item");
    if (!itemEl) return;
    const found = entries.find((entry) => entry.id === itemEl.dataset.id);
    if (found) {
      openQuickEntry(found.date, found.type, found);
    }
  });

  dayAddDrinkBtn.addEventListener("click", () => {
    if (openDayKey) openQuickEntry(openDayKey, "drink", null);
  });

  dayAddUrineBtn.addEventListener("click", () => {
    if (openDayKey) openQuickEntry(openDayKey, "urine", null);
  });

  dayAddSaltBtn.addEventListener("click", () => {
    if (openDayKey) openQuickEntry(openDayKey, "salt", null);
  });

  // Menu Sheet events
  menuBtn.addEventListener("click", openMenu);
  menuCloseBtn.addEventListener("click", closeMenu);
  menuBackdrop.addEventListener("click", (e) => {
    if (e.target === menuBackdrop) closeMenu();
  });

  exportCsvBtn.addEventListener("click", exportCSV);
  checkUpdateBtn.addEventListener("click", async () => {
    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
    } catch {
      // Ignore cache API errors
    }
    const url = new URL(window.location.href);
    url.searchParams.set("v", String(Date.now()));
    window.location.replace(url.toString());
  });
  exportJsonBtn.addEventListener("click", exportJSON);

  importJsonInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const list = Array.isArray(parsed) ? parsed : parsed.entries;
        if (!Array.isArray(list)) throw new Error("Invalid format");
        const valid = list
          .filter(
            (x) =>
              x &&
              typeof x.date === "string" &&
              VALID_TYPES.has(x.type) &&
              typeof x.minutes === "number" &&
              typeof x.amount === "number"
          )
          .map((x) => ({
            id: typeof x.id === "string" ? x.id : generateId(),
            date: x.date,
            type: x.type,
            minutes: x.minutes,
            amount: x.amount
          }));
        entries = valid;
        visibleDays = computeInitialVisibleDays();
        saveEntries();
        renderTimeline();
        closeMenu();
        showToast(`${valid.length} Einträge wiederhergestellt`, false);
      } catch {
        showToast("Backup-Datei ungültig", false);
      }
      importJsonInput.value = "";
    };
    reader.readAsText(file);
  });

  loadDemoBtn.addEventListener("click", loadDemoData);

  clearAllBtn.addEventListener("click", () => {
    if (entries.length === 0) {
      closeMenu();
      return;
    }
    if (!confirm("Wirklich alle Einträge dauerhaft löschen?")) return;
    entries = [];
    saveEntries();
    renderTimeline();
    closeMenu();
    showToast("Alle Einträge gelöscht", false);
  });

  toastUndoBtn.addEventListener("click", handleUndo);

  // Keep "Heute" & "Jetzt" line fresh when returning to the app on a new day/minute
  let lastRenderedDateKey = getOffsetDateKey(0);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      const currentKey = getOffsetDateKey(0);
      if (currentKey !== lastRenderedDateKey) {
        lastRenderedDateKey = currentKey;
        renderQuickDock();
      }
      renderTimeline();
    }
  });

  setInterval(() => {
    const currentKey = getOffsetDateKey(0);
    if (currentKey !== lastRenderedDateKey) {
      lastRenderedDateKey = currentKey;
      renderQuickDock();
    }
    renderTimeline();
  }, 60000);

  // Register Service Worker with updateViaCache: "none" and auto-refresh on update
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    let swRegistration = null;
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js", { updateViaCache: "none" })
        .then((reg) => {
          swRegistration = reg;
          reg.update().catch(() => {});
        })
        .catch(() => {});
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && swRegistration) {
        swRegistration.update().catch(() => {});
      }
    });
  }

  // Initial render
  renderQuickDock();
  renderScalePreviews();
  renderTimeline();
})();
