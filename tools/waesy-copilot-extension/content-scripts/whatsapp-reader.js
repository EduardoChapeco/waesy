// Extracts active WhatsApp Web chat name and visible phone hint on explicit request.
(() => {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== "WAESY_READ_WHATSAPP_CONTEXT") return false;
    const headerTitle =
      document.querySelector("header span[dir='auto']")?.textContent?.trim() || "";
    const phoneDigits = headerTitle.replace(/\D/g, "");
    const messageNodes = Array.from(
      document.querySelectorAll("div.message-in span.selectable-text, div.message-out span.selectable-text"),
    ).slice(-12);
    const messages = messageNodes
      .map((el) => el.textContent?.trim() || "")
      .filter(Boolean);
    sendResponse({
      channel: "whatsapp_web",
      contactLabel: headerTitle,
      phoneHint: phoneDigits.length >= 8 ? phoneDigits : "",
      recentMessages: messages,
    });
    return true;
  });
})();
