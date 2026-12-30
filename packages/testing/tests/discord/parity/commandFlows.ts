import { commandPath } from './refusals';

import type { Flow } from './flows';

export const commandFlows: Record<string, Flow> = {
    commands: async (step, ids) => {
        const path = commandPath(ids);
        const hidden = { default_member_permissions: '0' };
        const slash = { ...hidden, name: 'testing-parity', description: 'a' };
        const id = await step('POST', path, slash);
        await step('POST', path, { ...slash, description: 'same name' });
        await step('PATCH', `${path}/${id}`, { options: [{ type: 3, name: 'a', description: 'a', required: true }] });
        await step('GET', `${path}/${id}`);
        await step('DELETE', `${path}/${id}`);
        const menu = await step('POST', path, { ...hidden, name: 'Testing parity', type: 2 });
        await step('DELETE', `${path}/${menu}`);
        await step('PUT', path, [slash, slash]);
        await step('PUT', path, [slash, { ...slash, name: 'testing-parity-2' }]);
        await step('GET', path);
        await step('PUT', path, []);
        await step('GET', path);
    },
    'null for the options and choices of a command': async (step, ids) => {
        const slash = { default_member_permissions: '0', name: 'testing-parity', description: 'a' };
        await step('PUT', commandPath(ids), [{ ...slash, options: null }]);
        const option = { type: 3, name: 'a', description: 'a', choices: null };
        await step('PUT', commandPath(ids), [{ ...slash, options: [option] }]);
        await step('PUT', commandPath(ids), []);
    },
    'too many commands': async (step, ids) => {
        const path = commandPath(ids);
        const menus = Array.from({ length: 16 }, (_, index) => ({
            default_member_permissions: '0',
            name: `Testing parity ${String(index)}`,
            type: 2
        }));
        await step('PUT', path, menus);
        await step('PUT', path, menus.slice(1));
        await step('POST', path, menus[0]);
        await step('PUT', path, []);
    }
};
