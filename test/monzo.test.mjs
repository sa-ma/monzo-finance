import test from 'node:test';
import assert from 'node:assert/strict';
import { MonzoError, readMonzo } from '../skills/monzo-finance/scripts/auth.mjs';
import { withAuthorization, requiresFreshAuth, listTransactions, dateBoundary } from '../skills/monzo-finance/scripts/monzo.mjs';

test('historical reads require fresh approval even with an existing token', async () => {
  const now = Date.parse('2026-12-24T00:00:00Z');
  assert.equal(requiresFreshAuth('2026-09-25T00:00:00Z', now), false);
  assert.equal(requiresFreshAuth('2026-09-24T00:00:00Z', now), true);
  let approvals = 0;
  const result = await withAuthorization(async token => token, { historical: true, token: 'old', login: async () => `fresh-${++approvals}` });
  assert.equal(result, 'fresh-1');
});

test('expired access retries once using fresh approval', async () => {
  const tokens = [];
  const result = await withAuthorization(async token => {
    tokens.push(token);
    if (token === 'expired') throw new MonzoError(403);
    return 'success';
  }, { token: 'expired', login: async () => 'fresh' });
  assert.equal(result, 'success');
  assert.deepEqual(tokens, ['expired', 'fresh']);
});

test('transaction pagination retains all unique entries and applies the requested range', async () => {
  const date = '2026-01-01T00:00:00Z';
  const page = Array.from({ length: 100 }, (_, i) => ({ id: `tx_${i}`, created: date }));
  const cursors = [];
  const rows = await listTransactions('token', 'acc_test', date, '2027-01-01T00:00:00Z', async (_, path, query) => {
    assert.equal(path, '/transactions');
    cursors.push(query.since);
    return { transactions: cursors.length === 1 ? page : [page[99], { id: 'tx_100', created: date }] };
  });
  assert.equal(rows.length, 101);
  assert.deepEqual(cursors, [date, 'tx_99']);
});

test('read client permits only listed GET routes and does not follow redirects', async () => {
  await assert.rejects(readMonzo('secret', '/pots/pot_123/deposit'), /Unsupported/);
  const result = await readMonzo('secret', '/balance', { account_id: 'acc_test' }, async (url, options) => {
    assert.equal(url.host, 'api.monzo.com');
    assert.equal(url.searchParams.get('account_id'), 'acc_test');
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    return new Response('{"balance":123}', { status: 200 });
  });
  assert.deepEqual(result, { balance: 123 });
  assert.throws(() => dateBoundary('2026-02-30'), /Invalid date/);
});
