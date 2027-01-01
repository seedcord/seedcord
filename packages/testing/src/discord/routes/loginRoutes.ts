import { HttpStatus } from '@seedcord/utils/internal/http';
import { pick } from 'es-toolkit/object/pick';
import { z } from 'zod';

import { applicationPayload } from '#src/discord/application';
import { tokenPayload } from '#src/discord/Logins';
import { memberPayload } from '#src/discord/payloads';
import { Refusal } from '#src/discord/Refusal';
import { requestBody } from '#src/discord/spec/requestBody';

import { route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { Grant } from '#src/discord/Logins';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type { RESTPutAPICurrentUserApplicationRoleConnectionJSONBody } from 'discord-api-types/v10';

const ROLE_CONNECTION = '/users/@me/applications/:app/role-connection';

const credentials = z.object({ client_id: z.string().optional(), client_secret: z.string().optional() });
const tokenForm = z.discriminatedUnion('grant_type', [
    z.object({
        grant_type: z.literal('authorization_code'),
        code: z.string(),
        redirect_uri: z.string(),
        code_verifier: z.string().optional()
    }),
    z.object({ grant_type: z.literal('refresh_token'), refresh_token: z.string() })
]);
const revokeForm = z.object({ token: z.string() });
const roleConnection = requestBody<RESTPutAPICurrentUserApplicationRoleConnectionJSONBody>(
    'UpdateApplicationUserRoleConnectionRequest'
);

export function loginRoutes({ world, logins, clientSecret }: RouteContext): Route[] {
    const roleConnections = new Map<string, RESTPutAPICurrentUserApplicationRoleConnectionJSONBody>();

    const isApp = ({ authorization, body }: ApiRequest): boolean => {
        if (authorization !== null) return authorization === `Basic ${btoa(`${world.applicationId}:${clientSecret}`)}`;
        const { client_id: id, client_secret: secret } = credentials.parse(body ?? {});
        return id === world.applicationId && secret === clientSecret;
    };
    const requireApp = (request: ApiRequest): void => {
        if (isApp(request)) return;
        const hint = "The client id or the client secret isn't the one of this bot's application.";
        throw new OAuthRefusal(HttpStatus.Unauthorized, 'invalid_client', hint);
    };
    const asUser = (request: ApiRequest, scope?: string): Grant => {
        const grant = logins.grantFor(request, scope);
        if (!grant) throw Refusal.unauthorized();
        return grant;
    };

    return [
        route('GET', '/oauth2/authorize', (request) => {
            // accept() skips parameters like prompt because they only change how the page looks
            request.skipParams(...request.query.keys());
            return Response.redirect(logins.accept(world.caller.user, request.query));
        }),
        route('POST', '/oauth2/token', (request) => {
            requireApp(request);
            const form = tokenForm.safeParse(request.body);
            if (!form.success) {
                const hint = 'Send a form with grant_type, and with code and redirect_uri or with refresh_token.';
                throw new OAuthRefusal(HttpStatus.BadRequest, 'invalid_request', hint);
            }
            const { data } = form;
            const [grant, hint] =
                data.grant_type === 'refresh_token'
                    ? [
                          logins.refresh(data.refresh_token),
                          'The bot already used or revoked that refresh token, or it never got it.'
                      ]
                    : [
                          logins.exchange(data),
                          'The code is wrong or already used, or the redirect_uri or the code_verifier is another one than in the login url.'
                      ];
            if (!grant) throw new OAuthRefusal(HttpStatus.BadRequest, 'invalid_grant', hint);
            return tokenPayload(grant);
        }),
        route('POST', '/oauth2/token/revoke', (request) => {
            requireApp(request);
            logins.revoke(revokeForm.parse(request.body).token);
            return {};
        }),
        route('GET', '/oauth2/@me', (request) => {
            const { user, scopes, expiresAt } = asUser(request);
            return {
                application: pick(applicationPayload(world), ['id', 'name', 'icon', 'description']),
                expires: new Date(expiresAt).toISOString(),
                scopes,
                ...(scopes.includes('identify') && { user })
            };
        }),
        route('GET', '/users/@me/guilds/:guild/member', (request) => {
            const { user } = asUser(request, 'guilds.members.read');
            return memberPayload(world.member(world.guild(request.param('guild')), user.id));
        }),
        route('GET', '/users/@me/connections', (request) => {
            asUser(request, 'connections');
            return [];
        }),
        route('GET', ROLE_CONNECTION, (request) => {
            const { user } = asUser(request, 'role_connections.write');
            return roleConnections.get(user.id) ?? { metadata: {} };
        }),
        route('PUT', ROLE_CONNECTION, (request) => {
            const { user } = asUser(request, 'role_connections.write');
            const connection = request.parse(roleConnection);
            roleConnections.set(user.id, connection);
            return connection;
        })
    ];
}

// the body only has `error` because Discord follows the OAuth2 standard on these routes
class OAuthRefusal extends Refusal {
    constructor(status: Refusal['status'], error: string, hint: string) {
        super(status, 0, error, { hint });
    }

    public override toJSON(): object {
        return { error: this.message };
    }
}
