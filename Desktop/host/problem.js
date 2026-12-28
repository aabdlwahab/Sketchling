// Something the reader is told in these words.
class Problem extends Error{constructor(text){super(text);this.name='Problem'}}
const str=x=>typeof x==='string'?x:''
const isObject=x=>!!x&&typeof x==='object'&&!Array.isArray(x)
// A model may put words around its JSON.
function extractJSON(text){
  const read=s=>{try{const v=JSON.parse(s);return isObject(v)?v:null}catch{return null}}
  const all=read(text.trim());if(all)return all
  const from=text.indexOf('{'),to=text.lastIndexOf('}')
  return from>=0&&from<to?read(text.slice(from,to+1)):null
}
module.exports={Problem,str,isObject,extractJSON}
