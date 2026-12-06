import { PRODUCTION_SITES } from '@seedcord/brand';
import { paint } from '@seedcord/errors';

import { formatEvent } from './UsageReport';

import type { Prompter } from '#src/Prompter';
import type { UsageConsent } from './UsageConsent';
import type { UsageReport } from './UsageReport';

export const SEE_WHAT_GETS_SENT = `See what gets sent at ${paint.sky(PRODUCTION_SITES.guide.at('tooling/telemetry'))}.`;

export function consentNote(): readonly string[] {
    return [
        `Want to help make seedcord better? Run ${paint.bold('seedcord telemetry enable')} to share anonymous usage data.`,
        SEE_WHAT_GETS_SENT
    ];
}

// the machine id is null in the preview because the CLI makes one only after a yes
export async function askForConsent(prompter: Prompter, consent: UsageConsent, report: UsageReport): Promise<boolean> {
    const answer = await prompter.select({
        message: [
            'Help make seedcord better?',
            'Anonymous usage data shows us which errors people run into, so we can fix the common ones first. Each command would send something like this:',
            formatEvent(report.preview()),
            `It ${paint.italic('never')} includes your code, paths, tokens, or Discord ids. ${SEE_WHAT_GETS_SENT}`,
            `Turn it off any time with ${paint.bold('seedcord telemetry disable')}.`
        ].join('\n'),
        choices: [
            { value: 'no', label: 'No thanks' },
            { value: 'yes', label: 'Yes, share anonymous usage data' }
        ]
    });
    const accepted = answer === 'yes';
    consent.answer(accepted);
    return accepted;
}
