import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import type { BaseEntity } from "../Entities/index.js";



export type NewRecord<T extends BaseEntity> = Omit<T, keyof BaseEntity> & { id?: string };
export type Changes<T extends BaseEntity> = Partial<Omit<T, keyof BaseEntity>>;
export type Filter<T> = Partial<T> | ((record: T) => boolean);

export interface QueryOptions<T> {
    filter?: Filter<T>;
    sortBy?: keyof T & string;
    order?: "asc" | "desc";
    skip?: number;
    limit?: number;
}

type Param = string | number;

export class SqliteRepository<T extends BaseEntity> {
    private readonly db: DatabaseSync;
    private readonly table: string;

    constructor(private readonly model: string, dbPath = "data/app.db") {
        if (!/^\w+$/.test(model)) throw new Error(`Invalid model name: ${model}`);
        if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });

        this.table = `"${model}"`;
        this.db = new DatabaseSync(dbPath);
        this.db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
        this.db.exec(`CREATE TABLE IF NOT EXISTS ${this.table} (id TEXT PRIMARY KEY, data TEXT NOT NULL)`);
    }

    // ---------- Create ----------

    async create(data: NewRecord<T>): Promise<T> {
        return this.insert(data);
    }

    /** All-or-nothing: one failure rolls back every insert. */
    async createMany(items: NewRecord<T>[]): Promise<T[]> {
        return this.transaction(() => items.map((item) => this.insert(item)));
    }

    // ---------- Read ----------

    async findAll(options: QueryOptions<T> = {}): Promise<T[]> {
        return this.query(options);
    }

    async findById(id: string): Promise<T | undefined> {
        return this.get(id);
    }

    async findOne(filter: Filter<T>): Promise<T | undefined> {
        return this.query({ filter, limit: 1 })[0];
    }

    async count(filter?: Filter<T>): Promise<number> {
        if (typeof filter === "function") return this.query({ filter }).length;
        const { where, params } = this.where(filter);
        const row = this.db.prepare(`SELECT COUNT(*) AS n FROM ${this.table} ${where}`).get(...params);
        return Number(row!.n);
    }

    async exists(id: string): Promise<boolean> {
        return this.get(id) !== undefined;
    }

    // ---------- Update and delete ----------

    async update(id: string, changes: Changes<T>): Promise<T | undefined> {
        return this.transaction(() => {
            const current = this.get(id);
            if (!current) return undefined;

            const updated: T = {
                ...current,
                ...changes,
                id: current.id,
                createdAt: current.createdAt,
                updatedAt: new Date().toISOString(),
            };
            this.db.prepare(`UPDATE ${this.table} SET data = ? WHERE id = ?`).run(JSON.stringify(updated), id);
            return updated;
        });
    }

    async delete(id: string): Promise<boolean> {
        const result = this.db.prepare(`DELETE FROM ${this.table} WHERE id = ?`).run(id);
        return Number(result.changes) > 0;
    }

    /** Returns the number removed. An empty object filter matches everything. */
    async deleteMany(filter: Filter<T>): Promise<number> {
        return this.transaction(() => {
            const remove = this.db.prepare(`DELETE FROM ${this.table} WHERE id = ?`);
            const targets = this.query({ filter });
            for (const record of targets) remove.run(record.id);
            return targets.length;
        });
    }

    async clear(): Promise<void> {
        this.db.exec(`DELETE FROM ${this.table}`);
    }

    /** Speeds up filtering and sorting on a field. */
    createIndex(field: keyof T & string): void {
        this.db.exec(
            `CREATE INDEX IF NOT EXISTS "idx_${this.model}_${field}" ON ${this.table} (${this.column(field)})`,
        );
    }

    close(): void {
        this.db.close();
    }

    // ---------- Internals ----------

    private insert(data: NewRecord<T>): T {
        const id = data.id ?? randomUUID();
        const now = new Date().toISOString();
        const record = { ...data, id, createdAt: now, updatedAt: now } as unknown as T;
        this.db.prepare(`INSERT INTO ${this.table} (id, data) VALUES (?, ?)`).run(id, JSON.stringify(record));
        return record;
    }

    private get(id: string): T | undefined {
        const row = this.db.prepare(`SELECT data FROM ${this.table} WHERE id = ?`).get(id);
        return row ? (JSON.parse(row.data as string) as T) : undefined;
    }

    // Field names go into the SQL text, so they are strictly validated
    private path(field: string): string {
        if (!/^\w+$/.test(field)) throw new Error(`Invalid field name: ${field}`);
        return `'$.${field}'`;
    }

    private column(field: string): string {
        const path = this.path(field);
        return field === "id" ? "id" : `json_extract(data, ${path})`;
    }

    private where(filter: object = {}): { where: string; params: Param[] } {
        const params: Param[] = [];
        const clauses = Object.entries(filter).map(([field, value]) => {
            const type = `json_type(data, ${this.path(field)})`;
            if (value === undefined) return `${type} IS NULL`;
            if (value === null) return `${type} = 'null'`;
            if (typeof value === "boolean") return `${type} = '${value}'`;
            if (typeof value !== "string" && typeof value !== "number") {
                throw new Error(`Use a function filter for field: ${field}`);
            }
            params.push(value);
            const expected = typeof value === "string" ? "('text')" : "('integer', 'real')";
            return `${this.column(field)} = ? AND ${type} IN ${expected}`;
        });
        return { where: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", params };
    }

    private query({ filter, sortBy, order = "asc", skip = 0, limit }: QueryOptions<T>): T[] {
        // Function filters can't be turned into SQL, so they run in JavaScript
        const predicate = typeof filter === "function" ? filter : undefined;
        const { where, params } = this.where(typeof filter === "function" ? {} : filter);

        let sql = `SELECT data FROM ${this.table} ${where}`;
        if (sortBy) {
            const column = this.column(sortBy);
            sql += ` ORDER BY ${column} IS NULL, ${column} ${order === "desc" ? "DESC" : "ASC"}`;
        }
        if (!predicate) {
            sql += " LIMIT ? OFFSET ?";
            params.push(limit ?? -1, skip);
        }

        const records = this.db.prepare(sql).all(...params).map((row) => JSON.parse(row.data as string) as T);
        if (!predicate) return records;
        return records.filter(predicate).slice(skip, limit === undefined ? undefined : skip + limit);
    }

    private transaction<R>(action: () => R): R {
        this.db.exec("BEGIN IMMEDIATE");
        try {
            const result = action();
            this.db.exec("COMMIT");
            return result;
        } catch (error) {
            this.db.exec("ROLLBACK");
            throw error;
        }
    }
}