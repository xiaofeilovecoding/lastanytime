#!/usr/bin/env node
import { runCli } from '../lib/cli.mjs';
import { secretValues } from '../lib/research.mjs';

runCli('global').catch(error => {
  const message = secretValues(process.env).reduce((text, secret) =>
    text.replaceAll(secret, '[redacted]'), error instanceof Error ? error.message : 'Research failed');
  process.stderr.write(message.replace(/[\u0000-\u001f\u007f]/g, ' ') + '\n');
  process.exitCode = 2;
});
