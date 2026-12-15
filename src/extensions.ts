import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

const approvedPermissions=new Set(['storage','alarms','contextMenus','scripting','activeTab']);
const webPattern=/^(?:http|https|\*):\/\/(?:\*\.)?[a-z\d][a-z\d.-]*\/[^\s]*$/i;
export async function inspectExtension(path: string) {
  const file=join(path,'manifest.json');
  if ((await stat(file)).size>500000) throw new Error('Manifest too large');
  const manifest=JSON.parse(await readFile(file,'utf8'));
  if (manifest.manifest_version!==3 || typeof manifest.name!=='string' || typeof manifest.version!=='string' ||
      manifest.externally_connectable || manifest.native_messaging || manifest.chrome_url_overrides || manifest.proxy) throw new Error('Unsupported extension manifest');
  const permissions=[...(manifest.permissions||[]),...(manifest.optional_permissions||[])];
  if (permissions.some(value=>!approvedPermissions.has(value))) throw new Error('Unsupported extension permission');
  const hosts=[...(manifest.host_permissions||[]),...(manifest.optional_host_permissions||[]),
    ...(manifest.content_scripts||[]).flatMap(script=>script.matches||[])];
  if (hosts.some(value=>!webPattern.test(value))) throw new Error('Extension must target named websites');
  return {name:manifest.name.slice(0,100),hosts:[...new Set(hosts)]};
}
