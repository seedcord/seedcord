import { camelCase } from 'es-toolkit/string/camelCase';
import { kebabCase } from 'es-toolkit/string/kebabCase';
import { pascalCase } from 'es-toolkit/string/pascalCase';
import { snakeCase } from 'es-toolkit/string/snakeCase';

import type { SharedHelperName, TemplateHelper } from './helperNames';

// a new bot's prettier config sets singleQuote
function quote(text: string): string {
    const escaped = JSON.stringify(text)
        .slice(1, -1)
        .replaceAll(String.raw`\"`, '"')
        .replaceAll("'", String.raw`\'`);
    return `'${escaped}'`;
}

export const CLI_HELPERS = {
    pascal: pascalCase,
    camel: camelCase,
    snake: snakeCase,
    kebab: kebabCase,
    quote
} satisfies Record<SharedHelperName, TemplateHelper>;
