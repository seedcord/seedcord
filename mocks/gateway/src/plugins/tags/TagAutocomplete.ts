import { AutocompleteHandler, AutocompleteRoute, Plugin } from '@seedcord/gateway';

import type { Tags } from './Tags';

@AutocompleteRoute('tag')
export class TagAutocomplete extends AutocompleteHandler<'tag'> {
    public async execute(): Promise<void> {
        const tags = Plugin.of<Tags>(this);
        await this.match({
            name: async (typed, respond) => {
                const names = await tags.namesStartingWith(typed);
                await respond(names.map((name) => ({ name, value: name })));
            }
        });
    }
}
