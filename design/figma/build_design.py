"""Build native Sketch layers and a matching preview from Yomu's theme.

Requires Pillow and the official @sketch-hq/sketch-file-format npm schema.
Usage: python3 design/figma/build_design.py [schema-directory]
"""
import copy
import json
import math
from pathlib import Path
import re
import sys
import uuid
import zipfile
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent
SCHEMA_DIR = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/yomu-design-tools/node_modules/@sketch-hq/sketch-file-format/dist')
SCHEMA = json.loads((SCHEMA_DIR / 'file-format.schema.json').read_text())
DEFS = SCHEMA['definitions']
W, H = 412, 892
FONT_FILES = {
    500: ROOT / 'assets/fonts/DMSans_500Medium.ttf',
    600: ROOT / 'assets/fonts/DMSans_600SemiBold.ttf',
    700: ROOT / 'assets/fonts/DMSans_700Bold.ttf',
    'jp': ROOT / 'node_modules/@expo-google-fonts/noto-serif-jp/700Bold/NotoSerifJP_700Bold.ttf',
}
FONT_NAMES = {500: 'DMSans-Medium', 600: 'DMSans-SemiBold', 700: 'DMSans-Bold', 'jp': 'NotoSerifJP-Bold'}
THEMES = {}
source = (ROOT / 'src/theme/theme.ts').read_text()
for mode in ['light', 'dark']:
    body = re.search(r'export const ' + mode + r'Colors = \{(.*?)\};', source, re.S)[1]
    THEMES[mode] = dict(re.findall(r"(\w+): '(#[A-Fa-f0-9]+)'", body))

def uid(): return str(uuid.uuid4()).upper()

def default(s):
    if '$ref' in s:
        name = s['$ref'].split('/')[-1]
        if name == 'Uuid': return uid()
        if name == 'PointString': return '{0, 0}'
        if name == 'PointListString': return '{{0, 0}, {0, 0}}'
        return default(DEFS[name])
    if 'const' in s: return s['const']
    if 'enum' in s: return s['enum'][0]
    if 'oneOf' in s: return default(s['oneOf'][0])
    kind = s.get('type')
    if kind == 'object': return {k: default(s['properties'][k]) for k in s.get('required', [])}
    if kind == 'array': return [default(s['items']) for _ in range(s.get('minItems', 0))]
    if kind == 'boolean': return False
    if kind in ['number', 'integer']: return s.get('minimum', 0)
    return ''

def obj(kind, **values):
    result = default(DEFS[kind]); result.update(values); return result

def color(h, alpha=1):
    return obj('Color', red=int(h[1:3],16)/255, green=int(h[3:5],16)/255, blue=int(h[5:7],16)/255, alpha=alpha)

def context(): return obj('GraphicsContextSettings', opacity=1, blendMode=0)

def style(fill=None, stroke=None, thickness=1):
    s = obj('Style', miterLimit=10, windingRule=1, fills=[], borders=[], shadows=[], contextSettings=context())
    s['colorControls'].update(contrast=1, saturation=1)
    if fill:
        s['fills'] = [obj('Fill', isEnabled=True, color=color(fill), fillType=0, patternTileScale=1, contextSettings=context())]
    if stroke:
        s['borders'] = [obj('Border', isEnabled=True, color=color(stroke), fillType=0, thickness=thickness, position=0, contextSettings=context())]
    return s

def layer(kind, name, x, y, w, h, **values):
    return obj(kind, name=name, isVisible=True, booleanOperation=-1, resizingConstraint=63,
               frame=obj('Rect', x=x, y=y, width=w, height=h), **values)

