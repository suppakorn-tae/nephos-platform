# Nephos brand assets

| Folder | What |
|---|---|
| `logo/` | Full logo (cloud + "nephos"). Tight-cropped, transparent. SVG + PNG at 128 px tall, 256 px tall (@2x) and 1024 px wide |
| `mark/` | Cloud mark only, transparent. SVG + 512 px wide PNG |
| `app-icon/` | Dark rounded tile icon (README, GitHub avatar, docs) |
| `web/` | Drop-in files for the site's `public/` folder |

**Colours:** ink `#0d1324` (light) / `#f4f7ff` (dark) · gradient `#3b9cf6 → #5b5ff0` · dark background `#0b1020`
**Font:** Nunito ExtraBold (800). In the SVGs the letters are outlines, so no font is needed.

## Website

Copy everything in `web/` to the site's public root, then put this in `<head>`:

```html
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#0b1020">
<meta property="og:image" content="https://YOUR-DOMAIN/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
```

`favicon.svg` switches between light and dark with the OS theme.

Logo that follows the site theme:

```html
<picture>
  <source srcset="/brand/nephos-logo-dark.svg" media="(prefers-color-scheme: dark)">
  <img src="/brand/nephos-logo-light.svg" alt="Nephos" height="32">
</picture>
```

For a manual theme toggle, show one or the other with CSS, e.g. `.dark .logo-light{display:none}`.
The SVG ids are unique per file (`nll-`, `nld-`, `nml-`, `nmd-`, …), so you can inline both on the same page without them clashing.

## Service icons

[Service SVGs](services/) mirror the editable design kit. Follow [I1–I3](../docs/design/screens/icons/README.md) for placement. Object Storage and Load Balancer are parked. Asset availability does not enable a service.
