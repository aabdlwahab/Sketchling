// Puts everything the app needs into app/: the lesson engine, the pages, the
// file reader and, on a Mac, its helper. Packages are made by electron-builder.
import {execFile,execFileSync} from 'node:child_process'
import {cpSync,existsSync,mkdirSync,readFileSync,readdirSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {homedir} from 'node:os'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
const here=dirname(fileURLToPath(import.meta.url)),root=join(here,'..'),out=join(here,'app'),modules=join(here,'node_modules')
const target=process.env.CARGO_TARGET_DIR||join(homedir(),'.cache/sketchling-engine'),windows=process.platform==='win32'
// Rust names source files in its error messages. The folders of whoever builds
// the app, and with them a user name, do not belong in a package.
const rust=[...(process.env.RUSTFLAGS?.split(' ').filter(Boolean)||[]),`--remap-path-prefix=${homedir()}=~`].join('\x1f')
const run=(command,args,options={})=>execFileSync(command,args,{stdio:'inherit',cwd:root,env:{...process.env,CARGO_TARGET_DIR:target,CARGO_ENCODED_RUSTFLAGS:rust,PYTHONUTF8:'1'},...options})
const later=(command,args)=>promisify(execFile)(command,args,{cwd:root})
const python=windows?'python':'python3'

// Tilly comes with the app: the program from Voice/ and the models it reads. The
// models are fetched once, checked, and kept for later builds.
async function voice(){
  const {files}=JSON.parse(readFileSync(join(here,'voice.json'),'utf8')),kept=join(target,'../sketchling-voice-files'),to=join(out,'voice')
  mkdirSync(kept,{recursive:true});mkdirSync(to,{recursive:true})
  const right=(file,sha)=>existsSync(file)&&createHash('sha256').update(readFileSync(file)).digest('hex')===sha
  await Promise.all(files.map(async({name,from,sha256})=>{
    const file=join(kept,name)
    if(!right(file,sha256)){
      console.log('Fetching',name,'of the voice')
      const reply=await fetch('https://huggingface.co/'+from)
      if(!reply.ok)throw Error(`${name} of the voice could not be fetched (${reply.status}).`)
      writeFileSync(file+'.new',Buffer.from(await reply.arrayBuffer()))
      if(!right(file+'.new',sha256))throw Error(`${name} of the voice is not the file it should be.`)
      renameSync(file+'.new',file)
    }
    cpSync(file,join(to,name))
  }))
  const flags=[rust,'--cfg','getrandom_backend="custom"','-C','target-feature=+simd128,+relaxed-simd'].join('\x1f'),folder=join(target,'../sketchling-voice')
  run('cargo',['rustc','--release','--quiet','--lib','--crate-type','cdylib','--target','wasm32-unknown-unknown'],{cwd:join(root,'Voice'),env:{...process.env,CARGO_TARGET_DIR:folder,CARGO_ENCODED_RUSTFLAGS:flags}})
  cpSync(join(folder,'wasm32-unknown-unknown/release/sketchling_voice.wasm'),join(to,'voice.wasm'))
  for(const name of ['NOTICE.txt','LICENSE-APACHE'])cpSync(join(root,'Voice',name),join(to,name))
}

// `--pages` renews only the pages, for work on the interface.
const pages=process.argv.includes('--pages')
if(!pages)rmSync(out,{recursive:true,force:true})
for(const folder of ['ui','reader/core','reader/languages'])mkdirSync(join(out,folder),{recursive:true})

if(!pages){
// Electron downloads itself when it is first needed. Tests start several at once.
run(process.execPath,[join(modules,'electron/install.js')])
run('cargo',['build','--release','--quiet','--bin','sketchling-engine'],{cwd:join(root,'Engine')})
run('cargo',['rustc','--release','--quiet','--lib','--crate-type','cdylib','--target','wasm32-unknown-unknown'],{cwd:join(root,'Engine')})
cpSync(join(target,'wasm32-unknown-unknown/release/sketchling_engine.wasm'),join(out,'engine.wasm'))
}

if(!pages)await voice()

cpSync(join(root,'UI'),join(out,'ui'),{recursive:true})
run(python,['Drawing/build.py',join(target,'release','sketchling-engine'+(windows?'.exe':'')),'--resources',join(out,'ui')])
cpSync(join(root,'Identity/Inky/icon-512.png'),join(out,'icon.png'))

// Private addresses stay out of Git, see local.env.example.
let qwen=process.env.SKETCHLING_QWEN_URL
// `--public` is for packages that go to other people.
if(!qwen&&!process.argv.includes('--public')&&existsSync(join(root,'local.env')))qwen=/^\s*export SKETCHLING_QWEN_URL="?([^"\n]+)"?/m.exec(readFileSync(join(root,'local.env'),'utf8'))?.[1]
rmSync(join(out,'server.json'),{force:true})
if(qwen)writeFileSync(join(out,'server.json'),JSON.stringify({qwen}))

