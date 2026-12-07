import { resolve } from 'node:path';
import process from 'node:process';

import { DISCORD_URL, PRODUCTION_SITES } from '@seedcord/brand';
import { Prompter, StateFolder, unlessCancelled, UsageConsent, UsageRun } from '@seedcord/cli-prompts';
import { paint } from '@seedcord/errors';
import { isInteractive } from '@seedcord/utils/internal';

import ownPackage from '#package' with { type: 'json' };

import { helpText } from '#cli/help';
import { inviteUrl } from '#cli/invite';
import { messageOf } from '#cli/messageOf';
import { CreateOutput } from '#cli/output';
import { PackageManager } from '#cli/PackageManager';
import { parseInput, wantsHelp, wantsVerbose, wantsVersion } from '#cli/parseInput';
import { recordingFailures, STEP_LABELS } from '#cli/steps';
import { dashboardToggles, nextSteps, pendingNotice, reproducingCommand } from '#cli/summary';
import { version } from '#cli/version';
import { runFlow } from '#interview/runFlow';
import { STEPS } from '#interview/steps';
import { missingNotice, probeCloudflared } from '#scaffold/cloudflared';
import { createExecRunner } from '#scaffold/exec';
import { scaffold } from '#scaffold/scaffold';
import { capabilitiesOf, requireScaffoldAnswers, runtimeOf } from '#template/context';

import type { FlowMode } from '#interview/runFlow';
import type { ScaffoldAnswers } from '#template/context';
import type { ResolvedCommand } from 'package-manager-detector';

// dist/index.mjs and src/index.ts are both one level under the package root
const TEMPLATES = resolve(import.meta.dirname, '../templates');
const STARTERS = resolve(import.meta.dirname, '../starters');

function flowMode(interactive: boolean, output: CreateOutput): FlowMode {
    if (!interactive) return { interactive: false };

    return { interactive: true, prompter: new Prompter(), onAnswer: (label, shown) => output.answer(label, shown) };
}

async function askAboutUsage(usage: UsageRun, answers: ScaffoldAnswers, output: CreateOutput): Promise<void> {
    usage.describeProject({ transport: answers.transport, runtime: runtimeOf(answers), plugins: [] });
    // create-seedcord asks the full question because most people start with it
    await usage.ask('prompt', output);
}

async function main(output: CreateOutput, usage: UsageRun, argv: string[]): Promise<void> {
    const interactive = isInteractive();
    if (interactive) output.header();

    const answers = requireScaffoldAnswers(await runFlow(STEPS, parseInput(argv), flowMode(interactive, output)));
    await askAboutUsage(usage, answers, output);
    const target = resolve(process.cwd(), answers.directory);
    const manager = PackageManager.running();

    if (interactive) output.line();

    const result = await scaffold(
        {
            target,
            templatesRoot: TEMPLATES,
            startersRoot: STARTERS,
            answers,
            manager,
            steps: recordingFailures(interactive ? output.stepRows() : output.plainSteps(), (error) =>
                usage.recordError(error)
            )
        },
        createExecRunner({ verbose: wantsVerbose(argv), color: Boolean(process.stdout.isTTY) })
    );

    if (!result.created) {
        output.nothingCreated();
        process.exitCode = 1;
        return;
    }

    for (const notice of result.notices) output.warn(notice);

    if (interactive) {
        await reportOutcome(output, answers, manager, result.pending);
    } else {
        const notice = pendingNotice(result.pending);
        if (notice !== null) output.warn(notice);
    }

    // a wrapper chaining `&& cd my-bot && pnpm dev` has to stop here
    if (result.failed) process.exitCode = 1;
}

async function reportOutcome(
    output: CreateOutput,
    answers: ScaffoldAnswers,
    manager: PackageManager,
    pending: readonly ResolvedCommand[]
): Promise<void> {
    if (answers.transport === 'http' && !(await probeCloudflared())) {
        output.warn(missingNotice(process.platform));
    }

    const toggles = dashboardToggles(capabilitiesOf(answers));
    if (toggles.length > 0) {
        output.line();
        output.row('intents', toggles);
    }

    output.line();
    output.row('next', nextSteps(answers, { manager, pending }));
    output.line();

    const invite = inviteUrl(answers.token);
    if (invite !== null) output.row('invite', [paint.sky(invite)]);

    // powershell and cmd split a command wrapped with a trailing `\`
    output.row('again', [paint.bold(reproducingCommand(answers, manager.name))]);
    output.row('guide', [paint.sky(PRODUCTION_SITES.guide.url)]);
    output.row('discord', [paint.sky(DISCORD_URL)]);
    output.line();
    output.line(
        paint.mute(
            `A star on GitHub helps more people find seedcord: ${ownPackage.repository.url.replace(/\.git$/, '')}`
        )
    );
    output.line();
}

async function create(argv: string[]): Promise<void> {
    const output = new CreateOutput([...STEPS.map((step) => step.label), ...STEP_LABELS]);
    const usage = new UsageRun(new UsageConsent(StateFolder.forUser({ warn: (message) => output.warn(message) })), {
        command: 'create',
        version
    });

    try {
        await unlessCancelled(output, () => main(output, usage, argv));
    } catch (error) {
        usage.recordError(error);
        output.fail(messageOf(error));

        // with exitCode, node exits after a piped stdout writes the lines above. process.exit would end the process first
        process.exitCode = 1;
    }

    await usage.finish();
}

const argv = process.argv.slice(2);

if (wantsHelp(argv)) process.stdout.write(`${helpText()}\n`);
else if (wantsVersion(argv)) process.stdout.write(`${version}\n`);
else await create(argv);
