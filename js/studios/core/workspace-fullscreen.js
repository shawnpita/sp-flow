/**
 * Shared full-screen controller for embedded SP-Flow workspaces.
 * Prefers the browser Fullscreen API (which hides the app chrome) and
 * falls back to a body-level viewport portal when native full screen is unavailable.
 */
export function createWorkspaceFullscreen(root, { className = "is-fullscreen", onChange = null } = {}) {
  if (!root) throw new TypeError("A workspace root element is required.");

  let active = false;
  let nativeActive = false;
  let portalActive = false;
  let placeholder = null;
  let disposed = false;
  const focusStyleId = "sp-flow-workspace-focus-style";
  if (!document.getElementById(focusStyleId)) {
    const focusStyle = document.createElement("style");
    focusStyle.id = focusStyleId;
    focusStyle.textContent = "html.sp-flow-workspace-focused body > *:not(.is-fullscreen),html.sp-flow-workspace-focused body > *:not(.is-fullscreen) *{animation-play-state:paused!important;scroll-behavior:auto!important}html.sp-flow-workspace-focused body > *:not(.is-fullscreen){contain:paint}";
    document.head.appendChild(focusStyle);
  }

  const notify = (next) => {
    active = Boolean(next);
    root.classList.toggle(className, active);
    root.dataset.spFlowFocused = active ? "true" : "false";
    document.documentElement.classList.toggle("sp-flow-workspace-focused", active);
    if (typeof onChange === "function") onChange(active);
  };

  const restorePortal = () => {
    if (!portalActive) return;
    if (placeholder?.parentNode) {
      placeholder.parentNode.insertBefore(root, placeholder);
      placeholder.remove();
    }
    placeholder = null;
    portalActive = false;
  };

  const onFullscreenChange = () => {
    if (document.fullscreenElement === root) {
      nativeActive = true;
      notify(true);
      return;
    }
    if (nativeActive) {
      nativeActive = false;
      notify(false);
      restorePortal();
    }
  };

  const onKeyDown = (event) => {
    if (event.key === "Escape" && active && portalActive && !document.fullscreenElement) {
      event.preventDefault();
      exit();
    }
  };

  async function enter() {
    if (disposed || active) return;
    notify(true);

    if (typeof root.requestFullscreen === "function") {
      try {
        const request = root.requestFullscreen({ navigationUI: "hide" });
        if (request && typeof request.then === "function") await request;
        if (document.fullscreenElement === root) {
          nativeActive = true;
          return;
        }
      } catch {
        // Some embedded/mobile browsers reject element full screen. Use the portal below.
      }
    }

    if (!root.isConnected) {
      notify(false);
      return;
    }

    if (root.parentNode) {
      placeholder = document.createComment("sp-flow-fullscreen-placeholder");
      root.parentNode.insertBefore(placeholder, root);
    }
    document.body.appendChild(root);
    portalActive = true;
    notify(true);
  }

  async function exit() {
    if (nativeActive && document.fullscreenElement === root) {
      try {
        const result = document.exitFullscreen?.();
        if (result && typeof result.then === "function") await result;
      } catch {
        // Restore the embedded layout even if the browser cannot close native full screen.
      }
    }
    nativeActive = false;
    notify(false);
    restorePortal();
  }

  function toggle() {
    return active ? exit() : enter();
  }

  document.addEventListener("fullscreenchange", onFullscreenChange);
  document.addEventListener("keydown", onKeyDown);

  return {
    enter,
    exit,
    toggle,
    get active() { return active; },
    destroy() {
      if (disposed) return;
      disposed = true;
      if (nativeActive && document.fullscreenElement === root) {
        const result = document.exitFullscreen?.();
        result?.catch?.(() => {});
      }
      nativeActive = false;
      notify(false);
      restorePortal();
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("keydown", onKeyDown);
    },
  };
}
