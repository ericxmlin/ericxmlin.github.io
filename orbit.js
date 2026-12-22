// 首页行星系统。优先改这里，时间单位为秒，角度为度，视差为 CSS 像素。
const settings = {
  planetRotationPeriod: 78,     // 云带自转一圈，建议 60–100
  satelliteCount: 5,            // 1–6。第六颗与最外层卫星相隔半圈
  satelliteOrbitPeriods: [31, 43, 56, 72, 92], // 五条轨道，从内到外
  backgroundRotationPeriod: 240, // 三层星点分别使用这个周期的 1.15、1、0.85 倍
  starCount: 34,                // 包含原来的六颗四角星
  starTwinkleIntensity: 0.11,   // 0 关闭呼吸，建议不超过 0.2
  parallaxStrength: 1,          // 总倍率。设为 0 关闭跟随
  parallaxSmoothness: 0.15,     // 阻尼时间，越大越柔和
  parallax: { far: 6, middle: 11, planet: 19, orbits: 24, near: 32 },
  maxTiltAngle: 3,
  orbitOpacity: 0.78
};

const TAU = 2 * Math.PI;
const DEG = Math.PI / 180;
const radius = 120; // 原稿以 600 × 600 为坐标系，行星直径为 240
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

// 固定种子让每次进入首页时的星点和纹理保持一致。
function randomSource(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// —— 云带：只生成一次左右首尾相接的纹理。各层噪声也在经度方向首尾相接。
const width = 1024, rows = 512;
function makeNoise(columns, lines, random) {
  const grid = Float32Array.from({ length: (lines + 1) * columns }, () => random() - .5);
  return (u, v) => {
    const x = u * columns, y = v * lines;
    const i = Math.floor(x), j = Math.floor(y);
    const a = j * columns + i, b = j * columns + (i + 1) % columns;
    let fx = x - i, fy = y - j;
    fx *= fx * (3 - 2 * fx);
    fy *= fy * (3 - 2 * fy);
    const top = grid[a] + fx * (grid[b] - grid[a]);
    const bottom = grid[a + columns] + fx * (grid[b + columns] - grid[a + columns]);
    return top + fy * (bottom - top);
  };
}

async function cloudMap() {
  const random = randomSource(23);
  const waves = makeNoise(15, 10, random);
  const eddies = makeNoise(44, 27, random);
  const wisps = makeNoise(132, 75, random);
  const fine = makeNoise(328, 160, random);
  // 沿用 planet.svg 中宽窄交替的蓝色云带。三个数分别是纬度位置、半宽和明暗。
  const bands = [
    [-.83, .076, .51], [-.75, .038, -.42], [-.69, .021, .63], [-.59, .067, .39],
    [-.49, .056, -.61], [-.39, .026, .58], [-.30, .064, .34], [-.215, .014, -.33],
    [-.16, .017, .67], [-.09, .054, -.29], [.035, .093, .51], [.16, .045, -.61],
    [.235, .021, .48], [.35, .065, -.27], [.49, .073, .54], [.62, .027, -.45],
    [.69, .025, .44], [.80, .06, .25]
  ];
  const profile = new Float32Array(2048);
  for (let i = 0; i < profile.length; i++) {
    const y = i / 1024 - 1;
    for (const [center, size, amount] of bands) {
      profile[i] += amount * clamp(2.3 - 2.3 * Math.abs(y - center) / size, 0, 1);
    }
  }
  const texture = new Uint8ClampedArray(rows * width);
  // 首次生成时分小段运算，给页面入场、滚动和点击留出主线程时间。
  let started = performance.now();
  for (let y = 0; y < rows; y++) {
    if (y % 16 === 0 && performance.now() - started > 8) {
      await new Promise(resolve => setTimeout(resolve, 0));
      started = performance.now();
    }
    const v = y / rows;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const small = wisps(u, v) + .5 * fine(u, v);
      const drift = .091 * waves(u, v) + .044 * eddies(u, v) + .019 * small;
      const band = profile[clamp(Math.floor((2 * v + drift) * 1024), 0, 2047)];
      texture[y * width + x] = 128 + 122 * band + 24 * small + 8 * (random() - .5);
    }
  }
  return texture;
}

