import path from 'node:path';
import initSqlJs, { type SqlJsStatic } from 'sql.js';
import type {
  CodingSubmissionStatus,
  TestCaseExecutionResult,
} from '../../src/schemas/codingSchema.ts';

let sqlModulePromise: Promise<SqlJsStatic> | null = null;

async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlModulePromise) {
    const wasmDir = path.resolve(process.cwd(), 'node_modules/sql.js/dist');
    sqlModulePromise = initSqlJs({
      locateFile: (file) => path.join(wasmDir, file),
    }).catch((err) => {
      sqlModulePromise = null;
      throw err;
    });
  }
  return sqlModulePromise;
}

const FORBIDDEN_SQL_KEYWORDS = [
  'ATTACH',
  'DETACH',
  'PRAGMA',
  'VACUUM',
  'LOAD_EXTENSION',
  'INSERT',
  'UPDATE',
  'DELETE',
  'DROP',
  'ALTER',
  'CREATE',
  'REPLACE',
  'TRUNCATE',
  'BEGIN',
  'COMMIT',
  'ROLLBACK',
  'SAVEPOINT',
  'RELEASE',
  'REINDEX',
  'ANALYZE',
] as const;

function stripSqlCommentsAndLiterals(rawSql: string): string {
  // Replace single-quoted strings, double-quoted identifiers, and comments so
  // words like 'completed' inside string literals are not misread as SQL keywords.
  return rawSql
    .replace(/--[^\r\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/'(?:''|[^'])*'/g, "''")
    .replace(/"(?:""|[^"])*"/g, '""');
}

export function validateReadOnlyStudentSql(rawSql: string): {
  valid: boolean;
  error?: string;
  normalizedSql?: string;
} {
  const trimmed = rawSql.trim();
  if (!trimmed) {
    return { valid: false, error: 'SQL query cannot be empty.' };
  }
  if (trimmed.length > 20_000) {
    return { valid: false, error: 'SQL query exceeds maximum length (20,000 characters).' };
  }

  const scrubbed = stripSqlCommentsAndLiterals(trimmed).trim();
  if (!scrubbed) {
    return { valid: false, error: 'SQL query contains only comments.' };
  }

  // Disallow multiple SQL statements separated by semicolons
  const withoutTrailingSemicolon = scrubbed.replace(/;\s*$/, '');
  if (withoutTrailingSemicolon.includes(';')) {
    return {
      valid: false,
      error: 'Only a single read-only SELECT or WITH query is permitted per execution.',
    };
  }

  const firstTokenMatch = withoutTrailingSemicolon.match(/^\s*([A-Za-z_]+)/);
  const firstToken = firstTokenMatch?.[1]?.toUpperCase() ?? '';
  if (firstToken !== 'SELECT' && firstToken !== 'WITH') {
    return {
      valid: false,
      error: 'Only read-only SELECT or WITH (CTE) queries are permitted in the SQL sandbox.',
    };
  }

  for (const kw of FORBIDDEN_SQL_KEYWORDS) {
    const pattern = new RegExp(`\\b${kw}\\b`, 'i');
    if (pattern.test(withoutTrailingSemicolon)) {
      return {
        valid: false,
        error: `Forbidden SQL keyword "${kw}" detected. Only read-only SELECT/WITH queries against the problem schema are allowed.`,
      };
    }
  }

  // Also block querying sqlite_master / sqlite_schema metadata tables
  if (/\bsqlite_(master|schema|temp_master|temp_schema)\b/i.test(withoutTrailingSemicolon)) {
    return {
      valid: false,
      error: 'System metadata tables are restricted inside the educational SQL sandbox.',
    };
  }

  return { valid: true, normalizedSql: trimmed.replace(/;\s*$/, '') };
}

function formatSqlCell(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') {
    if (Number.isInteger(value)) return String(value);
    return String(Number(value.toFixed(4)));
  }
  return String(value);
}

export interface SqlTabularResult {
  columns: string[];
  rows: string[][];
  formattedText: string;
}

function formatTabularOutput(columns: string[], rows: string[][]): string {
  if (columns.length === 0) return '(empty result set)';
  const header = columns.join(' | ');
  if (rows.length === 0) return header;
  return [header, ...rows.map((r) => r.join(' | '))].join('\n');
}

function executeSingleQueryOnDb(
  db: InstanceType<SqlJsStatic['Database']>,
  query: string,
  maxRows = 200,
): SqlTabularResult {
  const execResults = db.exec(query);
  if (execResults.length === 0) {
    return {
      columns: [],
      rows: [],
      formattedText: '(empty result set)',
    };
  }
  const first = execResults[0];
  const columns = first.columns;
  const rows = first.values.slice(0, maxRows).map((row) => row.map(formatSqlCell));
  return {
    columns,
    rows,
    formattedText: formatTabularOutput(columns, rows),
  };
}

