import { MessageFlags } from 'discord-api-types/v10';

import type { Flow } from './flows';

const V2 = MessageFlags.IsComponentsV2;

export const mentionFlows: Record<string, Flow> = {
    mentions: async (step, { channel, guild, application }) => {
        const content = `<@${application}> <#${channel}> <@&${guild}>`;
        await step('POST', `/channels/${channel}/messages`, { content, allowed_mentions: { parse: [] } });
    },
    'a ping of a role': async (step, { guild, channel }) => {
        const role = await step('POST', `/guilds/${guild}/roles`, { name: 'testing-parity', permissions: '0' });
        const messages = `/channels/${channel}/messages`;
        await step('POST', messages, { content: `<@&${role}>`, allowed_mentions: { parse: [] } });
    },
    'mentions in a v2 message': async (step, { channel, application }) => {
        const components = [{ type: 17, components: [{ type: 10, content: `<@${application}>` }] }];
        await step('POST', `/channels/${channel}/messages`, { flags: V2, components });
        await step('POST', `/channels/${channel}/messages`, {
            flags: V2,
            components,
            allowed_mentions: { parse: [] }
        });
    },
    'mentions in code': async (step, { channel, application }) => {
        const mention = `<@${application}>`;
        const texts = [
            `\`${mention}\``,
            `\`\`a \` ${mention}\`\``,
            `\`\`\`ts\n${mention}\n\`\`\``,
            `\`${mention}`,
            `\`a\` ${mention} \`b\``,
            `\\${mention}`,
            '`@everyone`',
            String.raw`\@everyone`
        ];
        for (const content of texts) await step('POST', `/channels/${channel}/messages`, { content });
        const components = [{ type: 10, content: `\`${mention}\`` }];
        await step('POST', `/channels/${channel}/messages`, { flags: V2, components });
    }
};
