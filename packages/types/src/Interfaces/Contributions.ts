import type { Constructor } from 'type-fest';

/** A class that a plugin lists in `contributes`. Each registry's `is` check picks the ones it loads. */
export type ContributedClass = Constructor<unknown, never[]>;
