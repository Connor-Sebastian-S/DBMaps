import validator from 'gltf-validator'; import fs from 'fs';
const dir=new URL('../../models/farm/', import.meta.url).pathname; let bad=0, warn=0;
for (const f of fs.readdirSync(dir).filter(f=>f.endsWith('.glb'))) {
  const r = await validator.validateBytes(new Uint8Array(fs.readFileSync(dir+f)), {maxIssues:50});
  const e=r.issues.numErrors, w=r.issues.numWarnings; bad+=e; warn+=w;
  if (e||w) console.log(f, 'errors',e,'warnings',w, r.issues.messages.slice(0,3).map(m=>m.code+' '+m.message).join(' | '));
}
console.log('files validated; errors',bad,'warnings',warn);
