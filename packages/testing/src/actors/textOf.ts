import { compact } from 'es-toolkit/array/compact';

import { componentText } from '#src/discord/components';

import type { APIEmbed, APIMessage } from 'discord-api-types/v10';

export function textOf({ content, embeds, components = [] }: APIMessage): string {
    return compact([content, ...embeds.flatMap(embedText), ...componentText(components)]).join('\n');
}

function embedText({ author, title, description, fields = [], footer }: APIEmbed): string[] {
    const lines = fields.map(({ name, value }) => `${name}: ${value}`);
    return compact([author?.name, title, description, ...lines, footer?.text]);
}
