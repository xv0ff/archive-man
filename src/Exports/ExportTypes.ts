export interface DBExportJob {
    guildId: string;
}

export enum DBExportStatus {
    Pending,
    Processing,
    Done
}
