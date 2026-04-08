(function () {
  const STORAGE_KEY = "canvasActivityTimerState";
  const DEFAULT_MINUTES = 30;
  const OVERLAY_ID = "canvas-activity-timer";
  const DEFAULT_THEME_COLOR = "#111827";

  let state = {
    detectedMinutes: DEFAULT_MINUTES,
    remainingSeconds: DEFAULT_MINUTES * 60,
    isRunning: false,
    endTimestamp: null,
    overlayVisible: true
  };
  let overlay = null;
  let timeEl = null;
  let headerEl = null;
  let startButton = null;
  let pauseButton = null;
  let resetButton = null;
  let closeButton = null;
  let colorInput = null;
  let intervalId = null;
  let initialized = false;
  let dragState = null;
  let resizeState = null;
  let lastSelectedText = "";

  const DEFAULT_OVERLAY_LAYOUT = {
    width: 260,
    height: 220,
    right: 16,
    top: 16
  };
  const MIN_OVERLAY_WIDTH = 220;
  const MIN_OVERLAY_HEIGHT = 220;

  function parseMinutesFromText(text) {
    if (!text || typeof text !== "string") {
      return null;
    }

    const hoursMatch = text.match(/(\d+)\s*(hours?|hrs?|hr)\b/i);
    const minutesMatch = text.match(/(\d+)\s*(minutes?|mins?|min)\b/i);

    let totalMinutes = 0;

    if (hoursMatch) {
      totalMinutes += Number.parseInt(hoursMatch[1], 10) * 60;
    }

    if (minutesMatch) {
      totalMinutes += Number.parseInt(minutesMatch[1], 10);
    }

    if (totalMinutes > 0) {
      return totalMinutes;
    }

    const numericOnlyMatch = text.match(/\b(\d{1,4})\b/);
    if (numericOnlyMatch) {
      const rawValue = Number.parseInt(numericOnlyMatch[1], 10);
      return rawValue > 0 ? rawValue : null;
    }

    return null;
  }

  function isValidHexColor(value) {
    return typeof value === "string" && /^#([0-9a-f]{6})$/i.test(value);
  }

  function hexToRgb(hexColor) {
    const hex = hexColor.replace("#", "");
    return {
      r: Number.parseInt(hex.slice(0, 2), 16),
      g: Number.parseInt(hex.slice(2, 4), 16),
      b: Number.parseInt(hex.slice(4, 6), 16)
    };
  }

  function applyThemeColor(themeColor) {
    if (!overlay) {
      return;
    }

    const safeColor = isValidHexColor(themeColor) ? themeColor : DEFAULT_THEME_COLOR;
    const { r, g, b } = hexToRgb(safeColor);

    overlay.style.setProperty("--cat-theme", safeColor);
    overlay.style.setProperty("--cat-theme-soft", `rgba(${r}, ${g}, ${b}, 0.14)`);
    overlay.style.setProperty("--cat-theme-mid", `rgba(${r}, ${g}, ${b}, 0.25)`);
    overlay.style.setProperty("--cat-theme-strong", `rgba(${r}, ${g}, ${b}, 0.85)`);

    if (colorInput && colorInput.value !== safeColor) {
      colorInput.value = safeColor;
    }
  }

  function formatTime(totalSeconds) {
    const safeSeconds = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const seconds = safeSeconds % 60;

    if (hours >= 1) {
      return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    }

    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  function getSelectedText() {
    const selection = window.getSelection();
    return selection ? selection.toString().trim() : "";
  }

  function updateLastSelectedText() {
    const selectedText = getSelectedText();
    if (selectedText) {
      lastSelectedText = selectedText;
      window.__catLastSelection = selectedText;
    }
  }

  function getEffectiveSelectedText() {
    const selectedText = getSelectedText();
    if (selectedText) {
      lastSelectedText = selectedText;
      window.__catLastSelection = selectedText;
      return selectedText;
    }

    if (typeof window.__catLastSelection === "string" && window.__catLastSelection.trim()) {
      lastSelectedText = window.__catLastSelection.trim();
    }

    return lastSelectedText;
  }

  function detectMinutesFromSelection() {
    const selectedText = getEffectiveSelectedText();
    const parsedMinutes = parseMinutesFromText(selectedText);
    return Number.isFinite(parsedMinutes) ? parsedMinutes : DEFAULT_MINUTES;
  }

  function saveState() {
    chrome.storage.local.set({ [STORAGE_KEY]: state });
  }

  function getLayout() {
    return {
      width: Math.max(MIN_OVERLAY_WIDTH, Number.isFinite(state.width) ? state.width : DEFAULT_OVERLAY_LAYOUT.width),
      height: Math.max(MIN_OVERLAY_HEIGHT, Number.isFinite(state.height) ? state.height : DEFAULT_OVERLAY_LAYOUT.height),
      x: Number.isFinite(state.x) ? state.x : null,
      y: Number.isFinite(state.y) ? state.y : DEFAULT_OVERLAY_LAYOUT.top
    };
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function setOverlayLayout() {
    if (!overlay) {
      return;
    }

    const layout = getLayout();
    const width = Math.max(MIN_OVERLAY_WIDTH, layout.width);
    const height = Math.max(MIN_OVERLAY_HEIGHT, layout.height);
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
    const maxX = Math.max(16, viewportWidth - width - 16);
    const maxY = Math.max(16, viewportHeight - height - 16);
    const x = clamp(Number.isFinite(layout.x) ? layout.x : viewportWidth - width - DEFAULT_OVERLAY_LAYOUT.right, 16, maxX);
    const y = clamp(layout.y, 16, maxY);

    state.width = width;
    state.height = height;
    state.x = x;
    state.y = y;

    overlay.style.width = `${width}px`;
    overlay.style.height = `${height}px`;
    overlay.style.left = `${x}px`;
    overlay.style.top = `${y}px`;
    overlay.style.right = "auto";
    overlay.style.bottom = "auto";
  }

  function finishDragOrResize() {
    dragState = null;
    resizeState = null;
    saveState();
  }

  function onPointerMove(event) {
    if (!overlay) {
      return;
    }

    if (dragState) {
      const nextX = clamp(event.clientX - dragState.offsetX, 16, Math.max(16, window.innerWidth - state.width - 16));
      const nextY = clamp(event.clientY - dragState.offsetY, 16, Math.max(16, window.innerHeight - state.height - 16));

      state.x = nextX;
      state.y = nextY;
      setOverlayLayout();
      return;
    }

    if (resizeState) {
      const deltaX = event.clientX - resizeState.startX;
      const deltaY = event.clientY - resizeState.startY;
      const minWidth = MIN_OVERLAY_WIDTH;
      const minHeight = MIN_OVERLAY_HEIGHT;
      const maxWidth = Math.max(minWidth, window.innerWidth - 16 - resizeState.startLeft);
      const maxHeight = Math.max(minHeight, window.innerHeight - 16 - resizeState.startTop);

      let nextLeft = resizeState.startLeft;
      let nextTop = resizeState.startTop;
      let nextWidth = resizeState.startWidth;
      let nextHeight = resizeState.startHeight;

      if (resizeState.direction.includes("e")) {
        nextWidth = clamp(resizeState.startWidth + deltaX, minWidth, maxWidth);
      }

      if (resizeState.direction.includes("s")) {
        nextHeight = clamp(resizeState.startHeight + deltaY, minHeight, maxHeight);
      }

      if (resizeState.direction.includes("w")) {
        nextWidth = clamp(resizeState.startWidth - deltaX, minWidth, maxWidth);
        nextLeft = resizeState.startLeft + (resizeState.startWidth - nextWidth);
      }

      if (resizeState.direction.includes("n")) {
        nextHeight = clamp(resizeState.startHeight - deltaY, minHeight, maxHeight);
        nextTop = resizeState.startTop + (resizeState.startHeight - nextHeight);
      }

      state.x = clamp(nextLeft, 16, Math.max(16, window.innerWidth - nextWidth - 16));
      state.y = clamp(nextTop, 16, Math.max(16, window.innerHeight - nextHeight - 16));
      state.width = nextWidth;
      state.height = nextHeight;
      setOverlayLayout();
    }
  }

  function onPointerUp() {
    if (!dragState && !resizeState) {
      return;
    }

    finishDragOrResize();
    window.removeEventListener("mousemove", onPointerMove);
    window.removeEventListener("mouseup", onPointerUp);
  }

  function startDrag(event) {
    if (
      event.target.closest("#cat-close") ||
      event.target.closest(".cat-resize-handle") ||
      event.target.closest(".cat-theme-control")
    ) {
      return;
    }

    event.preventDefault();
    const rect = overlay.getBoundingClientRect();
    dragState = {
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top
    };
    window.addEventListener("mousemove", onPointerMove);
    window.addEventListener("mouseup", onPointerUp);
  }

  function startResize(event) {
    event.preventDefault();
    event.stopPropagation();

    const rect = overlay.getBoundingClientRect();
    resizeState = {
      direction: event.currentTarget.dataset.direction,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      startWidth: rect.width,
      startHeight: rect.height
    };

    window.addEventListener("mousemove", onPointerMove);
    window.addEventListener("mouseup", onPointerUp);
  }

  function render() {
    if (!timeEl) {
      return;
    }

    timeEl.textContent = formatTime(state.remainingSeconds);
    startButton.disabled = state.isRunning || state.remainingSeconds <= 0;
    pauseButton.disabled = !state.isRunning;
    resetButton.disabled = state.remainingSeconds === state.detectedMinutes * 60 && !state.isRunning;
  }

  function openFullscreenTimerTab() {
    const themeColor = isValidHexColor(state.themeColor) ? state.themeColor : DEFAULT_THEME_COLOR;
    const remainingSeconds = state.isRunning && typeof state.endTimestamp === "number"
      ? Math.max(0, Math.ceil((state.endTimestamp - Date.now()) / 1000))
      : Math.max(0, state.remainingSeconds);
    const detectedSeconds = Math.max(60, state.detectedMinutes * 60);

    const initialState = {
      remainingSeconds,
      isRunning: state.isRunning,
      endTimestamp: state.isRunning ? Date.now() + remainingSeconds * 1000 : null,
      resetSeconds: detectedSeconds,
      themeColor
    };

    const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Timer Focus View</title>
    <style>
      :root { color-scheme: light; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        width: 100vw;
        height: 100vh;
        display: grid;
        place-items: center;
        background: #ffffff;
        color: ${themeColor};
        font-family: Arial, Helvetica, sans-serif;
      }
      #focus-time {
        font-size: min(36vw, 340px);
        font-weight: 800;
        line-height: 1;
        letter-spacing: -0.04em;
        user-select: none;
      }
    </style>
  </head>
  <body>
    <div id="focus-time">00:00</div>
    <script>
      const timerEl = document.getElementById("focus-time");
      const state = ${JSON.stringify(initialState)};
      let intervalId = null;

      function formatTime(totalSeconds) {
        const safeSeconds = Math.max(0, Math.floor(totalSeconds));
        const hours = Math.floor(safeSeconds / 3600);
        const minutes = Math.floor((safeSeconds % 3600) / 60);
        const seconds = safeSeconds % 60;

        if (hours >= 1) {
          return String(hours).padStart(2, "0") + ":" + String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");
        }

        return String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");
      }

      function render() {
        timerEl.textContent = formatTime(state.remainingSeconds);
      }

      function tick() {
        if (!state.isRunning) {
          return;
        }

        if (typeof state.endTimestamp === "number") {
          state.remainingSeconds = Math.max(0, Math.ceil((state.endTimestamp - Date.now()) / 1000));
        } else {
          state.remainingSeconds = Math.max(0, state.remainingSeconds - 1);
        }

        if (state.remainingSeconds <= 0) {
          state.remainingSeconds = 0;
          state.isRunning = false;
          state.endTimestamp = null;
          clearInterval(intervalId);
          intervalId = null;
        }

        render();
      }

      render();
      if (state.isRunning) {
        intervalId = setInterval(tick, 1000);
      }
    <\/script>
  </body>
</html>`;

    const blobUrl = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const fullscreenTab = window.open(blobUrl, "_blank");
    if (!fullscreenTab) {
      URL.revokeObjectURL(blobUrl);
      return;
    }

    // Allow the new tab to load before releasing the Blob URL.
    setTimeout(() => {
      URL.revokeObjectURL(blobUrl);
    }, 60 * 1000);
  }

  function playTimerRinger() {
    try {
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const now = audioContext.currentTime;
      const durations = [0, 0.25, 0.5];

      durations.forEach((offset, index) => {
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();

        oscillator.type = "sine";
        oscillator.frequency.value = index % 2 === 0 ? 880 : 660;

        gainNode.gain.setValueAtTime(0.0001, now + offset);
        gainNode.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.02);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.2);

        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);

        oscillator.start(now + offset);
        oscillator.stop(now + offset + 0.22);
      });

      setTimeout(() => {
        audioContext.close().catch(() => {});
      }, 1200);
    } catch (error) {
      // If audio playback is blocked by browser policy, fail silently.
    }
  }

  function stopInterval() {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }

  function tick() {
    if (!state.isRunning) {
      return;
    }

    if (typeof state.endTimestamp === "number") {
      state.remainingSeconds = Math.max(0, Math.ceil((state.endTimestamp - Date.now()) / 1000));
    } else {
      state.remainingSeconds = Math.max(0, state.remainingSeconds - 1);
    }

    if (state.remainingSeconds <= 0) {
      state.remainingSeconds = 0;
      state.isRunning = false;
      state.endTimestamp = null;
      stopInterval();
      playTimerRinger();
    }

    render();
    saveState();
  }

  function startTimer() {
    if (state.remainingSeconds <= 0) {
      state.remainingSeconds = state.detectedMinutes * 60;
    }

    state.isRunning = true;
    state.endTimestamp = Date.now() + state.remainingSeconds * 1000;
    stopInterval();
    intervalId = setInterval(tick, 1000);
    render();
    saveState();
  }

  function pauseTimer() {
    if (!state.isRunning) {
      return;
    }

    tick();
    state.isRunning = false;
    state.endTimestamp = null;
    stopInterval();
    render();
    saveState();
  }

  function resetTimer() {
    state.remainingSeconds = state.detectedMinutes * 60;
    state.isRunning = false;
    state.endTimestamp = null;
    stopInterval();
    render();
    saveState();
  }

  function closeOverlay() {
    state.overlayVisible = false;
    stopInterval();
    if (overlay) {
      overlay.remove();
      overlay = null;
    }
    saveState();
  }

  function bindControls() {
    headerEl = overlay.querySelector(".cat-header");
    timeEl = overlay.querySelector(".cat-time");
    startButton = overlay.querySelector("#cat-start");
    pauseButton = overlay.querySelector("#cat-pause");
    resetButton = overlay.querySelector("#cat-reset");
    closeButton = overlay.querySelector("#cat-close");
    colorInput = overlay.querySelector("#cat-color");

    headerEl.addEventListener("mousedown", startDrag);
    startButton.addEventListener("click", startTimer);
    pauseButton.addEventListener("click", pauseTimer);
    resetButton.addEventListener("click", resetTimer);
    closeButton.addEventListener("click", closeOverlay);
    timeEl.addEventListener("click", openFullscreenTimerTab);
    colorInput.addEventListener("input", (event) => {
      const pickedColor = event.target.value;
      state.themeColor = isValidHexColor(pickedColor) ? pickedColor : DEFAULT_THEME_COLOR;
      applyThemeColor(state.themeColor);
      saveState();
    });

    overlay.querySelectorAll(".cat-resize-handle").forEach((handle) => {
      handle.addEventListener("mousedown", startResize);
    });
  }

  function createOverlay(initialMinutes, options = {}) {
    if (overlay) {
      return overlay;
    }

    const preserveExistingState = Boolean(options.preserveExistingState);

    if (!preserveExistingState) {
      state.detectedMinutes = initialMinutes;
      state.remainingSeconds = initialMinutes * 60;
      state.isRunning = false;
      state.endTimestamp = null;
      state.width = DEFAULT_OVERLAY_LAYOUT.width;
      state.height = DEFAULT_OVERLAY_LAYOUT.height;
      state.x = null;
      state.y = DEFAULT_OVERLAY_LAYOUT.top;
      state.themeColor = DEFAULT_THEME_COLOR;
    } else {
      state.detectedMinutes = Number.isFinite(state.detectedMinutes) ? state.detectedMinutes : initialMinutes;
      state.remainingSeconds = Number.isFinite(state.remainingSeconds)
        ? state.remainingSeconds
        : initialMinutes * 60;
      state.width = Number.isFinite(state.width) ? state.width : DEFAULT_OVERLAY_LAYOUT.width;
      state.height = Number.isFinite(state.height) ? state.height : DEFAULT_OVERLAY_LAYOUT.height;
      state.x = Number.isFinite(state.x) ? state.x : null;
      state.y = Number.isFinite(state.y) ? state.y : DEFAULT_OVERLAY_LAYOUT.top;
      state.themeColor = isValidHexColor(state.themeColor) ? state.themeColor : DEFAULT_THEME_COLOR;
    }

    state.overlayVisible = true;

    overlay = document.createElement("div");
    overlay.id = OVERLAY_ID;
    overlay.innerHTML = `
      <div class="cat-header">
        <span class="cat-title">Activity Timer</span>
        <div class="cat-header-actions">
          <input
            id="cat-color"
            class="cat-color-input cat-theme-control"
            type="color"
            value="${isValidHexColor(state.themeColor) ? state.themeColor : DEFAULT_THEME_COLOR}"
            title="Choose timer color"
            aria-label="Choose timer color"
          />
          <button id="cat-close" class="cat-close" type="button" aria-label="Close timer">×</button>
        </div>
      </div>
      <div class="cat-time">${formatTime(state.remainingSeconds)}</div>
      <div class="cat-controls">
        <button id="cat-start" type="button">Start</button>
        <button id="cat-pause" type="button">Pause</button>
        <button id="cat-reset" type="button">Reset</button>
      </div>
      <div class="cat-resize-handle cat-resize-nw" data-direction="nw"></div>
      <div class="cat-resize-handle cat-resize-ne" data-direction="ne"></div>
      <div class="cat-resize-handle cat-resize-sw" data-direction="sw"></div>
      <div class="cat-resize-handle cat-resize-se" data-direction="se"></div>
    `;

    document.body.appendChild(overlay);
    bindControls();
    applyThemeColor(state.themeColor);
    setOverlayLayout();
    render();
    saveState();
    return overlay;
  }

  function applyState(savedState) {
    if (!savedState || typeof savedState !== "object") {
      return false;
    }

    state = {
      detectedMinutes: Number.isFinite(savedState.detectedMinutes) ? savedState.detectedMinutes : DEFAULT_MINUTES,
      remainingSeconds: Number.isFinite(savedState.remainingSeconds)
        ? savedState.remainingSeconds
        : DEFAULT_MINUTES * 60,
      isRunning: Boolean(savedState.isRunning),
      endTimestamp: Number.isFinite(savedState.endTimestamp) ? savedState.endTimestamp : null,
      overlayVisible: savedState.overlayVisible !== false,
      width: Number.isFinite(savedState.width) ? savedState.width : DEFAULT_OVERLAY_LAYOUT.width,
      height: Number.isFinite(savedState.height) ? savedState.height : DEFAULT_OVERLAY_LAYOUT.height,
      x: Number.isFinite(savedState.x) ? savedState.x : null,
      y: Number.isFinite(savedState.y) ? savedState.y : DEFAULT_OVERLAY_LAYOUT.top,
      themeColor: isValidHexColor(savedState.themeColor) ? savedState.themeColor : DEFAULT_THEME_COLOR
    };

    if (state.isRunning && typeof state.endTimestamp === "number") {
      state.remainingSeconds = Math.max(0, Math.ceil((state.endTimestamp - Date.now()) / 1000));
      if (state.remainingSeconds <= 0) {
        state.remainingSeconds = 0;
        state.isRunning = false;
        state.endTimestamp = null;
      }
    }

    return true;
  }

  function ensureOverlay(minutes) {
    if (!overlay) {
      createOverlay(minutes);
      return;
    }

    state.detectedMinutes = minutes;
    if (!state.isRunning && state.remainingSeconds === 0) {
      state.remainingSeconds = minutes * 60;
    }

    state.overlayVisible = true;
    overlay.style.display = "block";
    applyThemeColor(state.themeColor);
    setOverlayLayout();
    render();
    saveState();
  }

  function init() {
    if (initialized || !document.body) {
      return;
    }

    initialized = true;

    chrome.storage.local.get([STORAGE_KEY], (result) => {
      const savedState = result[STORAGE_KEY];
      const hadSavedState = applyState(savedState);

      if (hadSavedState && state.overlayVisible === false) {
        return;
      }

      if (!hadSavedState) {
        state.detectedMinutes = DEFAULT_MINUTES;
        state.remainingSeconds = DEFAULT_MINUTES * 60;
        state.isRunning = false;
        state.endTimestamp = null;
        state.overlayVisible = true;
        state.themeColor = DEFAULT_THEME_COLOR;
      }

      createOverlay(state.detectedMinutes, { preserveExistingState: hadSavedState });

      if (state.isRunning) {
        stopInterval();
        intervalId = setInterval(tick, 1000);
        render();
      }
    });
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message !== "object") {
      return false;
    }

    if (message.action === "getSelectedTime" || message.action === "getDetectedTime") {
      const liveSelectedMinutes = detectMinutesFromSelection();

      sendResponse({
        minutes: liveSelectedMinutes,
        hasOverlay: Boolean(overlay),
        isRunning: state.isRunning,
        remainingSeconds: state.remainingSeconds
      });
      return false;
    }

    if (message.action === "showTimer") {
      const minutes = Number.isFinite(message.minutes) && message.minutes > 0
        ? Math.floor(message.minutes)
        : detectMinutesFromSelection();

      if (!state.isRunning && message.forceReset === true) {
        state.remainingSeconds = minutes * 60;
      }

      ensureOverlay(minutes || DEFAULT_MINUTES);
      sendResponse({ ok: true, minutes: state.detectedMinutes });
      return false;
    }

    return false;
  });

  init();

  updateLastSelectedText();

  document.addEventListener("selectionchange", updateLastSelectedText);
  document.addEventListener("mouseup", updateLastSelectedText);
  document.addEventListener("keyup", updateLastSelectedText);

  const observer = new MutationObserver(() => {
    if (!initialized) {
      init();
    }
  });

  observer.observe(document.documentElement, { childList: true, subtree: true });
})();