import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { usageEvent } from '@seedcord/cli-prompts/usage';
import { describe, expect, it } from 'vite-plus/test';

// the CLI builds its events from this schema. If the page doesn't list a field, people send it without knowing
const PAGE = readFileSync(resolve(import.meta.dirname, '../content/docs/tooling/telemetry.mdx'), 'utf8');

describe('the usage data page', () => {
    it('lists exactly the fields of the event', () => {
        const listed = [...PAGE.matchAll(/^\| `(\w+)` \|/gm)].map(([, field]) => field);

        expect(listed).toEqual(Object.keys(usageEvent.shape));
    });
});
