// Loaded via `node --require ./src/otel.js src/server.js` -- instrumentation
// patches the http/express modules at require-time, so it has to run before
// server.js pulls those modules in, not after.
process.env.OTEL_EXPORTER_OTLP_ENDPOINT =
  process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://otel-collector.observability.svc.cluster.local:4318';

const { NodeSDK } = require('@opentelemetry/sdk-node');
const { PeriodicExportingMetricReader } = require('@opentelemetry/sdk-metrics');
const { BatchLogRecordProcessor } = require('@opentelemetry/sdk-logs');
const { OTLPMetricExporter } = require('@opentelemetry/exporter-metrics-otlp-http');
const { OTLPLogExporter } = require('@opentelemetry/exporter-logs-otlp-http');
const { HttpInstrumentation } = require('@opentelemetry/instrumentation-http');
const { ExpressInstrumentation } = require('@opentelemetry/instrumentation-express');
const { resourceFromAttributes, defaultResource } = require('@opentelemetry/resources');
const { ATTR_SERVICE_NAME } = require('@opentelemetry/semantic-conventions');
const { logs, SeverityNumber } = require('@opentelemetry/api-logs');

const sdk = new NodeSDK({
  resource: defaultResource().merge(resourceFromAttributes({ [ATTR_SERVICE_NAME]: 'cm-frontend' })),
  metricReader: new PeriodicExportingMetricReader({
    exporter: new OTLPMetricExporter(),
    exportIntervalMillis: 15000,
  }),
  logRecordProcessors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })],
  instrumentations: [new HttpInstrumentation(), new ExpressInstrumentation()],
});

sdk.start();

// Nothing else routes application logs anywhere -- console.log/error is the
// only logging this app does, so that's what needs to reach the collector.
const logger = logs.getLogger('cm-frontend');
const consoleSeverities = {
  log: SeverityNumber.INFO,
  info: SeverityNumber.INFO,
  warn: SeverityNumber.WARN,
  error: SeverityNumber.ERROR,
};
for (const [method, severityNumber] of Object.entries(consoleSeverities)) {
  const original = console[method].bind(console);
  console[method] = (...args) => {
    original(...args);
    logger.emit({
      severityNumber,
      severityText: method.toUpperCase(),
      body: args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '),
    });
  };
}

process.on('SIGTERM', () => {
  sdk.shutdown().finally(() => process.exit(0));
});
