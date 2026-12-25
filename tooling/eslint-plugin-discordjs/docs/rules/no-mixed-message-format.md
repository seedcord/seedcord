# no-mixed-message-format

Disallow a message that mixes builder components with content, embeds, poll, or stickers.

❗ Set to Error by the recommended config

## Rule Details

A Discord message uses one of two formats, never both: components v2 (the ones [require-components-v2-flag](./require-components-v2-flag.md) lists), or the content fields (`content`, `embeds`, `poll`, `stickers` / `sticker_ids`). Set both on one payload and Discord rejects it. A row of buttons or select menus uses the older component format, so it can sit alongside `content`.

The rule reads types and finds each side wherever it comes from:

- an inline array
- a variable
- a spread of another object
- a seedcord `BuilderComponent`'s `.component` getter

The rule skips a content field that's always `undefined` because `JSON.stringify` doesn't write it into the payload, so Discord never receives it.

## Incorrect

```ts
interaction.reply({ content: 'hi', components: [new ContainerBuilder()] });
interaction.reply({ poll, components: [card.component] });
const base = { components: [new ContainerBuilder()] };
interaction.reply({ ...base, content: 'hi' });
```

## Correct

```ts
interaction.reply({ components: [new ContainerBuilder()] });
interaction.reply({ content: 'hi', components: [new ActionRowBuilder()] });
```
