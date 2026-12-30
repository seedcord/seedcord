import { styleText } from 'node:util';

import { HttpStatus } from '@seedcord/utils/internal/http';
import { describe, expect, test } from 'vitest';

import { Refusal } from '#src/discord/Refusal';
import { BotErrors } from '#src/session/BotErrors';

const failed = (): Error => new Error('The database is down');

test('the same failure twice needs two expected errors', () => {
    const errors = new BotErrors();
    errors.addThrown(failed());
    errors.addThrown(failed());

    errors.expect('database');
    expect(() => errors.throwUnexpected()).toThrow('database');
    errors.expect('database');
    expect(errors.all).toEqual([]);
});

test('expect() finds two errors with the same g-flag regex', () => {
    const errors = new BotErrors();
    errors.addGap(failed());
    errors.addGap(failed());

    const matcher = /database/g;
    errors.expect(matcher);
    errors.expect(matcher);
    expect(errors.all).toEqual([]);
});

test('expect() finds an error by its text when the message has colors', () => {
    const errors = new BotErrors();
    const painted = new Error(`The bot doesn't have a handler for ${styleText('blue', 'vote')}.`);
    for (const matcher of ['handler for vote.', /handler for vote\.$/]) {
        errors.addThrown(painted);
        expect(errors.expect(matcher)).toBe(painted);
    }
});

test('an error that the bot reports twice counts once', () => {
    const errors = new BotErrors();
    const error = failed();
    errors.addThrown(error);
    errors.addThrown(error);
    expect(errors.all).toEqual([error]);
});

test("a call that the fake can't answer counts once when the bot throws for it", () => {
    const errors = new BotErrors();
    const thrown = failed();
    errors.addGap(failed());
    errors.addThrown(thrown);
    expect(errors.all).toEqual([thrown]);
});

describe('a refused call counts once', () => {
    const refusal = new Refusal(HttpStatus.Forbidden, 50_013, 'Missing Permissions');
    const answer = Object.assign(new Error('Missing Permissions'), { code: 50_013 });

    test.for([
        ['throws for it', answer],
        ['throws its own error with that one as the cause', new Error('Could not ban', { cause: answer })]
    ] as const)('when the bot %s', ([, thrown]) => {
        const errors = new BotErrors();
        errors.addRefusal({ method: 'POST', path: '/channels/1/messages', refusal });
        errors.addThrown(thrown);
        expect(errors.all).toEqual([thrown]);
    });
});

test('a late answer counts once when the bot tries again', () => {
    const errors = new BotErrors();
    const refusal = Refusal.unknown('interaction');
    const answer = { method: 'POST', path: '/interactions/1/token/callback', refusal } as const;
    errors.addRefusal(answer);
    errors.addRefusal(answer);
    errors.addRefusal({ ...answer, path: '/interactions/2/token/callback' });
    expect(errors.all).toHaveLength(2);
});

test('the cause of an error is in the report, and a test can expect it', () => {
    const errors = new BotErrors();
    errors.addThrown(new Error('A fault occurred', { cause: failed() }));
    expect(() => errors.throwUnexpected()).toThrow('The database is down');
    errors.expect('database');
    expect(errors.all).toEqual([]);
});

test('reports an error when its cause is the same error', () => {
    const errors = new BotErrors();
    const looped = new Error('A loop');
    looped.cause = looped;
    errors.addThrown(looped);
    expect(() => errors.expect('something else')).toThrow('A loop');
    expect(() => errors.throwUnexpected()).toThrow('A loop');
});
