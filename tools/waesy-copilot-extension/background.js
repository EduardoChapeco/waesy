// Waesy Copilot MV3 Service Worker (zero eval, strict sender origin checks).
const TRUSTED_APP_ORIGIN = "https://usewaesy.pages.dev";

function isFromTrustedApp(sender) {
  return Boolean(
    sender &&
      typeof sender.url === "string" &&
      sender.url.startsWith(`${TRUSTED_APP_ORIGIN}/`),
  );
}

function isFromExtensionPage(sender) {
  return Boolean(sender && !sender.tab && sender.id === chrome.runtime.id);
}

function isValidSessionPayload(p) {
  return Boolean(
    p &&
      typeof p === "object" &&
      typeof p.scopedToken === "string" &&
      p.scopedToken.startsWith("wext_") &&
      typeof p.storeId === "string" &&
      typeof p.expiresAt === "string",
  );
}

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return false;

  if (message.type === "WAESY_EXT_SAVE_SESSION") {
    if (!isFromTrustedApp(sender) || !isValidSessionPayload(message.payload)) {
      sendResponse({ ok: false, error: "unauthorized_sender" });
      return false;
    }
    chrome.storage.local.set(
      {
        waesyCopilotSession: {
          apiBaseUrl: TRUSTED_APP_ORIGIN,
          scopedToken: message.payload.scopedToken,
          storeId: message.payload.storeId,
          scopes: Array.isArray(message.payload.scopes) ? message.payload.scopes : [],
          expiresAt: message.payload.expiresAt,
        },
      },
      () => sendResponse({ ok: true }),
    );
    return true;
  }

  if (message.type === "WAESY_EXT_GET_SESSION") {
    if (!isFromExtensionPage(sender)) {
      sendResponse({ session: null, error: "unauthorized_sender" });
      return false;
    }
    chrome.storage.local.get(["waesyCopilotSession"], (result) => {
      sendResponse({ session: result.waesyCopilotSession || null });
    });
    return true;
  }

  if (message.type === "WAESY_EXT_CLEAR_SESSION") {
    if (!isFromExtensionPage(sender) && !isFromTrustedApp(sender)) {
      sendResponse({ ok: false, error: "unauthorized_sender" });
      return false;
    }
    chrome.storage.local.remove(["waesyCopilotSession"], () => {
      sendResponse({ ok: true });
    });
    return true;
  }

  return false;
});
