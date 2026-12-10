import type { LensBrand } from '#decorators/brands';
import type { AnyHandlerCtor } from '#src/handlers/BaseHandler';
import type { EventHandler } from '#src/handlers/event/EventHandler';
import type { HandlerLens } from '#src/handlers/HandlerLens';
import type { AutocompleteHandler } from '#src/handlers/interaction/AutocompleteHandler';
import type { InteractionHandler } from '#src/handlers/interaction/InteractionHandler';
import type { MiddlewareKind } from '#src/metadataKeys';
import type { AppPermissionsContext, Gate, GateContextBase, GuildPermissionsContext, RequiredOf } from './Gate';
import type { Constructor, Join, Merge } from 'type-fest';

// type-fest's UnionToIntersection collapses a union-context gate to never
export type IntersectRequired<Gates extends readonly Gate<GateContextBase>[]> = Gates extends readonly [
    infer First extends Gate<GateContextBase>,
    ...infer Rest extends readonly Gate<GateContextBase>[]
]
    ? RequiredOf<First> & IntersectRequired<Rest>
    : unknown;

export type TwoOrMore<Item> = readonly [Item, Item, ...Item[]];

type GateName<TGate> = TGate extends Gate<GateContextBase, infer Name> ? Name : string;

// without the parens, `a & b | c` reads as if & and | bind equally
type Grouped<Name extends string> = Name extends `${string} & ${string}` | `${string} | ${string}` ? `(${Name})` : Name;

type GroupedNames<Gates extends readonly Gate<GateContextBase>[]> = {
    [Index in keyof Gates]: Grouped<GateName<Gates[Index]>>;
};

export type JoinNames<Gates extends readonly Gate<GateContextBase>[], Sep extends string> = Join<
    GroupedNames<Gates>,
    Sep
>;

type GateMismatch<
    Name extends string,
    Want extends string,
    Got extends string
> = `gate '${Name}' needs a handler of kind ${Want}, but this handler's kind is ${Got}`;

// without the brackets a union Provided distributes and passes on a partial fit
// TS prints a Constructor tuple inline and truncates a raw context type
type GateFitsWith<Provided, ProvidedLabel extends string, TGate, ReqLabel extends string> = [Provided] extends [
    RequiredOf<TGate>
]
    ? TGate
    : Constructor<[GateMismatch<GateName<TGate>, ReqLabel, ProvidedLabel>]>;

// dispatch only runs the gates on a routed handler (InteractionRun.steps).
// @Gated rejects gates on autocomplete and middleware because a gate's required context never matches this marker.
declare const UngateableBrand: unique symbol;
interface Ungateable<Kind extends 'autocomplete' | 'middleware'> {
    readonly [UngateableBrand]: Kind;
}

type LensOf<Instance> = Instance extends { readonly [LensBrand]?: infer Lens extends HandlerLens } ? Lens : never;

// a lens can have one event context per group of events, like gateway's discord.js and webhook events.
// A gate on a handler with events from two groups has to accept both contexts because it runs with either one
type EventGateFor<Lens extends HandlerLens, Names extends keyof Lens['events']> = Lens['eventGate'] extends infer Ctx
    ? Ctx extends { readonly eventName: infer Covered }
        ? GroupContext<Lens, Ctx, Extract<Names, Covered>>
        : never
    : never;

type GroupContext<Lens extends HandlerLens, Ctx, Names extends keyof Lens['events']> = [Names] extends [never]
    ? never
    : Merge<Ctx, { readonly eventName: Names; readonly payload: Lens['events'][Names] }>;

type ProvidedFor<Instance, Lens extends HandlerLens> =
    Instance extends InteractionHandler<infer Interaction, Lens>
        ? Merge<Lens['interactionGate'], { readonly interaction: Interaction }>
        : Instance extends EventHandler<infer Names, Lens>
          ? EventGateFor<Lens, Names>
          : Ungateable<Instance extends AutocompleteHandler<infer _Route, Lens> ? 'autocomplete' : 'middleware'>;

// capitalized InteractionKind values, which the gate mismatch labels print
type KindOf<Lens extends HandlerLens, Interaction> = {
    [Kind in MiddlewareKind]: [Interaction] extends [Lens['interactions'][Kind]] ? Capitalize<Kind> : never;
}[MiddlewareKind];

type InteractionLabel<Lens extends HandlerLens, Interaction> = [Lens['interactions'][MiddlewareKind]] extends [
    Interaction
]
    ? 'generic interaction'
    : [KindOf<Lens, Interaction>] extends [never]
      ? 'generic interaction'
      : KindOf<Lens, Interaction>;

// the mismatch error prints this label because TS truncates a raw context type
type KindLabel<Ctx, Lens extends HandlerLens> =
    Ctx extends Ungateable<infer Kind>
        ? Kind
        : [Lens['interactionGate']] extends [GuildPermissionsContext]
          ? LabelByShape<Ctx, Lens>
          : Ctx extends GuildPermissionsContext
            ? 'gateway (guild permissions)'
            : LabelByShape<Ctx, Lens>;

type LabelByShape<Ctx, Lens extends HandlerLens> = Ctx extends {
    readonly kind: 'interaction';
    readonly interaction: infer Interaction;
}
    ? InteractionLabel<Lens, Interaction>
    : Ctx extends { readonly kind: 'event'; readonly eventName: infer Name extends string }
      ? `${Name} event`
      : Ctx extends AppPermissionsContext
        ? 'generic interaction'
        : 'any';

type FitEach<Provided, Lens extends HandlerLens, Gates extends readonly Gate<GateContextBase>[]> = {
    [Index in keyof Gates]: GateFitsWith<
        Provided,
        KindLabel<Provided, Lens>,
        Gates[Index],
        KindLabel<RequiredOf<Gates[Index]>, Lens>
    >;
};

export type FitAll<TCtor extends AnyHandlerCtor, Gates extends readonly Gate<GateContextBase>[]> =
    LensOf<InstanceType<TCtor>> extends infer Lens extends HandlerLens
        ? FitEach<ProvidedFor<InstanceType<TCtor>, Lens>, Lens, Gates>
        : never;
