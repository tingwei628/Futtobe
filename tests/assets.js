import assert from 'node:assert/strict'
import { readFileSync,readdirSync,statSync } from 'node:fs'
const files=readdirSync('public',{recursive:true}).map(f=>'public/'+f).filter(f=>statSync(f).isFile())
const sizes=files.map(f=>statSync(f).size)
assert.ok(files.length<=20000 && Math.max(...sizes)<=25*1024**2)
const vendor={
  'three.module.min.js':'three/build/three.module.min.js',
  'three.core.min.js':'three/build/three.core.min.js',
  'three-LICENSE.txt':'three/LICENSE',
  'barlow-LICENSE.txt':'@fontsource/barlow/LICENSE',
  'barlow-condensed-LICENSE.txt':'@fontsource/barlow-condensed/LICENSE',
  'barlow-latin-700-normal.woff2':'@fontsource/barlow/files/barlow-latin-700-normal.woff2',
  'barlow-condensed-latin-800-italic.woff2':'@fontsource/barlow-condensed/files/barlow-condensed-latin-800-italic.woff2'
}
assert.deepEqual(readdirSync('public/vendor').sort(),Object.keys(vendor).sort())
for(const [path,source] of Object.entries(vendor)) {
  assert.ok(readFileSync('public/vendor/'+path).equals(readFileSync('node_modules/'+source)),path+' differs')
}
console.log({files:files.length,bytes:sizes.reduce((a,b)=>a+b),largest:Math.max(...sizes),verified:Object.keys(vendor).length})
