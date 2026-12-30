import { test } from '@seedcord/testing';
import { ChannelType, Events, GatewayOpcodes } from 'discord.js';
import { expect } from 'vitest';

test('the bot only gets an event when someone changes their voice channel', async ({ guild, core }) => {
    const heard: (string | null)[] = [];
    core.bot.client.on(Events.VoiceStateUpdate, (_before, { channelId }) => heard.push(channelId));
    const lounge = guild.channel('Lounge', { type: ChannelType.GuildVoice });
    const alice = guild.member('alice');

    await expect(alice.leaveVoice()).rejects.toThrow("alice isn't in a voice channel");
    await alice.joinVoice(lounge);
    await alice.joinVoice(lounge);

    expect(heard).toEqual([lounge.id]);
});

test('tells you to mock the voice connection when the bot opens one', async ({ guild, discord, core }) => {
    const lobby = guild.channel('Lobby', { type: ChannelType.GuildVoice });
    // joinVoiceChannel() from @discordjs/voice sends the same payload
    core.bot.client.guilds.cache.get(guild.id)?.shard.send({
        op: GatewayOpcodes.VoiceStateUpdate,
        d: { guild_id: guild.id, channel_id: lobby.id, self_mute: false, self_deaf: true }
    });
    await guild.member('alice').send('hi');

    discord.expectError('vi.mock()');
});

test('people who are already in voice are in the channel after a restart', async ({ guild, discord }) => {
    const lounge = guild.channel('Lounge', { type: ChannelType.GuildVoice });
    await guild.member('alice').joinVoice(lounge);

    const core = await discord.restart();

    const channel = core.bot.client.channels.cache.get(lounge.id);
    if (channel?.type !== ChannelType.GuildVoice) throw new Error("the bot didn't get the voice channel");
    expect(channel.members.map(({ displayName }) => displayName)).toEqual(['alice']);
});

test('makes a voice room for a member and deletes it once it is empty', async ({ guild }) => {
    guild.bot.grant('ManageChannels', 'MoveMembers', 'Connect');
    const lobby = guild.channel('Join to create', { type: ChannelType.GuildVoice });
    const alice = guild.member('alice');

    await alice.joinVoice(lobby);

    const room = alice.voiceChannel;
    expect(room?.name).toBe("alice's room");

    await alice.leaveVoice();

    expect(room?.deleted).toBe(true);
    expect(guild.channels).toContain(lobby);
});
