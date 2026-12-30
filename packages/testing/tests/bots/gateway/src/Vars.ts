import { Envapter } from 'envapt';
import { Envapt } from 'envapt/legacy';

export class Vars extends Envapter {
    @Envapt('HOME_SERVER_ID', { fallback: '' })
    public static readonly homeServer: string;

    @Envapt('EMOJI_SERVER_ID', { fallback: '' })
    public static readonly emojiServer: string;

    @Envapt('MOD_LOG_CHANNEL_ID', { fallback: '' })
    public static readonly modLog: string;
}
