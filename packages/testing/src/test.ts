import { test as base, vi } from 'vitest';

import { TestDiscord } from '#src/actors/TestDiscord';
import { Views } from '#src/actors/Views';
import { botProject } from '#src/session/BotProject';
import { HostSlot } from '#src/session/HostSlot';
import { jump } from '#src/session/jump';
import { connectNetwork } from '#src/session/network';
import { openSession } from '#src/session/openSession';
import { TestClock } from '#src/session/TestClock';
import { setupProblem } from '#src/setupProblem';

import type { TestGuild } from '#src/actors/TestGuild';
import type { TestCore } from '#src/session/TestCore';

// keep this below 1. otherwise Vitest's own timeout would end the test, and its error wouldn't show the stuck action
const BUSY_SHARE = 0.8;
// keep this below BUSY_SHARE. a jump that's too long would otherwise get the error for a stuck handler
const JUMP_SHARE = 0.7;

/**
 * Vitest's `test` with your bot in it. Each test gets a new bot and a new Discord.
 *
 * @example
 * ```ts
 * import { test } from '@seedcord/testing';
 * import { expect } from 'vitest';
 *
 * test('bans a member', async ({ guild }) => {
 *     guild.bot.grant('BanMembers');
 *     const mod = guild.member('mod', { permissions: ['BanMembers'] });
 *     const spammer = guild.member('spammer');
 *
 *     await mod.slash('ban', { target: spammer });
 *
 *     expect(spammer.inServer).toBe(false);
 * });
 * ```
 */
export const test = base
    .extend('discord', async ({ task }, { onCleanup }): Promise<TestDiscord> => {
        if (task.concurrent) {
            throw setupProblem(
                'Tests with a bot in them have to run one after another in a file. Take concurrent off this test. Vitest still runs your test files in parallel.'
            );
        }
        await using owned = new AsyncDisposableStack();
        TestClock.shared.startFaking();
        const restoreClock = (): void => void vi.useRealTimers();
        owned.defer(restoreClock);
        owned.defer(() => HostSlot.free());

        // Vitest reads a timeout of 0 as no timeout
        const timeoutMs = task.timeout === 0 ? Infinity : task.timeout;
        const session = await openSession(botProject(), timeoutMs * BUSY_SHARE);
        owned.use(connectNetwork(session));
        TestClock.shared.watch(session.timers);
        owned.defer(async () => {
            const forgotten = session.actions.findForgotten();
            await session.finish(restoreClock);
            // a failed test might not have reached its await
            if (forgotten && task.result?.state !== 'fail') throw forgotten;
        });

        // Vitest doesn't run onCleanup() when this function throws
        const untilTestEnds = owned.move();
        onCleanup(() => untilTestEnds.disposeAsync());

        return new TestDiscord(new Views(session), (ms) =>
            jump(ms, timeoutMs * JUMP_SHARE, () => session.untilAsleep())
        );
    })
    .extend('guild', ({ discord }): TestGuild => discord.guild('Test Server'))
    .extend('core', ({ discord, guild: _guild }): Promise<TestCore> => discord.start());
