import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { describe, expect, it } from 'vite-plus/test';

import { twinOf } from './twinPipeline';

import type { Link, Nodes } from 'mdast';

function linksIn(markdown: string): Link[] {
    const links: Link[] = [];
    const visit = (node: Nodes): void => {
        if (node.type === 'link') links.push(node);
        if ('children' in node) node.children.forEach(visit);
    };
    visit(unified().use(remarkParse).parse(markdown));
    return links;
}

describe('what an agent reads instead of the page', () => {
    it('removes the heading anchor a reader never sees', async () => {
        expect(await twinOf('## Reading options\n')).toBe('## Reading options\n');
    });

    it('turns a symbol link into a link to the reference site', async () => {
        const twin = await twinOf('Read [`Notice`](ref:core/Notice) first.\n');

        expect(twin).toContain('[`Notice`](https://seedcord.org/docs/packages/core/latest/classes/notice)');
    });

    it('anchors a member on its owner page', async () => {
        const twin = await twinOf('call [`start`](ref:core/PaginatorBase.start) first\n');

        expect(twin).toContain('/packages/core/latest/classes/paginator-base#start)');
    });

    it('links the package overview when the ref is only a package', async () => {
        const twin = await twinOf('install [core](ref:core) first\n');

        expect(twin).toContain('[core](https://seedcord.org/docs/packages/core/latest)');
    });

    it('turns a link to another guide page into its full url', async () => {
        const twin = await twinOf('Read [the throwing page](/replying/throwing) first.\n');

        expect(twin).toContain('[the throwing page](https://seedcord.org/guide/replying/throwing/)');
    });

    it('keeps the heading a guide link points at', async () => {
        const twin = await twinOf('See [faults](/replying/faults#when-to-throw).\n');

        expect(twin).toContain('(https://seedcord.org/guide/replying/faults/#when-to-throw)');
    });

    it('keeps the title on a link to another guide page', async () => {
        const twin = await twinOf('See [faults](/replying/faults "When to throw").\n');

        expect(twin).toContain('[faults](https://seedcord.org/guide/replying/faults/ "When to throw")');
    });

    it('keeps a link title that ends in a backslash readable as markdown', async () => {
        const twin = await twinOf('See [faults](/replying/faults "C:\\\\dir\\\\").\n');
        const [link] = linksIn(twin);

        expect(link?.title).toBe('C:\\dir\\');
    });

    it('turns a picture into its full url', async () => {
        const twin = await twinOf('![The dev screen](/dev-narrow-layout.webp)\n');

        expect(twin).toBe('![The dev screen](https://seedcord.org/guide/dev-narrow-layout.webp)\n');
    });

    it('removes MDX comments', async () => {
        const twin = await twinOf('{/* prettier-ignore-start */}\n\nPick a gate.\n\n{/* prettier-ignore-end */}\n');

        expect(twin.trim()).toBe('Pick a gate.');
    });

    it('writes a callout as a blockquote a reader of plain text can follow', async () => {
        const twin = await twinOf('<Callout type="warning">\n\nMind the cap.\n\n</Callout>\n');

        expect(twin).toBe('> **Warning**\n>\n> Mind the cap.\n');
    });

    it('writes every tab in order, each under its label', async () => {
        const twin = await twinOf(
            '<Tabs>\n<Tab label="Gateway">\n\nUses the cache.\n\n</Tab>\n<Tab label="Http">\n\nCalls REST.\n\n</Tab>\n</Tabs>\n'
        );

        expect(twin).toBe('**Gateway**\n\nUses the cache.\n\n**Http**\n\nCalls REST.\n');
    });

    it('says which transport a transport callout applies to', async () => {
        const twin = await twinOf('<Callout type="transport" only="gateway">\n\nOnly here.\n\n</Callout>\n');

        expect(twin).toContain('> **Gateway only**');
    });

    it('turns a shell block into the command it renders', async () => {
        expect(await twinOf('<Shell create="seedcord" />\n')).toBe('```sh\npnpm create seedcord\n```\n');
    });

    it('keeps the lines a shell block puts above the command', async () => {
        const twin = await twinOf('<Shell run="dev" before="cd my-bot" />\n');

        expect(twin).toBe('```sh\ncd my-bot\npnpm run dev\n```\n');
    });

    it('shows a fence the way the page shows it, with the cut applied', async () => {
        const source = '```ts twoslash\nimport { Ping } from "./Ping";\n// ---cut---\nnew Ping();\n```\n';

        expect(await twinOf(source)).toBe('```ts\nnew Ping();\n```\n');
    });

    it("keeps a fence's title", async () => {
        const source = '```ts title="src/bot.ts"\nconst a = 1;\n```\n';

        expect(await twinOf(source)).toBe('```ts title="src/bot.ts"\nconst a = 1;\n```\n');
    });
});
