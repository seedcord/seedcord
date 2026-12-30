import { rolePayload } from '#src/discord/payloads';
import { bitsOf } from '#src/discord/permissions';

import { ownGetters } from './ownGetters';
import { requireRole } from './requireRole';

import type { PermissionInput } from '#src/discord/permissions';
import type { GuildState } from '#src/discord/state';
import type { Views } from './Views';
import type { APIRole } from 'discord-api-types/v10';

/** A role in a server. */
export class TestRole {
    readonly #views: Views;
    readonly #guild: GuildState;
    readonly #role: APIRole;

    /** @internal */
    constructor(views: Views, guild: GuildState, role: APIRole) {
        this.#views = views;
        this.#guild = guild;
        this.#role = role;
        ownGetters(this, 'name', 'id');
    }

    /** The role's id. */
    public get id(): string {
        return this.#role.id;
    }

    /** The role's name. */
    public get name(): string {
        return this.#role.name;
    }

    /** The text that mentions the role in a message, like `<@&123>`. */
    public get mention(): string {
        return `<@&${this.id}>`;
    }

    /** Whether someone deleted the role. */
    public get deleted(): boolean {
        return !this.#guild.roles.has(this.id);
    }

    /** The role as Discord's API returns it, for anything that this class doesn't cover. */
    public get data(): Readonly<APIRole> {
        return rolePayload(this.#role);
    }

    /**
     * Adds permissions to the role.
     *
     * @throws A {@link SeedcordError} if someone deleted the role.
     */
    public grant(...permissions: PermissionInput[]): void {
        this.#set(BigInt(this.#role.permissions) | bitsOf(permissions));
    }

    /**
     * Takes permissions off the role.
     *
     * @throws A {@link SeedcordError} if someone deleted the role.
     */
    public revoke(...permissions: PermissionInput[]): void {
        this.#set(BigInt(this.#role.permissions) & ~bitsOf(permissions));
    }

    #set(permissions: bigint): void {
        const { session } = this.#views;
        requireRole(this.#guild, this);
        session.setUp(() => {
            this.#role.permissions = String(permissions);
            session.world.emitRoleUpdate(this.#guild, this.#role);
        });
    }
}
