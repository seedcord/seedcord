# require-components-v2-flag

Require the IsComponentsV2 flag on a message that uses v2 builder components.

❗ Set to Error by the recommended config

## Rule Details

Discord rejects a message that uses components v2 without `flags: MessageFlags.IsComponentsV2`. The rule counts these as components v2:

<!-- prettier-ignore-start -->

| component | when it counts |
| --- | --- |
| `ContainerBuilder`, `SectionBuilder`, `TextDisplayBuilder`, `MediaGalleryBuilder`, `FileBuilder`, `SeparatorBuilder`, `ThumbnailBuilder`, `CollapsibleBuilder` | always, including a subclass |
| an `ActionRowBuilder` that holds an `OverflowMenuBuilder` | its type is `ActionRowBuilder<OverflowMenuBuilder>`, or `components` calls `.addComponents()` or `.setComponents()` on it with an overflow menu |

<!-- prettier-ignore-end -->

A row typed with a union like `MessageActionRowComponentBuilder` doesn't count because that type allows an overflow menu without holding one. A row of buttons or select menus doesn't need the flag.

## Where it reports

The rule reads types and only reports on a discord.js message payload, like the options to `reply`, `send`, `followUp`, or `edit`. A payload built in a variable reports once at its declaration, however many calls send it.

## How it reads the flag

The rule finds the flag in any of these:

- an enum member, like `MessageFlags.IsComponentsV2`
- a number or a string, like `32768` or `'IsComponentsV2'`
- an array of flags
- a bitwise combination with `|` or `<<`
- a spread of an `as const` or typed object

It reads the payload left to right, and the last `flags` it finds sets the flags. Some flags it can't read, like a variable, a computed number, a `MessageFlagsBitField`, or an inferred spread whose flags widen to the enum. The rule doesn't report on those because they might set the flag.

## Incorrect

```ts
channel.send({ components: [new ContainerBuilder()] });
interaction.reply({ components: [new ContainerBuilder()], flags: MessageFlags.Ephemeral });
channel.send({ components: [new ActionRowBuilder().addComponents(new OverflowMenuBuilder())] });
```

## Correct

```ts
channel.send({ components: [new ContainerBuilder()], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
channel.send({ content: 'hi', components: [new ActionRowBuilder()] });
```
