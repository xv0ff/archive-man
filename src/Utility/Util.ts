/** Gets current time in hh:mm:ss format. */
export const now = (): string =>
    new Date().toTimeString().split(" ")[0];

/** Gets current time in a specific format. */
export const formattedNow = (format: string): string =>
    `<t:${Math.floor(Date.now() / 1_000)}:${format}>`;

/** Represents a specific time in a specific format. */
export const formattedDate = (date: number, format: string): string =>
    `<t:${Math.floor(date / 1_000)}:${format}>`;

/** Extract a date from a Discord snowflake. */
export const getSnowflakeDate = (id: string): Date =>
    new Date(Number((BigInt(id) >> 22n) + 1420070400000n));

/** Split command arguments by commas. */
export const splitArgs = (str: string): string[] =>
    str.split(",").map(v => v.trim()).filter(Boolean);

/** Clamps a number to the specified minimum and maximum range. */
export const clamp = (x: number, min: number, max: number): number =>
    Math.min(Math.max(x, min), max);

/** Normalizes a pagination limit to a valid range. */
export const normalizeLimit = (limit: unknown): number =>
    clamp(Number.isInteger(limit) ? Number(limit) : 100, 1, 100);

/** Groups rows by a value extracted from each row. */
export const groupBy = <T>(rows: T[], key: (row: T) => PropertyKey | null): Record<string, T[]> => {
    return rows.reduce(
        (result, row) => {
            (result[String(key(row))] ??= []).push(row);
            return result;
        },
        {} as Record<string, T[]>
    );
}

/** Logs color-coded and timestamped messages. */
export const Logger = {
    log: (data: string) => console.log(`[${now()}] ${data}`),
    success: (data: string) => console.log(`[\x1b[32m${now()}\x1b[0m] ${data}`),
    warn: (data: string) => console.log(`[\x1b[33m${now()}\x1b[0m] ${data}`),
    error: (data: string) => console.log(`[\x1b[31m${now()}\x1b[0m] ${data}`)
};
