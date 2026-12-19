const DEVICE_ALERTS_KEY = "sp-flow-device-operation-alerts-v1";

export function areDeviceOperationAlertsEnabled() {
  try {
    return localStorage.getItem(DEVICE_ALERTS_KEY) === "1" &&
      typeof Notification !== "undefined" &&
      Notification.permission === "granted";
  } catch {
    return false;
  }
}

export async function enableDeviceOperationAlerts() {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return { enabled: false, reason: "This browser does not support system notifications." };
  }

  let permission = Notification.permission;
  if (permission !== "granted") {
    permission = await Notification.requestPermission();
  }

  const enabled = permission === "granted";
  try {
    localStorage.setItem(DEVICE_ALERTS_KEY, enabled ? "1" : "0");
  } catch {}

  return {
    enabled,
    reason: enabled
      ? "Device completion alerts are enabled on this device."
      : permission === "denied"
        ? "Notifications are blocked by this browser. Change the site's notification permission in browser settings."
        : "Notification permission was not granted.",
  };
}

export function bindDeviceOperationAlertButton(button, { onStatus = null } = {}) {
  if (!button) return () => {};

  const sync = () => {
    const enabled = areDeviceOperationAlertsEnabled();
    button.innerHTML = enabled
      ? '<i class="fa-solid fa-bell"></i> Alerts on'
      : '<i class="fa-regular fa-bell"></i> Enable alerts';
    button.setAttribute("aria-pressed", enabled ? "true" : "false");
    button.title = enabled
      ? "Completion notifications are enabled on this device"
      : "Enable completion notifications on this device";
  };

  const onClick = async () => {
    if (areDeviceOperationAlertsEnabled()) {
      try { localStorage.setItem(DEVICE_ALERTS_KEY, "0"); } catch {}
      onStatus?.("Device completion alerts are paused on this device.");
      sync();
      return;
    }

    button.disabled = true;
    try {
      const result = await enableDeviceOperationAlerts();
      onStatus?.(result.reason);
      if (!result.enabled && typeof Notification !== "undefined" && Notification.permission === "denied") {
        onStatus?.("Notifications are blocked. Allow them in your browser or app notification settings.");
      }
    } catch (error) {
      onStatus?.(error?.message || "Could not enable device notifications.");
    } finally {
      button.disabled = false;
      sync();
    }
  };

  button.addEventListener("click", onClick);
  sync();
  return () => button.removeEventListener("click", onClick);
}

export async function notifyDeviceOperation({
  title = "SP-Flow",
  body = "Your studio operation is complete.",
  tag = "studio-operation",
  route = "#room",
  tool = "studio",
} = {}) {
  if (!areDeviceOperationAlertsEnabled()) return false;

  const base = new URL("./", import.meta.url);
  const icon = new URL("../../../images/icon.jpeg", import.meta.url).href;
  const options = {
    body: String(body).slice(0, 240),
    icon,
    badge: icon,
    tag: "sp-flow-" + String(tag).replace(/[^a-z0-9-]/gi, "-").slice(0, 80),
    renotify: false,
    silent: false,
    vibrate: [120, 60, 120],
    timestamp: Date.now(),
    data: { url: String(route || "#room"), tool: String(tool || "studio") },
  };

  try {
    const registration = "serviceWorker" in navigator
      ? await navigator.serviceWorker.getRegistration()
      : null;
    if (registration?.showNotification) {
      await registration.showNotification(String(title).slice(0, 80), options);
      return true;
    }
    const notice = new Notification(String(title).slice(0, 80), options);
    notice.onclick = () => {
      window.focus();
      notice.close();
    };
    return true;
  } catch {
    return false;
  }
}
