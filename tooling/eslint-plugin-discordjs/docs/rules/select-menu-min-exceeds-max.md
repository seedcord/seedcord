# select-menu-min-exceeds-max

Disallow a select menu whose minimum selections exceed its maximum.

❗ Set to Error by the recommended config

## Rule Details

`setMinValues(5)` and `setMaxValues(2)` both pass alone because each setter validates only its own range. The builder serializes the pair without a cross-check. A user cannot pick more than `max_values` items, so a `min_values` above it is unsatisfiable and Discord rejects the message at send.

The rule reads both bounds from a single chain on any discord.js select menu builder (they all extend `BaseSelectMenuBuilder`) and from the constructor data behind it. `new StringSelectMenuBuilder({ min_values: 3 })` counts the same as `.setMinValues(3)`, and a chained setter overrides its data key. A bound is a numeric literal or a const whose type is a number literal. A cast like `5 as number` only changes the checker's view, and the literal is still the runtime value. Anything dynamic is not statically provable, so nothing is flagged. When a setter repeats, the last call is the one compared.

## Incorrect

```ts
new StringSelectMenuBuilder().setCustomId('pick').setMinValues(5).setMaxValues(2);
```

## Correct

```ts
new StringSelectMenuBuilder().setCustomId('pick').setMinValues(2).setMaxValues(5);
new StringSelectMenuBuilder().setCustomId('pick').setMinValues(n).setMaxValues(2);
```
