/* eslint-disable no-console -- CLI script */
import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { isPlainObject, omit } from 'es-toolkit';

const SPEC_URL = 'https://raw.githubusercontent.com/discord/discord-api-spec/main/specs/openapi.json';
const GATEWAY_DOCS_URL =
    'https://raw.githubusercontent.com/discord/discord-api-docs/main/developers/events/gateway.mdx';
const OUTPUT_DIR = path.join(import.meta.dirname, '../../../packages/testing/src/discord/spec');
const REF_PREFIX = '#/components/schemas/';
const HTTP_METHODS = ['post', 'put', 'patch'] as const;
// a path in the spec also has other keys, like parameters
const ROUTE_METHODS = new Set(['get', 'delete', ...HTTP_METHODS]);

type Schema = Record<string, unknown>;
type Operation = Partial<
    Record<(typeof HTTP_METHODS)[number], { requestBody?: { content: Record<string, { schema: Schema }> } }>
>;

interface Spec {
    paths: Record<string, Operation>;
    components: { schemas: Record<string, Schema> };
}

// a bot can send back an embed or component it received, and those have extra read-only fields here
const ALLOWS_EXTRA_FIELDS = new Set([
    'RichEmbedAudio',
    'RichEmbedAuthor',
    'RichEmbedFooter',
    'RichEmbedImage',
    'RichEmbedProvider',
    'RichEmbedThumbnail',
    'RichEmbedVideo',
    'UnfurledMediaRequest'
]);

// the spec types these as integers. discord-api-types and Discord's docs send them as strings
const PERMISSION_FIELDS = new Set(['allow', 'deny', 'permissions', 'default_member_permissions']);
const PERMISSIONS = { anyOf: [{ type: 'string', pattern: String.raw`^\d+$` }, { type: 'integer' }, { type: 'null' }] };

// the spec requires a name, and Discord's docs accept a custom emoji with only its id
const NO_REQUIRED_FIELDS = new Set(['ComponentEmojiForRequest']);

// the spec only lists 0 here although Discord also accepts 1 for a forward
const MISSING_CHOICES: Readonly<Record<string, readonly unknown[]>> = { MessageReferenceType: [1] };

// an empty schema accepts any value
const READ_ONLY = {};
// the spec doesn't have these fields although Discord's docs do
const COMMAND_FIELDS = { default_permission: { type: 'boolean' }, nsfw: { type: 'boolean' } };
const MISSING_FIELDS: Readonly<Record<string, Readonly<Record<string, Schema>>>> = {
    ApplicationCommandCreateRequest: COMMAND_FIELDS,
    ApplicationCommandPatchRequestPartial: COMMAND_FIELDS,
    ApplicationCommandUpdateRequest: COMMAND_FIELDS,
    ComponentEmojiForRequest: { animated: { type: 'boolean' } },
    FileComponentForMessageRequest: { name: READ_ONLY, size: READ_ONLY },
    GuildPatchRequestPartial: { owner_id: { type: 'string' } },
    RichEmbed: { components: READ_ONLY, flags: READ_ONLY }
};

// the spec doesn't have these routes although Discord's docs do
const MISSING_ROUTES: Readonly<Record<string, readonly string[]>> = {
    '/applications/:application_id/skus': ['GET'],
    '/guilds/:guild_id/members/@me/nick': ['PATCH'],
    '/oauth2/token': ['POST'],
    '/oauth2/token/revoke': ['POST']
};

// Discord accepts these although the spec lists another type
const OTHER_TYPES: Readonly<Record<string, Schema>> = {
    'ApplicationUpdateFormPartial.description': { type: 'string', maxLength: 400 },
    'MessageAttachmentRequest.id': { anyOf: [{ type: 'string', pattern: String.raw`^\d+$` }, { type: 'integer' }] }
};

async function download(url: string): Promise<string> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`GitHub answered ${String(response.status)} for ${url}`);
    return response.text();
}

// justified: every field read below is part of the OpenAPI format
const spec = JSON.parse(await download(SPEC_URL)) as Spec;

const bodies: Record<string, unknown> = {};
for (const [route, operations] of Object.entries(spec.paths)) {
    for (const method of HTTP_METHODS) {
        const content = operations[method]?.requestBody?.content;
        const json = content?.['application/json'] ?? Object.values(content ?? {})[0];
        // a body that is only a reference already has a name
        if (json && !('$ref' in json.schema)) bodies[`${method.toUpperCase()} ${route}`] = convert(json.schema);
        if (json) collect(json.schema);
    }
}

