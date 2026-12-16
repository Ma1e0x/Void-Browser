import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

const root=resolve(import.meta.dirname,'..');
const manifest='https://bened.pl/Void-Browser/release.php';
const configured=join(root,'assets','update.json');
const publicJSON=join(root,'website','Void-Browser','release-key.json');
const privateFile=resolve(process.env.VOID_SIGNING_KEY_FILE||join(root,'.cache','void-signing','release-key.pem'));
const versionSyntax=/^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
const args=process.argv.slice(2);
const android=args[0]==='--android';
if (android) args.shift();
const generate=args[0]==='--init';
const current=JSON.parse(await readFile(configured,'utf8'));

if (generate) {
  if (current.publicKey) throw new Error('A release key is already pinned. Restore its private key from backup.');
  await mkdir(dirname(privateFile),{recursive:true,mode:0o700});
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  await writeFile(privateFile,privateKey.export({format:'pem',type:'pkcs8'}),{mode:0o600,flag:'wx'});
  const publicPEM=publicKey.export({format:'pem',type:'spki'});
  const raw=publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64');
  await writeFile(publicJSON,JSON.stringify({key:raw},null,2)+'\n');
  await writeFile(configured,JSON.stringify({manifest,publicKey:publicPEM},null,2)+'\n');
  console.log('Release public key configured. Keep a private backup of the signing key.');
} else {
  const project=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
  const version=args[0]||project.version;
  if (!versionSyntax.test(version)) throw new Error('Expected a major.minor.patch version.');
  const installer=resolve(args[1]||join(root,project.build.directories.output,android?'VoidBrowser-Android.apk':'VoidBrowser-Setup.exe'));
  const output=resolve(args[2]||join(dirname(installer),(android?'VoidBrowser-Android-':'VoidBrowser-')+version+'.voidrelease'));
  if (!output.endsWith('.voidrelease')||installer===output) throw new Error('The output must be a .voidrelease file.');
  const key=createPrivateKey(await readFile(privateFile));
  if (key.asymmetricKeyType!=='ed25519'||createPublicKey(key).export({format:'pem',type:'spki'})!==current.publicKey) {
    throw new Error('The selected private key does not match the application release key.');
  }
  const before=await stat(installer);
  if (!before.isFile()||before.size<10000||before.size>(android?32:320)*1024*1024) throw new Error('Unexpected installer size.');
  const sha=createHash('sha256');
  for await (const chunk of createReadStream(installer)) sha.update(chunk);
  const release={version,url:(android?new URL('android-release.php',manifest).href:manifest)+'?download='+version,sha256:sha.digest('hex'),bytes:before.size};
  const signature=sign(null,Buffer.from(JSON.stringify(Object.values(release))),key).toString('base64');
  const header=Buffer.from(JSON.stringify({release,signature}));
  const frame=Buffer.alloc(12);
  frame.write('VOIDREL1',0,'ascii');
  frame.writeUInt32BE(header.length,8);
  const temp=output+'.partial';
  await mkdir(dirname(output),{recursive:true});
  const written=createHash('sha256');
  try {
    await pipeline(Readable.from((async function*(){
      yield frame;yield header;
      for await (const chunk of createReadStream(installer)) {written.update(chunk);yield chunk;}
    })()),createWriteStream(temp,{flags:'wx'}));
    if (written.digest('hex')!==release.sha256) throw new Error('Installer changed while being bundled.');
    await rename(temp,output);
  } finally {await rm(temp,{force:true});}
  console.log(output);
}
