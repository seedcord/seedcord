import { releaseSites } from '@seedcord/brand';
import { paint } from '@seedcord/errors';

// a prerelease links the next guide because production doesn't have this page until the release ships
export function seeWhatGetsSent(version: string): string {
    return `See what gets sent at ${paint.sky(releaseSites(version).guide.at('tooling/telemetry'))}.`;
}
