// Offline only. Install the published, linked contracts in an in-memory EVM at their catalog addresses.
import assert from 'node:assert/strict';
import { Common, Hardfork, Sepolia } from '@ethereumjs/common';
import { createEVM } from '@ethereumjs/evm';
import { Account, bytesToHex, createAddressFromString, createZeroAddress, hexToBytes } from '@ethereumjs/util';
import {
  ALL_ERROR_ABI, buildMetaTxTypedData, getOfficialAddress, GUARD_CONTROLLER_OPERATION_TYPES,
  RUNTIME_RBAC_OPERATION_TYPES, TxAction, TxStatus,
} from '@bloxchain/sdk';
import accountAbi from '@bloxchain/sdk/abi/BasicAccount';
import factoryAbi from '@bloxchain/sdk/abi/BasicFactory';
import {
  createPublicClient, custom, decodeErrorResult, decodeEventLog, decodeFunctionResult, encodeDeployData,
  encodeFunctionData, toFunctionSelector, zeroHash,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import registryArtifact from './RiskSourceRegistry.json' with { type: 'json' };
import { mint, network } from './catalog.ts';
import { sourceIdForEndpoint } from './index.ts';
import { operationType, registryPolicy, setter } from './policy.ts';

const evm = await createEVM({ common: new Common({ chain: Sepolia, hardfork: Hardfork.Osaka }) });
const block = { header: { number: 1n, timestamp: 1_000_000n, gasLimit: 100_000_000n,
  coinbase: createZeroAddress(), prevRandao: hexToBytes(zeroHash), difficulty: 0n, getBlobGasPrice: () => 0n } };
const gasLimit = 90_000_000n;
const owner = privateKeyToAccount(generatePrivateKey());
const wallet = () => privateKeyToAccount(generatePrivateKey()).address;
const broadcaster = wallet(), recovery = wallet(), operator = wallet(), reviewer = wallet();

for (const name of ['EngineBlox', 'SecureOwnableDefinitions', 'RuntimeRBACDefinitions', 'GuardControllerDefinitions', 'BasicAccount', 'BasicFactory']) {
  const { default: artifact } = await import(`@bloxchain/contracts/artifacts/${name}.json`, { with: { type: 'json' } });
  const to = createAddressFromString(getOfficialAddress(network, name));
  let code = artifact.bytecode;
  for (const libraries of Object.values(artifact.linkReferences)) {
    for (const [library, references] of Object.entries(libraries)) {
      const address = getOfficialAddress(network, library).slice(2);
      for (const { start, length } of references) {
        assert.equal(length, 20);
        const offset = 2 + 2 * start;
        code = code.slice(0, offset) + address + code.slice(offset + 40);
      }
    }
  }
  const args = name === 'BasicFactory' ? [mint.implementation] : [];
  const initCode = encodeDeployData({ abi: artifact.abi, bytecode: code, args });
  await evm.stateManager.putAccount(to, new Account(1n));
  const init = await evm.runCode({ to, code: hexToBytes(initCode), gasLimit, block });
  assert.equal(init.exceptionError, undefined, `Installing ${name}`);
  await evm.stateManager.putCode(to, init.returnValue);
}

async function execute(caller, to, data, abi) {
  const { execResult, createdAddress } = await evm.runCall({
    caller: createAddressFromString(caller), to: to && createAddressFromString(to),
    data: hexToBytes(data), gasLimit, block,
  });
  const result = bytesToHex(execResult.returnValue);
  if (execResult.exceptionError) {
    if (result.length >= 10) throw new Error(decodeErrorResult({ abi: [...abi, ...ALL_ERROR_ABI], data: result }).errorName);
    throw new Error(execResult.exceptionError.error);
  }
  return { result, createdAddress, logs: execResult.logs };
}
async function call(caller, to, abi, functionName, args = []) {
  const data = encodeFunctionData({ abi, functionName, args });
  const { result } = await execute(caller, to, data, abi);
  return decodeFunctionResult({ abi, functionName, data: result });
}
const account = await call(owner.address, mint.factory, factoryAbi, 'cloneBlox', [owner.address, broadcaster, recovery, 86_400n]);
const from = (caller, method, args) => call(caller, account, accountAbi, method, args);
assert.equal(await call(operator, mint.factory, factoryAbi, 'isClone', [account]), true);
const deployRegistry = governedAccount => execute(owner.address, undefined, encodeDeployData({
  abi: registryArtifact.abi, bytecode: registryArtifact.bytecode, args: [governedAccount],
}), registryArtifact.abi);
await assert.rejects(deployRegistry(owner.address), /InvalidGovernedAccount/);
const registry = (await deployRegistry(account)).createdAddress.toString();
const registryCall = (caller, method, args) => call(caller, registry, registryArtifact.abi, method, args);
assert.equal(await registryCall(operator, 'account'), account);

// The SDK encoders are pure. This client has no network transport or signing capability.
const client = createPublicClient({ transport: custom({ request() { throw new Error('Offline rehearsal'); } }) });
const policy = registryPolicy(client, registry, operator, reviewer);
async function configure(handler, execution, operation, args) {
  const params = await from(owner.address, 'createMetaTxParams', [
    account, toFunctionSelector(accountAbi.find(item => item.name === handler)), TxAction.SIGN_META_REQUEST_AND_APPROVE,
    3600n, 0n, owner.address,
  ]);
  const unsigned = await from(owner.address, 'generateUnsignedMetaTransactionForNew', [
    owner.address, account, 0n, 8_000_000n, operation,
    toFunctionSelector(accountAbi.find(item => item.name === execution)), args, params,
  ]);
  const signature = await owner.signTypedData(buildMetaTxTypedData(unsigned, account));
  const id = await from(broadcaster, handler, [{ ...unsigned, signature }]);
  assert.equal((await from(owner.address, 'getTransaction', [id])).status, TxStatus.COMPLETED, handler);
}
await configure('guardConfigBatchRequestAndApprove', 'executeGuardConfigBatch', GUARD_CONTROLLER_OPERATION_TYPES.CONTROLLER_CONFIG_BATCH, policy.guard);
await configure('roleConfigBatchRequestAndApprove', 'executeRoleConfigBatch', RUNTIME_RBAC_OPERATION_TYPES.ROLE_CONFIG_BATCH, policy.roles);

const source = sourceIdForEndpoint('https://risk.example/runway');
const readApproval = () => registryCall(operator, 'sourceApproved', [source]);
assert.equal(await readApproval(), false);
await assert.rejects(registryCall(owner.address, 'setSourceApproval', [source, true]), /OnlyGovernedAccount/);
for (const approval of [true, false]) {
  const data = encodeFunctionData({ abi: registryArtifact.abi, functionName: 'setSourceApproval', args: [source, approval] });
  const request = [registry, 0n, setter, '0x' + data.slice(10), 200_000n, operationType];
  await assert.rejects(from(reviewer, 'executeWithTimeLock', request), /NoPermission/);
  const id = await from(operator, 'executeWithTimeLock', request);
  const record = await from(reviewer, 'getTransaction', [id]);
  assert.equal(record.releaseTime, block.header.timestamp + 86_400n);
  await assert.rejects(from(reviewer, 'approveTimeLockExecution', [id]), /BeforeReleaseTime/);
  assert.equal(await readApproval(), !approval);
  block.header.timestamp = record.releaseTime;
  await assert.rejects(from(operator, 'approveTimeLockExecution', [id]), /NoPermission/);
  const approve = encodeFunctionData({ abi: accountAbi, functionName: 'approveTimeLockExecution', args: [id] });
  const receipt = await execute(reviewer, account, approve, accountAbi);
  const registryLogs = receipt.logs.filter(([address]) => bytesToHex(address) === registry);
  assert.equal(registryLogs.length, 1);
  const [, topics, payload] = registryLogs[0];
  const event = decodeEventLog({ abi: registryArtifact.abi, topics: topics.map(bytesToHex), data: bytesToHex(payload) });
  assert.equal(event.eventName, 'SourceApprovalSet');
  assert.deepEqual(event.args, { sourceId: source, approved: approval });
  assert.equal((await from(reviewer, 'getTransaction', [id])).status, TxStatus.COMPLETED);
  assert.equal(await readApproval(), approval);
}
console.log('Offline registry rehearsal passed. Operator request, reviewer delay, approval and revocation verified.');
