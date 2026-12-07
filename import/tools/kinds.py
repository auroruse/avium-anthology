import json,os,re,sys
ROOT='src/content/episodes/'
FENCE={ 'akane-shikinami-hoffmann/s1e01':{'':'wire'}, 'archer-maine/s1e03':{'':'hand'}, 'beyond-the-northern-wall/s2e02':{'':'hand'}, 'beyond-the-northern-wall/s2e06':{'':'hand'},
 'clair-de-lune/s1e02':{'':'hand'}, 'clarity/s1e02':{'':'wire'}, 'die-toteninsel/s1e01':{'':'hand'}, 'die-toteninsel/s1e03':{'':'hand'}, 'downfall/s1e01':{'':'radio'},
 'e-s-u/s1e12':{'':'document','NAUSOL':'label'}, 'e-s-u/s2e04':{'':'wire'}, 'e-s-u/s3e02':{'':'hand'}, 'gruppa-krovi/s1e01':{'':'label'}, 'gruppa-krovi/s1e02':{'':'label'},
 'nichirin/s3e02':{'':'hand',"Nichirin's":'wire'}, 'nichirin/s3e03':{'':'wire'}, 'nichirin/s4e03':{'':'label'}, 'nichirin/s4e05':{'':'wire'}, 'nichirin/s4e08':{'':'label'}, 'nichirin/s4e09':{'':'label'},
 'shneerson/s1e01':{'':'wire'}, 'sundown/s1e01':{'':'wire'} }
QUOTE={'the-southern-question/s1e05':'document','the-southern-question/s1e06':'document','the-southern-question/s1e08':'document','varahmehr/s1e06':'hand'}
# (file prefix, start of the first paragraph, paragraphs, kind)
PARA=[('the-southern-question/s1e05','*Conditions.*',1,'hand'),('the-southern-question/s1e05','*One. The Phase Two',7,'hand'),
 ('varahmehr/s1e03','*The third option is within',1,'hand'),('hesam-pakdel/s2e02','*This base was not built for six months.*',1,'hand'),
 ('e-s-u/s1e04','*"June 9th, 1903"*',1,'label'),('e-s-u-one-offs/arianne','*Arianne Malloran, General of the Army',1,'label'),
 ('e-s-u/s1e03','WRITTEN BY DAEDALUS',1,'label'),('station-to-station/s1e05','-= An Essay on the Gestalt =-',2,'label'),
 ('e-s-u/s1e10','**Droid cattle',1,'label'),('e-s-u/s2e05','*"RESERVE PHYSICIAN',1,'hand'),
 ('the-southern-question/s1e01','*Something is out there. Not geological.*',1,'hand'),('the-southern-question/s1e01','*We are being watched.',1,'hand'),
 ('the-southern-question/s1e02','*Formation consistent with grid',1,'hand'),('the-southern-question/s1e02','*Tomorrow I am going to ask Hussain',1,'hand'),
 ('the-southern-question/s1e02','*Federal survey team departed',1,'document'),('the-southern-question/s1e06','*FEDERAL OPERATIONS IN THE SOUTHERN CORRIDOR',1,'label'),
 ('station-to-station/s1e04','*<< Kestrel to Puffin',1,'radio'),('war-room/operation-war-pig','<< Waldreich to Warthog',2,'radio'),('war-room/operation-war-pig','<< All units, forget about Slytlia',1,'radio'),
 ('majesty/s1e02','*Director.*',1,'label'),('george-elwood/s1e02','**MERRY CHRISTMAS FROM SGT. GRAVER**',1,'label'),('nichirin/s4e06','`Report Shiratsuki',1,'document')]
def files(prefix):
    d,b=prefix.split('/'); r=[f for f in sorted(os.listdir(ROOT+d)) if f.startswith(b)]; assert len(r)==1,(prefix,r); return d+'/'+r[0][:-3]
def clean(p,kind):
    p=p.strip()
    for a in ('**','*','`'):
        if p.startswith(a) and p.endswith(a) and len(p)>2*len(a): p=p[len(a):-len(a)].strip()
    if kind=='radio': p='\n'.join(re.sub(r'^<<\s*|\s*>>$','',l.strip()) for l in re.split(r'\n|(?<=>>)(?=<<)',p))
    if kind in('label','hand') and re.match(r'^["“][^"“”]*["”]$',p): p=p[1:-1]
    if kind=='label': p=re.sub(r'^-=\s*|\s*=-$','',p)
    return p
out=[]
for pre,kinds in FENCE.items():
    id=files(pre); s=open(ROOT+id+'.md',encoding='utf-8').read(); n=0
    for m in re.finditer(r'^```\n(.*?)^```[ \t]*$',s,re.S|re.M):
        k=next((v for a,v in kinds.items() if a and m.group(1).startswith(a)),kinds['']); n+=1
        e={'find':m.group(0),'replace':'```'+k+'\n'+m.group(1)+'```','in':[id],'why':'a '+k+', marked as one'}
        if e not in out: out.append(e)
    assert n,pre
for pre,k in QUOTE.items():
    id=files(pre); s=open(ROOT+id+'.md',encoding='utf-8').read(); n=0
    for m in re.finditer(r'(?:^>.*\n)+',s,re.M):
        body='\n'.join(re.sub(r'^> ?','',l) for l in m.group(0).rstrip('\n').split('\n')); n+=1
        out.append({'find':m.group(0).rstrip('\n'),'replace':'```'+k+'\n'+body+'\n```','in':[id],'why':'a '+k+', marked as one'})
    assert n,pre
for pre,start,cnt,k in PARA:
    id=files(pre); s=open(ROOT+id+'.md',encoding='utf-8').read()
    assert s.count('\n'+start)==1,(pre,start,s.count('\n'+start)); a0=s.index('\n'+start)+1; z=a0; got=[]
    for _ in range(cnt):
        while s[z]=='\n': z+=1
        e=s.find('\n',z); e=len(s) if e<0 else e; got.append(s[z:e]); z=e
    find=s[a0:z]; assert s.count(find)==1,(pre,start)
    out.append({'find':find,'replace':'```'+k+'\n'+('\n' if k=='label' else '\n\n').join(clean(p,k) for p in got)+'\n```','in':[id],'why':'a '+k+', marked as one'})
out.append({'find':'```\nInspection is a selective blockade.\n```','replace':'Inspection is a selective blockade.','in':['meetings/the-danube-conference'],'why':'a spoken line typed as code, which swallowed the rest of the meeting'})
out.append({'find':'\n``\n```','replace':'\n\n```','in':['nichirin/s4e08-zei'],'why':'stray marks'})
if '--show' in sys.argv:
    for e in out: print(e['in'][0],'\n   ',repr(e['replace'][:110]))
    print(len(out)); sys.exit()
p='import/corrections.json'; d=json.load(open(p,encoding='utf-8')); d['corrections']+=out
s=json.dumps(d,ensure_ascii=False,indent=1)+'\n'; open(p+'.tmp','w',encoding='utf-8').write(s); json.load(open(p+'.tmp',encoding='utf-8')); os.replace(p+'.tmp',p); print('added',len(out))
