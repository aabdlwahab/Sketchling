import json,os,subprocess
ENG=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../Sketchling.app/Contents/MacOS/sketchling-engine')
P=lambda pts,fill=None,stroke=None,width=None:{**({'fill':fill} if fill else {}),**({'stroke':stroke} if stroke else {}),**({'width':width} if width else {}),'points':pts}
ill={"alt":"A steel kettle on a kitchen counter, steam rising as its switch flips off","layers":[
 {"paths":[P([[0,0],[320,0],[320,128],[0,128]],"#F6E7CF"),P([[0,128],[320,128],[320,180],[0,180]],"#B9794A"),P([[0,128],[320,128],[320,134],[0,134]],"#D79A66"),
  P([[18,18],[84,18],[84,82],[18,82]],"#FFFFFF"),P([[23,23],[79,23],[79,77],[23,77]],"#A9D6E5"),P([[51,23],[51,77]],None,"#FFFFFF",3)]},
 {"paths":[P([[92,150],[110,140,224,140,240,150],[224,160,110,160,92,150]],"#8E5A35")]},
 {"paths":[P([[112,136],[218,136],[224,150],[106,150]],"#2F3E46"),
  P([[118,136],[112,100,122,72,142,62],[190,62],[210,72,218,100,212,136]],"#C9D3D8"),P([[190,62],[210,72,218,100,212,136],[196,136],[202,104,196,76,182,62]],"#9AA8AF"),
  P([[128,128],[124,104,130,84,142,74],[148,74],[138,88,134,106,136,128]],"#F2F6F7"),
  P([[142,62],[146,52,186,52,190,62]],"#6C7A80"),P([[160,54],[160,46],[172,46],[172,54]],"#2F3E46"),
  P([[121,84],[100,70],[94,74],[116,104]],"#B4C0C6"),
  P([[206,74],[244,66,250,124,214,126]],None,"#2F3E46",8)]},
 {"paths":[P([[98,64],[90,54,106,48,98,36]],None,"#FFFFFF",4),P([[88,60],[80,50,94,42,86,30]],None,"#FFFFFF",3),P([[108,58],[102,50,114,42,108,30]],None,"#FFFFFF",3)],
  "frames":[{"opacity":0},{"opacity":1,"offset":[0,-4]},{"opacity":0,"offset":[0,-14]}]},
 {"origin":[222,142],"paths":[P([[218,138],[238,138],[238,144],[218,144]],"#E4572E")],"frames":[{"rotation":0},{"rotation":0},{"rotation":35}]}]}
ex={"outline":["Why does the kettle switch itself off?"],"chapter":1,"summary":"Why does the kettle switch itself off?","scenes":[
 {"title":"Heat reaches the switch","kind":"flow","parts":[{"id":"water","label":"Water","term":"100 °C","color":"blue"},{"id":"steam","label":"Steam","color":"orange"},{"id":"strip","label":"Metal strip","color":"red"},{"id":"switch","label":"Switch"}],
  "links":[{"from":"water","to":"steam","label":"boils"},{"from":"steam","to":"strip","label":"heats"},{"from":"strip","to":"switch","label":"bends"}],
  "steps":[{"say":"At 100 °C the water boils and turns into steam.","move":["water","steam"]},{"say":"The steam runs down a tube and heats a metal strip.","move":["steam","strip"]},{"say":"The hot strip bends and pushes the switch off.","move":["strip","switch"],"mark":{"switch":"good"}}]},
 {"title":"The click you hear","kind":"illustration","illustration":ill,
  "steps":[{"say":"While the water is still warming, no steam comes out and the red switch stays up."},{"say":"Once it boils, steam pours out of the spout and also reaches the strip inside."},{"say":"The strip bends, the red switch drops with a click, and the steam fades."}]},
 {"title":"Open lid, no click","kind":"chart","parts":[{"id":"closed","label":"Lid closed","term":"seconds to switch off","value":0},{"id":"open","label":"Lid open","term":"seconds to switch off","value":0}],
  "steps":[{"say":"With the lid closed, this example kettle clicks off 10 seconds after boiling.","values":{"closed":10}},{"say":"With the lid open the steam escapes, so the strip needs 60 seconds to get hot.","values":{"open":60},"mark":{"open":"problem"}}]}]}
if __name__=='__main__':
    p=subprocess.run([ENG,'session','quick'],input=json.dumps(ex,ensure_ascii=False)+'\n',capture_output=True,text=True); v=json.loads(p.stdout); print(v['ok'],v.get('error'))
    json.dump({'tag':'example','lesson':v.get('lesson')},open('L-example.json','w'),ensure_ascii=False)
    json.dump({'lesson':v.get('lesson')},open('example-ill.json','w'),ensure_ascii=False)
    print(len(json.dumps(ex,ensure_ascii=False,separators=(',',':'))),'chars',sum(len(l['paths']) for l in ill['layers']),'paths')
