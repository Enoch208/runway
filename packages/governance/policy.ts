import {
  createBitmapFromActions, encodeAddFunctionToRole, encodeAddTargetToWhitelist, encodeAddWallet,
  encodeCreateRole, encodeRegisterFunction, getOfficialAddress, GuardConfigActionType,
  GUARD_CONTROLLER_FUNCTION_SELECTORS as handlers, guardConfigBatchExecutionParams,
  RoleConfigActionType, roleConfigBatchExecutionParams, TxAction,
} from '@bloxchain/sdk';
import { keccak256, stringToHex, toFunctionSelector, zeroAddress, type Address, type Hex, type PublicClient } from 'viem';
import { network } from './catalog.ts';

const signature = 'setSourceApproval(bytes32,bool)';
const operation = 'RUNWAY_SOURCE_APPROVAL';
export const setter = toFunctionSelector(signature);
export const operationType = keccak256(stringToHex(operation));

/** Unsigned execution parameters for the two owner-signed, broadcaster-submitted setup batches on a new Account. */
export function registryPolicy(client: PublicClient, registry: Address, operator: Address, reviewer: Address) {
  const addresses = [registry, operator, reviewer].map(address => address.toLowerCase());
  if (addresses.includes(zeroAddress) || new Set(addresses).size !== addresses.length) {
    throw new Error('Registry, operator and reviewer must be distinct nonzero addresses');
  }
  const guardDefs = getOfficialAddress(network, 'GuardControllerDefinitions');
  const roleDefs = getOfficialAddress(network, 'RuntimeRBACDefinitions');
  const request = TxAction.EXECUTE_TIME_DELAY_REQUEST;
  const approve = TxAction.EXECUTE_TIME_DELAY_APPROVE;
  const cancel = TxAction.EXECUTE_TIME_DELAY_CANCEL;
  const guard = guardConfigBatchExecutionParams(client, guardDefs, [
    { actionType: GuardConfigActionType.REGISTER_FUNCTION,
      data: encodeRegisterFunction(client, guardDefs, signature, operation, [request, approve, cancel]) },
    { actionType: GuardConfigActionType.ADD_TARGET_TO_WHITELIST,
      data: encodeAddTargetToWhitelist(client, guardDefs, setter, registry) },
  ]);
  function role(name: string, wallet: Address, grants: [Hex, TxAction[]][]) {
    const hash = keccak256(stringToHex(name));
    return [
      { actionType: RoleConfigActionType.CREATE_ROLE, data: encodeCreateRole(client, roleDefs, name, 1n) },
      { actionType: RoleConfigActionType.ADD_WALLET, data: encodeAddWallet(client, roleDefs, hash, wallet) },
      ...grants.map(([functionSelector, actions]) => ({
        actionType: RoleConfigActionType.ADD_FUNCTION_TO_ROLE,
        data: encodeAddFunctionToRole(client, roleDefs, hash, {
          functionSelector, grantedActionsBitmap: createBitmapFromActions(actions),
        }),
      })),
    ];
  }
  const roles = roleConfigBatchExecutionParams(client, roleDefs, [
    ...role('RUNWAY_OPERATOR', operator, [[setter, [request]], [handlers.EXECUTE_WITH_TIMELOCK_SELECTOR, [request]]]),
    ...role('RUNWAY_REVIEWER', reviewer, [
      [setter, [approve, cancel]], [handlers.APPROVE_TIMELOCK_EXECUTION_SELECTOR, [approve]],
      [handlers.CANCEL_TIMELOCK_EXECUTION_SELECTOR, [cancel]],
    ]),
  ]);
  return { guard, roles };
}
