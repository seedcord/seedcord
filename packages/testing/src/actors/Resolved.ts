import { omit } from 'es-toolkit/object/omit';
import { isEmptyObject } from 'es-toolkit/predicate/isEmptyObject';

import { interactionMemberPayload } from '#src/discord/payloads';
import { setupProblem } from '#src/setupProblem';

import { requireChannel } from './requireChannel';
import { requireRole } from './requireRole';
import { TestChannel } from './TestChannel';
import { TestMessage } from './TestMessage';
import { TestRole } from './TestRole';
import { TestUser } from './TestUser';

import type { Discord } from '#src/discord/Discord';
import type { ChannelState } from '#src/discord/state';
import type {
    APIInteractionDataResolved,
    APIMessageApplicationCommandInteractionDataResolved,
    APIUser
} from 'discord-api-types/v10';

type Entity = TestUser | TestRole | TestChannel | TestMessage | File;

export function isEntity(value: unknown): value is Entity {
    return [TestUser, TestRole, TestChannel, TestMessage, File].some((type) => value instanceof type);
}

type Kind = keyof APIInteractionDataResolved | keyof APIMessageApplicationCommandInteractionDataResolved;

// Discord sends ids in the options, and the full objects beside them
export class Resolved {
    private readonly objects: Partial<Record<Kind, Record<string, object>>> = {};

    constructor(
        private readonly discord: Discord,
        private readonly actor: APIUser,
        private readonly channel: ChannelState
    ) {}

    public add(entity: Entity): string {
        const { world, messages } = this.discord;
        if (entity instanceof File) {
            const attachment = messages.uploads.add(this.channel, entity);
            return this.put('attachments', attachment.id, attachment);
        }
        if (entity instanceof TestMessage) {
            return this.put('messages', entity.id, messages.menuTarget(entity.state));
        }
        const guild = world.guildOf(this.channel);
        if (entity instanceof TestRole) {
            if (!guild) throw setupProblem(`The role ${entity.name} is in a server, and a DM doesn't have roles.`);
            requireRole(guild, entity);
            return this.put('roles', entity.id, entity.data);
        }
        if (entity instanceof TestChannel) {
            requireChannel(world, entity.state);
            if (world.guildOf(entity.state) !== guild) {
                throw setupProblem(`#${entity.name} isn't in ${guild ? guild.name : 'this DM'}.`);
            }
            const permissions = String(world.permissionsIn(entity.state, this.actor.id));
            return this.put('channels', entity.id, { ...world.show(entity.state), permissions });
        }
        const member = guild?.members.get(entity.id);
        if (member) {
            const permissions = world.permissionsIn(this.channel, entity.id);
            const shown = interactionMemberPayload(member, permissions);
            this.put('members', entity.id, omit(shown, ['user', 'mute', 'deaf']));
        }
        return this.put('users', entity.id, world.user(entity.id));
    }

    private put(kind: Kind, id: string, value: object): string {
        (this.objects[kind] ??= {})[id] = value;
        return id;
    }

    // Discord never sends an empty resolved object
    public field(): { resolved?: object } {
        return isEmptyObject(this.objects) ? {} : { resolved: this.objects };
    }
}
