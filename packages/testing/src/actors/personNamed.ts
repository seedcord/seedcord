import { setupProblem } from '#src/setupProblem';

import { isTextOrHas, wrongArgument } from './wrongArgument';

import type { World } from '#src/discord/World';
import type { MemberOptions } from './setupOptions';
import type { TestUser } from './TestUser';
import type { SeedcordTypeError } from '@seedcord/errors/internal';
import type { APIUser } from 'discord-api-types/v10';

export function personNamed(world: World, person: string | TestUser, options: MemberOptions): APIUser {
    const name = nameOf(person);
    const known = typeof person === 'string' ? findNamed(world, name, options.id) : requirePerson(world, person);
    if (known) requireSameAccount(known, options);
    const user = known ?? world.addUser(name, options);
    if (options.locale !== undefined) world.locales.set(user.id, options.locale);
    return user;
}

export function nameOf(target: string | { readonly name: string }, what: 'person' | 'server' = 'person'): string {
    if (!isTextOrHas('name', target)) throw notFromTest(target, what);
    return typeof target === 'string' ? target : target.name;
}

function requirePerson(world: World, person: TestUser): APIUser {
    const user = world.users.get(person.id);
    if (!user) throw notFromTest(person, 'person');
    return user;
}

function requireSameAccount(known: APIUser, { id, createdAt, bot = false }: MemberOptions): void {
    const late = [
        ...(id !== undefined && id !== known.id ? ['id'] : []),
        ...(createdAt ? ['createdAt'] : []),
        ...(bot && known.bot !== true ? ['bot'] : [])
    ];
    if (late.length === 0) return;
    throw setupProblem(
        `${known.username} already has an account in this test. Pass ${late.join(' and ')} where you first add them.`
    );
}

// a username belongs to one account on Discord. a test can still make a second person with another id
function findNamed(world: World, name: string, id: string | undefined): APIUser | undefined {
    return world.users.values().find((user) => user.username === name && (id === undefined || user.id === id));
}

function notFromTest(got: unknown, what: 'person' | 'server'): SeedcordTypeError {
    return wrongArgument('first', `a name or a ${what} from the test`, got);
}
