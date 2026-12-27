// Estimated text widths. The same estimate runs in the app, in Node and in the
// drawing check, so a label that fits in one place fits in all of them.
const SketchlingText=(()=>{
  'use strict';
  const width=(text,size)=>{
    let em=0;
    for(const c of String(text)){
      em+=/[\u2066-\u2069]/.test(c)?0:/[\s.,:;|!'’`·ilIjtfr()\[\]]/.test(c)?.32:/[mwMW@%—]/.test(c)?.9:/\p{Lu}/u.test(c)?.68:
        /\p{Script=Arabic}/u.test(c)?.5:/[\u0300-\u036f\u064b-\u065f]/.test(c)?0:/[\u2e80-\u9fff\uac00-\ud7af]/.test(c)?1:.56;
    }
    return em*size*1.05;
  };
  function wrap(text,room,size,split){
    const lines=[];
    for(let word of text.split(/\s+/).filter(Boolean)){
      const joined=lines.length?lines.at(-1)+' '+word:word;
      if(lines.length&&width(joined,size)<=room){lines[lines.length-1]=joined;continue}
      while(split&&width(word,size)>room&&[...word].length>2){
        const letters=[...word];
        let n=letters.length;
        while(n>1&&width(letters.slice(0,n).join(''),size)>room)n--;
        lines.push(letters.slice(0,n).join(''));word=letters.slice(n).join('');
      }
      lines.push(word);
    }
    return lines;
  }
  // The largest size at which the text fits in the space. As a last resort it is
  // shortened with an ellipsis, which the drawing check reports.
  function fit(text,room,{lines:most=1,size=14,min=10.5}={}){
    text=String(text??'').trim();
    if(!text)return {lines:[],size,cut:false};
    for(let s=size;s>=min;s-=.5){
      const lines=wrap(text,room,s,false);
      if(lines.length<=most&&lines.every(l=>width(l,s)<=room))return {lines,size:s,cut:false};
    }
    const lines=wrap(text,room,min,true);
    if(lines.length<=most)return {lines,size:min,cut:false};
    let last=[...lines[most-1]];
    while(last.length&&width(last.join('')+'…',min)>room)last.pop();
    return {lines:[...lines.slice(0,most-1),last.join('')+'…'],size:min,cut:true};
  }
  return {width,fit};
})();
if(typeof module!=='undefined')module.exports=SketchlingText;
