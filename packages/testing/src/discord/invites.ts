import type { InviteState } from './state';
import type { World } from './World';

export function workingInvites({ invites }: World): InviteState[] {
    const now = Date.now();
    return invites
        .values()
        .filter(
            ({ expiresAt, maxUses, uses }) =>
                (expiresAt === null || Date.parse(expiresAt) > now) && (maxUses === 0 || uses < maxUses)
        )
        .toArray();
}

export function findInvite(world: World, code: string): InviteState | undefined {
    return workingInvites(world).find((invite) => invite.code === code);
}
