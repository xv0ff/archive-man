type Direction = "next" | "previous";

interface IndexedMapNode<K, V> {
    key: K;
    value: V;
    previous: IndexedMapNode<K, V> | null;
    next: IndexedMapNode<K, V> | null;
}

export class IndexedMap<K, V> {
    private readonly nodes = new Map<K, IndexedMapNode<K, V>>();

    private head: IndexedMapNode<K, V> | null = null;
    private tail: IndexedMapNode<K, V> | null = null;

    public get size(): number {
        return this.nodes.size;
    }

    public has(key: K): boolean {
        return this.nodes.has(key);
    }

    public get(key: K): V | undefined {
        return this.nodes.get(key)?.value;
    }

    public getNode(key: K): IndexedMapNode<K, V> | undefined {
        return this.nodes.get(key);
    }

    public getOrInsertComputed(key: K, callback: (key: K) => V): V {
        const existing = this.nodes.get(key);
        if (existing) return existing.value;
        const value = callback(key);
        this.set(key, value);
        return value;
    }

    public set(key: K, value: V): this {
        const existing = this.nodes.get(key);

        if (existing) {
            existing.value = value;
            return this;
        }

        const node: IndexedMapNode<K, V> = {
            key,
            value,
            previous: this.tail,
            next: null
        };

        if (this.tail) {
            this.tail.next = node;
        } else {
            this.head = node;
        }

        this.tail = node;
        this.nodes.set(key, node);

        return this;
    }

    public prepend(key: K, value: V): this {
        const existing = this.nodes.get(key);

        if (existing) {
            existing.value = value;
            return this;
        }

        const node: IndexedMapNode<K, V> = {
            key,
            value,
            previous: null,
            next: this.head
        };

        if (this.head) {
            this.head.previous = node;
        } else {
            this.tail = node;
        }

        this.head = node;
        this.nodes.set(key, node);

        return this;
    }

    public delete(key: K): boolean {
        const node = this.nodes.get(key);

        if (!node) return false;

        if (node.previous) {
            node.previous.next = node.next;
        } else {
            this.head = node.next;
        }

        if (node.next) {
            node.next.previous = node.previous;
        } else {
            this.tail = node.previous;
        }

        node.previous = null;
        node.next = null;

        return this.nodes.delete(key);
    }

    public at(index: number): V | undefined {
        return this.nodeAt(index)?.value;
    }

    public keyAt(index: number): K | undefined {
        return this.nodeAt(index)?.key;
    }

    public first(): V | undefined {
        return this.head?.value;
    }

    public last(): V | undefined {
        return this.tail?.value;
    }

    public *keys(): IterableIterator<K> {
        let current = this.head;

        while (current) {
            yield current.key;
            current = current.next;
        }
    }

    public *values(): IterableIterator<V> {
        let current = this.head;

        while (current) {
            yield current.value;
            current = current.next;
        }
    }

    public slice(start?: number, end?: number):  V[] {
        const size = this.size;
        const result: V[] = [];

        let startIndex = start ?? 0;
        let endIndex = end ?? size;

        if (startIndex < 0) startIndex = Math.max(size + startIndex, 0);
        else startIndex = Math.min(startIndex, size);

        if (endIndex < 0) endIndex = Math.max(size + endIndex, 0);
        else endIndex = Math.min(endIndex, size);

        if (startIndex >= endIndex) return result;

        return this.walk(this.nodeAt(startIndex), "next", endIndex - startIndex);
    }

    public toArray(): V[] {
        return this.walk(this.head, "next");
    }

    public clear(): void {
        this.nodes.clear();
        this.head = null;
        this.tail = null;
    }

    public nodeAt(index: number): IndexedMapNode<K, V> | null {
        if (index < 0) index += this.size;
        if (index < 0 || index >= this.size) return null;

        if (index <= this.size / 2) {
            let node = this.head;

            for (let i = 0; i < index; i++)
                node = node!.next;

            return node!;
        }

        let node = this.tail;

        for (let i = this.size - 1; i > index; i--)
            node = node!.previous;

        return node!;
    }

    public walk(node: IndexedMapNode<K, V> | null, direction: Direction, limit = Infinity): V[] {
        const result: V[] = [];

        let current: IndexedMapNode<K, V> | null = node;

        while (current && result.length < limit) {
            result.push(current.value);
            current = current[direction];
        }

        return result;
    }

    public *[Symbol.iterator](): IterableIterator<[K, V]> {
        let current = this.head;

        while (current) {
            yield [current.key, current.value];
            current = current.next;
        }
    }
}
