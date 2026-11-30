import { Collection } from '@discordjs/collection';
import { CustomId } from '@seedcord/core';
import { DispatchContext } from '@seedcord/core/internal';
import { HostReader } from '@seedcord/types/internal';
import { describe, expect, it } from 'vite-plus/test';

import { httpReader } from '#handlers/httpReader';
import {
    ChannelMenuHandler,
    MentionableMenuHandler,
    RoleMenuHandler,
    StringMenuHandler,
    UserMenuHandler
} from '#handlers/interaction/components/SelectMenuHandler';
import { ChannelMenuRoute, MentionableMenuRoute, RoleMenuRoute, StringMenuRoute, UserMenuRoute } from '#src/index';
import { built } from '#tests/helpers/built';

import type { Core } from '#interfaces/Core';
import type {
    APIInteractionDataResolvedChannel,
    APIInteractionDataResolvedGuildMember,
    APIMessageChannelSelectInteractionData,
    APIMessageComponentSelectMenuInteraction,
    APIMessageMentionableSelectInteractionData,
    APIMessageRoleSelectInteractionData,
    APIMessageStringSelectInteractionData,
    APIMessageUserSelectInteractionData,
    APIRole,
    APIUser
} from 'discord-api-types/v10';

const dispatch = new DispatchContext('slash', 'probe');

const AssignId = new CustomId('assign').str('roleId');

// justified: reading resolved data never reaches core
const core = { [HostReader]: httpReader } as unknown as Core;

const ada: APIUser = { id: 'u1', username: 'ada', discriminator: '0', global_name: 'ada', avatar: null };

// justified: each fixture has only the fields the assertions read
const boss = { nick: 'boss', roles: [], permissions: '0' } as unknown as APIInteractionDataResolvedGuildMember;
const mods = { id: 'r1', name: 'mods' } as unknown as APIRole;
const general = { id: 'c1', name: 'general', type: 0, permissions: '0' } as APIInteractionDataResolvedChannel;

type SelectEvent<Data> = APIMessageComponentSelectMenuInteraction & { data: Data };
type StringSelectEvent = SelectEvent<APIMessageStringSelectInteractionData>;
type UserSelectEvent = SelectEvent<APIMessageUserSelectInteractionData>;
type RoleSelectEvent = SelectEvent<APIMessageRoleSelectInteractionData>;
type ChannelSelectEvent = SelectEvent<APIMessageChannelSelectInteractionData>;
type MentionableSelectEvent = SelectEvent<APIMessageMentionableSelectInteractionData>;

// justified: the bases touch data alone on this event
function selectEvent<Event extends APIMessageComponentSelectMenuInteraction>(customId: string, data: object): Event {
    return {
        application_id: 'app-1',
        id: 'int-1',
        token: 'tok',
        type: 3,
        data: { custom_id: customId, ...data }
    } as unknown as Event;
}

describe('picked ids', () => {
    it('reads the raw values off any kind', async () => {
        let values: unknown;

        @StringMenuRoute(AssignId)
        class Assign extends StringMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                values = this.values;
                await Promise.resolve();
            }
        }

        const event = selectEvent<StringSelectEvent>(AssignId.encode({ roleId: 'r1' }), {
            component_type: 3,
            values: ['red', 'blue']
        });
        await built(Assign, event, core, dispatch).execute();

        expect(values).toEqual(['red', 'blue']);
    });
});

describe('a payload carrying no values key', () => {
    it('reads as an empty pick, the same as gateway', async () => {
        let values: unknown;
        let users: unknown;

        @UserMenuRoute(AssignId)
        class Assign extends UserMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                values = this.values;
                users = this.users;
                await Promise.resolve();
            }
        }

        const event = selectEvent<UserSelectEvent>(AssignId.encode({ roleId: 'r1' }), {
            component_type: 5,
            resolved: { users: { u1: ada } }
        });
        await built(Assign, event, core, dispatch).execute();

        expect(values).toEqual([]);
        expect(users).toEqual(new Collection());
    });
});

