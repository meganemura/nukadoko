import { defineStep, z } from "nukadoko";
import tenantIsNamed from "./the-tenant-is-named.ts";

export default defineStep({
  description: "The tenant the steps read is the one given",
  pattern: "the tenant is {name:string}",
  args: z.object({
    name: z.string().describe("The tenant the scenario expects"),
    tenant: tenantIsNamed.returns.shape.tenant,
  }),
  from: { tenant: [tenantIsNamed, "tenant"] },
  claims: [{ actual: "tenant", compare: "equal", expected: "name" }],
});
