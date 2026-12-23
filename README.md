# Archive Man
Archive Man is a Discord bot and archival platform that preserves server data in a structured PostgreSQL database and lets you explore archived conversations through a familiar interface. You can navigate channels, browse message history, view attachments, and explore threads through a viewer inspired by Discord itself. A sort of Wayback Machine for Discord servers.

![Demo](assets/demo.gif)

## Features
- Preserve Discord server data in a structured PostgreSQL database.
- Navigate archived conversations through a Discord-inspired web interface.
- Explore server channels, threads, members, and message history.
- Manage and retrieve server archives directly through Discord commands.

## Requirements
- Docker Desktop or Docker Engine with Docker Compose.

## Installation
Clone the repository:
```bash
git clone https://github.com/xv0ff/archive-man.git
cd archive-man
```
Or alternatively, visit the releases tab.

## Configuration
### 1. Configure environment variables
Create a `.env` file in the project root:
```env
BOT_TOKEN=[YOUR DISCORD BOT TOKEN]

POSTGRESQL_DB=archive_man_db
POSTGRESQL_USER=archive_man
POSTGRESQL_PASSWORD=[YOUR DATABASE PASSWORD]
POSTGRESQL_HOST=db
POSTGRESQL_PORT=5432
POSTGRESQL_POOL_MAX=10

R2_BUCKET=[YOUR R2 BUCKET NAME]
R2_ACCOUNT_ID=[YOUR R2 ACCOUNT ID]
R2_ACCESS_KEY_ID=[YOUR R2 ACCESS KEY ID]
R2_SECRET_ACCESS_KEY=[YOUR R2 SECRET ACCESS KEY]

REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=[YOUR REDIS PASSWORD]

SERVER_HOST=0.0.0.0
SERVER_PORT=3000
SERVER_PUBLIC_URL=http://localhost:3000

DB_ARCHIVE_LIFETIME=86400
DB_WRITE_CHUNK_SIZE=65536
```

### 2. Start the application
```bash
docker compose up --build
```

### 3. Stop the application
```bash
docker compose down
```

## Acknowledgements
This project was heavily inspired by [ABCxFF's Archive Man](https://github.com/abcxff/archive-man).

## Disclaimer
Archive Man is under active development. Bugs, performance issues, and incomplete functionality are expected. Improvements and additional features are being developed continuously.

## TODO
- Strengthen application security and harden existing functionality.
- Implement the MediaViewer for browsing archived attachments and media.
- Optimize PostgreSQL queries and improve database performance.