// 以原图蓝色为基准。按光照、云带亮度预先混色，避免每帧逐像素重新计算光影。
function colourTable() {
  const stops = [
    [0, 228, 241, 255], [.30, 149, 190, 235], [.57, 70, 127, 198],
    [.74, 33, 77, 143], [.96, 12, 33, 67], [1, 16, 40, 79]
  ];
  const rgba = new Uint8ClampedArray(256 * 256 * 4);
  for (let i = 0; i < 256; i++) {
    const light = i / 255;
    let j = 1;
    while (light > stops[j][0]) j++;
    const a = stops[j - 1], b = stops[j];
    const weight = (light - a[0]) / (b[0] - a[0]);
    const strength = .14 + .48 * Math.sin(light * Math.PI);
    for (let cloud = 0; cloud < 256; cloud++) {
      const key = (i * 256 + cloud) * 4;
      for (let c = 0; c < 3; c++) {
        const base = a[c + 1] * (1 - weight) + b[c + 1] * weight;
        rgba[key + c] = base + strength * (cloud - 128) * (c === 2 ? .84 : 1);
      }
      rgba[key + 3] = 255;
    }
  }
  return new Uint32Array(rgba.buffer);
}

// 动态导入期间保留 SVG 原图。模块只在首次进入首页时初始化。
const texture = await cloudMap();
const colours = colourTable();
function makePlanet(size) {
  const globe = document.createElement("canvas");
  globe.width = globe.height = size;
  const surface = globe.getContext("2d");
  const image = surface.createImageData(size, size);
  const pixels = new Uint32Array(image.data.buffer);
  const longitude = new Float32Array(pixels.length);
  const latitude = new Uint16Array(pixels.length);
  const lighting = new Uint16Array(pixels.length);
  const offset = new Float32Array(rows);
  const axis = 24 * DEG, tip = 18 * DEG;

  const edge = [];
  // 从屏幕反投影到球面。z 越靠边越小，同一段经度在边缘会自然变窄。
  // 只在尺寸改变时重算。轮廓的透明度按覆盖率预先计算，避免出现锯齿。
  for (let i = 0; i < pixels.length; i++) {
    const x = ((i % size) + .5) * 2 / size - 1;
    const y = (Math.floor(i / size) + .5) * 2 / size - 1;
    const r2 = x*x + y*y;
    const coverage = .5 + (1 - Math.sqrt(r2)) * size / 2;
    if (coverage <= 0) {
      lighting[i] = 65535; // 球体外，用透明像素
      continue;
    }
    if (coverage < 1) edge.push([i * 4 + 3, Math.round(255 * coverage)]);
    const z = Math.sqrt(Math.max(0, 1 - r2));
    const east = x * Math.cos(axis) - y * Math.sin(axis);
    const south = x * Math.sin(axis) + y * Math.cos(axis);
    const lat = south * Math.cos(tip) - z * Math.sin(tip);
    const depth = south * Math.sin(tip) + z * Math.cos(tip);
    latitude[i] = clamp(Math.floor((lat + 1) * rows / 2), 0, rows - 1);
    longitude[i] = (.5 + Math.atan2(east, depth) / TAU) * width;
    // 光源固定在屏幕左上方，与纹理的经度无关。靠近轮廓处有一层极薄的蓝光。
    const shade = Math.hypot(x + .56, y + .70) / 1.74 - .072 * Math.pow(r2, 14);
    lighting[i] = Math.round(clamp(shade, 0, 1) * 255) << 8;
  }

  function spin(time) {
    const phase = time % settings.planetRotationPeriod / settings.planetRotationPeriod;
    for (let row = 0; row < rows; row++) {
      // 轻微纬向差速，整圈结束时相位和速度都连续。
      const drift = .003 * Math.sin(row / rows * TAU * 2) * Math.sin(phase * TAU);
      offset[row] = width * (1 - phase + drift);
    }
    for (let i = 0; i < pixels.length; i++) {
      if (lighting[i] === 65535) continue;
      const row = latitude[i];
      const x = longitude[i] + offset[row];
      const left = x | 0, fraction = x - left;
      // 纹理宽度为 2 的幂，用位掩码无缝回绕。插值避免云带一格一格跳动。
      const a = texture[row * width + (left & (width - 1))];
      const b = texture[row * width + ((left + 1) & (width - 1))];
      pixels[i] = colours[lighting[i] + Math.round(a + (b - a) * fraction)];
    }
    for (const [channel, alpha] of edge) image.data[channel] = alpha;
    surface.putImageData(image, 0, 0);
  }
  return { globe, spin };
}

