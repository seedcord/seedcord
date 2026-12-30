import type { Core } from '@seedcord/http';
import type { TestCore } from '@seedcord/testing';

declare const core: TestCore;
core satisfies Core;

void core.oauth.loginUrl();

// @ts-expect-error the bot doesn't have this plugin
void core.karma;
// @ts-expect-error the plugin doesn't have this method
void core.oauth.logout;
