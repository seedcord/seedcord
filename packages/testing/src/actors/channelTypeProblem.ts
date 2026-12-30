import { ChannelType } from 'discord-api-types/v10';

import { TestChannel } from './TestChannel';

import type { ValueOption } from '#src/discord/schemas/command';
import type { APIFileUploadComponent, APISelectMenuComponent } from 'discord-api-types/v10';

type Input = ValueOption | APISelectMenuComponent | APIFileUploadComponent;

export function channelTypeProblem(input: Input, value: unknown): string | undefined {
    if (!(value instanceof TestChannel) || !('channel_types' in input)) return undefined;
    const allowed: readonly number[] = input.channel_types;
    if (allowed.length === 0 || allowed.includes(value.state.type)) return undefined;
    return `Its channel types are ${allowed.map(typeName).join(', ')}, and #${value.name} is ${typeName(value.state.type)}.`;
}

// ChannelType[5] is the deprecated name, GuildNews
function typeName(type: number): string {
    return Object.entries(ChannelType).find(([, value]) => Number(value) === type)?.[0] ?? String(type);
}
