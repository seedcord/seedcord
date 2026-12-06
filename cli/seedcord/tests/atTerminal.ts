// GitHub Actions sets these two. If the suite runs on another CI provider, add its vars here
const CI_VARS = ['CI', 'GITHUB_ACTIONS'] as const;
const COLUMNS = 80;

export function atTerminal(): Disposable {
    const { stdin, stdout } = process;
    const original = { stdin: stdin.isTTY, stdout: stdout.isTTY, columns: stdout.columns };
    const env = CI_VARS.map((name) => [name, process.env[name]] as const);
    stdin.isTTY = true;
    stdout.isTTY = true;
    stdout.columns = COLUMNS;
    for (const name of CI_VARS) Reflect.deleteProperty(process.env, name);
    return {
        [Symbol.dispose]: () => {
            stdin.isTTY = original.stdin;
            stdout.isTTY = original.stdout;
            stdout.columns = original.columns;
            for (const [name, value] of env) if (value !== undefined) process.env[name] = value;
        }
    };
}
