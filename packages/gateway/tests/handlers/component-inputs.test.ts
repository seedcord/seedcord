import {
    ChannelMenuRoute,
    CustomId,
    MentionableMenuRoute,
    ModalRoute,
    RoleMenuRoute,
    StringMenuRoute,
    UserMenuRoute
} from '@seedcord/core';
import { DispatchContext } from '@seedcord/core/internal';
import { HostReader } from '@seedcord/types/internal';
import { describe, expect, it } from 'vite-plus/test';

import { gatewayReader } from '#handlers/gatewayReader';
import {
    ChannelMenuHandler,
    MentionableMenuHandler,
    ModalHandler,
    RoleMenuHandler,
    StringMenuHandler,
    UserMenuHandler
} from '#handlers/interaction/components';
import { built } from '#tests/utils/built';

import type { Core } from '#interfaces/Core';
import type { ModalSubmitInteraction } from 'discord.js';

const dispatch = new DispatchContext('slash', 'probe');

const core = { [HostReader]: gatewayReader } as unknown as Core;

const ConfigId = new CustomId('config').str('guildId');
const AssignId = new CustomId('assign').str('roleId');

// each fake has only the fields the accessors forward
function modal(customId: string, inputs: Record<string, string>): ModalSubmitInteraction<'cached'> {
    return {
        customId,
        fields: { getTextInputValue: (id: string) => inputs[id] ?? '' }
    } as unknown as ModalSubmitInteraction<'cached'>;
}

// justified: the bases read only customId, values, and their kind's resolved collections
function select<Event>(customId: string, values: string[], resolved: object = {}): Event {
    return { customId, values, ...resolved } as unknown as Event;
}

describe('modal fields', () => {
    it('reads a submitted input through this.fields', () => {
        @ModalRoute(ConfigId)
        class ConfigModal extends ModalHandler<[typeof ConfigId]> {
            async execute(): Promise<void> {
                await Promise.resolve();
            }

            read(): string {
                return this.fields.getTextInputValue('name');
            }
        }

        const event = modal(ConfigId.encode({ guildId: 'g1' }), { name: 'seedcord' });

        expect(built(ConfigModal, event, core, dispatch).read()).toBe('seedcord');
    });
});

describe('every menu base reads its own members', () => {
    const wire = AssignId.encode({ roleId: 'r1' });

    it('a string menu reads the picked values', () => {
        @StringMenuRoute(AssignId)
        class Topics extends StringMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                await Promise.resolve();
            }

            read(): string[] {
                return this.values;
            }
        }

        expect(built(Topics, select(wire, ['releases', 'outages']), core, dispatch).read()).toEqual([
            'releases',
            'outages'
        ]);
    });

    it('a user menu reads the resolved users and members', () => {
        const users = new Map([['u1', { id: 'u1' }]]);
        const members = new Map([['u1', { nick: 'boss' }]]);

        @UserMenuRoute(AssignId)
        class Assign extends UserMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                await Promise.resolve();
            }

            read(): [string[], unknown, unknown] {
                return [this.values, this.users, this.members];
            }
        }

        const handler = built(Assign, select(wire, ['u1'], { users, members }), core, dispatch);

        expect(handler.read()).toEqual([['u1'], users, members]);
    });

    it('a role menu reads the resolved roles', () => {
        const roles = new Map([['r9', { id: 'r9' }]]);

        @RoleMenuRoute(AssignId)
        class Grant extends RoleMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                await Promise.resolve();
            }

            read(): unknown {
                return this.roles;
            }
        }

        expect(built(Grant, select(wire, ['r9'], { roles }), core, dispatch).read()).toEqual(roles);
    });

    it('a channel menu reads the resolved channels', () => {
        const channels = new Map([['c4', { id: 'c4' }]]);

        @ChannelMenuRoute(AssignId)
        class LogTarget extends ChannelMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                await Promise.resolve();
            }

            read(): unknown {
                return this.channels;
            }
        }

        expect(built(LogTarget, select(wire, ['c4'], { channels }), core, dispatch).read()).toEqual(channels);
    });

    it('a mentionable menu reads users, members, and roles together', () => {
        const users = new Map([['u1', { id: 'u1' }]]);
        const members = new Map([['u1', { nick: 'boss' }]]);
        const roles = new Map([['r9', { id: 'r9' }]]);

        @MentionableMenuRoute(AssignId)
        class Invite extends MentionableMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                await Promise.resolve();
            }

            read(): [unknown, unknown, unknown] {
                return [this.users, this.members, this.roles];
            }
        }

        const handler = built(Invite, select(wire, ['u1', 'r9'], { users, members, roles }), core, dispatch);

        expect(handler.read()).toEqual([users, members, roles]);
    });
});
