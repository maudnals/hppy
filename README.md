# hppy

A minimalistic, completely private, offline-first **happiness makers roulette** PWA for personal use on Desktop and Pixel (Android Chrome).

- **Zero backend, zero login, zero database, zero external dependencies** — plain modern HTML, CSS, and ES modules (~30 KB total).
- **Strict privacy by design** — `Content-Security-Policy: default-src 'self'` and `no-referrer`; your Markdown file stays strictly on your own devices.

---

## Features

- **1-tap person switcher & mobile thumb dock**: Segmented pill bar built dynamically from your Markdown headings. On mobile (`≤ 40rem`), both the `#tag` filters and switcher pills anchor to a translucent bottom dock for easy thumb access. Clicking **`hppy`** resets tag filters and returns to your first tab.
- **OR tag filters with pinned reset**: Single-row horizontally scrollable `#tag` strip scoped to the selected person, matching any selected tag, with a pinned **`× Clear`** button right beside the strip whenever filters are active (so you never have to scroll to reset). List rows stay clutter-free without inline tag badges.
- **Swipeable & tappable 3-card deck**:
  - Always displays a random matching idea by default (with fixed deck height so spinning never shifts the page).
  - Pre-picks the real next card underneath a subtly fanned 3-card stack—swipe left/right, tap the card, or press `Space` / `Enter` / `r` to flick it away (with light haptic feedback on Pixel and full `prefers-reduced-motion` support).
  - Subtle pointer-tracking radial sheen and warm rotating kickers paired with automatic `#tag` emojis (`🎧`, `🍜`, `☕`, `🌿`, `🎈`, `🌙`, `🕯️`, `⚡`, `☀️`, `🏡`, fallback `✦`).
- **Per-person color themes**: Smoothly tinted backgrounds adapting automatically to system Light and Dark mode (`color-scheme: light dark`, `light-dark()`, `color-mix()`):
  - **All**: Neutral (`#141413` dark / `#faf9f7` light)
  - **Me** *(or 1st heading)*: Midnight blue (`#0f1729` / `#ebf2f8`)
  - **Partner** *(or 2nd heading)*: Forest green (`#08281a` / `#ebf5ef`)
  - **Us** *(or 3rd heading)*: Deep pink (`#3d1827` / `#f9ecf3`)
  - **Kid / Kids** *(or 4th heading)*: Deep teal (`#132c2f` / `#eaf4f5`)
  - **5th / 6th+ headings**: Sage (`#1d3027`) and Clay (`#2d2823`), cycling cleanly for any additional sections.

---

## Markdown Format

Keep a single `.md` file anywhere you prefer (local folder, Syncthing, Google Drive, etc.):

```markdown
# Me
## happy
- Morning coffee on the balcony #quick #home #free
- Trail walk in the woods #outdoors #free #energy

## sad
- Poor sleep
- Skipped lunch

# Partner
## happy
- Surprise pastry from the bakery #food #quick

## sad
- Back-to-back meetings
```

- **Headings**: Use `# Person` with optional `## happy` / `## sad` subsections, **or** `## Person` with `### happy` / `### sad` (great if you like a `# Document Title` at the top). Also accepts `happiness`, `sadness`, and `sadness makers` (case-insensitive), as well as flat files without mood subsections.
- **Items**: Supports `-`, `*`, `+`, task lists (`- [ ]` / `- [x]`), and numbered items (`1.`).
- **Sadness makers**: Displayed as a quiet, muted, text-only reminder at the bottom of the list (`Sad? Could be one of these: item1 • item2 • …`), grouped per person in **All** view and unaffected by `#tag` filters.
- **Standalone `Ideas` section**: Add an `## Ideas` (or `# Ideas`) section for quotes, reminders, or tips. It appears after a subtle divider in the switcher bar, stays separate from **All**, supports optional `#tags` (the tag bar appears only when Ideas include `#tags`), hides the card kicker, and uses a deep dusk purple tint (`#281a3e`).
- **Personal `Values` tab**: Load a separate Markdown file with titled value sections (`## Value` or `# Value` + paragraphs/bullets). Displays each value as a spacious, larger card (stacked vertically on mobile, 2-column grid on desktop) on a warm bronze-stone tint (`#291f17`). On Pixel, sharing a note with "values" in its title via **Share → hppy** updates this tab directly.
- **Tags & links**: Inline Unicode-safe `#tags` are extracted as lowercase filters and stripped from the item text. Markdown links (`[label](https://...)`) and bare `https://` URLs render as safe clickable links (opening in a new tab with `noopener noreferrer`, zero `innerHTML`).

---

## Architecture & Sync Flow

```mermaid
flowchart TD
    MD["Your happiness.md\n(local / Syncthing / Drive / Notes)"]

    MD -->|"Desktop & Pixel Chrome:\nFile System Access API\n(remembered handle + 1-tap refresh)"| App["hppy PWA\n(Zero-backend static shell)"]
    MD -->|"Pixel Android Share Sheet:\nShare file or note text -> hppy"| SW["Service Worker\n(Network-first + offline cache\n+ share_target)"]
    MD -->|"Fallback / Desktop:\nFile picker / Drag & Drop / Open With"| App

    SW -->|"Saves shared text locally"| IDB[("IndexedDB\n(Local cache + FileHandle)")]
    App <-->|"Instant offline load &\nauto-refresh on focus"| IDB
```

### Project Files

