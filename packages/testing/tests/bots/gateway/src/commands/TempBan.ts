import { BuilderComponent, RegisterCommand } from '@seedcord/gateway';
import { PermissionFlagsBits } from 'discord.js';

@RegisterCommand('global')
export class TempBan extends BuilderComponent<'command'> {
    constructor() {
        super('command');
        this.instance
            .setName('tempban')
            .setDescription('Ban a member for a day')
            .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
            .addUserOption((option) => option.setName('target').setDescription('Who to ban').setRequired(true));
    }
}
