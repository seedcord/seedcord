import { ComponentType, TextInputStyle } from 'discord-api-types/v10';
import { describe, expect, test } from 'vitest';

import { Resolved } from '#src/actors/Resolved';
import { submittedModal } from '#src/actors/submittedModal';
import { FakeServer } from '#tests/discord/fakeDiscord';

import type { ModalFieldValues } from '#src/actors/submittedModal';
import type { Modal } from '#src/discord/Interactions';
import type { APILabelComponent } from 'discord-api-types/v10';
import type { Arrayable } from 'type-fest';

const OPTIONS = ['a', 'b', 'c'].map((value) => ({ value, label: value.toUpperCase() }));

function submit(components: Arrayable<APILabelComponent['component']>, values: ModalFieldValues): unknown {
    const { discord, world, general } = new FakeServer();
    const modal: Modal = {
        title: 'Survey',
        custom_id: 's',
        components: [components].flat().map((component) => ({ type: ComponentType.Label, label: 'Q', component }))
    };
    const [field] = submittedModal(modal, values, new Resolved(discord, world.bot, world.channel(general)));
    return field;
}

const select = { type: ComponentType.StringSelect, custom_id: 'q', options: OPTIONS } as const;
const checkboxes = { type: ComponentType.CheckboxGroup, custom_id: 'q', options: OPTIONS } as const;
const radio = { type: ComponentType.RadioGroup, custom_id: 'q', options: OPTIONS } as const;
const files = { type: ComponentType.FileUpload, custom_id: 'q' } as const;

describe('an empty list', () => {
    test('clears a field that is optional', () => {
        const picked = OPTIONS.map((option) => ({ ...option, default: true }));
        for (const component of [select, checkboxes, files]) {
            const optional = { ...component, required: false, ...('options' in component && { options: picked }) };
            expect(submit(optional, { Q: [] })).toMatchObject({ component: { values: [] } });
        }
        expect(submit({ ...radio, required: false, options: picked }, { Q: [] })).toMatchObject({
            component: { value: null }
        });
    });

    test("is an error in a field that's required", () => {
        for (const component of [select, checkboxes, radio, files]) {
            expect(() => submit(component, { Q: [] }), String(component.type)).toThrow("It's required");
        }
    });
});

test('a radio group takes one option', () => {
    expect(submit(radio, { Q: 'B' })).toMatchObject({ component: { value: 'b' } });
    expect(() => submit(radio, { Q: ['a', 'b'] })).toThrow('1 at most');
});

test('one option counts once, by its value and by its label', () => {
    for (const component of [select, checkboxes]) {
        expect(() => submit({ ...component, max_values: 3 }, { Q: ['a', 'A'] })).toThrow('twice');
    }
});

describe('when one text fits several options', () => {
    test('the option with that value is picked', () => {
        const options = ['1', '2', '3'].map((label, index) => ({ label, value: String(index) }));
        for (const [text, value] of [
            ['0', '0'],
            ['1', '1'],
            ['3', '2']
        ] as const) {
            expect(submit({ ...select, options }, { Q: text })).toMatchObject({ component: { values: [value] } });
        }
    });

    test('a label that two options have is an error', () => {
        const options = ['a', 'b'].map((value) => ({ value, label: 'Same' }));
        expect(() => submit({ ...select, options }, { Q: 'Same' })).toThrow('"a", "b"');
        expect(submit({ ...select, options }, { Q: 'b' })).toMatchObject({ component: { values: ['b'] } });
    });
});

describe('a text input', () => {
    const input = { type: ComponentType.TextInput, custom_id: 'q', style: TextInputStyle.Short } as const;

    test("can't be filled in by its label and by its custom id at once", () => {
        expect(() => submit(input, { Q: 'one', q: 'two' })).toThrow('"Q" and "q"');
    });

    test('needs its custom id when another one has the same label', () => {
        const inputs = [input, { ...input, custom_id: 'other' }];
        expect(() => submit(inputs, { Q: 'one' })).toThrow('"q", "other"');
        expect(submit(inputs, { q: 'one', other: 'two' })).toMatchObject({ component: { value: 'one' } });
    });
});
