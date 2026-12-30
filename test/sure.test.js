import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSure } from '../src/hum.js';

test('isSure needs a close tune that is clearly ahead of the next one', () => {
    assert.ok(isSure([{ cost: 0.7 }, { cost: 1.1 }]));
    assert.ok(!isSure([{ cost: 1.08 }, { cost: 1.1 }]));
    assert.ok(!isSure([{ cost: 1.6 }, { cost: 2.2 }]));
    assert.ok(!isSure([]));
});
