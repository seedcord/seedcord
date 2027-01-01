import { ChannelType, OverwriteType } from 'discord-api-types/v10';

import { bitsOf } from '#src/discord/permissions';

import type { PermissionName } from '#src/discord/permissions';
import type { Step } from './runFlow';

interface Rules {
    readonly allow?: PermissionName[];
    readonly deny?: PermissionName[];
}

const NAME = 'testing-parity';

// the bot needs ViewChannel in them because Discord refuses most of its requests otherwise
class PrivateChannels {
    private constructor(
        private readonly step: Step,
        private readonly guild: string,
        private readonly bot: string
    ) {}

    public static async in(guild: string, step: Step): Promise<PrivateChannels> {
        return new PrivateChannels(step, guild, await step('GET', '/users/@me'));
    }

    public create(type: ChannelType, { parent, viewer }: { parent?: string; viewer?: string } = {}): Promise<string> {
        const isCategory = type === ChannelType.GuildCategory;
        // Discord changes a channel along with its category while both have the same overwrites
        const hidden = overwrite(OverwriteType.Role, {
            deny: isCategory ? ['ViewChannel'] : ['ViewChannel', 'SendPolls']
        });
        const shown = viewer
            ? { id: viewer, ...overwrite(OverwriteType.Role, { allow: ['ViewChannel'] }) }
            : { id: this.bot, ...overwrite(OverwriteType.Member, { allow: ['ViewChannel'] }) };
        return this.step('POST', `/guilds/${this.guild}/channels`, {
            name: NAME,
            type,
            parent_id: parent,
            permission_overwrites: [{ id: this.guild, ...hidden }, shown]
        });
    }

    // the bot gets back every permission that isn't in deny
    public async denyBot(channel: string, ...deny: PermissionName[]): Promise<void> {
        const body = overwrite(OverwriteType.Member, { allow: ['ViewChannel'], deny });
        await this.step('PUT', `/channels/${channel}/permissions/${this.bot}`, body);
    }

    public async move(channel: string, change: object): Promise<void> {
        await this.step('PATCH', `/guilds/${this.guild}/channels`, [{ id: channel, ...change }]);
    }

    // for a channel that only this role can see
    public async createViewer(): Promise<string> {
        const role = await this.step('POST', `/guilds/${this.guild}/roles`, { name: NAME, permissions: '0' });
        await this.giveRole(role);
        return role;
    }

    public async giveRole(role: string): Promise<void> {
        await this.step('PUT', this.roleOfBot(role));
    }

    public async takeRole(role: string): Promise<void> {
        await this.step('DELETE', this.roleOfBot(role));
    }

    private roleOfBot(role: string): string {
        return `/guilds/${this.guild}/members/${this.bot}/roles/${role}`;
    }
}

function overwrite(type: OverwriteType, { allow = [], deny = [] }: Rules): object {
    return { type, allow: String(bitsOf(allow)), deny: String(bitsOf(deny)) };
}

export const permissionFlows: Record<string, (step: Step, guild: string) => Promise<void>> = {
    'typing without the permission to send': async (step, guild) => {
        const channels = await PrivateChannels.in(guild, step);
        const text = await channels.create(ChannelType.GuildText);
        const thread = await step('POST', `/channels/${text}/threads`, { name: NAME, type: ChannelType.PublicThread });
        for (const permission of ['SendMessages', 'SendMessagesInThreads'] as const) {
            await channels.denyBot(text, permission);
            await step('POST', `/channels/${text}/typing`);
            await step('POST', `/channels/${thread}/typing`);
        }
    },
    "the bot's own webhook without ManageWebhooks": async (step, guild) => {
        const channels = await PrivateChannels.in(guild, step);
        const text = await channels.create(ChannelType.GuildText);
        const webhook = await step('POST', `/channels/${text}/webhooks`, { name: NAME });
        await channels.denyBot(text, 'ManageWebhooks');
        await step('GET', `/webhooks/${webhook}`);
        await step('GET', `/channels/${text}/webhooks`);
        await step('PATCH', `/webhooks/${webhook}`, { name: 'b' });
        await step('DELETE', `/webhooks/${webhook}`);
    },
    'moving a channel without ManageChannels': async (step, guild) => {
        const channels = await PrivateChannels.in(guild, step);
        const from = await channels.create(ChannelType.GuildCategory);
        const to = await channels.create(ChannelType.GuildCategory);
        const channel = await channels.create(ChannelType.GuildText, { parent: from });
        const requests = [
            () => channels.move(channel, { position: 1 }),
            () => channels.move(channel, { parent_id: to }),
            () => step('PATCH', `/channels/${channel}`, { parent_id: to })
        ];
        for (const place of [channel, from, to]) {
            for (const send of requests) {
                await channels.denyBot(place, 'ManageChannels');
                await send();
                await channels.denyBot(place);
                await channels.move(channel, { parent_id: from });
            }
        }
        await channels.denyBot(to, 'ManageChannels');
        await channels.create(ChannelType.GuildText, { parent: to });
        await channels.denyBot(to);
    },
    "moving a channel that the bot can't see": async (step, guild) => {
        const channels = await PrivateChannels.in(guild, step);
        const viewer = await channels.createViewer();
        const category = await channels.create(ChannelType.GuildCategory);
        const secret = await channels.create(ChannelType.GuildText, { viewer });
        await channels.takeRole(viewer);
        await channels.move(secret, { position: 1 });
        await channels.move(secret, { parent_id: category });
        await step('PATCH', `/channels/${secret}`, { parent_id: category });
        await channels.giveRole(viewer);
    },
    "moving a channel into a category that the bot can't see": async (step, guild) => {
        const channels = await PrivateChannels.in(guild, step);
        const viewer = await channels.createViewer();
        const secret = await channels.create(ChannelType.GuildCategory, { viewer });
        const channel = await channels.create(ChannelType.GuildText);
        await channels.takeRole(viewer);
        await channels.move(channel, { parent_id: secret });
        await channels.move(channel, { parent_id: null });
        await step('PATCH', `/channels/${channel}`, { parent_id: secret });
        await channels.giveRole(viewer);
    },
    "copying a category's permissions": async (step, guild) => {
        const channels = await PrivateChannels.in(guild, step);
        const from = await channels.create(ChannelType.GuildCategory);
        const to = await channels.create(ChannelType.GuildCategory);
        const channel = await channels.create(ChannelType.GuildText, { parent: from });
        for (const category of [from, to]) await channels.denyBot(category, 'SendMessages');
        for (const category of [from, to]) {
            await channels.move(channel, { parent_id: category, lock_permissions: true });
            await step('GET', `/channels/${channel}`);
        }
    }
};
