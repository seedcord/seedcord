import { createHash } from 'node:crypto';

import { paint } from '@seedcord/errors';

import { setupProblem } from '#src/setupProblem';

import { Refusal } from './Refusal';

import type { ApiRequest } from './ApiRequest';
import type { World } from './World';
import type { APIUser, RESTPostOAuth2AccessTokenResult } from 'discord-api-types/v10';

const TOKEN_SECONDS = 7 * 24 * 60 * 60;
const BEARER = 'Bearer ';

interface Consent {
    readonly user: APIUser;
    readonly scopes: readonly string[];
}

interface PendingCode extends Consent {
    readonly redirectUri: string;
    readonly challenge: string | null;
}

export interface Grant extends Consent {
    readonly accessToken: string;
    readonly refreshToken: string;
    readonly expiresAt: number;
}

interface CodeExchange {
    readonly code: string;
    readonly redirect_uri: string;
    readonly code_verifier?: string | undefined;
}

export class Logins {
    private readonly codes = new Map<string, PendingCode>();
    private grants: readonly Grant[] = [];

    constructor(private readonly world: World) {}

    // returns the address that the browser opens next
    public accept(user: APIUser, query: URLSearchParams): URL {
        const redirectUri = query.get('redirect_uri') ?? '';
        const scopes = (query.get('scope') ?? '').split(' ').filter((scope) => scope !== '');
        const problem = this.problemWith(query, redirectUri, scopes);
        if (problem !== undefined) {
            const page = `/oauth2/authorize?${query.toString()}`;
            throw setupProblem(`${user.username} can't log in at ${paint.sky(page)}. ${problem}`);
        }

        const code = crypto.randomUUID();
        this.codes.set(code, { user, scopes, redirectUri, challenge: query.get('code_challenge') });
        const callback = new URL(redirectUri);
        callback.searchParams.set('code', code);
        const state = query.get('state');
        if (state !== null) callback.searchParams.set('state', state);
        callback.searchParams.set('iss', 'https://discord.com');
        return callback;
    }

    private problemWith(query: URLSearchParams, redirectUri: string, scopes: readonly string[]): string | undefined {
        if (query.get('client_id') !== this.world.applicationId) return "Its client_id isn't the bot's application.";
        if (query.get('response_type') !== 'code') return "Its response_type isn't 'code'.";
        if (!URL.canParse(redirectUri)) return "Its redirect_uri isn't a URL.";
        if (scopes.length === 0) return "It doesn't ask for a scope.";
        if (scopes.includes('bot')) return "The fake Discord can't add a bot to a server from this page yet.";
        return undefined;
    }

    public exchange(form: CodeExchange): Grant | undefined {
        const pending = this.codes.get(form.code);
        this.codes.delete(form.code);
        if (pending?.redirectUri !== form.redirect_uri) return undefined;
        const { user, scopes, challenge } = pending;
        if (challenge !== null && challenge !== challengeOf(form.code_verifier ?? '')) return undefined;
        return this.issue({ user, scopes });
    }

    // Discord ends the old tokens when it gives out new ones
    public refresh(refreshToken: string): Grant | undefined {
        const old = this.grants.find((grant) => grant.refreshToken === refreshToken);
        if (!old) return undefined;
        this.grants = this.grants.filter((grant) => grant !== old);
        return this.issue(old);
    }

    private issue({ user, scopes }: Consent): Grant {
        const grant: Grant = {
            user,
            scopes,
            accessToken: crypto.randomUUID(),
            refreshToken: crypto.randomUUID(),
            expiresAt: Date.now() + TOKEN_SECONDS * 1000
        };
        this.grants = [...this.grants, grant];
        return grant;
    }

    public revoke(token: string): void {
        const found = this.grants.find((grant) => [grant.accessToken, grant.refreshToken].includes(token));
        // Discord revokes all of the user's tokens for the app when it gets one of them
        this.grants = this.grants.filter(({ user }) => user.id !== found?.user.id);
    }

    // undefined when the bot made the call as itself
    public grantFor({ authorization }: ApiRequest, scope?: string): Grant | undefined {
        if (!authorization?.startsWith(BEARER)) return undefined;
        const token = authorization.slice(BEARER.length);
        const grant = this.grants.find(({ accessToken }) => accessToken === token);
        if (!grant || grant.expiresAt <= Date.now()) throw Refusal.unauthorized();
        if (scope !== undefined && !grant.scopes.includes(scope)) throw Refusal.unauthorized();
        return grant;
    }
}

export function tokenPayload({ accessToken, refreshToken, scopes }: Grant): RESTPostOAuth2AccessTokenResult {
    return {
        token_type: 'Bearer',
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_in: TOKEN_SECONDS,
        scope: scopes.join(' ')
    };
}

function challengeOf(verifier: string): string {
    return createHash('sha256').update(verifier).digest('base64url');
}
