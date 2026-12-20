import { generateDownloadURL } from "../../../Exports/Storage.js";
import type { RouteHandler } from "../../RouteHandler.js";
import type { ArchiveRouteGeneric } from "../../Generics.js";

export default {
    path: "/archive/:token",
    execute: (async (request, reply, rclient) => {
        switch (request.query.format?.toLowerCase()) {
            case "html": {
                return reply.sendFile("archive.html");
            }

            case "json": {
                const objectKey = await rclient.database.getExportObjectKey(request.auth.guild_id);
                if (!objectKey) return reply.code(404).send({ code: 404, error: "Archive not found." });
                const url = await generateDownloadURL(objectKey);
                return reply.redirect(url);
            }

            default: {
                return reply.code(404).send({ code: 404, error: "Unsupported archive format." });
            }
        }
    }) satisfies RouteHandler<ArchiveRouteGeneric>,
};
