import { resolve } from 'node:path';

// on windows, vite and chokidar give every path with forward slashes
export function hostPath(vitePath: string): string {
    return resolve(vitePath);
}
