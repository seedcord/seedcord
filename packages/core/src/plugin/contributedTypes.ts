import type { CoreBase } from '#interfaces/CoreBase';
import type { Constructor } from 'type-fest';

/** Any class fits because each registry picks the ones it loads with its own `is` check. */
export type ContributedClass = Constructor<unknown, never[]>;

/**
 * An object built from one of the classes in a plugin's `contributes` list. A class counts only with
 * a public `core` because `Plugin.of()` reads the bot from it.
 */
export type ContributedInstance<TPlugin> = TPlugin extends { readonly contributes?: readonly (infer Class)[] }
    ? Extract<InstanceType<Extract<Class, ContributedClass>>, { readonly core: CoreBase }>
    : never;
