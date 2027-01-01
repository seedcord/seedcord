import { expect, test } from 'vitest';

import shout, { mark } from './fixtures/shout.mjs';

// npm packages have files like shout.mjs to give their CommonJS code named exports
test('a CommonJS package can export a function', () => {
    expect(shout('hi') + mark).toBe('HI!');
});
