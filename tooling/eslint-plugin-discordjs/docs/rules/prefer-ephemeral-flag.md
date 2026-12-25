# prefer-ephemeral-flag

Disallow the deprecated `ephemeral` reply option in favor of `MessageFlags.Ephemeral`.

⚠️ Set to Warning by the recommended config

🛠️ This rule can be automatically fixed by the `--fix` CLI option.

## Rule Details

discord.js 14 deprecated the `ephemeral` option on `reply`, `deferReply`, and `followUp`. Pass `flags: MessageFlags.Ephemeral` instead.

The fix rewrites `ephemeral: true` to `flags: MessageFlags.Ephemeral`, but only when `MessageFlags` is already imported and the options object doesn't have a `flags` key or a spread, so it never produces a broken reference. Every other case is flagged without a fix.

## Incorrect

```ts
interaction.reply({ content: 'hi', ephemeral: true });
```

## Correct

```ts
interaction.reply({ content: 'hi', flags: MessageFlags.Ephemeral });
```
