import { CustomId, defineGate, RequireBotPermissions, RequirePermissions } from '@seedcord/core';
import { PermissionFlagsBits } from 'discord.js';
import { expectTypeOf } from 'vite-plus/test';

import { EventHandler } from '#handlers/event/EventHandler';
import { EventMiddleware } from '#handlers/event/EventMiddleware';
import { AutocompleteHandler } from '#handlers/interaction/AutocompleteHandler';
import { ButtonHandler } from '#handlers/interaction/components/ButtonHandler';
import { MenuActionItemHandler } from '#handlers/interaction/components/MenuActionItemHandler';
import { ModalHandler } from '#handlers/interaction/components/ModalHandler';
import {
    ChannelMenuHandler,
    MentionableMenuHandler,
    RoleMenuHandler,
    StringMenuHandler,
    UserMenuHandler
} from '#handlers/interaction/components/SelectMenuHandler';
import { UserContextMenuHandler, MessageContextMenuHandler } from '#handlers/interaction/ContextMenuHandler';
import { InteractionMiddleware } from '#handlers/interaction/InteractionMiddleware';
import { SlashHandler } from '#handlers/interaction/SlashHandler';

import type { EventGateContext, InteractionGateContext } from '#src/bot/gates/Gate';
import type { AnyHandlerCtor, FitAll } from '@seedcord/core/internal';
import type { Constructor } from 'type-fest';

declare module '@seedcord/core' {
    interface SlashRegistry {
        gwkindprobe: { options: { note: { kind: 'string'; required: false } }; cache: 'cached' };
    }
}

const ProbeId = new CustomId('gwkindprobe').str('x');

const messageOnly = defineGate('Probe', (ctx: EventGateContext<'messageCreate'>) => {
    void ctx;
});

const channelScoped = RequireBotPermissions([PermissionFlagsBits.BanMembers]);

const anyInteraction = defineGate('AnyInteraction', (ctx: InteractionGateContext) => {
    void ctx;
});

const guildScoped = RequirePermissions([PermissionFlagsBits.BanMembers], { in: 'guild' });

type Mismatch<Got extends string> =
    `gate 'Probe' needs a handler of kind messageCreate event, but this handler's kind is ${Got}`;

type LabelOf<TCtor extends AnyHandlerCtor> =
    FitAll<TCtor, [typeof messageOnly]>[0] extends Constructor<[infer Message]> ? Message : never;

