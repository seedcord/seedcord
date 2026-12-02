import { remarkLLMs } from 'fumadocs-core/mdx-plugins/remark-llms';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { VFile } from 'vfile';

import { remarkRefLinks } from '#lib/remarkRefLinks';
import { TWIN_OPTIONS } from '#lib/twin';

interface TwinOptions {
    // remarkRefLinks only resolves the symbols in the test fixture, and a real page links others
    resolveRefs?: boolean;
}

// _data is the plugin's own hook for reading the markdown without compiling a module.
// source.config.ts runs remarkRefLinks before the twin
export async function twinOf(source: string, { resolveRefs = true }: TwinOptions = {}): Promise<string> {
    const processor = unified()
        .use(remarkParse)
        .use(remarkMdx)
        .use(resolveRefs ? [remarkRefLinks] : [])
        .use(remarkLLMs, { ...TWIN_OPTIONS, _data: true });

    const file = new VFile(source);
    await processor.run(processor.parse(file), file);

    return String(file.data.markdown);
}
