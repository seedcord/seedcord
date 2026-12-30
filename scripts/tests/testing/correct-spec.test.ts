import { describe, expect, it } from 'vite-plus/test';

import { correctSpec, schemaPath } from '#src/testing/correctSpec';

import type { Correction, Spec } from '#src/testing/correctSpec';

const EMOJI: Spec = {
    paths: {},
    components: {
        schemas: {
            Emoji: { type: 'object', properties: { id: { type: ['string', 'null'], maxLength: 20 } } }
        }
    }
};

const emojiId = schemaPath('Emoji', 'properties', 'id');

function corrected(correction: Correction): unknown {
    return correctSpec(EMOJI, [correction]).components.schemas.Emoji?.properties;
}

describe('correcting a part of the spec', () => {
    it('replaces a part that matches the correction', () => {
        expect(corrected({ at: emojiId, was: { type: ['string', 'null'] }, now: { type: 'integer' } })).toEqual({
            id: { type: 'integer' }
        });
    });

    it('adds a part that is missing', () => {
        const animated = schemaPath('Emoji', 'properties', 'animated');

        expect(corrected({ at: animated, now: { type: 'boolean' } })).toHaveProperty('animated', { type: 'boolean' });
    });

    it('returns a copy', () => {
        corrected({ at: emojiId, was: {}, now: {} });

        expect(EMOJI.components.schemas.Emoji?.properties).toHaveProperty('id.maxLength', 20);
    });
});

describe('a correction that no longer fits the spec', () => {
    it.each<[string, Correction]>([
        ['a part that Discord changed', { at: emojiId, was: { type: 'integer' }, now: {} }],
        ['a part that Discord added', { at: emojiId, now: {} }],
        ['a part that Discord removed', { at: schemaPath('Emoji', 'required'), was: ['name'], now: [] }],
        ['a schema that Discord renamed', { at: schemaPath('OldEmoji', 'required'), now: [] }]
    ])('refuses %s', (_name, correction) => {
        expect(() => corrected(correction)).toThrow(correction.at.join('.'));
    });

    it('lists every stale correction in one error', () => {
        const stale = ['First', 'Second'].map((name) => ({ at: schemaPath(name, 'required'), now: [] }));

        expect(() => correctSpec(EMOJI, stale)).toThrow(/First[^]*Second/);
    });
});

describe('permission fields', () => {
    const permissions = (field: object): unknown => {
        const schemas = { Role: { properties: { permissions: field } } };
        return correctSpec({ paths: {}, components: { schemas } }, []).components.schemas.Role?.properties;
    };

    it('accepts a string where the spec only lists an integer', () => {
        expect(permissions({ type: ['integer', 'null'] })).toHaveProperty(
            'permissions.anyOf',
            expect.arrayContaining([expect.objectContaining({ type: 'string' }), { type: 'integer' }])
        );
    });

    it('keeps a list of command permissions as a list', () => {
        const list = { type: ['array', 'null'], items: { $ref: '#/components/schemas/ApplicationCommandPermission' } };

        expect(permissions(list)).toEqual({ permissions: list });
    });
});
