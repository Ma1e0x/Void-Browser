import { spawn } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';

const [exe,output,...flags]=process.argv.slice(2);
if (!exe||!output) throw new Error('Provide an executable and a JSON report path.');
const report=resolve(output);
const args=['--void-smoke','--void-smoke-output='+report,...flags];
const processStarted=Date.now();
const child=spawn(resolve(exe),args,{stdio:'inherit',windowsHide:true});
const code=await new Promise((resolve,reject)=>{
  child.once('error',reject);
  child.once('exit',resolve);
});
const data=JSON.parse(await readFile(report,'utf8'));
if (!Array.isArray(data.checks)||(await stat(report)).mtimeMs<processStarted-1000) throw new Error('No current smoke report.');
process.exitCode=code||Number(data.failures>0);
