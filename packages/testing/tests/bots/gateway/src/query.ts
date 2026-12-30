import { pbkdf2 } from 'node:crypto';
import { promisify } from 'node:util';

// WORK_GRACE_MS in the kit's Activity.ts has to be between the times that these two take
const ROUNDS = { quick: 20_000, slow: 500_000 };
const hash = promisify(pbkdf2);

// runs on another thread, like a call to a database
export async function query(speed: keyof typeof ROUNDS): Promise<void> {
    await hash('a', 'b', ROUNDS[speed], 1, 'sha256');
}
