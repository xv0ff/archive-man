import type { ChannelType } from "discord.js";

import type {
    DBChannel,
    DBMember,
    DBThread
} from "../../Database/DatabaseSchema.js";

import { IndexedMap } from "../Data/IndexedMap.js";

import type { ArchiveCache } from "../Data/ArchiveCache.js";
import type { ArchiveLoader } from "../Data/ArchiveLoader.js";
import type { MainElements } from "./Renderer.js";

type Position = "before" | "after";

interface DOMThread {
    data: DBThread;
    element: HTMLDivElement;
}

interface DOMChannel {
    data: DBChannel;
    element: HTMLDivElement;
    threads: IndexedMap<string, DOMThread>;
}

interface DOMMember {
    data: DBMember;
    element: HTMLDivElement;
}

const DEFAULT_ICON_PATH = "/assets/default-icon.png";

const CHANNEL_TYPE_TO_ICON: Partial<Record<ChannelType, string>> = {
    0: "text",
    2: "voice",
    4: "category",
    15: "forum"
};

export class SidebarRenderer {
    private readonly channels = new IndexedMap<string, DOMChannel>();
    private readonly members = new IndexedMap<string, DOMMember>();
    private readonly threadsLoading = new Set<string>();

    private memberLoading = false;

    constructor(
        private readonly cache: ArchiveCache,
        private readonly loader: ArchiveLoader,
        private readonly elements: MainElements,
        private readonly onChannelSelect: (channel: HTMLDivElement, channelData: DBChannel | DBThread) => void
    ) { }

    public observeMemberSidebar(): void {
        const sidebar = this.elements.memberSidebar;
        sidebar.addEventListener("scroll", () => this.handleMemberScroll(), { passive: true });
        this.fillMemberSidebar();
    }

    private async handleMemberScroll(): Promise<void> {
        if (this.memberLoading) return;

        const sidebar = this.elements.memberSidebar;
        if (sidebar.scrollHeight <= sidebar.clientHeight) return;

        if (SidebarRenderer.isNearBottom(sidebar)) await this.loadMembers("after", true);
        else if (SidebarRenderer.isNearTop(sidebar)) await this.loadMembers("before", true);
    }

    private async fillMemberSidebar(): Promise<void> {
        const sidebar = this.elements.memberSidebar;

        if (sidebar.clientHeight === 0) return;

        while (
            sidebar.scrollHeight <= sidebar.clientHeight &&
            this.cache.members.hasMoreAfter &&
            !this.memberLoading
        ) {
            const previousSize = this.members.size;
            await this.loadMembers("after");
            if (this.members.size === previousSize) return;
        }
    }

    private async loadMembers(direction: Position, preserveScroll = false): Promise<void> {
        if (this.memberLoading) return;

        const hasMore = direction === "before"
            ? this.cache.members.hasMoreBefore
            : this.cache.members.hasMoreAfter;

        if (!hasMore) return;

        const boundaryMember = direction === "before"
            ? this.members.first()
            : this.members.last();

        if (this.members.size > 0 && !boundaryMember) return;

        const sidebar = this.elements.memberSidebar;

        const previousHeight = sidebar.scrollHeight;
        const previousTop = sidebar.scrollTop;
        const previousBottomDistance = previousHeight - previousTop - sidebar.clientHeight;

        this.memberLoading = true;

        try {
            const options = boundaryMember ? { [direction]: boundaryMember.data.id } : {};
            const members = await this.loader.loadMembers(options);

            if (members.length === 0) return;

            this.updateMembers(members, direction);

            if (!preserveScroll) return;

            if (direction === "before") {
                const newOffset = sidebar.scrollHeight - previousHeight;
                sidebar.scrollTop = previousTop + newOffset;
            } else {
                const newOffset = sidebar.scrollHeight - sidebar.clientHeight;
                sidebar.scrollTop = newOffset - previousBottomDistance;
            }
        } finally {
            this.memberLoading = false;
        }
    }

