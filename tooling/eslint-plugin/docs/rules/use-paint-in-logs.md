# use-paint-in-logs

Disallow chalk inside a logger call. Style the value with `paint` from `@seedcord/errors`.

❗ Set to Error by the recommended config

## Rule Details

A terminal theme remaps chalk's named colors, so `chalk.blue` renders orange under monokai and the line loses the meaning that the color carried. `paint` sets truecolor hex values that a theme doesn't remap. Each tone means one thing: `sky` for what the line is about, `mint` for success, `amber` for something to act on, `coral` for failure, `iris` for a count, `mute` for context around the subject.

This rule resolves the receiver's type and reports only when it is the `Logger` from `@seedcord/logger`, so a local class of the same name is left alone. It reads through the whole argument list, which covers a chalk call nested in a template literal and one passed as a later argument. Tagged templates count too. `` chalk.red`text` `` reports the same as `chalk.red('text')`.

## Incorrect

```ts
logger.info(chalk.cyan('/health'));
logger.error(`route ${chalk.red(route)} failed`);
```

## Correct

```ts
logger.info(paint.sky('/health'));
logger.error(`route ${paint.coral(route)} failed`);
```

Tones chain, so a tone can add weight and style too.

```ts
logger.warn(`Slash route ${paint.sky.bold(route)} has no handler.`);
```

`paint` also has `bold`, `italic` and `underline` on their own, for the parts of a line that spend no color. `paint.mute` is the name for dim.

```ts
logger.trace(`${paint.italic('Starting')} task ${paint.sky.bold(task.name)}`);
```
