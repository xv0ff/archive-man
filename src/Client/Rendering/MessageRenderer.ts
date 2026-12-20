import type { APIEmbed, Attachment } from "discord.js";
import type { DBMessage } from "../../Database/DatabaseSchema.js";
import type { Formatter } from "../Formatting/Formatter.js";

import { MediaViewer } from "./MediaViewer.js";
import { ArchiveAPI } from "../Data/ArchiveAPI.js";
import { getSnowflakeDate } from "../../Utility/Util.js";

const DEFAULT_ICON_PATH = "/assets/default-icon.png";

const isVisualMedia = (value: Attachment): value is Attachment & { contentType: string } => {
    const type = value.contentType?.split("/")[0];
    const visualMediaType = type === "video" || type === "image" || type === "audio" ? type : null;
    return visualMediaType !== null;
}

const formatBytes = (bytes: number): string => {
    if (bytes === 0) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const index = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${parseFloat((bytes / 1024 ** index).toFixed(2))} ${units[index]}`;
}

export class MessageRenderer {
    private readonly mediaViewer = new MediaViewer();

    constructor(
        private readonly api: ArchiveAPI,
        private readonly formatter: Formatter
    ) { }

    public async createMessage(messageData: DBMessage): Promise<HTMLDivElement> {
        const message = document.createElement("div");

        const messageAuthorIcon = document.createElement("img");
        const messageAuthorHeader = document.createElement("div");
        const messageAuthorName = document.createElement("span");
        const messageTimestamp = document.createElement("time");

        const timestamp = getSnowflakeDate(messageData.id);

        message.className = "message";
        messageAuthorIcon.className = "message-author-icon";
        messageAuthorIcon.src = messageData.author_avatar ?? DEFAULT_ICON_PATH;
        messageAuthorHeader.className = "message-author-header";
        messageAuthorName.className = "message-author-name";
        messageAuthorName.innerText = messageData.author_username;
        messageTimestamp.className = "message-timestamp";
        messageTimestamp.dateTime = timestamp.toISOString();
        messageTimestamp.textContent = timestamp.toLocaleString("en-US", {
            month: "numeric",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit"
        });

        messageAuthorHeader.append(
            messageAuthorName,
            messageTimestamp
        );

        message.append(
            messageAuthorIcon,
            messageAuthorHeader
        );

        if (messageData.content) {
            const messageContent = document.createElement("div");
            const formattedContent = this.formatter.format(messageData.content);
            messageContent.className = "message-content";
            messageContent.append(formattedContent);
            message.append(messageContent);
        }

        if (messageData.attachments || messageData.embeds) {
            const messageAccessories = document.createElement("div");
            messageAccessories.className = "message-accessories";
            message.append(messageAccessories);

            if (messageData.attachments) {
                const messageAttachments = await this.createAttachments(messageData.attachments);
                messageAccessories.append(messageAttachments);
            }

            if (messageData.embeds) {
                const messageEmbeds = this.createEmbeds(messageData.embeds);
                messageAccessories.append(messageEmbeds);
            }
        }

        return message;
    }

    private async createAttachments(attachments: Attachment[]): Promise<DocumentFragment> {
        const fragment = document.createDocumentFragment();

        let visualMediaContainer: HTMLDivElement | null = null;
        let nonVisualMediaContainer: HTMLDivElement | null = null;

        const expiredAttachments = attachments.filter((attachment) => {
            const ex = new URL(attachment.url).searchParams.get("ex");
            return ex === null || Date.now() < parseInt(ex, 16) * 1_000;
        });

        if (expiredAttachments.length)
            await this.refreshAttachments(expiredAttachments);

        for (const attachment of attachments) {
            const visual = isVisualMedia(attachment);

            if (!visualMediaContainer && visual) {
                const visualCount = attachments.filter(isVisualMedia).length;
                visualMediaContainer = document.createElement("div");
                visualMediaContainer.className = `visual-media-container images-${visualCount}`;
                fragment.append(visualMediaContainer);
            }

            if (!nonVisualMediaContainer && !visual) {
                nonVisualMediaContainer = document.createElement("div");
                nonVisualMediaContainer.className = "non-visual-media-container";
                fragment.append(nonVisualMediaContainer);
            }

            const messageAttachment = this.createAttachment(attachment);
            const container = visual ? visualMediaContainer : nonVisualMediaContainer;
            container!.append(messageAttachment);
        }

        return fragment;
    }

    private createEmbeds(embeds: APIEmbed[]): DocumentFragment {
        const fragment = document.createDocumentFragment();
        for (const embedData of embeds) fragment.append(this.createEmbed(embedData));
        return fragment;
    }

    private createAttachment(attachmentData: Attachment): HTMLElement {
        const visual = isVisualMedia(attachmentData);

        if (visual) {
            let messageAttachment: HTMLElement;

            if (attachmentData.contentType.startsWith("video/")) {
                const videoWrapper = document.createElement("div");
                const video = document.createElement("video");
                const videoPlayButton = document.createElement("div");

                videoWrapper.className = "video-wrapper";
                video.src = attachmentData.url;
                videoPlayButton.className = "video-play-button";

                videoWrapper.append(video, videoPlayButton);
                messageAttachment = videoWrapper;
            } else {
                const image = document.createElement("img");
                image.src = attachmentData.url;
                messageAttachment = image;
            }

            /**
             * messageAttachment.addEventListener("click", () => {
             *    const mediaViewer = this.mediaViewer.create(attachmentData);
             *    document.body.append(mediaViewer);
             * });
             */

            return messageAttachment;
        }

        const nonVisualMediaItem = document.createElement("div");
        const nonVisualMediaItemIcon = document.createElement("img");
        const nonVisualMediaItemInfo = document.createElement("div");
        const nonVisualMediaItemLabel = document.createElement("a");
        const nonVisualMediaItemName = document.createElement("span");
        const nonVisualMediaItemSize = document.createElement("span");
        const nonVisualMediaItemDownload = document.createElement("a");

        nonVisualMediaItem.className = "non-visual-media-item";
        nonVisualMediaItemIcon.className = "non-visual-media-item-icon";
        nonVisualMediaItemIcon.src = "/assets/file.svg";
        nonVisualMediaItemInfo.className = "non-visual-media-item-info";
        nonVisualMediaItemLabel.className = "non-visual-media-item-name";
        nonVisualMediaItemLabel.role = "button";
        nonVisualMediaItemName.innerText = attachmentData.name;
        nonVisualMediaItemSize.className = "non-visual-media-item-size";
        nonVisualMediaItemSize.textContent = formatBytes(attachmentData.size);
        nonVisualMediaItemDownload.className = "non-visual-media-item-download mask";
        nonVisualMediaItemDownload.role = "button";

        const downloadAttachment = () => {
            const link = document.createElement("a");
            link.href = attachmentData.url;
            link.download = attachmentData.name;
            link.click();
        }

        nonVisualMediaItemLabel.addEventListener("click", downloadAttachment);
        nonVisualMediaItemDownload.addEventListener("click", downloadAttachment);

        nonVisualMediaItemLabel.append(
            nonVisualMediaItemName
        );

        nonVisualMediaItemInfo.append(
            nonVisualMediaItemLabel,
            nonVisualMediaItemSize
        );

        nonVisualMediaItem.append(
            nonVisualMediaItemIcon,
            nonVisualMediaItemInfo,
            nonVisualMediaItemDownload
        );

        return nonVisualMediaItem;
    }

    private async refreshAttachments(attachments: Attachment[]): Promise<void> {
        if (attachments.length === 0) return;

        const attachmentUrls = attachments.flatMap((attachment) => [attachment.url, attachment.proxyURL]);
        const response = (await this.api.refreshAttachments({ attachmentUrls })).refreshed_urls;
        const refreshedUrls = new Map(response.map(({ original, refreshed }) => [original, refreshed]));

        for (const attachment of attachments) {
            attachment.url = refreshedUrls.get(attachment.url) ?? attachment.url;
            attachment.proxyURL = refreshedUrls.get(attachment.proxyURL) ?? attachment.proxyURL;
        }
    }

    private createEmbed(embedData: APIEmbed): HTMLDivElement {
        const messageEmbed = document.createElement("div");
        const messageEmbedGrid = document.createElement("div");

        messageEmbed.className = "message-embed";
        messageEmbedGrid.className = "message-embed-grid";

        if (embedData.color) {
            const color = embedData.color.toString(16).padStart(6, "0");
            messageEmbed.style.borderLeftColor = `#${color}`;
        }

        if (embedData.author) {
            const messageEmbedMargin = document.createElement("div");
            messageEmbedMargin.className = "message-embed-margin";
            messageEmbedGrid.append(messageEmbedMargin);

            if (embedData.author.icon_url) {
                const messageEmbedAuthorIcon = document.createElement("img");
                messageEmbedAuthorIcon.className = "message-embed-author-icon";
                messageEmbedAuthorIcon.src = embedData.author.icon_url;
                messageEmbedMargin.append(messageEmbedAuthorIcon);
            }

            const messageEmbedAuthorName = document.createElement("div");
            messageEmbedAuthorName.className = "message-embed-author-name";
            messageEmbedMargin.append(messageEmbedAuthorName);

            if (embedData.author.url) {
                const messageEmbedAuthorUrl = document.createElement("a");
                messageEmbedAuthorUrl.textContent = embedData.author.name;
                messageEmbedAuthorUrl.href = embedData.author.url;
                messageEmbedAuthorName.append(messageEmbedAuthorUrl);
            } else {
                messageEmbedAuthorName.textContent = embedData.author.name;
            }
        }

        if (embedData.title) {
            const messageEmbedTitle = document.createElement("div");
            const formattedTitle = this.formatter.format(embedData.title);
            messageEmbedTitle.className = "message-embed-title";
            messageEmbedGrid.append(messageEmbedTitle);

            if (embedData.url) {
                const messageEmbedUrl = document.createElement("a");
                messageEmbedUrl.href = embedData.url;
                messageEmbedUrl.append(formattedTitle);
                messageEmbedTitle.append(messageEmbedUrl);
            } else {
                messageEmbedTitle.append(formattedTitle);
            }
        }

        if (embedData.description) {
            const messageEmbedDescription = document.createElement("div");
            const formattedDescription = this.formatter.format(embedData.description);
            messageEmbedDescription.className = "message-embed-description";
            messageEmbedDescription.append(formattedDescription);
            messageEmbedGrid.append(messageEmbedDescription);
        }

        if (embedData.fields?.length) {
            const messageEmbedFields = document.createElement("div");
            messageEmbedFields.className = "message-embed-fields";
            messageEmbedGrid.append(messageEmbedFields);

            let inlineCount = 0;

            for (const field of embedData.fields) {
                const messageEmbedField = document.createElement("div");
                messageEmbedField.className = "message-embed-field";
                messageEmbedFields.append(messageEmbedField);

                if (field.inline === true) {
                    const start = (inlineCount % 3) * 4 + 1;
                    const end = start + 4;

                    messageEmbedField.style.gridColumn = `${start} / ${end}`;
                    inlineCount++;
                } else {
                    messageEmbedField.style.gridColumn = "1 / 13";
                    inlineCount = 0;
                }

                const messageEmbedFieldName = document.createElement("div");
                const formattedName = this.formatter.format(field.name);
                messageEmbedFieldName.className = "message-embed-field-name";
                messageEmbedFieldName.append(formattedName);
                messageEmbedField.append(messageEmbedFieldName);

                const messageEmbedFieldValue = document.createElement("div");
                const formattedValue = this.formatter.format(field.value);
                messageEmbedFieldValue.className = "message-embed-field-value";
                messageEmbedFieldValue.append(formattedValue);
                messageEmbedField.append(messageEmbedFieldValue);
            }
        }

        if (embedData.image) {
            const messageEmbedImage = document.createElement("div");
            const messageEmbedImageContent = document.createElement("img");
            messageEmbedImage.className = "message-embed-image";
            messageEmbedImageContent.src = embedData.image.url;
            messageEmbedImage.append(messageEmbedImageContent);
            messageEmbedGrid.append(messageEmbedImage);
        }

        if (embedData.footer || embedData.timestamp)  {
            const messageEmbedFooter = document.createElement("div");
            messageEmbedFooter.className = "message-embed-footer";
            messageEmbedGrid.append(messageEmbedFooter);

            if (embedData.footer?.icon_url) {
                const messageEmbedFooterIcon = document.createElement("img");
                messageEmbedFooterIcon.className = "message-embed-footer-icon";
                messageEmbedFooterIcon.src = embedData.footer.icon_url;
                messageEmbedFooter.append(messageEmbedFooterIcon);
            }

            if (embedData.footer?.text || embedData.timestamp) {
                const messageEmbedFooterText = document.createElement("span");
                messageEmbedFooterText.className = "message-embed-footer-text";
                messageEmbedFooter.append(messageEmbedFooterText);

                if (embedData.footer?.text)
                    messageEmbedFooterText.append(embedData.footer.text);

                if (embedData.footer?.text && embedData.timestamp) {
                    const messageEmbedFooterSeparator = document.createElement("span");
                    messageEmbedFooterSeparator.className = "message-embed-footer-separator";
                    messageEmbedFooterSeparator.textContent = "•";
                    messageEmbedFooterText.append(messageEmbedFooterSeparator);
                }

                if (embedData.timestamp) {
                    const formattedTimestamp = new Date(embedData.timestamp).toLocaleString("en-US", {
                        month: "numeric",
                        day: "numeric",
                        year: "2-digit",
                        hour: "numeric",
                        minute: "2-digit",
                        hour12: true
                    });

                    messageEmbedFooterText.append(formattedTimestamp);
                }
            }
        }

        if (embedData.thumbnail) {
            const messageEmbedThumbnail = document.createElement("div");
            const messageEmbedThumbnailContent = document.createElement("img");
            messageEmbedThumbnail.className = "message-embed-thumbnail";
            messageEmbedThumbnailContent.src = embedData.thumbnail.url;
            messageEmbedThumbnail.append(messageEmbedThumbnailContent);
            messageEmbedGrid.append(messageEmbedThumbnail);
        }

        messageEmbed.append(messageEmbedGrid);

        return messageEmbed;
    }
}
