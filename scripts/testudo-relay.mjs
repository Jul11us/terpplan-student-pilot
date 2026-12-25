// Local development only. The local Workers runtime (workerd) fails on requests to Testudo with "internal
// error", while Node reads it fine, so `npm run dev` passes those requests through this small relay. It
// answers on this computer only, forwards GET requests to Testudo's Schedule of Classes and nothing else.
// The deployed Site reads Testudo directly.
import http from "node:http";
import https from "node:https";
import { rootCertificates } from "node:tls";

const ORIGIN = "https://app.testudo.umd.edu/soc";

export function startTestudoRelay() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      if (request.method !== "GET") { response.writeHead(405).end(); return; }
      // Node's own root certificates: with NODE_USE_SYSTEM_CA=1, Windows offers a cross-signed copy of
      // Testudo's root whose issuer is missing, and the check fails.
      const upstream = https.get(ORIGIN + request.url, { ca: rootCertificates, headers: { accept: "text/html" }, timeout: 15_000 }, (answer) => {
        response.writeHead(answer.statusCode ?? 502, { "content-type": answer.headers["content-type"] ?? "text/html" });
        answer.pipe(response);
      });
      upstream.on("timeout", () => upstream.destroy(new Error("Testudo timed out")));
      upstream.on("error", (error) => { console.error(`Testudo relay: ${error.message}`); if (!response.headersSent) response.writeHead(502); response.end(); });
    });
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => { server.unref(); resolve(`http://127.0.0.1:${server.address().port}`); });
  });
}
