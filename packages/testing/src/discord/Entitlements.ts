import { GatewayDispatchEvents } from 'discord-api-types/v10';

import type { APIEntitlement } from 'discord-api-types/v10';

const DELETED: string = GatewayDispatchEvents.EntitlementDelete;
const EVENTS: ReadonlySet<string> = new Set([
    GatewayDispatchEvents.EntitlementCreate,
    GatewayDispatchEvents.EntitlementUpdate,
    DELETED
]);

export class Entitlements {
    private readonly byId = new Map<string, APIEntitlement>();

    // the gateway and webhook events have the same names
    public record(event: string, data: object): void {
        if (!EVENTS.has(event)) return;
        // justified: Discord sends an entitlement with these events
        const entitlement = data as APIEntitlement;
        const deleted = entitlement.deleted || event === DELETED;
        this.byId.set(entitlement.id, { ...entitlement, deleted });
    }

    public get all(): APIEntitlement[] {
        return [...this.byId.values()];
    }

    public of(userId: string, guildId: string | undefined): APIEntitlement[] {
        return this.all.filter((entitlement) => {
            const { user_id: buyer, guild_id: server, deleted } = entitlement;
            // check the server first because a server's subscription also has the buyer's user_id
            const isTheirs = server === undefined ? buyer === userId : server === guildId;
            return isTheirs && !deleted && !hasEnded(entitlement);
        });
    }
}

export function hasEnded({ ends_at: end }: APIEntitlement): boolean {
    return end !== null && Date.parse(end) <= Date.now();
}
