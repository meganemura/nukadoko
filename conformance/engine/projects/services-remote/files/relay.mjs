// One service of a system of two. It logs each request it takes with the
// trace id its traceparent carries, and on GET /relay asks the service at
// PEER_URL in turn, passing the traceparent on, so one request a step
// sends reaches both services under one trace.
//
// When EVENTS_FILE is set, it also appends its execution events there, one
// file per service, and only for a request that carried a traceparent: the
// readiness check carries none, so each service's file holds the step's
// lines alone.
import { appendFileSync } from "node:fs";
import { createServer } from "node:http";

const port = Number(process.argv[process.argv.indexOf("--port") + 1]);
const name = process.env.NAME ?? "relay";
const events = process.env.EVENTS_FILE;
const write = (traceparent, line) => {
  if (events === undefined || traceparent === undefined) return;
  appendFileSync(events, `${JSON.stringify({ trace: traceparent, ...line })}\n`);
};
console.log(`${name} listening`);
createServer(async (req, res) => {
  const traceparent = typeof req.headers.traceparent === "string" ? req.headers.traceparent : undefined;
  const trace = traceparent?.split("-")[1];
  console.log(`${name} ${req.method} ${req.url}${trace === undefined ? "" : ` trace=${trace}`}`);
  res.setHeader("content-type", "application/json");
  if (req.url === "/relay") {
    write(traceparent, { kind: "db", table: "relays", op: "insert", rows: 1, committed: true });
    const peer = await fetch(`${process.env.PEER_URL}/whoami`, { headers: traceparent === undefined ? {} : { traceparent } });
    write(traceparent, { kind: "request", method: req.method, route: "/relay", status: 200 });
    res.end(JSON.stringify({ name, peer: (await peer.json()).name }));
    return;
  }
  write(traceparent, { kind: "request", method: req.method, route: req.url, status: 200 });
  res.end(JSON.stringify({ name }));
}).listen(port);
