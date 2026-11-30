// Forward bookmarks from the original one-page portfolio.
const legacyPages = new Map([
  ["#about", "/about/"],
  ["#work", "/projects/"],
  ["#contact", "/contact/"],
]);

const navigationLinks = [...document.querySelectorAll(".navigation a")];
const pagePaths = new Set(navigationLinks.map((link) => link.pathname));
const main = document.querySelector("main#main");

async function showPage(url, signal) {
  try {
    const response = await fetch(url, { signal });
    if (!response.ok || response.redirected) throw new Error("Page could not be loaded");

    const nextPage = new DOMParser().parseFromString(await response.text(), "text/html");
    const nextMain = nextPage.querySelector("main#main");
    if (!nextMain) throw new Error("Page layout is missing");
    if (signal.aborted) return;

    // Keep the existing navigation bar and replace only the page content.
    main.replaceChildren(...nextMain.childNodes);
    document.title = nextPage.title;
    document.body.className = nextPage.body.className;
    document.querySelector('meta[name="description"]').content =
      nextPage.querySelector('meta[name="description"]')?.content ?? "";

    for (const link of navigationLinks) {
      if (link.pathname === url.pathname) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  } catch {
    // The address bar already points to the destination. Load it normally.
    if (!signal.aborted) location.reload();
  }
}

const legacyDestination = location.pathname === "/" && legacyPages.get(location.hash);
if (legacyDestination) {
  location.replace(legacyDestination);
} else if (main && typeof window.NavigateEvent?.prototype.intercept === "function") {
  window.navigation.addEventListener("navigate", (event) => {
    if (!event.canIntercept || event.hashChange || event.navigationType === "reload" ||
        event.downloadRequest !== null || event.formData !== null) return;

    const url = new URL(event.destination.url);
    if (url.origin !== location.origin || !pagePaths.has(url.pathname)) return;
    if (url.pathname === "/" && legacyPages.has(url.hash)) return;

    // The browser handles history, scroll restoration, and focus after the update.
    event.intercept({ handler: () => showPage(url, event.signal) });
  });
}
