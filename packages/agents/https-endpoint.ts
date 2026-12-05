import { lookup } from "node:dns";
import { request } from "node:https";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";

/** The origin is operator policy. ENS chooses the actual HTTPS endpoint within it. */
export function allowedEndpoint(endpoint: string, approvedOrigin: string) {
  const url = new URL(endpoint);
  if (
    url.protocol !== "https:" ||
    url.origin !== approvedOrigin ||
    url.port ||
    url.search ||
    url.hash ||
    url.username ||
    url.password ||
    isIP(url.hostname) ||
    !/^[a-z0-9.-]+\.[a-z0-9-]+$/i.test(url.hostname)
  ) {
    throw new Error("ENS endpoint is outside the approved HTTPS origin");
  }
  return url;
}

export function publicAddress(address: string) {
  return ipaddr.isValid(address) && ipaddr.parse(address).range() === "unicast";
}

export async function postToEndpoint(url: URL, body: object): Promise<unknown> {
  return requestJson(url, JSON.stringify(body));
}

/** Fetch a bounded JSON document from the public HTTPS endpoint already admitted by policy. */
export function getFromEndpoint(url: URL): Promise<unknown> {
  return requestJson(url);
}

function requestJson(url: URL, payload?: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: payload === undefined ? "GET" : "POST",
        agent: false,
        signal: AbortSignal.timeout(20_000),
        headers: {
          ...(payload === undefined ? {} : { "content-type": "application/json" }),
          accept: "application/json",
        },
        lookup(host, options, callback) {
          // Validate the same addresses the TLS socket will use, including dual-stack answers.
          lookup(host, { all: true }, (err, answers) => {
            if (
              err ||
              !answers.length ||
              answers.some((a) => !publicAddress(a.address))
            ) {
              callback(
                err ?? new Error("Endpoint has a nonpublic address"),
                "",
                0,
              );
            } else if (options.all) {
              callback(null, answers);
            } else {
              callback(null, answers[0].address, answers[0].family);
            }
          });
        },
      },
      async (response) => {
        try {
          if (
            response.statusCode !== 200 ||
            !/^application\/json(?:\s*;|$)/i.test(
              String(response.headers["content-type"]),
            )
          ) {
            throw new Error(
              "Endpoint did not return a successful JSON response",
            );
          }
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of response) {
            size += chunk.length;
            if (size > 16_384) throw new Error("Endpoint reply too large");
            chunks.push(chunk);
          }
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch (err) {
          reject(err);
        } finally {
          response.destroy();
        }
      },
    );
    req.on("error", reject);
    req.end(payload);
  });
}
