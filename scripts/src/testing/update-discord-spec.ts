/* eslint-disable no-console -- CLI script */
import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { mapValues } from 'es-toolkit/object/mapValues';
import { omit } from 'es-toolkit/object/omit';
import { isPlainObject } from 'es-toolkit/predicate/isPlainObject';

import { correctSpec } from './correctSpec';
import { SPEC_CORRECTIONS } from './specCorrections';

import type { Schema, Spec } from './correctSpec';

const SPEC_URL = 'https://raw.githubusercontent.com/discord/discord-api-spec/main/specs/openapi.json';
const GATEWAY_DOCS_URL =
    'https://raw.githubusercontent.com/discord/discord-api-docs/main/developers/events/gateway.mdx';
const OUTPUT_DIR = path.join(import.meta.dirname, '../../../packages/testing/src/discord/spec');
const REF_PREFIX = '#/components/schemas/';
const BODY_METHODS = ['post', 'put', 'patch'] as const;
// a path in the spec also has other keys, like parameters
const ROUTE_METHODS = new Set(['get', 'delete', ...BODY_METHODS]);

async function download(url: string): Promise<string> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`GitHub answered ${String(response.status)} for ${url}`);
    return response.text();
}

function requestBodies({ paths, components: { schemas } }: Spec): Record<string, unknown> {
    const bodies: Record<string, unknown> = {};

    function addSchemasIn(value: unknown): void {
        if (Array.isArray(value)) value.forEach(addSchemasIn);
        if (!isPlainObject(value)) return;
        for (const [key, child] of Object.entries(value)) {
            if (key !== '$ref' || typeof child !== 'string') {
                addSchemasIn(child);
                continue;
            }
            const name = child.slice(REF_PREFIX.length);
            const schema = schemas[name];
            if (!schema) throw new Error(`${child} isn't in the spec`);
            if (name in bodies) continue;
            bodies[name] = toJsonSchema(schema);
            addSchemasIn(schema);
        }
    }

    for (const [route, operations] of Object.entries(paths)) {
        for (const method of BODY_METHODS) {
            const content = operations[method]?.requestBody?.content ?? {};
            const body = content['application/json'] ?? Object.values(content)[0];
            if (!body) continue;
            const hasOwnName = '$ref' in body.schema;
            if (!hasOwnName) bodies[`${method.toUpperCase()} ${route}`] = toJsonSchema(body.schema);
            addSchemasIn(body.schema);
        }
    }
    return bodies;
}

function toJsonSchema(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(toJsonSchema);
    if (!isPlainObject(value)) return value;
    if (typeof value.$ref === 'string') return { $ref: value.$ref.replace(REF_PREFIX, '#/$defs/') };

    const { properties, oneOf, ...rest }: Schema = omit(value, ['title', 'description']);
    return {
        ...mapValues(rest, toJsonSchema),
        ...(Array.isArray(oneOf) && choices(oneOf)),
        ...(isPlainObject(properties) && {
            properties: mapValues(properties, toJsonSchema),
            // the kit reports an unknown field because Discord ignores it silently
            additionalProperties: rest.additionalProperties ?? false
        })
    };
}

// an enum reports one problem. a union of constants reports one for each constant
function choices(options: readonly unknown[]): Schema {
    const constants = options.flatMap((option): unknown[] =>
        isPlainObject(option) && 'const' in option ? [option.const] : []
    );
    return constants.length === options.length ? { enum: constants } : { anyOf: toJsonSchema(options) };
}

function routeMethods({ paths }: Spec): Record<string, string[]> {
    const routes = Object.entries(paths).map(([route, operations]): [string, string[]] => [
        route.replaceAll(/\{(\w+)\}/g, ':$1'),
        Object.keys(operations)
            .filter((key) => ROUTE_METHODS.has(key))
            .map((method) => method.toUpperCase())
    ]);
    return Object.fromEntries(routes);
}

// the docs list each intent as "GUILDS (1 << 0)" with its events below it as "  - GUILD_CREATE"
function intentsByEvent(docs: string): Record<string, { guild: number; dm: number }> {
    const events: Record<string, { guild: number; dm: number }> = {};
    // eslint-disable-next-line security/detect-unsafe-regex -- it only reads Discord's own docs page
    for (const [, intent = '', bit, list = ''] of docs.matchAll(/^([A-Z_]+) \(1 << (\d+)\).*\n((?: {2}- .+\n)*)/gm)) {
        const names = list.match(/[A-Z_]+/g) ?? [];
        // MESSAGE_CONTENT only changes what is in a message
        if (names.length === 0 && intent !== 'MESSAGE_CONTENT') throw unreadableIntents();
        const place = intent.startsWith('DIRECT_') ? 'dm' : 'guild';
        for (const event of names) {
            events[event] ??= { guild: 0, dm: 0 };
            events[event][place] |= 1 << Number(bit);
        }
    }
    if (!('MESSAGE_CREATE' in events)) throw unreadableIntents();
    return events;
}

function unreadableIntents(): Error {
    return new Error(`${GATEWAY_DOCS_URL} no longer lists the intents in this format`);
}

function write(file: string, entries: Record<string, unknown>): void {
    const sorted = Object.fromEntries(Object.entries(entries).sort(([left], [right]) => left.localeCompare(right)));
    writeFileSync(path.join(OUTPUT_DIR, file), `${JSON.stringify(sorted)}\n`);
    console.log(`Wrote ${String(Object.keys(sorted).length)} entries to ${file}`);
}

const [openapi, gatewayDocs] = await Promise.all([download(SPEC_URL), download(GATEWAY_DOCS_URL)]);
// justified: every field that this script reads is part of the OpenAPI format
const spec = correctSpec(JSON.parse(openapi) as Spec, SPEC_CORRECTIONS);
const intents = intentsByEvent(gatewayDocs);

write('requestBodies.json', requestBodies(spec));
write('routes.json', routeMethods(spec));
write('intents.json', intents);
