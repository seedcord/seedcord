import { ButtonRoute, InteractionKind } from '@seedcord/core';
import {
    DispatchContext,
    ComponentDefsKey,
    InteractionMetadataKey,
    isHandlerFor,
    InteractionRouteKeys,
    PublishDefault,
    serializeReply
} from '@seedcord/core/internal';
import { HostReader } from '@seedcord/types/internal';
import { ComponentType, MessageFlags } from 'discord.js';
import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vite-plus/test';

import { ReplySender } from '#bot/ReplySender';
import { gatewayReader } from '#handlers/gatewayReader';
import { ButtonHandler } from '#handlers/interaction/components/ButtonHandler';
import { Paginator } from '#pagination/Paginator';
import { ArraySource } from '#pagination/sources';
import { built } from '#tests/utils/built';
import { stubBus } from '#tests/utils/stubBus';

import type { RepliableHandler } from '#handlers/RepliableHandler';
import type { Core } from '#interfaces/Core';
import type { PageContext } from '#pagination/PageContext';
import type { PageSource } from '#pagination/sources';
import type { Repliables } from '#src/handlers/interactionTypes';
import type { PageView } from '@seedcord/core';
import type { APIContainerComponent, ButtonInteraction, Guild } from 'discord.js';

const dispatch = new DispatchContext('slash', 'probe');

// justified: the paginator reads the interaction and the bus every write reports on
const core = { bus: stubBus(), [HostReader]: gatewayReader } as unknown as Core;
const letters = ['a', 'b', 'c', 'd', 'e'];

const pager = new Paginator({
    prefix: 'bans',
    source: new ArraySource(() => letters, { perPage: 2 }),
    renderItem: (letter) => letter
});

@ButtonRoute(pager.cursor)
class BansNav extends pager.Handler {}

// a paginator whose loader records the context that the Paginator builds, to pin the DM guild-null threading.
const seenContexts: PageContext[] = [];
const Reminders = new Paginator({
    prefix: 'reminders',
    source: new ArraySource((ctx) => {
        seenContexts.push(ctx);
        return letters;
    }),
    renderItem: (letter) => letter
});

@ButtonRoute(Reminders.cursor)
class RemindersNav extends Reminders.Handler {}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- inference is fine for the mock
function startEvent() {
    return {
        id: 'i1',
        reply: vi.fn().mockResolvedValue({ resource: { message: { id: 'page-message' } } }),
        deferReply: vi.fn().mockResolvedValue(undefined),
        followUp: vi.fn().mockResolvedValue({ id: 'page-message' }),
        user: { id: 'u1' },
        guild: null,
        replied: false,
        deferred: false,
        ephemeral: null as boolean | null,
        isChatInputCommand: () => true,
        isContextMenuCommand: () => false,
        isButton: () => false,
        isAnySelectMenu: () => false,
        isMessageComponent: () => false,
        isModalSubmit: () => false,
        isFromMessage: () => false,
        commandName: 'page',
        options: { getSubcommand: () => null, getSubcommandGroup: () => null }
    };
}

// this.deferUpdate() sets deferred-update because the sender reads the interaction's unacked flags
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- inference is fine for the mock
function navEvent(customId: string) {
    return {
        customId,
        deferUpdate: vi.fn().mockResolvedValue(undefined),
        editReply: vi.fn().mockResolvedValue({ id: 'paged-message' }),
        message: { id: 'paged-message' },
        webhook: { editMessage: vi.fn().mockResolvedValue(undefined) },
        user: { id: 'u1' },
        guild: null,
        deferred: false,
        replied: false,
        ephemeral: null as boolean | null,
        isChatInputCommand: () => false,
        isContextMenuCommand: () => false,
        isButton: () => true,
        isAnySelectMenu: () => false,
        isMessageComponent: () => true,
        isModalSubmit: () => false,
        isFromMessage: () => false
    };
}

// justified: each fixture implements only the interaction surface the paginator reads
function asRepliable(event: ReturnType<typeof startEvent>): Repliables {
    return event as unknown as Repliables;
}
function asButton(event: ReturnType<typeof navEvent>): ButtonInteraction<'cached'> {
    return event as unknown as ButtonInteraction<'cached'>;
}

// sent components arrive as raw API data. the sender serializes each component before the wire call
function containerText(components: unknown[]): string {
    const json = components[0] as APIContainerComponent;
    return json.components.reduce<string>(
        (acc, part) => (part.type === ComponentType.TextDisplay ? acc + part.content : acc),
        ''
    );
}

// justified: start only reads core.bus for telemetry and threads core into the page context
function stubCore(): Core {
    return { bus: { [PublishDefault]: () => true }, [HostReader]: gatewayReader } as unknown as Core;
}

// the fixture builds a real sender since start reads the route id off the handler's sender
function stubHandler(event: ReturnType<typeof startEvent>): RepliableHandler<Repliables> {
    const interaction = asRepliable(event);
    const core = stubCore();
    const sender = new ReplySender(interaction, new DispatchContext('slash', 'page'), core.bus, true);
    // justified: start reads only these three members off the handler
    return { core, getEvent: () => interaction, sender } as unknown as RepliableHandler<Repliables>;
}

