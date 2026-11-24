import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const suffix = randomBytes(6).toString('hex'), cwd = fileURLToPath(new URL('..', import.meta.url));
const run = (action, args = {}) => new Promise((resolve, reject) => execFile(process.env.PHP_BINARY || 'C:/xampp/php/php.exe', ['tests/mariadb-worker-incentives-smoke.php', action, suffix, JSON.stringify(args)], { cwd, windowsHide: true, timeout: 60000 }, (error, stdout, stderr) => {
  if (error) return reject(new Error(stderr || stdout || error.message));
  try { resolve(JSON.parse(stdout)); } catch { reject(new Error('Unexpected isolated worker result: '+stdout)); }
}));
const statuses = results => results.map(r => r.status).sort();
try {
  assert.equal((await run('setup')).status, 200);
  assert.deepEqual(statuses(await Promise.all([run('assign', { index: 0 }), run('assign', { index: 1 })])), [200, 200]);
  let state = (await run('inspect')).result;
  assert.equal(state.commitments, 1); assert.equal(state.not_included, 1); assert.equal(state.earnings, 0);
  assert.equal((await run('finish')).status, 200);
  state = (await run('inspect')).result; assert.equal(state.pending, 1); assert.equal(state.earnings, 0);
  assert.deepEqual(statuses(await Promise.all([run('process'), run('process')])), [200, 200]);
  state = (await run('inspect')).result; assert.equal(state.pending, 0); assert.equal(state.earnings, 2); assert.equal(state.credits, 1000); assert.equal(state.amount, 1001); assert.equal(state.awards, 1);
  const key = randomUUID();
  const repeated = await Promise.all([run('payment', { key }), run('payment', { key })]);
  assert.deepEqual(statuses(repeated), [200, 200]); assert.deepEqual(repeated[0].result, repeated[1].result);
  assert.equal((await run('payment', { key: randomUUID() })).status, 409);
  state = (await run('inspect')).result; assert.equal(state.payments, 1); assert.equal(state.disbursed, 1001); assert.equal(state.reserved, 0); assert.equal(state.available+state.reserved+state.disbursed, 10000); assert.equal(state.test_budgets, 0);
  console.log('PASS: disposable MariaDB real assignment/reviews/cash/PIN/handover; stale-snapshot capacity race; durable interrupted award; simultaneous exactly-once processing/payment; double-payment prevention; conserved balances and mode isolation.');
} finally { await run('cleanup'); console.log('Disposable worker schema removed.'); }
