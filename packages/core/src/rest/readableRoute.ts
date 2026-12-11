// Routes.user('@me') and Routes.webhookMessage(id, token, '@original') write the @ as %40.
// without this, a hand-written /users/@me and Routes.user('@me') give two different route strings
export function readableRoute(route: string): string {
    return route.replaceAll('%40', '@');
}
