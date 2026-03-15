# wiki-roll

> A Wikipedia-powered endless runner — jump over words, run through links, chain articles for a high score.

Live at [azoodle.com](https://azoodle.com/games/wiki-roll)

---

## Overview

WikiRoll is a Wikipedia-powered endless runner game. Words from real Wikipedia articles scroll across the screen as obstacles. Jump over solid (non-link) words and run through linked ones — each link navigates you to a new Wikipedia article. How many articles deep can you go?

---

## Features

- Procedurally generated runner levels from live Wikipedia content
- Every linked word is a real Wikipedia hyperlink
- Running through linked words travels to a new article — the level changes mid-run
- Score tracked by words run-through + combo multiplier
- Article trail shown below the canvas so you can follow your journey
- Keyboard controls: Space or Arrow Up to jump
- Touch controls for mobile
- 3 lives with invincibility frames after each hit
- High score and best chain length persisted to localStorage
- Mobile responsive canvas

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 14 App Router |
| Language | TypeScript |
| Styling | Tailwind CSS |
| Game rendering | HTML5 Canvas API |
| Data | Wikipedia MediaWiki API (proxied through Next.js API route) |

---

## Source Files

```
src/
  app/
    games/
      wiki-roll/
        page.tsx          # Main game component + canvas game loop
    api/
      wiki/
        route.ts          # Server-side proxy to Wikipedia MediaWiki API
```

---

## How to Integrate into a Next.js Project

1. Copy the `src/` directory contents into your Next.js 14 App Router project.
2. The API route (`app/api/wiki/route.ts`) proxies requests to the Wikipedia MediaWiki API — no environment variables needed.
3. The game page (`app/games/wiki-roll/page.tsx`) imports a `Footer` component from `@/components/Footer` and uses CSS variables (`--terracotta`, `--cream`, etc.) from your global stylesheet. Either add those or replace with your own styles.
4. Optionally place a `sprite.png` (Chrome Dino spritesheet) at `public/images/sprite.png` for the animated character — the game falls back to a rectangle if missing.

### Dependencies

No additional npm packages required beyond a standard Next.js 14 setup:

```bash
npm install next react react-dom typescript
```

### CSS Variables Used

The component references these custom CSS variables. Add them to your global CSS or replace with hardcoded values:

```css
:root {
  --cream: #F5F2EA;
  --sand: #CABFAA;
  --terracotta: #A85D3C;
  --deep-brown: #3E2A1E;
  --mid-brown: #5A4030;
  --text-light: #9A8878;
}
```

---

## Wikipedia API Attribution

This project uses the [Wikipedia MediaWiki API](https://www.mediawiki.org/wiki/API:Main_page) to fetch random article content in real time. Wikipedia content is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

The API proxy includes a `User-Agent` header as required by Wikipedia's API etiquette guidelines.

---

## License

MIT License

Copyright (c) 2024 azeus

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
