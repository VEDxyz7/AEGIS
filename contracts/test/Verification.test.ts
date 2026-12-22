import assert from 'node:assert/strict';
import { gasComparison } from '../scripts/verification.ts';

describe('Live verification metrics', () => {
  it('flags a gas separation and distinguishes overlap from a missing group', () => {
    assert.equal(gasComparison([110n, 112n], [95n, 100n]).separationGas, 10);
    assert.equal(gasComparison([110n, 112n], [95n, 100n]).status, 'separates');
    assert.equal(gasComparison([110n, 112n], [111n, 113n]).status, 'separates');
    assert.equal(gasComparison([110n, 112n], [112n, 113n]).status, 'overlaps');
    assert.equal(gasComparison([], [100n]).status, 'insufficient');
  });
});
