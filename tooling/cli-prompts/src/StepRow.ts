import { paint } from '@seedcord/errors';

import { formatDuration } from './formatDuration';
import { Spinner } from './Spinner';
import { USAGE_ANSWER_LABEL } from './usage/UsageRun';

interface StepRowOptions {
    readonly write: (text: string) => void;
    readonly label: string;
    readonly labelWidth: number;
    readonly animate: boolean;
}

interface StepEnd {
    readonly lines: readonly string[];
    readonly note?: string | undefined;
}

interface StepEnding<Result> {
    readonly done: (result: Result) => StepEnd;
    readonly linesUnderFailure: (error: unknown) => readonly string[];
}

// six characters fit any time formatDuration writes under 1000s
const TIME_WIDTH = 6;
const DONE_MARK = paint.mint(paint.check);

export class StepRow {
    private startedAt = 0;
    private spinner: Spinner | undefined;

    constructor(private readonly options: StepRowOptions) {}

    public static labelWidth(labels: readonly string[]): number {
        return Math.max(USAGE_ANSWER_LABEL.length, ...labels.map((label) => label.length));
    }

    public static answered(label: string, labelWidth: number, shown: string): string {
        return StepRow.row(DONE_MARK, label, labelWidth, shown);
    }

    // padStart because each step's duration is right-aligned in this column
    public static inTimeColumn(text: string): string {
        return text.padStart(TIME_WIDTH);
    }

    public async run<Result>(task: () => Promise<Result>, ending: StepEnding<Result>): Promise<Result> {
        this.start();

        let result: Result;
        try {
            result = await task();
        } catch (error: unknown) {
            this.finish(paint.coral(paint.cross), ending.linesUnderFailure(error));
            throw error;
        }

        let end: StepEnd;
        try {
            end = ending.done(result);
        } catch (error: unknown) {
            this.spinner?.stop();
            throw error;
        }

        this.finish(DONE_MARK, end.lines, end.note);
        return result;
    }

    public printAbove(line: string): void {
        if (this.spinner) this.spinner.printAbove(`  ${line}`);
        else this.options.write(`  ${line}\n`);
    }

    private start(): void {
        this.startedAt = performance.now();
        if (this.options.animate) {
            this.spinner = Spinner.start(this.options.write, (frame) => this.line(paint.sky(frame)));
        }
    }

    private finish(mark: string, lines: readonly string[], note?: string): void {
        this.spinner?.stop();
        this.options.write(`${this.line(mark, note)}\n`);
        for (const line of lines) this.options.write(`      ${paint.mute('│')} ${line}\n`);
    }

    private static row(mark: string, label: string, labelWidth: number, value: string): string {
        return `${mark} ${label.padEnd(labelWidth)}  ${value}`;
    }

    private line(mark: string, note?: string): string {
        const { label, labelWidth } = this.options;
        const time = paint.mute(StepRow.inTimeColumn(formatDuration(performance.now() - this.startedAt)));
        const tail = note ? `  ${note}` : '';
        return `  ${StepRow.row(mark, label, labelWidth, time)}${tail}`;
    }
}
