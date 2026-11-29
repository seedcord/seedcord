// compile-only. tc fails on any unused @ts-expect-error below.
import { expectTypeOf } from 'vite-plus/test';

import { Plugin } from '#src/plugin/Plugin';

import type { CoreBase } from '#interfaces/CoreBase';

class PollButton {
    public readonly route = 'poll';
    constructor(public readonly core: CoreBase) {}
}

class VoteCounter {
    constructor(public readonly core: CoreBase) {}
}

class WithoutCore {
    public readonly label = 'no core';
}

class Polls extends Plugin {
    public override readonly contributes = [PollButton, WithoutCore];
}

declare const core: CoreBase;

expectTypeOf(Plugin.of<Polls>(new PollButton(core))).toEqualTypeOf<Polls>();
expectTypeOf(Polls.of(new PollButton(core))).toEqualTypeOf<Polls>();

// @ts-expect-error Polls doesn't contribute VoteCounter
Plugin.of<Polls>(new VoteCounter(core));

// @ts-expect-error of() reads the bot from instance.core
Plugin.of<Polls>(new WithoutCore());

abstract class AbstractPollButton {
    public readonly route = 'poll';
}

class AbstractContributions extends Plugin {
    // @ts-expect-error every registry constructs what it loads
    public override readonly contributes = [AbstractPollButton];
}
expectTypeOf<AbstractContributions>().toBeObject();

class NotClasses extends Plugin {
    // @ts-expect-error contributes takes classes
    public override readonly contributes = [{ name: 'poll' }];
}
expectTypeOf<NotClasses>().toBeObject();
