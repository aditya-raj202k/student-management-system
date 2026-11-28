import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { config } from '../config.js';

/**
 * Real C++ integration. Every student write is validated by the compiled
 * executable built from the original student.cpp validators. If the bridge is
 * missing we fail loudly instead of silently falling back to JavaScript.
 */
export function validateWithCpp(fields) {
  if (!existsSync(config.bridgePath)) {
    throw new Error(
      `C++ bridge not found at ${config.bridgePath}. Run "npm run cpp:build" first.`,
    );
  }

  const clean = (value) => typeof value === 'string' && !/\s/.test(value) && value.length > 0;
  const lines = ['ping', 'version'];
  const email = clean(fields.email) ? fields.email : '';
  const roll = clean(fields.roll_number) ? fields.roll_number : '';
  const contact = clean(fields.contact_number) ? fields.contact_number : '';
  const mark = String(fields.marks ?? '');

  if (email) lines.push(`email ${email}`);
  if (roll) lines.push(`roll ${roll}`);
  if (contact) lines.push(`contact ${contact}`);
  if (/^-?\d+(\.\d+)?$/.test(mark)) {
    lines.push(`mark ${mark} ${config.markMin} ${config.markMax}`);
  }

  const run = spawnSync(config.bridgePath, [], {
    input: `${lines.join('\n')}\n`,
    encoding: 'utf8',
    timeout: 5000,
    maxBuffer: 1024 * 64,
  });

  if (run.error || run.status !== 0) {
    throw new Error(
      `C++ validation bridge failed: ${run.error?.message || run.stderr?.trim() || `exit ${run.status}`}`,
    );
  }

  const responses = new Map();
  for (const line of run.stdout.split(/\r?\n/)) {
    const [command, value] = line.trim().split(/\s+/);
    if (!command) continue;
    if (command === 'pong') responses.set('ping', true);
    else responses.set(command, value === '1');
  }
  if (responses.get('ping') !== true) {
    throw new Error('C++ validation bridge did not respond to ping.');
  }

  return {
    cppVersion: run.stdout.match(/version\s+(\S+)/)?.[1] || 'unknown',
    email: email ? responses.get('email') === true : false,
    roll_number: roll ? responses.get('roll') === true : false,
    contact_number: contact ? responses.get('contact') === true : false,
    marks: /^-?\d+(\.\d+)?$/.test(mark) ? responses.get('mark') === true : false,
  };
}
