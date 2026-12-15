import { build } from 'esbuild';

await build({
  entryPoints: { main: 'src/main.ts', preload: 'src/preload.ts', 'import-worker': 'src/import-worker.ts' },
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  external: ['electron'],
  outExtension: { '.js': '.cjs' },
  outdir: 'build',
  legalComments: 'linked'
});
