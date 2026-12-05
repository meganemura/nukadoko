// billing, the service of the tree: it answers with the name name.txt
// holds where it runs, so an edit to that file is a change to the tree's
// code, which the base's tree does not have.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const port = Number(process.argv[process.argv.indexOf("--port") + 1]);
const name = readFileSync("name.txt", "utf8").trim();
console.log(`${name} listening`);
createServer((req, res) => {
  const trace = typeof req.headers.traceparent === "string" ? req.headers.traceparent.split("-")[1] : undefined;
  console.log(`${name} ${req.method} ${req.url}${trace === undefined ? "" : ` trace=${trace}`}`);
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ name }));
}).listen(port);
