export { test } from './test';
export type {
    AutocompleteOption,
    MessageMenuName,
    PartialSlashOptions,
    SlashArguments,
    SlashOptionValue,
    SlashRouteName,
    UserMenuName
} from '#src/actors/commandTypes';
export type { EmojiInput } from '#src/actors/emojiText';
export type { ComponentTarget, TestComponent } from '#src/actors/findComponent';
export type { SelectValue } from '#src/actors/pickedValues';
export type { ModalFieldValue, ModalFieldValues } from '#src/actors/submittedModal';
export type { MessageContent, TestChannel } from '#src/actors/TestChannel';
export type { RouteCall, RoutePath } from '#src/actors/RouteCall';
export type {
    ChannelOptions,
    GuildOptions,
    IdOption,
    JoinOptions,
    MemberOptions,
    RoleOptions,
    UserOptions
} from '#src/actors/setupOptions';
export type { TestDiscord } from '#src/actors/TestDiscord';
export type { TestEmoji, TestGuild } from '#src/actors/TestGuild';
export type { TestMember } from '#src/actors/TestMember';
export type { TestMessage } from '#src/actors/TestMessage';
export type { TestModal, TestModalField } from '#src/actors/TestModal';
export type { TestReply } from '#src/actors/TestReply';
export type { TestRole } from '#src/actors/TestRole';
export type { TestUser } from '#src/actors/TestUser';
export type { PostOptions, SendOptions } from '#src/actors/UserActions';
export type { Method } from '#src/discord/ApiRequest';
export type { Choice, Modal } from '#src/discord/Interactions';
export type { PermissionInput, PermissionName } from '#src/discord/permissions';
export type { ErrorClass, ErrorMatcher } from '#src/session/BotErrors';
export type { TestCore } from '#src/session/TestCore';

/** Package version */
export const version = process.env.PACKAGE_VERSION ?? '0.0.0';
