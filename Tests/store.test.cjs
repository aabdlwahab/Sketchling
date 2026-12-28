const {test}=require('node:test');
const assert=require('node:assert/strict');
const Module=require('node:module');
const {mkdtempSync,rmSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const load=Module._load;
Module._load=function(name,...rest){return name==='electron'?{}:load.call(this,name,...rest)};
const {Store}=require('../Desktop/host/store.js');
Module._load=load;

// macOS writes the last opened folder there as data, which JSON cannot hold.
test('the settings of the first Mac app are taken over once',{skip:process.platform!=='darwin'},()=>{
  const work=mkdtempSync(join(tmpdir(),'sketchling-')),former=join(work,'former.plist'),home=join(work,'home');
  try{
    writeFileSync(former,`<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>
<key>NSOSPLastRootDirectory</key><data>Ym9v
aw==</data><key>seen</key><date>2026-12-28T10:00:00Z</date><key>elevenChosen</key><false/><key>localVoice</key><string>Tilly</string>
<key>lessonSettings</key><dict><key>depth</key><integer>0</integer><key>lang</key><integer>2</integer><key>model</key><string>Qwen 4</string></dict></dict></plist>`);
    assert.deepEqual(new Store(home,{former}).values,{lessonSettings:{depth:0,lang:2,model:'Qwen 4'},elevenChosen:false,localVoice:'Tilly'});
    const store=new Store(home,{former});store.set('localVoice','');
    assert.equal(new Store(home,{former}).get('localVoice'),'');
  }finally{rmSync(work,{recursive:true,force:true})}
});
