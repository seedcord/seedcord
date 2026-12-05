import { parseArgs } from 'node:util';

import { checkTarget } from './check';
import { MAX_COMPONENTS, MAX_ITEMS_ACROSS_GALLERIES, MAX_JSON_BYTES } from './limits';

import type { CheckInput, CheckResult } from './check';

interface CommandInput extends CheckInput {
    colorDepth: number;
}

interface CommandResult {
    output: string;
    exitCode: number;
}

const EXIT: Readonly<Record<CheckResult['status'], { code: number; meaning: string }>> = {
    pass: { code: 0, meaning: 'every target passes' },
    fail: { code: 1, meaning: 'a target fails a check' },
    unreadable: { code: 2, meaning: "a target can't be read, or the command is wrong" }
};

const plurals = new Intl.PluralRules('en');

const BIN = 'discord-component-embed';
const USAGE = `${BIN} check <file or url>...`;

type Row = readonly [string, string];

const TARGETS: readonly Row[] = [
    ['embed.json', 'a JSON payload, measured as written'],
    ['dist/post.html', 'a page from your build, checked through its <script> or <link>'],
    ['https://materwelon.dev', "a live page, fetched with Discord's crawler user agent"],
    ['https://materwelon.dev/embed.json', 'a URL that answers with JSON, checked as the payload']
];

const EXIT_CODES: readonly Row[] = Object.values(EXIT).map(({ code, meaning }) => [String(code), meaning]);

const EXAMPLES = [`${BIN} check embed.json`, `${BIN} check dist/blog/*.html`, `${BIN} check https://materwelon.dev`];

// hex copied from cli/seedcord/src/ui/palette.ts
const PALETTE = {
    accent: { hex: '#7dcfff', ansi: 36 },
    good: { hex: '#9ece6a', ansi: 32 },
    bad: { hex: '#f7768e', ansi: 31 },
    warn: { hex: '#e0af68', ansi: 33 },
    muted: { hex: '#9aa0b3', ansi: 90 }
} as const;

// node's getColorDepth returns 1, 4, 8, or 24. 1 means monochrome
const TRUECOLOR_DEPTH = 24;
const BASIC_COLOR_DEPTH = 4;

type Tone = keyof typeof PALETTE;
type Paint = (tone: Tone, text: string) => string;

export async function runCheckCommand(args: readonly string[], input: CommandInput): Promise<CommandResult> {
    const { tokens } = parseArgs({
        args: [...args],
        allowPositionals: true,
        strict: false,
        tokens: true,
        options: { help: { type: 'boolean', short: 'h' } }
    });

    const paint = painter(input.colorDepth);
    const flags = tokens.flatMap((token) => (token.kind === 'option' ? [token] : []));
    const isHelp = (flag: (typeof flags)[number]): boolean => flag.name === 'help' && flag.value === undefined;
    const unknown = flags.find((flag) => !isHelp(flag));
    if (unknown) {
        const written = unknown.value === undefined ? unknown.rawName : `${unknown.rawName}=${unknown.value}`;
        return misuse(`${BIN} doesn't take ${written}.`, paint);
    }
    if (flags.some(isHelp)) return { output: help(paint), exitCode: 0 };

    const [command, ...targets] = tokens.flatMap((token) => (token.kind === 'positional' ? [token.value] : []));
    if (command === undefined) return misuse(`${BIN} needs a command.`, paint);
    if (command !== 'check') return misuse(`${BIN} doesn't have a ${command} command.`, paint);
    if (targets.length === 0) return misuse('check needs a file or a URL.', paint);

    const checked = await Promise.all(
        targets.map(async (target) => ({ target, result: await checkTarget(target, input) }))
    );
    const statuses = checked.map(({ result }) => result.status);
    const blocks = checked.map(({ target, result }) => report(target, result, paint));
    const footer = checked.length > 1 ? [tally(statuses, paint)] : [];

    return {
        output: [...blocks, ...footer].join('\n'),
        exitCode: Math.max(...statuses.map((status) => EXIT[status].code))
    };
}

