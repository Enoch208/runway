// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

interface IBasicFactory {
    function isClone(address candidate) external view returns (bool);
}

/// @notice Approvals for supplemental risk endpoints on Ethereum Sepolia.
contract RiskSourceRegistry {
    // Sepolia createx-v1.1.0 BasicFactory. Checked against the packaged catalog at build time.
    IBasicFactory private constant FACTORY = IBasicFactory(0xd0B7fb73518a6F02A06213c909EcB9F410C48Da8);

    // Assigned only in the constructor. Every instance has the same verifiable runtime bytecode.
    address public account;
    mapping(bytes32 sourceId => bool approved) public sourceApproved;

    error InvalidGovernedAccount();
    error OnlyGovernedAccount();
    event SourceApprovalSet(bytes32 indexed sourceId, bool approved);

    constructor(address governedAccount) {
        if (block.chainid != 11155111 || !FACTORY.isClone(governedAccount)) {
            revert InvalidGovernedAccount();
        }
        account = governedAccount;
    }

    function setSourceApproval(bytes32 sourceId, bool approved) external {
        if (msg.sender != account) revert OnlyGovernedAccount();
        sourceApproved[sourceId] = approved;
        emit SourceApprovalSet(sourceId, approved);
    }
}
