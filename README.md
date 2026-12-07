# Contract Review

A simple web app for asking questions about a PDF contract. The contract is shown on the left and a chat is on the right, so you can read and ask at the same time.

## Key features

- **Upload a PDF contract** by dragging it in or browsing for it, then read it in the left panel.
- **Side-by-side layout** with a contract preview and a chat panel. Each side scrolls on its own.
- **Ask questions in chat.** Your message and the uploaded contract are sent to an n8n webhook, which returns an answer.
- **Answers with evidence.** Each reply shows the answer, the supporting contract clauses (citations) and a short explanation of the reasoning.
- **Quick-question chips** such as "Summarize this contract" and "Flag risky clauses".
- Plain HTML, CSS and JavaScript. There are no frameworks and no build tools.

## Run it locally

1. Download or clone this repository:
   ```bash
   git clone https://github.com/lotteringtamara/contract-review-app.git
   ```
2. Open the folder and double-click `index.html` to open it in your browser.
3. Upload a PDF, type a question and click **Send**.

If you want a local server instead, run this in the project folder and visit http://localhost:8000:

```bash
python3 -m http.server 8000
```

## Supabase setup

Feedback and saved chats are stored in Supabase (tables `feedback` and `chat_messages`).

1. Copy `config.example.js` to `config.js`.
2. Fill in your project's URL and **publishable (anon) key**, plus the two n8n webhook URLs. Never put a service-role key in frontend code.
3. `config.js` is git-ignored, so your keys stay out of the repository. The app is opened as a plain file, so it reads `config.js` (not a `.env` file).

Row-level security allows the public to insert feedback (no reads), and to insert and read chat messages. Nothing can be updated or deleted from the app.

Saved chats appear under **Chat history** in the chat panel, and the earlier conversation for a contract reloads when you upload a contract with the same file name.

## Webhook setup

The webhook address is set at the top of `app.js` (`WEBHOOK_URL`). Chat answers only work when:

- The n8n workflow is active, or listening for a test event if you use the `webhook-test` URL.
- The webhook allows requests from your browser (CORS).
- It returns JSON in this shape: `{ "response": "...", "citation": ["..."], "reasoning": "..." }`

## Files

- `index.html`: page structure
- `styles.css`: navy and orange styling
- `app.js`: upload, preview and chat logic