class ProbeSlash extends SlashHandler<'gwkindprobe'> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class ProbeMessageMenu extends MessageContextMenuHandler<never> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class ProbeUserMenu extends UserContextMenuHandler<never> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class ProbeStringSelect extends StringMenuHandler<[typeof ProbeId]> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class ProbeUserSelect extends UserMenuHandler<[typeof ProbeId]> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class ProbeRoleSelect extends RoleMenuHandler<[typeof ProbeId]> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class ProbeChannelSelect extends ChannelMenuHandler<[typeof ProbeId]> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class ProbeMentionableSelect extends MentionableMenuHandler<[typeof ProbeId]> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class ProbeButton extends ButtonHandler<[typeof ProbeId]> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class ProbeMenuActionItem extends MenuActionItemHandler<[typeof ProbeId]> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class ProbeModal extends ModalHandler<[typeof ProbeId]> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class ProbeAutocomplete extends AutocompleteHandler<'gwkindprobe'> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class ProbeMemberEvent extends EventHandler<'guildMemberAdd'> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class ProbeMiddleware extends InteractionMiddleware {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class ProbeEventMiddleware extends EventMiddleware<'guildMemberAdd'> {
    async execute(): Promise<void> {
        await Promise.resolve();
    }
}

// compile-only. tc is the assertion.
function typeChecks(): void {
    expectTypeOf<LabelOf<typeof ProbeSlash>>().toEqualTypeOf<Mismatch<'Slash'>>();
    expectTypeOf<LabelOf<typeof ProbeMessageMenu>>().toEqualTypeOf<Mismatch<'MessageContextMenu'>>();
    expectTypeOf<LabelOf<typeof ProbeUserMenu>>().toEqualTypeOf<Mismatch<'UserContextMenu'>>();
    expectTypeOf<LabelOf<typeof ProbeStringSelect>>().toEqualTypeOf<Mismatch<'StringMenu'>>();
    expectTypeOf<LabelOf<typeof ProbeUserSelect>>().toEqualTypeOf<Mismatch<'UserMenu'>>();
    expectTypeOf<LabelOf<typeof ProbeRoleSelect>>().toEqualTypeOf<Mismatch<'RoleMenu'>>();
    expectTypeOf<LabelOf<typeof ProbeChannelSelect>>().toEqualTypeOf<Mismatch<'ChannelMenu'>>();
    expectTypeOf<LabelOf<typeof ProbeMentionableSelect>>().toEqualTypeOf<Mismatch<'MentionableMenu'>>();
    expectTypeOf<LabelOf<typeof ProbeButton>>().toEqualTypeOf<Mismatch<'Button'>>();
    expectTypeOf<LabelOf<typeof ProbeMenuActionItem>>().toEqualTypeOf<Mismatch<'MenuActionItem'>>();
    expectTypeOf<LabelOf<typeof ProbeModal>>().toEqualTypeOf<Mismatch<'Modal'>>();
    expectTypeOf<LabelOf<typeof ProbeAutocomplete>>().toEqualTypeOf<Mismatch<'autocomplete'>>();
    expectTypeOf<LabelOf<typeof ProbeMemberEvent>>().toEqualTypeOf<Mismatch<'guildMemberAdd event'>>();
    // @Gated rejects every gate on middleware because dispatch never runs them there
    expectTypeOf<
        FitAll<typeof ProbeMiddleware, [typeof anyInteraction]>[0] extends Constructor<[infer Message]>
            ? Message
            : never
    >().toEqualTypeOf<"gate 'AnyInteraction' needs a handler of kind generic interaction, but this handler's kind is middleware">();
    expectTypeOf<LabelOf<typeof ProbeEventMiddleware>>().toEqualTypeOf<Mismatch<'middleware'>>();
    expectTypeOf<
        FitAll<typeof ProbeMemberEvent, [typeof channelScoped]>[0] extends Constructor<[infer Message]>
            ? Message
            : never
    >().toEqualTypeOf<"gate 'RequireBotPermissions' needs a handler of kind generic interaction, but this handler's kind is guildMemberAdd event">();
    expectTypeOf<
        FitAll<typeof ProbeMemberEvent, [typeof anyInteraction]>[0] extends Constructor<[infer Message]>
            ? Message
            : never
    >().toEqualTypeOf<"gate 'AnyInteraction' needs a handler of kind generic interaction, but this handler's kind is guildMemberAdd event">();
    expectTypeOf<
        FitAll<typeof ProbeAutocomplete, [typeof guildScoped]>[0] extends Constructor<[infer Message]> ? Message : never
    >().toEqualTypeOf<"gate 'RequirePermissions' needs a handler of kind any, but this handler's kind is autocomplete">();
}

// no-unused-vars does not count a name used only in a type position
void [
    ProbeId,
    messageOnly,
    channelScoped,
    anyInteraction,
    guildScoped,
    typeChecks,
    ProbeSlash,
    ProbeMessageMenu,
    ProbeUserMenu,
    ProbeStringSelect,
    ProbeUserSelect,
    ProbeRoleSelect,
    ProbeChannelSelect,
    ProbeMentionableSelect,
    ProbeButton,
    ProbeMenuActionItem,
    ProbeModal,
    ProbeAutocomplete,
    ProbeMemberEvent,
    ProbeMiddleware,
    ProbeEventMiddleware
];
