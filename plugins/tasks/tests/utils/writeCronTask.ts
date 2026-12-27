import { writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function writeCronTask(folder: string, key: string, pattern: string): Promise<void> {
    await writeFile(
        path.join(folder, 'Changed.ts'),
        [
            "import { RegisterTask } from '#src/decorators/RegisterTask';",
            "import { Task } from '#src/Task';",
            `@RegisterTask('${pattern}', { key: '${key}' })`,
            'export class Changed extends Task {',
            '    public async execute(): Promise<void> {}',
            '}'
        ].join('\n')
    );
}
