"""Generate a tiny repository-native RGBA icon without imaging dependencies."""
from pathlib import Path
import struct
import zlib

def chunk(kind,data):
    return struct.pack('!I',len(data))+kind+data+struct.pack('!I',zlib.crc32(kind+data))

size=32
pixels=bytearray()
for y in range(size):
    pixels.append(0)
    for x in range(size):
        mark=(7<=x<=10 and 6<=y<=25) or (10<=x<=24 and abs(x-10-abs(y-16))<3)
        pixels.extend((255,215,0,255) if mark else (24,25,30,255))
png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!2I5B',size,size,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(pixels))+chunk(b'IEND',b'')
path=Path(__file__).resolve().parent.parent/'src-tauri/icons/icon.png'
path.parent.mkdir(exist_ok=True)
path.write_bytes(png)
path.with_suffix('.ico').write_bytes(struct.pack('<3H',0,1,1)+struct.pack('<4B2H2I',size,size,0,0,1,32,len(png),22)+png)
