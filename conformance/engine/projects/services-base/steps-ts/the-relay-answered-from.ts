import { defineStep, z } from "nukadoko";
import askShopToRelay from "./i-ask-shop-to-relay.ts";

export default defineStep({
  description: "The service that answered the relay is the one named",
  pattern: "the relay answered from {name:string}",
  args: z.object({
    name: z.string().describe("The service expected to answer"),
    peer: askShopToRelay.returns.shape.peer,
  }),
  from: { peer: [askShopToRelay, "peer"] },
  claims: [{ actual: "peer", compare: "equal", expected: "name" }],
});
