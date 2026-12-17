import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import pages, { siteUrl, siteTitle, defaultDescription } from '../site/pages.config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SITE = path.join(ROOT, 'site');
const DIST = path.join(ROOT, 'dist');

// The delivery-partner (rider) Android app. /rider-app serves the APK from
// this same site (app.apk, next to the page) and starts the download, so a
// partner can install it from one short link. Deliberately NOT a page in
// pages.config.js: it stays out of the nav and the sitemap, and carries
// noindex, so it isn't a public download -- only partners given the link reach
// it, and the app is useless without a Markt-issued account anyway.
//
// The APK is large and changes every release, so it is not committed. It is
// staged at site/rider-app/app.apk (git-ignored) and copied into dist here;
// the publish script in the rider-app repo (markt_logistics) stages it, builds
// and deploys. A build without a staged APK still succeeds -- it just warns.
const RIDER_APK_SRC = path.join(SITE, 'rider-app', 'app.apk');
const RIDER_APK_NAME = 'app.apk';

function escapeAttr(str) {
  return String(str).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

function read(relPath) {
  return fs.readFileSync(path.join(SITE, relPath), 'utf8');
}

// `<!-- include: partials/name.html -->` in page content is replaced by that
// partial, so sections shared by a group of pages (the business sub-nav and
// closing CTA) live in one file.
function applyIncludes(html) {
  return html.replace(/<!--\s*include:\s*([\w./-]+)\s*-->/g, (_, relPath) => read(relPath));
}

function applyVars(html, vars) {
  if (!vars) return html;
  return Object.entries(vars).reduce(
    (acc, [key, value]) => acc.split(`{{${key}}}`).join(value),
    html
  );
}

const header = read('partials/header.html');
const mobileMenu = read('partials/mobile-menu.html');
const footer = read('partials/footer.html');

function renderPage({ title, description, canonicalPath, content, extraScripts = [], showNav = true }) {
  const fullTitle = `${title} | ${siteTitle}`;
  const desc = description || defaultDescription;
  const canonicalTag = canonicalPath
    ? `<link rel="canonical" href="${siteUrl}${canonicalPath}" />\n    <meta property="og:url" content="${siteUrl}${canonicalPath}" />`
    : '';
  const defaultScripts = ['analytics.js'];
  const scripts = [...new Set([...defaultScripts, ...extraScripts])];
  const scriptsTag = scripts.map((s) => `<script src="/assets/js/${s}" defer></script>`).join('\n    ');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />

    <title>${escapeAttr(fullTitle)}</title>
    <meta name="title" content="${escapeAttr(fullTitle)}" />
    <meta name="description" content="${escapeAttr(desc)}" />
    ${canonicalTag}

    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeAttr(fullTitle)}" />
    <meta property="og:description" content="${escapeAttr(desc)}" />

    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttr(fullTitle)}" />
    <meta name="twitter:description" content="${escapeAttr(desc)}" />

    ${read('partials/head-meta.html')}
    <link rel="stylesheet" href="/assets/css/main.css" />

    <script>
      (function () {
        try {
          var saved = localStorage.getItem('darkMode');
          var dark = saved !== null ? saved === 'true' : window.matchMedia('(prefers-color-scheme: dark)').matches;
          if (dark) document.documentElement.classList.add('dark');
        } catch (e) {}
      })();
    </script>
  </head>
  <body class="min-h-screen bg-background dark:bg-zinc-950 text-secondary dark:text-zinc-50 font-sans transition-colors duration-300 overflow-x-hidden selection:bg-primary selection:text-white pb-10 md:pb-0">
    <div class="fixed inset-0 z-0 pointer-events-none flex justify-center">
      <div class="w-full max-w-7xl h-full bg-[linear-gradient(to_right,#8080800a_1px,transparent_1px),linear-gradient(to_bottom,#8080800a_1px,transparent_1px)] dark:bg-[linear-gradient(to_right,#ffffff05_1px,transparent_1px),linear-gradient(to_bottom,#ffffff05_1px,transparent_1px)] bg-size-[40px_40px] mask-[radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)]"></div>
    </div>

    ${showNav ? header : ''}
    ${showNav ? mobileMenu : ''}

    ${content}

    ${showNav ? footer : ''}

    <script src="/assets/js/dark-mode.js" defer></script>
    <script src="/assets/js/nav.js" defer></script>
    <script src="/assets/js/reveal.js" defer></script>
    ${scriptsTag}
  </body>
