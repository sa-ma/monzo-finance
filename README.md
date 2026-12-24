# Monzo finance skill

A read-only, dependency-free Node.js CLI and agent skill for the personal [Monzo Developer API](https://docs.monzo.com/). It reads live accounts, balances, pots and transaction history. It does not write financial records or tokens to disk.

## Install

```sh
npx skills add sa-ma/monzo-finance --skill monzo-finance -g
```

Select the agent environments you use. Requires Node.js 22 or newer.

## Configure Monzo

1. Sign in to the [Monzo developer portal](https://developers.monzo.com/) and create an OAuth client with redirect URI `http://127.0.0.1:8765/callback`.
2. Set `MONZO_CLIENT_ID` and `MONZO_CLIENT_SECRET` in the agent's environment using your own secret manager or secure shell configuration. Never commit, share, or paste these credentials into an agent chat.
3. Ask the agent a Monzo question. The CLI prints a login URL while listening on the local loopback callback. Open it in your browser and approve the request in the Monzo app. The browser and CLI must share the same machine or have equivalent loopback connectivity.

The optional `MONZO_ACCESS_TOKEN` environment variable can supply a short-lived token for recent reads. Otherwise each CLI invocation obtains a token interactively and discards it when finished. No refresh token is stored. Older-than-90-day transaction queries always initiate fresh login to retrieve all requested pages immediately after approval.

## Direct usage

```sh
node skills/monzo-finance/scripts/cli.mjs --help
node skills/monzo-finance/scripts/cli.mjs accounts
node skills/monzo-finance/scripts/cli.mjs transactions --since 2025-12-24 --before 2026-12-25 --account acc_ID
```

The CLI outputs JSON and uses stderr for login prompts and errors. Financial API reads are restricted to GET endpoints; OAuth uses a token exchange. The agent receiving financial output may retain it according to its own conversation and tool logging policies.
