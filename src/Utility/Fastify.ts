import type { DBAuthToken } from "../Database/DatabaseSchema.js";

declare module "fastify" {
    interface FastifyRequest {
        auth: DBAuthToken;
    }
}
