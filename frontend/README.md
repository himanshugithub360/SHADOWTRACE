# ShadowTrace website

The opening page: a 3D story moved by scrolling, and the upload window that sends a chat to the backend.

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

| File                                      | What it does                                                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `index.html`, `src/style.css`             | Words and looks                                                                                         |
| `src/main.js`                             | Turns scrolling into the story, plays the opening film and hands over to the live 3D                    |
| `src/painter.js`, `src/painter.worker.js` | Load and draw the 3D away from the page, and lower the sharpness on slow devices                        |
| `src/scene.js`                            | The street, phones, clock, mood line and people                                                         |
| `src/detective.js`                        | The detective's skeleton, walk and torch                                                                |
| `src/upload.js`                           | Upload window and first findings                                                                        |
| `tools/bake-detective.mjs`                | Sculpts the detective into `public/detective.bin` (`npm run bake`, about 45 seconds)                    |
| `tools/record-opening.mjs`                | Records the opening film and its first picture. Run it again after changing the walk or the first scene |
| `tools/screens.html`                      | Source of the pictures on the phones in `public/screens`                                                |
| `tools/make-sample-chat.py`               | Writes the made-up sample chat                                                                          |

Visitors who ask their device for less motion get still pictures instead of the moving camera.
