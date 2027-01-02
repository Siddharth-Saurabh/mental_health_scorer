(() => {
  "use strict";

  const API_BASE = "http://127.0.0.1:2200";
  const HISTORY_KEY = "mhs_recent_readings_v1";
  const THEME_KEY = "mhs_theme_pref";
  const MAX_HISTORY = 5;

  const GAUGE_CX = 120;
  const GAUGE_CY = 138;
  const GAUGE_R = 90;
  const GAUGE_ARC = Math.PI * GAUGE_R; // ~282.74

  const form = document.getElementById("predict-form");
  const submitBtn = document.getElementById("submit-btn");
  const clearBtn = document.getElementById("clear-btn");
  const resetBtn = document.getElementById("reset-btn");
  const errorRetryBtn = document.getElementById("error-retry-btn");
  const themeToggle = document.getElementById("theme-toggle");
  const apiStatusEl = document.getElementById("api-status");
  const apiStatusText = apiStatusEl.querySelector(".status-text");

  const resultPanel = document.querySelector(".result-panel");
  const stateIdle = document.getElementById("state-idle");
  const stateLoading = document.getElementById("state-loading");
  const stateResult = document.getElementById("state-result");
  const stateError = document.getElementById("state-error");

  const scorePillEl = document.getElementById("score-pill");
  const scoreNumberEl = document.getElementById("score-number");
  const scoreDeltaEl = document.getElementById("score-delta");
  const scoreContextEl = document.getElementById("score-context");
  const gaugeFill = document.getElementById("gauge-fill");
  const gaugeMarker = document.getElementById("gauge-marker");
  const resultGaugeSvg = document.getElementById("result-gauge-svg");

  const mScreen = document.getElementById("m-screen");
  const mSleep = document.getElementById("m-sleep");
  const mUnlocks = document.getElementById("m-unlocks");
  const mStress = document.getElementById("m-stress");

  const rangeWarningEl = document.getElementById("range-warning");
  const rangeWarningText = document.getElementById("range-warning-text");
  const tipsBlockEl = document.getElementById("tips-block");
  const tipsListEl = document.getElementById("tips-list");

  const errorLabelEl = document.getElementById("error-label");
  const errorCopyEl = document.getElementById("error-copy");

  const historyPanel = document.getElementById("history-panel");
  const historyList = document.getElementById("history-list");
  const historyClearBtn = document.getElementById("history-clear");

  const dayBalanceEl = document.getElementById("day-balance");
  const dayBalanceTotal = document.getElementById("day-balance-total");
  const segSleep = document.getElementById("seg-sleep");
  const segStudy = document.getElementById("seg-study");
  const segActivity = document.getElementById("seg-activity");
  const segScreen = document.getElementById("seg-screen");

  const usageChip = document.getElementById("usage-chip");
  const unlocksChip = document.getElementById("unlocks-chip");

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const PRESETS = {
    balanced: {
      age: 21, gender: "Female", country: "India", academic_level: "Undergraduate",
      most_used_platform: "LinkedIn", purpose_of_use: "Education",
      avg_daily_usage_hours: 2.4, daily_unlocks: 88,
      study_hours: 5.5, physical_activity_hours: 2.0, sleep_hours_per_night: 8.0,
      stress_level: "Low",
    },
    exam: {
      age: 20, gender: "Male", country: "India", academic_level: "Undergraduate",
      most_used_platform: "YouTube", purpose_of_use: "Education",
      avg_daily_usage_hours: 4.5, daily_unlocks: 155,
      study_hours: 7.0, physical_activity_hours: 0.8, sleep_hours_per_night: 5.5,
      stress_level: "High",
    },
    heavy: {
      age: 19, gender: "Male", country: "USA", academic_level: "Undergraduate",
      most_used_platform: "TikTok", purpose_of_use: "Entertainment",
      avg_daily_usage_hours: 7.8, daily_unlocks: 245,
      study_hours: 1.2, physical_activity_hours: 0.5, sleep_hours_per_night: 4.8,
      stress_level: "Very High",
    },
  };

  let history = loadHistory();
  let lastScore = history.length ? history[0].score : null;
  let countAnimFrame = null;

  // ---------------------------------------------------------
  // Theme toggle (honors OS preference until overridden)
  // ---------------------------------------------------------
  function isCurrentlyDark() {
    const attr = document.documentElement.dataset.theme;
    if (attr) return attr === "dark";
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function updateThemeButton() {
    const dark = isCurrentlyDark();
    themeToggle.setAttribute("aria-pressed", String(dark));
    themeToggle.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
    themeToggle.querySelector(".theme-label").textContent = dark ? "Light mode" : "Dark mode";
  }

  const savedTheme = localStorage.getItem(THEME_KEY);
  if (savedTheme === "light" || savedTheme === "dark") {
    document.documentElement.dataset.theme = savedTheme;
  }
  updateThemeButton();

  themeToggle.addEventListener("click", () => {
    const next = isCurrentlyDark() ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem(THEME_KEY, next);
    updateThemeButton();
  });

  // ---------------------------------------------------------
  // Live API status ping
  // ---------------------------------------------------------
  async function checkApiHealth() {
    apiStatusEl.dataset.state = "checking";
    apiStatusText.textContent = "Checking API…";
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    try {
      const res = await fetch(`${API_BASE}/`, { signal: ctrl.signal });
      if (res.ok) {
        apiStatusEl.dataset.state = "online";
        apiStatusText.textContent = "API online";
      } else {
        apiStatusEl.dataset.state = "offline";
        apiStatusText.textContent = `API error ${res.status}`;
      }
    } catch {
      apiStatusEl.dataset.state = "offline";
      apiStatusText.textContent = "API offline";
    } finally {
      clearTimeout(timer);
    }
  }
  checkApiHealth();

  // ---------------------------------------------------------
  // Draw tick marks on both gauges (0..10, every 2 units)
  // ---------------------------------------------------------
  function drawTicks() {
    document.querySelectorAll(".gauge-ticks").forEach((g) => {
      g.innerHTML = "";
      for (let i = 0; i <= 10; i += 2) {
        const angle = Math.PI - (i / 10) * Math.PI;
        const x1 = GAUGE_CX + (GAUGE_R - 11) * Math.cos(angle);
        const y1 = GAUGE_CY - (GAUGE_R - 11) * Math.sin(angle);
        const x2 = GAUGE_CX + (GAUGE_R - 17) * Math.cos(angle);
        const y2 = GAUGE_CY - (GAUGE_R - 17) * Math.sin(angle);
        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", x1.toFixed(1));
        line.setAttribute("y1", y1.toFixed(1));
        line.setAttribute("x2", x2.toFixed(1));
        line.setAttribute("y2", y2.toFixed(1));
        g.appendChild(line);
      }
    });
  }
  drawTicks();

  function setGaugeVisual(score) {
    const clamped = Math.max(0, Math.min(10, score));
    const ratio = clamped / 10;
    const angle = Math.PI - ratio * Math.PI;
    const offset = GAUGE_ARC * (1 - ratio);

    gaugeFill.style.strokeDasharray = String(GAUGE_ARC.toFixed(2));
    gaugeFill.style.strokeDashoffset = String(offset.toFixed(2));

    const mx = GAUGE_CX + GAUGE_R * Math.cos(angle);
    const my = GAUGE_CY - GAUGE_R * Math.sin(angle);
    gaugeMarker.setAttribute("cx", mx.toFixed(1));
    gaugeMarker.setAttribute("cy", my.toFixed(1));
  }

  // ---------------------------------------------------------
  // Sync sliders, live chips, and 24-hour balance bar
  // ---------------------------------------------------------
  function numVal(id) {
    const el = document.getElementById(id);
    const v = parseFloat(el.value);
    return Number.isFinite(v) && v >= 0 ? v : 0;
  }

  function updateHabitFeedback() {
    const usageRaw = document.getElementById("avg_daily_usage_hours").value;
    const unlocksRaw = document.getElementById("daily_unlocks").value;
    const usage = usageRaw === "" ? null : parseFloat(usageRaw);
    const unlocks = unlocksRaw === "" ? null : parseInt(unlocksRaw, 10);

    if (usage === null || Number.isNaN(usage)) {
      usageChip.textContent = "—";
      usageChip.removeAttribute("data-level");
    } else if (usage <= 3.5) {
      usageChip.textContent = "Light";
      usageChip.dataset.level = "low";
    } else if (usage <= 6.0) {
      usageChip.textContent = "Moderate";
      usageChip.dataset.level = "mid";
    } else {
      usageChip.textContent = "Heavy";
      usageChip.dataset.level = "high";
    }

    if (unlocks === null || Number.isNaN(unlocks)) {
      unlocksChip.textContent = "—";
      unlocksChip.removeAttribute("data-level");
    } else if (unlocks <= 115) {
      unlocksChip.textContent = "Low";
      unlocksChip.dataset.level = "low";
    } else if (unlocks <= 190) {
      unlocksChip.textContent = "Moderate";
      unlocksChip.dataset.level = "mid";
    } else {
      unlocksChip.textContent = "High";
      unlocksChip.dataset.level = "high";
    }

    const sleep = numVal("sleep_hours_per_night");
    const study = numVal("study_hours");
    const activity = numVal("physical_activity_hours");
    const screen = numVal("avg_daily_usage_hours");
    const total = sleep + study + activity + screen;
    const denom = Math.max(24, total);

    segSleep.style.width = `${(sleep / denom) * 100}%`;
    segStudy.style.width = `${(study / denom) * 100}%`;
    segActivity.style.width = `${(activity / denom) * 100}%`;
    segScreen.style.width = `${(screen / denom) * 100}%`;

    const over = total > 24.05;
    dayBalanceEl.classList.toggle("over", over);
    dayBalanceTotal.textContent = over
      ? `${total.toFixed(1)} / 24 hrs (overlapping)`
      : `${total.toFixed(1)} / 24 hrs logged`;
  }

  document.querySelectorAll(".mini-slider").forEach((slider) => {
    const target = document.getElementById(slider.dataset.sync);
    if (!target) return;

    slider.addEventListener("input", () => {
      target.value = slider.value;
      clearFieldError(target);
      updateHabitFeedback();
    });

    target.addEventListener("input", () => {
      const v = parseFloat(target.value);
      if (Number.isFinite(v)) {
        slider.value = String(Math.min(Number(slider.max), Math.max(Number(slider.min), v)));
      }
      updateHabitFeedback();
    });
  });

  function syncSlidersFromInputs() {
    document.querySelectorAll(".mini-slider").forEach((slider) => {
      const target = document.getElementById(slider.dataset.sync);
      const v = parseFloat(target?.value);
      slider.value = Number.isFinite(v)
        ? String(Math.min(Number(slider.max), Math.max(Number(slider.min), v)))
        : "0";
    });
    updateHabitFeedback();
  }

  // ---------------------------------------------------------
  // Presets & Clear
  // ---------------------------------------------------------
  document.querySelectorAll(".preset-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const preset = PRESETS[btn.dataset.preset];
      if (!preset) return;
      clearAllErrors();

      Object.entries(preset).forEach(([key, val]) => {
        const radios = form.querySelectorAll(`input[type="radio"][name="${key}"]`);
        if (radios.length) {
          radios.forEach((r) => { r.checked = r.value === val; });
        } else {
          const input = document.getElementById(key);
          if (input) input.value = String(val);
        }
      });

      syncSlidersFromInputs();
    });
  });

  clearBtn.addEventListener("click", () => {
    form.reset();
    clearAllErrors();
    syncSlidersFromInputs();
    showState("idle");
    document.getElementById("age").focus();
  });

  // ---------------------------------------------------------
  // Validation helpers (blur validates if edited; input clears)
  // ---------------------------------------------------------
  function fieldContainer(nameOrEl) {
    const el = typeof nameOrEl === "string"
      ? form.querySelector(`[name="${nameOrEl}"]`)
      : nameOrEl;
    return el ? el.closest(".field") : null;
  }

  function setFieldError(name, message) {
    const wrap = fieldContainer(name);
    if (!wrap) return;
    wrap.classList.add("field-error");
    const msgEl = wrap.querySelector(".error-msg");
    if (msgEl) msgEl.textContent = message;
    wrap.querySelectorAll("input:not([type='range']), select").forEach((ctrl) => {
      ctrl.setAttribute("aria-invalid", "true");
    });
  }

  function clearFieldError(nameOrEl) {
    const wrap = fieldContainer(nameOrEl);
    if (!wrap) return;
    wrap.classList.remove("field-error");
    const msgEl = wrap.querySelector(".error-msg");
    if (msgEl) msgEl.textContent = "";
    wrap.querySelectorAll("input:not([type='range']), select").forEach((ctrl) => {
      ctrl.removeAttribute("aria-invalid");
    });
  }

  function clearAllErrors() {
    form.querySelectorAll(".field").forEach((f) => {
      f.classList.remove("field-error");
      const msg = f.querySelector(".error-msg");
      if (msg) msg.textContent = "";
      f.querySelectorAll("input, select").forEach((c) => c.removeAttribute("aria-invalid"));
    });
  }

  const NUMERIC_RULES = {
    age: [10, 100, "Enter an age between 10 and 100."],
    avg_daily_usage_hours: [0, 24, "Must be between 0 and 24 hours."],
    daily_unlocks: [0, 1000, "Must be 0 or higher."],
    study_hours: [0, 24, "Must be between 0 and 24 hours."],
    physical_activity_hours: [0, 24, "Must be between 0 and 24 hours."],
    sleep_hours_per_night: [0, 24, "Must be between 0 and 24 hours."],
  };

  function validateSingle(name, payload) {
    if (NUMERIC_RULES[name]) {
      const [min, max, rangeMsg] = NUMERIC_RULES[name];
      const val = payload[name];
      if (val === null || Number.isNaN(val)) return "This field is required.";
      if (val < min || val > max) return rangeMsg;
      return "";
    }
    const val = payload[name];
    if (!val || String(val).trim() === "") {
      return name === "stress_level" ? "Pick a stress level." : "Please select or enter a value.";
    }
    return "";
  }

  function validateAll(payload) {
    const fields = [
      "age", "country", "most_used_platform", "gender", "academic_level",
      "purpose_of_use", "avg_daily_usage_hours", "daily_unlocks",
      "study_hours", "physical_activity_hours", "sleep_hours_per_night", "stress_level",
    ];
    const errors = [];
    fields.forEach((name) => {
      const msg = validateSingle(name, payload);
      if (msg) errors.push([name, msg]);
    });
    return errors;
  }

  // ---------------------------------------------------------
  // Payload collection
  // ---------------------------------------------------------
  function collectPayload() {
    const fd = new FormData(form);
    return {
      age: fd.get("age") === "" ? NaN : parseInt(fd.get("age"), 10),
      gender: fd.get("gender") || "",
      country: (fd.get("country") || "").trim(),
      academic_level: fd.get("academic_level") || "",
      most_used_platform: fd.get("most_used_platform") || "",
      purpose_of_use: fd.get("purpose_of_use") || "",
      avg_daily_usage_hours: fd.get("avg_daily_usage_hours") === "" ? NaN : parseFloat(fd.get("avg_daily_usage_hours")),
      daily_unlocks: fd.get("daily_unlocks") === "" ? NaN : parseInt(fd.get("daily_unlocks"), 10),
      study_hours: fd.get("study_hours") === "" ? NaN : parseFloat(fd.get("study_hours")),
      physical_activity_hours: fd.get("physical_activity_hours") === "" ? NaN : parseFloat(fd.get("physical_activity_hours")),
      sleep_hours_per_night: fd.get("sleep_hours_per_night") === "" ? NaN : parseFloat(fd.get("sleep_hours_per_night")),
      stress_level: fd.get("stress_level") || "",
    };
  }

  // Live clear on input / change; validate on blur if field has value
  form.querySelectorAll("input:not([type='range']), select").forEach((el) => {
    el.addEventListener("input", () => clearFieldError(el));
    el.addEventListener("change", () => clearFieldError(el));
    if (el.type !== "radio") {
      el.addEventListener("blur", () => {
        if (el.value === "") return;
        const msg = validateSingle(el.name, collectPayload());
        if (msg) setFieldError(el.name, msg);
      });
    }
  });

  // ---------------------------------------------------------
  // UI states & result insights
  // ---------------------------------------------------------
  function showState(name) {
    stateIdle.hidden = name !== "idle";
    stateLoading.hidden = name !== "loading";
    stateResult.hidden = name !== "result";
    stateError.hidden = name !== "error";
    if (name !== "result") resultPanel.removeAttribute("data-band");
  }

  function setSubmitting(isSubmitting) {
    submitBtn.disabled = isSubmitting;
    submitBtn.classList.toggle("loading", isSubmitting);
  }

  function bandInfo(score) {
    if (score < 4.8) {
      return {
        key: "strained",
        label: "Strained signal",
        context: "Your habits suggest elevated strain right now. Small improvements in sleep or screen time can shift the baseline.",
      };
    }
    if (score < 7.0) {
      return {
        key: "balanced",
        label: "Balanced signal",
        context: "Your daily rhythm sits in a steady middle band, with clear room to protect recovery and focus.",
      };
    }
    return {
      key: "strong",
      label: "Strong signal",
      context: "Your habits line up with a well-supported, resilient baseline. Keep protecting this routine.",
    };
  }

  function getRangeWarnings(p) {
    const out = [];
    if (p.age < 18 || p.age > 24) out.push(`age (${p.age}; trained on 18–24)`);
    if (p.avg_daily_usage_hours < 1 || p.avg_daily_usage_hours > 8.8) {
      out.push(`screen time (${p.avg_daily_usage_hours}h; trained on 1–8.8h)`);
    }
    if (p.daily_unlocks < 62 || p.daily_unlocks > 273) {
      out.push(`unlocks (${p.daily_unlocks}; trained on 62–273)`);
    }
    if (p.sleep_hours_per_night < 3.6 || p.sleep_hours_per_night > 9.9) {
      out.push(`sleep (${p.sleep_hours_per_night}h; trained on 3.6–9.9h)`);
    }
    return out;
  }

  function getActionableTips(p) {
    const tips = [];
    if (p.avg_daily_usage_hours > 5.0) {
      tips.push(`Trim daily screen time by 1 hr (from ${p.avg_daily_usage_hours}h toward ≤4h) — strongest lever in the model.`);
    }
    if (p.sleep_hours_per_night < 7.0) {
      tips.push(`Aim for 7–8 hrs of sleep instead of ${p.sleep_hours_per_night}h to boost baseline recovery.`);
    }
    if (p.daily_unlocks > 175) {
      tips.push(`Batch notifications to bring phone unlocks down from ${p.daily_unlocks}/day.`);
    }
    if (p.physical_activity_hours < 1.0) {
      tips.push(`Add 20–30 minutes of daily movement (currently ${p.physical_activity_hours}h/day).`);
    }
    if ((p.stress_level === "High" || p.stress_level === "Very High") && tips.length < 3) {
      tips.push("Note: in this dataset, stress tracks closely with screen time and sleep, so changing stress alone moves the score only slightly.");
    }
    return tips.slice(0, 3);
  }

  function animateScoreNumber(target) {
    if (countAnimFrame) cancelAnimationFrame(countAnimFrame);
    if (reducedMotion.matches) {
      scoreNumberEl.textContent = target.toFixed(2);
      return;
    }
    const start = performance.now();
    const duration = 700;
    function tick(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      scoreNumberEl.textContent = (target * eased).toFixed(2);
      if (t < 1) {
        countAnimFrame = requestAnimationFrame(tick);
      }
    }
    countAnimFrame = requestAnimationFrame(tick);
  }

  function renderResult(score, payload) {
    const clamped = Math.max(0, Math.min(10, score));
    const band = bandInfo(clamped);

    resultPanel.dataset.band = band.key;
    scorePillEl.textContent = band.label;
    scoreContextEl.textContent = band.context;
    resultGaugeSvg.setAttribute("aria-label", `Predicted mental health score ${score.toFixed(2)} out of 10 (${band.label})`);

    mScreen.textContent = `${payload.avg_daily_usage_hours}h`;
    mSleep.textContent = `${payload.sleep_hours_per_night}h`;
    mUnlocks.textContent = String(payload.daily_unlocks);
    mStress.textContent = payload.stress_level === "Very High" ? "V. High" : payload.stress_level;

    if (lastScore !== null) {
      const diff = score - lastScore;
      if (Math.abs(diff) >= 0.01) {
        scoreDeltaEl.hidden = false;
        scoreDeltaEl.className = `score-delta ${diff > 0 ? "up" : "down"}`;
        scoreDeltaEl.textContent = `${diff > 0 ? "+" : ""}${diff.toFixed(2)} vs last reading`;
      } else {
        scoreDeltaEl.hidden = false;
        scoreDeltaEl.className = "score-delta";
        scoreDeltaEl.textContent = "Unchanged vs last reading";
      }
    } else {
      scoreDeltaEl.hidden = true;
    }

    const outOfRange = getRangeWarnings(payload);
    if (outOfRange.length) {
      rangeWarningEl.hidden = false;
      rangeWarningText.textContent = `Outside training data: ${outOfRange.join(", ")}. Treat this estimate cautiously.`;
    } else {
      rangeWarningEl.hidden = true;
    }

    const tips = getActionableTips(payload);
    if (tips.length) {
      tipsBlockEl.hidden = false;
      tipsListEl.innerHTML = "";
      tips.forEach((txt) => {
        const li = document.createElement("li");
        li.textContent = txt;
        tipsListEl.appendChild(li);
      });
    } else {
      tipsBlockEl.hidden = true;
    }

    showState("result");

    // Reset arc & marker then animate smoothly
    gaugeFill.style.transition = "none";
    setGaugeVisual(0);
    requestAnimationFrame(() => {
      gaugeFill.style.transition = "";
      setGaugeVisual(clamped);
    });
    animateScoreNumber(score);

    lastScore = score;
    addToHistory(score, band.key, payload);
  }

  function renderError(label, copy) {
    errorLabelEl.textContent = label;
    errorCopyEl.textContent = copy;
    showState("error");
  }

  // ---------------------------------------------------------
  // Recent readings history (localStorage)
  // ---------------------------------------------------------
  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY) : [];
    } catch {
      return [];
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
      // ignore storage quota failures
    }
  }

  function addToHistory(score, bandKey, payload) {
    history.unshift({
      score,
      bandKey,
      screen: payload.avg_daily_usage_hours,
      sleep: payload.sleep_hours_per_night,
      stress: payload.stress_level,
      platform: payload.most_used_platform,
    });
    history = history.slice(0, MAX_HISTORY);
    saveHistory();
    renderHistory();
  }

  function renderHistory() {
    if (!history.length) {
      historyPanel.hidden = true;
      return;
    }
    historyPanel.hidden = false;
    historyList.innerHTML = "";
    history.forEach((item) => {
      const li = document.createElement("li");
      li.className = "history-item";

      const meta = document.createElement("div");
      meta.className = "history-meta";

      const summary = document.createElement("span");
      summary.className = "history-summary";
      summary.textContent = `${item.platform} · ${item.stress} stress`;

      const sub = document.createElement("span");
      sub.className = "history-sub";
      sub.textContent = `${item.screen}h screen · ${item.sleep}h sleep`;

      meta.append(summary, sub);

      const badge = document.createElement("span");
      badge.className = `history-score ${item.bandKey}`;
      badge.textContent = item.score.toFixed(2);

      li.append(meta, badge);
      historyList.appendChild(li);
    });
  }

  historyClearBtn.addEventListener("click", () => {
    history = [];
    lastScore = null;
    saveHistory();
    renderHistory();
  });

  renderHistory();

  // ---------------------------------------------------------
  // Parse FastAPI / Pydantic 422 errors into field messages
  // ---------------------------------------------------------
  function applyServerValidationErrors(detail) {
    if (!Array.isArray(detail)) return false;
    let matched = false;
    detail.forEach((err) => {
      const field = Array.isArray(err.loc) ? err.loc[err.loc.length - 1] : null;
      if (field && fieldContainer(field)) {
        setFieldError(field, err.msg || "Invalid value.");
        matched = true;
      }
    });
    return matched;
  }

  // ---------------------------------------------------------
  // Submit handler
  // ---------------------------------------------------------
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAllErrors();

    const payload = collectPayload();
    const errors = validateAll(payload);

    if (errors.length > 0) {
      errors.forEach(([name, msg]) => setFieldError(name, msg));
      const firstControl = form.querySelector(`[name="${errors[0][0]}"]`);
      firstControl?.focus?.();
      return;
    }

    setSubmitting(true);
    showState("loading");

    try {
      const res = await fetch(`${API_BASE}/predict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      apiStatusEl.dataset.state = "online";
      apiStatusText.textContent = "API online";

      if (res.status === 422) {
        const body = await res.json().catch(() => null);
        const matched = body && applyServerValidationErrors(body.detail);
        renderError(
          "Check your inputs",
          matched
            ? "The API rejected a few fields — details are highlighted on the form."
            : "The API rejected this submission. Please review your inputs and try again."
        );
        return;
      }

      if (!res.ok) {
        let detailMsg = `The API responded with status ${res.status}.`;
        const body = await res.json().catch(() => null);
        if (body && typeof body.detail === "string") detailMsg = body.detail;
        renderError("Prediction failed", detailMsg);
        return;
      }

      const data = await res.json();
      if (typeof data.predicted_mental_health_score !== "number") {
        renderError("Unexpected response", "The API responded, but the score was missing or malformed.");
        return;
      }

      renderResult(data.predicted_mental_health_score, payload);
    } catch {
      apiStatusEl.dataset.state = "offline";
      apiStatusText.textContent = "API offline";
      renderError(
        "Can't reach the server",
        `Couldn't connect to ${API_BASE}. Make sure the backend is running (uvicorn main:app --port 2200 --reload).`
      );
    } finally {
      setSubmitting(false);
    }
  });

  resetBtn.addEventListener("click", () => {
    document.getElementById("avg_daily_usage_hours").focus();
  });

  errorRetryBtn.addEventListener("click", () => {
    checkApiHealth();
    showState("idle");
  });

  updateHabitFeedback();
})();
