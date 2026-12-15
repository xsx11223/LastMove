"""Compile the review engine to a standalone Wasm module with Zig 0.14.1."""
from pathlib import Path
import subprocess,sys
here=Path(__file__).resolve().parent
b=here.parent/'build/review'
b.mkdir(exist_ok=True,parents=True)
zig=str(Path(sys.argv[1]).resolve()) if len(sys.argv)>1 else 'zig'
subprocess.run([zig,'c++','-target','wasm32-wasi','-std=c++17','-fno-exceptions','-fno-rtti','-O3','-DNDEBUG','-fno-stack-protector','-c','wasm.cpp','-o',str(b/'module.o')],cwd=here,check=True)
subprocess.run([zig,'wasm-ld','--no-entry','--strip-all','--export-memory','--export=begin_review','--export=sample','--export=result','--export=breaks',str(b/'module.o'),'-o',str(b/'review.wasm')],cwd=here,check=True)
