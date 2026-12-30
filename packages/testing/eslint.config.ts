import createConfig from '@seedcord/eslint-config';
import { proseConfig } from '@seedcord/prose';

export default createConfig({
    tsconfigRootDir: import.meta.dirname,
    relativeImports: 'parent',
    generalIgnores: ['**/seedcord-gen.ts'],
    userConfigs: [
        ...proseConfig,
        {
            // this package's #src alias doesn't work in a bot because each bot is a project of its own
            files: ['tests/bots/**/*.ts'],
            rules: { 'no-restricted-imports': 'off' }
        },
        {
            // most numbers here are one more than a limit of Discord's
            files: ['tests/discord/parity/**/*.ts'],
            rules: { 'no-magic-numbers': 'off' }
        }
    ]
});
