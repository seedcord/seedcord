import { readmeSection } from './readmeSection';

interface Sample {
    lang: string;
    code: string;
}

interface ReadmeSamples {
    install: Sample | undefined;
    usage: Sample | undefined;
}

// also matches the lines above the imports because a file path comment is often there
const IMPORTS = /^[\s\S]*^import [^;]*;\n/m;

function firstSample(readme: string, title: string): Sample | undefined {
    for (const { node } of readmeSection(readme, title)) {
        if (node.type === 'code') return { lang: node.lang ?? '', code: node.value.replace(IMPORTS, '').trim() };
    }
    return undefined;
}

export function readmeSamples(readme: string): ReadmeSamples {
    return { install: firstSample(readme, 'Installation'), usage: firstSample(readme, 'Usage') };
}
