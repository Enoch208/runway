# HCS decision commitments

RUNWAY can prepare a replayable simulation artifact locally and check whether its exact commitment appeared at a specified Hedera testnet topic and sequence. The artifact records the decision and the alternatives the planner evaluated. The workspace labels the preview `LOCAL_ONLY`. RUNWAY's published evidence manifest currently lists zero anchored decisions and zero execution commitments. [Evidence manifest](../evidence/manifest.json)

## Prepare and verify a decision

1. Download a simulation bundle in **Activity & evidence**, or use the built-in synthetic sample. Run `pnpm hcs prepare <bundle.json> <directory>` to replay it and save the canonical artifact under its SHA-256 filename. The command prints the byte length, content address and proposed message. [Built-in synthetic artifact](../apps/web/public/evidence/36add9c2896e86558d8ae917c1b85efdf7ee324b8dcb62b2bbaf7b0b5c357b3b.json)
2. To check a published decision, obtain its testnet topic ID and sequence from an independent source you trust. Run `pnpm hcs verify-decision <canonical-file.json> <topic-id> <sequence>`. A successful check returns `MIRROR_VERIFIED_DECISION`, the topic position, consensus timestamp and exact mirror URL. `transactionVerified` stays `false`.
3. A lookup error leaves the decision unverified. A missing record can reflect indexing delay. Repeat the same read using the same coordinates. An exact byte mismatch means the returned record cannot anchor the supplied bundle.

### Canonical bytes and message

`previewDecisionCommitment(bundle: LocalBundle): DecisionCommitmentPreview` replays the existing simulation, checks any included signed Adversary reply against its recorded signer, then serializes the entire bundle, including its own `digest`. The inner digest covers the payload *excluding* that field. The outer `artifactSha256` covers every byte of the downloadable file. [Preview and artifact verification](../packages/evidence/hcs.ts) · [Bundle replay](../packages/evidence/index.ts)

The serialization recursively sorts object keys by JavaScript UTF-16 code unit order, preserves array order and uses ECMAScript JSON escaping. It supports strings, safe integer numbers, booleans, null, arrays and plain JSON objects. Token amounts use the bundle's decimal strings. Strings retain their original Unicode normalization. Encode the resulting text as UTF-8 without a byte-order mark, added whitespace or trailing newline. `canonicalDecisionArtifact(bundle)` returns that text. `verifyDecisionArtifactBytes(bytes, expectedSha256)` checks the supplied bytes against the expected lowercase hexadecimal SHA-256, replays the parsed bundle and checks byte-for-byte canonical encoding. [Canonical serializer](../packages/evidence/canonical.ts)

The artifact contains the input snapshot and synthetic provenance, seed, obligations, scenario definitions, policy, candidate inputs, engine version, full evaluation and selected result. Role traces and source or payment observations are included when recorded. The proposed message contains only the following fields.

| Field | Value or derivation |
| --- | --- |
| `schema`, `type`, `network`, `mode` | `runway.hcs.v1`, `DECISION_COMMITTED`, `hedera:testnet`, `SIMULATION` |
| `artifactSha256`, `artifactByteLength` | SHA-256 of the canonical file, and its UTF-8 byte count |
| `reference` | `ni:///sha-256;` followed by the full digest in unpadded base64url |
| `decisionId` | `decision:` followed by `artifactSha256` |
| `engineVersion`, `policyHash`, `selectedPlanHash` | Recorded engine version and SHA-256 of the canonical policy and full selected candidate. For escalation, the selected value hashes as JSON `null`. |

The reference is a location-independent name for the artifact. A reviewer also needs a source for the bytes, such as the sample download or the downloaded file from the run. The publisher of any future artifact must review its contents for public disclosure, including labels and traces. The HCS message itself contains no labels, addresses from role traces or prompts. [Named Information URIs](https://www.rfc-editor.org/rfc/rfc6920#section-3)

The proposed message uses the same canonical JSON encoding with a maximum of 1,024 UTF-8 bytes. Each artifact has one stable decision ID across publication retries. `deduplicateDecisionMessages` orders verified observations from one topic by sequence, keeps the earliest supplied position per ID and rejects conflicting observations at a single position. An individual lookup makes no claim about earlier messages that were never read. [Hedera message size and ordering](https://docs.hedera.com/native/consensus/submit-message)

### What the mirror check establishes

`verifyDecisionTopicMessage(bundle, topicId, sequenceNumber)` rebuilds the proposed message from the replayed bundle. It issues a bounded, credential-free GET to the official testnet mirror at `/api/v1/topics/{topicId}/messages/{sequenceNumber}`. It accepts numeric `0.0.N` IDs and positive sequence numbers representable exactly as JavaScript safe integers. It rejects redirects, HTTP errors, oversized responses, mismatched coordinates, malformed timestamps, multipart messages and any change to the base64 encoding of the expected bytes. [Verifier](../packages/hedera/src/hcs.ts) · [Testnet mirror API schema](https://testnet.mirrornode.hedera.com/api/v1/docs/openapi.yml)

A match establishes the message and consensus position as observed through that mirror. Topic ownership, publisher identity, historical authenticity of external data, economic accuracy and transaction settlement each require their own evidence. The recorded third-party topic lookup exercises the public endpoint. The automated success case uses a test fixture. [Public lookup control](../evidence/hcs-testnet-mirror-read.json) · [Commitment tests](../tests/hcs-commitments.test.ts)

### Execution gate

Every synthetic workspace decision reports `executionStatus: "UNSUPPORTED_SIMULATION"`. Its synthetic snapshot has no authenticated treasury or recipient and uses modeled swap terms. The preview and topic verifier expose no constructor for a linked execution message. The separate `pnpm hcs inspect-execution <journal.sqlite> <treasury> <request-id>` command can recheck a reconciled operator swap and report `UNLINKED_EXECUTION`. This preserves the distinction even when a valid swap happens to match a simulated amount. [Read-only execution observation](../packages/hedera/src/execution-observation.ts)

To support a linked execution, the live decision must first bind the expected treasury, recipient, selected plan, router, token path, input, output floor, expiry and policy to a verified topic record. Its consensus timestamp must precede the independently confirmed transaction. The receipt and mirror records must establish the exact successful transaction, actual swap terms, transaction-scoped deltas and fees, and the block or consensus point of the post-state hash. The subsequent execution artifact must bind those values to the original decision digest and topic position. A publication retry reuses that artifact and its stable ID. The transaction stays settled while its evidence publication is pending. [RUNWAY FR-10 and §14](RUNWAY_PRD_TRD.md#14-hcs-proof-of-decision-and-replay)

ETHGlobal lists executing an agent-selected DeFi operation on Hedera as a qualification requirement and an HCS decision trail as extra credit. A live RUNWAY swap and its ordered pair of decision and execution commitments remain outstanding. [Official Hedera prize requirements](https://ethglobal.com/events/agenticmarkets/prizes)


The isolated treasury command uses an operator-supplied obligation. Its pre-trade message commits the operator decision digest, replay, selected plan and policy. The execution message links the decision sequence, confirmed transaction, actual output, fee and post-state hash. Each message has its own saved transaction ID. The dedicated account run and both corresponding consensus positions still need live evidence. [Operator procedure](HEDERA_SPIKE.md#approve-the-exact-treasury-swap)
