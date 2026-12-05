import { defineConfig } from "nukadoko";

// setup runs in nukadoko's own process and prints the system's {token},
// as a setup that seeds an admin and says with which password does.
export default defineConfig({
  program: () => ({
    env: { ADMIN_PASSWORD: "{token}" },
    setup: (system) => {
      console.log(`seeded the admin with ${system.env.ADMIN_PASSWORD}`);
    },
  }),
});
