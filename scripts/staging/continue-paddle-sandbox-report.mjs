import { pathToFileURL } from 'node:url';
import { supabaseUrl } from '../../src/lib/supabaseConfig.ts';
import { getPaddleReportConfig } from '../../server/paddle/reportProvider.ts';
import { runPaddleSandboxReport } from './report-paddle-sandbox.mjs';
import { withPaddleReportState } from './paddle-report-state.mjs';

const overlapMs = 15 * 60 * 1000;
const dailyProgressMs = 24 * 60 * 60 * 1000;
const usage = 'Uso: node --env-file=<archivo privado> scripts/staging/continue-paddle-sandbox-report.mjs <uuid-local> <inicio-UTC> <directorio-absoluto> --ack-local-sandbox';

function canonicalInstant(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) {
    throw new Error('Invalid continuity start date');
  }
  const ms = Date.parse(value);
  const normalized = value.length === 20 ? value.slice(0, -1) + '.000Z' : value;
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== normalized) throw new Error('Invalid continuity start date');
  return normalized;
}

function collectFindings(prior, report) {
  const key = finding => JSON.stringify([finding.code, finding.reference]);
  const findings = new Map(prior.map(finding => [key(finding), finding]));
  for (const finding of report.findings) {
    const previous = findings.get(key(finding));
    const observedAt = report.scope.to;
    findings.set(key(finding), {
      ...finding,
      firstSeen: previous?.firstSeen ?? observedAt,
      lastSeen: observedAt,
    });
  }
  return [...findings.values()].sort((a, b) => key(a).localeCompare(key(b)));
}

function summary(status, state) {
  return {
    status,
    confirmedThrough: state.confirmedThrough,
    windowReport: state.lastReport,
    unresolvedFindings: state.findings,
  };
}

/** One bounded observation per invocation. The only writer is the private file store. */
export async function continuePaddleReport({ directory, owner, source, initialFrom }, { report, now = Date.now }) {
  const anchor = canonicalInstant(initialFrom);
  return withPaddleReportState(directory, { owner, source }, async ({ state, save }) => {
    const horizon = now();
    if (!Number.isSafeInteger(horizon) || Date.parse(anchor) > horizon) throw new Error('The continuity window has not started');
    if (state && state.initialFrom !== anchor) throw new Error('The initial continuity window changed');

    // Write the starting anchor before I/O. It survives an interrupted first read.
    const current = state ?? await save({ initialFrom: anchor, confirmedThrough: null, findings: [], lastReport: null });
    const point = Date.parse(current.confirmedThrough ?? anchor);
    if (point > horizon) throw new Error('The local clock is before the confirmed point');
    const previousPartial = current.lastReport?.complete === false ? Date.parse(current.lastReport.scope.to) : null;
    if (previousPartial !== null && previousPartial > horizon) throw new Error('The local clock is before the pending window');
    if (point === horizon) return summary('caught_up', current);
    const from = new Date(Math.max(Date.parse(anchor), point - overlapMs)).toISOString();
    const to = new Date(previousPartial ?? Math.min(point + dailyProgressMs, horizon)).toISOString();
    if (Date.parse(to) <= point) throw new Error('The pending window cannot advance the confirmed point');
    const observation = await report({ from, to });
    if (observation?.scope?.from !== from || observation?.scope?.to !== to ||
        typeof observation.complete !== 'boolean' || !Array.isArray(observation.findings)) {
      throw new Error('The report did not match the requested continuity window');
    }

    const persisted = await save({
      initialFrom: anchor,
      confirmedThrough: observation.complete ? to : current.confirmedThrough,
      findings: collectFindings(current.findings, observation),
      lastReport: observation,
    });
    return summary(observation.complete ? 'confirmed' : 'partial', persisted);
  });
}

export async function runPaddleReportContinuity(args, { now, reportDependencies } = {}) {
  const [owner, initialFrom, directory, ack] = args;
  if (args.length !== 4 || ack !== '--ack-local-sandbox' || !getPaddleReportConfig() ||
      !process.env.SUPABASE_AI_SECRET_KEY) throw new Error('Sandbox reporting is unavailable');
  return continuePaddleReport({ directory, owner, source: supabaseUrl, initialFrom }, {
    now,
    report: ({ from, to }) => runPaddleSandboxReport([owner, from, to, ack], reportDependencies),
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const result = await runPaddleReportContinuity(process.argv.slice(2));
    console.log(JSON.stringify(result, null, 2));
    if (result.status === 'partial') process.exitCode = 1;
  } catch {
    console.error('No se pudo continuar el informe de Paddle Sandbox. Revisá la configuración, el cursor y si hay otra ejecución en curso.');
    console.error(usage);
    process.exitCode = 2;
  }
}
