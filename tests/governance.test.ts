import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test, { type TestContext } from 'node:test';
import { mint } from '../packages/governance/catalog.ts';
import { readSourceApproval, sourceIdForEndpoint } from '../packages/governance/index.ts';
import artifact from '../packages/governance/RiskSourceRegistry.json' with { type: 'json' };

const endpoint = 'https://risk.example/scenarios';
const sourceId = '0x1ea8149a18edf36356df9f76c46406e100069ebc74a101053637b367ce98d1a3';
const account = '0x1111111111111111111111111111111111111111';
const registry = '0x2222222222222222222222222222222222222222';
const word = (value: string) => '0x' + value.replace(/^0x/, '').toLowerCase().padStart(64, '0');

function fixture(t: TestContext) {
  const url = 'https://rpc.example/private-key-in-rpc-path';
  const config = { RUNWAY_GOVERNANCE_RPC_URL: url, RUNWAY_GOVERNANCE_REGISTRY: registry, RUNWAY_GOVERNANCE_ACCOUNT: account };
  for (const [key, value] of Object.entries(config)) {
    const before = process.env[key];
    process.env[key] = value;
    t.after(() => { if (before === undefined) delete process.env[key]; else process.env[key] = before; });
  }
  const state = {
    age: 800, number: 100, chain: '0xaa36a7', implementation: word(mint.implementation),
    lineage: word('1'), authority: word(account), approval: word('1'), registryCode: artifact.deployedBytecode,
    accountCode: '0x363d3d373d3d3d363d73' + mint.implementation.slice(2).toLowerCase() + '5af43d82803e903d91602b57fd5bf3',
    rpcError: false,
  };
  const requests = t.mock.method(globalThis, 'fetch', async (input: URL, options: RequestInit) => {
    assert.equal(input.href, url);
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    const { method, params, id } = JSON.parse(String(options.body));
    const reply = (result: unknown) => Response.json({ jsonrpc: '2.0', id, result });
    if (method === 'eth_chainId') return reply(state.chain);
    const hash = word(state.number.toString(16));
    if (method === 'eth_getBlockByNumber') {
      assert.deepEqual(params, ['finalized', false]);
      return reply({ number: '0x' + state.number.toString(16), hash,
        timestamp: '0x' + (Math.floor(Date.now()/1000) - state.age).toString(16) });
    }
    assert.deepEqual(params[1], { blockHash: hash, requireCanonical: true });
    if (state.rpcError) return Response.json({ jsonrpc: '2.0', id, error: { code: -32000, message: url } });
    if (method === 'eth_getCode') {
      if (params[0] === account) return reply(state.accountCode);
      assert.equal(params[0], registry);
      return reply(state.registryCode);
    }
    assert.equal(method, 'eth_call');
    const { to, data } = params[0];
    if (to === mint.factory) {
      if (data === '0x5c60da1b') return reply(state.implementation);
      assert.equal(data, '0x00ae3676' + word(account).slice(2));
      return reply(state.lineage);
    }
    assert.equal(to, registry);
    if (data === '0x5dab2420') return reply(state.authority);
    assert.equal(data, '0xebcb75cf' + sourceId.slice(2));
    return reply(state.approval);
  });
  return { state, requests };
}

test('hashes the UTF-8 serialization of the full canonical HTTPS endpoint', () => {
  assert.equal(sourceIdForEndpoint('HTTPS://Risk.EXAMPLE:443/old/../scenarios'), sourceId);
  assert.equal(sourceIdForEndpoint(endpoint + '?v=1'), '0x9cb1ad084e81718cc4e21eedce01c75be34125d57b5d4a476b4a64319ef3b886');
  assert.notEqual(sourceIdForEndpoint(endpoint + '/'), sourceId);
  assert.equal(sourceIdForEndpoint('https://risk.example/é'), sourceIdForEndpoint('https://risk.example/%C3%A9'));
  for (const invalid of ['http://risk.example', 'https:risk.example', 'https://u:p@risk.example', endpoint + '#', endpoint + '#a']) {
    assert.throws(() => sourceIdForEndpoint(invalid), /HTTPS risk endpoint/);
  }
});

test('pins lineage, code, authority and approval to finality and picks up revocation on the next read', async t => {
  const { state, requests } = fixture(t);
  const result = { chainId: 11155111, registry, account, sourceId, approved: true, blockNumber: '100', blockHash: word('64') };
  assert.deepEqual(await readSourceApproval(endpoint), result);
  state.number++;
  state.approval = word('0');
  assert.deepEqual(await readSourceApproval(endpoint), { ...result, approved: false, blockNumber: '101', blockHash: word('65') });
  assert.equal(requests.mock.callCount(), 16);
});

test('rejects network, lineage, proxy, registry, authority and malformed ABI mismatches', async t => {
  const { state } = fixture(t);
  const cases: [Partial<typeof state>, RegExp][] = [
    [{ chain: '0x1' }, /requires Ethereum Sepolia/], [{ age: 1501 }, /freshness/], [{ age: -60 }, /freshness/],
    [{ number: 0 }, /Malformed finalized/], [{ implementation: word(registry) }, /implementation mismatch/],
    [{ lineage: word('0') }, /not minted/], [{ accountCode: '0x00' }, /factory clone/],
    [{ registryCode: '0x' }, /Missing governance bytecode/], [{ registryCode: '0x1234' }, /runtime bytecode mismatch/],
    [{ authority: word(registry) }, /authority differs/], [{ approval: word('2') }, /Malformed source approval/],
    [{ approval: '0x01' }, /Malformed governance call result/],
  ];
  const initial = { ...state };
  for (const [change, expected] of cases) {
    Object.assign(state, initial, change);
    await assert.rejects(readSourceApproval(endpoint), expected);
  }
  Object.assign(state, initial, { rpcError: true });
  await assert.rejects(readSourceApproval(endpoint), error =>
    error instanceof Error && error.message.startsWith('Governance RPC failed') && !error.message.includes('private-key'));
});

test('rejects missing configuration before a governance network call', async t => {
  const { requests } = fixture(t);
  delete process.env.RUNWAY_GOVERNANCE_REGISTRY;
  await assert.rejects(readSourceApproval(endpoint), /RUNWAY_GOVERNANCE_REGISTRY/);
  assert.equal(requests.mock.callCount(), 0);
});

test('compiles the checked-in registry and exercises the complete governed call in memory', () => {
  const cwd = fileURLToPath(new URL('../packages/governance/', import.meta.url));
  execFileSync(process.execPath, ['compile.mjs', '--check'], { cwd });
  execFileSync(process.execPath, ['rehearse.mjs'], { cwd });
});
