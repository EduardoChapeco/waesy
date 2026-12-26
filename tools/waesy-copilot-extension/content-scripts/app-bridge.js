// Same-origin SSO bridge: requests a short-lived scoped token (never refresh token).
(() => {
  const REQUEST_EVENT = "WAESY_EXT_REQUEST_SESSION";
  const RESPONSE_EVENT = "WAESY_EXT_SESSION_READY";

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    if (!event.data || event.data.type !== RESPONSE_EVENT || !event.data.payload) return;
    chrome.runtime.sendMessage({
      type: "WAESY_EXT_SAVE_SESSION",
      payload: event.data.payload,
    });
  });

  window.postMessage(
    { type: REQUEST_EVENT, deviceLabel: "Waesy Copilot Sidepanel MV3" },
    window.location.origin,
  );
})();
