declare global {
    interface BigInt {
        toJSON(): String;
    }
}

/** Allows BigInts to be serialized to JSON */
BigInt.prototype.toJSON = function(): string {
    return this.toString();
};
