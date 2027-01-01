import { sortBy } from 'es-toolkit/array/sortBy';
import { omit } from 'es-toolkit/object/omit';
import { isPlainObject } from 'es-toolkit/predicate/isPlainObject';

import type { Answer } from './api';
import type { APIOverwrite as Overwrite } from 'discord-api-types/v10';

const ID = /\d{17,20}/g;
const TIME = /^\d{4}-\d\d-\d\dT[\d:.]+(\+00:00|Z)$/;
const SIGNATURE = /\?ex=\w+&is=\w+&hm=\w+&$/; // on the url of an uploaded file
const RANDOM_NAME = /(?<=^|\/)[\da-f]{16}(?=\.|$)/g;

// Discord sends these without documenting them
const UNDOCUMENTED = [
    'bio',
    'burst_count',
    'burst_me',
    'collectibles',
    'content_scan_version',
    'default_tag_setting',
    'display_name_styles',
    'icon_emoji',
    'member_gaming_leaderboard_data',
    'mute_config',
    'muted',
    'profile',
    'template',
    'theme_color',
    'unusual_dm_activity_until'
];

// Discord finds these out by looking inside the uploaded file
const NOT_IN_FAKE_MEDIA = ['content_scan_metadata', 'flags', 'loading_state', 'placeholder', 'placeholder_version'];

// replaces ids, times and names because they differ in every run
export class Summary {
    private readonly ids = new Map<string, string>();
    private readonly avatars = new Map<string, string>();

    // only compares the codes because Discord rewords its messages
    public refusal({ status, body }: Answer): object {
        // justified: Discord sends every error in this form
        const { code, errors } = body as { code?: number; errors?: object };
        return { status, code, ...(errors && { errors: codesIn(errors) }) };
    }

    public answer(answer: Answer): object {
        if (answer.status >= 400) return this.refusal(answer);
        return { status: answer.status, body: this.clean(answer.body) };
    }

    public clean(value: unknown): unknown {
        if (Array.isArray(value)) return value.map((entry) => this.clean(entry));
        if (typeof value === 'string') return this.cleanText(value);
        if (!isPlainObject(value)) return value;
        if ('username' in value && 'discriminator' in value) return `<user ${String(this.clean(value.id))}>`;
        const skipped = 'proxy_url' in value ? [...UNDOCUMENTED, ...NOT_IN_FAKE_MEDIA] : UNDOCUMENTED;
        // sorted because ids get their numbers in the order of the keys
        const entries = Object.entries(omit(value, skipped)).toSorted(([left], [right]) => (left < right ? -1 : 1));
        return Object.fromEntries(entries.map(([key, child]) => [key, this.cleanField(key, child, value)]));
    }

    private cleanField(key: string, child: unknown, parent: object): unknown {
        if (key === 'token') return '<token>';
        if (key === 'avatar' && typeof child === 'string') return aliasOf(child, 'avatar', this.avatars);
        if (key === 'code' && 'inviter' in parent) return '<invite code>';
        if (key === 'guild' && 'inviter' in parent) return '<guild>'; // has the real server's name and settings
        if (key === 'url' && 'token' in parent) return '<webhook url>';
        if (key === 'position' && 'permission_overwrites' in parent) return '<position>';
        if (key === 'permissions' && 'joined_at' in parent) return '<permissions>';
        // Discord doesn't return these in a fixed order
        if (key === 'permission_overwrites') return this.clean(sortBy(child as Overwrite[], ['type', 'deny', 'allow']));
        return this.clean(child);
    }

    private cleanText(text: string): string {
        if (TIME.test(text)) return '<time>';
        const cleaned = text.replace(SIGNATURE, '').replaceAll(RANDOM_NAME, '<random name>');
        return cleaned.replaceAll(ID, (id) => aliasOf(id, 'id', this.ids));
    }
}

// numbered because a snapshot has to show when a value changes
function aliasOf(value: string, kind: string, aliases: Map<string, string>): string {
    const alias = aliases.get(value) ?? `<${kind} ${String(aliases.size + 1)}>`;
    aliases.set(value, alias);
    return alias;
}

// Discord sends a v2 message's "Cannot send an empty message" as [message, code]
type FieldError = { readonly code: string } | readonly [message: string, code: number];

function codesIn(tree: object, path: readonly string[] = []): string[] {
    return Object.entries(tree).flatMap(([key, value]) =>
        key === '_errors'
            ? (value as FieldError[]).map((error) => `${path.join('.')}: ${'code' in error ? error.code : error[1]}`)
            : codesIn(value as object, [...path, key])
    );
}
