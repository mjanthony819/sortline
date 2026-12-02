// Regression test: learned per-project priors must actually adjust confidence.
// learningRefresh stores { priors, sampleSize, updatedAt } under priors:<project>;
// triageOne used to read the stored object as if it were the priors map itself,
// so the nightly learning never affected suggestions.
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
const { __store } = await import('./forge-mocks/kvs.js');

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; };

const base = await mod.runUI.triageIssue({ payload: { issueKey: 'DEMO-1' } });

// seed KVS in exactly the shape learningRefresh writes
__store.set('priors:DEMO', { priors: { bug: 0.9, docs: 0.05, feature: 0.05 }, sampleSize: 100, updatedAt: 't' });
const boosted = await mod.runUI.triageIssue({ payload: { issueKey: 'DEMO-1' } });

check('priors change the stored confidence', boosted.confidence !== base.confidence);
// raw 0.9998 * (1 + 0.9 * 0.1) = 1.09 -> capped at 0.99
check('adjustment is raw * (1 + prior * 0.1), capped at 0.99', boosted.confidence === 0.99);
check('suggested type is unchanged by priors', boosted.suggestedType === base.suggestedType);

// a prior on a non-winning class must not move the winner's confidence
__store.set('priors:DEMO', { priors: { bug: 0.0, docs: 0.9, feature: 0.05 }, sampleSize: 100, updatedAt: 't' });
const neutral = await mod.runUI.triageIssue({ payload: { issueKey: 'DEMO-1' } });
check('prior on another class leaves confidence alone', neutral.confidence === base.confidence);

console.log(failed ? `${failed} FAILURES` : 'ALL PASS');
process.exit(failed ? 1 : 0);
