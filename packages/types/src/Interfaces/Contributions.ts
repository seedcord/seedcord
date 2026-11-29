import type { Constructor } from 'type-fest';

/** Any class fits because each registry picks the ones it loads with its own `is` check. */
export type ContributedClass = Constructor<unknown, never[]>;