rmSync(join(out,'snip'),{recursive:true,force:true})
cpSync(join(here,'snip'),join(out,'snip'),{recursive:true,filter:file=>!file.endsWith('preload.js')})

const reader=join(out,'reader');rmSync(reader,{recursive:true,force:true})
for(const file of ['reader.html','reader.js'])cpSync(join(here,'reader',file),join(reader,file))
cpSync(join(modules,'pdfjs-dist/build/pdf.min.mjs'),join(reader,'pdf.min.mjs'))
// pdf.js turns right-to-left text around letter by letter. A glyph that stands
// for two letters, such as the Arabic lam-alef, must go in turned around, or it
// comes out as "al" instead of "la".
const worker=readFileSync(join(modules,'pdfjs-dist/build/pdf.worker.mjs'),'utf8'),glyph='textChunk.str.push(glyphUnicode);'
if(worker.split(glyph).length!==2)throw Error('pdf.js changed: look again at how it reads right-to-left text.')
writeFileSync(join(reader,'pdf.worker.mjs'),worker.replace(glyph,()=>"textChunk.str.push(/^[\\u0590-\\u08ff]{2,}$/.test(glyphUnicode)?[...glyphUnicode].reverse().join(''):glyphUnicode);"))
for(const folder of ['cmaps','standard_fonts','wasm'])cpSync(join(modules,'pdfjs-dist',folder),join(reader,folder),{recursive:true})
cpSync(join(modules,'tesseract.js/dist/tesseract.min.js'),join(reader,'tesseract.min.js'))
cpSync(join(modules,'tesseract.js/dist/worker.min.js'),join(reader,'tesseract.worker.min.js'))
for(const file of readdirSync(join(modules,'tesseract.js-core')))if(/^tesseract-core.*lstm.*\.wasm\.js$/.test(file))cpSync(join(modules,'tesseract.js-core',file),join(reader,'core',file))
for(const language of ['eng','ara'])cpSync(join(modules,`@tesseract.js-data/${language}/4.0.0_best_int/${language}.traineddata.gz`),join(reader,'languages',language+'.traineddata.gz'))

if(process.platform==='darwin'&&!pages){
  const swift=readdirSync(join(root,'Sources')).filter(f=>f.endsWith('.swift')&&!['main.swift','Anywhere.swift'].includes(f)).map(f=>join('Sources',f))
  // Packages also run on Macs with an Intel processor.
  const kinds=process.argv.includes('--public')?['arm64','x86_64']:[process.arch==='arm64'?'arm64':'x86_64']
  const made=kinds.map(kind=>join(out,'sketchling-'+kind))
  await Promise.all(kinds.map((kind,i)=>later('xcrun',['swiftc','-swift-version','5','-O','-parse-as-library','-target',kind+'-apple-macos14.0',...swift,'Desktop/mac/Helper.swift','-o',made[i]])))
  run('xcrun',['lipo','-create',...made,'-output',join(out,'sketchling-mac')])
  for(const file of made)rmSync(file)
}
// What only Windows can tell. Packages for Windows can also be made on another
// system, with the cross compiler of mingw-w64.
if(!pages&&(windows||process.argv.includes('--public'))){
  const kind='x86_64-pc-windows-gnu',file='sketchling-windows.exe'
  try{
    run('cargo',['build','--release','--quiet',...(windows?[]:['--target',kind])],{cwd:join(here,'windows')})
    cpSync(join(target,windows?'':kind,'release',file),join(out,file))
  }catch(e){
    if(windows)throw e
    console.warn(`Without ${file}. For Windows packages: rustup target add ${kind}, and mingw-w64.`)
  }
}
console.log('Ready in',out)
