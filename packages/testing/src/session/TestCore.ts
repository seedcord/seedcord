import type { Core as GatewayCore } from '@seedcord/gateway';
import type { Core as HttpCore } from '@seedcord/http';
import type { KeysOfUnion } from 'type-fest';

// an import has the type any when its package isn't installed. the tuples are needed because TypeScript skips the
// check for a plain any from a missing package
type Installed<Core> = [0] extends [1 & Core] ? never : Core;

// both are merged because codegen adds the bot's plugins to only one of them. a plugin's package can install both.
// a member of both gets the intersection of its two types. with a union, a test couldn't pass `core` to a function that
// takes the Core of one transport
type EveryMember<Cores> = {
    readonly [Key in KeysOfUnion<Cores>]: (
        Cores extends unknown ? (Key extends keyof Cores ? (member: Cores[Key]) => void : never) : never
    ) extends (member: infer Member) => void
        ? Member
        : never;
};

/** Your running bot, with its plugins under the names you attached them with. */
export type TestCore = EveryMember<Installed<GatewayCore> | Installed<HttpCore>>;
