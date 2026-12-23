import createConfig from '@seedcord/eslint-config';
import { proseConfig } from '@seedcord/prose';

export default createConfig({
    tsconfigRootDir: import.meta.dirname,
    relativeImports: 'parent',
    generalIgnores: ['tests/mock/**', 'tests/mock-base/**'],
    userConfigs: [
        ...proseConfig,
        {
            rules: {
                'no-console': 'off'
            }
        }
    ]
});
