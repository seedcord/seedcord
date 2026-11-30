import { SeedcordErrorCode } from '@seedcord/errors';
import { HostPlugins } from '@seedcord/types/internal';
import { describe, expect, it } from 'vite-plus/test';

import { FixedScope, Plugin, PluginBase } from '#src/plugin/Plugin';
import { replacePlugin } from '#tests/utils/contributing';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { CoreBase } from '#interfaces/CoreBase';
import type { PluginLike } from '#src/plugin/Plugin';

class PollButton {
    constructor(public readonly core: CoreBase) {}
}

class VoteCounter {
    constructor(public readonly core: CoreBase) {}
}

class Polls extends Plugin {
    public override readonly contributes = [PollButton];
}

class NoContributions extends Plugin {}

function instanceAt(host: TestPluginHost, key: string): PluginLike | undefined {
    return host[HostPlugins].attachments.find((attachment) => attachment.key === key)?.instance;
}

describe('attaching a plugin that contributes', () => {
    it('throws when the bot attaches it twice', () => {
        const host = new TestPluginHost().attach('polls', Polls);

        expect(() => host.attach('morePolls', Polls)).toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.CorePluginAttachedTwice })
        );
    });

    it('still lets a plugin without contributions attach twice', () => {
        const host = new TestPluginHost().attach('first', NoContributions);

        expect(() => host.attach('second', NoContributions)).not.toThrow();
    });

    it('throws when two plugins on one bot contribute the same class', () => {
        class OtherPolls extends Plugin {
            public override readonly contributes = [PollButton];
        }
        const host = new TestPluginHost().attach('polls', Polls);

        expect(() => host.attach('otherPolls', OtherPolls)).toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.CoreDuplicateName })
        );
    });
});

describe('Plugin.of()', () => {
    it('returns the instance attached under whatever key the bot picked', () => {
        const host = new TestPluginHost().attach('anything', Polls);

        expect(Plugin.of<Polls>(new PollButton(host))).toBe(instanceAt(host, 'anything'));
    });

    it("returns the plugin from the instance's own bot when two bots attach the same plugin", () => {
        const first = new TestPluginHost().attach('polls', Polls);
        const second = new TestPluginHost().attach('polls', Polls);

        expect(Plugin.of<Polls>(new PollButton(first))).toBe(instanceAt(first, 'polls'));
        expect(Plugin.of<Polls>(new PollButton(second))).toBe(instanceAt(second, 'polls'));
    });

    it('finds the plugin from a subclass that the bot writes of a contributed class', () => {
        class GuildPollButton extends PollButton {}
        const host = new TestPluginHost().attach('polls', Polls);

        expect(Plugin.of<Polls>(new GuildPollButton(host))).toBe(instanceAt(host, 'polls'));
    });

    it("throws for a class missing from every contributes list on the instance's bot", () => {
        const host = new TestPluginHost().attach('polls', Polls);
        // the compiler takes it because it has PollButton's shape
        const counter = new VoteCounter(host);

        expect(() => Plugin.of<Polls>(counter)).toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.CorePluginOfNotContributed })
        );
    });

    it('throws when Tags.of() gets a class that Polls lists', () => {
        class Tags extends Plugin {
            public override readonly contributes = [VoteCounter];
        }
        const host = new TestPluginHost().attach('polls', Polls).attach('tags', Tags);

        expect(Polls.of(new PollButton(host))).toBe(instanceAt(host, 'polls'));
        expect(() => Tags.of(new PollButton(host))).toThrow(
            expect.objectContaining({ code: SeedcordErrorCode.CorePluginOfOtherPlugin })
        );
    });

    it("returns a plugin built on core's Plugin when you call it on a transport's Plugin", () => {
        // stands in for gateway's Plugin because core's tests can't import a transport
        abstract class GatewayPlugin extends Plugin {
            protected static override readonly [FixedScope] = { transport: 'gateway' } as const;
            protected static override readonly [PluginBase] = true;
        }
        const host = new TestPluginHost().attach('polls', Polls);

        expect(GatewayPlugin.of<Polls>(new PollButton(host))).toBe(instanceAt(host, 'polls'));
    });

    it('returns the new plugin to an instance of a class from before seedcord dev reloaded the plugin', () => {
        class ReloadedPolls extends Plugin {
            public override readonly contributes = [VoteCounter];
        }
        const host = new TestPluginHost().attach('polls', Polls);
        const stillRunning = new PollButton(host);

        replacePlugin(host, 'polls', ReloadedPolls);

        expect(Plugin.of<Polls>(stillRunning)).toBe(instanceAt(host, 'polls'));
    });

    it('lets a class move to another plugin after seedcord dev reloads the plugin that listed it', () => {
        class Votes extends Plugin {
            public override readonly contributes = [VoteCounter];
        }
        class VotesWithoutCounter extends Plugin {}
        class PollsWithCounter extends Plugin {
            public override readonly contributes = [PollButton, VoteCounter];
        }
        const host = new TestPluginHost().attach('polls', Polls).attach('votes', Votes);

        replacePlugin(host, 'votes', VotesWithoutCounter);
        replacePlugin(host, 'polls', PollsWithCounter);

        expect(Plugin.of<PollsWithCounter>(new VoteCounter(host))).toBe(instanceAt(host, 'polls'));
    });

    it('returns the new instance after seedcord dev replaces the plugin', () => {
        const host = new TestPluginHost().attach('polls', Polls);
        const before = instanceAt(host, 'polls');

        replacePlugin(host, 'polls', Polls);

        const after = Plugin.of<Polls>(new PollButton(host));
        expect(after).not.toBe(before);
        expect(after).toBe(instanceAt(host, 'polls'));
    });
});
