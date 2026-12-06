# RUNWAY build provenance

## Existing work

RUNWAY began from the supplied [product and technical specification](RUNWAY_PRD_TRD.md). The initial repository held that specification, a short README and ignore rules. The first local commit also records the [sponsor review](SPONSOR_MATRIX.md). The project owner supplied the specification and directed the implementation and design reuse. The authorship and original development history of that specification have not been independently verified.

The landing page and workspace use the owner's existing Ovrane interface. Ovrane was built for the Builder.io Agent-Native Hackathon before Agentic Markets. The reference checkout was at commit `8414198710c20fc88cc59654f95dffc9ccef17d3`. The owner authorized a 1:1 port with changes to colors, text and optionally images. Treat the UI design and reused assets as pre-event work in any submission. The repository contains project-specific materials from another event and cannot be represented as a fresh Classic build. Continuity eligibility for each desired prize needs confirmation against the selected track. [Event participation rules](https://ethglobal.com/events/agenticmarkets/info/start)

### UI source mapping

The reference is [Ovrane at the source revision](https://github.com/Enoch208/ovrane/tree/8414198710c20fc88cc59654f95dffc9ccef17d3). The following paths identify reusable presentation work separately from RUNWAY’s financial logic.

| Ovrane source | RUNWAY port |
| --- | --- |
| `app/components/landing/`, `app/components/orv/`, `app/global.css` | Landing sections, display typography, motion, navigation, glass surfaces and visual tokens in `apps/web/components/landing/`, `apps/web/components/orv/` and `apps/web/app/globals.css`. |
| `app/components/landing/HeroPreview.tsx` and its data helpers | The preview retains the KPI tiles, chart, donut, table and three-way switch. RUNWAY computes its values in `apps/web/content/hero-data.ts`. |
| `app/components/layout/`, `app/components/incident/` and `app/components/recovery/` | The rail, header, inspector and plan comparison patterns in `apps/web/components/Workspace.tsx`, `WorkspaceTools.tsx` and `Decision.tsx`. RUNWAY supplies the data, routes and actions. |
| `public/images/landing/` | Eight reused atmospheric WebP images under `apps/web/public/images/landing/`. |

## Work in this repository

| Area | Origin |
| --- | --- |
| Landing and workspace presentation in `apps/web` | Existing Ovrane design and implementation adapted to RUNWAY. |
| Synthetic treasury accounting, swap sizing, stress evaluation, benchmarks and local replay | New implementation for the RUNWAY specification under `packages/domain`, `packages/simulator`, `packages/optimizer`, `packages/evidence` and `benchmarks`. |
| Hedera quote, deployment checks, restricted CLI, journal and receipt verification | New testnet integration under `packages/hedera`, using the public Hedera SDK, ethers and Hedera mirror API. |
| Role orchestration, app routes and model budget | New RUNWAY integration under `packages/agents`, `apps/api` and `apps/web/app/api`. |
| ENSv2 discovery, signed Adversary requests and replay | New resolver and read-only Sepolia probe in `packages/identity`, message protocol and checked HTTPS transport in `packages/agents`, Next.js routes, workspace controls and tests. The resolver and signature verification use the same pinned ethers version as the Hedera integration. |
| ParticleCS governance and supplemental simulation data | New RUNWAY registry, Sepolia reader and checks under `packages/governance`. The source policy, risk pack validation, sample HTTP resource and evidence replay are event-specific additions in `packages/agents`, `apps/web` and `packages/evidence`. |
| x402 risk-data quotation | New paid resource route, unsigned Adversary quote handling, workspace evidence and tests. The payments package uses the x402 v2 wire format and reads the Blocky402 testnet capability. |
| HCS commitments and replay | RUNWAY-specific canonical artifact, local decision preview, testnet mirror verifier, CLI, workspace controls and tests. The saved public observation identifies an unrelated testnet topic. |
| HCS-14 Adversary identity | New public identity report, read-only testnet profile verification, CLI, workspace controls and tests. A public testnet account supplies the third-party control. The identity package includes an official SDK reference generator. |
| Read-only treasury rehearsal | New testnet balance and quote integration in `packages/hedera/src/rehearsal.ts`, a dedicated planner entry point, GET route and workspace view. The rehearsal uses RUNWAY’s existing simulator for both invoice deadlines. Its agent-assisted POST route, unsigned router-call check, offline replay verifier and workspace controls are RUNWAY additions. The captured role replies were produced locally by Gemma 3 4B. |
| Development assistance | AI tooling assisted implementation of the code and tests listed above, integration checks, and documentation. Live model contributions to a treasury decision are tracked independently in the role traces. |
| Local swap approval review | RUNWAY additions bind the exact agent-selected swap, rehearsal and policy to the operator's local review. The workspace, CLI and tests cover that read-only flow. |

The dedicated treasury CLI, operator mandate, exact-swap signer checks, HCS publisher and regression tests were developed for RUNWAY after the local review flow.

## Development directions

The build used the supplied PRD/TRD, its section 23 implementation directive, and the following project instructions from the owner:

> yes start building RUNWAY based on the PRD and TRD. start with the Hedera testnet swap, follow the hackathon rules and keep ENS and the ParticleCS stretch goal in scope too.

> like i mean you should copy it 1:1

> but the onely thing to change is color, text and maybe images too

> Keep working with read-only testnet access for now

> start the ENSv2 integration next, keep Hedera read-only for now and keep the ParticleCS stretch goal in scope per the PRD and TRD

> Continue without a registered name for now

> open another chat to start the ParticleCS stretch goal per the PRD and TRD, keep Hedera read-only and leave the ENS name for later

> open another chat to start the x402 risk data integration per the PRD and TRD. keep Hedera read-only for now and leave the ENS name for later

> open another chat to start the Hedera HCS decision and execution commitments per the PRD and TRD. keep it read-only for now and leave the ENS name for later

> open another chat to start the Hedera HCS-14 agent identity integration per the PRD and TRD. keep Hedera read-only for now and leave the ENS name for later

> open another chat to build the read-only treasury decision rehearsal with live Hedera testnet balances and a fresh SaucerSwap quote. leave the ENS name for later and keep ParticleCS in scope

> open another chat to wire the Strategist and Adversary into the live rehearsal, dry-run the exact swap they select and save the replay. keep Hedera read-only, leave the ENS name for later and keep ParticleCS in scope

> open another chat to prepare the approval flow for the actual agent-selected Hedera testnet swap. keep it read-only for now and tell me what you need from me before signing

> okay lets get the actual Hedera testnet swap ready so i can record the final video. what do you need from me for the account and how do i approve the exact swap before signing?

The work was divided into a real testnet quote and guarded CLI, a deterministic swap-only planner with replay, and an Ovrane UI port with RUNWAY interactions. The application role instructions are in [the model provider](../packages/agents/provider.ts). Before submitting, the team should complete its record of actual member contributions, any further development prompts, and reused assets. [Submission rules](https://ethglobal.com/events/agenticmarkets/info/details)

## Story image

The replacement [story image](../apps/web/public/runway.webp) is an ImageGen asset exported to WebP at 1600 pixels wide. The generation prompt was:

> Use case: photorealistic-natural. Editorial aerial photograph for a wide, short dashboard banner. A small single commercial airplane, seen perfectly overhead on a broad dark graphite airport runway, positioned in the right third and aligned diagonally bottom-left to top-right. Sharp white runway threshold stripes, precise warm amber taxiway lines, small amber floodlights, dense tactile charcoal asphalt at blue hour; aviation photography with subdued slate tones and vivid orange paint highlights. The left half is clean deep near-black tarmac with only soft asphalt grain, reserved for white HTML type. Moody cinematic light, high-end architecture photographic composition, 3:1 panoramic landscape frame. No text, logos, numbers, titles, graphic overlay or watermark.
