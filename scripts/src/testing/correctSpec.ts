import get from 'es-toolkit/compat/get';
import isMatch from 'es-toolkit/compat/isMatch';
import isObject from 'es-toolkit/compat/isObject';
import set from 'es-toolkit/compat/set';
import { cloneDeepWith } from 'es-toolkit/object/cloneDeepWith';
import { isPlainObject } from 'es-toolkit/predicate/isPlainObject';

export type Schema = Record<string, unknown>;
type Operation = Partial<
    Record<'post' | 'put' | 'patch', { requestBody?: { content: Record<string, { schema: Schema }> } }>
>;

export interface Spec {
    paths: Record<string, Operation>;
    components: { schemas: Record<string, Schema> };
}

export interface Correction {
    readonly at: readonly string[];
    readonly was?: object;
    readonly now: unknown;
}

export function schemaPath(name: string, ...path: readonly string[]): string[] {
    return ['components', 'schemas', name, ...path];
}

export function correctSpec(spec: Spec, corrections: readonly Correction[]): Spec {
    const stale = corrections.filter((correction) => !fits(spec, correction));
    if (stale.length > 0) {
        const paths = stale.map(({ at }) => `  ${at.join('.')}`).join('\n');
        throw new Error(
            `Discord changed these parts of its API spec, and the kit has a correction for each one:\n${paths}\n` +
                `Compare them with SPEC_CORRECTIONS, then update or delete those corrections.`
        );
    }

    const copy = acceptStringPermissions(spec);
    for (const { at, now } of corrections) set(copy, at, now);
    return copy;
}

function fits(spec: Spec, { at, was }: Correction): boolean {
    // set() would add the old schema back if Discord renamed it
    if (!isObject(get(spec, at.slice(0, -1)))) return false;
    const found: unknown = get(spec, at);
    return was === undefined ? found === undefined : isObject(found) && isMatch(found, was);
}

const PERMISSION_FIELDS = new Set<unknown>(['allow', 'deny', 'permissions', 'default_member_permissions']);
const PERMISSIONS = { anyOf: [{ type: 'string', pattern: String.raw`^\d+$` }, { type: 'integer' }, { type: 'null' }] };

// the spec types these as integers. discord-api-types and Discord's docs send them as strings
function acceptStringPermissions(spec: Spec): Spec {
    return cloneDeepWith(spec, (value: unknown, key) =>
        PERMISSION_FIELDS.has(key) && isInteger(value) ? PERMISSIONS : undefined
    );
}

function isInteger(schema: unknown): boolean {
    return isPlainObject(schema) && [schema.type].flat().includes('integer');
}
