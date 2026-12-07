import { isCI } from './isCI';

export function isInteractive(): boolean {
    return (
        process.stdin.isTTY === true &&
        process.stdout.isTTY === true &&
        // a pty can report zero columns
        process.stdout.columns > 0 &&
        // some CI fakes a TTY
        !isCI()
    );
}