// —— 轨道：保留外面三条椭圆，加两条更淡的内轨道。
// a、b 是长短半轴，angle 为倾角，start 为卫星初始相位。色组依次为高光、中间色和暗面。
const tracks = [
  { a: 168, b: 63, angle: -3, start: 18, size: 6, opacity: .59, tint: ["#e1f0ff", "#608bcc", "#1a4585"] },
  { a: 190, b: 115, angle: 74, start: 0, size: 9, opacity: .45, tint: ["#e7e6ff", "#8488d2", "#353d84"] },
  { a: 214, b: 184, angle: -68, start: 17, size: 7.5, opacity: .65, tint: ["#d1e2f6", "#617fa6", "#1c3b66"] },
  { a: 245, b: 150, angle: 33, start: 204, size: 12, opacity: .85, tint: ["#eff8ff", "#84afe5", "#234d92"] },
  { a: 292, b: 83, angle: -24, start: 149, size: 15, opacity: 1, tint: ["#abc7ed", "#315487", "#102547"] }
];

function makeMoons(orbits) {
  return orbits.concat([orbits[4]]).slice(0, settings.satelliteCount).map((track, i) => ({
    track, start: track.start * DEG + (i === 5 ? Math.PI : 0),
    radius: i === 5 ? 5 : track.size, tint: i === 5 ? tracks[0].tint : track.tint
  }));
}

function moveSystem(orbits, moons, time, tiltX, tiltY) {
  for (const track of orbits) {
    track.rotation = (track.angle + tiltX) * DEG;
    track.shortAxis = track.a * Math.sin(Math.asin(track.b / track.a) + tiltY * DEG);
  }
  for (const moon of moons) {
    const t = moon.track;
    const phase = moon.start + TAU * time / t.period;
    const u = t.a * Math.cos(phase), v = t.shortAxis * Math.sin(phase);
    // 卫星和绘线使用完全相同的椭圆。正深度在球前，负深度在球后。
    moon.x = u * Math.cos(t.rotation) - v * Math.sin(t.rotation);
    moon.y = u * Math.sin(t.rotation) + v * Math.cos(t.rotation);
    moon.z = Math.sqrt(t.a * t.a - t.shortAxis * t.shortAxis) * Math.sin(phase);
  }
  moons.sort((a, b) => a.z - b.z);
}