    /**
     * Loads one page of threads for a channel (or every remaining page when `all` is true)
     * and renders them under it.
     */
    public async loadThreads(channelId: string, all = false): Promise<void> {
        const channel = this.channels.get(channelId);
        if (!channel || this.threadsLoading.has(channelId)) return;

        this.threadsLoading.add(channelId);

        try {
            do {
                const pages = this.cache.threads.get(channelId);
                if (pages && !pages.hasMoreAfter) return;

                const last = channel.threads.last();
                const previousSize = channel.threads.size;

                const threads = await this.loader.loadThreads(
                    channelId,
                    last ? { after: last.data.id } : {}
                );

                this.updateThreads(threads, channelId);

                if (channel.threads.size === previousSize) return;
            } while (all);
        } finally {
            this.threadsLoading.delete(channelId);
        }
    }

    public updateMetadata(): void {
        const metadata = this.cache.getMetadata()!;

        this.elements.topbarIcon.src = metadata.icon_url ?? DEFAULT_ICON_PATH;
        this.elements.topbarTitle.innerText = metadata.name ?? "Unknown Server";
        this.elements.serverHeaderName.innerText = metadata.name ?? "Unknown Server";
        this.elements.memberCount.innerText = `Members - ${metadata.member_count}`;
    }

    public updateChannels(channelsData: DBChannel[]): void {
        const fragment = document.createDocumentFragment();

        for (const channelData of channelsData) {
            if (this.channels.has(channelData.id)) continue;

            const element = this.createChannel(channelData);

            this.channels.set(channelData.id, {
                data: channelData,
                element,
                threads: new IndexedMap()
            });

            fragment.append(element);
        }

        this.elements.channelSidebar.append(fragment);
    }

    public updateThreads(threadsData: DBThread[], parentId: string): void {
        const channel = this.channels.get(parentId);

        if (!channel || threadsData.length === 0) return;

        const newThreads: DBThread[] = [];
        const incomingIds = new Set<string>();

        for (const threadData of threadsData) {
            if (channel.threads.has(threadData.id)) continue;
            if (incomingIds.has(threadData.id)) continue;

            incomingIds.add(threadData.id);
            newThreads.push(threadData);
        }

        if (newThreads.length === 0) return;

        const previousLastThread = channel.threads.last();
        const fragment = document.createDocumentFragment();

        if (previousLastThread)
            this.addLowerThreadSpine(previousLastThread.element);

        for (let i = 0; i < newThreads.length; i++) {
            const threadData = newThreads[i];
            const element = this.createThread(threadData);

            if (i < newThreads.length - 1)
                this.addLowerThreadSpine(element);

            channel.threads.set(threadData.id, {
                data: threadData,
                element
            });

            if (!channel.element.classList.contains("expanded"))
                element.style.display = "none";

            fragment.append(element);
        }

        const insertionPoint = previousLastThread
            ? previousLastThread.element.nextSibling
            : channel.element.nextSibling;

        this.elements.channelSidebar.insertBefore(
            fragment,
            insertionPoint
        );
    }

    public updateMembers(membersData: DBMember[], position: Position): void {
        const newMembers: DBMember[] = [];
        const incomingIds = new Set<string>();

        for (const memberData of membersData) {
            if (this.members.has(memberData.id)) continue;
            if (incomingIds.has(memberData.id)) continue;

            incomingIds.add(memberData.id);
            newMembers.push(memberData);
        }

        if (newMembers.length === 0) return;

        const fragment = document.createDocumentFragment();

        for (const memberData of newMembers) {
            const element = this.createMember(memberData);

            fragment.append(element);
        }

        if (position === "before") {
            for (let i = newMembers.length - 1; i >= 0; i--) {
                const memberData = newMembers[i];

                this.members.prepend(memberData.id, {
                    data: memberData,
                    element: fragment.childNodes[i] as HTMLDivElement
                });
            }

            this.elements.memberSidebar.prepend(fragment);
        } else {
            for (let i = 0; i < newMembers.length; i++) {
                const memberData = newMembers[i];

                this.members.set(memberData.id, {
                    data: memberData,
                    element: fragment.childNodes[i] as HTMLDivElement
                });
            }

            this.elements.memberSidebar.append(fragment);
        }
    }

