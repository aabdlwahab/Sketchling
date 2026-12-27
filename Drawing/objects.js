// Solid objects for maps: hardware, networks, software, data structures and the
// layers of a neural network. Each one is a short list of boxes, balls and rods
// in its own small space, about two units wide, standing on the floor.
const SketchlingObjects=(()=>{
  'use strict';
  const B=(x,y,z,w,d,h,c='sky',more)=>({k:'box',p:[x,y,z],s:[w,d,h],c,...more});
  const O=(x,y,z,r,c='blue',more)=>({k:'ball',p:[x,y,z],s:[r,r,r],c,...more});
  const C=(x,y,z,r,h,c='steel',more)=>({k:'cyl',p:[x,y,z],s:[r,r,h],c,...more});
  const R=(p,q,w=.05,c='steel',arrow=false)=>({k:'rod',p,q,w,c,arrow});
  const N=(n,f)=>Array.from({length:n},(_,i)=>f(i,i-(n-1)/2)).flat();
  const grid=(r,c,f)=>N(r,(i,y)=>N(c,(j,x)=>f(i,j,y,x)));
  const front=t=>({t,f:1}),icon=(d,ink)=>({d,f:1,ink});
  // Every node of one column joined to every node of the next.
  const net=(sizes,gap,step,r,color)=>{
    const at=sizes.map((n,l)=>N(n,(i,z)=>[[(l-(sizes.length-1)/2)*gap,0,(Math.max(...sizes)-1)/2*step+r+z*step]]));
    return [...at.slice(1).flatMap((next,l)=>at[l].flatMap(p=>next.map(q=>R(p,q,.022,'steel')))),
      ...at.flatMap((list,l)=>list.map(p=>O(...p,r,color(l))))];
  };
  const sheets=(n,size,colors,gap=.3)=>N(n,(i,y)=>B(.12*-y,-y*-gap,0,size,.09,size,colors[i%colors.length]));
  const screen=(x,y,z,w,h)=>B(x,y,z,w,.02,h,'sky');
  const shapes={
    // Hardware
    computer:[B(0,0,0,.62,.42,.07,'steel'),B(0,0,.07,.16,.12,.2,'steel'),B(0,0,.27,1.35,.13,.88,'ink'),screen(0,.08,.35,1.19,.72)],
    laptop:[B(0,-.42,.08,1.35,.07,.88,'ink'),screen(0,-.37,.15,1.19,.72),B(0,.05,0,1.35,.92,.08,'steel'),B(0,.0,.08,1.1,.45,.02,'ink')],
    phone:[B(0,0,0,.66,.12,1.25,'ink'),screen(0,.07,.12,.54,1),O(0,.09,.06,.035,'paper')],
    server:[B(0,0,0,.95,.85,1.35,'ink'),...N(4,i=>[B(0,.44,.1+i*.31,.8,.03,.22,'steel'),O(.28,.48,.21+i*.31,.045,i%3?'mint':'gold')])],
    cpu:[...N(4,(i,k)=>[B(k*.27,.66,0,.1,.16,.06,'gold'),B(k*.27,-.66,0,.1,.16,.06,'gold'),B(.66,k*.27,0,.16,.1,.06,'gold'),B(-.66,k*.27,0,.16,.1,.06,'gold')]),B(0,0,.02,1.2,1.2,.16,'ink'),B(0,0,.18,.78,.78,.1,'steel',{t:'CPU'})],
    gpu:[B(0,.55,.02,1,.1,.08,'gold'),B(0,0,0,1.9,1,.26,'ink'),...[-.47,.47].flatMap(x=>[C(x,0,.26,.38,.06,'steel'),C(x,0,.32,.13,.05,'ink')])],
    ram:[...N(8,(i,k)=>B(k*.21,.02,0,.12,.09,.1,'gold')),B(0,0,.08,1.8,.1,.62,'mint'),...N(4,(i,k)=>B(k*.42,.08,.22,.3,.06,.34,'ink'))],
    disk:[B(0,0,0,1.3,1.15,.16,'steel'),C(-.08,0,.16,.47,.07,'paper'),C(-.08,0,.23,.13,.04,'ink'),B(.42,.3,.16,.2,.2,.1,'ink'),R([.42,.3,.3],[.08,.05,.3],.05,'coral')],
    router:[B(0,0,0,1.5,.85,.26,'ink'),...N(4,(i,k)=>O(k*.2-.3,.44,.13,.045,i%2?'gold':'mint')),R([-.55,-.35,.26],[-.7,-.35,1.1],.055,'ink'),R([.55,-.35,.26],[.7,-.35,1.1],.055,'ink')],
    robot:[B(-.22,0,0,.2,.3,.22,'ink'),B(.22,0,0,.2,.3,.22,'ink'),B(0,0,.22,.85,.5,.5,'blue'),B(0,0,.76,.68,.48,.42,'steel'),O(-.15,.26,.98,.075,'gold'),O(.15,.26,.98,.075,'gold'),R([0,0,1.18],[0,0,1.36],.03,'ink'),O(0,0,1.4,.07,'coral')],
    sensor:[C(0,0,0,.45,.12,'ink'),R([0,0,.12],[0,0,.75],.07,'steel'),O(0,0,.92,.26,'gold'),C(0,0,.36,.2,.06,'coral')],
    // Networks
    cloud:[O(-.5,0,.42,.34,'sky'),O(.52,0,.42,.34,'sky'),O(-.08,-.1,.68,.46,'paper'),O(.3,.05,.5,.36,'paper'),O(-.18,.15,.4,.34,'sky')],
    antenna:[C(0,0,0,.6,.07,'steel'),...[[-.42,.3],[.42,.3],[0,-.42]].map(([x,y])=>R([x,y,0],[0,0,1.05],.045,'ink')),R([-.24,.17,.45],[.24,.17,.45],.03,'steel'),R([0,0,.95],[0,0,1.25],.04,'coral'),O(0,0,1.12,.14,'coral')],
    firewall:N(4,i=>N(3,(j,k)=>B(k*.52+(i%2?.13:-.13),0,i*.27,.5,.3,.25,(i+j)%3?'coral':'gold'))),
    load_balancer:[R([-1.1,0,.4],[-.62,0,.4],.06,'gold',true),B(-.3,0,0,.6,.7,.8,'blue',icon('M5 12h5l5-6h4M10 12h9M10 12l5 6h4')),...[-.62,0,.62].flatMap(y=>[R([.02,y*.3,.4],[.55,y,.28],.04,'gold',true),B(.82,y,0,.44,.46,.5,'ink')])],
    packet:[B(0,0,0,1.05,.75,.62,'gold'),B(-.32,0,.62,.24,.77,.03,'coral'),B(.15,.38,.14,.55,.02,.3,'paper')],
    // Software
    browser:[B(0,0,0,1.5,.13,1.1,'paper'),B(0,.08,.9,1.5,.03,.2,'blue'),...[-.62,-.5,-.38].map(x=>O(x,.11,1,.035,'paper')),B(-.32,.08,.12,.66,.02,.64,'sky'),B(.4,.08,.52,.5,.02,.24,'gold'),B(.4,.08,.12,.5,.02,.3,'mint')],
    document:[B(0,0,0,.95,.09,1.25,'paper'),...N(5,i=>B(i===4?-.12:0,.055,.16+i*.2,i===4?.44:.68,.02,.08,i===4?'blue':'steel'))],
    folder:[B(-.3,-.06,.02,.6,.12,1,'gold'),B(0,-.02,0,1.3,.12,.88,'gold'),B(0,.1,.06,1.1,.03,.78,'paper'),B(0,.18,0,1.3,.08,.74,'gold')],
    code:[B(0,0,0,1.35,.12,1.1,'ink'),...[[-.3,.5,'gold'],[-.1,.7,'mint'],[.02,.55,'coral'],[-.2,.45,'sky']].map(([x,w,c],i)=>B(x,.07,.84-i*.22,w,.02,.09,c))],
    program:[B(0,0,0,1.25,.35,1.05,'blue',icon('M8 5v14l11-7Z','#ffffff'))],
    function:[R([-1.15,0,.45],[-.6,0,.45],.06,'gold',true),B(0,0,0,1.05,.8,.9,'violet',front('f(x)')),R([.55,0,.45],[1.15,0,.45],.06,'mint',true)],
    api:[...[-.3,0,.3].map(x=>C(x,0,.7,.08,.24,'gold')),B(0,0,0,1.15,.7,.72,'blue',front('API'))],
    container:[B(0,0,0,1.8,.8,.85,'blue'),...N(7,(i,k)=>B(k*.25,.42,.07,.09,.05,.71,'sky'))],
    virtual_machine:[B(0,0,0,1.5,1,.2,'ink'),...[-.37,.37].map((x,i)=>B(x,0,.2,.62,.8,.72,i?'mint':'sky',front('VM')))],
    thread:[C(0,0,0,.46,.12,'gold'),C(0,0,.12,.32,.8,'coral'),...N(5,i=>C(0,0,.2+i*.14,.335,.035,'gold')),C(0,0,.92,.46,.12,'gold')],
    kernel:[B(0,0,0,1.5,1.5,.24,'sky'),B(0,0,.24,1.02,1.02,.28,'blue'),B(0,0,.52,.52,.52,.34,'gold')],
    compiler:[B(-1,0,.15,.08,.5,.6,'paper'),R([-.9,0,.45],[-.52,0,.45],.05,'gold',true),B(0,0,0,.95,.8,.9,'violet',icon('M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12')),R([.5,0,.35],[.8,0,.35],.05,'gold',true),B(1.05,0,0,.44,.44,.5,'ink',front('01'))],
    bug:[...[-.3,0,.3].flatMap(y=>[R([-.2,y,.3],[-.72,y*1.5,.02],.035,'ink'),R([.2,y,.3],[.72,y*1.5,.02],.035,'ink')]),O(0,-.1,.42,.42,'coral'),O(0,.38,.42,.22,'ink'),O(-.09,.55,.5,.05,'paper'),O(.09,.55,.5,.05,'paper')],
    test:[B(0,0,0,1,.12,1.2,'paper',icon('M5 13l4.5 4.5L19 7','#2f8e6c')),B(0,0,1.16,.42,.2,.14,'steel')],
    git_branch:[R([0,0,.15],[0,0,1.25],.05,'blue'),R([0,0,.45],[.6,0,.75],.05,'coral'),R([.6,0,.75],[.6,0,1.1],.05,'coral'),...[.12,.5,.88,1.26].map(z=>O(0,0,z,.115,'blue')),O(.6,0,.75,.115,'coral'),O(.6,0,1.12,.115,'coral')],
    cache:[B(0,0,0,1.05,.9,.75,'gold',icon('M13 2 5 13h5l-1 9 8-12h-5Z','#8a5a00')),B(0,0,.75,.75,.6,.12,'paper')],
    message_queue:[B(0,0,0,2.1,.7,.16,'ink'),...N(4,(i,k)=>B(k*.5,0,.16,.38,.46,.32,i%2?'gold':'sky',{d:'M3 6h18v12H3ZM3 7l9 6 9-6'})),R([1.05,0,.32],[1.4,0,.32],.05,'coral',true)],
    data_table:grid(4,3,(i,j,y,x)=>B(x*.52,.04*0,1.02-i*.26-0,.5,.12,.24,i?j?'paper':'sky':'blue')),
    database:N(3,i=>[C(0,0,i*.42,.6,.34,i===2?'blue':'sky'),C(0,0,i*.42+.34,.52,.08,'ink')]).slice(0,5),
    // Data structures
    array:N(5,(i,x)=>B(x*.42,0,0,.4,.42,.4,i===2?'gold':'sky',{t:String([4,7,1,9,3][i])})),
    matrix:grid(3,3,(i,j,y,x)=>B(x*.5,y*.5,0,.47,.47,.2,'sky',{t:String([2,0,1,5,3,8,1,6,4][i*3+j])})),
    stack:N(4,i=>B(0,0,i*.3,1.2,.9,.25,['blue','coral','gold','mint'][i])),
    queue:[...N(4,(i,x)=>B(x*.46,0,0,.38,.6,.5,['mint','gold','coral','blue'][i])),R([1,0,.25],[1.4,0,.25],.055,'ink',true)],
    linked_list:[...[-.35,.4].map(x=>R([x-.15,0,.27],[x+.16,0,.27],.055,'blue',true)),...[-.75,0,.75].map((x,i)=>B(x,0,0,.44,.5,.5,'sky',front(String([4,7,2][i]))))],
    tree:[...[[0,1.15,-.45,.65],[0,1.15,.45,.65],[-.45,.65,-.7,.15],[-.45,.65,-.2,.15],[.45,.65,.2,.15],[.45,.65,.7,.15]].map(([a,b,c,d])=>R([a,0,b],[c,0,d],.04,'steel')),O(0,0,1.15,.16,'coral'),...[-.45,.45].map(x=>O(x,0,.65,.15,'gold')),...[-.7,-.2,.2,.7].map(x=>O(x,0,.15,.14,'sky'))],
    graph:(()=>{const p=[[-.7,0,.75],[-.1,-.4,1.1],[.65,0,.95],[.4,.3,.3],[-.4,.3,.2]];return [...[[0,1],[1,2],[2,3],[3,4],[4,0],[1,3]].map(([a,b])=>R(p[a],p[b],.035,'steel')),...p.map((q,i)=>O(...q,.16,['blue','coral','gold','mint','violet'][i]))]})(),
    hash_table:[...N(4,(i,y)=>B(-.65,y*.44,0,.4,.4,.36,'ink',{t:String(i)})),...[[0,0],[1,0],[1,1],[3,0]].map(([i,j])=>B(-.1+j*.55,(i-1.5)*.44,0,.48,.36,.26,j?'violet':'mint'))],
    bits:N(4,(i,x)=>B(x*.46,0,0,.42,.42,i%3?.3:.75,i%3?'paper':'gold',front(i%3?'0':'1'))),
    logic_gate:[...[.62,.24].flatMap(z=>[R([-1.05,0,z],[-.55,0,z],.05,'steel'),O(-1.1,0,z,.09,'gold')]),B(0,0,0,1,.7,.86,'violet',front('&')),R([.5,0,.43],[1.05,0,.43],.05,'steel'),O(1.1,0,.43,.12,'mint')],
    // Data on its way into a network
    dataset:N(5,(i,k)=>B(k*.03,-k*.02,i*.17,1.15,.9,.14,['steel','paper','sky','paper','sky'][i])),
    image_input:[B(-.2,-.32,0,1.05,.08,1.05,'blue'),B(0,0,0,1.05,.08,1.05,'mint'),B(.2,.32,0,1.05,.08,1.05,'coral',icon('M3 18l6-7 4 5 3-3 5 5ZM16.5 8.5h.01'))],
    text_tokens:['A','b','c'].flatMap((t,i)=>B((i-1)*.56,0,0,.5,.45,.5,['sky','gold','mint'][i],front(t))),
    tensor:N(3,(l,z)=>grid(3,3,(i,j,y,x)=>l===2||i===2||j===2?B(x*.38,y*.38,l*.38,.36,.36,.36,['sky','blue','violet'][(i+j+l)%3]):[])),
    embedding:N(4,(i,x)=>N(5,j=>B(x*.42,0,j*.25,.32,.32,.23,['violet','sky','blue','gold','mint'][(i*3+j*2)%5]))),
    word_position:N(9,(i,x)=>B(x*.2,0,0,.16,.34,.6+.5*Math.sin(i*.8),i%2?'violet':'sky')),
    // Layers
    conv_layer:[...sheets(4,1,['blue','sky']),B(-.44,.52,.42,.38,.06,.38,'gold')],
    pooling_layer:[...grid(2,2,(i,j,y,x)=>B(-.6+x*.42,0,.42-i*.42,.4,.16,.4,i+j===1&&i?'coral':'sky')),R([-.1,0,.42],[.4,0,.42],.05,'steel',true),B(.68,0,.2,.42,.16,.42,'coral')],
    flatten_layer:[...grid(2,2,(i,j,y,x)=>B(-.65+x*.36,0,.55-i*.36+.1,.34,.34,.34,['coral','gold','mint','blue'][i*2+j])),R([-.2,0,.6],[.35,0,.6],.05,'steel',true),...N(4,i=>B(.65,0,i*.32,.34,.34,.3,['blue','mint','gold','coral'][i]))],
    dense_layer:net([4,4],1.25,.36,.14,l=>l?'mint':'blue'),
    activation:[B(0,0,0,1.25,.14,1.15,'paper',icon('M3 17.5h9L20 5','#c4532f'))],
    softmax:[B(0,0,0,1.6,.6,.08,'ink'),...[.22,.42,1.1,.3].map((h,i)=>B((i-1.5)*.38,0,.08,.3,.42,h,i===2?'coral':'mint'))],
    attention:grid(4,4,(i,j,y,x)=>B(x*.4,y*.4,0,.37,.37,i===j?.62:(i+j)%3?.1:.3,i===j?'coral':(i+j)%3?'sky':'gold')),
    mask:grid(4,4,(i,j,y,x)=>B(x*.38,0,1.14-i*.38,.36,.14,.36,j>i?'ink':'gold')),
    normalization:[B(0,0,0,1.3,.14,1.1,'paper',icon('M3 19c5 0 6-13 9-13s4 13 9 13','#5a6ee9'))],
    dropout:grid(3,3,(i,j,y,x)=>O(x*.5,0,1.12-i*.46,.19,(i*2+j)%3===1?'paper':'blue',(i*2+j)%3===1?{o:.55}:{})),
    recurrent_cell:[B(0,0,0,.95,.75,.8,'violet',front('h')),R([.48,0,.45],[.85,0,.45],.045,'coral'),R([.85,0,.45],[.85,0,1.2],.045,'coral'),R([.85,0,1.2],[-.85,0,1.2],.045,'coral'),R([-.85,0,1.2],[-.85,0,.45],.045,'coral'),R([-.85,0,.45],[-.48,0,.45],.045,'coral',true)],
    lstm_cell:[B(0,0,0,1.6,.75,.75,'violet',front('LSTM')),R([-1.1,0,1.02],[1.1,0,1.02],.05,'ink',true),...[-.5,0,.5].map((x,i)=>O(x,0,1.02,.17,['coral','gold','mint'][i],{t:['×','+','×'][i]}))],
    residual_add:[R([-1.05,0,.4],[-.32,0,.4],.05,'blue',true),R([-1.05,0,.4],[-1.05,0,1.15],.05,'coral'),R([-1.05,0,1.15],[.05,0,1.15],.05,'coral'),R([.05,0,1.15],[.05,0,.75],.05,'coral',true),R([.4,0,.4],[1.05,0,.4],.05,'blue',true),O(.05,0,.4,.36,'gold',{t:'+'})],
    concat:[...sheets(2,.8,['sky','blue'],.24).map(b=>({...b,p:[b.p[0],b.p[1]-.42,0]})),...sheets(2,.8,['coral','gold'],.24).map(b=>({...b,p:[b.p[0]-.24,b.p[1]+.32,0]}))],
    upsampling:[B(-.75,0,.2,.42,.16,.42,'gold'),R([-.48,0,.42],[-.05,0,.42],.05,'steel',true),...grid(3,3,(i,j,y,x)=>B(.6+x*.3,0,.6-i*.3,.28,.16,.28,(i+j)%2?'gold':'mint'))],
    encoder:N(4,(i,x)=>B(x*.4,0,(1.25-[1.25,.95,.65,.38][i])/2,.24,.8,[1.25,.95,.65,.38][i],['sky','sky','blue','violet'][i])),
    decoder:N(4,(i,x)=>B(x*.4,0,(1.25-[.38,.65,.95,1.25][i])/2,.24,.8,[.38,.65,.95,1.25][i],['violet','blue','mint','mint'][i])),
    neural_network:net([3,4,2],.72,.34,.13,l=>['sky','blue','mint'][l]),
    loss:[B(0,0,0,1.15,.14,1.15,'paper',icon('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-4a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z','#c4532f'))],
    optimizer:[B(0,0,0,1.35,.14,1.15,'paper',icon('M3 5c2 17 16 17 18 0','#5a6ee9')),O(0,.16,.42,.13,'coral'),O(-.34,.16,.72,.07,'gold')],
    model:[B(0,0,0,1.05,.95,1,'blue',icon('M9.5 5a3.5 3.5 0 0 0-3.5 3.5c0 .7.2 1.3.5 1.8A3.2 3.2 0 0 0 6 16a3 3 0 0 0 3 3h3V5Zm5 0a3.5 3.5 0 0 1 3.5 3.5c0 .7-.2 1.3-.5 1.8A3.2 3.2 0 0 1 18 16a3 3 0 0 1-3 3h-3V5Z','#ffffff')),B(0,0,1,.7,.6,.12,'gold')],
    // Everyday things that computing maps need too
    person:[C(0,0,0,.37,.55,'blue'),O(0,0,.55,.37,'blue'),O(0,.02,1.02,.27,'gold')],
    box:[B(0,0,0,1,.85,.75,'gold'),B(0,0,.75,.2,.87,.02,'coral')],
    coin:N(4,i=>C(i%2*.04,0,i*.17,.5,.15,'gold')),
    battery:[C(0,0,0,.36,1,'mint'),C(0,0,1,.14,.12,'steel')],
  };
  // An object without a solid of its own stands there as a sign with its icon.
  const sign=d=>[B(0,0,0,.9,.34,.1,'ink'),B(0,0,.1,1.05,.2,1.05,'paper',icon(d))];
  const made=new Map();
  function build(name,d){
    if(!made.has(name))made.set(name,shapes[name]||(d?sign(d):null));
    return made.get(name);
  }
  return {build,names:Object.keys(shapes)};
})();
if(typeof module!=='undefined')module.exports=SketchlingObjects;
