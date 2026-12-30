import type { Core } from '@seedcord/gateway';
import type { TestCore, TestDiscord, TestMember } from '@seedcord/testing';

declare const core: TestCore;
core satisfies Core;

declare const mod: TestMember;
declare const discord: TestDiscord;

void mod.slash('ban', { target: mod });
void mod.slash('ban', { target: mod, reason: 'ads' });

// @ts-expect-error the bot doesn't have this command
void mod.slash('kick');
// @ts-expect-error `target` is required
void mod.slash('ban', { reason: 'ads' });
// @ts-expect-error `target` takes a person
void mod.slash('ban', { target: 'mod' });
// @ts-expect-error /ban doesn't have this option
void mod.slash('ban', { target: mod, days: 1 });
// @ts-expect-error `question` doesn't suggest values
void mod.autocomplete('poll', 'question', 'Tea');
// @ts-expect-error the bot only has slash commands
void mod.contextMenu('ban', mod);

void mod.can('BanMembers');
// @ts-expect-error a channel that find() didn't find would get the answer for the whole server
void mod.can('BanMembers', undefined);

discord.route('GET', '/guilds/:guild/something-new', () => undefined);
// @ts-expect-error Discord's paths start with /guilds
discord.route('PUT', '/guild/:guild/bans/:user', () => undefined);
// @ts-expect-error the path starts after /api/v10
discord.route('PUT', '/api/v10/guilds/:guild/bans/:user', () => undefined);