function drawArcs(ctx, orbits, front, overPlanet = false) {
  ctx.lineCap = "round";
  for (const t of orbits) {
    ctx.globalAlpha = settings.orbitOpacity * t.opacity * (front ? 1 : .68);
    ctx.strokeStyle = overPlanet ? "#e1f2ff" : "#416da5";
    ctx.lineWidth = t.a === 292 ? 1.4 : 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, t.a, t.shortAxis, t.rotation, front ? 0 : Math.PI, front ? Math.PI : TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawMoons(ctx, moons, front) {
  for (const moon of moons) {
    if ((moon.z >= 0) !== front) continue;
    const { x, y, z, tint } = moon;
    const depth = z / moon.track.a;
    const r = moon.radius * (1 + depth * .12);
    const paint = ctx.createRadialGradient(x - r * .52, y - r * .60, 0, x, y, r * 1.12);
    paint.addColorStop(0, tint[0]);
    paint.addColorStop(.50, tint[1]);
    paint.addColorStop(1, tint[2]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = paint;
    ctx.fill();
    ctx.fillStyle = depth > 0 ? "#ecf6ff" : "#051b44";
    ctx.globalAlpha = (depth > 0 ? .09 : .21) * Math.abs(depth);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

// —— 星空：六颗四角星保留原来的位置。其余星点按面积分布在行星周围。
function makeStars() {
  const random = randomSource(31);
  const points = [[-182,-182,12], [180,161,10], [130,-237,6], [-198,178,6], [254,44,7], [-76,-141,5]];
  const layers = [[], [], []];
  for (let i = 0; i < settings.starCount; i++) {
    const angle = random() * TAU;
    const distance = Math.sqrt(145 ** 2 + random() * (268 ** 2 - 145 ** 2));
    const [x, y, size] = points[i] ?? [distance * Math.cos(angle), distance * Math.sin(angle), .9 + random() * 1.55];
    const layer = i < points.length ? [2, 2, 1, 0, 1, 0][i] : i % 3;
    layers[layer].push({
      x, y, size, spark: i < points.length,
      phase: random() * TAU, period: 5 + random() * 6,
      spin: i < 3 ? TAU / (46 + i * 12) : 0,
      alpha: i < points.length ? .91 : .46 + layer * .15
    });
  }
  return layers;
}

function drawStars(ctx, layers, time, dx, dy) {
  const p = settings.parallax;
  for (let i = 0; i < layers.length; i++) {
    const reach = i === 0 ? p.far : i === 1 ? p.middle : p.near;
    const period = settings.backgroundRotationPeriod * (1.15 - i * .15);
    ctx.save();
    ctx.translate(dx * reach, dy * reach);
    ctx.rotate(TAU * time / period); // Canvas 的正角度在屏幕上为顺时针
    for (const star of layers[i]) {
      const pulse = Math.sin(star.phase + time * TAU / star.period);
      ctx.globalAlpha = clamp(star.alpha * (1 + settings.starTwinkleIntensity * pulse), 0, 1);
      ctx.fillStyle = star.spark || i === 2 ? "#3769b4" : "#658ec4";
      ctx.beginPath();
      if (star.spark) {
        ctx.save();
        ctx.translate(star.x, star.y);
        ctx.rotate(star.spin * time);
        ctx.scale(star.size / 12, star.size / 12);
        ctx.fill(spark);
        ctx.restore();
      } else {
        ctx.arc(star.x, star.y, star.size, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
const spark = new Path2D("M0 -12 Q1.2 -1.2 10 0 Q1.2 1.2 0 12 Q-1.2 1.2 -10 0 Q-1.2 -1.2 0 -12Z");
const dots = [1, 7];
const solid = [];
function drawScale(ctx) {
  ctx.save();
  ctx.strokeStyle = "#839cbd";
  ctx.globalAlpha = .68;
  ctx.lineCap = "round";
  ctx.setLineDash(dots);
  ctx.beginPath();
  ctx.arc(0, 0, 246, 0, TAU);
  ctx.stroke();
  ctx.setLineDash(solid);
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    ctx.moveTo(0, -251);
    ctx.lineTo(0, -242);
    ctx.rotate(Math.PI / 2);
  }
  ctx.stroke();
  ctx.restore();
}

// —— 运行与暂停。只保留累计时间，重新进入首页时从离开的相位继续。
let elapsed = 0;
// 只缓存最近一个尺寸的球面映射，切页不重复计算。这里不保存页面元素和事件。
let cachedPlanet;
export function mountOrbit(art) {
  const canvas = art.querySelector("canvas");
  // 支持低延迟绘制的浏览器可以直接提交画面，其他浏览器仍使用普通 2D 画布。
  const display = canvas.getContext("2d", { desynchronized: true });
  if (!display) return;
  // 先在离屏画布合成，再一次性显示，避免出现清屏或只画完一半的瞬间。
  const buffer = document.createElement("canvas");
  const ctx = buffer.getContext("2d");
  if (!ctx) return;
  const orbits = tracks.map((track, i) => ({ ...track, period: settings.satelliteOrbitPeriods[i] }));
  const moons = makeMoons(orbits);
  const layers = makeStars();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const mouse = matchMedia("(hover: hover) and (pointer: fine)");
  const events = new AbortController();
  const options = { signal: events.signal, passive: true };
  let planet, scale, reach, frame, previous, lastSpin;
  let x = 0, y = 0, targetX = 0, targetY = 0;
  let visible = true, active = true;

  function paint() {
    const time = elapsed;
    const dx = x * reach, dy = y * reach;
    const p = settings.parallax;
    const tilt = clamp(settings.maxTiltAngle, 0, 5) * Math.min(1, settings.parallaxStrength);
    moveSystem(orbits, moons, time, x * tilt, y * tilt);

    // 慢速云带每秒更新约 30 次，指针、轨道和卫星跟随浏览器刷新。
    if (lastSpin === undefined || time - lastSpin >= 1 / 30 - .001) {
      planet.spin(time);
      lastSpin = time;
    }
    const half = canvas.width / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, half, half);
    drawStars(ctx, layers, time, dx, dy);
    ctx.translate(dx * p.orbits, dy * p.orbits);
    drawScale(ctx);
    drawArcs(ctx, orbits, false);
    drawMoons(ctx, moons, false);

    // 先画远侧，再让不透明的球体遮住远侧，最后画近侧。相对位移只影响球心。
    const cx = dx * (p.planet - p.orbits), cy = dy * (p.planet - p.orbits);
    ctx.drawImage(planet.globe, cx - radius, cy - radius, radius * 2, radius * 2);
    drawArcs(ctx, orbits, true);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, TAU);
    ctx.clip();
    drawArcs(ctx, orbits, true, true);
    ctx.restore();
    drawMoons(ctx, moons, true);
    display.drawImage(buffer, 0, 0);
  }

  function resize() {
    const size = art.clientWidth;
    const outer = canvas.clientWidth;
    if (events.signal.aborted || !size || !outer) return;
    const pixels = Math.round(outer * Math.min(2, window.devicePixelRatio || 1));
    if (canvas.width === pixels && planet) return;
    canvas.width = canvas.height = buffer.width = buffer.height = pixels;
    display.globalCompositeOperation = "copy";
    scale = pixels * size / outer / 600;
    // 小屏自动衰减。给最外侧卫星和星点预留边距，指针到角落也不会裁掉。
    const room = (outer - size) * 300 / size;
    const p = settings.parallax;
    reach = Math.min(settings.parallaxStrength * 600 / size, 1.3,
      (room + 6) / Math.max(1, p.orbits), (room + 20) / Math.max(1, p.near));
    const diameter = Math.min(448, Math.ceil(scale * radius * 2));
    if (cachedPlanet?.globe.width !== diameter) cachedPlanet = makePlanet(diameter);
    planet = cachedPlanet;
    lastSpin = undefined;
    paint();
    art.classList.add("is-live");
  }

  function tick(now) {
    const dt = previous == null ? 0 : (now - previous) / 1000;
    previous = now;
    elapsed += dt;
    const follow = 1 - Math.exp(-dt / Math.max(.01, settings.parallaxSmoothness));
    x += (targetX - x) * follow;
    y += (targetY - y) * follow;
    paint();
    frame = requestAnimationFrame(tick);
  }

  function center() {
    targetX = targetY = 0;
  }
  function updatePlayback() {
    const onScreen = active && visible && !document.hidden && planet && !events.signal.aborted;
    if (onScreen && !reduced.matches) {
      // 可见性、尺寸和系统偏好可能在同一帧变化，始终只启动一个循环。
      frame ??= requestAnimationFrame(tick);
      return;
    }
    cancelAnimationFrame(frame);
    frame = previous = undefined;
    if (onScreen) {
      center();
      x = y = 0;
      paint();
    }
  }

  resize();
  const sizing = new ResizeObserver(() => { resize(); updatePlayback(); });
  window.addEventListener("resize", resize, options);
  sizing.observe(art);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updatePlayback();
  });
  visibility.observe(art);
  window.addEventListener("pointermove", event => {
    if (event.pointerType === "touch" || !mouse.matches || reduced.matches || !visible) return;
    targetX = clamp(2 * event.clientX / innerWidth - 1, -1, 1);
    targetY = clamp(2 * event.clientY / innerHeight - 1, -1, 1);
  }, options);
  document.documentElement.addEventListener("pointerleave", center, options);
  window.addEventListener("blur", center, options);
  mouse.addEventListener("change", center, options);
  reduced.addEventListener("change", updatePlayback, options);
  document.addEventListener("visibilitychange", updatePlayback, options);
  window.addEventListener("pagehide", () => { active = false; updatePlayback(); }, options);
  window.addEventListener("pageshow", () => { active = true; updatePlayback(); }, options);
  updatePlayback();

  return () => {
    events.abort();
    cancelAnimationFrame(frame);
    sizing.disconnect();
    visibility.disconnect();
  };
}
