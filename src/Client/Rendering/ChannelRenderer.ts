import type { ChannelType } from "discord.js";

import type { MainElements } from "./Renderer.js";
import { type ArchiveCache, DEFAULT_PAGE_SIZE } from "../Data/ArchiveCache.js";
import type { ArchiveLoader } from "../Data/ArchiveLoader.js";
import type { DBChannel, DBMessage, DBThread } from "../../Database/DatabaseSchema.js";

import { MessageRenderer } from "./MessageRenderer.js";

type Position = "before" | "after";

interface ScrollPosition {
    anchorId: string;
    offset: number;
}

const SCROLL_THRESHOLD = 100;

const START_TEXT = "This is the beginning of this channel's message history.";
const END_TEXT = "This is the end of this channel's message history.";
const EMPTY_TEXT = "This channel has no messages to display.";

const CHANNEL_TYPE_TO_ICON: Partial<Record<ChannelType, string>> = {
    0: "text",
    2: "voice",
    4: "category",
    15: "forum"
};

export class ChannelRenderer {
    public focusedChannel: HTMLDivElement | null = null;

    /**
     * Persistent slots at the top/bottom of the message list. Messages are always
     * inserted next to them; the "beginning/end of history" separators live inside
     * them and only appear once the cache says there is nothing more to load.
     */
    private readonly historyStart = ChannelRenderer.createSlot();
    private readonly historyEnd = ChannelRenderer.createSlot();

    private readonly scrollPositions = new Map<string, ScrollPosition>();

    /** IDs of messages currently in the DOM (reset on every full render). */
    private renderedIds = new Set<string>();
    private loading: Record<Position, boolean> = { before: false, after: false };

    private renderVersion = 0;
    private scrollObserverAttached = false;

    constructor(
        private readonly cache: ArchiveCache,
        private readonly loader: ArchiveLoader,
        private readonly messageRenderer: MessageRenderer,
        private readonly elements: MainElements
    ) { }

    public updateChannelHeader(channelData: DBChannel | DBThread): void {
        const channelIcon = CHANNEL_TYPE_TO_ICON[channelData.type as ChannelType] ?? "text";

        this.elements.channelHeader.className = `${channelIcon}-channel`;
        this.elements.channelHeaderName.textContent = channelData.name;
    }

    public updateFocusedChannel(channel: HTMLDivElement): void {
        this.focusedChannel?.classList.remove("focused");

        this.focusedChannel = channel;
        this.focusedChannel.classList.add("focused");

        /** Invalidates any in-flight loads for the previous channel. */
        this.renderVersion++;
    }

    public observeMessageScroll(): void {
        if (this.scrollObserverAttached) return;
        this.scrollObserverAttached = true;

        const container = this.elements.channelContent;

        container.addEventListener("scroll", () => {
            if (this.isNearTop(container)) void this.loadMore("before");
            if (this.isNearBottom(container)) void this.loadMore("after");
        }, { passive: true });
    }

    public async loadInitialMessages(): Promise<void> {
        const channel = this.focusedChannel;
        if (!channel) return;

        const channelId = channel.dataset.id!;
        const version = this.beginRender();

        const messagesData = await this.loader.loadMessages(channelId, { limit: DEFAULT_PAGE_SIZE });
        if (!this.isCurrentRender(channel, version)) return;

        const elements = await this.buildMessages(messagesData, channel, version);
        if (!this.isCurrentRender(channel, version)) return;

        this.insertMessages(elements, "after");
        this.updateHistorySeparators(channelId);
        this.scrollToBottom();

        /** If the first page doesn't fill the viewport there will be no scroll events. */
        await this.fillViewport(channel, version);
        if (this.isCurrentRender(channel, version)) this.scrollToBottom();
    }

