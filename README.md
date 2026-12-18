# BlueChip

BlueChip is a standalone stock-tracker demo. Its displayed prices are illustrative sample data, not live quotes. Portfolio, watchlist, and alert data are stored in the user's browser.

The AI Assistant is an educational research aid. It does not provide personalized buy, sell, or hold recommendations, access live data, or place trades.

## Claude assistant backend

GitHub Pages serves the static site only. To enable the assistant, deploy `server.mjs` as a separate Node.js 20+ service. It has no third-party package dependencies.

Configure these environment variables in the backend host's secret/settings panel:

- `ANTHROPIC_API_KEY`: an Anthropic API key. Keep it on the server; never put it in `index.html`, a browser setting, or a committed file.
- `ANTHROPIC_MODEL`: a Claude model ID enabled for your Anthropic API account.
- `BLUECHIP_ALLOWED_ORIGINS`: comma-separated, exact website origins, with no trailing slash. For GitHub Pages this is `https://charliesanders1128-cmd.github.io`. For local development, add `http://localhost:4173`.
- `PORT`: optional; defaults to `8787`.

Start the backend with `node server.mjs`. In BlueChip, open **AI Assistant**, enter the backend's HTTPS URL ending in `/api/assistant`, and save it. The URL is stored only in that browser. The backend exposes `/health` for service checks.

The server checks browser origins and applies a basic in-memory limit of 20 requests per IP address per 10 minutes. CORS is not authentication, and this limit is not sufficient protection for a high-traffic public service. Configure provider spending limits and hosting-level abuse controls; add user authentication before making the endpoint broadly public. Chat content is sent to the configured backend and Anthropic and is not saved by this app. A Claude chat subscription/connection does not replace an Anthropic API key.

## GitHub Pages

Enable Pages in the repository settings and select the `main` branch and `/(root)` folder. The Claude backend must still be deployed separately.
