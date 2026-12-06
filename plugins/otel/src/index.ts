export { Otel } from './Otel';

export type { OtelFilterEvent, OtelOptions, OtelSdkConfig, OtelUserData } from './types/Otel';

/** Package version */
export const version = process.env.PACKAGE_VERSION ?? '0.0.0';
