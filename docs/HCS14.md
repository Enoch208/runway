# HCS-14 identity for the RUNWAY Adversary

RUNWAY has a deterministic offline identifier for its local invoice-stress Adversary. FR-14 remains open pending a verified, published profile for RUNWAY. The repository's live example belongs to HOL's HCS-10 Demo Agent. [FR-14 and §15](RUNWAY_PRD_TRD.md) · [Third-party testnet observation](../evidence/hcs14-testnet-profile-read.json)

| Evidence | What it establishes |
| --- | --- |
| `pnpm hcs14 preview` → `LOCAL_ONLY` | Anyone can reproduce the same AID from the public service metadata. |
| A registry or discovery result | A directory or endpoint associates metadata with an identifier. RUNWAY's probe reports `registryStatus: "NOT_CHECKED"`. |
| `pnpm hcs14 check` → `VERIFIED_PROFILE_BINDING` | At the reported block, the operator-pinned account pointed to a hash-checked agent profile. Its subject's public key authorized the profile messages, and its alias equals the local AID. |

## Reproduce the local UAID

The six hash inputs describe the existing HTTP challenge service. `rest` is HCS-14's HTTP protocol. The stable local service URI is its native ID, `runway` is the local namespace, and `1.0.0` identifies the v1 challenge protocol. Skill 7 describes the Adversary's reasoning over structured obligations. A separately hosted deployment with a different native URI has a different AID. Model selections, account IDs, wallet material, treasury inputs and generated challenges are outside the fixture. [Challenge service](../apps/web/app/api/agents/adversary/challenge/route.ts) · [Hiero HCS-14 draft and skill table](https://github.com/hiero-ledger/hiero-consensus-specifications/blob/ae4af42191705696095c41b02ab3f2d66fa0dc5c/docs/standards/hcs-14/index.md)

The official HOL Go SDK v0.1.20 produced this fixture. Its lexicographic field order follows the draft's normative hash-generation section. HOL's TypeScript SDK 0.1.192 serializes `skills` first, following the draft's example vectors, and yields a different hash. The runtime derives the AID using the Go SDK’s canonical field order, SHA-384, Base58 and routing encoding. The local result and an HTTPS deployment vector match the official generator. [Go canonicalization](https://github.com/hashgraph-online/standards-sdk-go/blob/7f9d4bb7087b4889c7bf60139656cb3a960eab80/pkg/hcs14/canonical.go) · [Go AID generation and routing](https://github.com/hashgraph-online/standards-sdk-go/blob/7f9d4bb7087b4889c7bf60139656cb3a960eab80/pkg/hcs14/did.go) · [TypeScript canonicalization](https://github.com/hashgraph-online/standards-sdk/blob/04f97c87da6061a9fb3b00e2590444d3412eff7f/src/hcs-14/canonical.ts)

To reproduce the complete identifier with the official implementation, run from the repository root with Go 1.25.7+ and jq. Dependency downloads occur in the Go setup step. The generator takes its metadata from stdin and runs offline.

```sh
verify_dir="$(mktemp -d)"
node --input-type=module -e 'import { previewHcs14Identity } from "./packages/identity/hcs14.ts"; console.log(JSON.stringify(previewHcs14Identity()))' > "$verify_dir/preview.json"
cp packages/identity/reference/hcs14.go "$verify_dir/"
(
  cd "$verify_dir" || exit 1
  go mod init example.org/runway-hcs14-check
  go get github.com/hashgraph-online/standards-sdk-go/pkg/hcs14@v0.1.20
  jq -r .canonicalJson preview.json | GOPROXY=off go run hcs14.go > reproduced.txt
  jq -r .uaid preview.json | diff - reproduced.txt
)
```

For a hosted Adversary, configure `RUNWAY_ADVERSARY_SERVICE_URL` with its canonical public HTTPS challenge URL. The local report uses the development address when this setting is empty. The address is part of the AID hash, so a deployment address change requires a corresponding profile update.

## Verify an existing Hedera testnet profile

Set `RUNWAY_HCS14_PROFILE_ACCOUNT_ID` and `RUNWAY_HCS14_PROFILE_TOPIC_ID` to independently trusted public IDs. The account pin identifies the intended controller. Anyone can copy the local AID and publish it in their own account. The raw probe, `probeHcs14Binding({ accountId, topicId }, { serviceUrl, atBlock })`, accepts an optional options object and throws on any failed read or check. The CLI exits unsuccessfully when the binding cannot be verified. [Probe](../packages/identity/hcs14-probe.ts)

1. The probe reads the latest block from Hedera's public testnet mirror, or the exact block number supplied for replay. It reads the active account at the block's end timestamp and requires an exact `hcs-11:hcs://1/<pinned-topic>` memo. The report gives the block hash, timestamp and replay URLs. [Mirror REST schema](https://testnet.mirrornode.hedera.com/api/v1/docs/openapi.yml) · [HCS-11 account memo](https://hol.org/docs/standards/hcs-11/#account-memo-structure)
2. The topic must carry the HCS-1 SHA-256 memo, use a submit key, and have no admin key. RUNWAY additionally requires the submit key to equal the pinned account's single Ed25519 public key. The mirror serves current topic metadata. Its validity interval must cover the messages and the selected block. This establishes authority even when another account pays for the messages. [HCS-1 topic rules](https://hol.org/docs/standards/hcs-1/#hcs-topic-validation)
3. The probe checks every message through that block. It assembles contiguous HCS-1 indices, accepts identical retransmissions, checks the JSON data URI and decompresses a complete Brotli or Zstandard frame. The SHA-256 of the uncompressed UTF-8 JSON must match the topic memo. Each message has a sequence, consensus timestamp, byte digest and mirror URL. Limits are 16 submissions, 1,024 bytes per HCS message, 16 KiB of decoded profile, and 96 KiB per mirror response. Redirects, pagination, HAPI multipart submissions and conflicting chunks fail verification. [HCS-1 encoding and chunking](https://hol.org/docs/standards/hcs-1/#encoding-and-chunking)
4. The accepted HCS-11 profile carries version `1.0` or `1.1`, `type: 1`, `display_name: "RUNWAY Adversary"`, and AI details containing a supported agent type (0 or 1), capabilities `[7]` and a nonempty model. The optional descriptive fields supported here are `bio` and `aiAgent.creator`. Duplicate members or other fields fail verification. [HCS-11 profile fields](https://hol.org/docs/standards/hcs-11/#ai-agent-profile-fields)
5. HCS-11 places the DID-targeting UAID in `uaid`. For this narrow binding, the verifier compares it with `uaid:did:<fingerprint>` followed by the local AID's exact routing suffix. The fingerprint is the base58btc Ed25519 multikey from the pinned account. The standard's `alias` field must contain the full local AID. This alias convention and shared submit-key requirement are specific to RUNWAY. [HCS-11 base schema](https://hol.org/docs/standards/hcs-11/#base-profile-schema) · [HCS-14 DID wrapping](https://github.com/hashgraph-online/standards-sdk-go/blob/v0.1.20/pkg/hcs14/did.go) · [Ed25519 did:key format](https://w3c-ccg.github.io/did-key-spec/#didkey-identifier-syntax)

To replay a downloaded positive report, run `pnpm hcs14 verify <report.json>` with the original service URL and independently configured account and topic. The verifier fetches the recorded block by height and compares its hash, subject and profile evidence against fresh mirror reads. The local check time can differ.

The report describes a mirror observation at one block. Registry enrollment, a public service deployment, and control of a separate Hedera DID each require their own evidence. A profile using a delegated inscriber, a different subject method, HCS-2, or an external storage URL needs another verification path. For an existing `did:hedera` subject, that path requires resolving the DID with the method's resolver and checking its controller and explicit AID linkage against the trusted account and profile bytes. The HOL SDK's HCS-11 convenience reader follows the account memo to an inscription CDN. The RUNWAY verifier reads the topic and file directly from the mirror. [HOL profile reader](https://github.com/hashgraph-online/standards-sdk/blob/04f97c87da6061a9fb3b00e2590444d3412eff7f/src/hcs-11/client.ts#L1024) · [Hiero DID SDK](https://github.com/hiero-ledger/hiero-did-sdk-js) · [HCS-14 DID resolution profile](https://github.com/hiero-ledger/hiero-consensus-specifications/blob/ae4af42191705696095c41b02ab3f2d66fa0dc5c/docs/standards/hcs-14/profiles/uaid-did-resolution.md)

Run `node --test tests/hcs14.test.ts` for controlled positive and rejected bindings. The public demo observation provides a separate live control. Its account memo points to an HCS-1 profile with a different submit authority and a different agent identity. [Focused tests](../tests/hcs14.test.ts) · [Recorded demo profile](../evidence/hcs14-testnet-profile-read.json)
