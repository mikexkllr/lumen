/**
 * Draws every icon from Lux, the robot mascot:
 *   apps/mobile/assets/icon-ios.svg, apps/web/public/icon.svg, site/icon.svg   (sources)
 *   iOS AppIcon 1024 (no alpha, as App Store Connect requires), PWA icons 192/512,
 *   site icons, iOS splash screens (light and dark), apps/mobile/assets/logo.png,
 *   Android: adaptive launcher icon (foreground, background, monochrome for themed icons),
 *   legacy and round icons, notification icon, splash (light and dark, Android 12+ icon),
 *   Google Play icon 512 (apps/mobile/store/play/icon.png)
 * Renders with Playwright's Chromium and strips the alpha channel with macOS `sips`.
 *
 *   node scripts/build-icons.ts
 */
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const defs = `
  <linearGradient id="bg" x1=".2" y1="0" x2=".8" y2="1"><stop stop-color="#9173ff"/><stop offset=".52" stop-color="#6744f5"/><stop offset="1" stop-color="#4525c8"/></linearGradient>
  <radialGradient id="glow" cx=".35" cy=".2" r=".7"><stop stop-color="#ddbfff" stop-opacity=".6"/><stop offset="1" stop-color="#b797ff" stop-opacity="0"/></radialGradient>
  <linearGradient id="shell" x1=".43" y1="0" x2=".57" y2="1"><stop stop-color="#fff"/><stop offset=".5" stop-color="#fff9f4"/><stop offset=".86" stop-color="#ebe3ff"/><stop offset="1" stop-color="#bda9f6"/></linearGradient>
  <linearGradient id="rim" x1=".4" y1=".1" x2=".6" y2="1"><stop stop-color="#ad99cd"/><stop offset=".6" stop-color="#d5c7e5"/><stop offset="1" stop-color="#fff"/></linearGradient>
  <radialGradient id="face" cx=".34" cy="0" r=".93"><stop stop-color="#483470"/><stop offset=".78" stop-color="#21173f"/><stop offset="1" stop-color="#151033"/></radialGradient>
  <radialGradient id="ear" cx=".36" cy=".22" r=".8"><stop stop-color="#cfadff"/><stop offset=".6" stop-color="#9967fa"/><stop offset="1" stop-color="#5323bd"/></radialGradient>
  <radialGradient id="bulb" cx=".36" cy=".25" r=".78"><stop stop-color="#ffffce"/><stop offset=".48" stop-color="#ffe565"/><stop offset="1" stop-color="#ffac11"/></radialGradient>
  <linearGradient id="led" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffef82"/><stop offset="1" stop-color="#ffd43d"/></linearGradient>
  <filter id="light" x="-60%" y="-70%" width="220%" height="240%"><feGaussianBlur stdDeviation="1.25"/></filter>
  <filter id="shadow" x="-40%" y="-40%" width="180%" height="200%"><feDropShadow dx="0" dy="2" stdDeviation="1.5" flood-color="#210362" flood-opacity=".35"/></filter>`;

const smile = `
  <rect x="21.4" y="23.3" width="4.8" height="8.3" rx="2.4"/>
  <rect x="37.8" y="23.3" width="4.8" height="8.3" rx="2.4"/>
  <path d="M28.7 32.7C30.1 35.6 33.9 35.6 35.3 32.7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`;

/** One head for the app icon, adaptive foreground and launch screen. */
const head = `
  <path d="M32 6V15" stroke="#5736ae" stroke-width="2.7"/>
  <circle cx="32" cy="6.4" r="5.6" fill="#ffdb57" opacity=".45" filter="url(#light)"/>
  <circle cx="32" cy="6.4" r="4.25" fill="url(#bulb)"/>
  <rect x="8.6" y="21.5" width="9.5" height="14.8" rx="4.75" fill="url(#ear)" stroke="#ceadff" stroke-width=".6"/>
  <rect x="45.9" y="21.5" width="9.5" height="14.8" rx="4.75" fill="url(#ear)" stroke="#ceadff" stroke-width=".6"/>
  <rect x="11.5" y="12.6" width="41" height="32" rx="13.8" fill="url(#shell)" stroke="#f8eeff" stroke-width=".5"/>
  <rect x="15.25" y="16.5" width="33.5" height="23.8" rx="10" fill="url(#face)" stroke="url(#rim)" stroke-width="1.1"/>
  <path d="M18 24Q19 19 25 19H37Q24 20.1 18 24" fill="#f1ecff" opacity=".17"/>
  <g fill="#ffb629" color="#ffb629" opacity=".47" filter="url(#light)">${smile}</g>
  <g fill="url(#led)" color="#ffdd4c">${smile}</g>`;

const sparkle = `<path fill="url(#bulb)" d="M0 -5C.85 -1.65 1.65 -.85 4.7 0C1.65 .85 .85 1.65 0 5C-.85 1.65 -1.65 .85 -4.7 0C-1.65 -.85 -.85 -1.65 0 -5Z"/>`;
const faceMark = `<g transform="rotate(-10 32 25)" filter="url(#shadow)">${head}</g>
  <g transform="translate(48.5 6.2) scale(.9)">${sparkle}</g>`;

