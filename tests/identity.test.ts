import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test, { type TestContext } from 'node:test';
import { resolveAdversary } from '../packages/identity/index.ts';

// Encode JSON-RPC fixtures using the workspace package that declares the ABI dependency.
const { Interface, dnsEncode, namehash, ZeroAddress } = createRequire(new URL('../packages/identity/package.json', import.meta.url))('ethers');
const iface = new Interface([
  'function isENSv2() view returns (bool)',
  'function resolve(bytes,bytes) view returns (bytes,address)',
  'function multicall(bytes[]) view returns (bytes[])',
  'function addr(bytes32) view returns (address)',
  'function text(bytes32,string) view returns (string)',
  'error ResolverNotFound(bytes)',
  'error OffchainLookup(address,string[],bytes,bytes4,bytes)',
  'error UnsupportedResolverProfile(bytes4)',
]);
const rpcUrl = 'https://sepolia.example.org/rpc';
const proxy = '0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe';
const name = 'adversary.example.eth';
const key = 'agent-endpoint[runway-adversary]';

function fixture(t: TestContext) {
  const previous = process.env.RUNWAY_ENS_RPC_URL;
  process.env.RUNWAY_ENS_RPC_URL = rpcUrl;
  t.after(() => {
    if (previous === undefined) delete process.env.RUNWAY_ENS_RPC_URL;
    else process.env.RUNWAY_ENS_RPC_URL = previous;
  });
  const state = {
    network: '0xaa36a7', number: 100, age: 2, v2: true, resolver: '0x1111111111111111111111111111111111111111',
    signer: '0x52908400098527886e0f7030069857d2e4169ee7', endpoint: 'https://agent.example.org/challenge',
    revert: '', addrBytes: '', textBytes: '', unavailable: false,
  };
  const blockCalls: number[] = [];
  const requests = t.mock.method(globalThis, 'fetch', async (url: URL, options: RequestInit) => {
    assert.equal(String(url), rpcUrl);
    assert.equal(options.method, 'POST');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'error');
    if (state.unavailable) return new Response(null, { status: 503 });
    const { method, params, id } = JSON.parse(String(options.body));
    const reply = (result: unknown) => Response.json({ jsonrpc: '2.0', id, result });
    const hash = '0x' + state.number.toString(16).padStart(64, '0');
    if (method === 'eth_chainId') return reply(state.network);
    if (method === 'eth_getBlockByNumber') {
      assert.deepEqual(params, ['latest', false]);
      return reply({ number: '0x' + state.number.toString(16), hash,
        timestamp: '0x' + (Math.floor(Date.now()/1000) - state.age).toString(16) });
    }
    assert.equal(method, 'eth_call');
    const [call, tag] = params;
    assert.deepEqual(tag, { blockHash: hash, requireCanonical: true });
    assert.equal(call.to, proxy);
    blockCalls.push(state.number);
    if (call.data === iface.encodeFunctionData('isENSv2')) return reply(iface.encodeFunctionResult('isENSv2', [state.v2]));
    const [dnsName, batch] = iface.decodeFunctionData('resolve', call.data);
    assert.equal(dnsName, dnsEncode(name));
    const [calls] = iface.decodeFunctionData('multicall', batch);
    assert.deepEqual([...calls], [
      iface.encodeFunctionData('addr', [namehash(name)]), iface.encodeFunctionData('text', [namehash(name), key]),
    ]);
    if (state.revert) return Response.json({ jsonrpc: '2.0', id, error: { code: 3, data: state.revert } });
    const values = [
      state.addrBytes || iface.encodeFunctionResult('addr', [state.signer]),
      state.textBytes || iface.encodeFunctionResult('text', [state.endpoint]),
    ];
    return reply(iface.encodeFunctionResult('resolve', [iface.encodeFunctionResult('multicall', [values]), state.resolver]));
  });
  return { state, requests, blockCalls };
}

test('normalizes the name, resolves the two records at one block, and observes rotations on the next lookup', async t => {
  const { state, blockCalls } = fixture(t);
  const first = await resolveAdversary('ADVERSARY.Example.ETH');
  assert.deepEqual(first, { name, endpoint: state.endpoint, signer: '0x52908400098527886E0F7030069857D2E4169EE7',
    blockNumber: '100', blockHash: '0x' + '64'.padStart(64, '0'), chainId: 11155111 });
  state.number++;
  state.endpoint = 'https://agent.example.org/v2/challenge';
  state.signer = '0x3333333333333333333333333333333333333333';
  assert.deepEqual(await resolveAdversary(name), {
    ...first, endpoint: state.endpoint, signer: state.signer, blockNumber: '101', blockHash: '0x' + '65'.padStart(64, '0'),
  });
  assert.deepEqual(blockCalls, [100, 100, 101, 101]);
});

