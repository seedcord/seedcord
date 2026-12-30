import { expect, test } from 'vitest';
import { processError } from 'vitest/internal/browser';

import { ownGetters } from '#src/actors/ownGetters';

class Person {
    readonly #name: string;

    constructor(name: string) {
        this.#name = name;
        ownGetters(this, 'name');
    }

    public get name(): string {
        return this.#name;
    }
}

class Member extends Person {
    readonly #isHere = true;

    public get isHere(): boolean {
        return this.#isHere;
    }
}

// Vitest only builds the diff once a test has failed
function diffOf(compare: () => void): string | undefined {
    try {
        compare();
    } catch (error) {
        return processError(error).diff;
    }
    throw new Error('the comparison passed');
}

test('a failed toMatchObject() shows what the test expected', () => {
    const alice = new Member('alice');
    expect(alice).toMatchObject({ name: 'alice', isHere: true });

    const diff = diffOf(() => expect(alice).toMatchObject({ isHere: false }));
    expect(diff).toContain('-   "isHere": false');
    expect(diff).toContain('+   "name": "alice"');
});