</html>
`;
}

function outDir(slug) {
  return slug === '' ? DIST : path.join(DIST, slug);
}

function buildPages() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  for (const page of pages) {
    const rawContent = applyIncludes(read(page.content));
    const content = applyVars(rawContent, page.vars);
    const title = applyVars(page.title, page.vars);
    const description = applyVars(page.description, page.vars);
    const canonicalPath = `/${page.slug ? page.slug + '/' : ''}`;

    const html = renderPage({
      title,
      description,
      canonicalPath,
      content,
      extraScripts: page.extraScripts,
    });

    const dir = outDir(page.slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), html);
  }

  // 404 page: written directly as dist/404.html, no canonical (also set as the S3 error document).
  const notFoundContent = read('pages/not-found/content.html');
  const notFoundHtml = renderPage({
    title: '404 - Page Not Found',
    description: "The page you are looking for doesn't exist. Return to Markt to discover authentic social commerce.",
    canonicalPath: null,
    content: notFoundContent,
  });
  fs.writeFileSync(path.join(DIST, '404.html'), notFoundHtml);
}

// A tiny standalone page that starts the APK download. Written directly (like
// 404.html) rather than through the page system so it carries no nav, no
// sitemap entry and a noindex tag. The meta refresh covers browsers that run
// no JS; the script covers the rest and starts the download immediately; the
// link is the manual fallback if both are blocked. It points to app.apk in
// the same folder, which is copied in below when one is staged.
function buildRiderAppRedirect() {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex, nofollow" />
    <meta http-equiv="refresh" content="0; url=${RIDER_APK_NAME}" />
    <title>Download the Markt Delivery app</title>
    <style>
      body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #fff; color: #18181b; margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; text-align: center; padding: 24px; }
      .card { max-width: 420px; }
      h1 { font-size: 1.25rem; margin: 0 0 8px; }
      p { color: #52525b; line-height: 1.5; margin: 0 0 20px; }
      a.btn { display: inline-block; background: #E94C2A; color: #fff; text-decoration: none; font-weight: 700; padding: 12px 22px; border-radius: 999px; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>Markt Delivery Partner app</h1>
      <p>Your download should start automatically. If it doesn't, tap the button below. After it downloads, open the file to install &mdash; you may need to allow installs from your browser.</p>
      <a class="btn" href="${RIDER_APK_NAME}">Download the app</a>
    </div>
    <script>window.location.replace(${JSON.stringify(RIDER_APK_NAME)});</script>
  </body>
</html>
`;
  const dir = path.join(DIST, 'rider-app');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html);

  // Serve the APK from the same folder. Not committed (large, changes every
  // release); staged by the publish script. Without it the page still builds
  // -- the download link just 404s until a build is staged and deployed.
  if (fs.existsSync(RIDER_APK_SRC)) {
    fs.copyFileSync(RIDER_APK_SRC, path.join(dir, RIDER_APK_NAME));
    const mb = (fs.statSync(RIDER_APK_SRC).size / (1024 * 1024)).toFixed(1);
    console.log(`  /rider-app: bundled ${RIDER_APK_NAME} (${mb} MB)`);
  } else {
    console.warn(
      `  /rider-app: no APK staged at site/rider-app/${RIDER_APK_NAME} -- the download will 404 until one is staged (see markt_logistics \`npm run publish:rider-app\`).`
    );
  }
}

function copyAssets() {
  fs.cpSync(path.join(SITE, 'assets/img'), path.join(DIST, 'assets/img'), { recursive: true });
  fs.cpSync(path.join(SITE, 'assets/js'), path.join(DIST, 'assets/js'), { recursive: true });
}

function buildCss() {
  execSync(
    `npx @tailwindcss/cli -i "${path.join(SITE, 'assets/css/input.css')}" -o "${path.join(DIST, 'assets/css/main.css')}" --content "${path.join(DIST, '**/*.html')}" --minify`,
    { stdio: 'inherit', cwd: ROOT }
  );
}

function buildSeoFiles() {
  const urls = ['/', ...pages.filter((p) => p.slug).map((p) => `/${p.slug}/`)];
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>\n    <loc>${siteUrl}${u}</loc>\n  </url>`).join('\n')}
</urlset>
`;
  fs.writeFileSync(path.join(DIST, 'sitemap.xml'), sitemap);

  const robots = `User-agent: *
Allow: /

Sitemap: ${siteUrl}/sitemap.xml
`;
  fs.writeFileSync(path.join(DIST, 'robots.txt'), robots);
}

buildPages();
buildRiderAppRedirect();
copyAssets();
buildCss();
buildSeoFiles();

console.log(`Built ${pages.length + 1} pages (+ /rider-app redirect) into ${path.relative(ROOT, DIST)}/`);
