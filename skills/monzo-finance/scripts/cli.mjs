#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readMonzo } from './auth.mjs';
import { accountId, dateBoundary, listTransactions, requiresFreshAuth, withAuthorization } from './monzo.mjs';

const help = `monzo commands (Node.js 22+)
  accounts
  balance [--account acc_ID]
  pots [--account acc_ID]
  transactions --since YYYY-MM-DD [--before YYYY-MM-DD] [--account acc_ID]
  transaction --id tx_ID

Date ranges are UTC, inclusive start and exclusive end. Output is JSON.
Credentials are read from MONZO_CLIENT_ID and MONZO_CLIENT_SECRET.
MONZO_ACCESS_TOKEN is optional for recent reads. Historical reads trigger fresh approval.`;

async function main() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    account: { type: 'string' }, since: { type: 'string' }, before: { type: 'string' }, id: { type: 'string' }, help: { type: 'boolean' },
  } });
  const [command] = positionals;
  if (values.help || !command) { console.log(help); return; }
  if (positionals.length !== 1 || !['accounts', 'balance', 'pots', 'transactions', 'transaction'].includes(command)) throw new Error('Unknown command; use --help');
  if (values.account && !/^acc_[A-Za-z0-9]+$/.test(values.account)) throw new Error('Invalid account ID');
  if (command === 'transaction' && !/^tx_[A-Za-z0-9]+$/.test(values.id ?? '')) throw new Error('Supply --id tx_ID');
  const now = new Date().toISOString();
  const since = command === 'transactions' ? dateBoundary(values.since ?? '') : undefined;
  const before = command === 'transactions' ? (values.before ? dateBoundary(values.before) : now) : undefined;
  if (since && since >= before) throw new Error('--since must precede --before');
  const result = await withAuthorization(async token => {
    if (command === 'accounts') return readMonzo(token, '/accounts');
    if (command === 'transaction') return readMonzo(token, `/transactions/${values.id}`, { 'expand[]': 'merchant' });
    const account = await accountId(token, values.account);
    if (command === 'balance') return readMonzo(token, '/balance', { account_id: account });
    if (command === 'pots') return readMonzo(token, '/pots', { current_account_id: account });
    return { account_id: account, since, before, transactions: await listTransactions(token, account, since, before) };
  }, { historical: since !== undefined && requiresFreshAuth(since) });
  console.log(JSON.stringify(result));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
