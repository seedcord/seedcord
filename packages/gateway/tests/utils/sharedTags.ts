// nothing here imports the transport package. the tests check that core's bases load on it.
import { AutocompleteRoute, InteractionKind, RegisterInteractionMiddleware, SlashRoute } from '@seedcord/core';
import { AutocompleteHandler, InteractionMiddleware, SlashHandler } from '@seedcord/core/handlers';
import { Plugin } from '@seedcord/core/plugin';

declare module '@seedcord/core' {
    interface SlashRegistry {
        sharedtag: {
            options: { name: { kind: 'string'; required: true; autocomplete: true } };
            cache: undefined;
        };
    }
}

@SlashRoute('sharedtag')
class SharedTagHandler extends SlashHandler<'sharedtag'> {
    public async execute(): Promise<void> {
        const name = this.options.getString('name');
        const text = Plugin.of<SharedTags>(this).find(name);
        await this.reply(`${this.user.username}: ${text ?? `no tag ${name}`}`);
    }
}

@AutocompleteRoute('sharedtag')
class SharedTagAutocomplete extends AutocompleteHandler<'sharedtag'> {
    public async execute(): Promise<void> {
        const tags = Plugin.of<SharedTags>(this);
        await this.match({
            name: (typed, respond) => respond(tags.startingWith(typed).map((name) => ({ name, value: name })))
        });
    }
}

@RegisterInteractionMiddleware({ kinds: [InteractionKind.Slash] })
class SharedTagAudit extends InteractionMiddleware<InteractionKind.Slash> {
    public execute(): void {
        Plugin.of<SharedTags>(this).seen.push(`${this.route}:${this.user.id}`);
    }
}

export class SharedTags extends Plugin {
    public override readonly contributes = [SharedTagHandler, SharedTagAutocomplete, SharedTagAudit];

    public readonly seen: string[] = [];
    private readonly tags = new Map([
        ['hello', 'hi there'],
        ['help', 'read the guide']
    ]);

    public find(name: string): string | undefined {
        return this.tags.get(name);
    }

    public startingWith(typed: string): string[] {
        return this.tags
            .keys()
            .filter((name) => name.startsWith(typed))
            .toArray();
    }
}
