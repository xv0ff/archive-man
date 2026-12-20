import type { Formatter } from "../Formatting/Formatter.js";
import type { ArchiveAPI } from "../Data/ArchiveAPI.js";
import type { ArchiveCache } from "../Data/ArchiveCache.js";
import type { ArchiveLoader } from "../Data/ArchiveLoader.js";

import { SidebarRenderer } from "./SidebarRenderer.js";
import { MessageRenderer } from "./MessageRenderer.js";
import { ChannelRenderer } from "./ChannelRenderer.js";

export interface MainElements {
    serverHeader: HTMLDivElement;
    serverHeaderName: HTMLSpanElement;
    topbarIcon: HTMLImageElement;
    topbarTitle: HTMLSpanElement;
    memberCount: HTMLSpanElement;
    memberSidebar: HTMLDivElement;
    channelSidebar: HTMLDivElement;
    channelContent: HTMLDivElement;
    channelHeader: HTMLDivElement;
    channelHeaderIcon: HTMLDivElement;
    channelHeaderName: HTMLSpanElement;
}

const MAIN_ELEMENTS = {
    serverHeader: document.getElementById("server-header") as HTMLDivElement,
    serverHeaderName: document.getElementById("server-header-name") as HTMLSpanElement,
    topbarIcon: document.getElementById("topbar-icon") as HTMLImageElement,
    topbarTitle: document.getElementById("topbar-title") as HTMLSpanElement,
    memberCount: document.getElementById("member-count") as HTMLSpanElement,
    memberSidebar: document.getElementById("member-sidebar") as HTMLDivElement,
    channelSidebar: document.getElementById("channel-sidebar") as HTMLDivElement,
    channelContent: document.getElementById("channel-content") as HTMLDivElement,
    channelHeader: document.getElementById("channel-header") as HTMLDivElement,
    channelHeaderIcon: document.getElementById("channel-header-icon") as HTMLDivElement,
    channelHeaderName: document.getElementById("channel-header-name") as HTMLSpanElement
} satisfies MainElements

export class Renderer {
    public readonly sidebar: SidebarRenderer;
    public readonly messages: MessageRenderer;
    public readonly channel: ChannelRenderer;

    constructor(
        api: ArchiveAPI,
        private readonly cache: ArchiveCache,
        private readonly loader: ArchiveLoader,
        formatter: Formatter
    ) {
        this.messages = new MessageRenderer(api, formatter);
        this.channel = new ChannelRenderer(cache, loader, this.messages, MAIN_ELEMENTS);
        this.sidebar = new SidebarRenderer(cache, loader, MAIN_ELEMENTS,
            (element, data) => {
                this.channel.saveMessageScrollPosition();
                this.channel.updateFocusedChannel(element);
                this.channel.updateChannelHeader(data);

                const render = this.channel.hasScrollPosition(data.id)
                    ? this.channel.restoreMessages()
                    : this.channel.loadInitialMessages();

                render.catch(console.error);
            }
        );
    }

    public async initialize(): Promise<void> {
        await this.loader.loadStatic();

        this.sidebar.updateMetadata();
        this.sidebar.observeMemberSidebar();
        this.sidebar.updateMembers(await this.loader.loadMembers(), "after");
        this.sidebar.updateChannels(await this.loader.loadChannels());
        this.channel.observeMessageScroll();

        await Promise.all([...this.cache.channels.values()]
            .filter(channel => channel.type !== 2 && channel.type !== 4)
            .map(channel => this.sidebar.loadThreads(channel.id))
        );

        const firstChannel = document.querySelector<HTMLDivElement>(".channel:not(.category)");
        if (firstChannel) firstChannel.click();
    }
}