class Board:
    def __init__(self, name, mode='light', w=W, h=H):
        self.name, self.mode, self.w, self.h = name, mode, w, h
        self.c = THEMES[mode]; self.layers = []
        self.img = Image.new('RGB', (w*2,h*2), self.c['background']); self.draw = ImageDraw.Draw(self.img)
        self.rect(0,0,w,h,self.c['background'],name='Background')

    def rect(self,x,y,w,h,fill=None,r=0,stroke=None,sw=1,name='Surface'):
        n=layer('Rectangle',name,x,y,w,h,style=style(fill,stroke,sw),isClosed=True,fixedRadius=r,
                hasConvertedToNewRoundCorners=True,pointRadiusBehaviour=1)
        n['points']=[obj('CurvePoint',point='{%s, %s}'%(a,b),curveFrom='{%s, %s}'%(a,b),curveTo='{%s, %s}'%(a,b),cornerRadius=r,curveMode=1) for a,b in [(0,0),(1,0),(1,1),(0,1)]]
        self.layers.append(n)
        self.draw.rounded_rectangle((x*2,y*2,(x+w)*2,(y+h)*2),radius=r*2,fill=fill,outline=stroke,width=max(1,round(sw*2)))

    def text(self,text,x,y,w,size=15,weight=500,fill=None,lh=None,align='left',name=None):
        fill=fill or self.c['ink']; lh=lh or round(size*1.4)
        font=ImageFont.truetype(str(FONT_FILES[weight]),size*2)
        lines=[]
        for para in text.split('\n'):
            line=''
            for word in para.split(' '):
                trial=(line+' '+word).strip()
                if self.draw.textlength(trial,font=font)>w*2 and line:
                    lines.append(line);line=word
                else: line=trial
            lines.append(line)
        content='\n'.join(lines); height=lh*len(lines)
        attrs={'MSAttributedStringFontAttribute': obj('FontDescriptor',attributes={'name':FONT_NAMES[weight],'size':size}),
               'MSAttributedStringColorAttribute':color(fill),
               'paragraphStyle':obj('ParagraphStyle',alignment={'left':0,'center':2,'right':1}[align],minimumLineHeight=lh,maximumLineHeight=lh)}
        s=style();s['textStyle']=obj('TextStyle',encodedAttributes=attrs,verticalAlignment=0)
        self.layers.append(layer('Text',name or text.replace('\n',' ')[:80],x,y,w,height,style=s,textBehaviour=1,lineSpacingBehaviour=2,
            glyphBounds='{{0, 0}, {%s, %s}}'%(w,height),
            attributedString=obj('AttributedString',string=content,attributes=[obj('StringAttribute',location=0,length=len(content.encode('utf-16-le'))//2,attributes=attrs)])))
        for i,line in enumerate(lines):
            tw=self.draw.textlength(line,font=font)/2
            dx=0 if align=='left' else (w-tw)/2 if align=='center' else w-tw
            self.draw.text(((x+dx)*2,(y+i*lh+2)*2),line,font=font,fill=fill,anchor='lt')
        return height

    def path(self,points,fill=None,stroke=None,sw=1.7,closed=False,name='Icon'):
        xs,ys=zip(*points);x,y=min(xs),min(ys);w,h=max(max(xs)-x,.01),max(max(ys)-y,.01)
        n=layer('ShapePath',name,x,y,w,h,style=style(fill,stroke,sw),isClosed=closed)
        n['points']=[]
        for a,b in points:
            p='{%s, %s}'%((a-x)/w,(b-y)/h)
            n['points'].append(obj('CurvePoint',point=p,curveFrom=p,curveTo=p,curveMode=1))
        self.layers.append(n)
        p=[(a*2,b*2) for a,b in points]
        if closed and fill:self.draw.polygon(p,fill=fill)
        if stroke:self.draw.line(p+([p[0]] if closed else []),fill=stroke,width=max(1,round(sw*2)))

    def icon(self,kind,x,y,size=22,ink=None):
        ink=ink or self.c['ink'];scale=size/24
        def p(points,closed=False):self.path([(x+a*scale,y+b*scale) for a,b in points],stroke=ink,closed=closed,name=kind+' icon')
        if kind=='search':
            p([(10+6*math.cos(t*math.pi/12),10+6*math.sin(t*math.pi/12)) for t in range(25)],True);p([(15,15),(21,21)])
        elif kind in ['book','library']:
            p([(3,4),(9,4),(12,6),(15,4),(21,4),(21,20),(15,20),(12,22),(9,20),(3,20)],True);p([(12,6),(12,21)])
        elif kind=='back':p([(14,5),(7,12),(14,19)]);p([(7,12),(21,12)])
        elif kind=='plus':p([(12,4),(12,20)]);p([(4,12),(20,12)])
        elif kind=='close':p([(6,6),(18,18)]);p([(18,6),(6,18)])
        elif kind=='check':p([(4,12),(10,18),(21,6)])
        elif kind=='bookmark':p([(6,3),(18,3),(18,22),(12,17),(6,22)],True)
        elif kind=='download':p([(12,3),(12,16),(7,11)]);p([(12,16),(17,11)]);p([(4,18),(4,22),(20,22),(20,18)])
        elif kind=='chevron':p([(8,5),(15,12),(8,19)])
        elif kind=='options':
            for a,b in [(5,9),(12,16),(19,7)]:p([(3,a),(21,a)]);self.rect(x+b*scale,y+(a-2)*scale,3*scale,4*scale,ink,r=1)
        else:
            for yy in [6,12,18]:p([(4,yy),(20,yy)])

    def button(self,label,x,y,w,kind='filled',icon=None):
        c=self.c;bg=c['ink'] if kind=='filled' else c['mossSoft'] if kind=='soft' else None
        ink=c['background'] if kind=='filled' else c['ink']
        if bg:self.rect(x,y,w,44,bg,22,name=label+' / button')
        if icon:self.icon(icon,x+14,y+13,17,ink)
        self.text(label,x+(34 if icon else 8),y+12,w-(42 if icon else 16),13,600,ink,18,'center')

    def cover(self,x,y,w):
        c=self.c;h=round(w*1.52)
        self.rect(x,y,w,h,c['surface'],4,c['line'],.5,'Cover / placeholder')
        self.rect(x+w*.14,y+h*.06,w*.72,h*.88,None,0,c['line'],1,'Cover / inset')
        sz=max(24,w*.23);self.icon('book',x+(w-sz)/2,y+(h-sz)/2,sz,c['moss'])

    def chrome(self,title='読む',tab=None,back=False):
        c=self.c;self.text('9:41',22,9,80,12,600)
        self.rect(350,14,6,8,c['ink'],1);self.rect(360,11,6,11,c['ink'],1);self.rect(375,11,20,10,None,2,c['ink']);self.rect(377,13,14,6,c['ink'],1)
        if back:
            self.rect(20,44,43,43,c['elevated'],22);self.icon('back',30,54)
            if title:self.text(title,80,57,252,12,600,c['secondaryInk'],17,'center')
            self.rect(349,44,43,43,c['elevated'],22);self.icon('options',360,55,20)
        else:
            self.text(title,20,45,290,24 if title=='読む' else 19,'jp' if title=='読む' else 700,lh=32)
            self.icon('options',366,51,21)
        if tab is not None:
            self.rect(0,796,W,72,c['elevated'],name='Bottom navigation');self.rect(0,796,W,.5,c['line'])
            for i,(label,ico) in enumerate([('Library','library'),('Search','search'),('Downloads','download')]):
                x=i*W/3;ink=c['moss'] if i==tab else c['faintInk'];self.icon(ico,x+W/6-12,807,24,ink);self.text(label,x,838,W/3,10,600,ink,14,'center')
        self.rect(148,self.h-12,116,4,c['ink'],2,name='System gesture bar')

    def searchbar(self,label):
        c=self.c;self.rect(20,100,372,52,c['elevated'],16,c['line'],.5,'Search field');self.icon('search',36,117,19,c['moss']);self.text(label,65,115,308,15,500,c['faintInk'])

    def segments(self,labels,y,active=0,w=372):
        c=self.c;self.rect(20,y,w,48,c['surface'],15,name='Segmented control')
        cell=(w-8)/len(labels)
        for i,label in enumerate(labels):
            x=24+i*cell
            if i==active:self.rect(x,y+4,cell,40,c['elevated'],12,name=label+' / selected')
            self.text(label,x,y+15,cell,13,600,c['ink'] if i==active else c['secondaryInk'],18,'center')

    def chips(self,labels,y):
        x=20;c=self.c
        for i,label in enumerate(labels):
            width=len(label)*7+30;self.rect(x,y,width,34,c['mossSoft'] if i==0 else None,17,c['moss'] if i==0 else c['line']);self.text(label,x,y+8,width,12,600,c['moss'] if i==0 else c['secondaryInk'],17,'center');x+=width+8

    def issue(self,title,y,sub='Unread',number=None,download=False):
        c=self.c;self.rect(20,y,372,104,c['elevated'],16,c['line'],.5,title+' / row')
        dx=0
        if number is not None:self.rect(30,y+36,27,27,c['mossSoft'],14);self.text(str(number),30,y+41,27,12,600,c['moss'],17,'center');dx=36
        self.cover(30+dx,y+11,54);self.text(title,96+dx,y+23,220-dx,13,600,lh=18);self.text(sub,96+dx,y+50,225-dx,12,600,c['secondaryInk'])
        self.icon('download' if download else 'chevron',360,y+41,18,c['faintInk'])

    def card(self,title,x,y,sub,continue_=False):
        self.cover(x,y,179);self.text(title,x,y+282,179,13,600,lh=18);self.text(sub,x,y+307,179,12,600,self.c['secondaryInk'])
        if continue_:self.text('•  Continue',x,y+330,179,12,600,self.c['persimmon'])

    def native(self,x=0,y=0):
        return layer('Artboard',self.name,x,y,self.w,self.h,layers=self.layers,backgroundColor=color(self.c['background']),hasBackgroundColor=True,includeBackgroundColorInExport=True)

def library(mode,view='Series',empty=False):
    b=Board('Library / '+('Empty' if empty else view),mode);c=b.c;b.chrome(tab=0);b.searchbar('Search your library')
    b.text('Your quiet\nshelves.',20,174,290,31,700,lh=42);b.text('A home for the stories you keep.' if empty else '12 comics, kept on this device.',20,266,320,15,500,c['secondaryInk'])
    b.rect(344,195,48,48,c['ink'],24);b.icon('plus',357,208,22,c['background'])
    b.segments(['Series','Lists','Ungrouped'],310,active=['Series','Lists','Ungrouped'].index(view));b.chips(['All','Reading','Unread','Finished'],376)
    if empty:
        b.rect(176,481,60,60,c['mossSoft'],30);b.icon('book',192,497,28,c['moss']);b.text('No series yet',30,562,352,20,700,align='center');b.text('Import a comic, then confirm Yomu’s series suggestion.',46,600,320,15,500,c['secondaryInk'],23,'center');b.button('Import comic',128,670,156,icon='plus')
    elif view=='Series':
        b.card('Saga',20,434,'6 owned · 2012',True);b.card('Monstress',213,434,'4 owned · 2015')
    elif view=='Lists':
        b.card('Weekend reading',20,434,'5 in reading order');b.card('A new beginning',213,434,'3 in reading order')
    else:
        for i,title in enumerate(['Saga #7','Monstress #5']):
            yy=434+i*154;b.issue(title,yy,'Suggested: '+title.split(' #')[0]);b.text('Confirm suggestion',96,yy+79,240,12,600,c['moss'])
    return b

def search(mode):
    b=Board('Search / Browse',mode);c=b.c;b.chrome('Search',1);b.searchbar('Batman, Spider-Man, Saga…');b.text('FIND A STORY',20,174,372,12,600,c['persimmon']);b.text('Search by series.',20,200,372,34,700,lh=42);b.text('Related issues are collected into runs when the source provides a reliable match.',20,253,372,15,500,c['secondaryInk'],23);b.chips(['All','Marvel','DC','Image'],325);b.text('New arrivals',20,389,270,21,700);b.text('12 shown',304,397,88,12,600,c['secondaryInk'],align='right');b.card('Saga #7',20,438,'Image · 2012');b.card('Monstress #5',213,438,'Image · 2015');return b

def downloads(mode):
    b=Board('Downloads / Transfer states',mode);c=b.c;b.chrome('Downloads',2);b.text('Downloads',20,121,372,31,700);b.text('Transfers continue through Android, even when Yomu is closed.',20,172,372,15,500,c['secondaryInk'],23)
    b.rect(20,247,372,74,c['mossSoft'],18);b.icon('download',38,273,22,c['moss']);b.text('Wi-Fi only',85,262,230,13,600);b.text('Apply to new downloads',85,285,230,12,600,c['secondaryInk']);b.rect(330,269,46,26,c['moss'],13);b.rect(351,272,20,20,c['elevated'],10)
    for i,(title,sub) in enumerate([('Saga #7','64% · 24.8 MB'),('Monstress #5','Waiting for Android'),('Saga #6','Added to library'),('Monstress #4','Connection interrupted')]):
        yy=346+i*115;b.issue(title,yy,sub,download=i<2)
        if i<2:b.rect(96,yy+82,240,3,c['surface'],2);b.rect(96,yy+82,154 if i==0 else 8,3,c['moss'],2)
    return b

def settings(mode):
    b=Board('Settings',mode);c=b.c;b.chrome('SETTINGS',back=True);b.text('A softer reading\nroom.',20,117,372,31,700,lh=42);b.text('Make Yomu comfortable for your eyes and your connection.',20,213,372,15,500,c['secondaryInk'],23);b.text('APPEARANCE',20,291,372,12,600,c['persimmon'])
    for i,label in enumerate(['System','Light','Dark']):
        x=20+i*127;active=label.lower()==mode;b.rect(x,325,118,88,c['mossSoft'] if active else c['elevated'],16,c['moss'] if active else c['line']);b.icon('check' if active else 'options',x+48,340,22,c['moss']);b.text(label,x,375,118,13,600,align='center')
    b.text('DOWNLOADS',20,449,372,12,600,c['persimmon']);b.rect(20,482,372,1,c['line']);b.text('Wi-Fi only',20,499,310,13,600);b.text('Use mobile data only when this is off.',20,522,310,12,600,c['secondaryInk']);b.rect(339,502,46,26,c['moss'],13);b.rect(361,505,20,20,c['elevated'],10);b.rect(20,553,372,1,c['line']);b.text('STORAGE',20,585,372,12,600,c['persimmon']);b.rect(20,618,372,100,c['elevated'],16,c['line']);b.text('1.2 GB comics · 148 MB cache',36,633,340,13,600);b.text('Clearing pages keeps original archives and progress.',36,661,340,12,600,c['secondaryInk']);b.button('Clear page cache',20,733,372,'soft');b.text('Yomu · 読む',20,813,372,13,600);b.text('Version 0.1 · A private library on your device.',20,841,372,12,600,c['secondaryInk']);return b

def details(mode):
    b=Board('Comic details',mode,h=1240);c=b.c;b.chrome('COMIC DETAILS',back=True);b.cover(119,113,174);b.text('IMAGE · 2012',20,402,372,12,600,c['persimmon'],align='center');b.text('Saga #7',20,432,372,27,700,lh=35,align='center');b.text('English  •  CBZ',20,477,372,12,600,c['secondaryInk'],align='center');b.rect(20,521,372,76,c['mossSoft'],16);b.icon('library',36,547,22,c['moss']);b.text('More in Saga',77,536,290,13,600);b.text('12 known issues · Run started 2012',77,561,290,12,600,c['secondaryInk']);b.text('ABOUT THIS ISSUE',20,627,372,12,600,c['persimmon']);b.text('The next chapter in a story of family, distant worlds, and finding a place to call home.',20,661,372,15,500,c['secondaryInk'],23);b.text('Choose a copy',20,765,372,21,700);b.rect(20,811,372,127,c['elevated'],16,c['line']);b.icon('book',37,830,22,c['moss']);b.text('Direct download',77,827,285,13,600);b.text('CBZ · 38.7 MB',77,852,285,12,600,c['secondaryInk']);b.button('Read now',77,884,158,icon='book');b.button('↓',246,884,56,'soft');b.rect(20,956,372,78,c['elevated'],16,c['line']);b.text('Mirror download',37,972,335,13,600);b.text('Opens in browser',37,999,335,12,600,c['secondaryInk']);b.rect(20,1062,372,95,c['mossSoft'],16);b.text('Already have the file?',36,1077,260,13,600);b.text('Import a CBZ or CBR and keep it associated with this issue.',36,1103,252,12,600,c['secondaryInk']);b.text('Import',322,1095,62,13,600);b.text('Catalog and file links are provided by GetComics.',20,1183,372,12,600,c['secondaryInk'],align='center');return b

def series(mode,source=False):
    b=Board('Source series' if source else 'Library series',mode,h=1030);c=b.c;b.chrome('SERIES' if source else '',back=True);cw=132 if source else 160;b.cover(20,112,cw);x=20+cw+20;tw=392-x;b.text('IMAGE · 2012' if source else 'SERIES',x,139,tw,12,600,c['persimmon']);b.text('Saga',x,172,tw,28,700);b.text('12 known issues ·\n6 owned' if source else 'Started 2012 ·\n6 items',x,221,tw,15,500,c['secondaryInk'],23);b.button('Bookmarked' if source else 'Continue reading',x,286 if source else 305,tw,'soft' if source else 'filled')
    if source:
        b.rect(20,352,372,103,c['mossSoft'],16);b.text('Yomu scans the run’s full date range, then keeps only issues carrying this exact publication-run identifier.',36,368,340,12,600,lh=20);b.text('Known issues',20,484,372,21,700);b.card('Saga #1',20,536,'Image · 2012');b.card('Saga #2',213,536,'Image · 2012');b.text('✓  Owned',20,876,179,12,600,c['moss']);b.text('✓  Owned',213,876,179,12,600,c['moss'])
    else:
        b.rect(20,386,372,80,c['mossSoft'],17);b.text('Series progress',35,402,272,13,600);b.text('2 of 6 finished',35,429,272,12,600,c['secondaryInk']);b.rect(326,401,50,50,None,25,c['moss'],3);b.text('33%',326,417,50,12,600,c['moss'],align='center');b.text('Choose series cover',20,493,372,12,600,c['moss']);b.text('SINGLE ISSUES',20,540,372,12,600,c['persimmon']);
        for i,sub in enumerate(['#1 · Finished','#2 · Finished','#3 · Page 12 of 32']):b.issue('Saga #'+str(i+1),579+i*117,sub)
        b.text('Press and hold an item to remove it from this series.',20,969,372,12,600,c['secondaryInk'],align='center')
    return b

def reading_list(mode):
    b=Board('Reading list / Ordered comics',mode);c=b.c;b.chrome('',back=True);b.text('READING LIST',20,118,372,12,600,c['persimmon']);b.text('Weekend reading',20,151,372,31,700);b.text('A few stories to slow down with.',20,204,372,15,500,c['secondaryInk']);b.text('5 comics · Hold and drag to reorder',20,239,372,12,600,c['secondaryInk']);b.button('Continue',20,280,145,icon='book');b.button('Add comics',174,280,164,'soft',icon='plus');b.text('READING ORDER',20,350,372,12,600,c['persimmon'])
    for i,(title,sub) in enumerate([('Saga #1','Finished'),('Saga #2','Page 12'),('Monstress #1','Unread'),('Saga #3','Unread')]):b.issue(title,387+i*113,sub,number=i+1)
    return b

def reader(mode):
    b=Board('Reader / Controls visible',mode);b.rect(0,0,W,H,'#101210',name='Reader background');b.rect(16,143,380,586,'#EEEEEA',name='Comic page / placeholder');b.text('COMIC PAGE',46,388,320,18,700,'#6D6E65',align='center');b.text('Artwork placeholder',46,423,320,12,600,'#929287',align='center');b.rect(0,0,W,98,'#0D0F0D');b.icon('close',24,46,22,'#ECE9E0');b.text('Saga #3',70,40,270,13,600,'#ECE9E0');b.text('Reading offline',70,64,270,12,600,'#A7AAA2');b.icon('options',369,48,21,'#ECE9E0');b.rect(0,810,W,82,'#0D0F0D');b.text('12',20,839,24,13,600,'#ECE9E0');b.text('/ 32',46,841,38,12,600,'#A7AAA2');b.rect(96,849,226,3,'#41453F',2);b.rect(96,849,85,3,'#AFC2AA',2);b.text('Jump',345,839,52,12,600,'#D7D8D1');return b

def foundations(mode):
    b=Board('Foundations / '+mode.title(),mode,w=960,h=892);c=b.c;b.text('Yomu · 読む',40,35,850,34,700);b.text('Design foundations · '+mode.title(),40,99,850,15,500,c['secondaryInk']);
    for i,(name,value) in enumerate(c.items()):
        x=40+(i%5)*182;y=155+(i//5)*116;b.rect(x,y,156,56,value,8,c['line']);b.text(name,x,y+65,156,12,600);b.text(value,x,y+86,156,12,500,c['secondaryInk'])
    b.text('Typography',40,530,420,24,700);b.text('Your quiet shelves.',40,578,650,34,700,lh=42);b.text('DM Sans · Medium 500 / SemiBold 600 / Bold 700',40,636,820,15,500,c['secondaryInk']);b.text('読む',754,564,160,36,'jp');b.text('Noto Serif JP · Bold',714,638,206,12,600,c['secondaryInk']);b.button('Filled button',40,704,170);b.button('Soft button',228,704,170,'soft');b.button('Ghost button',416,704,170,'ghost');b.text('20 px screen padding · 44 px minimum button height · 4 px cover radius',40,787,860,13,600,c['secondaryInk']);b.text('Source: src/theme/theme.ts and src/components · Sample content, native editable layers',40,822,860,12,500,c['secondaryInk']);return b

pages=[];all_boards=[]
for mode in ['light','dark']:
    boards=[library(mode),search(mode),downloads(mode),details(mode),series(mode),series(mode,True),reading_list(mode),settings(mode),reader(mode),library(mode,'Lists'),library(mode,'Ungrouped'),library(mode,empty=True)]
    page=layer('Page',mode.title()+' / Screens',0,0,0,0,layers=[b.native((i%4)*492,(i//4)*1370) for i,b in enumerate(boards)])
    pages.append(page);all_boards.extend(boards)
boards=[foundations('light'),foundations('dark')]
pages.append(layer('Page','Foundations',0,0,0,0,layers=[b.native(i*1040,0) for i,b in enumerate(boards)]));all_boards.extend(boards)
doc_schema=json.loads((SCHEMA_DIR/'document.schema.json').read_text())
document=default(doc_schema);document.update(currentPageIndex=0,colorSpace=1,pages=[{'_class':'MSJSONFileReference','_ref_class':'MSImmutablePage','_ref':'pages/'+p['do_objectID']} for p in pages])
meta=obj('Meta',version=121,appVersion='97',build=0,commit='yomu-design-export',autosaved=0)
meta['created'].update({k:meta[k] for k in ['version','compatibilityVersion','appVersion','build','commit','app','variant']})
meta['pagesAndArtboards']={p['do_objectID']:{'name':p['name'],'artboards':{a['do_objectID']:{'name':a['name']} for a in p['layers']}} for p in pages}
user={'document':{'pageListHeight':180,'pageListCollapsed':0}}
for p in pages:user[p['do_objectID']]={'scrollOrigin':'{0, 0}','zoomValue':.5}
bundle={'document.json':document,'meta.json':meta,'user.json':user}
bundle.update({'pages/'+p['do_objectID']+'.json':p for p in pages})
with zipfile.ZipFile(OUT/'Yomu-design.sketch','w',zipfile.ZIP_DEFLATED) as z:
    for name,data in bundle.items():z.writestr(name,json.dumps(data,ensure_ascii=False))

# Contact sheet previews are rendered from the same layer builder, with real local fonts.
for mode,offset in [('light',0),('dark',12)]:
    sheet=Image.new('RGB',(4*452+40,3*1370+150),'#E2E3DD' if mode=='light' else '#121510');d=ImageDraw.Draw(sheet)
    d.text((30,24),'Yomu / '+mode.title()+' / 12 screen states',font=ImageFont.truetype(str(FONT_FILES[700]),30),fill='#272925' if mode=='light' else '#E6E1D5')
    for i,b in enumerate(all_boards[offset:offset+12]):
        x=30+(i%4)*452;y=110+(i//4)*1370
        d.text((x,y-30),b.name,font=ImageFont.truetype(str(FONT_FILES[600]),16),fill='#526755' if mode=='light' else '#9EB39A')
        sheet.paste(b.img.resize((b.w,b.h),Image.Resampling.LANCZOS),(x,y))
    sheet.save(OUT/('Yomu-'+mode+'-preview.png'))
    if mode=='light':
        import io
        buf=io.BytesIO();sheet.resize((924,2130)).save(buf,format='PNG')
        with zipfile.ZipFile(OUT/'Yomu-design.sketch','a',zipfile.ZIP_DEFLATED) as z:z.writestr('previews/preview.png',buf.getvalue())
with zipfile.ZipFile(OUT/'Yomu-Figma-import-kit.zip','w',zipfile.ZIP_DEFLATED) as z:
    for name in ['Yomu-design.sketch','Yomu-light-preview.png','Yomu-dark-preview.png','README.md']:
        z.write(OUT/name,name)
    for path in FONT_FILES.values():z.write(path,'fonts/'+path.name)
    z.write(ROOT/'assets/fonts/DM-Sans-LICENSE.txt','fonts/DM-Sans-LICENSE.txt')
    for path in (ROOT/'node_modules/@expo-google-fonts/noto-serif-jp').glob('*LICENSE*'):
        z.write(path,'fonts/Noto-Serif-JP-'+path.name)
print('Created Yomu-design.sketch: 3 pages, 26 artboards, '+str(sum(len(b.layers) for b in all_boards))+' native layers.')
