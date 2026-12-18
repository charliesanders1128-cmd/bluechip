# BlueChip

BlueChip is a standalone stock-tracker demo. Its displayed prices are illustrative sample data, not live quotes. Portfolio, watchlist, and alert data are stored in the user's browser.

The AI Assistant is an educational research aid. It does not provide personalized buy, sell, or hold recommendations, access live data, or place trades.

## OpenAI assistant backend

GitHub Pages serves the static site only. To enable the assistant, deploy `server.mjs` as a separate Node.js 20+ service. It has no third-party package dependencies.

Configure these environment variables in the backend host's secret/settings panel:

- `OPENAI_API_KEY`: an OpenAI API key. Keep it on the server; never put it in `index.html`, a browser setting, or a committed file.
- `BLUECHIP_ALLOWED_ORIGINS`: comma-separated, exact website origins, with no trailing slash. For GitHub Pages this is `https://charliesanders1128-cmd.github.io`. For local development, add `http://localhost:4173`.
- `PORT`: optional; defaults to `8787`.
- `OPENAI_MODEL`: optional; defaults to `gpt-4.1-mini`.

Start the backend with `node server.mjs`. In BlueChip, open **AI Assistant**, enter the backend's HTTPS URL ending in `/api/assistant`, and save it. The URL is stored only in that browser. The backend exposes `/health` for service checks.

The server checks browser origins and applies a basic in-memory limit of 20 requests per IP address per 10 minutes. CORS is not authentication, and this limit is not sufficient protection for a high-traffic public service. Configure provider spending limits and hosting-level abuse controls; add user authentication before making the endpoint broadly public. Chat content is sent to the configured backend and OpenAI and is not saved by this app.

## GitHub Pages

Enable Pages in the repository settings and select the `main` branch and `/(root)` folder. The OpenAI backend must still be deployed separately.
