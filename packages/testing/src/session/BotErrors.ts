import { DiscordAPIError } from '@discordjs/rest';
import { paint, SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { stripAnsi } from '@seedcord/utils';
import { asError } from '@seedcord/utils/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';

import type { RefusedCall } from '#src/discord/Discord';

/** An error class, like `DatabaseError`. */
export type ErrorClass = abstract new (...args: never[]) => Error;

/**
 * Which error to look for. A number matches a Discord error code or a `SeedcordErrorCode`. A string or a
 * regular expression matches the message.
 */
export type ErrorMatcher = number | string | RegExp | ErrorClass;

export function isErrorMatcher(value: unknown): value is ErrorMatcher {
    // includes('') is true for every message
    if (value === '') return false;
    return ['number', 'string', 'function'].includes(typeof value) || value instanceof RegExp;
}

// a DiscordAPIError because expectError() can look for that class
function refusedCallError({ method, path, refusal }: RefusedCall, action: string | undefined): DiscordAPIError {
    const { code, status, summary } = refusal;
    const when = action === undefined ? '' : `After ${action}, `;
    const message = `${when}Discord answered ${method} ${path} with ${summary}`;
    return new DiscordAPIError({ code, message }, code, status, method, path, { body: undefined, files: undefined });
}

interface Entry {
    readonly error: Error;
    // Discord's refusal and the error that the bot threw for it are one failure
    thrown: Error | undefined;
    causes?(thrown: Error): boolean;
    // for an error that the bot can still fix
    isFixed?(): boolean;
}

export class BotErrors {
    private entries: Entry[] = [];
    // bots often send a GET to check whether something exists. its 404 only fails the test if the bot throws for it
    private readonly lookups: Entry[] = [];
    private added = 0;

    // don't use the length of `all` here because it also gets shorter when the bot fixes an old error
    public get count(): number {
        return this.added;
    }

    private add(entry: Entry): void {
        this.entries.push(entry);
        this.added += 1;
    }

    // `action` is what the test did before the call
    public addRefusal(call: RefusedCall, action?: string): void {
        const error = refusedCallError(call, action);
        // each interaction has its own callback path. seedcord sends an error card there after a late answer
        const isRepeat = call.path.endsWith('/callback') && this.entries.some((e) => e.error.message === error.message);
        if (isRepeat) return;
        const entry: Entry = { error, thrown: undefined, causes: (thrown) => codeOf(thrown) === call.refusal.code };
        if (call.method === 'GET' && call.refusal.status === HttpStatus.NotFound) this.lookups.push(entry);
        else this.add(entry);
    }

    // the fake couldn't answer a call. the bot gets this error's message as Discord's answer
    public addGap(error: Error): void {
        this.add({ error, thrown: undefined, causes: ({ message }) => message === error.message });
    }

    public addUntil(isFixed: () => boolean, error: Error): void {
        this.add({ error, thrown: error, isFixed });
    }

    private get current(): readonly Entry[] {
        return this.entries.filter((entry) => entry.isFixed?.() !== true);
    }

    public addThrown(error: Error): void {
        // seedcord can report one error on two events
        if (this.entries.some(({ thrown }) => thrown === error)) return;
        // a handler can throw its own error with Discord's error as the cause
        const isCause = (entry: Entry): boolean => chainOf(error).some((one) => entry.causes?.(one));
        const failed = this.entries.find((entry) => !entry.thrown && isCause(entry));
        if (failed) failed.thrown = error;
        // search from the end because the bot may have handled the earlier 404s
        else this.add({ error: this.lookups.findLast(isCause)?.error ?? error, thrown: error });
    }

    public get all(): readonly Error[] {
        return this.current.map(botErrorOf);
    }

    // removes the error so that it doesn't fail the test
    public expect(matcher: ErrorMatcher): Error {
        const found = this.current.find(({ error, thrown }) =>
            [error, thrown].some((one) => chainOf(one).some((inner) => matches(inner, matcher)))
        );
        if (!found) {
            const seen = this.current.map(({ error }) => describe(error));
            throw new SeedcordError(SeedcordErrorCode.TestingExpectedErrorMissing, [describeMatcher(matcher), seen]);
        }
        this.entries = this.entries.filter((entry) => entry !== found);
        return botErrorOf(found);
    }

    public throwUnexpected(): void {
        const { current } = this;
        const [first] = current;
        if (!first) return;
        const lines = current.map(({ error }) => describe(error));
        throw new SeedcordError(SeedcordErrorCode.TestingUnexpectedErrors, [lines], {
            cause: botErrorOf(first)
        });
    }
}

function botErrorOf({ error, thrown }: Entry): Error {
    return thrown ?? error;
}

function* chainOf(error: unknown): Generator<Error, undefined> {
    const seen = new Set<unknown>();
    for (let next = error; Error.isError(next) && !seen.has(next); next = next.cause) {
        seen.add(next);
        yield next;
    }
}

function codeOf(error: Error): unknown {
    return 'code' in error ? error.code : undefined;
}

function matches(error: Error, matcher: ErrorMatcher): boolean {
    if (typeof matcher === 'number') return codeOf(error) === matcher;
    // seedcord's messages have colors in a terminal and none in CI
    const message = stripAnsi(error.message);
    if (typeof matcher === 'string') return message.includes(matcher);
    // a copy because test() on a regex with the g flag starts where its last match ended
    if (matcher instanceof RegExp) return new RegExp(matcher).test(message);
    // each test loads the bot again, and a class that the test file imported is another copy
    return error instanceof matcher || classNames(error).includes(matcher.name);
}

function classNames(error: Error): string[] {
    const names: string[] = [];
    let prototype: unknown = Object.getPrototypeOf(error);
    while (typeof prototype === 'object' && prototype !== null && prototype !== Error.prototype) {
        names.push(prototype.constructor.name);
        prototype = Object.getPrototypeOf(prototype);
    }
    return names;
}

function describe(error: Error): string {
    return `${paint.bold(error.name)}: ${messageOf(error)}`;
}

// the message of a discord.js builder's error is only "Received one or more errors". its `errors` are pairs of a field
// and an error
function messageOf(error: Error): string {
    const grouped: unknown[] = 'errors' in error && Array.isArray(error.errors) ? error.errors : [];
    const lines = grouped.map((entry) =>
        Array.isArray(entry) ? `${String(entry[0])}: ${messageOf(asError(entry[1]))}` : messageOf(asError(entry))
    );
    const causes = chainOf(error.cause).map(({ name, message }) => `caused by ${name}: ${message}`);
    return [error.message, ...lines, ...causes].join('\n  ');
}

function describeMatcher(matcher: ErrorMatcher): string {
    if (typeof matcher === 'number') return `an error with the code ${paint.bold(String(matcher))}`;
    if (typeof matcher === 'function') return `a ${paint.bold(matcher.name)}`;
    return `an error with ${paint.bold(String(matcher))} in its message`;
}
