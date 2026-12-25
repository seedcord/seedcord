# subscriber-missing-decorators

Require `@Subscribe` on every concrete subscriber and `@WebhookUrl` on every webhook reporter.

❗ Set to Error by the recommended config

## Rule Details

A class that extends `Subscriber` registers only when it has `@Subscribe`, and the bus never runs an undecorated one. A class that extends `WebhookLog` additionally needs `@WebhookUrl` to declare where its url comes from, and registration throws at boot without it.

The base class must be imported from `seedcord` or a `@seedcord/*` package, and an `abstract` intermediate base is skipped.

The decorators match by origin. A seedcord, relative, or tsconfig-alias import counts, an aliased name counts, and a same-named decorator from another package never does.

## Incorrect

```ts
import { WebhookLog, Subscribe } from 'seedcord';

@Subscribe(['memberBanned'])
export class BanLog extends WebhookLog<'memberBanned'> {}
```

## Correct

```ts
import { WebhookLog, Subscribe, WebhookUrl } from 'seedcord';

@Subscribe(['memberBanned'])
@WebhookUrl('BAN_LOG_WEBHOOK_URL')
export class BanLog extends WebhookLog<'memberBanned'> {}
```
