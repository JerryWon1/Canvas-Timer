(function () {
  const STORAGE_KEY = "canvasActivityTimerState";
  const DEFAULT_MINUTES = 30;
  const OVERLAY_ID = "canvas-activity-timer";
  const explicitPatterns = [
    /Activity\s*Time\s*[:\-]?\s*(\d+)\s*(minutes?|mins?|min)\b/i
  ];
  const fallbackPatterns = [
    /Time\s*[:\-]?\s*(\d+)\s*(minutes?|mins?|min)\b/i
  ];

  let state = {
    detectedMinutes: DEFAULT_MINUTES,
    remainingSeconds: DEFAULT_MINUTES * 60,
    isRunning: false,
    endTimestamp: null,
    overlayVisible: true
  };
  let overlay = null;
  let timeEl = null;
  let startButton = null;
  let pauseButton = null;
  let resetButton = null;
  let closeButton = null;
  let intervalId = null;
  let initialized = false;

  function parseActivityTime(text) {
    for (const pattern of explicitPatterns) {
      const match = text.match(pattern);
      if (match) {
        return Number.parseInt(match[1], 10);
      }
    }

    for (const pattern of fallbackPatterns) {
      const match = text.match(pattern);
      if (match) {
        return Number.parseInt(match[1], 10);
      }
    }

    return DEFAULT_MINUTES;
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

  function detectMinutesFromPage() {
    const pageText = document.body ? document.body.innerText || "" : "";
    return parseActivityTime(pageText);
  }

  function saveState() {
    chrome.storage.local.set({ [STORAGE_KEY]: state });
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
    timeEl = overlay.querySelector(".cat-time");
    startButton = overlay.querySelector("#cat-start");
    pauseButton = overlay.querySelector("#cat-pause");
    resetButton = overlay.querySelector("#cat-reset");
    closeButton = overlay.querySelector("#cat-close");

    startButton.addEventListener("click", startTimer);
    pauseButton.addEventListener("click", pauseTimer);
    resetButton.addEventListener("click", resetTimer);
    closeButton.addEventListener("click", closeOverlay);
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
    } else {
      state.detectedMinutes = Number.isFinite(state.detectedMinutes) ? state.detectedMinutes : initialMinutes;
      state.remainingSeconds = Number.isFinite(state.remainingSeconds)
        ? state.remainingSeconds
        : initialMinutes * 60;
    }

    state.overlayVisible = true;

    overlay = document.createElement("div");
    overlay.id = OVERLAY_ID;
    overlay.innerHTML = `
      <div class="cat-header">Activity Timer</div>
      <div class="cat-time">${formatTime(state.remainingSeconds)}</div>
      <div class="cat-controls">
        <button id="cat-start" type="button">Start</button>
        <button id="cat-pause" type="button">Pause</button>
        <button id="cat-reset" type="button">Reset</button>
        <button id="cat-close" type="button">Close</button>
      </div>
    `;

    document.body.appendChild(overlay);
    bindControls();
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
      overlayVisible: savedState.overlayVisible !== false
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
    render();
    saveState();
  }

  function init() {
    if (initialized || !document.body) {
      return;
    }

    initialized = true;

    const detectedMinutes = detectMinutesFromPage();

    chrome.storage.local.get([STORAGE_KEY], (result) => {
      const savedState = result[STORAGE_KEY];
      const hadSavedState = applyState(savedState);

      if (hadSavedState && state.overlayVisible === false) {
        return;
      }

      if (!hadSavedState) {
        state.detectedMinutes = detectedMinutes;
        state.remainingSeconds = detectedMinutes * 60;
        state.isRunning = false;
        state.endTimestamp = null;
        state.overlayVisible = true;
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

    if (message.action === "getDetectedTime") {
      sendResponse({
        minutes: state.detectedMinutes,
        hasOverlay: Boolean(overlay),
        isRunning: state.isRunning,
        remainingSeconds: state.remainingSeconds
      });
      return false;
    }

    if (message.action === "showTimer") {
      const minutes = Number.isFinite(message.minutes) && message.minutes > 0
        ? Math.floor(message.minutes)
        : detectMinutesFromPage();

      ensureOverlay(minutes || DEFAULT_MINUTES);
      sendResponse({ ok: true, minutes: state.detectedMinutes });
      return false;
    }

    return false;
  });

  init();

  const observer = new MutationObserver(() => {
    if (!initialized) {
      init();
    }
  });

  observer.observe(document.documentElement, { childList: true, subtree: true });
})();