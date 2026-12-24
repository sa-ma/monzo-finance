import { authenticate, readMonzo, MonzoError } from './auth.mjs';

export function requiresFreshAuth(since, now = Date.now()) {
  return Date.parse(since) < now - 90 * 24 * 60 * 60 * 1000;
}

export async function withAuthorization(operation, { historical = false, login = authenticate, token = process.env.MONZO_ACCESS_TOKEN } = {}) {
  let active = historical || !token ? await login() : token;
  try {
    return await operation(active);
  } catch (error) {
    if (!(error instanceof MonzoError) || ![401, 403].includes(error.status)) throw error;
    console.error('Monzo access needs fresh approval; restarting the requested read.');
    active = await login();
    return operation(active);
  }
}

export function dateBoundary(value) {
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)) {
    throw new Error('Use YYYY-MM-DD (UTC) or an RFC3339 timestamp with timezone');
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || (value.length === 10 && date.toISOString().slice(0, 10) !== value)) {
    throw new Error('Invalid date');
  }
  return date.toISOString();
}

export async function listTransactions(token, account, since, before, read = readMonzo) {
  const transactions = [];
  const seen = new Set();
  const cursors = new Set([since]);
  let cursor = since;
  while (true) {
    const page = await read(token, '/transactions', { account_id: account, since: cursor, before, limit: 100, 'expand[]': 'merchant' });
    if (!Array.isArray(page.transactions) || page.transactions.some(tx => !tx.id || !Number.isFinite(Date.parse(tx.created)))) {
      throw new Error('Unexpected transaction response');
    }
    for (const transaction of page.transactions) {
      if (!seen.has(transaction.id) && Date.parse(transaction.created) >= Date.parse(since) && Date.parse(transaction.created) < Date.parse(before)) {
        seen.add(transaction.id);
        transactions.push(transaction);
      }
    }
    if (page.transactions.length < 100) return transactions;
    const next = page.transactions.at(-1).id;
    if (cursors.has(next)) throw new Error('Transaction pagination stalled; results are incomplete');
    cursors.add(next);
    cursor = next;
  }
}

export async function accountId(token, requested, read = readMonzo) {
  if (requested) return requested;
  const { accounts } = await read(token, '/accounts');
  const eligible = accounts.filter(account => !account.closed);
  if (eligible.length !== 1) throw new Error('Multiple or no active accounts. Run accounts and supply --account with the desired ID.');
  return eligible[0].id;
}
