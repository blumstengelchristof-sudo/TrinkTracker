(function () {
  "use strict";

  const STORAGE_KEY = "trinktracker_entries_v1";
  const PRESET_AMOUNTS = [100, 200, 300, 400, 500];
  const MONTH_NAMES = [
    "Januar", "Februar", "März", "April", "Mai", "Juni",
    "Juli", "August", "September", "Oktober", "November", "Dezember"
  ];
  const WEEKDAY_SHORT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

  // Color stops: light (small amount) -> dark (large amount)
  const DRINK_STOPS = [
    { ml: 100, rgb: [186, 230, 253] }, // #bae6fd
    { ml: 200, rgb: [96, 165, 250] },  // #60a5fa
    { ml: 300, rgb: [37, 99, 235] },   // #2563eb
    { ml: 400, rgb: [29, 78, 216] },   // #1d4ed8
    { ml: 500, rgb: [30, 58, 138] }    // #1e3a8a
  ];

  const URINE_STOPS = [
    { ml: 100, rgb: [254, 240, 138] }, // #fef08a
    { ml: 200, rgb: [250, 204, 21] },  // #facc15
    { ml: 300, rgb: [245, 158, 11] },  // #f59e0b
    { ml: 400, rgb: [217, 119, 6] },   // #d97706
    { ml: 500, rgb: [146, 64, 14] }    // #92400e
  ];

  // App state
  let entries = loadEntries();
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

  // Menu sheet DOM
  const menuBtn = document.getElementById("menuBtn");
  const menuBackdrop = document.getElementById("menuBackdrop");
  const menuCloseBtn = document.getElementById("menuCloseBtn");
  const drinkScalePreview = document.getElementById("drinkScalePreview");
  const urineScalePreview = document.getElementById("urineScalePreview");
  const exportCsvBtn = document.getElementById("exportCsvBtn");
  const exportJsonBtn = document.getElementById("exportJsonBtn");
  const importJsonInput = document.getElementById("importJsonInput");
  const loadDemoBtn = document.getElementById("loadDemoBtn");
  const clearAllBtn = document.getElementById("clearAllBtn");

  /* ==================== DATE & TIME HELPERS ==================== */
  function pad2(n) {
    return String(n).padStart(2, "0");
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
  function getColorForAmount(type, amountMl) {
    const stops = type === "drink" ? DRINK_STOPS : URINE_STOPS;
    const ml = Math.max(50, Number(amountMl) || 100);
    if (ml <= stops[0].ml) {
      return `rgb(${stops[0].rgb.join(",")})`;
    }
    const last = stops[stops.length - 1];
    if (ml >= last.ml) {
      return `rgb(${last.rgb.join(",")})`;
    }
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (ml >= a.ml && ml <= b.ml) {
        const t = (ml - a.ml) / (b.ml - a.ml);
        const r = Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * t);
        const g = Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * t);
        const bl = Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * t);
        return `rgb(${r},${g},${bl})`;
      }
    }
    return `rgb(${last.rgb.join(",")})`;
  }

  function getTextColorForAmount(type, amountMl) {
    if (type === "drink") {
      return amountMl <= 200 ? "#0c4a6e" : "#ffffff";
    }
    return amountMl <= 300 ? "#451a03" : "#ffffff";
  }

  /* ==================== STORAGE ==================== */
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
          (e.type === "drink" || e.type === "urine") &&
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
    const dayBeforeKey = getOffsetDateKey(2);
    const nowPct = (getCurrentMinutes() / 1440) * 100;

    const frag = document.createDocumentFragment();
    let prevMonthKey = "";

    for (let i = 0; i < visibleDays; i++) {
      const key = getOffsetDateKey(i);
      const dateObj = keyToDate(key);
      const monthKey = `${dateObj.getFullYear()}-${dateObj.getMonth()}`;

      // Show subtle month separator whenever the month changes (skip for very first row unless scrolling multiple months? Showing a crisp month header at top AND at every month boundary makes months instantly distinguishable)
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

      const row = document.createElement("div");
      row.className = "day-row";
      row.dataset.date = key;
      const dow = dateObj.getDay();
      if (dow === 0 || dow === 6) row.classList.add("is-weekend");
      if (key === todayKey) row.classList.add("is-today");
      else if (key === yesterdayKey) row.classList.add("is-yesterday");
      else if (key === dayBeforeKey) row.classList.add("is-daybefore");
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

      for (const item of dayItems) {
        const mark = document.createElement("span");
        mark.className = "event-mark";
        const pct = Math.max(1.2, Math.min(98.8, (item.minutes / 1440) * 100));
        mark.style.left = `${pct}%`;
        mark.style.backgroundColor = getColorForAmount(item.type, item.amount);

        if (item.type === "drink") {
          drinkSum += item.amount;
          if (item.amount <= 140) mark.classList.add("is-pale-drink");
          drinkLane.appendChild(mark);
        } else {
          urineSum += item.amount;
          if (item.amount <= 160) mark.classList.add("is-pale-urine");
          urineLane.appendChild(mark);
        }
      }

      track.appendChild(drinkLane);
      track.appendChild(urineLane);

      if (key === todayKey) {
        const nowLine = document.createElement("div");
        nowLine.className = "now-indicator";
        nowLine.style.left = `${nowPct}%`;
        track.appendChild(nowLine);
      }

      row.appendChild(track);

      const totals = document.createElement("div");
      totals.className = "day-totals";
      const drinkSpan = document.createElement("span");
      drinkSpan.className = `total-val ${drinkSum > 0 ? "total-drink" : "total-empty"}`;
      drinkSpan.textContent = drinkSum > 0 ? String(drinkSum) : "·";

      const urineSpan = document.createElement("span");
      urineSpan.className = `total-val ${urineSum > 0 ? "total-urine" : "total-empty"}`;
      urineSpan.textContent = urineSum > 0 ? String(urineSum) : "·";

      totals.appendChild(drinkSpan);
      totals.appendChild(urineSpan);
      row.appendChild(totals);

      frag.appendChild(row);
    }

    timelineList.innerHTML = "";
    timelineList.appendChild(frag);
  }

  function renderQuickDock() {
    const days = [
      { offset: 0, label: "Heute", isToday: true },
      { offset: 1, label: "Gestern", isToday: false },
      { offset: 2, label: "Vorgestern", isToday: false }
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
          <span class="quick-btn-left"><span>●</span><span>Urin</span></span>
          <span class="quick-btn-plus">+</span>
        </button>
      `;
      quickDockGrid.appendChild(card);
    }
  }

  function renderScalePreviews() {
    drinkScalePreview.innerHTML = "";
    urineScalePreview.innerHTML = "";
    for (const ml of PRESET_AMOUNTS) {
      const dp = document.createElement("span");
      dp.className = "legend-swatch-pill";
      dp.textContent = String(ml);
      dp.style.backgroundColor = getColorForAmount("drink", ml);
      dp.style.color = getTextColorForAmount("drink", ml);
      drinkScalePreview.appendChild(dp);

      const up = document.createElement("span");
      up.className = "legend-swatch-pill";
      up.textContent = String(ml);
      up.style.backgroundColor = getColorForAmount("urine", ml);
      up.style.color = getTextColorForAmount("urine", ml);
      urineScalePreview.appendChild(up);
    }
  }

  /* ==================== QUICK ENTRY SHEET ==================== */
  function openQuickEntry(dateKey, type, editEntry) {
    entryState.open = true;
    entryState.dateKey = dateKey;
    entryState.type = type;
    entryState.editId = editEntry ? editEntry.id : null;

    const isToday = dateKey === getOffsetDateKey(0);
    if (editEntry) {
      entryState.minutes = editEntry.minutes;
      customAmountInput.value = String(editEntry.amount);
      entryState.multiMode = false;
    } else {
      entryState.minutes = isToday ? getCurrentMinutes() : entryState.lastManualMinutes;
      customAmountInput.value = "250";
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
    const isDrink = entryState.type === "drink";
    const isToday = entryState.dateKey === getOffsetDateKey(0);

    entryTitle.textContent = entryState.editId
      ? (isDrink ? "Trinken bearbeiten" : "Urinieren bearbeiten")
      : (isDrink ? "Trinken eintragen" : "Urinieren eintragen");
    entryDateLabel.textContent = formatDayLabel(entryState.dateKey);

    multiModeBtn.classList.toggle("active", entryState.multiMode);
    multiModeBtn.style.display = entryState.editId ? "none" : "";

    entryDeleteBtn.classList.toggle("hidden", !entryState.editId);
    timeNowBtn.style.display = isToday ? "" : "none";

    // Type switcher
    typeSwitch.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.classList.remove("active-drink", "active-urine");
      if (btn.dataset.type === entryState.type) {
        btn.classList.add(isDrink ? "active-drink" : "active-urine");
      }
    });

    // Time display & scrubber
    const timeStr = formatMinutes(entryState.minutes);
    timeDisplay.textContent = timeStr;
    nativeTimeInput.value = timeStr;
    const pct = (entryState.minutes / 1439) * 100;
    const accent = isDrink ? "#2563eb" : "#d97706";
    scrubberThumb.style.left = `${pct}%`;
    scrubberThumb.style.backgroundColor = accent;
    scrubberFill.style.width = `${pct}%`;
    scrubberFill.style.backgroundColor = accent;
    timeScrubber.setAttribute("aria-valuenow", String(entryState.minutes));

    // Render 5 color-graded 1-tap amount buttons
    amountPresetsEl.innerHTML = "";
    for (const ml of PRESET_AMOUNTS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "amount-btn";
      btn.dataset.amount = String(ml);
      btn.style.backgroundColor = getColorForAmount(entryState.type, ml);
      btn.style.color = getTextColorForAmount(entryState.type, ml);
      btn.innerHTML = `<span class="amount-btn-val">${ml}</span><span class="amount-btn-unit">ml</span>`;
      amountPresetsEl.appendChild(btn);
    }
  }

  function commitEntry(amountMl) {
    const cleanAmount = Math.max(10, Math.min(3000, Math.round(Number(amountMl) || 0)));
    if (!cleanAmount) return;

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

    const icon = newEntry.type === "drink" ? "💧" : "●";
    showToast(`${icon} ${newEntry.amount} ml · ${formatMinutes(newEntry.minutes)}`, true);

    if (entryState.multiMode) {
      // Advance time slightly if logging chronologically, keep sheet ready for next entry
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
    // Snap to 15-minute steps for super clean & fast thumb scrubbing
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
    for (const item of dayItems) {
      if (item.type === "drink") drinkSum += item.amount;
      else urineSum += item.amount;
    }

    daySheetTitle.textContent = formatFullDate(dateKey);
    daySheetSummary.textContent = `💧 ${drinkSum} ml   ·   ● ${urineSum} ml   (${dayItems.length} Einträge)`;

    dayEntriesList.innerHTML = "";
    if (dayItems.length === 0) {
      dayEntriesList.innerHTML = `<div class="day-empty">Noch keine Einträge für diesen Tag.</div>`;
      return;
    }

    for (const item of dayItems) {
      const el = document.createElement("div");
      el.className = "day-entry-item";
      el.dataset.id = item.id;
      const swatchColor = getColorForAmount(item.type, item.amount);
      const label = item.type === "drink" ? "Trinken" : "Urinieren";
      el.innerHTML = `
        <div class="day-entry-left">
          <span class="entry-swatch" style="background:${swatchColor}"></span>
          <span class="entry-time">${formatMinutes(item.minutes)}</span>
          <span class="entry-type">${label}</span>
        </div>
        <div class="day-entry-right">
          <span class="entry-amount">${item.amount} ml</span>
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
    const rows = [["Datum", "Uhrzeit", "Typ", "Menge_ml"]];
    for (const e of sorted) {
      rows.push([
        e.date,
        formatMinutes(e.minutes),
        e.type === "drink" ? "Trinken" : "Urinieren",
        String(e.amount)
      ]);
    }
    const csv = "\uFEFF" + rows.map((r) => r.join(";")).join("\n");
    downloadFile(`trinktracker_${getOffsetDateKey(0)}.csv`, csv, "text/csv;charset=utf-8");
    showToast("CSV exportiert", false);
  }

  function exportJSON() {
    const payload = {
      app: "TrinkTracker",
      version: 1,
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
    const amounts = [100, 150, 200, 250, 300, 350, 400, 500];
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
          amount: amounts[Math.floor(Math.random() * amounts.length)]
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
          amount: amounts[Math.floor(Math.random() * 6)]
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
    entryState.type = btn.dataset.type;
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
    const val = Math.max(50, (Number(customAmountInput.value) || 250) - 50);
    customAmountInput.value = String(val);
  });

  customPlusBtn.addEventListener("click", () => {
    const val = Math.min(2000, (Number(customAmountInput.value) || 250) + 50);
    customAmountInput.value = String(val);
  });

  customSaveBtn.addEventListener("click", () => {
    commitEntry(Number(customAmountInput.value));
  });

  customAmountInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitEntry(Number(customAmountInput.value));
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

  // Menu Sheet events
  menuBtn.addEventListener("click", openMenu);
  menuCloseBtn.addEventListener("click", closeMenu);
  menuBackdrop.addEventListener("click", (e) => {
    if (e.target === menuBackdrop) closeMenu();
  });

  exportCsvBtn.addEventListener("click", exportCSV);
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
        const valid = list.filter(
          (x) =>
            x &&
            typeof x.date === "string" &&
            (x.type === "drink" || x.type === "urine") &&
            typeof x.minutes === "number" &&
            typeof x.amount === "number"
        ).map((x) => ({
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

  // Register Service Worker when served over HTTP(S)
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  // Initial render
  renderQuickDock();
  renderScalePreviews();
  renderTimeline();
})();