function compareSqlTables(
  actual: SqlTabularResult,
  expected: SqlTabularResult,
  orderMatters: boolean,
): boolean {
  if (actual.columns.length !== expected.columns.length) return false;
  for (let i = 0; i < actual.columns.length; i += 1) {
    if (actual.columns[i].toLowerCase() !== expected.columns[i].toLowerCase()) {
      return false;
    }
  }
  if (actual.rows.length !== expected.rows.length) return false;

  const actualSerialized = actual.rows.map((r) => JSON.stringify(r));
  const expectedSerialized = expected.rows.map((r) => JSON.stringify(r));

  if (!orderMatters) {
    actualSerialized.sort();
    expectedSerialized.sort();
  }

  for (let i = 0; i < actualSerialized.length; i += 1) {
    if (actualSerialized[i] !== expectedSerialized[i]) return false;
  }
  return true;
}

export async function evaluateSqlChallenge(params: {
  seedSql: string;
  referenceQuery: string;
  studentQuery: string;
  orderMatters: boolean;
  isHiddenMode: boolean;
}): Promise<{
  status: CodingSubmissionStatus;
  executionTimeMs: number;
  errorOutput: string;
  actualTable: SqlTabularResult;
  expectedTable: SqlTabularResult;
  caseResults: TestCaseExecutionResult[];
}> {
  const startNs = process.hrtime.bigint();
  const validation = validateReadOnlyStudentSql(params.studentQuery);
  if (!validation.valid || !validation.normalizedSql) {
    const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
    const emptyTable: SqlTabularResult = {
      columns: [],
      rows: [],
      formattedText: '',
    };
    return {
      status: 'Compilation Error',
      executionTimeMs: Math.max(1, Math.round(elapsedMs)),
      errorOutput: validation.error ?? 'Invalid SQL syntax.',
      actualTable: emptyTable,
      expectedTable: emptyTable,
      caseResults: [
        {
          testCaseId: 'sql-1',
          label: 'SQL Educational Dataset',
          isHidden: params.isHiddenMode,
          passed: false,
          status: 'Compilation Error',
          inputPreview: 'Isolated in-memory SQLite educational dataset',
          expectedOutputPreview: params.isHiddenMode ? '[Hidden during exam]' : 'Valid result set',
          actualOutputPreview: '',
          errorOutput: validation.error ?? 'Invalid SQL syntax.',
          executionTimeMs: Math.max(1, Math.round(elapsedMs)),
          memoryKb: null,
        },
      ],
    };
  }

  const SQL = await getSqlJs();
  const db = new SQL.Database();
  try {
    db.exec(params.seedSql);
    const expectedTable = executeSingleQueryOnDb(db, params.referenceQuery);

    let actualTable: SqlTabularResult;
    try {
      actualTable = executeSingleQueryOnDb(db, validation.normalizedSql);
    } catch (sqlErr) {
      const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      const errMsg =
        sqlErr instanceof Error
          ? sqlErr.message
          : 'SQLite query execution failed.';
      return {
        status: 'Runtime Error',
        executionTimeMs: Math.max(1, Math.round(elapsedMs)),
        errorOutput: errMsg,
        actualTable: { columns: [], rows: [], formattedText: '' },
        expectedTable,
        caseResults: [
          {
            testCaseId: 'sql-1',
            label: 'SQL Educational Dataset',
            isHidden: params.isHiddenMode,
            passed: false,
            status: 'Runtime Error',
            inputPreview: 'Isolated in-memory SQLite educational dataset',
            expectedOutputPreview: params.isHiddenMode
              ? '[Hidden]'
              : expectedTable.formattedText.slice(0, 580),
            actualOutputPreview: '',
            errorOutput: errMsg.slice(0, 1800),
            executionTimeMs: Math.max(1, Math.round(elapsedMs)),
            memoryKb: null,
          },
        ],
      };
    }

    const elapsedMs = Math.max(
      1,
      Math.round(Number(process.hrtime.bigint() - startNs) / 1_000_000),
    );
    const passed = compareSqlTables(
      actualTable,
      expectedTable,
      params.orderMatters,
    );
    const status: CodingSubmissionStatus = passed ? 'Accepted' : 'Wrong Answer';

    return {
      status,
      executionTimeMs: elapsedMs,
      errorOutput: '',
      actualTable,
      expectedTable,
      caseResults: [
        {
          testCaseId: 'sql-1',
          label: 'SQL Educational Dataset',
          isHidden: params.isHiddenMode,
          passed,
          status,
          inputPreview: 'Isolated in-memory SQLite educational dataset',
          expectedOutputPreview: params.isHiddenMode
            ? '[Hidden]'
            : expectedTable.formattedText.slice(0, 580),
          actualOutputPreview: actualTable.formattedText.slice(0, 1180),
          errorOutput: '',
          executionTimeMs: elapsedMs,
          memoryKb: null,
        },
      ],
    };
  } finally {
    db.close();
  }
}
