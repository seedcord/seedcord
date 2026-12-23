import {
    ButtonHandler,
    ButtonRoute,
    MenuActionItemHandler,
    MenuActionItemRoute,
    ModalHandler,
    ModalRoute,
    SlashHandler,
    SlashRoute
} from '@seedcord/gateway';

import {
    COLOR_FIELD,
    ColorButtonId,
    ColorForm,
    ColorFormId,
    ShowcaseActions,
    ShowcaseCard,
    ShowcaseRules,
    SizeMenuId
} from '../components/bundles/Showcase';

import type { CardSize } from '../components/bundles/Showcase';
import type { GatewayReplyResponse } from '@seedcord/gateway';

const HEX = 16;
const HEX_COLOR_DIGITS = 6;

function showcase(size: CardSize): GatewayReplyResponse {
    return {
        components: [new ShowcaseCard(size).component, new ShowcaseRules().component, new ShowcaseActions().component]
    };
}

@SlashRoute('showcase')
export class ShowcaseSlash extends SlashHandler<'showcase'> {
    public async execute(): Promise<void> {
        await this.reply(showcase('medium'));
    }
}

@MenuActionItemRoute(SizeMenuId)
export class ShowcaseSize extends MenuActionItemHandler<[typeof SizeMenuId]> {
    public async execute(): Promise<void> {
        await this.update(showcase(this.params.size));
    }
}

@ButtonRoute(ColorButtonId)
export class ShowcaseColor extends ButtonHandler<[typeof ColorButtonId]> {
    public async execute(): Promise<void> {
        await this.showModal(new ColorForm().component);
    }
}

@ModalRoute(ColorFormId)
export class ShowcaseColorSubmit extends ModalHandler<[typeof ColorFormId]> {
    public async execute(): Promise<void> {
        const color = this.fields.getPickedColor(COLOR_FIELD);
        const picked = color === null ? 'nothing' : `#${color.toString(HEX).padStart(HEX_COLOR_DIGITS, '0')}`;

        await this.reply(`You picked ${picked}.`);
    }
}
