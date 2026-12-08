export { OtelLogSink } from '#src/log-sink/OtelLogSink';
export { record } from '#src/dispatch/record';

export type { OtelOptions, OtelSdkConfig } from '#src/plugin/OtelOptions';

/** Package version */
export const version = process.env.PACKAGE_VERSION ?? '0.0.0';
