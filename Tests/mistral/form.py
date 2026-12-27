# The lesson form split by diagram kind, so every reply can only contain what that kind allows.
import json,copy
S=json.load(open('tools.json'))[0]['inputSchema']['properties']; SC=S['scenes']['items']['properties']; PT=SC['parts']['items']['properties']; ST=SC['steps']['items']['properties']
ID={'type':'string','pattern':'^[a-z0-9_-]{1,24}$'}
obj=lambda props,req:{'type':'object','properties':props,'required':req,'additionalProperties':False}
arr=lambda item,a,b:{'type':'array','minItems':a,'maxItems':b,'items':item}
pick=lambda src,*ks:{k:{a:b for a,b in src[k].items() if a!='description'} for k in ks}
LINKED={'flow','swimlane','usecase','class','state','git','tree'}; MOVES=LINKED|{'layers','journey'}
EXTRA={'chart':['value'],'plot':['points'],'compare':['side'],'swimlane':['group'],'git':['group'],'class':['fields'],'code':['line'],'timeline':['start','end']}
def scene(kind):
    head={'title':{'type':'string','minLength':1,'maxLength':32},'kind':{'type':'string','enum':[kind]}}
    if kind=='illustration':
        il=copy.deepcopy(SC['illustration']); il.pop('description',None); il['properties']['layers']['minItems']=4; il['properties']['layers']['maxItems']=8; il['properties']['layers']['items']['properties']['paths']['maxItems']=12
        paths=il['properties']['layers']['items']['properties']['paths']; pp=paths['items']['properties']; pts={k:v for k,v in pp['points'].items() if k!='description'}; pt={'type':'number','minimum':-640,'maximum':640}; pts={'type':'array','prefixItems':[{'type':'array','items':pt,'minItems':2,'maxItems':2}],'items':{'anyOf':[{'type':'array','items':pt,'minItems':n,'maxItems':n} for n in(2,4,6)]},'minItems':2,'maxItems':16}
        paths['items']={'anyOf':[obj({'fill':pp['fill'],'points':pts},['fill','points']),obj({'stroke':pp['stroke'],'width':pp['width'],'points':pts},['stroke','width','points'])]}
        i=lambda lo,hi:{'type':'integer','minimum':lo,'maximum':hi}
        pose=obj({'offset':{'type':'array','prefixItems':[i(-90,90),i(-70,70)],'items':False,'minItems':2,'maxItems':2},'rotation':i(-90,90),'scale':{'type':'number','enum':[0.5,0.6,0.7,0.8,0.9,1,1.1,1.2,1.3,1.5]},'opacity':{'type':'number','enum':[0,0.2,0.4,0.6,0.8,1]}},['opacity'])
        paths['maxItems']=12; hinge={'type':'array','prefixItems':[i(0,320),i(0,180)],'items':False,'minItems':2,'maxItems':2}
        still=obj({'paths':paths},['paths']); moving=obj({'origin':hinge,'paths':paths,'frames':arr(pose,3,3)},['origin','paths','frames'])
        il['properties']['layers']={'type':'array','minItems':4,'maxItems':8,'prefixItems':[still,{'anyOf':[still,moving]},{'anyOf':[still,moving]},moving],'items':{'anyOf':[still,moving]}}
        return obj({**head,'steps':arr(obj({'say':ST['say']},['say']),3,3),'illustration':il},['title','kind','steps','illustration'])
    more=EXTRA.get(kind,[]); part=obj({**pick(PT,'id','label','term'),**pick(PT,'color'),**pick(PT,*more)},['id','label']+more)
    if kind=='sequence': part['properties']['shape']={'type':'string','enum':['actor']}
    step=pick(ST,'say','focus','mark','note','zoom')
    step['mark']={'type':'object','additionalProperties':{'type':'string','enum':['problem','good','new','plain']},'maxProperties':4}
    if kind in MOVES: step.update(pick(ST,'move','carry'))
    if kind in('chart','timeline'): step.update(pick(ST,'values'))
    req=['say']
    if kind=='sequence': step.update(pick(ST,'messages')); step['messages']['minItems']=1; req.append('messages')
    out={**head}; r=['title','kind']
    if kind in('swimlane','git','usecase'): out['groups']=arr(obj({'id':ID,'label':{'type':'string','maxLength':30}},['id','label']),1,4); r.append('groups')
    if kind=='plot': out['axes']=SC['axes']; r.append('axes')
    out['parts']=arr(part,2,8); r.append('parts')
    if kind in LINKED: out['links']=arr({k:v for k,v in SC['links']['items'].items()},1,10); r.append('links')
    out['steps']=arr(obj(step,req),2,4); r.append('steps')
    return obj(out,r)
HOW=['flow','sequence','swimlane','state','layers','class','git','code']
CASE=['chart','plot','timeline','journey','compare','steps','tree','data']
def filled(v):
    # every text must say something
    if isinstance(v,dict):
        if v.get('type')=='string' and 'enum' not in v and 'pattern' not in v: v['minLength']=1
        for x in v.values(): filled(x)
    elif isinstance(v,list):
        for x in v: filled(x)
    return v
def form(titles=1,numbers=True):
    # a document with fewer than two numbers cannot fill a chart, so chart and plot are not offered
    return filled(form_(titles,numbers))
def form_(titles,numbers):
    return obj({'outline':arr({'type':'string','minLength':1,'maxLength':80},1,titles),'chapter':{'type':'integer','enum':list(range(1,titles+1))},'summary':{'type':'string','minLength':1,'maxLength':150},'scenes':{'type':'array','prefixItems':[{'anyOf':[scene(k) for k in HOW]},scene('illustration'),{'anyOf':[scene(k) for k in CASE if numbers or k not in('chart','plot')]}],'items':False,'minItems':3,'maxItems':3}},['outline','chapter','summary','scenes'])
if __name__=='__main__': print(len(json.dumps(form())))
