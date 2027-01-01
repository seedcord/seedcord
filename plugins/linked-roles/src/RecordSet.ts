import { paint, SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordRangeError, SeedcordTypeError } from '@seedcord/errors/internal';
import { keepDefined } from '@seedcord/utils';
import { difference } from 'es-toolkit/array/difference';
import { sortBy } from 'es-toolkit/array/sortBy';

import { DISCORD_LIMITS, KEY_CHARACTERS, KEY_CHARACTERS_RULE, RECORD_KINDS } from './LinkedRoleRecord';

import type {
    LimitedConnectionField,
    LimitedRecordField,
    LinkedRoleRecord,
    LinkedRoleRecords,
    Localizations,
    RecordKind,
    RoleConnection,
    RoleMetadata
} from './LinkedRoleRecord';
import type {
    LocalizationMap,
    RESTPutAPIApplicationRoleConnectionMetadataJSONBody,
    RESTPutAPICurrentUserApplicationRoleConnectionJSONBody
} from 'discord-api-types/v10';
import type { OverrideProperties } from 'type-fest';

interface KindFormat {
    // undefined for a value of the wrong kind
    text(value: unknown): string | undefined;
    needs: string;
}

const KIND_FORMATS = {
    integer: {
        // isInteger passes 1e21, which prints as 1e+21
        text: (value) => (Number.isSafeInteger(value) ? String(value) : undefined),
        needs: `An integer record needs a whole number between ${paint.iris(Number.MIN_SAFE_INTEGER)} and ${paint.iris(Number.MAX_SAFE_INTEGER)}.`
    },
    datetime: {
        text: (value) => (value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : undefined),
        needs: `A datetime record needs a valid ${paint.bold('Date')}.`
    },
    boolean: {
        text: (value) => (typeof value === 'boolean' ? (value ? '1' : '0') : undefined),
        needs: 'A boolean record needs true or false.'
    }
} satisfies Record<RecordKind, KindFormat>;

// what the error says `values` returned. String() would print a missing value as "undefined" and
// an object as "[object Object]"
function shown(value: unknown): string {
    if (value === undefined) return 'nothing';
    if (value === null) return 'null';
    if (typeof value === 'string') return paint.sky(JSON.stringify(value));
    if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
        return paint.iris(String(value));
    }
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? 'an invalid Date' : 'a Date';
    return typeof value === 'object' ? 'an object' : `a ${typeof value}`;
}

function rejected(key: string, value: unknown, fix: string): SeedcordTypeError {
    return new SeedcordTypeError(SeedcordErrorCode.PluginLinkedRolesValueRejected, [key, shown(value), fix]);
}

function withinLimit(field: LimitedConnectionField, text: string | undefined): string | undefined {
    const max = DISCORD_LIMITS[field];
    if (text !== undefined && text.length > max) {
        throw new SeedcordRangeError(SeedcordErrorCode.PluginLinkedRolesValueRejected, [
            field,
            `${paint.iris(text.length)} characters`,
            `Discord takes ${paint.iris(max)} at most.`
        ]);
    }
    return text;
}

function lengthProblem(what: string, text: string, max: number): string | undefined {
    if (text === '') return `${what} is empty. Give it at least one character`;
    if (text.length > max) {
        return `${what} has ${paint.iris(text.length)} characters. Discord takes ${paint.iris(max)} at most`;
    }
    return undefined;
}

function keyProblem(key: string): string | undefined {
    const what = `The record key ${paint.sky(`'${key}'`)}`;
    const allowed = [...key].every((character) => KEY_CHARACTERS.includes(character));
    return lengthProblem(what, key, DISCORD_LIMITS.key) ?? (allowed ? undefined : `${what} ${KEY_CHARACTERS_RULE}`);
}

const LOCALIZATIONS = {
    name: 'nameLocalizations',
    description: 'descriptionLocalizations'
} as const satisfies Record<LimitedRecordField, keyof LinkedRoleRecord>;

type TranslatedRecord = OverrideProperties<
    LinkedRoleRecord,
    {
        nameLocalizations?: LocalizationMap | undefined;
        descriptionLocalizations?: LocalizationMap | undefined;
    }
>;

