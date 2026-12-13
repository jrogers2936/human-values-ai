# Human Values AI Prototype 1.0

A phone-first Progressive Web App (PWA) with a server-side OpenAI Responses API connection.

## What this prototype does

- Provides a mobile-friendly chat interface.
- Sends up to 20 recent chat messages to the configured model through the server.
- Keeps the AI at Level 1 advisory-only authority.
- Stores conversation history and decision notes in the current browser's local storage.
- Allows exporting chat and decision records as JSON.
- Does not require a shared access code.

## Important source-material limitation

The approved 15 Ethical Learning Journal v1.0 tests, the separately approved December 13, 2026 lesson on Empathy, Informed Judgment, and Uncertainty, and the original Foundational Constitution and Defense and Accountability Module were not provided with the README. This prototype does **not** contain or claim to apply those materials. Its system instructions state this limitation to the model. Add and verify the exact approved source text before treating the app as an implementation of those materials. Do not treat generated responses as ethical validation.

## Important limitations

This is an early prototype, not an independently validated or production-hardened AI system. It cannot control equipment, contact authorities, execute protective actions, or provide a physical emergency stop. The workspace is publicly accessible, so add authentication, rate limiting, abuse monitoring, durable encrypted storage, backups, and formal privacy and security reviews before collecting sensitive or regulated information. Do not put sensitive, regulated, or confidential information into this prototype.

Chat messages are sent to the AI provider to generate answers. The app stores chat and decision records in browser local storage on that device. Clearing browser data can remove those records. Export records regularly if you need a backup.

## Requirements

- Node.js 20 or newer
- An OpenAI API key with API billing/access enabled

## Run on your computer

1. Copy `.env.example` to `.env`.
2. Set `OPENAI_API_KEY` to your API key.
3. Optionally change `OPENAI_MODEL` to a model available to your API account.
4. Start the server:

   ```bash
   npm start
   ```

5. Open `http://localhost:3000` in a browser.

The server loads `.env` when present. The API key stays on the server. Never put it in the `public` folder or share the `.env` file.

Run the focused server tests with `npm test`.

## Put it on your phone

For a first local-network test, run the server on a computer connected to the same Wi-Fi as your phone. Open the computer's local network address on the phone, for example `http://192.168.1.25:3000`. This is only suitable for a trusted private network and browser testing; service-worker installation and some PWA features require HTTPS or localhost.

For an installable phone app, deploy the server behind HTTPS on a hosting provider, configure the environment variables there, and open the HTTPS address on your phone.

- iPhone: open the HTTPS site in Safari, tap Share, then Add to Home Screen.
- Android: open the HTTPS site in Chrome and choose Install app / Add to Home screen.

Public access does not prevent OpenAI API usage charges or abuse. Add provider-side budget limits and application rate limiting before sharing broadly.

## Suggested next milestones

1. Import and verify the exact approved Constitution, Defense Module, Ethical Learning Journal tests, and lesson source documents.
2. Add proper sign-in and owner-only administration.
3. Move records to encrypted, backed-up database storage.
4. Add structured ethical evaluation reports and a test harness.
5. Run the approved ethical tests and document failures as well as passes.
6. Obtain independent security and safety evaluations before considering any authority beyond Level 1.

## API notes

The backend uses the OpenAI Responses API. Model availability depends on the API account; change `OPENAI_MODEL` if needed. The server never accepts a browser-supplied model name or API key.

## Render deployment

This project includes a `render.yaml` Blueprint for a Node web service.

1. Put this project in a **private** GitHub repository.
2. In Render, choose **New → Blueprint** and connect that repository.
3. When prompted, enter `OPENAI_API_KEY` as a secret environment variable. Do not commit it to GitHub or place it in browser code.
4. Deploy the service. Render provides an HTTPS `onrender.com` address.

The free web-service plan may spin down after inactivity, so the first visit after a quiet period can take longer. API usage is billed separately by OpenAI. Review the service and API billing before sharing the app.
