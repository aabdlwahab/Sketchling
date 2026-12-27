from PIL import Image
im=Image.open('sb.js.png').convert('RGB'); W,H=im.size; t=34*2; h=(H-t-16-3*12)/4; 
print(W,H)
for i in range(4):
    y=t+i*(h+12); im.crop((0,int(y),W,int(y+h))).resize((1800,int(h*1800/W))).save(f'strip-{i}.png')
