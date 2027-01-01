import { ApplicationCommandType, RESTJSONErrorCodes } from 'discord-api-types/v10';
import { countBy } from 'es-toolkit/array/countBy';

import { commandPayload } from '#src/discord/payloads';
import { Refusal } from '#src/discord/Refusal';
import { command as commandBody, commandList } from '#src/discord/schemas/command';
import { validate } from '#src/discord/schemas/validate';

import { Created, route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { CommandBody } from '#src/discord/schemas/command';
import type { CommandState } from '#src/discord/state';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';

// Discord counts the global commands and each server's commands separately
const LIMITS = {
    [ApplicationCommandType.ChatInput]: 100,
    [ApplicationCommandType.User]: 15,
    [ApplicationCommandType.Message]: 15,
    [ApplicationCommandType.PrimaryEntryPoint]: 1
} as const satisfies Record<CommandBody['type'], number>;

function requireRoom(commands: readonly CommandBody[]): void {
    for (const [type, count] of Object.entries(countBy(commands, (command) => command.type))) {
        // justified: Object.entries types every key as a string
        const max = LIMITS[Number(type) as CommandBody['type']];
        if (count <= max) continue;
        const code = RESTJSONErrorCodes.MaximumNumberOfApplicationCommandsReached;
        throw Refusal.tooMany(code, 'application commands', max);
    }
}

export function commandRoutes({ world }: RouteContext): Route[] {
    const scopeOf = (request: ApiRequest): string | undefined => {
        const id = request.param('guild');
        return id === '' ? undefined : world.guild(id).id;
    };
    const inScope = (scope: string | undefined): CommandState[] =>
        world.commands.filter(({ guild_id: guildId }) => guildId === scope);
    const withName = (scope: string | undefined, { name, type }: CommandBody): CommandState | undefined =>
        inScope(scope).find(({ body }) => name === body.name && type === body.type);
    const find = (request: ApiRequest): CommandState => {
        const found = inScope(scopeOf(request)).find(({ id }) => id === request.param('command'));
        if (!found) throw Refusal.unknown('command');
        return found;
    };
    const save = (scope: string | undefined, body: CommandBody, id = world.newId()): CommandState => {
        const saved: CommandState = { id, version: world.newId(), guild_id: scope, body };
        world.commands = [...world.commands.filter((other) => other.id !== id), saved];
        return saved;
    };
    const show = (command: CommandState): object => commandPayload(command, world.applicationId);

    return ['/applications/:app/commands', '/applications/:app/guilds/:guild/commands'].flatMap((path) => [
        route('GET', path, (request) => {
            const localizations = request.queryParam('with_localizations') === 'true';
            return inScope(scopeOf(request)).map((command) =>
                commandPayload(command, world.applicationId, localizations)
            );
        }),
        route('PUT', path, (request) => {
            const scope = scopeOf(request);
            const bodies = request.parse(commandList);
            requireRoom(bodies);
            const deployed = bodies.map((body) => ({ body, id: withName(scope, body)?.id }));
            world.commands = world.commands.filter(({ guild_id: guildId }) => guildId !== scope);
            return deployed.map(({ body, id }) => show(save(scope, body, id)));
        }),
        route('POST', path, (request) => {
            const scope = scopeOf(request);
            const body = request.parse(commandBody);
            const existing = withName(scope, body);
            if (!existing) requireRoom([...inScope(scope).map((command) => command.body), body]);
            const shown = show(save(scope, body, existing?.id));
            return existing ? shown : new Created(shown);
        }),
        route('GET', `${path}/:command`, (request) => show(find(request))),
        route('PATCH', `${path}/:command`, (request) => {
            const { id, guild_id: scope, body } = find(request);
            // justified: discord.js sends an object with the fields to change
            const changed = validate(commandBody, { ...body, ...(request.body as object) });
            return show(save(scope, changed, id));
        }),
        route('DELETE', `${path}/:command`, (request) => {
            const removed = find(request);
            world.commands = world.commands.filter((command) => command !== removed);
        })
    ]);
}