function collect(value: unknown): void {
    if (Array.isArray(value)) value.forEach(collect);
    if (!isPlainObject(value)) return;
    for (const [key, child] of Object.entries(value)) {
        if (key !== '$ref' || typeof child !== 'string') {
            collect(child);
            continue;
        }
        const name = child.slice(REF_PREFIX.length);
        const schema = spec.components.schemas[name];
        if (!schema) throw new Error(`${child} isn't in the spec`);
        if (name in bodies) continue;
        bodies[name] = convert(schema, name);
        collect(schema);
    }
}

function convert(value: unknown, name?: string): unknown {
    if (Array.isArray(value)) return value.map((entry) => convert(entry));
    if (!isPlainObject(value)) return value;
    if (typeof value.$ref === 'string') return { $ref: value.$ref.replace(REF_PREFIX, '#/$defs/') };

    const { properties, oneOf, ...rest } = omit(value, ['title', 'description']);
    const schema: Schema = Object.fromEntries(Object.entries(rest).map(([key, child]) => [key, convert(child)]));
    if (Array.isArray(oneOf)) Object.assign(schema, choices(oneOf));
    if (isPlainObject(properties)) {
        const listed = Object.entries(properties).map(([key, child]) => [
            key,
            PERMISSION_FIELDS.has(key) ? PERMISSIONS : (OTHER_TYPES[`${name ?? ''}.${key}`] ?? convert(child))
        ]);
        schema.properties = { ...MISSING_FIELDS[name ?? ''], ...Object.fromEntries(listed) };
        if (name === undefined || !ALLOWS_EXTRA_FIELDS.has(name)) schema.additionalProperties = false;
    }
    if (name !== undefined && NO_REQUIRED_FIELDS.has(name)) delete schema.required;
    const missing = MISSING_CHOICES[name ?? ''];
    const listed: unknown = schema.enum;
    if (missing && Array.isArray(listed)) schema.enum = [...new Set<unknown>([...(listed as unknown[]), ...missing])];
    return schema;
}

// an enum reports one problem. a union of constants reports one for each constant
function choices(options: readonly unknown[]): Schema {
    const constants = options.flatMap((option): unknown[] =>
        isPlainObject(option) && 'const' in option ? [option.const] : []
    );
    return constants.length === options.length ? { enum: constants } : { anyOf: convert(options) };
}

function write(file: string, entries: Record<string, unknown>): void {
    const sorted = Object.fromEntries(Object.entries(entries).sort(([left], [right]) => left.localeCompare(right)));
    writeFileSync(path.join(OUTPUT_DIR, file), `${JSON.stringify(sorted)}\n`);
    console.log(`Wrote ${String(Object.keys(sorted).length)} entries to ${file}`);
}

// the docs list each intent as "GUILDS (1 << 0)" with its events below it as "  - GUILD_CREATE"
function intentsByEvent(docs: string): Record<string, { guild: number; dm: number }> {
    const events: Record<string, { guild: number; dm: number }> = {};
    // eslint-disable-next-line security/detect-unsafe-regex -- it only reads Discord's own docs page
    for (const [, intent = '', bit, list = ''] of docs.matchAll(/^([A-Z_]+) \(1 << (\d+)\).*\n((?: {2}- .+\n)*)/gm)) {
        const place = intent.startsWith('DIRECT_') ? 'dm' : 'guild';
        for (const [event] of list.matchAll(/[A-Z_]+/g)) {
            events[event] ??= { guild: 0, dm: 0 };
            events[event][place] |= 1 << Number(bit);
        }
    }
    if (!('MESSAGE_CREATE' in events))
        throw new Error(`${GATEWAY_DOCS_URL} no longer lists the intents in this format`);
    return events;
}

const routes = Object.entries(spec.paths).map(([route, operations]) => [
    route.replaceAll(/\{(\w+)\}/g, ':$1'),
    Object.keys(operations)
        .filter((key) => ROUTE_METHODS.has(key))
        .map((method) => method.toUpperCase())
]);

write('requestBodies.json', bodies);
write('routes.json', { ...MISSING_ROUTES, ...(Object.fromEntries(routes) as Record<string, unknown>) });
write('intents.json', intentsByEvent(await download(GATEWAY_DOCS_URL)));
