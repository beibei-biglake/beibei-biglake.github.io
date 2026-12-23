"""Build both GLBs in Blender. --out selects the directory for test exports."""
import sys, argparse
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
sys.dont_write_bytecode=True
from tailor import Suit,MODELS
from crowd import Crowd,boards,poles
from guests import Guest,boards as guest_boards,headwear
from bindings import bindings
from outerwear import jacket,trousers,sleeves
from equipment import boots,helmet,pack,deck

args=argparse.ArgumentParser()
args.add_argument('--out',type=Path,default=MODELS)
args.add_argument('--ao',type=int,default=48)
level=args.add_mutually_exclusive_group()
level.add_argument('--crowd',action='store_true')
level.add_argument('--guest',action='store_true')
args.add_argument('--only',choices=['ski','board'])
p=args.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
p.out.mkdir(parents=True,exist_ok=True)
for ski in (False,True):
    if p.only and ski!=(p.only=='ski'):continue
    kit=(Crowd if p.crowd else Guest if p.guest else Suit)(ski)
    pieces=[deck,boots,bindings,trousers,jacket,sleeves,helmet,pack]
    if p.guest:pieces=[guest_boards,*pieces[1:],poles,headwear]
    if p.crowd:pieces=[boards,boots,None,*pieces[3:],poles]
    for number,make in enumerate(pieces,1):
        if not make:continue
        kit.part=number
        before=len(kit.pos)
        make(kit)
        print(make.__name__,len(kit.pos)-before,'vertices',flush=True)
    kit.export(p.out/(kit.name+'.glb'),p.ao)
