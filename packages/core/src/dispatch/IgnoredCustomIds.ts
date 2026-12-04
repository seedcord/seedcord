import type { CustomIdMatcher } from '@seedcord/types';

// the router skips these clicks because other code in the bot answers them
export class IgnoredCustomIds {
    private readonly matchers: readonly CustomIdMatcher[];

    constructor(matchers: Iterable<CustomIdMatcher> = []) {
        this.matchers = [...matchers];
    }

    public owns(customId: string): boolean {
        return this.matchers.some((matcher) => matcher.owns(customId));
    }
}
