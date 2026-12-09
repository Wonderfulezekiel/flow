// Run the standalone renewal fixture in an isolated, in-memory PostgreSQL engine.
// Install PGlite OUTSIDE the repository; no application dependency changes:
//   npm install --prefix <external-temp-directory> --no-audit --no-fund --package-lock=false @electric-sql/pglite
//   node supabase/tests/run-renewal.cjs <external-temp-directory>/node_modules/@electric-sql/pglite
// Exit status: 0 = all assertions passed, 1 = regression failures, 2 = runner/setup error.
// No database URL is accepted. This does not test concurrent sessions or the
// production secret function; both require separate real PostgreSQL validation.
const fs = require('node:fs');
const path = require('node:path');

async function main() {
  const modulePath = process.argv[2];
  if (!modulePath || process.argv.length !== 3) {
    throw new Error('Usage: node supabase/tests/run-renewal.cjs <external-temp-directory>/node_modules/@electric-sql/pglite');
  }
  const { PGlite } = require(path.resolve(modulePath));
  const fixturePath = path.join(__dirname, 'renewal.sql');
  const fixture = fs.readFileSync(fixturePath, 'utf8');
  const includes = [...fixture.matchAll(/^\\ir\s+([^\r\n]+)\r?$/gm)];
  if (includes.length !== 1) throw new Error('Expected exactly one migration include');
  const include = includes[0];
  const migrationPath = path.resolve(__dirname, include[1].trim());
  const setup = fixture.slice(0, include.index);
  const tests = fixture.slice(include.index + include[0].length);
  const reportStatement = 'SELECT name,passed,detail FROM renewal_results ORDER BY passed,name;';
  const reportIndex = tests.indexOf(reportStatement);
  if (reportIndex < 0) throw new Error('Missing regression report statement');

  // No dataDir, socket, connection string, or network client: local memory only.
  const db = new PGlite();
  try {
    await db.exec(setup);
    await db.exec(fs.readFileSync(migrationPath, 'utf8'));
    await db.exec(tests.slice(0, reportIndex));
    const { rows } = await db.query(reportStatement);
    for (const row of rows) {
      console.log(`${row.passed ? 'PASS' : 'FAIL'} ${row.name}${!row.passed && row.detail ? ' — ' + row.detail : ''}`);
    }
    const failed = rows.filter(row => !row.passed).length;
    console.log(`\n${rows.length - failed}/${rows.length} passed; ${failed} failed`);
    // Execute the fixture's own failure gate, not a runner-only substitute.
    try {
      await db.exec(tests.slice(reportIndex + reportStatement.length));
      if (failed) throw new Error('Fixture failure gate did not reject failed assertions');
    } catch (error) {
      if (!failed || error.code !== 'P0001' || !error.message.startsWith('Renewal regression failures:')) throw error;
      console.error(error.message);
      await db.exec('ROLLBACK;');
    }
    process.exitCode = failed ? 1 : 0;
  } finally {
    await db.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 2;
});
