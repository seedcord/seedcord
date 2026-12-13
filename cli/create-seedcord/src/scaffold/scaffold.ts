import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { isPrerelease } from '#cli/version';
import { gitPlanFrom, probeGit } from '#scaffold/git';
import { claimTarget } from '#scaffold/target';
import { buildContext } from '#template/context';
import { copyStarters, renderTemplates } from '#template/render';

import type { PackageManager } from '#cli/PackageManager';
import type { StepLabel, StepUi } from '#cli/steps';
import type { GitPlan } from '#scaffold/git';
import type { ScaffoldAnswers, TemplateContext } from '#template/context';
import type { ResolvedCommand } from 'package-manager-detector';

// the resolved string is a warning worth printing
export type CommandRunner = (command: string, args: string[], cwd: string) => Promise<string | null>;

export interface ScaffoldInput {
    target: string;
    templatesRoot: string;
    startersRoot: string;
    answers: ScaffoldAnswers;
    manager: PackageManager;
    steps: StepUi;
}

interface DependencyOutcome {
    pending: ResolvedCommand[];
    notices: string[];
    failed: boolean;
}

export type ScaffoldResult = { failures: readonly unknown[] } & (
    | { created: false }
    | ({ created: true } & DependencyOutcome)
);

interface ScaffoldJob extends ScaffoldInput {
    readonly failures: unknown[];
}

// a peer gets the major that seedcord supports, otherwise a new major on npm fails the peer check in a new bot
const DEV_PACKAGES = [
    '@seedcord/eslint-config',
    '@seedcord/tsconfig',
    // @seedcord/tsconfig sets types: ['node']
    '@types/node',
    // @seedcord/eslint-config takes this as a required peer
    'eslint@10',
    // eslint reads eslint.config.ts through jiti
    'jiti',
    'prettier',
    'seedcord',
    // typescript-eslint 8 caps typescript below 6.1
    'typescript@~6.0',
    'vite@8'
];
const EDGE_DEV_PACKAGES = ['cf', '@cloudflare/vite-plugin@2'];
// the starters import ButtonStyle and TextInputStyle from discord-api-types
const SHARED_PACKAGES = ['@discordjs/builders@1', 'discord-api-types', 'envapt@9'];

const NEXT_TAGGED_PACKAGES = new Set(['seedcord', '@seedcord/gateway', '@seedcord/http']);

function runtimePackages({ isGateway }: TemplateContext): string[] {
    const transport = isGateway ? ['@seedcord/gateway', 'discord.js@14'] : ['@seedcord/http'];
    return [...transport, ...SHARED_PACKAGES];
}

function devPackages({ isEdge }: TemplateContext): string[] {
    return isEdge ? [...DEV_PACKAGES, ...EDGE_DEV_PACKAGES] : DEV_PACKAGES;
}

function withReleaseTag(name: string): string {
    return isPrerelease && NEXT_TAGGED_PACKAGES.has(name) ? `${name}@next` : name;
}

// cf is in the first add since bun runs the project's postinstall after every one
function addCommands(manager: PackageManager, context: TemplateContext): ResolvedCommand[] {
    return [
        manager.add(devPackages(context).map(withReleaseTag), true),
        manager.add(runtimePackages(context).map(withReleaseTag), false)
    ];
}

async function writeTree(target: string, files: { path: string; contents: string }[]): Promise<void> {
    for (const file of files) {
        const destination = join(target, file.path);
        await mkdir(dirname(destination), { recursive: true });
        await writeFile(destination, file.contents, 'utf8');
    }
}

// a throw here would cut the summary in index.ts short
async function succeeded(job: ScaffoldJob, label: StepLabel, work: () => Promise<unknown>): Promise<boolean> {
    try {
        await job.steps.run(label, work);
        return true;
    } catch (error: unknown) {
        // StepUi has already printed the failure
        job.failures.push(error);
        return false;
    }
}

async function gitNoticeFor(input: ScaffoldJob, run: CommandRunner, plan: GitPlan): Promise<string | null> {
    if (!plan.init) {
        input.steps.skip('git');
        return plan.notice;
    }

    const committed = await succeeded(input, 'git', async () => {
        await run('git', ['init'], input.target);
        await run('git', ['add', '.'], input.target);
        await run('git', ['commit', '-m', 'chore: create seedcord bot'], input.target);
    });

    return committed ? plan.notice : 'The project is complete and uncommitted.';
}

async function formatAndWriteTypes(
    job: ScaffoldJob,
    run: CommandRunner,
    { isEdge }: TemplateContext
): Promise<boolean> {
    const { manager, target } = job;
    const format = manager.exec(['prettier', '--write', '.']);
    const codegen = manager.exec(['seedcord', 'codegen']);

    const formatted = await succeeded(job, 'format', () => run(format.command, format.args, target));
    const generated = await succeeded(job, 'types', async () => {
        await run(codegen.command, codegen.args, target);
        if (!isEdge) return;

        // pnpm and npm skip the project's postinstall on an add
        const bindingTypes = manager.exec(['cf', 'workers', 'types']);
        await run(bindingTypes.command, bindingTypes.args, target);
    });

    return formatted && generated;
}

async function setUpDependencies(
    input: ScaffoldJob,
    run: CommandRunner,
    context: TemplateContext
): Promise<DependencyOutcome> {
    const { answers, manager, steps, target } = input;

    const adds = addCommands(manager, context);
    const commands = answers.install ? adds : adds.map((add) => manager.lockfileOnly(add));

    const notices: string[] = [];
    const added = await succeeded(input, 'deps', async () => {
        for (const { command, args } of commands) {
            const warning = await run(command, args, target);
            if (warning !== null) notices.push(warning);
        }
    });

    // npx and bun x fetch a missing binary from the registry
    if (!added || !answers.install) {
        steps.skip('format');
        steps.skip('types');
        return { pending: added ? [manager.install()] : adds, notices, failed: !added };
    }

    return { pending: [], notices, failed: !(await formatAndWriteTypes(input, run, context)) };
}

// scaffold deletes this directory when writing fails; every step after it keeps the tree
async function writeProject(input: ScaffoldJob, context: TemplateContext, existed: boolean): Promise<boolean> {
    const written = await succeeded(input, 'files', async () => {
        await mkdir(input.target, { recursive: true });
        const files = await Promise.all([
            renderTemplates(input.templatesRoot, context),
            copyStarters(input.startersRoot, context)
        ]);
        await writeTree(input.target, files.flat());
    });

    if (!written) {
        await rm(input.target, { recursive: true, force: true });
        // claimTarget refuses a non-empty target
        if (existed) await mkdir(input.target, { recursive: true });
    }

    return written;
}

export async function scaffold(input: ScaffoldInput, run: CommandRunner): Promise<ScaffoldResult> {
    const { existed } = claimTarget(input.target);

    // execFile rejects when cwd does not exist
    const parent = dirname(input.target);
    await mkdir(parent, { recursive: true });

    const job: ScaffoldJob = { ...input, failures: [] };
    const plan = gitPlanFrom(await probeGit(parent), input.answers.git);
    const context = buildContext(input.answers, { developerUsername: plan.developerUsername, manager: input.manager });
    if (!(await writeProject(job, context, existed))) return { created: false, failures: job.failures };

    const outcome = await setUpDependencies(job, run, context);
    const gitNotice = await gitNoticeFor(job, run, plan);

    return {
        created: true,
        failures: job.failures,
        ...outcome,
        notices: gitNotice === null ? outcome.notices : [...outcome.notices, gitNotice]
    };
}
