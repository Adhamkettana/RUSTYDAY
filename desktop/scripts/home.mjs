import {build} from 'esbuild'
import {mkdir,readFile} from 'node:fs/promises'
await mkdir('dist',{recursive:true})
// The local runtime only needs the feature predicates. Keep display copy out of every native action.
const predicates={name:'feature-predicates',setup(b){
 b.onLoad({filter:/[\\/]flags\.json$/},async({path})=>{
 const raw=JSON.parse(await readFile(path,'utf8'))
 const rows=raw.map(({key,parent,initial,release})=>({key,parent:parent||undefined,initial:initial==='On'?'On':undefined,release:release==='Deferred'?'Deferred':undefined}))
 return {contents:JSON.stringify(rows),loader:'json'}
 })
}}
await build({plugins:[predicates],entryPoints:['src/offline.ts'],outfile:'dist/daycore.js',format:'iife',platform:'neutral',target:'es2020',minify:true,bundle:true,legalComments:'eof'})
