import { readFile } from 'node:fs/promises';
import ts from 'typescript';

// Run the real intent helpers with Supabase disconnected. The harnesses own the simulated RPCs.
const dbSource = new URL('../../src/lib/db.ts', import.meta.url);
const source = (await readFile(dbSource, 'utf8'))
  .replace("import { supabase } from './supabase';", 'const supabase = {};')
  .replace("'../utils/helpers'", JSON.stringify(new URL('../utils/helpers.ts', dbSource).href))
  .replace("'./mealMacros.ts'", JSON.stringify(new URL('./mealMacros.ts', dbSource).href));

const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
});

export const recordIntentDbUrl = 'data:text/javascript;base64,' + Buffer.from(outputText).toString('base64');
export const { createRecordIntent, createResetIntent, RecordPersistenceError } = await import(recordIntentDbUrl);
