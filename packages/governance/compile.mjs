import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import solc from 'solc';
import { mint } from './catalog.ts';

const sourceName = 'RiskSourceRegistry.sol';
const source = readFileSync(new URL(sourceName, import.meta.url), 'utf8');
assert.ok(source.includes(`IBasicFactory(${mint.factory})`), 'Factory differs from the official Sepolia catalog');
const input = {
  language: 'Solidity',
  sources: { [sourceName]: { content: source } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'cancun',
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } },
  },
};
const output = JSON.parse(solc.compile(JSON.stringify(input)));
for (const error of output.errors ?? []) {
  if (error.severity === 'error') throw new Error(error.formattedMessage);
}
const { abi, evm } = output.contracts[sourceName].RiskSourceRegistry;
const artifact = JSON.stringify({
  compiler: solc.version(),
  abi,
  bytecode: '0x' + evm.bytecode.object,
  deployedBytecode: '0x' + evm.deployedBytecode.object,
}, null, 2) + '\n';
const path = new URL('RiskSourceRegistry.json', import.meta.url);
if (process.argv.includes('--check')) {
  assert.equal(readFileSync(path, 'utf8'), artifact, 'Rebuild the registry with pnpm --filter @runway/governance compile');
} else {
  writeFileSync(path, artifact);
}
