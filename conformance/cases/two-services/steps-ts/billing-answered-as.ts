import { defineStep, z } from "nukadoko";
import askBilling from "./i-ask-billing-who-it-is.ts";

export default defineStep({
  description: "Billing answered with the name given",
  pattern: "billing answered as {name:string}",
  args: z.object({
    name: z.string().describe("The name billing is expected to answer with"),
    answered: askBilling.returns.shape.name,
  }),
  from: { answered: [askBilling, "name"] },
  claims: [{ actual: "answered", compare: "equal", expected: "name" }],
});
