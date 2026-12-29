# ShadowTrace website

The opening page: a 3D story moved by scrolling, and the upload window that sends a chat to the backend.
The report page (`/report.html`): first a story with one finding on each screen, then the dashboard with everything found in that chat.

## Run it

Start the backend first (see `../backend/README.md`), then in this folder:

```powershell
npm install
npm run dev
```

Open http://localhost:3000. `npm run build` writes the finished site to `dist/`.

Calls to `/api` are passed on to `http://127.0.0.1:8000`. Set `API_URL` to use another backend while developing.
If the finished site and the backend live on different addresses, build with `VITE_API_URL` set to the backend's
address and add the site to the backend's `ALLOWED_ORIGINS`.

## What is where

| File                                             | What it does                                                                                                                                                     |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.html`, `src/style.css`                    | Words and looks                                                                                                                                                  |
| `src/main.js`                                    | Turns scrolling into the story, plays the opening film and hands over to the live 3D                                                                             |
| `src/painter.js`, `src/painter.worker.js`        | Load and draw the 3D away from the page, and lower the sharpness on slow devices                                                                                 |
| `src/scene.js`                                   | The street, phones, clock, mood line and people                                                                                                                  |
| `src/detective.js`                               | The detective's skeleton, walk and torch                                                                                                                         |
| `src/frame.js`                                   | Top bar, phone menu, and the footer where a torch lights the name                                                                                                |
| `src/tells.js`                                   | The findings around a card, with the real results of `public/sample-pair.txt`                                                                                    |
| `src/sell.js`, `src/plans.js`                    | The reread, the questions and the prices. **Set prices and checkout links in `plans.js`**                                                                        |
| `src/bond.js`                                    | The Bond pages of the report: interest, flags, direction, humour                                                                                                 |
| `src/logos.js`                                   | The chat app logos in the Platforms list                                                                                                                         |
| `src/evidence.js`                                | Sections after the story: guessing game and wall of messages                                                                                                     |
| `src/phone.js`                                   | The phone that plays how to get a chat out of each app                                                                                                           |
| `src/look.js`                                    | The colours of the 3D story                                                                                                                                      |
| `src/rain.js`                                    | Falling rain and the splashes on the street                                                                                                                      |
| `src/upload.js`                                  | Upload window, opens the story when a chat is read                                                                                                               |
| `report.html`, `src/report.js`, `src/report.css` | The report: sections, person and date filters, deleting the chat                                                                                                 |
| `src/story.js`, `src/story.css`                  | The story: up to eight screens about the whole chat. A screen with nothing to tell is left out                                                                   |
| `src/sections.js`                                | What each section of the report shows                                                                                                                            |
| `src/deck.js`                                    | The strip above the sections: people, the timeline that picks the dates, section cards                                                                           |
| `src/lamp.js`, `src/lamp.css`                    | The hanging lamp that switches the report between light and dark, and the dark colours                                                                           |
| `src/glass.css`, `src/sky.js`                    | The clear glass of the report and what lies behind it                                                                                                            |
| `src/summary.js`                                 | The Summary, the first page of the report                                                                                                                        |
| `src/charts.js`                                  | The report's charts                                                                                                                                              |
| `src/assistant.js`                               | AI questions, written reports and search by meaning, after asking permission                                                                                     |
| `src/api.js`                                     | Calls to the backend, and helpers shared by both pages                                                                                                           |
| `tools/bake-detective.mjs`                       | Sculpts the detective into `public/detective.bin` (`npm run bake`, about 45 seconds)                                                                             |
| `tools/record-opening.mjs`                       | Records the opening films in 4K and Full HD, and the still pictures. Run it again after changing the first scene. Add `story` for one 4K film of the whole story |
| `tools/screens.html`, `tools/render-screens.mjs` | Source of the pictures on the phones, and the script that draws them into `public/screens`                                                                       |
| `tools/make-sample-chat.py`                      | Writes the made-up sample chat                                                                                                                                   |

The open chat's id and secret token are kept in `sessionStorage`, so the report survives a reload and is forgotten
when the browser tab closes.

Visitors who ask their device for less motion get still pictures instead of the moving camera.

The live 3D is drawn as sharply as the visitor's graphics card can manage at a steady speed, up to 4K wide, then
sharpened to the full size of the screen (`SHARPNESS` in `src/painter.js`).

The score on the report is `SCORE` in `src/scene.js`. It is part of the made-up example, not a real result.