// the plugin checks a translation against its field's limit because discord's docs don't give a limit
// for translations
function fieldProblem(key: string, record: TranslatedRecord, field: LimitedRecordField): string | undefined {
    const option = LOCALIZATIONS[field];
    const texts = Object.entries({ '': record[field], ...record[option] });
    for (const [locale, text] of texts) {
        // discord-api-types lets a locale's text be null
        if (typeof text !== 'string') continue;
        const which = locale === '' ? paint.bold(field) : `${locale} text in ${paint.bold(option)}`;
        const problem = lengthProblem(`The ${which} of the record ${paint.sky(key)}`, text, DISCORD_LIMITS[field]);
        if (problem !== undefined) return problem;
    }
    return undefined;
}

// async because if source() threw synchronously, the other call's rejection would go unhandled
async function translationsFrom(source: Localizations | undefined): Promise<LocalizationMap | undefined> {
    return typeof source === 'function' ? source() : source;
}

async function translated(record: LinkedRoleRecord): Promise<TranslatedRecord> {
    const [nameLocalizations, descriptionLocalizations] = await Promise.all([
        translationsFrom(record.nameLocalizations),
        translationsFrom(record.descriptionLocalizations)
    ]);
    return { ...record, nameLocalizations, descriptionLocalizations };
}

// sorted because LinkedRoles compares the body as JSON text, where a new order looks like a change
function byLocale(translations: LocalizationMap): LocalizationMap {
    return Object.fromEntries(sortBy(Object.entries(translations), [0]));
}

// the records a bot author gave the plugin, and the two request bodies that get built from them.
//
// discord checks almost nothing on a role connection. it saves 'three' in an integer record, and it
// saves a key that isn't in any record. and that could become pretty problematic.
// this class is the only check between what `values` returns and what discord
// saves. anything that's wrong should throw here before the plugin sends a request
export class RecordSet<TRecords extends LinkedRoleRecords> {
    private constructor(private readonly records: Readonly<Record<string, TranslatedRecord>>) {}

    public static async from<TRecords extends LinkedRoleRecords>(records: TRecords): Promise<RecordSet<TRecords>> {
        const entries = Object.entries(records).map(async ([key, record]) => [key, await translated(record)] as const);
        return new RecordSet<TRecords>(Object.fromEntries(await Promise.all(entries)));
    }

    public firstProblem(): string | undefined {
        const entries = Object.entries(this.records);
        if (entries.length > DISCORD_LIMITS.records) {
            return `You passed ${paint.iris(entries.length)} records. Discord takes ${paint.iris(DISCORD_LIMITS.records)} at most`;
        }
        for (const [key, record] of entries) {
            const problem =
                keyProblem(key) ?? fieldProblem(key, record, 'name') ?? fieldProblem(key, record, 'description');
            if (problem !== undefined) return problem;
        }
        return undefined;
    }

    public recordsBody(): RESTPutAPIApplicationRoleConnectionMetadataJSONBody {
        return Object.entries(this.records).map(([key, record]) => ({
            key,
            type: record.type,
            name: record.name,
            description: record.description,
            ...(record.nameLocalizations && { name_localizations: byLocale(record.nameLocalizations) }),
            ...(record.descriptionLocalizations && {
                description_localizations: byLocale(record.descriptionLocalizations)
            })
        }));
    }

    public connectionBody(
        connection: RoleConnection<TRecords>
    ): RESTPutAPICurrentUserApplicationRoleConnectionJSONBody {
        this.rejectExtraKeys(connection.metadata);
        return {
            metadata: this.metadataText(connection.metadata),
            ...keepDefined({
                platform_name: withinLimit('platformName', connection.platformName),
                platform_username: withinLimit('platformUsername', connection.platformUsername)
            })
        };
    }

    // typescript lets an extra key through on an inferred return, and discord stores it
    private rejectExtraKeys(metadata: RoleMetadata<TRecords>): void {
        const [extra] = difference(Object.keys(metadata), Object.keys(this.records));
        if (extra === undefined) return;
        throw rejected(
            extra,
            metadata[extra],
            `That key isn't in ${paint.bold('records')}. Add a record for it, or remove it from ${paint.bold('metadata')}.`
        );
    }

    private metadataText(metadata: RoleMetadata<TRecords>): Record<string, string> {
        return Object.fromEntries(
            Object.entries(this.records).map(([key, record]) => {
                const format = KIND_FORMATS[RECORD_KINDS[record.type]];
                const value = metadata[key];
                const text = format.text(value);
                if (text === undefined) throw rejected(key, value, format.needs);
                return [key, text];
            })
        );
    }
}
