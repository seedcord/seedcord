import { Snowflake } from '@sapphire/snowflake';

import type { ApiRequest, PageSize } from '#src/discord/ApiRequest';

interface ListOf<Item> {
    readonly items: Iterable<Item>;
    readonly idOf: (item: Item) => string;
    readonly size: PageSize;
    readonly takesBefore?: boolean;
}

export function pageById<Item>(request: ApiRequest, { items, idOf, size, takesBefore = false }: ListOf<Item>): Item[] {
    const limit = request.limit(size);
    const after = request.queryParam('after') ?? '0';
    const before = takesBefore ? request.queryParam('before') : null;
    const sorted = [...items].toSorted((left, right) => Snowflake.compare(idOf(left), idOf(right)));
    // Discord ignores `after` when it also gets `before`
    return before === null
        ? sorted.filter((item) => Snowflake.compare(idOf(item), after) > 0).slice(0, limit)
        : sorted.filter((item) => Snowflake.compare(idOf(item), before) < 0).slice(-limit);
}
