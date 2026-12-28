// Extracts active Gmail thread subject, sender email, and package/PNR tokens on explicit request.
(() => {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== "WAESY_READ_GMAIL_CONTEXT") return false;
    const subject = document.querySelector("h2.hP")?.textContent?.trim() || "";
    const senderEmail =
      document.querySelector("span.gD")?.getAttribute("email")?.trim() || "";
    const bodyText = (document.querySelector("div.a3s")?.textContent || "").slice(0, 2000);
    const tags = Array.from(new Set(bodyText.match(/#[A-Z0-9_-]{3,20}/gi) || []));
    const pnrs = Array.from(new Set(bodyText.match(/\b[A-Z0-9]{6}\b/g) || [])).slice(0, 10);
    sendResponse({
      channel: "gmail",
      subject,
      senderEmail,
      tags,
      pnrCandidates: pnrs,
      excerpt: bodyText.slice(0, 600),
    });
    return true;
  });
})();
