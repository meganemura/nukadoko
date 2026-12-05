import { defineConfig } from "nukadoko";

// One program, two systems, reached at a URL nothing starts: no scenario
// here sends a request, so what the steps read is the tenant the system's
// setup made from its environment's conditions. staging declares
// stepsReach: "url", as a shared environment does, where a service URL is
// the only way in; scratch declares "any", as a system a team starts
// itself, where a step may run the program's own command line.
export default defineConfig({
  program: () => ({
    url: "http://127.0.0.1:9",
    stepsReach: "url",
    setup: ({ conditions }) => ({ tenant: `t-${conditions.tenant}` }),
    environments: {
      staging: { conditions: { tenant: "one" } },
      scratch: { stepsReach: "any", conditions: { tenant: "one" } },
    },
    defaultEnvironments: ["staging", "scratch"],
  }),
});
