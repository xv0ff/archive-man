import { Pool } from "pg";
import { Config } from "../Config.js";
import { Database } from "./Database.js";

export async function createDatabase(): Promise<Database> {
    const pool = new Pool({
        database: Config.POSTGRESQL_DB,
        user: Config.POSTGRESQL_USER,
        password: Config.POSTGRESQL_PASSWORD,
        host: Config.POSTGRESQL_HOST,
        port: Config.POSTGRESQL_PORT,
        max: Config.POSTGRESQL_POOL_MAX
    });

    const database = new Database(pool);

    try {
        await database.initialize();
        return database;
    } catch (error) {
        await pool.end();
        throw error;
    }
}