    private createChannel(channelData: DBChannel): HTMLDivElement {
        const type = channelData.type as ChannelType;

        if (type === 4) {
            const category = document.createElement("div");
            const categoryName = document.createElement("span");

            category.dataset.id = channelData.id;
            category.className = "channel category";

            categoryName.className = "channel-name";
            categoryName.textContent = channelData.name;

            category.append(categoryName);

            return category;
        }

        const icon = CHANNEL_TYPE_TO_ICON[type] ?? "text";

        const channel = document.createElement("div");
        const channelIcon = document.createElement("div");
        const channelName = document.createElement("span");

        channel.dataset.id = channelData.id;
        channel.className = `channel ${icon}`;

        channelIcon.className = "channel-icon mask";

        channelName.className = "channel-name";
        channelName.textContent = channelData.name;

        channel.addEventListener("click", () => {
            this.onChannelSelect(channel, channelData);
        });

        channel.append(channelIcon, channelName);

        if (type !== 2) {
            const expandButton = document.createElement("div");

            expandButton.className = "channel-expand-button mask";

            expandButton.addEventListener("click", (event) => {
                event.stopPropagation();

                const expanded = channel.classList.toggle("expanded");
                const channelState = this.channels.get(channelData.id);

                if (!channelState) return;

                for (const [, thread] of channelState.threads) {
                    thread.element.style.display = expanded
                        ? "flex"
                        : "none";
                }

                /** Load any remaining pages of threads once the user opens the channel. */
                if (expanded) this.loadThreads(channelData.id, true);
            });

            channel.append(expandButton);
        }

        return channel;
    }

    private createThread(threadData: DBThread): HTMLDivElement {
        const thread = document.createElement("div");
        const upperThreadSpine = document.createElement("div");
        const threadName = document.createElement("span");

        thread.dataset.id = threadData.id;
        thread.dataset.parentId = threadData.parent_id;
        thread.className = "thread";

        upperThreadSpine.className = "thread-spine mask";

        threadName.className = "thread-name";
        threadName.textContent = threadData.name;

        thread.addEventListener("click", () => {
            this.onChannelSelect(thread, threadData);
        });

        thread.append(
            upperThreadSpine,
            threadName
        );

        return thread;
    }

    private createMember(memberData: DBMember): HTMLDivElement {
        const member = document.createElement("div");
        const memberIcon = document.createElement("img");
        const memberName = document.createElement("span");

        member.dataset.id = memberData.id;
        member.className = "member";

        memberIcon.className = "member-icon";
        memberIcon.src = memberData.avatar ?? DEFAULT_ICON_PATH;

        memberName.className = "member-name";
        memberName.textContent = memberData.username;

        member.append(
            memberIcon,
            memberName
        );

        return member;
    }

    private addLowerThreadSpine(thread: HTMLDivElement): void {
        const lowerThreadSpine = document.createElement("div");
        const threadSpineBorder = document.createElement("div");

        lowerThreadSpine.className = "thread-spine inverted mask";
        threadSpineBorder.className = "thread-spine-border";

        thread.append(
            lowerThreadSpine,
            threadSpineBorder
        );
    }

    // Large buffer so the next page loads before the user hits the very edge.
    private static isNearBottom(element: HTMLElement, buffer = 200): boolean {
        return (element.scrollHeight - element.scrollTop - element.clientHeight) < buffer;
    }

    private static isNearTop(element: HTMLElement, buffer = 200): boolean {
        return element.scrollTop < buffer;
    }
}
