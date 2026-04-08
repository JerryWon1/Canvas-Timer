document.addEventListener("DOMContentLoaded", () => {
  const detectedTimeEl = document.getElementById("detected-time");
  const minutesInput = document.getElementById("minutes-input");
  const showTimerButton = document.getElementById("show-timer");
  const statusEl = document.getElementById("status");

  function setStatus(message) {
    statusEl.textContent = message;
  }

  function setDetectedTime(minutes) {
    detectedTimeEl.textContent = `Detected time: ${minutes} minute${minutes === 1 ? "" : "s"}`;
    if (!minutesInput.value || Number(minutesInput.value) === 30) {
      minutesInput.value = String(minutes);
    }
  }

  function getActiveTab(callback) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      callback(tabs && tabs[0] ? tabs[0] : null);
    });
  }

  getActiveTab((tab) => {
    if (!tab || typeof tab.id !== "number") {
      detectedTimeEl.textContent = "Detected time: unavailable";
      setStatus("Open a Canvas assignment page first.");
      return;
    }

    chrome.tabs.sendMessage(tab.id, { action: "getDetectedTime" }, (response) => {
      if (chrome.runtime.lastError || !response) {
        detectedTimeEl.textContent = "Detected time: unavailable";
        setStatus("This page does not look like a Canvas assignment page.");
        return;
      }

      setDetectedTime(response.minutes || 30);
      if (response.isRunning) {
        setStatus(`Timer running with ${Math.max(0, Math.ceil(response.remainingSeconds / 60))} minute(s) left.`);
      }
    });

    showTimerButton.addEventListener("click", () => {
      const overrideMinutes = Number.parseInt(minutesInput.value, 10);
      const minutes = Number.isFinite(overrideMinutes) && overrideMinutes > 0 ? overrideMinutes : null;

      chrome.tabs.sendMessage(tab.id, { action: "showTimer", minutes }, (response) => {
        if (chrome.runtime.lastError || !response) {
          setStatus("Unable to show the timer on this tab.");
          return;
        }

        setStatus(`Timer ready for ${response.minutes} minute(s).`);
        setDetectedTime(response.minutes || 30);
      });
    });
  });
});