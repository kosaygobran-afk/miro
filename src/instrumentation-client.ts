import { config } from "zod";

// Disable Zod's code-generation probe before hydration under the site's CSP.
config({ jitless: true });
