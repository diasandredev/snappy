# Snappy — Instagram Downloader

A lightweight Chrome extension for saving Instagram photos, videos, carousels, Reels, and stories directly from the page — with native-looking buttons, no account, no paywall, and no servers.

## Features

- **Feed downloads** — discreet overlay buttons on every post: one on the media corner for the current photo/video, and one beside **Save** for the entire post or carousel.
- **Carousel-aware** — downloads only the slide currently visible, or the full carousel, with accurate numbering.
- **Profile grid** — hover a thumbnail to reveal a subtle corner button; downloads all carousel items or the single photo/video.
- **Opened posts & Reels** — a corner button for the current media and a native-style button next to **Save** for the whole post; works even after refreshing the page.
- **Stories & highlights** — a button next to pause/play saves the story currently on screen.
- **Custom organization** — configurable root folder and optional subfolders by user, month, and media type.
- **Custom file names** — template with `{shortcode}`, `{username}`, `{index}`, `{type}`, `{date}`, `{time}`, and `{ext}`.
- **Instant settings** — saved automatically and applied to the next download, including Reels.
- **100% local** — uses your existing Instagram session and Chrome downloads; no accounts, no limits, no telemetry.
- **Minimal UI** — the on-page control is just a small icon that opens settings only.

## Notes

- Independent project, not affiliated with Instagram or Meta.
- Download only content you have the right to save.
- Tests: `node tests/parser.test.js`
