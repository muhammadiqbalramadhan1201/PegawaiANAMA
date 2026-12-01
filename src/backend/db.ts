export interface DbResultMeta {
  changes?: number;
  last_row_id?: number;
}

export interface DbRunResult {
  success: boolean;
  meta?: DbResultMeta;
}

export interface DbAllResult<T = Record<string, unknown>> {
  results: T[];
}

export interface DbStatement {
  bind(...values: unknown[]): DbStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<DbAllResult<T>>;
  run(): Promise<DbRunResult>;
}

export interface DbAdapter {
  prepare(query: string): DbStatement;
  batch<T = unknown>(statements: DbStatement[]): Promise<T[]>;
}
