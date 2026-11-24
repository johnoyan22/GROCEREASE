import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const suffix = randomBytes(6).toString('hex'), cwd = fileURLToPath(new URL('..', import.meta.url));
const run = (file, action, args = {}) => new Promise((resolve, reject) => execFile(process.env.PHP_BINARY || 'C:/xampp/php/php.exe', [file, action, suffix, JSON.stringify(args)], { cwd, windowsHide: true, timeout: 60000 }, (error, stdout, stderr) => {
  if (error) return reject(new Error(stderr || stdout || error.message));
  try { resolve(JSON.parse(stdout)); } catch { reject(new Error('Unexpected isolated cost result: '+stdout)); }
}));
const worker = (action, args) => run('tests/mariadb-worker-incentives-smoke.php', action, args);
const cost = (action, args) => run('tests/mariadb-costs-smoke.php', action, args);
const correct = (value, version, key = randomUUID()) => cost('correct', { cost: value, version, key });
try {
  assert.equal((await worker('setup')).status, 200);
  assert.equal((await correct('20.00', 0)).status, 200);
  const race = await Promise.all([correct('23.00', 1), correct('24.00', 1)]);
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
  assert.deepEqual((await Promise.all([worker('assign', { index: 0 }), worker('assign', { index: 1 })])).map(r => r.status), [200, 200]);
  const key = randomUUID();
  const [finish, changed] = await Promise.all([worker('finish'), correct('25.00', 2, key)]);
  assert.equal(finish.status, 200); assert.equal(changed.status, 200); assert.equal((await correct('25.00', 2, key)).status, 200);
  const state = (await cost('inspect')).result; assert.equal(state.audit, 3); assert.equal(state.allocations.length, 1);
  const captured = state.allocations[0]; assert.equal(Number(captured.fulfilled_quantity), 1); assert.ok([2, 3].includes(Number(captured.fulfilled_cost_version)));
  assert.equal(Number(captured.fulfilled_cost_centavos), Number(captured.fulfilled_unit_cost_centavos)); assert.ok(captured.cost_captured_at); assert.ok(captured.fulfilled_cost_change_id);
  const before = (await cost('report')).result;
  assert.equal(before.metrics[1].value, 4500); assert.equal(before.metrics[3].value, Number(captured.fulfilled_cost_centavos)); assert.equal(before.metrics[4].value, 4500-Number(captured.fulfilled_cost_centavos));
  assert.equal((await correct('35.00', 3)).status, 200);
  assert.deepEqual((await cost('report')).result, before);
  assert.equal((await worker('process')).status, 200);
  assert.equal((await worker('inspect')).result.earnings, 2);
  console.log('PASS: disposable MariaDB migrations, stale-snapshot cost-version race, correction/handover locking, exact immutable cost/source snapshots, idempotent correction retry, unchanged historical profit and worker incentive recovery.');
} finally { await worker('cleanup'); console.log('Disposable cost schema removed.'); }
