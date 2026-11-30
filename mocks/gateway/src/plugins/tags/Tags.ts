import { Plugin } from '@seedcord/gateway';

import { SaveTagCommand } from './SaveTagCommand';
import { SaveTagHandler } from './SaveTagHandler';
import { TagAutocomplete } from './TagAutocomplete';
import { TagCommand } from './TagCommand';
import { TagHandler } from './TagHandler';

const MAX_CHOICES = 25;

const keyOf = (name: string): string => name.toLowerCase();

export class Tags extends Plugin {
    public override readonly contributes = [TagCommand, TagHandler, TagAutocomplete, SaveTagCommand, SaveTagHandler];

    private readonly tags = this.kv.collection<string>('tag');

    public find(name: string): Promise<string | undefined> {
        return this.tags.get(keyOf(name));
    }

    public save(name: string, text: string): Promise<void> {
        return this.tags.set(keyOf(name), text);
    }

    public async namesStartingWith(typed: string): Promise<string[]> {
        const names = await Array.fromAsync(this.tags.entries(), ([name]) => name);
        return names.filter((name) => name.startsWith(keyOf(typed))).slice(0, MAX_CHOICES);
    }
}
