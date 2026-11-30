// Plain PostgreSQL adapter implementing PgClient (from() + rpc()) for direct PostgreSQL connections.
// Runs every call in a short transaction with SET LOCAL ROLE and request.jwt.claims so PostgreSQL RLS,
// triggers, and security-invoker functions behave identically on Synology NAS Docker Postgres and PGlite tests.

import type { PgBuilder, PgClient, PgError, PgResponse } from './supabase';

export interface QueryResultRow {
  [column: string]: unknown;
}

export interface QueryConnection {
  query(sql: string, params?: unknown[]): Promise<{ rows: QueryResultRow[] }>;
  release(): void;
}

export interface QueryRunner {
  query(sql: string, params?: unknown[]): Promise<{ rows: QueryResultRow[] }>;
  connect?(): Promise<QueryConnection>;
}

export interface PgSession {
  role: 'authenticated' | 'service_role' | 'anon';
  userId?: string | null;
  aal?: 'aal1' | 'aal2';
  claims?: Readonly<Record<string, unknown>>;
}

interface ColumnMeta {
  dataType: string;
  udtName: string;
}

const VALID_TABLE = /^sce_tcsk_[a-z0-9_]+$/;
const VALID_IDENT = /^[a-z][a-z0-9_]*$/;

function quoteIdent(name: string): string {
  if (!VALID_IDENT.test(name)) throw new Error(`invalid identifier: ${name}`);
  return `"${name}"`;
}

function assertTableName(table: string): string {
  if (!VALID_TABLE.test(table)) throw new Error(`invalid table name: ${table}`);
  return `"public"."${table}"`;
}

const runnerLocks = new WeakMap<object, Promise<void>>();
const metaCaches = new WeakMap<object, Map<string, Map<string, ColumnMeta>>>();