// discord omits resolved for an empty menu, which discord.js guards against too
describe('a payload carrying no resolved key', () => {
    it('reads every user menu member as an empty collection', async () => {
        let users: unknown;
        let members: unknown;

        @UserMenuRoute(AssignId)
        class Assign extends UserMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                users = this.users;
                members = this.members;
                await Promise.resolve();
            }
        }

        const event = selectEvent<UserSelectEvent>(AssignId.encode({ roleId: 'r1' }), {
            component_type: 5,
            values: []
        });
        await built(Assign, event, core, dispatch).execute();

        expect(users).toEqual(new Collection());
        expect(members).toEqual(new Collection());
    });

    it('reads the role menu roles as an empty collection', async () => {
        let roles: unknown;

        @RoleMenuRoute(AssignId)
        class Grant extends RoleMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                roles = this.roles;
                await Promise.resolve();
            }
        }

        const event = selectEvent<RoleSelectEvent>(AssignId.encode({ roleId: 'r1' }), {
            component_type: 6,
            values: []
        });
        await built(Grant, event, core, dispatch).execute();

        expect(roles).toEqual(new Collection());
    });

    it('reads the channel menu channels as an empty collection', async () => {
        let channels: unknown;

        @ChannelMenuRoute(AssignId)
        class LogTarget extends ChannelMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                channels = this.channels;
                await Promise.resolve();
            }
        }

        const event = selectEvent<ChannelSelectEvent>(AssignId.encode({ roleId: 'r1' }), {
            component_type: 8,
            values: []
        });
        await built(LogTarget, event, core, dispatch).execute();

        expect(channels).toEqual(new Collection());
    });

    it('reads all three mentionable menu members as empty collections', async () => {
        let picked: unknown[] = [];

        @MentionableMenuRoute(AssignId)
        class Invite extends MentionableMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                picked = [this.users, this.members, this.roles];
                await Promise.resolve();
            }
        }

        const event = selectEvent<MentionableSelectEvent>(AssignId.encode({ roleId: 'r1' }), {
            component_type: 7,
            values: []
        });
        await built(Invite, event, core, dispatch).execute();

        expect(picked).toEqual([new Collection(), new Collection(), new Collection()]);
    });
});

describe('user select', () => {
    it('resolves the picked users and members', async () => {
        let users: unknown;
        let members: unknown;

        @UserMenuRoute(AssignId)
        class Assign extends UserMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                users = this.users;
                members = this.members;
                await Promise.resolve();
            }
        }

        const event = selectEvent<UserSelectEvent>(AssignId.encode({ roleId: 'r1' }), {
            component_type: 5,
            values: ['u1'],
            resolved: { users: { u1: ada }, members: { u1: boss } }
        });
        await built(Assign, event, core, dispatch).execute();

        expect(users).toEqual(new Collection([['u1', ada]]));
        expect(members).toEqual(new Collection([['u1', boss]]));
    });

    it('returns an empty collection when the guild resolved zero members', async () => {
        let members: unknown;

        @UserMenuRoute(AssignId)
        class Assign extends UserMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                members = this.members;
                await Promise.resolve();
            }
        }

        const event = selectEvent<UserSelectEvent>(AssignId.encode({ roleId: 'r1' }), {
            component_type: 5,
            values: ['u1'],
            resolved: { users: { u1: ada } }
        });
        await built(Assign, event, core, dispatch).execute();

        expect(members).toEqual(new Collection());
    });
});

describe('role and channel selects', () => {
    it('resolves the picked roles', async () => {
        let roles: unknown;

        @RoleMenuRoute(AssignId)
        class Assign extends RoleMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                roles = this.roles;
                await Promise.resolve();
            }
        }

        const event = selectEvent<RoleSelectEvent>(AssignId.encode({ roleId: 'r1' }), {
            component_type: 6,
            values: ['r1'],
            resolved: { roles: { r1: mods } }
        });
        await built(Assign, event, core, dispatch).execute();

        expect(roles).toEqual(new Collection([['r1', mods]]));
    });

    it('resolves the picked channels', async () => {
        let channels: unknown;

        @ChannelMenuRoute(AssignId)
        class Assign extends ChannelMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                channels = this.channels;
                await Promise.resolve();
            }
        }

        const event = selectEvent<ChannelSelectEvent>(AssignId.encode({ roleId: 'r1' }), {
            component_type: 8,
            values: ['c1'],
            resolved: { channels: { c1: general } }
        });
        await built(Assign, event, core, dispatch).execute();

        expect(channels).toEqual(new Collection([['c1', general]]));
    });
});

describe('mentionable select', () => {
    it('splits one field into its users, members, and roles', async () => {
        let users: unknown;
        let members: unknown;
        let roles: unknown;

        @MentionableMenuRoute(AssignId)
        class Assign extends MentionableMenuHandler<[typeof AssignId]> {
            async execute(): Promise<void> {
                users = this.users;
                members = this.members;
                roles = this.roles;
                await Promise.resolve();
            }
        }

        const event = selectEvent<MentionableSelectEvent>(AssignId.encode({ roleId: 'r1' }), {
            component_type: 7,
            values: ['u1', 'r1'],
            resolved: { users: { u1: ada }, members: { u1: boss }, roles: { r1: mods } }
        });
        await built(Assign, event, core, dispatch).execute();

        expect(users).toEqual(new Collection([['u1', ada]]));
        expect(members).toEqual(new Collection([['u1', boss]]));
        expect(roles).toEqual(new Collection([['r1', mods]]));
    });
});
