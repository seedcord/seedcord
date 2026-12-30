import { HttpStatus } from '@seedcord/utils/internal/http';
import { RESTJSONErrorCodes } from 'discord-api-types/v10';

type Status = (typeof HttpStatus)[keyof typeof HttpStatus];

export interface FieldError {
    readonly code: string;
    readonly message: string;
}

// mirrors the path of the rejected field in the request body
export interface RefusalTree {
    [key: string]: RefusalTree | FieldError[];
}

const UNKNOWN = {
    ban: [RESTJSONErrorCodes.UnknownBan, 'Ban'],
    channel: [RESTJSONErrorCodes.UnknownChannel, 'Channel'],
    command: [RESTJSONErrorCodes.UnknownApplicationCommand, 'application command'],
    emoji: [RESTJSONErrorCodes.UnknownEmoji, 'Emoji'],
    guild: [RESTJSONErrorCodes.UnknownGuild, 'Guild'],
    interaction: [RESTJSONErrorCodes.UnknownInteraction, 'interaction'],
    invite: [RESTJSONErrorCodes.UnknownInvite, 'Invite'],
    member: [RESTJSONErrorCodes.UnknownMember, 'Member'],
    message: [RESTJSONErrorCodes.UnknownMessage, 'Message'],
    role: [RESTJSONErrorCodes.UnknownRole, 'Role'],
    user: [RESTJSONErrorCodes.UnknownUser, 'User'],
    voiceState: [RESTJSONErrorCodes.UnknownVoiceState, 'Voice State'],
    webhook: [RESTJSONErrorCodes.UnknownWebhook, 'Webhook']
} as const;

export const UNKNOWN_USER_HINT =
    'Nobody in this test has that id. It can come from data that another test saved, like a scheduled job.';

interface RefusalDetail {
    readonly errors?: RefusalTree;
    // a failed test shows this. Discord doesn't send it
    readonly hint?: string | undefined;
}

export class Refusal extends Error {
    public override readonly name = 'Refusal';

    constructor(
        public readonly status: Status,
        public readonly code: number,
        message: string,
        public readonly detail: RefusalDetail = {}
    ) {
        super(message);
    }

    public static unknown(what: keyof typeof UNKNOWN, hint?: string): Refusal {
        const [code, label] = UNKNOWN[what];
        return new Refusal(HttpStatus.NotFound, code, `Unknown ${label}`, { hint });
    }

    public static roleTooLow(caller: string): Refusal {
        return Refusal.forbidden(`${caller} needs a role above the role or the member that this changes.`);
    }

    public static forbidden(hint: string): Refusal {
        const code = RESTJSONErrorCodes.MissingPermissions;
        return new Refusal(HttpStatus.Forbidden, code, 'Missing Permissions', { hint });
    }

    public static threadArchived(): Refusal {
        const code = RESTJSONErrorCodes.InvalidActionOnArchivedThread;
        return new Refusal(HttpStatus.BadRequest, code, 'Thread is archived');
    }

    public static threadLocked(caller: string): Refusal {
        const hint = `${caller} needs ManageThreads to send or edit messages in a locked thread.`;
        return new Refusal(HttpStatus.Forbidden, RESTJSONErrorCodes.ThreadLocked, 'Thread is locked', { hint });
    }

    public static wrongChannelType(hint?: string): Refusal {
        const code = RESTJSONErrorCodes.CannotExecuteActionOnThisChannelType;
        return new Refusal(HttpStatus.BadRequest, code, 'Cannot execute action on this channel type', { hint });
    }

    public static missingAccess(hint?: string): Refusal {
        return new Refusal(HttpStatus.Forbidden, RESTJSONErrorCodes.MissingAccess, 'Missing Access', { hint });
    }

    public static closedDm(status: Status = HttpStatus.Forbidden): Refusal {
        const code = RESTJSONErrorCodes.CannotSendMessagesToThisUser;
        return new Refusal(status, code, 'Cannot send messages to this user');
    }

    public static noMutualGuilds(): Refusal {
        return new Refusal(
            HttpStatus.Forbidden,
            RESTJSONErrorCodes.CannotSendMessagesToThisUserDueToHavingNoMutualGuilds,
            'Cannot send messages to this user due to having no mutual guilds'
        );
    }

    public static unauthorized(): Refusal {
        return new Refusal(HttpStatus.Unauthorized, 0, '401: Unauthorized');
    }

    public static notInDm(): Refusal {
        const code = RESTJSONErrorCodes.CannotExecuteActionOnDMChannel;
        return new Refusal(HttpStatus.BadRequest, code, 'Cannot execute action on a DM channel');
    }

    public static invalidWebhookToken(): Refusal {
        const code = RESTJSONErrorCodes.InvalidWebhookToken;
        return new Refusal(HttpStatus.Unauthorized, code, 'Invalid Webhook Token');
    }

    public static invalidBody(errors: RefusalTree, hint?: string): Refusal {
        const code = RESTJSONErrorCodes.InvalidFormBodyOrContentType;
        return new Refusal(HttpStatus.BadRequest, code, 'Invalid Form Body', { errors, hint });
    }

    public static invalidField(path: string, code: string, message: string, hint?: string): Refusal {
        const errors: RefusalTree = {};
        placeError(errors, path.split('.'), { code, message });
        return Refusal.invalidBody(errors, hint);
    }

    // the error comes from one of the functions in limits.ts
    public static outsideLimit(field: string, { code, message }: FieldError): Refusal {
        return Refusal.invalidField(field, code, message);
    }

    public static tooMany(
        code: RESTJSONErrorCodes,
        things: string,
        max: number,
        status: Status = HttpStatus.BadRequest
    ): Refusal {
        return new Refusal(status, code, `Maximum number of ${things} reached (${String(max)})`);
    }

    public toJSON(): object {
        const { errors } = this.detail;
        return { code: this.code, message: this.message, ...(errors && { errors }) };
    }

    public get explained(): string {
        return this.withHint(this.message);
    }

    public get summary(): string {
        const { errors } = this.detail;
        const answer = this.withHint(`${String(this.status)}, ${this.message} (${String(this.code)})`);
        return [answer, ...(errors ? fieldLines(errors) : [])].join('\n  ');
    }

    private withHint(text: string): string {
        const { hint } = this.detail;
        return hint === undefined ? text : `${text}. ${hint}`;
    }
}

function fieldLines(tree: RefusalTree, path: readonly string[] = []): string[] {
    return Object.entries(tree).flatMap(([key, value]) =>
        Array.isArray(value)
            ? value.map(({ message }) => `${path.join('.')}: ${message}`)
            : fieldLines(value, [...path, key])
    );
}

export function placeError(tree: RefusalTree, path: readonly string[], error: FieldError): void {
    let node = tree;
    for (const key of path) {
        const next = node[key];
        if (next === undefined || Array.isArray(next)) node = node[key] = {};
        else node = next;
    }
    const existing = node._errors;
    if (Array.isArray(existing)) existing.push(error);
    else node._errors = [error];
}
