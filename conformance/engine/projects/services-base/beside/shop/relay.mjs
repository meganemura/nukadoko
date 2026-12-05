// One service of a system of two. It logs each request it takes with the
// trace id its traceparent carries, and on GET /relay asks the service at
// PEER_URL in turn, passing the traceparent on, so one request a step
// sends reaches both services under one trace.
import { createServer } from "node:http";

const port = Number(process.argv[process.argv.indexOf("--port") + 1]);
const name = process.env.NAME ?? "relay";
console.log(`${name} listening`);
createServer(async (req, res) => {
  const traceparent = typeof req.headers.traceparent === "string" ? req.headers.traceparent : undefined;
  const trace = traceparent?.split("-")[1];
  console.log(`${name} ${req.method} ${req.url}${trace === undefined ? "" : ` trace=${trace}`}`);
  res.setHeader("content-type", "application/json");
  if (req.url === "/relay") {
    const peer = await fetch(`${process.env.PEER_URL}/whoami`, { headers: traceparent === undefined ? {} : { traceparent } });
    res.end(JSON.stringify({ name, peer: (await peer.json()).name }));
    return;
  }
  res.end(JSON.stringify({ name }));
}).listen(port);
