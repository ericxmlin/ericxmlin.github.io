// 相册在完整加载和站内切页后都需要初始化。没有 JS 时，照片链接仍会打开原图。
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

function prepareThumbnail(image) {
  function reveal() {
    image.classList.remove("is-pending");
    image.classList.add(image.naturalWidth ? "is-loaded" : "is-broken");
  }

  if (image.complete) return reveal();
  image.classList.add("is-pending");
  image.addEventListener("load", reveal, { once: true });
  image.addEventListener("error", reveal, { once: true });
}

function setupGallery() {
  const dialog = document.querySelector("dialog.lightbox[hidden]");
  if (!dialog || !dialog.showModal) return;
  dialog.hidden = false;

  const links = [...document.querySelectorAll(".photo-card a")];
  const photo = dialog.querySelector("img");
  const title = dialog.querySelector(".lightbox-title");
  const count = dialog.querySelector(".lightbox-count");
  let current = 0;
  let fade;
  let opener;

  function animate(element, frames, duration) {
    if (reducedMotion.matches || !element.animate) return;
    return element.animate(frames, { duration, easing: "ease-out" });
  }

  // 手动翻页时首尾相接。只按需读取当前原图，避免一次下载整本相册。
  function show(index, direction = 0) {
    current = (index + links.length) % links.length;
    const link = links[current];
    photo.alt = title.textContent = link.querySelector("img").alt;
    count.textContent = `${current + 1} / ${links.length}`;
    photo.style.visibility = "hidden";
    photo.onload = () => {
      photo.style.visibility = "";
      animate(photo, [{ opacity: 0, transform: `translateX(${direction * 12}px)` },
                      { opacity: 1, transform: "none" }], 210);
    };
    photo.onerror = () => { title.textContent = `Could not load ${photo.alt}.`; };
    photo.src = link.href;
  }

  function closeViewer() {
    fade?.cancel();
    fade = animate(dialog, [{ opacity: 1 }, { opacity: 0 }], 150);
    if (fade) fade.onfinish = () => dialog.close();
    else dialog.close();
  }

  links.forEach((link, index) => {
    prepareThumbnail(link.querySelector("img"));
    link.setAttribute("aria-haspopup", "dialog");
    link.addEventListener("click", (event) => {
      // 保留 Command / Ctrl 等在新标签页打开原图的浏览器行为。
      if (event.defaultPrevented || event.button !== 0 || event.metaKey ||
          event.ctrlKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      opener = link;
      show(index);
      dialog.showModal();
      fade = animate(dialog, [{ opacity: 0 }, { opacity: 1 }], 190);
    });
  });

  // 触屏点击不一定先聚焦链接，关闭后显式回到原来那张缩略图。
  dialog.addEventListener("close", () => {
    if (!dialog.open && opener?.isConnected) opener.focus({ preventScroll: true });
  });
  dialog.querySelector(".lightbox-close").addEventListener("click", closeViewer);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeViewer();
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault(); // ESC 也先淡出，再由原生 dialog 恢复焦点。
    closeViewer();
  });
  document.addEventListener("portfolio:change", () => {
    fade?.cancel();
    dialog.close();
  }, { once: true });

  if (links.length < 2) return;
  const move = (step) => show(current + step, step);
  dialog.querySelector(".lightbox-prev").addEventListener("click", () => move(-1));
  dialog.querySelector(".lightbox-next").addEventListener("click", () => move(1));
  dialog.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    move(event.key === "ArrowRight" ? 1 : -1);
  });

  // 只响应明确的单指横滑，让浏览器继续处理缩放和纵向手势。
  let start;
  dialog.addEventListener("touchstart", (event) => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  dialog.addEventListener("touchend", (event) => {
    if (!start) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.clientX;
    const dy = end.clientY - start.clientY;
    start = null;
    if (Math.abs(dx) > Math.max(48, Math.abs(dy) * 1.5)) move(dx < 0 ? 1 : -1);
  });
}

setupGallery();
document.addEventListener("portfolio:ready", setupGallery);
