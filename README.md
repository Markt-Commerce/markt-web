Markt is a next-generation e-commerce platform designed to replicate the natural, social
experience of buying and selling in physical markets — but in a digital environment.
Unlike traditional e-commerce platforms that feel transactional and restrictive, Markt focuses
on trust, interaction, and control, giving buyers and sellers a more human and engaging
experience.

Core Concept
Markt blends e-commerce + social interaction.
It allows users to:
• Discover products through people, not just listings
• Interact directly with sellers
• Build familiarity and trust before making purchases
• Participate in real-time buying experiences (e.g. live selling sessions)
The goal is to make online commerce feel as natural as walking through a market, talking to
sellers, and making confident decisions.

## Site

This is a static multi-page site — plain HTML/CSS/JS, no client-side framework or router.
Every route is a real folder with its own `index.html`, so it can be crawled and served
directly from Firebase Hosting without any rewrite rules.

- `site/` — source: shared partials (`site/partials/`), per-route content
  (`site/pages/<route>/content.html`), the route table (`site/pages.config.js`), and shared
  CSS/JS/images (`site/assets/`).
- `build/build.js` — assembles `site/` into `dist/`: stitches header/footer/meta into each
  route's `index.html`, compiles Tailwind, copies images/JS, and generates `sitemap.xml` /
  `robots.txt`.
- `dist/` — build output. This is what gets deployed.

### Build

```
npm install
npm run build:static
```

### Deploy

Hosted on Firebase Hosting (project `marktcommerce-8c2b3`, see `.firebaserc`). After building,
deploy `dist/` with the Firebase CLI:

```
npm run build:static
npx firebase-tools deploy --only hosting
```

`firebase.json` sets `dist/` as the hosting root and `404.html` as the error page.

### Delivery-partner app download

`/rider-app` is an unlisted page that serves the delivery-partner Android APK (`app.apk`,
alongside it) and starts the download. It is not in the nav or `sitemap.xml` and is
`noindex` — an unlisted link for partners, who need a Markt-issued account to use the app.

The APK itself is not committed; it is staged at `site/rider-app/app.apk` (git-ignored) and
the build copies it into `dist/rider-app/`. To publish a new build, run the one-touch script
in the rider-app repo (`markt_logistics`): `npm run publish:rider-app`, which builds the app,
stages the APK here, rebuilds `dist/`, and deploys. A plain `npm run build:static` without a
staged APK still succeeds; it just warns that `/rider-app/app.apk` will be missing until the
script runs.