    public async restoreMessages(): Promise<void> {
        const channel = this.focusedChannel;
        if (!channel) return;

        const channelId = channel.dataset.id!;
        const position = this.scrollPositions.get(channelId);
        const anchorData = position
            ? this.cache.getMessage(channelId, position.anchorId)
            : undefined;

        if (!position || !anchorData) {
            await this.loadInitialMessages();
            return;
        }

        const version = this.beginRender();
        const [olderData, newerData] = await Promise.all([
            this.loader.loadMessages(channelId, { before: position.anchorId, limit: DEFAULT_PAGE_SIZE }),
            this.loader.loadMessages(channelId, { after: position.anchorId, limit: DEFAULT_PAGE_SIZE })
        ]);

        if (!this.isCurrentRender(channel, version)) return;

        const [older, [anchorElement], newer] = await Promise.all([
            this.buildMessages(olderData, channel, version),
            this.buildMessages([anchorData], channel, version),
            this.buildMessages(newerData, channel, version)
        ]);

        if (!this.isCurrentRender(channel, version) || !anchorElement) return;

        this.insertMessages([anchorElement], "after");
        this.insertMessages(older, "before");
        this.insertMessages(newer, "after");
        this.updateHistorySeparators(channelId);

        const containerRect = this.elements.channelContent.getBoundingClientRect();
        const anchorRect = anchorElement.getBoundingClientRect();
        const newOffset = anchorRect.top - containerRect.top;

        this.elements.channelContent.scrollTop += newOffset - position.offset;
    }

    private async loadMore(position: Position): Promise<void> {
        const channel = this.focusedChannel;

        if (!channel || this.loading[position]) return;

        const channelId = channel.dataset.id!;
        const pages = this.cache.messages.get(channelId);

        if (!pages) return;

        const messages = this.elements.channelContent.querySelectorAll<HTMLElement>(".message");
        const edge = position === "before" ? messages[0] : messages[messages.length - 1];
        const cursor = edge?.dataset.id;

        if (!cursor) return;

        /**
         * Ask whether anything exists beyond the message at the DOM edge (cached or on
         * the server), not whether the server has more than the cache holds.
         */
        if (!pages.canLoad(cursor, position)) return;

        /** Capture before awaiting: the channel may change while we load. */
        const version = this.renderVersion;
        this.loading[position] = true;

        let loadedAny = false;

        try {
            const messagesData = await this.loader.loadMessages(channelId, {
                [position]: cursor,
                limit: DEFAULT_PAGE_SIZE
            });

            if (!this.isCurrentRender(channel, version)) return;

            const elements = await this.buildMessages(messagesData, channel, version);
            if (!this.isCurrentRender(channel, version)) return;

            /** Anchor right before the DOM change so scrolling during the awaits can't skew it. */
            const anchor = position === "before" ? this.captureScrollAnchor() : null;

            this.insertMessages(elements, position);
            this.updateHistorySeparators(channelId);

            if (anchor) this.restoreScrollAnchor(anchor);

            loadedAny = elements.length > 0;
        } finally {
            if (this.renderVersion === version) this.loading[position] = false;
        }

        /**
         * A short (e.g. cache-served) page may not scroll the container, so no new scroll
         * event would fire. Re-check manually; this ends once canLoad returns false.
         */
        if (loadedAny && this.isCurrentRender(channel, version)) {
            const container = this.elements.channelContent;
            const stillNear = position === "before" ? this.isNearTop(container) : this.isNearBottom(container);
            if (stillNear) this.loadMore(position);
        }
    }

    private async fillViewport(channel: HTMLDivElement, version: number): Promise<void> {
        const container = this.elements.channelContent;

        while (this.isCurrentRender(channel, version) && container.scrollHeight <= container.clientHeight) {
            const previousCount = this.renderedIds.size;
            await this.loadMore("before");
            if (this.renderedIds.size === previousCount) return;
        }
    }

    private beginRender(): number {
        this.renderedIds = new Set();
        this.loading = { before: false, after: false };

        this.historyStart.replaceChildren();
        this.historyEnd.replaceChildren();
        this.elements.channelContent.replaceChildren(this.historyStart, this.historyEnd);

        return ++this.renderVersion;
    }

