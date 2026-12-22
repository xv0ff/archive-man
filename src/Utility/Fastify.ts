import type { DBAuthToken } from "../Database/DatabaseTypes.js";

declare module "fastify" {
    interface FastifyRequest {
        auth: DBAuthToken;
    }
}
