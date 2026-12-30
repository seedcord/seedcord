export const TEST_APPLICATION_ID = '1195232619718254663';

// Discord's token format. the first part is the application id in base64
const TEST_TOKEN = [btoa(TEST_APPLICATION_ID).replaceAll('=', ''), 'fake00', 'fake'.repeat(7)].join('.');

// these override .env.test and the shell because a real credential could be in either
export const TEST_ENV = {
    DISCORD_BOT_TOKEN: TEST_TOKEN,
    DISCORD_CLIENT_SECRET: 'fake-client-secret',
    DO_NOT_TRACK: '1'
};
