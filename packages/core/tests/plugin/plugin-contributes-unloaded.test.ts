import { captureLogs } from '@seedcord/logger/internal';
import { describe, expect, it } from 'vite-plus/test';

import { FolderExports } from '#hmr/FolderExports';
import { Plugin } from '#src/plugin/Plugin';
import { TestServerHost } from '#tests/utils/TestServerHost';

class PollButton {
    public readonly route = 'poll';
}

class Polls extends Plugin {
    public override readonly contributes = [PollButton];
}

// a registry for PollButton, the way a plugin builds one for a kind it defines
class PollButtons extends Plugin {
    private readonly files = new FolderExports({
        is: (value): value is typeof PollButton => value === PollButton,
        register: () => undefined,
        unregister: () => undefined,
        logger: this.logger,
        host: this.core
    });

    public override async init(): Promise<void> {
        await this.files.load();
    }
}

const unloadedWarnings = (messages: string[]): string[] =>
    messages.filter((message) => message.includes('nothing on this bot loaded'));

describe('a contributed class that nothing loads', () => {
    it("logs one warning with the plugin's key and the class after startup", async () => {
        using logs = captureLogs();
        await using host = new TestServerHost().attach('polls', Polls);

        await host.run();

        const [warning, ...rest] = unloadedWarnings(logs.at('warn'));
        expect(rest).toEqual([]);
        expect(warning).toContain('polls');
        expect(warning).toContain('PollButton');
    });

    it("doesn't warn once a registry on the bot loads the class", async () => {
        using logs = captureLogs();
        await using host = new TestServerHost().attach('polls', Polls).attach('buttons', PollButtons);

        await host.run();

        expect(unloadedWarnings(logs.at('warn'))).toEqual([]);
    });
});