async function withSerialized<T>(runner: object, fn: () => Promise<T>): Promise<T> {
  const prev = runnerLocks.get(runner) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((res) => {
    release = res;
  });
  runnerLocks.set(runner, prev.then(() => gate, () => gate));
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

async function runInTx<T>(runner: QueryRunner, session: PgSession | null, fn: (conn: QueryConnection) => Promise<T>): Promise<T> {
  const exec = async (conn: QueryConnection): Promise<T> => {
    await conn.query('begin');
    try {
      if (session) {
        await conn.query(`set local role ${session.role}`);
        const sub = session.userId ?? '';
        const claimsObj: Record<string, unknown> = {
          ...(session.claims ?? {}),
          ...(session.userId ? { sub: session.userId } : {}),
          aal: session.aal ?? 'aal1',
        };
        await conn.query(
          "select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)",
          [sub, JSON.stringify(claimsObj)],
        );
      }
      const res = await fn(conn);
      await conn.query('commit');
      return res;
    } catch (err) {
      try {
        await conn.query('rollback');
      } catch {
        // Ignore rollback failure when connection already aborted.
      }
      throw err;
    }
  };

  if (typeof runner.connect === 'function') {
    const conn = await runner.connect();
    try {
      return await exec(conn);
    } finally {
      conn.release();
    }
  }

  return withSerialized(runner, () =>
    exec({
      query: (sql, params) => runner.query(sql, params),
      release: () => {},
    }),
  );
}

async function getColumnMeta(runner: QueryRunner, table: string): Promise<Map<string, ColumnMeta>> {
  let byRunner = metaCaches.get(runner);
  if (!byRunner) {
    byRunner = new Map();
    metaCaches.set(runner, byRunner);
  }
  const hit = byRunner.get(table);
  if (hit) return hit;

  const { rows } = await runner.query(
    `select column_name, data_type, udt_name
       from information_schema.columns
      where table_schema = 'public' and table_name = $1`,
    [table],
  );
  const cols = new Map<string, ColumnMeta>();
  for (const r of rows) {
    cols.set(String(r.column_name), {
      dataType: String(r.data_type ?? ''),
      udtName: String(r.udt_name ?? ''),
    });
  }
  byRunner.set(table, cols);
  return cols;
}

function bindParam(
  params: unknown[],
  value: unknown,
  meta: ColumnMeta | undefined,
  forceArray = false,
): string {
  if (!meta) {
    params.push(value);
    return `$${params.length}`;
  }
  if (meta.udtName === 'jsonb' || meta.udtName === 'json') {
    params.push(value === null || value === undefined ? null : JSON.stringify(value));
    return `$${params.length}::${meta.udtName}`;
  }
  if (meta.dataType === 'ARRAY' || forceArray) {
    const elemType = meta.udtName.startsWith('_') ? meta.udtName.slice(1) : meta.udtName || 'text';
    params.push(value);
    return `$${params.length}::${elemType}[]`;
  }
  params.push(value);
  if (meta.udtName === 'uuid' || meta.udtName === 'date' || meta.udtName === 'timestamptz' || meta.udtName === 'int4' || meta.udtName === 'int8' || meta.udtName === 'int2') {
    return `$${params.length}::${meta.udtName}`;
  }
  return `$${params.length}`;
}

function toPgError(err: unknown): PgError {
  const e = err as { code?: string; message?: string; detail?: string; constraint?: string };
  const details = e?.constraint ? `constraint "${e.constraint}" ${e.detail ?? ''}` : (e?.detail ?? null);
  return {
    code: e?.code,
    message: e?.message ?? String(err),
    details,
  };
}

interface FilterCond {
  op: 'eq' | 'in' | 'is';
  column: string;
  value: unknown;
}

function buildWhereClause(
  filters: ReadonlyArray<FilterCond>,
  cols: Map<string, ColumnMeta>,
  params: unknown[],
): string {
  if (filters.length === 0) return '';
  const parts = filters.map((f) => {
    const id = quoteIdent(f.column);
    const meta = cols.get(f.column);
    if (f.op === 'is') return `${id} is null`;
    if (f.op === 'in') {
      const arr = Array.isArray(f.value) ? f.value : [];
      const placeholder = bindParam(params, arr, meta, true);
      return `${id} = any(${placeholder})`;
    }
    const placeholder = bindParam(params, f.value, meta, false);
    return `${id} = ${placeholder}`;
  });
  return `where ${parts.join(' and ')}`;
}

class SqlBuilder implements PgBuilder {
  private mode: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
  private selectCols = '*';
  private writeValues: Record<string, unknown>[] | Record<string, unknown> = [];
  private upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {};
  private filters: FilterCond[] = [];
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private rangeBounds: { from: number; to: number } | null = null;
  private singleRow = false;

  constructor(
    private readonly runner: QueryRunner,
    private readonly session: PgSession,
    private readonly tableName: string,
  ) {}

  select(columns = '*'): PgBuilder {
    this.selectCols = columns;
    return this;
  }

  insert(values: object | ReadonlyArray<object>): PgBuilder {
    this.mode = 'insert';
    this.writeValues = (Array.isArray(values) ? values : [values]) as Record<string, unknown>[];
    return this;
  }

  upsert(
    values: object | ReadonlyArray<object>,
    options: { onConflict?: string; ignoreDuplicates?: boolean } = {},
  ): PgBuilder {
    this.mode = 'upsert';
    this.writeValues = (Array.isArray(values) ? values : [values]) as Record<string, unknown>[];
    this.upsertOpts = options;
    return this;
  }

  update(values: object): PgBuilder {
    this.mode = 'update';
    this.writeValues = values as Record<string, unknown>;
    return this;
  }

  delete(): PgBuilder {
    this.mode = 'delete';
    return this;
  }

  eq(column: string, value: unknown): PgBuilder {
    this.filters.push({ op: 'eq', column, value });
    return this;
  }

  in(column: string, values: ReadonlyArray<unknown>): PgBuilder {
    this.filters.push({ op: 'in', column, value: values });
    return this;
  }

  is(column: string, value: null): PgBuilder {
    this.filters.push({ op: 'is', column, value });
    return this;
  }

  order(column: string, options: { ascending: boolean }): PgBuilder {
    this.orders.push({ column, ascending: options.ascending });
    return this;
  }

  range(from: number, to: number): PgBuilder {
    this.rangeBounds = { from, to };
    return this;
  }

  maybeSingle(): PromiseLike<PgResponse> {
    this.singleRow = true;
    return this.execute();
  }

  then<TResult1 = PgResponse, TResult2 = never>(
    onfulfilled?: ((value: PgResponse) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled ?? undefined, onrejected ?? undefined);
  }

  private async execute(): Promise<PgResponse> {
    try {
      const qTable = assertTableName(this.tableName);
      const qIdent = quoteIdent(this.tableName);
      const cols = await getColumnMeta(this.runner, this.tableName);
      const params: unknown[] = [];
      let finalSql = '';
      const returningExpr = this.selectCols === 'id' ? "jsonb_build_object('id', id)" : `to_jsonb(${qIdent}.*)`;

      if (this.mode === 'select') {
        const whereSql = buildWhereClause(this.filters, cols, params);
        const orderSql =
          this.orders.length > 0
            ? `order by ${this.orders.map((o) => `${quoteIdent(o.column)} ${o.ascending ? 'asc' : 'desc'}`).join(', ')}`
            : '';
        let limitSql = '';
        if (this.rangeBounds) {
          const limit = Math.max(0, this.rangeBounds.to - this.rangeBounds.from + 1);
          const offset = Math.max(0, this.rangeBounds.from);
          params.push(limit, offset);
          limitSql = `limit $${params.length - 1}::integer offset $${params.length}::integer`;
        } else if (this.singleRow) {
          limitSql = 'limit 1';
        }
        const colsSql = this.selectCols === 'id' ? quoteIdent('id') : '*';
        const innerSql = `select ${colsSql} from ${qTable} ${whereSql} ${orderSql} ${limitSql}`.trim();
        finalSql = `select ${this.selectCols === 'id' ? "jsonb_build_object('id', _t.id)" : 'to_jsonb(_t)'} as _row from (${innerSql}) _t`;
      } else if (this.mode === 'insert' || this.mode === 'upsert') {
        const list = Array.isArray(this.writeValues) ? this.writeValues : [this.writeValues];
        if (list.length === 0) return { data: this.singleRow ? null : [], error: null };
        const keys = [...new Set(list.flatMap((row) => Object.keys(row)))].filter((k) => cols.has(k));
        if (keys.length === 0) throw new Error(`${this.tableName}: no matching columns in write`);
        const colList = keys.map(quoteIdent).join(', ');
        const rowsSql = list
          .map(
            (row) =>
              `(${keys.map((k) => bindParam(params, row[k] === undefined ? null : row[k], cols.get(k))).join(', ')})`,
          )
          .join(', ');

        let conflictSql = '';
        if (this.mode === 'upsert') {
          const conflictCols = (this.upsertOpts.onConflict ?? 'id')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .map(quoteIdent);
          const conflictSet = new Set(
            (this.upsertOpts.onConflict ?? 'id').split(',').map((s) => s.trim()),
          );
          if (this.upsertOpts.ignoreDuplicates) {
            conflictSql = `on conflict (${conflictCols.join(', ')}) do nothing`;
          } else {
            const updates = keys
              .filter((k) => !conflictSet.has(k))
              .map((k) => `${quoteIdent(k)} = excluded.${quoteIdent(k)}`);
            conflictSql =
              updates.length > 0
                ? `on conflict (${conflictCols.join(', ')}) do update set ${updates.join(', ')}`
                : `on conflict (${conflictCols.join(', ')}) do nothing`;
          }
        }
        finalSql = `insert into ${qTable} (${colList}) values ${rowsSql} ${conflictSql} returning ${returningExpr} as _row`.trim();
      } else if (this.mode === 'update') {
        const patch = this.writeValues as Record<string, unknown>;
        const keys = Object.keys(patch).filter((k) => cols.has(k));
        const setSql = keys.map((k) => `${quoteIdent(k)} = ${bindParam(params, patch[k], cols.get(k))}`).join(', ');
        const whereSql = buildWhereClause(this.filters, cols, params);
        finalSql = `update ${qTable} set ${setSql} ${whereSql} returning ${returningExpr} as _row`.trim();
      } else if (this.mode === 'delete') {
        const whereSql = buildWhereClause(this.filters, cols, params);
        finalSql = `delete from ${qTable} ${whereSql} returning ${returningExpr} as _row`.trim();
      }

      const result = await runInTx(this.runner, this.session, (conn) => conn.query(finalSql, params));
      const rows = result.rows.map((r) => (r._row ?? r) as Record<string, unknown>);
      return { data: this.singleRow ? (rows[0] ?? null) : rows, error: null };
    } catch (err) {
      const pgErr = toPgError(err);
      if (process.env.NODE_ENV === 'production') {
        console.error('[pg]', this.tableName, this.mode, pgErr.code ?? '', pgErr.message);
      }
      return { data: null, error: pgErr };
    }
  }
}

type RpcMode = 'void' | 'scalar' | 'rows';

interface RpcPlan {
  mode: RpcMode;
  sql: string;
  params: (args: Record<string, unknown>) => unknown[];
}

const RPC_SQL: Readonly<Record<string, RpcPlan>> = {
  sce_tcsk_create_backup: {
    mode: 'scalar',
    sql: 'select public.sce_tcsk_create_backup($1::text, $2::text) as _val',
    params: (a) => [a.note ?? '', a.kind ?? 'manual'],
  },
  sce_tcsk_restore_backup: {
    mode: 'void',
    sql: 'select public.sce_tcsk_restore_backup($1::bigint)',
    params: (a) => [a.id],
  },
  sce_tcsk_set_profile_role: {
    mode: 'void',
    sql: 'select public.sce_tcsk_set_profile_role($1::uuid, $2::text)',
    params: (a) => [a.id, a.role],
  },
  sce_tcsk_set_profile_role_v2: {
    mode: 'void',
    sql: 'select public.sce_tcsk_set_profile_role_v2($1::uuid, $2::text, $3::text)',
    params: (a) => [a.id, a.role, a.department ?? null],
  },
  sce_tcsk_set_profile_department: {
    mode: 'void',
    sql: 'select public.sce_tcsk_set_profile_department($1::uuid, $2::text)',
    params: (a) => [a.id, a.department],
  },
  sce_tcsk_set_profile_status: {
    mode: 'scalar',
    sql: 'select public.sce_tcsk_set_profile_status($1::uuid[], $2::text) as _val',
    params: (a) => [a.ids ?? [], a.status],
  },
  sce_tcsk_delete_profile: {
    mode: 'void',
    sql: 'select public.sce_tcsk_delete_profile($1::uuid)',
    params: (a) => [a.id ?? a.profile_id],
  },
  sce_tcsk_admit_profile: {
    mode: 'void',
    sql: 'select public.sce_tcsk_admit_profile($1::uuid, $2::text, $3::text)',
    params: (a) => [a.id, a.role, a.department ?? null],
  },
  sce_tcsk_ensure_profile: {
    mode: 'void',
    sql: 'select public.sce_tcsk_ensure_profile()',
    params: () => [],
  },
  sce_tcsk_update_settings: {
    mode: 'scalar',
    sql: 'select public.sce_tcsk_update_settings($1::integer, $2::jsonb) as _val',
    params: (a) => [a.expected_version, JSON.stringify(a.patch ?? {})],
  },
  sce_tcsk_replace_holidays: {
    mode: 'scalar',
    sql: 'select public.sce_tcsk_replace_holidays($1::integer, $2::jsonb, $3::jsonb) as _val',
    params: (a) => [a.year, JSON.stringify(a.holidays ?? []), JSON.stringify(a.expected ?? [])],
  },
  sce_tcsk_update_profile_name: {
    mode: 'scalar',
    sql: 'select public.sce_tcsk_update_profile_name($1::text) as _val',
    params: (a) => [a.new_fullname],
  },
  sce_tcsk_list_profiles: {
    mode: 'rows',
    sql: 'select to_jsonb(r) as _row from public.sce_tcsk_list_profiles() r',
    params: () => [],
  },
  sce_tcsk_event_officers: {
    mode: 'rows',
    sql: 'select to_jsonb(r) as _row from public.sce_tcsk_event_officers($1::uuid[]) r',
    params: (a) => [a.event_ids ?? []],
  },
  sce_tcsk_list_backups: {
    mode: 'rows',
    sql: 'select to_jsonb(r) as _row from public.sce_tcsk_list_backups($1::integer) r',
    params: (a) => [a.lim ?? 50],
  },
  sce_tcsk_backup_data: {
    mode: 'scalar',
    sql: 'select public.sce_tcsk_backup_data($1::bigint) as _val',
    params: (a) => [a.id],
  },
  sce_tcsk_list_audit: {
    mode: 'rows',
    sql: 'select to_jsonb(r) as _row from public.sce_tcsk_list_audit($1::bigint, $2::integer, $3::text, $4::text, $5::text, $6::uuid, $7::date, $8::date) r',
    params: (a) => [
      a.before_id ?? null,
      a.lim ?? 50,
      a.filter_action ?? null,
      a.filter_entity ?? null,
      a.filter_actor ?? null,
      a.filter_event ?? null,
      a.from_date ?? null,
      a.to_date ?? null,
    ],
  },
  sce_tcsk_audit_facets: {
    mode: 'scalar',
    sql: 'select public.sce_tcsk_audit_facets() as _val',
    params: () => [],
  },
  sce_tcsk_audit_command: {
    mode: 'void',
    sql: 'select public.sce_tcsk_audit_command($1::uuid, $2::text, $3::text, $4::text, $5::text, $6::text, $7::uuid, $8::text, $9::text)',
    params: (a) => [
      a.actor_id ?? null,
      a.actor_aal ?? null,
      a.command ?? null,
      a.perm ?? null,
      a.action ?? null,
      a.summary ?? '',
      a.event_id ?? null,
      a.entity ?? null,
      a.entity_id ?? null,
    ],
  },
  sce_tcsk_audit_system: {
    mode: 'void',
    sql: 'select public.sce_tcsk_audit_system($1::text, $2::text, $3::text, $4::text, $5::text, $6::uuid, $7::text, $8::text)',
    params: (a) => [
      a.job ?? null,
      a.command ?? null,
      a.perm ?? null,
      a.action ?? null,
      a.summary ?? '',
      a.event_id ?? null,
      a.entity ?? null,
      a.entity_id ?? null,
    ],
  },
  sce_tcsk_start_system_run: {
    mode: 'scalar',
    sql: 'select public.sce_tcsk_start_system_run($1::text) as _val',
    params: (a) => [a.job ?? null],
  },
};

export function postgresPgClient(runner: QueryRunner, session: PgSession): PgClient {
  return {
    from(table: string): PgBuilder {
      return new SqlBuilder(runner, session, table);
    },
    rpc(fn: string, args: Record<string, unknown>): PromiseLike<PgResponse> {
      const plan = RPC_SQL[fn];
      if (!plan) {
        return Promise.resolve({ data: null, error: { code: '42883', message: `unknown rpc ${fn}` } });
      }
      return runInTx(runner, session, async (conn): Promise<PgResponse> => {
        const res = await conn.query(plan.sql, plan.params(args ?? {}));
        if (plan.mode === 'void') return { data: null, error: null };
        if (plan.mode === 'rows') return { data: res.rows.map((r) => r._row), error: null };
        return { data: res.rows[0]?._val ?? null, error: null };
      }).catch((err) => ({ data: null, error: toPgError(err) }));
    },
  };
}
