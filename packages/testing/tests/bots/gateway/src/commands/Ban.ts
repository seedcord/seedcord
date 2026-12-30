import { BuilderComponent, RegisterCommand } from '@seedcord/gateway';
import { PermissionFlagsBits } from 'discord.js';

@RegisterCommand('global')
export class Ban extends BuilderComponent<'command'> {
    constructor() {
        super('command');
        this.instance
            .setName('ban')
            .setDescription('Ban a member')
            .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
            .addUserOption((option) => option.setName('target').setDescription('Who to ban').setRequired(true))
            .addStringOption((option) => option.setName('reason').setDescription('Why'));
    }
}