function misuse(problem: string, paint: Paint): CommandResult {
    const output = lines(
        paint('bad', problem),
        '',
        `${paint('accent', 'Usage:')} ${USAGE}`,
        `Run ${BIN} --help for the details.`
    );
    return { output, exitCode: EXIT.unreadable.code };
}

function help(paint: Paint): string {
    const heading = (title: string): string => paint('accent', title);
    return lines(
        `${heading('Usage:')} ${USAGE}`,
        '',
        "Checks Discord component embeds against Discord's rules. Pass as many targets as you like.",
        '',
        heading('Targets'),
        ...table(TARGETS, paint),
        '',
        heading('Exit codes'),
        ...table(EXIT_CODES, paint),
        '',
        heading('Examples'),
        ...EXAMPLES.map((example) => `  ${example}`)
    );
}

function table(rows: readonly Row[], paint: Paint): string[] {
    const width = Math.max(...rows.map(([left]) => left.length));
    return rows.map(([left, right]) => `  ${left.padEnd(width)}  ${paint('muted', right)}`);
}

function painter(colorDepth: number): Paint {
    if (colorDepth >= TRUECOLOR_DEPTH) {
        return (tone, text) => `\u001B[38;2;${rgb(PALETTE[tone].hex)}m${text}\u001B[39m`;
    }
    if (colorDepth >= BASIC_COLOR_DEPTH) {
        return (tone, text) => `\u001B[${String(PALETTE[tone].ansi)}m${text}\u001B[39m`;
    }
    return (_tone, text) => text;
}

function rgb(hex: string): string {
    return hex
        .matchAll(/[\da-f]{2}/g)
        .map(([pair]) => String(Number.parseInt(pair, 16)))
        .toArray()
        .join(';');
}

function report(target: string, result: CheckResult, paint: Paint): string {
    if (result.status === 'pass') {
        const usage = [
            `${String(result.bytes)} of ${String(MAX_JSON_BYTES)} bytes`,
            `${String(result.components)} of ${String(MAX_COMPONENTS)} components`,
            `${String(result.galleryItems)} of ${String(MAX_ITEMS_ACROSS_GALLERIES)} gallery items`
        ].join(' · ');
        return lines(`${paint('good', '✔')} ${target}`, `  ${paint('muted', usage)}`, ...warnings(result, paint));
    }

    if (result.status === 'unreadable') {
        return lines(`${paint('warn', '✘')} ${target}  ${paint('warn', 'unreadable')}`, `  ${result.reason}`);
    }

    const { length } = result.problems;
    const count = `${String(length)} ${plurals.select(length) === 'one' ? 'problem' : 'problems'}`;
    const hint = result.hint === undefined ? [] : [`  ${paint('muted', result.hint)}`];
    return lines(
        `${paint('bad', '✘')} ${target}  ${paint('bad', count)}`,
        ...result.problems.map((problem, index) => numbered(index + 1, problem, paint)),
        ...hint,
        ...warnings(result, paint)
    );
}

function warnings({ warnings: each = [] }: { warnings?: string[] }, paint: Paint): string[] {
    return each.map((warning) => `  ${paint('warn', '!')} ${warning}`);
}

// ComponentEmbedError puts the path on the lines after the message
function numbered(position: number, problem: string, paint: Paint): string {
    const [message = '', ...where] = problem.split('\n');
    const label = `${String(position)}. `;
    const indent = ' '.repeat(label.length + 2);
    return [`  ${label}${message}`, ...where.map((line) => `${indent}${paint('muted', line)}`)].join('\n');
}

const TALLY = [
    ['pass', 'passed', 'good'],
    ['fail', 'failed', 'bad'],
    ['unreadable', 'unreadable', 'warn']
] as const satisfies readonly (readonly [CheckResult['status'], string, Tone])[];

function tally(statuses: readonly CheckResult['status'][], paint: Paint): string {
    const parts = TALLY.flatMap(([status, word, tone]) => {
        const amount = statuses.filter((each) => each === status).length;
        return amount === 0 ? [] : [paint(tone, `${String(amount)} ${word}`)];
    });
    return lines(parts.join(', '));
}

function lines(...each: string[]): string {
    return each.map((line) => `${line}\n`).join('');
}
