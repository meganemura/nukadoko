// The program under test for what nukadoko writes of a program's output,
// in both engines. Every request but the ready check prints its request
// line with the trace context it came with, on stdout as an access log
// does and on stderr as an error log does, so a query-string key reaches
// both streams of the program.
import { createServer } from "node:http";

createServer((request, response) => {
  if (request.url === "/up") return response.end("up");
  const line = `${request.method} ${request.url} traceparent=${request.headers.traceparent}`;
  console.log(line);
  console.error(`served ${line}`);
  response.end("[]");
}).listen(Number(process.argv[2]));
