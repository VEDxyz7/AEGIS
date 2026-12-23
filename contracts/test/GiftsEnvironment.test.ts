import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { watchLines } from '../scripts/gifts.ts';

describe('Gifts watcher environment', function () {
  it('passes only PATH and HOME, never the operator environment', () => {
    const original = childProcess.execFileSync;
    const old = process.env.AEGIS_ENVIRONMENT_TEST_KEY;
    let forwarded;
    try {
      process.env.AEGIS_ENVIRONMENT_TEST_KEY = 'test-only sentinel, not a key';
      childProcess.execFileSync = ((_command, _args, options) => {
        forwarded = options.env;
        return '{"standIn":true}\n';
      }) as typeof childProcess.execFileSync;
      syncBuiltinESMExports();
      assert.deepEqual(watchLines(), [{ standIn: true }]);
      assert.deepEqual(Object.keys(forwarded ?? {}).sort(), ['HOME', 'PATH']);
      assert.equal(forwarded.PATH === process.env.PATH, true);
      assert.equal(forwarded.HOME === process.env.HOME, true);
      assert.equal(Object.hasOwn(forwarded, 'AEGIS_ENVIRONMENT_TEST_KEY'), false);
    } finally {
      childProcess.execFileSync = original;
      syncBuiltinESMExports();
      if (old === undefined) delete process.env.AEGIS_ENVIRONMENT_TEST_KEY;
      else process.env.AEGIS_ENVIRONMENT_TEST_KEY = old;
    }
  });
});
