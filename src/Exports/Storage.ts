import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { Config } from "../Config.js";

export const s3 = new S3Client({
    region: "auto",
    endpoint: `https://${Config.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
        accessKeyId: Config.R2_ACCESS_KEY_ID,
        secretAccessKey: Config.R2_SECRET_ACCESS_KEY
    }
});

export async function generateDownloadURL(objectKey: string): Promise<string> {
    return getSignedUrl(
        s3,
        new GetObjectCommand({
            Bucket: Config.R2_BUCKET,
            Key: objectKey
        }),
        { expiresIn: 5 * 60 }
    );
}
