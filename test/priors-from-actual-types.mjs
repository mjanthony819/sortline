// Regression test: learningRefresh must learn priors from the project's ACTUAL
// resolved issue types. It used to classify the issue text with the model and
// learn from the model's own predictions (the fetched issuetype field was never
// used), which is self-reinforcing and double-counts model bias.
import { build } from 'esbuild';

const out = 'test/.bundle-index.mjs';
await build({
  entryPoints: ['src/index.js'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: out,
  alias: {
    '@forge/resolver': './test/forge-mocks/resolver.js',
    '@forge/api': './test/forge-mocks/api.js',
    '@forge/kvs': './test/forge-mocks/kvs.js',
  },
  logLevel: 'silent',
});
const mod = await import('./.bundle-index.mjs');
const { seed } = await import('./forge-mocks/api.js');
const { __store } = await import('./forge-mocks/kvs.js');

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; };

// The Done JQL in the mock returns [seed['DEMO-3']]. Its text classifies as
// 'feature' with ~0.996 confidence (verified above), so the old code learned
// priors { feature: 1 }. File it as what it really was: a Bug.
const modelType = (await mod.suggestIssueTypeAction({
  payload: { summary: seed['DEMO-3'].fields.summary, description: seed['DEMO-3'].fields.description },
})).suggestedType;
check('fixture: model classifies DEMO-3 text as feature (not bug)', modelType === 'feature');

seed['DEMO-3'].fields.issuetype = { name: 'Bug' };
const r1 = await mod.learningRefresh();
check('learningRefresh reports the project', r1.ok && r1.projects.includes('DEMO'));
const p1 = __store.get('priors:DEMO');
check('priors come from the actual issue type, not the model', p1 && p1.priors.bug === 1 && p1.priors.feature === 0);

// An unmapped type name falls back to the model classification.
seed['DEMO-3'].fields.issuetype = { name: 'Task' };
await mod.learningRefresh();
const p2 = __store.get('priors:DEMO');
check('unmapped type falls back to the model classification', p2 && p2.priors.feature === 1);

console.log(failed ? `${failed} FAILURES` : 'ALL PASS');
process.exit(failed ? 1 : 0);
