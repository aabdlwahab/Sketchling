import sys,base64,re,time; sys.argv=['x','b']
from gensvg import ask,S,P,user
from concurrent.futures import ThreadPoolExecutor
Q='''This is your SVG as the learner sees it: step 1, step 2, step 3 from left to right.
Look at the picture, not at your code. Compare each step with its sentence. Look for: the subject missing, hidden or in the wrong place; something left over that should be gone; parts of one thing coloured differently; text over a drawing or over other text; a number the narration does not say; a step that does not show its sentence.
List only real problems, one line each, at most 5. Then fix them with small edits to the SVG, each in exactly this form, where the SEARCH text is copied exactly from your SVG and occurs once:
<<<<<<< SEARCH
old text
=======
new text
>>>>>>> REPLACE
If nothing is wrong, reply: OK'''
def go(i):
    t0=time.time(); v=open(f'b-{i}.svg').read(); im='data:image/png;base64,'+base64.b64encode(open(f'strip-{i}.png','rb').read()).decode()
    t,n,f=ask([{'role':'system','content':P},{'role':'user','content':user(S[i])},{'role':'assistant','content':v},{'role':'user','content':[{'type':'image_url','image_url':{'url':im}},{'type':'text','text':Q}]}],t=0.2,n=4000)
    ok=bad=0
    for a,b in re.findall(r'<{5,} SEARCH\n(.*?)\n={5,}\n(.*?)\n?>{5,} REPLACE',t,re.S):
        if v.count(a)==1: v=v.replace(a,b); ok+=1
        else: bad+=1
    open(f'c-{i}.svg','w').write(v); return f'--- {i} {time.time()-t0:.1f}s {n} tokens {f} edits {ok} applied {bad} not\n'+t.split('<<<<<<<')[0][:900]
with ThreadPoolExecutor(3) as p:
    for r in p.map(go,range(4)): print(r)
