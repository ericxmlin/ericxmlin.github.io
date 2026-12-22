// 所有链接都有真实网址。没有 Navigation API 时照常打开独立页面。
const legacyPages = new Map([
  ["#about", "/about/"], ["#work", "/projects/"], ["#contact", "/contact/"]
]);
const nav = document.querySelector(".navigation");
const links = [...nav.querySelectorAll("a")];
const paths = new Set(links.map(link => link.pathname));
const indicator = nav.querySelector(".indicator");
const main = document.querySelector("#main");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = matchMedia("(hover: hover) and (pointer: fine)");

// 用活动链接的位置定位下划线。缩放、换行或字体加载完成后重新计算。
function positionIndicator() {
  const active = nav.querySelector("[aria-current]");
  if (!active) return;
  const width = Math.round(active.offsetWidth * .68);
  const x = active.offsetLeft + (active.offsetWidth - width) / 2;
  const y = active.offsetTop + active.offsetHeight - 3;
  indicator.style.transform = `translate(${x}px, ${y}px) scaleX(${width})`;
  nav.classList.add("enhanced");
}
positionIndicator();
if (window.ResizeObserver) {
  const observer = new ResizeObserver(positionIndicator);
  links.forEach(link => observer.observe(link));
}
window.addEventListener("resize", positionIndicator);

// 在原始 Markdown 生成的标题和评分行上增强显示，格式不同就保留原文。
function styleCourses() {
  for (const card of main.querySelectorAll(".course")) {
    const heading = card.querySelector("h3");
    const title = heading?.textContent.match(/^(\d{2}-\d{3})\s+[-–—]\s+(.+)$/);
    if (title && !heading.children.length) {
      const code = document.createElement("span");
      code.className = "course-code";
      code.textContent = title[1];
      heading.replaceChildren(code, " " + title[2]);
    }

    const row = card.querySelector("h3 + p");
    const scores = row?.textContent.trim().match(
      /^Difficulty:\s*(\d+(?:\.\d+)?)\/10\s*·\s*Workload:\s*(\d+(?:\.\d+)?)\/10$/
    );
    if (!scores || +scores[1] > 10 || +scores[2] > 10) continue;

    row.className = "ratings";
    row.replaceChildren();
    for (const [name, score] of [["Difficulty", scores[1]], ["Workload", scores[2]]]) {
      const rating = document.createElement("span");
      const label = document.createElement("strong");
      const number = document.createElement("span");
      rating.className = "rating";
      rating.style.setProperty("--score", Number(score) * 10 + "%");
      label.textContent = name;
      number.textContent = score + "/10";
      rating.append(label, " ", number);
      row.append(rating);
    }
  }
}
styleCourses();

// 首页才加载行星模块。沿用本次构建的版本号，避免更新后命中旧脚本。
let stopOrbit;
async function startOrbit() {
  const art = main.querySelector(".orbit-art");
  if (!art) return;
  try {
    const url = new URL("./orbit.js", import.meta.url);
    url.search = new URL(import.meta.url).search;
    const { mountOrbit } = await import(url.href);
    // 模块下载期间，访客可能已经切到另一个页面。
    if (art.isConnected && !stopOrbit) stopOrbit = mountOrbit(art);
  } catch (error) {
    console.warn("行星动画未能加载，保留静态图。", error);
  }
}
document.addEventListener("portfolio:change", () => {
  stopOrbit?.();
  stopOrbit = undefined;
});
document.addEventListener("portfolio:ready", startOrbit);
startOrbit();

// 悬停和点击共用一次请求。只短暂保存六个固定路径的 HTML，不预先下载相册。
const pages = new Map();
function loadPage(url) {
  const cached = pages.get(url.pathname);
  if (!url.search && cached && Date.now() - cached.time < 30000) return cached.request;
  const request = fetch(url, { cache: "no-cache" }).then(response => {
    if (!response.ok || response.redirected) throw new Error("Page unavailable");
    return response.text();
  });
  if (!url.search) {
    pages.set(url.pathname, { time: Date.now(), request });
    request.catch(() => {
      if (pages.get(url.pathname)?.request === request) pages.delete(url.pathname);
    });
  }
  return request;
}

function highlight(pathname) {
  for (const link of links) {
    if (link.pathname === pathname) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  positionIndicator();
}

// 只让正文离开、进入。新页加载好后才淡出，避免慢网络下出现白屏。
let motion;
function animatePage(outgoing) {
  if (reduced.matches || !main.animate) return;
  const settings = getComputedStyle(document.documentElement);
  const duration = parseFloat(settings.getPropertyValue("--page")); // 单位为 ms
  const still = { opacity: 1, transform: "none" };
  const moving = { opacity: .28, transform: `translateY(${outgoing ? -4 : 5}px)` };
  // 首页只移动内部内容，避免撑满视口的 main 在入场时多出 5px 滚动空间。
  const target = main.querySelector(".home-intro") ?? main;
  motion = target.animate(outgoing ? [still, moving] : [moving, still], {
    easing: outgoing ? "ease-in" : settings.getPropertyValue("--ease").trim(),
    duration: duration * (outgoing ? .33 : .67),
    fill: outgoing ? "forwards" : "none"
  });
  return motion.finished.catch(() => {});
}

async function showPage(url, event) {
  const { signal } = event;
  motion?.cancel();
  highlight(url.pathname);
  signal.addEventListener("abort", () => motion?.cancel(), { once: true });
  try {
    const html = await loadPage(url);
    if (signal.aborted) return;
    const page = new DOMParser().parseFromString(html, "text/html");
    const content = page.querySelector("main#main");
    if (!content) throw new Error("Missing main");
    await animatePage(true);
    if (signal.aborted) return;

    document.dispatchEvent(new Event("portfolio:change"));
    document.documentElement.classList.add("navigated");
    main.replaceChildren(...content.childNodes);
    document.title = page.title;
    document.body.className = page.body.className;
    document.querySelector('meta[name="description"]').content =
      page.querySelector('meta[name="description"]')?.content ?? "";
    styleCourses();
    document.dispatchEvent(new Event("portfolio:ready"));
    motion?.cancel();

    // 由浏览器区分新页面、锚点和历史记录，在新高度已知后恢复滚动位置。
    event.scroll();
    animatePage(false);
  } catch {
    if (!signal.aborted) location.reload();
  }
}

const legacy = location.pathname === "/" && legacyPages.get(location.hash);
if (legacy) {
  location.replace(legacy);
} else if (window.navigation && typeof window.NavigateEvent?.prototype.intercept === "function"
           && typeof window.NavigateEvent.prototype.scroll === "function") {
  if (!navigator.connection?.saveData) {
    for (const link of links) {
      let timer;
      link.addEventListener("pointerenter", () => {
        if (finePointer.matches && link.pathname !== location.pathname) {
          timer = setTimeout(() => loadPage(new URL(link.href)), 85);
        }
      });
      link.addEventListener("pointerleave", () => clearTimeout(timer));
    }
  }
  window.navigation.addEventListener("navigate", event => {
    if (!event.canIntercept || event.hashChange || event.navigationType === "reload" ||
        event.downloadRequest !== null || event.formData !== null) return;
    const url = new URL(event.destination.url);
    if (url.origin !== location.origin || !paths.has(url.pathname)) return;
    if (url.pathname === "/" && legacyPages.has(url.hash)) return;
    event.intercept({ scroll: "manual", handler: () => showPage(url, event) });
  });
}
