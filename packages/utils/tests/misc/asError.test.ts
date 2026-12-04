import { describe, expect, it } from 'vite-plus/test';

import { asError } from '#src/misc/asError';

describe('asError', () => {
    it('returns an Error as it is', () => {
        const error = new TypeError('bad');

        expect(asError(error)).toBe(error);
    });

    it('wraps a thrown string and keeps it as the cause', () => {
        expect(asError('boom')).toMatchObject({ message: 'boom', cause: 'boom' });
    });

    it('wraps a value that String() throws on', () => {
        const caught: unknown = Object.create(null);

        expect(asError(caught)).toMatchObject({ message: '[object Object]', cause: caught });
    });
});
