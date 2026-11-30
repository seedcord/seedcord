import { HostReader } from '@seedcord/types/internal';
import { ComponentType } from 'discord-api-types/v10';
import { describe, expect, it } from 'vite-plus/test';

import { PaginatorBase } from '#pagination/PaginatorBase';
import { ArraySourceBase } from '#pagination/sources';
import { DispatchContext } from '#src/dispatch/DispatchContext';
import { ButtonHandler } from '#src/handlers/interaction/components/ButtonHandler';
import { InteractionHandler } from '#src/handlers/interaction/InteractionHandler';
import { TestPluginHost } from '#tests/utils/TestPluginHost';
import { unusedReader } from '#tests/utils/unusedReader';

import { containerOf, textLines } from './pageJson';

import type { CoreBase } from '#interfaces/CoreBase';
import type { PaginatorConfig } from '#pagination/PaginatorBase';
import type { HandlerLens } from '#src/handlers/HandlerLens';

interface TestCtx {
    readonly interaction: unknown;
    readonly user: unknown;
    readonly core: CoreBase;
    readonly tag: string;
}

interface TestLens extends HandlerLens {
    readonly pageContext: TestCtx;
}

class ReaderHost extends TestPluginHost {
    public readonly ctx: TestCtx = { interaction: null, user: null, core: this, tag: 'ctx' };
    public override readonly [HostReader] = { ...unusedReader, pageContext: (): TestCtx => this.ctx };
}

class Probe extends InteractionHandler<unknown, TestLens> {
    public execute(): void {}
}

const host = new ReaderHost();
// justified: page() only reads the handler's event and core, never its sender
const handler = new Probe({}, host, new DispatchContext('event', 'test'), {} as TestLens['sender']);

class TestPaginator<Item> extends PaginatorBase<Item, 'test', TestLens> {
    public constructor(config: PaginatorConfig<Item, 'test', TestCtx>) {
        super(config, ButtonHandler);
    }
}

const letters = ['a', 'b', 'c', 'd', 'e'];

function pager(): TestPaginator<string> {
    return new TestPaginator({
        prefix: 'test',
        source: new ArraySourceBase<string, TestCtx>(() => letters, { perPage: 2 }),
        renderItem: (letter) => letter
    });
}

describe('PaginatorBase', () => {
    it('builds the cursor off the configured prefix', () => {
        expect(pager().cursor.prefix).toBe('test');
    });

    it('renders the requested page through the source', async () => {
        const reply = await pager().page(handler, 1);
        expect(textLines(containerOf(reply))).toEqual(['c\nd']);
    });

    it("passes the host reader's page context to the source loader", async () => {
        const seen: TestCtx[] = [];
        const paged = new TestPaginator<string>({
            prefix: 'test',
            source: new ArraySourceBase<string, TestCtx>((received) => {
                seen.push(received);
                return letters;
            }),
            renderItem: (letter) => letter
        });

        await paged.page(handler, 0);

        expect(seen[0]).toBe(host.ctx);
    });

    it('stamps the nav buttons with the cursor prefix', async () => {
        const reply = await pager().page(handler, 1);
        const row = containerOf(reply).components.find((part) => part.type === ComponentType.ActionRow);
        if (row?.type !== ComponentType.ActionRow) throw new Error('expected an action row');

        const ids = row.components.reduce<string[]>((acc, button) => {
            if ('custom_id' in button && button.custom_id) acc.push(button.custom_id);
            return acc;
        }, []);
        expect(ids.length).toBeGreaterThan(0);
        expect(ids.every((id) => pager().cursor.decode(id).page >= 0)).toBe(true);
    });
});
