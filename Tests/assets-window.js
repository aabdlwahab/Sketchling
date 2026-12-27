// Mac WebView regression test. Temporary library, no illustrator or narrator calls.
const check=(x,m)=>{if(!x)throw Error(m)}
const root=()=>document.querySelector('.library-player').shadowRoot
const el=id=>root().getElementById(id)
const valid='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 200"><g fill="#5472ee"><rect x="20" y="20" width="200" height="120"/><path d="M40 40L70 90H100Z"/><circle cx="80" cy="150" r="35" fill="#fe7840"/></g></svg>'
const token=SketchlingAssets.sanitize(valid)
check(SketchlingAssets.sanitize(token.svg).svg.includes('#fe7840'),'Reparse of cached geometry failed')
for(const bad of ['<script>alert(1)</script>','<image href="file:///x"/>','<use href="#x"/>','<style>*{fill:red}</style>',
  '<path onload="alert(1)"/>','<g transform="url(https://example.com)"/>','<g fill="url(#x)"/>',
  '<foreignObject/>','<path style="color:red"/>','<animate/>','<text>99%</text>','<rect width="1e12"/>',
  '<g transform="scale(999999999999)"/>','<g>'.repeat(20)+'</g>'.repeat(20),'<path d="M0 0L800 900"/>']){
 let rejected=false
 try{SketchlingAssets.sanitize(valid.replace('</svg>',bad+'</svg>'))}catch{rejected=true}
 check(rejected,'Unsafe markup accepted '+bad)
}
openDrawingExample('pump')
const range=root().querySelector('.board-slider input')
const before=activeDrawing.snapshot()
range.value=100;range.dispatchEvent(new Event('input'))
check(before!==activeDrawing.snapshot()&&root().querySelector('[data-part="machine.piston.part"]'),'Pump did not move')
check(activeDrawing.state().values.travel===100,'Missing travel input')
el('back').click()
check(activeDrawing.snapshot()===before,'Cannot restore pump state')
const request=structuredClone(SketchlingExamples.examples.objects.request)
request.views[0].items[3]={id:'fern',asset:'custom',label:'Brass telescope',at:'desk.top'}
const unit=await native('compileDrawing',{request})
// Exercise the preview boundary without contacting a model.
const container=document.createElement('div')
document.body.append(container)
let saved=null,reply=token
const trial=SketchlingPlayer.mount(container,{unit,title:unit.title},SketchlingExamples,{
 onIllustrate:async brief=>{check(brief==='Brass telescope','Wrong brief');return reply},
 onKeep:(brief,art)=>{saved={brief,art}}
})
const control=id=>container.shadowRoot.getElementById(id)
trial.seek(trial.plan().ms)
await control('illustrate').onclick()
check(!saved&&control('artPreview').querySelector('svg')&&!trial.snapshot().includes('#fe7840'),'Preview reached the lesson early')
control('discardArt').click()
check(!saved&&control('artPreview').hidden&&!control('artPreview').childNodes.length,'Discard left artwork')
reply={svg:'<svg onload="bad()"/>'}
await control('illustrate').onclick()
check(!control('error').hidden&&control('artPreview').hidden&&!control('artPreview').childNodes.length,'Unchecked SVG reached preview')
reply=token
await control('illustrate').onclick()
control('keepArt').click()
check(saved?.art===token&&trial.snapshot().includes('#fe7840'),'Use in lesson did not commit')
trial.destroy();container.remove()
openDrawing({title:'Object test',unit,request})
check(!el('illustrator').hidden,'Missing opt-in')
doc.illustrations=[{version:1,brief:'Brass telescope',source:'test',svg:token.svg}]
await native('save',doc)
doc=await native('load',{id:doc.id})
show()
activeDrawing.seek(activeDrawing.plan().ms)
check(el('illustrator').hidden&&activeDrawing.snapshot().includes('#fe7840'),'Cache lost after reopening')
doc.illustrations[0].svg=valid.replace('<g ','<g onload="bad()" ')
show()
check(!el('illustrator').hidden&&!activeDrawing.snapshot().includes('onload'),'Unvalidated cached SVG mounted')
openDrawingExample('objects')
activeDrawing.seek(activeDrawing.plan().ms)
el('browse').click()
const tiles=[...root().querySelectorAll('.tiles button')]
check(tiles.length>=200&&tiles.every(b=>b.querySelector('svg').getBBox().width>0),'Catalog has missing thumbnails')
const search=el('catalog').querySelector('input'),category=el('catalog').querySelector('select')
search.value='مجهر';search.dispatchEvent(new Event('input'))
check(tiles.filter(b=>!b.hidden).map(b=>b.textContent.trim()).join()==='microscope','Arabic catalog search')
category.value='Transport';category.dispatchEvent(new Event('change'))
check(el('catalog').querySelector('textarea').hidden,'Category intersection')
search.value='';category.value='';search.dispatchEvent(new Event('input'))
tiles.find(button=>button.textContent.trim()==='table').click()
const code=el('catalog').querySelector('textarea')
check(code.readOnly&&JSON.parse(code.value).asset==='table'&&el('catalog').textContent.includes('item.under'),'Missing anchors or request')
el('browse').click()
check(el('catalog').hidden,'Could not close catalog')
const pet=root().querySelector('[data-part="room.pet.object"]')
check(pet.getBBox().width>20,'Missing cat geometry')
pet.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
check(JSON.parse(selected).entityId==='pet','Picking lost instance ID')
el('back').click()
const snapshot=activeDrawing.snapshot()
check(!new DOMParser().parseFromString(snapshot,'image/svg+xml').querySelector('parsererror'),'Invalid SVG')
check(snapshot.includes('symbol')&&!snapshot.includes('data-part'),'Invalid SVG export')
await new Promise(resolve=>setTimeout(resolve,150))
return {passed:true,assetCount:SketchlingAssets.ids.length,parts:root().querySelectorAll('[data-part]').length,overflow:chart.scrollHeight-chart.clientHeight}
