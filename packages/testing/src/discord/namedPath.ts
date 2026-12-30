import type { World } from './World';

const ID = /\d{17,}/g;

// an id alone doesn't help in an error because each test run makes new ones
export function namedPath(world: World, path: string): string {
    return path.replaceAll(ID, (id) => {
        const name = nameOf(world, id);
        return name === undefined ? id : `${id} (${name})`;
    });
}

function nameOf({ users, channels, guilds }: World, id: string): string | undefined {
    const channel = channels.get(id);
    if (channel?.recipient) return `the DM with ${channel.recipient.username}`;
    if (channel) return `#${channel.name}`;
    const role = guilds
        .values()
        .map(({ roles }) => roles.get(id))
        .find((found) => found !== undefined);
    // a server's id is also the id of its @everyone role
    return users.get(id)?.username ?? guilds.get(id)?.name ?? role?.name;
}
