import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

export const API = 'https://api.monzo.com';
const redirect = 'http://127.0.0.1:8765/callback';

export class MonzoError extends Error {
  constructor(status) {
    super(`Monzo returned HTTP ${status}`);
    this.status = status;
  }
}

export async function readMonzo(token, path, query = {}, request = fetch) {
  if (!/^\/(accounts|balance|pots|transactions(?:\/tx_[A-Za-z0-9]+)?)$/.test(path)) {
    throw new Error('Unsupported read endpoint');
  }
  const url = new URL(path, API);
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined) url.searchParams.set(name, String(value));
  }
  const response = await request(url, {
    method: 'GET', redirect: 'error', cache: 'no-store',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new MonzoError(response.status);
  return response.json();
}

export async function authenticate() {
  const clientId = process.env.MONZO_CLIENT_ID;
  const clientSecret = process.env.MONZO_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error('Set MONZO_CLIENT_ID and MONZO_CLIENT_SECRET in your environment first. See README.');
  }
  const state = randomBytes(32).toString('hex');
  const authorization = new URL('https://auth.monzo.com/');
  authorization.search = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'code', state });

  const code = await new Promise((resolve, reject) => {
    let timer;
    const server = createServer((req, res) => {
      const url = new URL(req.url, redirect);
      if (req.method !== 'GET' || url.pathname !== '/callback') {
        res.writeHead(404).end();
        return;
      }
      const returned = Buffer.from(url.searchParams.get('state') ?? '');
      const expected = Buffer.from(state);
      if (returned.length !== expected.length || !timingSafeEqual(returned, expected)) {
        res.writeHead(400).end('Invalid OAuth state.');
        return;
      }
      const result = url.searchParams.get('code');
      res.writeHead(result ? 200 : 400, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
      res.end(
        result ? 'Return to your agent and approve access in the Monzo app.' : 'Monzo authorization was cancelled.',
        () => finish(result ? null : new Error('Monzo authorization cancelled'), result),
      );
    });
    function finish(error, result) {
      clearTimeout(timer);
      server.close();
      server.closeAllConnections();
      if (error) reject(error); else resolve(result);
    }
    server.once('error', error => finish(error));
    server.listen(8765, '127.0.0.1', () => {
      console.error(`Open this URL and approve access in the Monzo app:\n${authorization}`);
      timer = setTimeout(() => finish(new Error('Monzo login timed out')), 5 * 60_000);
    });
  });

  const response = await fetch(`${API}/oauth2/token`, {
    method: 'POST', redirect: 'error', cache: 'no-store',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, client_secret: clientSecret, redirect_uri: redirect, code }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new MonzoError(response.status);
  const { access_token: token } = await response.json();
  if (!token) throw new Error('Monzo did not provide an access token');
  console.error('Waiting for approval in the Monzo app…');
  const deadline = Date.now() + 5 * 60_000;
  while (Date.now() < deadline) {
    try {
      await readMonzo(token, '/accounts');
      return token;
    } catch (error) {
      if (error.status !== 403) throw error;
      await delay(3000);
    }
  }
  throw new Error('Monzo app approval timed out');
}
