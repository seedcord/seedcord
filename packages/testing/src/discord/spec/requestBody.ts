import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import has from 'es-toolkit/compat/has';
import unset from 'es-toolkit/compat/unset';
import { snakeCase } from 'es-toolkit/string/snakeCase';
import { z } from 'zod';

import { withCleanReferences } from '#src/discord/fileNames';
import { broken, fieldErrors, flatten } from '#src/discord/schemas/problems';

import $defs from './requestBodies.json' with { type: 'json' };

import type { LengthRange } from '#src/discord/schemas/problems';

type JsonSchema = z.core.JSONSchema.JSONSchema;
type Issue = z.core.$ZodIssue;
type Path = readonly PropertyKey[];

// justified: the generator writes plain JSON Schema
const schemas = $defs as Readonly<Record<string, JsonSchema>>;

const FIELD_NAMES = new Set(Object.values(schemas).flatMap((schema) => [...fieldNamesIn(schema)]));

// `vp run discord:spec` downloads these schemas from Discord
export function requestBody<Body>(name: keyof typeof $defs): z.ZodType<Body> {
    // justified: Body is discord-api-types' type for the same body
    const schema = z.lazy(() => z.fromJSONSchema({ ...schemas[name], $defs: schemas })) as z.ZodType<Body>;

    return z.unknown().transform((body, { issues }) => {
        const result = parse(schema, withCleanReferences(body));
        if (result.success) return result.data;
        for (const issue of result.error.issues.flatMap(flatten)) {
            const errors = fieldErrors(issue, rangeOf(name, issue));
            issues.push(...errors.map(({ code, message }) => broken(issue.path, code, message)));
        }
        return z.NEVER;
    });
}

function parse<Body>(schema: z.ZodType<Body>, body: unknown): z.ZodSafeParseResult<Body> {
    const result = schema.safeParse(body, { reportInput: true });
    const issues = result.error?.issues.flatMap(flatten) ?? [];
    const extra = issues
        .filter((issue) => issue.code === 'unrecognized_keys')
        .flatMap(({ path, keys }) => keys.map((key) => [...path, key]));
    requireKnown(body, extra);
    // Discord reads an empty url as a missing one
    const emptyUrls = issues.filter((issue) => issue.code === 'invalid_format' && issue.format === 'url');
    const ignored = [...extra, ...emptyUrls.filter(({ input }) => input === '').map(({ path }) => path)];
    if (ignored.length === 0) return result;
    const copy = structuredClone(body);
    // justified: zod found each of these paths in the body
    for (const path of ignored) unset(copy, path);
    return parse(schema, copy);
}

function requireKnown(body: unknown, paths: readonly PropertyKey[][]): void {
    const unknown = paths.filter((path) => {
        const name = String(path.at(-1));
        // Discord ignores these. discord.js sends some, like a thread's type in message.startThread()
        if (FIELD_NAMES.has(name)) return false;
        const original = snakeCase(name);
        // discord.js sends a timeout twice, as communicationDisabledUntil and under Discord's own name
        return original === name || !has(body, [...path.slice(0, -1), original]);
    });
    if (unknown.length > 0) {
        throw new SeedcordError(SeedcordErrorCode.TestingFieldUnknown, [
            unknown.map((path) => path.map(String).join('.'))
        ]);
    }
}

function* fieldNamesIn(schema: JsonSchema | boolean | undefined): Generator<string> {
    if (typeof schema !== 'object') return;
    const { properties = {}, items, anyOf = [], oneOf = [], allOf = [] } = schema;
    yield* Object.keys(properties);
    const inside = [...Object.values(properties), ...[items].flat(), ...anyOf, ...oneOf, ...allOf];
    for (const next of inside) yield* fieldNamesIn(next);
}

function rangeOf(name: string, issue: Issue): LengthRange | undefined {
    if (issue.code !== 'too_big' && issue.code !== 'too_small') return undefined;
    const broke = issue.code === 'too_big' ? issue.maximum : issue.minimum;
    for (const schema of schemasAt(schemas[name], issue.path)) {
        const [min, max] =
            issue.origin === 'array' ? [schema.minItems, schema.maxItems] : [schema.minLength, schema.maxLength];
        // two types of component can have a field with the same name and other limits
        if (min && max && broke === (issue.code === 'too_big' ? max : min)) return { min, max };
    }
    return undefined;
}

function* schemasAt(schema: JsonSchema | boolean | undefined, path: Path): Generator<JsonSchema> {
    if (typeof schema !== 'object') return;
    if (schema.$ref !== undefined) yield* schemasAt(schemas[schema.$ref.replace('#/$defs/', '')], path);
    for (const branch of [...(schema.anyOf ?? []), ...(schema.oneOf ?? []), ...(schema.allOf ?? [])]) {
        yield* schemasAt(branch, path);
    }
    const [key, ...rest] = path;
    if (key === undefined) yield schema;
    else if (typeof key === 'number') for (const items of [schema.items].flat()) yield* schemasAt(items, rest);
    else yield* schemasAt(schema.properties?.[String(key)] ?? schema.additionalProperties, rest);
}