test('rejects malformed or empty names before contacting the RPC', async t => {
  const { requests } = fixture(t);
  for (const value of ['', 'test..eth', 'slash/name.eth', 'x'.repeat(256)]) {
    await assert.rejects(resolveAdversary(value), /ENS_INVALID_NAME/);
  }
  assert.equal(requests.mock.callCount(), 0);
});

test('distinguishes missing resolver, endpoint, and signer from malformed record bytes', async t => {
  const { state } = fixture(t);
  state.revert = iface.encodeErrorResult('ResolverNotFound', [dnsEncode(name)]);
  await assert.rejects(resolveAdversary(name), /ENS_RESOLVER_MISSING/);
  state.revert = '';
  state.endpoint = '';
  await assert.rejects(resolveAdversary(name), /ENS_ENDPOINT_MISSING: agent-endpoint\[runway-adversary\]/);
  state.signer = ZeroAddress;
  await assert.rejects(resolveAdversary(name), /ENS_RECORDS_MISSING: agent-endpoint\[runway-adversary\] and addr\(bytes32\)/);
  state.endpoint = 'https://agent.example.org/';
  await assert.rejects(resolveAdversary(name), /ENS_SIGNER_MISSING: addr\(bytes32\)/);
  state.addrBytes = '0x' + 'ff'.repeat(32);
  await assert.rejects(resolveAdversary(name), /ENS_RECORD_INVALID: invalid ABI result for addr/);
  state.addrBytes = '';
  state.textBytes = '0x';
  await assert.rejects(resolveAdversary(name), /ENS_RECORD_INVALID: invalid ABI result for agent-endpoint/);
  state.textBytes = iface.encodeErrorResult('UnsupportedResolverProfile', [iface.getFunction('text').selector]);
  await assert.rejects(resolveAdversary(name), /ENS_RECORD_UNSUPPORTED.*agent-endpoint/);
});

test('rejects invalid direct endpoints and never follows a descriptor or a CCIP gateway', async t => {
  const { state, requests } = fixture(t);
  for (const endpoint of [
    'http://agent.example.org/challenge', 'ipfs://descriptor', 'https://localhost/path', 'https://127.0.0.1/',
    'https://[::1]/', 'https://user:secret@agent.example.org/', 'https://agent.example.org:8443/',
    'https://agent.example.org/?token=x', 'https://internal.local/path', ' https://agent.example.org/',
    'https://agent.example.org/#fragment', 'https:agent.example.org', 'https:////agent.example.org/',
    'https://@agent.example.org/', '{"url":"https://agent.example.org/"}',
  ]) {
    state.endpoint = endpoint;
    await assert.rejects(resolveAdversary(name), /ENS_ENDPOINT_INVALID/);
  }
  state.revert = iface.encodeErrorResult('OffchainLookup', [proxy, ['https://gateway.example.org/'], '0x', '0x00000000', '0x']);
  await assert.rejects(resolveAdversary(name), /ENS_OFFCHAIN_UNSUPPORTED/);
  assert.ok(requests.mock.calls.every(c => String(c.arguments[0]) === rpcUrl));
});

test('fails closed for a different chain, stale or future block, wrong resolver version, or unavailable RPC', async t => {
  const { state, blockCalls } = fixture(t);
  state.network = '0x1';
  await assert.rejects(resolveAdversary(name), /ENS_WRONG_CHAIN/);
  state.network = '0xaa36a7';
  for (const age of [120, -30]) {
    state.age = age;
    await assert.rejects(resolveAdversary(name), /ENS_STALE_BLOCK/);
  }
  assert.deepEqual(blockCalls, []);
  state.age = 1;
  state.v2 = false;
  await assert.rejects(resolveAdversary(name), /ENS_WRONG_DEPLOYMENT/);
  state.unavailable = true;
  await assert.rejects(resolveAdversary(name), /ENS_RPC_UNAVAILABLE/);
  delete process.env.RUNWAY_ENS_RPC_URL;
  await assert.rejects(resolveAdversary(name), /ENS_RPC_CONFIG/);
});