| File | Purpose |
| :--- | :--- |
| `index.html` | Semantic HTML5 shell (`<header>`, `<main>`, `<search>`, `<dialog closedby="any">`, strict CSP) |
| `style.css` | Modern layered CSS (`@layer`, `light-dark()`, `color-mix()`, native nesting, logical properties) |
| `parser.js` | Pure ES module for Markdown parsing, OR tag filtering, tag collection, and `crypto.getRandomValues` non-repeating random picks |
| `app.js` | IndexedDB persistence, File System Access API sync, `launchQueue` file handling, drag & drop, card-deck pointer gestures, and DOM rendering (`replaceChildren` + `textContent`) |
| `sw.js` | Pre-caches the static app shell for offline use, serves network-first with cache fallback, and handles Android `POST ./share-target` into IndexedDB |
| `manifest.webmanifest` | Standalone PWA manifest (`file_handlers`, `share_target`, `#141413` theme/splash, SVG + PNG icons) |
| `icon.svg`, `icon-192.png`, `icon-512.png` | Pixelated white sun icon on `#141413` (standard + maskable) |
| `sample.md` | Starter Markdown file used for **Try sample list** and **Download sample .md** |
| `test/parser.test.js` | Zero-dependency unit tests (`node:test`) |

---

## Full Offline Usage & Updates (No Hosting Required — via USB)

Android Chrome requires a secure context (`https://` or `http://localhost`) to install a PWA, so opening `index.html` directly from `file://` won't work. You can still run and update `hppy` **completely offline without deploying it anywhere** by installing once over USB port forwarding.

### 1. Initial Install on Pixel via USB

1. On your Pixel, enable **USB debugging** (*Settings → Developer options → USB debugging*) and connect your phone to your Mac with a USB cable.
2. On your computer, serve this folder locally:
   ```sh
   cd path/to/hppy
   python3 -m http.server 8080
   ```
3. Forward port `8080` from your Pixel to your Mac using **either**:
   - **Chrome GUI** (no `adb` required): open `chrome://inspect/#devices` in Chrome on your Mac → click **Port forwarding…** → add `8080` → `localhost:8080` → check **Enable port forwarding**.
   - **CLI (`adb`)**:
     ```sh
     adb reverse tcp:8080 tcp:8080
     ```
4. On your Pixel, open Chrome and visit `http://localhost:8080`.
5. Tap **⋮ → Add to Home screen → Install**.
6. Wait 1–2 seconds for the Service Worker to cache the app shell, then **unplug the USB cable** and stop the local server. `hppy` now launches and runs **100% offline** from your Pixel home screen.

### 2. Updating Your Happiness List Offline (Day-to-Day)

You never need your Mac or USB cable to update your ideas:

- **Linked `.md` file (Desktop & Pixel Chrome)**: Pick your `.md` file once. `hppy` stores the `FileSystemFileHandle` locally in IndexedDB and silently re-reads updates when you return to the app (or tap **↻** once after a cold restart).
- **Pixel Share Sheet (`share_target`)**: Open your `.md` file (in Files, Syncthing, Markor, etc.) or even a **Standard Notes** note on your Pixel and tap **Share → hppy**. The Service Worker saves the shared file or note text directly into local IndexedDB—no internet, no login.
- **Desktop Drag & Drop / Open With**: Drag a `.md` file onto the window or use **Open with hppy** once installed.

### 3. Updating the App Code Offline via USB

Whenever you modify `index.html`, `style.css`, `app.js`, `parser.js`, or the icons on your Mac:

1. Bump the cache name at line 1 of `sw.js` (e.g. `const CACHE = 'hppy-v27';`) so the Service Worker refreshes its pre-cached shell.
2. Start the local server on your Mac (`python3 -m http.server 8080`) and reconnect USB port forwarding (`chrome://inspect/#devices` or `adb reverse tcp:8080 tcp:8080`).
3. Open the installed `hppy` app on your Pixel (or visit `http://localhost:8080` in Chrome) and reload once. Because `sw.js` is **network-first**, it fetches and caches the updated files immediately while preserving your IndexedDB list data.
4. Unplug the cable and stop the server—the updated version is now cached offline.

> **Alternative (wireless updates)**: If you ever want code updates on your Pixel without plugging in a cable, you can host this folder on any static HTTPS host (GitHub Pages, Cloudflare Pages, Netlify). The hosted files contain zero personal data; your `.md` file always remains local to your devices.

---

## Desktop Usage & Tests

Run locally on Desktop:

```sh
npm run dev
```

*(Runs `python3 -m http.server 8080`.)* Open `http://localhost:8080` in Chrome/Edge and install from the address bar.

Run the parser unit tests:

```sh
npm test
```

---

## Quick Tweaks Cheat Sheet

For when you come back to this repo months later:

- **Change person background colors**: Edit `:root[data-theme="..."]` in `style.css` (and `NAMED_THEMES` / `THEME_CYCLE` in `app.js` if you want to pin a specific heading name to a color).
- **Add or change tag emojis & rotating card kickers**: Edit `TAG_EMOJI` and `KICKERS` in `app.js`.
- **After any code edit**: Bump `const CACHE = 'hppy-v…'` on line 1 of `sw.js` so installed PWAs refresh their offline shell. If a desktop browser ever holds onto an older Service Worker, open **DevTools → Application → Service Workers → Unregister** and reload once.
- **Data safety**: `hppy` is strictly read-only—your `.md` file is always the single source of truth. Clearing browser/site data only wipes `hppy`'s local cache; re-picking or re-sharing your `.md` file restores everything immediately.
