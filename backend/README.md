# ShadowTrace backend

A FastAPI service that reads chats from WhatsApp, Instagram, Messenger, Snapchat,
LinkedIn, Telegram and Google Chat and returns every ShadowTrace analysis as JSON. It reuses the analysis modules in the project root, so the
Streamlit app and this API share the same calculations.

## Run it

From this folder, with Python 3.12:

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m uvicorn app.main:app --reload
```

Interactive documentation: http://127.0.0.1:8000/docs

Run the tests with `.venv\Scripts\python -m pytest`.

## How a visit works

1. `POST /api/chats` with the file the app made (`.txt`, `.zip`, `.json` or `.csv`) returns a `chat_id` and a secret `token`.
   Send `timezone` (such as `Asia/Kolkata`) too: most apps write times in UTC.
   A file with several conversations answers `{"choose": [...]}` instead and keeps nothing.
   Send it again with `conversation` set to the chosen `key`.
2. Every other request sends `Authorization: Bearer <token>`.
3. `DELETE /api/chats/{chat_id}` removes the chat and everything computed from it.
4. When `date_order_certain` is false, `POST /api/chats/{chat_id}/switch-dates` swaps day and month.

| Endpoint, after `/api/chats/{chat_id}` | Returns |
|---|---|
| `GET /overview` | Totals, key numbers, monthly and daily timelines |
| `GET /activity` | Hours, weekdays, months, heatmap, calendar, sleep estimate |
| `GET /people`, `/people/compare?a=&b=` | Shares, engagement, reply speed, comparison |
| `GET /conversations` | Words, phrases, emoji, websites, replies, weekly report |
| `GET /relationship?a=&b=` | Interest, balance, compatibility, crush score, humour, tone, hot and cold, direction, red and green flags |
| `GET /mood`, `/topics`, `/language`, `/safety` | Text analysis |
| `GET /quick-summary` | Key sentences, without AI |
| `GET /words/similar?word=&other=` | Words used together, or how close two words are |
| `GET /messages?q=&pattern=` | Message search, by word or pattern |
| `GET /wordcloud.png`, `/export?format=csv` | Files (`csv`, `xlsx`, `pdf`) |
| `POST /ai/ask`, `/ai/coach`, `/ai/reply`, `/ai/search`, `/ai/summary`, ... | AI features |

Analysis and AI endpoints accept the same filters: `person`, `years`, `months`,
`days`, `date_from`, `date_to`, `hour_from`, `hour_to`.

## Privacy

- Chats are kept in memory only, never on disk, and are removed after an hour without use.
- AI features send names and messages to the configured provider. `GET /api/ai/status`
  lists which ones, so the website can tell visitors before they use them.

## Settings

Put these in the project's `.env`. AI keys are the ones in `_env.example`.

| Name | Default | Meaning |
|---|---|---|
| `ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Websites that may call the API |
| `MAX_UPLOAD_MB` | `50` | Largest upload |
| `MAX_ACTIVE_CHATS` | `50` | Chats held at once |
| `GEMINI_BACKUP_MODEL` | `gemini-3.5-flash-lite` | Used when the main Gemini model is busy; leave empty to turn off |
| `CHAT_IDLE_MINUTES` | `60` | Removal after this long without use |

## Before putting it online

- Run **one** worker process: chats live in that process's memory.
- Add rate limiting in front of it. Anyone who can reach the API can use your AI keys.

## Large chats

Language detection checks up to 2,000 messages and topic discovery up to 5,000,
spread evenly across the chat. The responses include `languages_messages_checked`
and `topics_messages_checked`. All other figures use every message.