/** The whole robot: arms, body with chest light, head. */
const robot = `
  <rect x="18.5" y="45.5" width="5" height="9.5" rx="2.5" fill="#6C5CE7" transform="rotate(40 21 47)"/>
  <rect x="40.5" y="45.5" width="5" height="9.5" rx="2.5" fill="#6C5CE7" transform="rotate(-40 43 47)"/>
  <rect x="21" y="43" width="22" height="14" rx="6.5" fill="url(#shell)" stroke="#C9C2F0" stroke-width="0.9"/>
  <circle cx="32" cy="50.6" r="2.4" fill="#FFC93D"/>${head}`;

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>${defs}</defs>${body}</svg>`;
// The tilted head and spark stay inside the circular launcher mask.
const mark = `<g transform="translate(32 32) scale(1.11) translate(-32 -23.2)">${faceMark}</g>`;
const iconSquare = svg(`<rect width="64" height="64" fill="url(#bg)"/><rect width="64" height="64" fill="url(#glow)"/>${mark}`);
const iconRounded = svg(`<rect width="64" height="64" rx="15" fill="url(#bg)"/><rect width="64" height="64" rx="15" fill="url(#glow)"/>${mark}`);
const robotOnly = svg(robot);

writeFileSync(join(root, 'apps/mobile/assets/icon-ios.svg'), iconSquare);
writeFileSync(join(root, 'apps/web/public/icon.svg'), iconRounded);
writeFileSync(join(root, 'site/icon.svg'), iconRounded);

const tmp = mkdtempSync(join(tmpdir(), 'lumen-icons-'));
const browser = await chromium.launch();
async function render(markup: string, size: number, out: string, opts: { background?: string; inner?: number; opaque?: boolean } = {}) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const inner = opts.inner ?? size;
  await page.setContent(`<html><body style="margin:0;display:grid;place-items:center;width:${size}px;height:${size}px;background:${opts.background ?? 'transparent'}"><div style="width:${inner}px;height:${inner}px">${markup.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`);
  const png = join(tmp, 'x.png');
  mkdirSync(dirname(out), { recursive: true });
  await page.screenshot({ path: png, omitBackground: !opts.background && !opts.opaque });
  await page.close();
  if (opts.opaque && readFileSync(png)[25] !== 2) {
    // App Store icons must not have an alpha channel: flatten the opaque render if it has alpha
    execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '100', png, '--out', join(tmp, 'x.jpg')], { stdio: 'ignore' });
    execFileSync('sips', ['-s', 'format', 'png', join(tmp, 'x.jpg'), '--out', out], { stdio: 'ignore' });
  } else execFileSync('cp', [png, out]);
  console.log(out.replace(`${root}/`, ''));
}

const ios = join(root, 'apps/mobile/ios/App/App/Assets.xcassets');
await render(iconSquare, 1024, join(ios, 'AppIcon.appiconset/AppIcon-512@2x.png'), { opaque: true });
for (const dir of ['apps/web/public', 'site']) {
  await render(iconSquare, 512, join(root, dir, 'icon-512.png'), { opaque: true });
  await render(iconSquare, 192, join(root, dir, 'icon-192.png'), { opaque: true });
}
await render(robotOnly, 1024, join(root, 'apps/mobile/assets/logo.png'));

// Android. Adaptive icons are 108 dp with a 72 dp visible mask: the head is ~62 dp tall.
const res = join(root, 'apps/mobile/android/app/src/main/res');
const svg108 = (body: string, extraDefs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108"><defs>${defs}${extraDefs}</defs>${body}</svg>`;
const headAt = (x: number, y: number, k: number, body: string) => `<g transform="translate(${x} ${y}) scale(${k}) translate(-32 -22.6)">${body}</g>`;
// One colour for themed icons and the status bar: shell, ears and antenna solid, the screen
// cut out, eyes and smile solid again inside it.
const silhouette = `
  <mask id="screen"><rect x="0" y="0" width="64" height="64" fill="#fff"/><rect x="17" y="18" width="30" height="21" rx="9" fill="#000"/></mask>
  <g fill="#fff" stroke="none">
    <line x1="32" y1="13" x2="32" y2="7.6" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="32" cy="6" r="3.6"/>
    <rect x="9.4" y="23" width="5" height="11" rx="2.5"/><rect x="49.6" y="23" width="5" height="11" rx="2.5"/>
    <rect x="12" y="12.5" width="40" height="32" rx="14" mask="url(#screen)"/>
    <g color="#fff">${smile}</g>
  </g>`;
const fgSvg = svg108(headAt(54, 54, 1.27, faceMark));
const bgSvg = svg108(`<rect width="108" height="108" fill="url(#bg)"/><rect width="108" height="108" fill="url(#glow)"/>`);
const monoSvg = svg108(headAt(54, 54, 1.27, `<g transform="rotate(-10 32 25)">${silhouette}</g>`));
const statSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${headAt(12, 12.6, 0.42, silhouette)}</svg>`;
const roundSvg = svg(`<clipPath id="c"><circle cx="32" cy="32" r="32"/></clipPath><g clip-path="url(#c)"><rect width="64" height="64" fill="url(#bg)"/><rect width="64" height="64" fill="url(#glow)"/>${mark}</g>`);
const densities = [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]] as const;
for (const [d, k] of densities) {
  await render(fgSvg, 108 * k, join(res, `mipmap-${d}/ic_launcher_foreground.png`));
  await render(bgSvg, 108 * k, join(res, `mipmap-${d}/ic_launcher_background.png`));
  await render(monoSvg, 108 * k, join(res, `mipmap-${d}/ic_launcher_monochrome.png`));
  await render(iconRounded, 48 * k, join(res, `mipmap-${d}/ic_launcher.png`));
  await render(roundSvg, 48 * k, join(res, `mipmap-${d}/ic_launcher_round.png`));
  await render(statSvg, 24 * k, join(res, `drawable-${d}/ic_stat_lumen.png`));
}
// Android 12+ system splash: icon without background, 288 dp, inside a 192 dp circle
await render(robotOnly, 1152, join(res, 'drawable-nodpi/splash_icon.png'), { inner: 640 });
// older Android: the whole robot on the app's background (light and dark)
const splashSizes = [['mdpi', 320, 480], ['hdpi', 480, 800], ['xhdpi', 720, 1280], ['xxhdpi', 960, 1600], ['xxxhdpi', 1280, 1920]] as const;
async function splash(w: number, h: number, bg: string, out: string) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  const inner = Math.round(Math.min(w, h) * 0.36);
  await page.setContent(`<html><body style="margin:0;display:grid;place-items:center;width:${w}px;height:${h}px;background:${bg}">${robotOnly.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</body></html>`);
  mkdirSync(dirname(out), { recursive: true });
  await page.screenshot({ path: out });
  await page.close();
  console.log(out.replace(`${root}/`, ''));
}
for (const [night, bg] of [['', '#fafafe'], ['-night', '#101022']] as const) {
  await splash(480, 320, bg, join(res, `drawable${night}/splash.png`));
  for (const [d, w, h] of splashSizes) {
    // qualifier order: orientation before night mode
    await splash(w, h, bg, join(res, `drawable-port${night}-${d}/splash.png`));
    await splash(h, w, bg, join(res, `drawable-land${night}-${d}/splash.png`));
  }
}
await render(iconSquare, 512, join(root, 'apps/mobile/store/play/icon.png'));
// Google Play feature graphic (1024 × 500, no alpha) per listing language: Lux and the subtitle
const font = `data:font/woff2;base64,${readFileSync(join(root, 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')).toString('base64')}`;
const subtitles = Object.fromEntries(Object.entries(JSON.parse(readFileSync(join(root, 'apps/mobile/store/listing.json'), 'utf8')).locales as Record<string, { subtitle: string }>).map(([l, v]) => [l, v.subtitle]));
for (const [locale, subtitle] of Object.entries(subtitles)) {
  const page = await browser.newPage({ viewport: { width: 1024, height: 500 } });
  await page.setContent(`<html><head><style>@font-face { font-family: Inter; src: url('${font}'); font-weight: 100 900; }
    body { margin: 0; width: 1024px; height: 500px; overflow: hidden; font-family: Inter; color: #fff;
      background: radial-gradient(circle at 74% 30%, rgba(255,241,184,.38), rgba(255,241,184,0) 38%), linear-gradient(135deg, #7B6DFF, #3B2FD0); }
    .t { position: absolute; left: 72px; top: 150px; width: 540px; }
    h1 { margin: 0; font-size: 104px; font-weight: 750; letter-spacing: -0.035em; line-height: 1; }
    p { margin: 22px 0 0; font-size: 36px; font-weight: 520; line-height: 1.15; letter-spacing: -0.01em; color: #ECE9FF; }
    .r { position: absolute; right: 60px; top: 40px; width: 420px; height: 420px; }</style></head>
    <body><div class="t"><h1>Lumen</h1><p>${subtitle}</p></div><div class="r">${robotOnly.replace('<svg ', '<svg width="420" height="420" ')}</div></body></html>`);
  await page.evaluate(() => document.fonts.ready);
  const png = join(tmp, 'f.png');
  await page.screenshot({ path: png });
  await page.close();
  const out = join(root, `apps/mobile/store/play/feature-graphic-${locale}.png`);
  execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '100', png, '--out', join(tmp, 'f.jpg')], { stdio: 'ignore' });
  execFileSync('sips', ['-s', 'format', 'png', join(tmp, 'f.jpg'), '--out', out], { stdio: 'ignore' });
  console.log(out.replace(`${root}/`, ''));
}
// splash: the whole robot, small and centred, on the app's background colours
for (const [suffix, bg] of [['', '#fafafe'], ['-dark', '#101022']] as const) {
  for (const scale of [1, 2, 3]) await render(robotOnly, 2732, join(ios, `Splash.imageset/Default@${scale}x~universal~anyany${suffix}.png`), { background: bg, inner: 360, opaque: true });
}
await browser.close();
