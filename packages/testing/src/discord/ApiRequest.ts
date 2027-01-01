import { unescape } from 'node:querystring';

import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { mapValues } from 'es-toolkit/object/mapValues';

import { tooHigh, tooLow } from './limits';
import { Refusal } from './Refusal';
import { validate } from './schemas/validate';

import type { RequestMethod } from '@discordjs/rest';
import type { z } from 'zod';

export type Method = `${RequestMethod}`;

export interface UploadedFile {
    // the n in files[n]. the body's attachments point at it
    readonly index: string;
    readonly file: File;
}

export interface FetchInit {
    readonly method?: string | undefined;
    readonly body?: unknown;
    readonly headers?: unknown;
}

export interface PageSize {
    readonly fallback: number;
    readonly max: number;
}

const API_PREFIX = /^\/api/;
const API_VERSION = /^\/v\d+/;
// like guilds/145526763223515545
const ID_IN_PATH = /([a-z]+)s\/\d{17,}/g;
const TOKEN_IN_PATH = /(\/(?:webhooks|interactions)\/\d+)\/[^/]+/;

// Routes from discord-api-types encodes the @ of @me
export function decodeAt(path: string): string {
    return path.replaceAll('%40', '@');
}

// the path as Discord's docs write it
export function pathOf({ pathname }: URL): string {
    return decodeAt(pathname.replace(API_PREFIX, '').replace(API_VERSION, ''));
}

export class ApiRequest {
    public readonly method: Method;
    public readonly path: string;
    // for a test's own route. the fake's routes call queryParam()
    public readonly query: URLSearchParams;
    public readonly body: unknown;
    public readonly files: readonly UploadedFile[];
    public readonly reason: string | null;
    public readonly authorization: string | null;
    // from the route that matched
    public params: Readonly<Record<string, string>> = {};
    private readonly readParams = new Set<string>();

    constructor(url: string, init: FetchInit) {
        const address = new URL(url);
        const { body, files } = readBody(init.body);
        // Request turns a lowercase "post" into "POST", the same as fetch() does.
        // justified: discord.js and @discordjs/rest only send these five methods
        this.method = new Request(address, { method: init.method ?? 'GET' }).method as Method;
        this.path = pathOf(address);
        this.query = address.searchParams;
        this.body = body;
        this.files = files;
        // justified: every caller passes a headers object that fetch accepts
        const headers = new Headers(init.headers as ConstructorParameters<typeof Headers>[0]);
        const reason = headers.get('x-audit-log-reason');
        // decodeURIComponent() throws if the text has a plain % in it
        this.reason = reason === null ? null : unescape(reason);
        this.authorization = headers.get('authorization');
    }

    public matches(pattern: URLPattern): boolean {
        const match = pattern.exec({ pathname: this.path });
        // discord.js percent-encodes emojis
        if (match) this.params = mapValues(match.pathname.groups, (value) => decodeURIComponent(value ?? ''));
        return match !== null;
    }

    public param(name: string): string {
        return this.params[name] ?? '';
    }

    public queryParam(name: string): string | null {
        this.readParams.add(name);
        return this.query.get(name);
    }

    // for a parameter that doesn't change the answer
    public skipParams(...names: string[]): void {
        for (const name of names) this.readParams.add(name);
    }

    public get unreadParams(): string[] {
        return this.query
            .keys()
            .filter((name) => !this.readParams.has(name))
            .toArray();
    }

    // the error has a pattern in it because the ids and tokens are different in the next run
    public unanswerable(fields: readonly string[] = []): SeedcordError {
        const pattern = this.path.replace(TOKEN_IN_PATH, '$1/:token').replaceAll(ID_IN_PATH, '$1s/:$1');
        return new SeedcordError(SeedcordErrorCode.TestingRouteUnknown, [this.method, pattern, fields]);
    }

    public rejectUnsupported(fields: readonly string[]): void {
        if (fields.length > 0) throw this.unanswerable(fields);
    }

    public parse<Output>(schema: z.ZodType<Output>): Output {
        return validate(schema, this.body ?? {});
    }

    public limit({ fallback, max }: PageSize): number {
        const asked = this.queryParam('limit');
        const limit = Number(asked ?? fallback);
        if (!Number.isSafeInteger(limit)) {
            throw Refusal.invalidField('limit', 'NUMBER_TYPE_COERCE', `Value "${String(asked)}" is not int.`);
        }
        if (limit < 1) throw Refusal.outsideLimit('limit', tooLow(1));
        if (limit > max) throw Refusal.outsideLimit('limit', tooHigh(max));
        return limit;
    }
}

function readBody(body: unknown): { body: unknown; files: UploadedFile[] } {
    if (typeof body === 'string') return { body: body === '' ? undefined : JSON.parse(body), files: [] };
    // the OAuth2 token routes take a form
    if (body instanceof URLSearchParams) return { body: Object.fromEntries(body), files: [] };
    if (!(body instanceof FormData)) return { body: undefined, files: [] };
    const files: UploadedFile[] = [];
    const fields: Record<string, unknown> = {};
    for (const [key, value] of body.entries()) {
        const index = /^files\[(\d+)\]$/.exec(key)?.[1];
        if (index !== undefined && value instanceof File) files.push({ index, file: value });
        else if (key !== 'payload_json') fields[key] = value;
    }
    const json = body.get('payload_json');
    return { body: typeof json === 'string' ? JSON.parse(json) : fields, files };
}
