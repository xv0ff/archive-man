import { ZipArchive } from "archiver";
import { Readable } from "node:stream";
import { randomBytes } from "node:crypto";
import { Upload } from "@aws-sdk/lib-storage";

import { s3 } from "./Storage.js";
import { Config } from "../Config.js";

import type {
    DBChannel,
    DBMember,
    DBMessage,
    DBMetadata,
    DBThread
} from "../Database/DatabaseSchema.js";

const PAGE_SIZE = 1000;

interface MessageBatch {
    page: number;
    chunk: DBMessage[];
    channelId: string;
}

export interface ArchiveData {
    metadata: DBMetadata | null;
    channels: DBChannel[];
    threads: AsyncGenerator<DBThread>;
    messages: AsyncGenerator<DBMessage>;
    members: AsyncGenerator<DBMember>;
}

export class ArchiveWriter {
    public static async write(data: ArchiveData): Promise<string> {
        const objectKey = `${randomBytes(16).toString("hex")}.zip`;
        const archive = new ZipArchive({ zlib: { level: 6 } });

        const upload = new Upload({
            client: s3,
            params: {
                Bucket: Config.R2_BUCKET,
                Key: objectKey,
                Body: Readable.from(archive),
                ContentType: "application/zip"
            }
        });

        const uploadPromise = upload.done();
        uploadPromise.catch(() => {});

        try {
            const threads: Record<string, string> = {};

            archive.append(
                Readable.from(this.serializeMembers(data.members)),
                { name: "members.json" }
            );

            for (const channel of data.channels) {
                const filepath = `channel-${channel.id}/metadata.json`;
                archive.append(JSON.stringify(channel), { name: filepath });
            }

            for await (const thread of data.threads) {
                const filepath = `channel-${thread.parent_id}/thread-${thread.id}/metadata.json`;
                archive.append(JSON.stringify(thread), { name: filepath });

                threads[thread.id] = thread.parent_id;
            }

            for await (const { page, chunk, channelId } of this.serializeMessages(data.messages)) {
                const type = threads[channelId] ? `channel-${threads[channelId]}/thread` : "channel";
                const filename = `messages-${page.toString().padStart(6, "0")}.json`;
                const filepath = `${type}-${channelId}/${filename}`;
                archive.append(JSON.stringify(chunk), { name: filepath });
            }

            archive.append(JSON.stringify(data.metadata), { name: "metadata.json" });

            await archive.finalize();
            await uploadPromise;

            return objectKey;
        } catch (error) {
            upload.abort();
            throw error;
        }
    }

    private static async* serializeMembers(objects: AsyncGenerator<DBMember>): AsyncGenerator<string> {
        yield "[";

        let first = true;
        for await (const object of objects) {
            if (!first) yield ",";
            yield JSON.stringify(object);
            first = false;
        }

        yield "]";
    }

    private static async* serializeMessages(objects: AsyncGenerator<DBMessage>): AsyncGenerator<MessageBatch> {
        let page = 1;
        let chunk: DBMessage[] = [];
        let currentChannelId: string | null = null;

        for await (const message of objects) {
            if (currentChannelId === null) currentChannelId = message.channel_id;

            if (currentChannelId !== message.channel_id) {
                if (chunk.length > 0)
                    yield { page, chunk, channelId: currentChannelId };

                page = 1;
                chunk = [];
                currentChannelId = message.channel_id;
            }

            chunk.push(message);

            if (chunk.length >= PAGE_SIZE) {
                yield { page, chunk, channelId: currentChannelId };
                page++;
                chunk = [];
            }
        }

        if (chunk.length > 0 && currentChannelId !== null)
            yield { page, chunk, channelId: currentChannelId };
    }
}