describe('Paginator.start', () => {
    beforeEach(() => vi.clearAllMocks());

    it('renders page 0 and sends it with the components-v2 flag', async () => {
        const event = startEvent();
        await pager.start(stubHandler(event));

        expect(event.reply).toHaveBeenCalledOnce();
        const options = event.reply.mock.calls[0]?.[0] as { components: unknown[]; flags: number };
        expect(options.flags & MessageFlags.IsComponentsV2).toBeTruthy();
        expect(containerText(options.components)).toBe('a\nb');
    });

    it('rejects when the page-0 send fails', async () => {
        const failure = new Error('discord api error');
        const event = startEvent();
        event.reply.mockRejectedValue(failure);

        await expect(pager.start(stubHandler(event))).rejects.toBe(failure);
    });

    it('opens on the page it is given', async () => {
        const event = startEvent();
        await pager.start(stubHandler(event), 2);

        const options = event.reply.mock.calls[0]?.[0] as { components: unknown[] };
        expect(containerText(options.components)).toBe('e');
    });

    it('sends an ephemeral first page unless the config sets ephemeral to false', async () => {
        const defaultEvent = startEvent();
        await pager.start(stubHandler(defaultEvent));
        const defaultOptions = defaultEvent.reply.mock.calls[0]?.[0] as { flags: number };
        expect(defaultOptions.flags & MessageFlags.Ephemeral).toBeTruthy();

        const board = new Paginator({
            prefix: 'invites',
            source: new ArraySource(() => letters, { perPage: 2 }),
            renderItem: (letter) => letter,
            ephemeral: false
        });
        const boardEvent = startEvent();
        await board.start(stubHandler(boardEvent));
        const boardOptions = boardEvent.reply.mock.calls[0]?.[0] as { flags: number };
        expect(boardOptions.flags & MessageFlags.Ephemeral).toBeFalsy();
    });
});

describe('Paginator.page', () => {
    it('renders the requested page without sending it', async () => {
        const event = startEvent();
        const reply = await pager.page(stubHandler(event), 1);

        expect(containerText(serializeReply(reply, 'test').components)).toBe('c\nd');
        expect(event.reply).not.toHaveBeenCalled();
    });
});

describe('Paginator custom source', () => {
    it('takes a hand-written PageSource with the page context already bound', async () => {
        class OneItem implements PageSource<string> {
            public page(_ctx: PageContext, n: number): Promise<PageView<string>> {
                return Promise.resolve({
                    items: [letters[n] ?? 'z'],
                    page: n,
                    perPage: 1,
                    hasPrev: n > 0,
                    hasNext: true
                });
            }
        }

        const custom = new Paginator({
            prefix: 'custom',
            source: new OneItem(),
            renderItem: (letter) => letter
        });
        const event = startEvent();
        await custom.start(stubHandler(event), 3);

        const options = event.reply.mock.calls[0]?.[0] as { components: unknown[] };
        expect(containerText(options.components)).toBe('d');
    });
});

describe('Paginator nav handler', () => {
    beforeEach(() => vi.clearAllMocks());

    it('acks, decodes the target page off the wire, and edits @original in place', async () => {
        const event = navEvent(pager.cursor.encode({ page: 2, slot: 0 }));
        await built(BansNav, asButton(event), core, dispatch).execute();

        expect(event.deferUpdate).toHaveBeenCalledOnce();
        // the bare edit rewrites @original (the source message) via editReply in the deferred-update state
        expect(event.editReply).toHaveBeenCalledOnce();
        expect(event.webhook.editMessage).not.toHaveBeenCalled();
        const body = event.editReply.mock.calls[0]?.[0] as { components: unknown[]; flags: number };
        expect(body.flags).toBe(MessageFlags.IsComponentsV2);
        expect(containerText(body.components)).toBe('e'); // page 2 of 5 items at perPage 2
    });
});

describe('Paginator registration', () => {
    it('registers the .Handler subclass under the cursor prefix', () => {
        expect(BansNav.prototype).toBeInstanceOf(ButtonHandler);
        expect(isHandlerFor(BansNav, 'gateway', 'interaction')).toBe(true);
        expect(isHandlerFor(BansNav, 'http', 'interaction')).toBe(false);
        expect(Reflect.hasMetadata(InteractionMetadataKey, BansNav)).toBe(true);
        const routeKeys = Reflect.getMetadata(InteractionRouteKeys[InteractionKind.Button], BansNav) as string[];
        expect(routeKeys).toContain(pager.cursor.prefix);
        const defs = Reflect.getMetadata(ComponentDefsKey, BansNav) as unknown[];
        expect(defs).toContain(pager.cursor);
    });
});

describe('Paginator context', () => {
    it('threads the interaction user and guild (DM null) into the PageContext it builds', async () => {
        seenContexts.length = 0;
        const event = navEvent(Reminders.cursor.encode({ page: 0, slot: 0 }));
        await built(RemindersNav, asButton(event), core, dispatch).execute();

        const ctx = seenContexts[0];
        expect(ctx?.interaction).toBe(event);
        expect(ctx?.user).toBe(event.user);
        expect(ctx?.guild).toBeNull();
    });
});

// renderItem is typechecked and never called
void new Paginator({
    prefix: 'nums',
    source: new ArraySource(() => [1, 2, 3]),
    renderItem: (item) => {
        expectTypeOf(item).toEqualTypeOf<number>();
        return String(item);
    }
});

const Roster = new Paginator({
    prefix: 'rostercacheprobe',
    source: new ArraySource(() => ['a', 'b'], { perPage: 1 }),
    renderItem: (name) => name
});

class RosterNav extends Roster.Handler {
    readsGuild(): string | undefined {
        expectTypeOf(this.event.guild).toEqualTypeOf<Guild | null>();
        return this.event.guild?.name;
    }
}

void RosterNav;
