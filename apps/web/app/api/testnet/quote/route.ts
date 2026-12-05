import { MIRROR, readTestnetQuote, type TestnetQuote } from "../../../../../../packages/hedera/src/quote.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
let cached: TestnetQuote | undefined;
let pending: Promise<TestnetQuote> | undefined;

async function quote() {
  if (cached && Date.parse(cached.expiresAt) > Date.now()) return cached;
  pending ??= readTestnetQuote("10000000").then(value => cached = value).finally(() => { pending = undefined; });
  return pending;
}

export async function GET() {
  const headers = { "cache-control": "no-store" };
  try {
    const result = await quote();
    if (Date.parse(result.expiresAt) <= Date.now()) throw new Error("Expired quote");
    return Response.json({
      network: result.network, status: "QUOTED", inputHbar: "0.1", outputUnits: result.expectedOutputUnits,
      outputDecimals: result.tokenDecimals, assetSymbol: "test USDC", observedAt: result.observedAt,
      expiresAt: result.expiresAt, sourceUrl: MIRROR + "/blocks/" + result.blockNumber, poolId: result.poolId, tokenId: result.tokenId
    }, { headers });
  } catch {
    return Response.json({ network: "hedera:testnet", status: "UNAVAILABLE", error: "A fresh SaucerSwap quote is unavailable." }, { status: 503, headers });
  }
}
