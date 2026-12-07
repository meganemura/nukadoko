// The program under test for a token the program issues at run time, in
// both engines. /session answers a session key in JSON, /token an access
// token in JSON, and /form-token a refresh token as a form; none of them
// is in an env file. /profile prints its request line, as an access log
// does, so a token in its query string reaches the program's log, and
// answers the authorization header it got, so the token is in the
// response body too.
import { createServer } from "node:http";

const json = (response, value) => {
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify(value));
};

createServer((request, response) => {
  if (request.url === "/up") return response.end("up");
  if (request.url === "/session") return json(response, { session: { key: "issued-session-7f3c9e1d" }, expires_in: 3600 });
  if (request.url === "/token") return json(response, { access_token: "issued-access-2b8d4a6e", token_type: "bearer" });
  if (request.url === "/form-token") {
    response.setHeader("content-type", "application/x-www-form-urlencoded");
    return response.end("refresh_token=issued-refresh-5c1e9f0a&token_type=bearer");
  }
  console.log(`${request.method} ${request.url}`);
  return json(response, { authorization: request.headers.authorization ?? null });
}).listen(Number(process.argv[2]));
