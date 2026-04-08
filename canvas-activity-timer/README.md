# Canvas Activity Timer

Minimal Manifest V3 Chrome extension MVP for Canvas assignment pages. It looks for text like `Activity Time: 105 minutes` in the page content and shows a simple floating countdown timer overlay in the top-right corner.

## What it does

- Detects activity time from visible Canvas page text.
- Supports patterns like `Activity Time: 105 minutes`, `Activity Time: 45 min`, and `Activity time - 30 minutes`.
- Shows a small overlay with Start, Pause, Reset, and Close controls.
- Saves timer state in `chrome.storage.local` so the countdown can continue after refresh.

## Load in Chrome

1. Open `chrome://extensions`.
2. Turn on Developer mode.
3. Click `Load unpacked`.
4. Select the `canvas-activity-timer/` folder.

## Use it

1. Open a Canvas assignment page that contains text such as `Activity Time: X minutes`.
2. The overlay should appear automatically.
3. Click the extension icon for the popup if you want to see the detected time or enter a manual override.
4. Click `Show Timer` to create or refresh the overlay on the current tab.

## Test steps

1. Load the unpacked extension in Chrome.
2. Open a Canvas page with visible assignment text.
3. Confirm the overlay appears in the top-right corner.
4. Click `Start`, then refresh the page and confirm the timer state is restored.
5. Try `Pause`, `Reset`, and `Close`.
6. Open the popup and test a manual minute override such as `45`.