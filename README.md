# Max — an AI that thinks it through

Max is an AI that works like Claude: he thinks before he answers, is honest about what he does not know, and finishes the job. Pick how hard he thinks with the buttons on the welcome screen or by tapping the
mode name in the message box: **Haiku** (fastest), **Sonnet** (balanced), **Opus** (stronger), **Ultra** (smartest chat, slowest)
**Code** (writes code, and edits the connected website) and **Codex** (the same, with the best model). Ask for a style in plain words: "teach
me", "quiz me" or "hints only".

### Which provider runs which mode

By default **AI/ML API** (or **Mistral** when AI/ML API has no credit or isn't connected, then OpenRouter)
answers Haiku, Sonnet, Opus and Codex, and **Groq** answers Ultra and Code.
Whatever else is connected, and finally the free AI, follows as a backup if the first choice is busy
or out of credit. A provider that isn't connected is simply skipped. Keys are saved in Vercel as
`AIMLAPI_KEY`, `MISTRAL_API_KEY`, `OPENROUTER_API_KEY` and `GROQ_API_KEY`. The preferences live in `prefer` in `api/chat.js`.

## Features

- **Web**: Max opens links you paste and can search the web (DuckDuckGo, with Wikipedia as a backup)
  through `api/web.js`. Only public addresses; private and local ones are refused.
- **Memory**: when you share something lasting (your name, goals, what you find hard) Max keeps a
  short note. See and delete them in settings → Max's memory. Synced to your Deluxe account when signed in.
- **Checks his work**: code he writes is run in a hidden sandbox first, and errors are fixed before you see it.
- **Photos**: sent to models that can see pictures; otherwise the text read from them is used.

- Chat layout with a sidebar of past lessons, new lesson, copy and try-again buttons.
- **Attach files** with the paperclip, drag and drop, or paste: PDF, Word (.docx), text, Markdown, CSV,
  code files, and pictures of text (read with OCR).
- **Voice chat**: tap the waveform button to talk with Max out loud. Uses the browser's own speech
  recognition and voice, so it needs Safari on iPhone, or Chrome on a computer or Android.
- **Sign in with Deluxe Main** to keep lessons and settings in your Deluxe account on every device.

## How it works

Max's brain is a small server on Vercel: `api/chat.js`. It sends the conversation to an AI and
streams the answer back. Nothing to download; works on any phone or computer.

### Default: free AI, no setup

With nothing configured, Max asks [Pollinations](https://pollinations.ai), a free public AI service.
No key, no card. It is run by someone else, so it can be slow or busy at times, and the messages
(and attached file text) are sent to it. Don't share private things with Max.

### Stronger brains: Max's built-in router

Max's server is a small AI router, like OmniRoute but built in, so there is no extra server to run.
Open **settings → Max's brain** and connect any of these; Max tries them first, strongest model first,
and falls back to the next (and finally the free AI) when one is busy or out of free use:

- **Google Gemini**, **OpenRouter**, **Groq**, **Mistral**: paste a free key (each row links to where to get it).
- **GitHub Models**: uses the GitHub account connected under Connect a website.
- **Your own router**: an OmniRoute or other OpenAI-compatible server with a public https address.

Max also sizes the model to the job, like Haiku / Sonnet / Opus: small fast models answer voice and
short chat, mid models teach and quiz, and the biggest models answer code and website edits, with
reasoning models (gpt-oss) told to think harder for those. Groq's free limits are per model, so on
Groq he keeps up to five models in line and moves down the list when one is busy.

Each row has a **Test** button. Max picks the strongest model each provider offers; a model name can
be typed to override. Keys are kept in that browser only.

**For everyone, set up once (recommended):** the owner adds a key in Vercel → learning-ai → Settings →
Environment Variables, then Redeploy. Name it `ANTHROPIC_API_KEY` (Claude; when set, Claude answers first in every mode: Haiku 5.5 for Haiku, Sonnet 5.5 for Sonnet, Opus 5.5 for Opus, Fable 5.2 for Ultra, Code and Codex), `AIMLAPI_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`,
`GROQ_API_KEY` or `MISTRAL_API_KEY`. Max then uses that provider for everybody, with no setup on their
side. Optional `AIMLAPI_MODEL` (and so on) picks one model. Everybody's questions are paid by that key,
so set a spending limit on the provider's account.

To set one provider for everyone who uses this copy of Max, use Vercel's Environment Variables:
`MAX_AI_URL` (address ending in `/v1`), `MAX_AI_KEY`, and `MAX_MODEL` (one or more, comma-separated).

### Optional: Cloudflare Workers AI (free, more reliable)

Add `CF_ACCOUNT_ID` and `CF_API_TOKEN` (a token from the Workers AI template) in Vercel's
Environment Variables and redeploy. Max then uses Llama 3.3 70B on Cloudflare's free daily allowance.

### Optional: Claude through Vercel AI Gateway

Set `MAX_BRAIN=gateway` in Vercel. Max then uses Claude Haiku 5.5. Vercel needs a credit card on
the team to unlock its free AI credit.

## Code projects

In **Code** and **Codex** (with no website connected, or with it paused) Max works on a **project**:
a set of files kept with the lesson. He writes and edits files, looks around with READ and SEARCH,
runs the page in a sandbox, fixes errors he finds, and only then saves the change into the project.

- The bar above the message box shows the project. **Files** lists, renames, downloads and deletes
  files; **▶ Run** runs `index.html` with its CSS and JavaScript files.
- **Save to Deluxe Drive** saves a copy in your Drive under *Max Tutor › project name (date)*. Each save
  is a new folder, because Max may add files to the Drive but never change or delete what's there.
- **Open from Drive** opens a Drive folder's text and code files as the project.
- Deluxe Main lets Max open Drive files and add new ones (`worker/apps.js`), and Deluxe Drive's server
  allows it (`worker/hub.js` in deluxe-drive).

## Max artifacts

A finished page Max makes can be saved with **Save artifact** (on an HTML code block, or on the project bar for the project's main page, with its CSS and JavaScript put inside it).
It goes into Deluxe Drive as a `.maxart` file in a folder called **maxarts**. Only Deluxe Drive can open it: Drive shows it as a live page in a sandbox,
while Max (and every other Deluxe app) can add `.maxart` files but is refused when it tries to read one, and they can't be shared by link.

## Max API

Other apps and code can use Max with a **Max API key**, in the same format as OpenAI's chat API.

- **Switch it on (owner, once):** in Vercel → learning-ai → Settings → Environment Variables, add
  `MAX_KEY_SECRET` with any long random text (40+ characters), then Redeploy. Keep it secret.
- **Get a key:** in Max, sign in with Deluxe Main, open settings → **Max API keys** → **Create a key**.
- **Use it:** `POST /api/v1/chat/completions` with `Authorization: Bearer max_…`. Models: `max-haiku`,
  `max-sonnet`, `max-opus`, `max-ultra`, `max-code`, `max-codex` (list at `GET /api/v1/models`).
  `"stream": true` streams the answer. With OpenAI libraries, set the base URL to
  `https://learning-ai-lilac.vercel.app/api/v1` and the API key to your Max key.
- Keys are signed, not stored. A single key can't be cancelled; changing `MAX_KEY_SECRET` cancels all of them.
  Every API call uses the same AI providers (and free limits) as the app.

## Files

```
index.html     the home page: a one-page site about Max. Its Open Max buttons lead to the app
app/index.html Max himself, served at /app/
api/chat.js    the server function: Max's brain (a small AI router)
api/github.js  the server function behind Connect GitHub
vercel.json    sends the old /about address to the home page
```

## Deploy on Vercel

Import the repo with no build settings. The cloud brain signs in to AI Gateway with the project's
own OIDC token, and usage comes out of the Vercel team's AI Gateway credit (Vercel gives free
monthly credit; see the AI Gateway tab). Optional variables: `AI_GATEWAY_API_KEY` (use a key instead),
`MAX_MODEL` (another AI Gateway model id).
