CREATE TABLE IF NOT EXISTS metadata (
    id BIGINT NOT NULL PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    member_count INTEGER NOT NULL,
    icon_url TEXT,
    banner_url TEXT,
    owner_username TEXT NOT NULL,
    owner_id BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS roles (
    guild_id BIGINT NOT NULL REFERENCES metadata(id) ON DELETE CASCADE,
    id BIGINT NOT NULL PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    position INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
    guild_id BIGINT NOT NULL REFERENCES metadata(id) ON DELETE CASCADE,
    id BIGINT NOT NULL PRIMARY KEY,
    username TEXT NOT NULL,
    avatar TEXT,
    roles JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS emojis (
    guild_id BIGINT NOT NULL REFERENCES metadata(id) ON DELETE CASCADE,
    id BIGINT NOT NULL PRIMARY KEY,
    name TEXT NOT NULL,
    animated BOOLEAN NOT NULL,
    image_url TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS channels (
    guild_id BIGINT NOT NULL REFERENCES metadata(id) ON DELETE CASCADE,
    id BIGINT NOT NULL PRIMARY KEY,
    name TEXT NOT NULL,
    type INTEGER NOT NULL,
    parent_id BIGINT,
    position INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS threads (
    guild_id BIGINT NOT NULL REFERENCES metadata(id) ON DELETE CASCADE,
    id BIGINT NOT NULL PRIMARY KEY,
    name TEXT NOT NULL,
    type INTEGER NOT NULL,
    parent_id BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
    guild_id BIGINT NOT NULL REFERENCES metadata(id) ON DELETE CASCADE,
    channel_id BIGINT NOT NULL,
    id BIGINT NOT NULL PRIMARY KEY,
    author_id BIGINT NOT NULL,
    author_username TEXT NOT NULL,
    author_avatar TEXT,
    content TEXT,
    embeds JSONB NOT NULL,
    attachments JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_tokens (
    guild_id BIGINT NOT NULL REFERENCES metadata(id) ON DELETE CASCADE,
    token_hash BYTEA NOT NULL PRIMARY KEY,
    expires_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS exports (
    guild_id BIGINT NOT NULL PRIMARY KEY REFERENCES metadata(id) ON DELETE CASCADE,
    status INTEGER NOT NULL DEFAULT 0,
    object_key TEXT
);

-- Members: Database.exportMembers(), Database.exportMembersStream()
CREATE INDEX IF NOT EXISTS idx_members_guild_id
ON members (guild_id, id);

-- Messages: Database.exportChannelMessages()
CREATE INDEX IF NOT EXISTS idx_messages_channel_id
ON messages (channel_id, id DESC);

-- Messages: Database.exportMessagesStream()
CREATE INDEX IF NOT EXISTS idx_messages_guild_channel
ON messages (guild_id, channel_id, id DESC);

-- Threads: Database.exportChannelThreads()
CREATE INDEX IF NOT EXISTS idx_threads_parent_id
ON threads (parent_id, id DESC);

-- Threads: Database.exportThreadsStream()
CREATE INDEX IF NOT EXISTS idx_threads_guild_parent
ON threads (guild_id, parent_id, id DESC);

-- Emojis: Database.exportEmojis()
CREATE INDEX IF NOT EXISTS idx_emojis_guild_id
ON emojis (guild_id);

-- Roles: Database.exportRoles()
CREATE INDEX IF NOT EXISTS idx_roles_guild_position
ON roles (guild_id, position DESC, id DESC);

-- Channels: Database.exportChannels()
CREATE INDEX IF NOT EXISTS idx_channels_guild_parent_position
ON channels (guild_id, parent_id, position, id);

-- Auth Tokens: Database.deleteExpiredTokens()
CREATE INDEX IF NOT EXISTS idx_auth_tokens_expires
ON auth_tokens (expires_at);

-- Auth Tokens: Database.dropGuild()
CREATE INDEX IF NOT EXISTS idx_auth_tokens_guild_id
ON auth_tokens (guild_id);