    private async buildMessages(messagesData: DBMessage[], channel: HTMLDivElement, version: number): Promise<HTMLElement[]> {
        const fresh = messagesData.filter(data => !this.renderedIds.has(data.id));

        const elements = await Promise.all(fresh.map(async data => {
            const element = await this.messageRenderer.createMessage(data);
            element.dataset.id = data.id;
            return element;
        }));

        return this.isCurrentRender(channel, version) ? elements : [];
    }

    private insertMessages(elements: HTMLElement[], position: Position): void {
        if (elements.length === 0) return;

        for (const element of elements)
            this.renderedIds.add(element.dataset.id!);

        const fragment = document.createDocumentFragment();
        fragment.append(...elements);

        if (position === "before") {
            this.historyStart.after(fragment);
        } else {
            this.historyEnd.before(fragment);
        }
    }

    private updateHistorySeparators(channelId: string): void {
        const pages = this.cache.messages.get(channelId);
        const empty = this.renderedIds.size === 0;

        const messages = this.elements.channelContent.querySelectorAll<HTMLElement>(".message");
        const firstId = messages[0]?.dataset.id;
        const lastId = messages[messages.length - 1]?.dataset.id;

        const atStart = !pages || !firstId || !pages.canLoad(firstId, "before");
        const atEnd = !pages || !lastId || !pages.canLoad(lastId, "after");

        this.setSeparator(
            this.historyStart,
            "message-history-start",
            atStart ? (empty ? EMPTY_TEXT : START_TEXT) : null
        );

        this.setSeparator(
            this.historyEnd,
            "message-history-end",
            atEnd && !empty ? END_TEXT : null
        );
    }

    private setSeparator(slot: HTMLDivElement, id: string, text: string | null): void {
        if (text === null) {
            slot.replaceChildren();
            return;
        }

        if (slot.firstElementChild?.textContent === text) return;

        const wrapper = document.createElement("div");
        const separator = document.createElement("span");

        wrapper.id = id;
        wrapper.className = "message-history-separator-wrapper";
        separator.className = "message-history-separator";
        separator.textContent = text;

        wrapper.append(separator);
        slot.replaceChildren(wrapper);
    }

    private static createSlot(): HTMLDivElement {
        /** No layout impact (e.g. flex gaps) when empty */
        const slot = document.createElement("div");
        slot.style.display = "contents";
        return slot;
    }

    private captureScrollAnchor(): { element: HTMLElement; offset: number } | null {
        const containerRect = this.elements.channelContent.getBoundingClientRect();
        const messages = this.elements.channelContent.querySelectorAll<HTMLElement>(".message");

        for (const message of messages) {
            const rect = message.getBoundingClientRect();

            if (rect.bottom > containerRect.top)
                return { element: message, offset: rect.top - containerRect.top };
        }

        return null;
    }

    private restoreScrollAnchor(anchor: { element: HTMLElement; offset: number }): void {
        const containerRect = this.elements.channelContent.getBoundingClientRect();
        const anchorRect = anchor.element.getBoundingClientRect();
        const newOffset = anchorRect.top - containerRect.top;
        this.elements.channelContent.scrollTop += newOffset - anchor.offset;
    }

    private scrollToBottom(): void {
        const container = this.elements.channelContent;
        container.scrollTop = container.scrollHeight;
    }

    public saveMessageScrollPosition(): void {
        const channel = this.focusedChannel;
        if (!channel) return;

        const anchor = this.captureScrollAnchor();
        if (!anchor) return;

        this.scrollPositions.set(channel.dataset.id!, {
            anchorId: anchor.element.dataset.id!,
            offset: anchor.offset
        });
    }

    public hasScrollPosition(channelId: string): boolean {
        return this.scrollPositions.has(channelId);
    }

    private isCurrentRender(channel: HTMLDivElement, version: number): boolean {
        return this.focusedChannel === channel && this.renderVersion === version;
    }

    private isNearBottom(element: HTMLElement): boolean {
        return (element.scrollHeight - element.scrollTop - element.clientHeight) < SCROLL_THRESHOLD;
    }

    private isNearTop(element: HTMLElement): boolean {
        return element.scrollTop < SCROLL_THRESHOLD;
    }
}
