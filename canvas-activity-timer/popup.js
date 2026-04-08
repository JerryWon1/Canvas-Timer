document.addEventListener("DOMContentLoaded", () => {
  const detectedTimeEl = document.getElementById("detected-time");
  const minutesInput = document.getElementById("minutes-input");
  const showTimerButton = document.getElementById("show-timer");
  const statusEl = document.getElementById("status");
  let latestSelectedMinutes = 30;

  function setStatus(message) {
    statusEl.textContent = message;
  }

  function setSelectedTime(minutes) {
    detectedTimeEl.textContent = `Selected time: ${minutes} minute${minutes === 1 ? "" : "s"}`;
  }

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

  function getSelectedMinutesFromTab(tabId, callback) {
    chrome.scripting.executeScript(
      {
        target: { tabId, allFrames: true },
        func: () => {
          const selection = window.getSelection();
          const selectedText = selection ? selection.toString().trim() : "";
          if (selectedText) {
            window.__catLastSelection = selectedText;
            return selectedText;
          }

          return typeof window.__catLastSelection === "string" ? window.__catLastSelection : "";
        }
      },
      (results) => {
        if (chrome.runtime.lastError || !Array.isArray(results)) {
          callback(null);
          return;
        }

        const combinedSelection = results
          .map((entry) => (entry && typeof entry.result === "string" ? entry.result.trim() : ""))
          .find((value) => value.length > 0);

        callback(parseMinutesFromText(combinedSelection || ""));
      }
    );
  }

  function getActiveTab(callback) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      callback(tabs && tabs[0] ? tabs[0] : null);
    });
  }

  function ensureTimerScriptOnTab(tabId, callback) {
    chrome.tabs.sendMessage(tabId, { action: "getDetectedTime" }, (response) => {
      if (!chrome.runtime.lastError && response) {
        callback(true);
        return;
      }

      chrome.scripting.insertCSS(
        {
          target: { tabId, allFrames: true },
          files: ["overlay.css"]
        },
        () => {
          chrome.scripting.executeScript(
            {
              target: { tabId, allFrames: true },
              files: ["content.js"]
            },
            () => {
              if (chrome.runtime.lastError) {
                callback(false);
                return;
              }

              callback(true);
            }
          );
        }
      );
    });
  }

  getActiveTab((tab) => {
    if (!tab || typeof tab.id !== "number") {
      detectedTimeEl.textContent = "Selected time: unavailable";
      setStatus("Open any web page, highlight time text, then click the timer button.");
      return;
    }

    ensureTimerScriptOnTab(tab.id, (ready) => {
      if (!ready) {
        detectedTimeEl.textContent = "Selected time: unavailable";
        setStatus("This tab blocks extension scripts. Try a normal web page.");
        return;
      }

      getSelectedMinutesFromTab(tab.id, (selectedMinutes) => {
        if (Number.isFinite(selectedMinutes) && selectedMinutes > 0) {
          latestSelectedMinutes = selectedMinutes;
          setSelectedTime(selectedMinutes);
        } else {
          detectedTimeEl.textContent = "Selected time: unavailable";
          setStatus("Highlight text like '20 minutes' on the page first.");
        }
      });
    });

    showTimerButton.addEventListener("click", () => {
      const overrideMinutes = Number.parseInt(minutesInput.value, 10);
      if (Number.isFinite(overrideMinutes) && overrideMinutes > 0) {
        latestSelectedMinutes = overrideMinutes;
      }

      getSelectedMinutesFromTab(tab.id, (selectedMinutes) => {
        const finalMinutes = Number.isFinite(overrideMinutes) && overrideMinutes > 0
          ? overrideMinutes
          : Number.isFinite(selectedMinutes) && selectedMinutes > 0
            ? selectedMinutes
            : latestSelectedMinutes;

        ensureTimerScriptOnTab(tab.id, (ready) => {
          if (!ready) {
            setStatus("Unable to show the timer on this tab.");
            return;
          }

          chrome.tabs.sendMessage(tab.id, { action: "showTimer", minutes: finalMinutes, forceReset: true }, (response) => {
            if (chrome.runtime.lastError || !response) {
              setStatus("Unable to show the timer on this tab.");
              return;
            }

            setStatus(`Timer ready for ${response.minutes} minute(s).`);
            setSelectedTime(response.minutes || finalMinutes || 30);
          });
        });
      });
    });
  });
});