import { paint, SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import {
    ApplicationCommandOptionType as OptionType,
    ApplicationCommandType,
    ApplicationIntegrationType,
    InteractionContextType,
    PermissionFlagsBits
} from 'discord-api-types/v10';
import { compact } from 'es-toolkit/array/compact';
import { partition } from 'es-toolkit/array/partition';

import { hasMessages } from '#src/discord/channelRules';
import { installOwners } from '#src/discord/installOwners';
import { isDm } from '#src/discord/Messages';
import { describeMissing, hasAll, namesOf, NO_PERMISSIONS } from '#src/discord/permissions';
import { isSubcommand } from '#src/discord/schemas/command';
import { setupProblem } from '#src/setupProblem';

import type { CommandOption, ValueOption } from '#src/discord/schemas/command';
import type { ChannelState, CommandState } from '#src/discord/state';
import type { World } from '#src/discord/World';
import type { APIUser } from 'discord-api-types/v10';

// one route of a command that the bot deployed. /settings roles add is the route settings/roles/add
export class DeployedCommand {
    private constructor(
        public readonly command: CommandState,
        public readonly route: string,
        public readonly options: readonly ValueOption[]
    ) {}

    public static slash(world: World, channel: ChannelState, route: string): DeployedCommand {
        return DeployedCommand.find(world, channel, ApplicationCommandType.ChatInput, route);
    }

    public static menu(
        world: World,
        channel: ChannelState,
        type: ApplicationCommandType,
        name: string
    ): DeployedCommand {
        return DeployedCommand.find(world, channel, type, name);
    }

    private static find(
        world: World,
        channel: ChannelState,
        type: ApplicationCommandType,
        route: string
    ): DeployedCommand {
        const deployed = world.commands
            // Discord shows a server's own command in place of a global one with the same name
            .toSorted((left, right) => Number(left.guild_id === undefined) - Number(right.guild_id === undefined))
            .flatMap((command) => DeployedCommand.routesOf(command));
        const [reachable, elsewhere] = partition(
            deployed,
            ({ command: { guild_id: guildId } }) => guildId === undefined || guildId === channel.guild_id
        );
        const isWanted = ({ command, route: other }: DeployedCommand): boolean =>
            command.body.type === type && other === route;
        const found = reachable.find(isWanted);
        if (found) return found;
        const guildIds = compact(elsewhere.filter(isWanted).map(({ command }) => command.guild_id));
        if (guildIds.length > 0) {
            const places = guildIds.map((id) => `${world.guild(id).name} (${paint.sky(id)})`);
            const fix = paint.bold("discord.guild('Partner', { id })");
            throw setupProblem(
                `The bot only has ${paint.sky(labelOf(type, route))} in ${places.join(' and ')}. Use it in a server with that id. If your test doesn't have one yet, add it with ${fix}.`
            );
        }
        throw new SeedcordError(SeedcordErrorCode.TestingCommandUnknown, [
            labelOf(type, route),
            reachable.map(({ command, route: other }) => labelOf(command.body.type, other))
        ]);
    }

    private static routesOf(command: CommandState): DeployedCommand[] {
        const { body } = command;
        if (body.type !== ApplicationCommandType.ChatInput) return [new DeployedCommand(command, body.name, [])];
        const under = (route: string, options: readonly CommandOption[]): DeployedCommand[] => {
            const [branches, values] = partition(options, isSubcommand);
            if (branches.length === 0) return [new DeployedCommand(command, route, values)];
            return branches.flatMap((branch) => under(`${route}/${branch.name}`, branch.options ?? []));
        };
        return under(body.name, body.options ?? []);
    }

    public requireVisible(world: World, user: APIUser, channel: ChannelState): void {
        const reason = this.whyHidden(world, user, channel);
        if (reason === undefined) return;
        throw new SeedcordError(SeedcordErrorCode.TestingCommandHidden, [this.route, user.username, reason]);
    }

    private whyHidden(world: World, user: APIUser, channel: ChannelState): string | undefined {
        const { body } = this.command;
        // eslint-disable-next-line @typescript-eslint/no-deprecated -- a bot can still deploy a command with the old field
        const contexts = body.contexts ?? (body.dm_permission === false ? [InteractionContextType.Guild] : undefined);
        if (isDm(channel)) {
            if (contexts?.includes(InteractionContextType.BotDM) === false) {
                return "The command's contexts don't include direct messages.";
            }
            return this.whyUninstalled(world, user, channel);
        }
        const uninstalled = this.whyUninstalled(world, user, channel);
        if (uninstalled !== undefined) return uninstalled;
        if (contexts?.includes(InteractionContextType.Guild) === false) {
            return "The command's contexts don't include servers.";
        }
        if (!hasMessages(channel)) return `Nobody can type in #${channel.name} because it's a forum or a category.`;
        const held = world.permissionsIn(channel, user.id);
        if (!hasAll(held, PermissionFlagsBits.UseApplicationCommands)) {
            const member = world.member(world.requireGuildOf(channel), user.id);
            return describeMissing(`They need the UseApplicationCommands permission in #${channel.name}.`, member);
        }
        if (body.nsfw && !world.withSettings(channel).nsfw) {
            return `The command is age-restricted, and #${channel.name} isn't.`;
        }
        return missingDefaults(body.default_member_permissions, held);
    }

    private whyUninstalled(world: World, user: APIUser, channel: ChannelState): string | undefined {
        const types = this.command.body.integration_types;
        if (Object.keys(installOwners(world, user, channel, types)).length > 0) return undefined;
        const install = `If they installed the bot on their own account, add them with discord.user('${user.username}') first.`;
        if (world.isServerInstall(channel, user.id)) {
            return `The command's integration types don't include GuildInstall. ${install}`;
        }
        const guild = world.guildOf(channel);
        const reason = guild ? `The bot isn't in ${guild.name}` : "They don't share a server with the bot";
        return types?.includes(ApplicationIntegrationType.UserInstall) === false
            ? `${reason}, and the command's integration types don't include UserInstall.`
            : `${reason}. ${install}`;
    }

    // the options of a Discord payload nest once for a subcommand and twice for a group
    public nest(values: readonly object[]): object[] {
        const [, ...path] = this.route.split('/');
        return path.reduceRight<object[]>(
            (options, name, index) => {
                const type = index === path.length - 1 ? OptionType.Subcommand : OptionType.SubcommandGroup;
                return [{ type, name, options }];
            },
            [...values]
        );
    }
}

function labelOf(type: ApplicationCommandType, route: string): string {
    if (type === ApplicationCommandType.User) return `${route} (user command)`;
    if (type === ApplicationCommandType.Message) return `${route} (message command)`;
    return route;
}

function missingDefaults(defaults: string | null | undefined, held: bigint): string | undefined {
    if (defaults === null || defaults === undefined) return undefined;
    // Discord reads 0 as administrators only
    const needed = BigInt(defaults) === NO_PERMISSIONS ? PermissionFlagsBits.Administrator : BigInt(defaults);
    const missing = namesOf(needed & ~held);
    if (missing.length === 0) return undefined;
    return `The command's default member permissions ask for ${missing.join(', ')}.`;
}
