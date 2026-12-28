// The words of an RTF file, without its looks.
const quiet=new Set('fonttbl colortbl stylesheet info pict object header footer headerl headerr footerl footerr footnote themedata colorschememapping latentstyles datastore generator listtable listoverridetable rsidtbl xmlnstbl mmathPr fldinst'.split(' '))
const breaks={par:'\n',line:'\n',sect:'\n',page:'\n',row:'\n',cell:'\t',tab:'\t',emdash:'—',endash:'–',bullet:'•',lquote:'‘',rquote:'’',ldblquote:'“',rdblquote:'”',emspace:' ',enspace:' '}
module.exports=function words(bytes){
  const text=bytes.toString('latin1'),groups=[];let out='',page='windows-1252',raw=[],skip=0
  let now={quiet:false,after:1}
  const flush=()=>{if(raw.length){let d;try{d=new TextDecoder(page)}catch{d=new TextDecoder('windows-1252')};out+=d.decode(Uint8Array.from(raw));raw=[]}}
  const add=s=>{flush();if(!now.quiet)out+=s}
  const token=/\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([{}])|([^\\{}\r\n]+)|[\r\n]+/gi
  for(let m;(m=token.exec(text));){
    const [,word,number,hex,symbol,brace,run]=m
    if(brace==='{'){flush();groups.push({...now})}
    else if(brace==='}'){flush();now=groups.pop()||now;skip=0}
    else if(word){
      if(word==='bin'){token.lastIndex+=Math.max(0,Number(number)||0);continue}
      if(quiet.has(word))now.quiet=true
      else if(word==='ansicpg')page='windows-'+number
      else if(word==='uc')now.after=Number(number)
      else if(word==='u'){add(String.fromCharCode((Number(number)+65536)%65536));skip=now.after}
      else if(breaks[word])add(breaks[word])
    }else if(hex){if(skip)skip--;else if(!now.quiet)raw.push(parseInt(hex,16))}
    else if(symbol){if(symbol==='*')now.quiet=true;else if(symbol==='~')add('\u00a0');else if(symbol==='_')add('-');else if('\\{}'.includes(symbol))add(symbol);else if(symbol==='\n'||symbol==='\r')add('\n')}
    else if(run){const rest=run.slice(skip);skip=Math.max(0,skip-run.length);if(rest)add(rest)}
  }
  flush()
  return out
}
