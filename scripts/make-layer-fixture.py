import struct,zlib
from pathlib import Path

def png():
 def chunk(t,d):return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d))
 raw=b''.join(b'\0'+b''.join(bytes([255,255,0,255]) if 40<=x<60 and 40<=y<60 else bytes([0,0,0,0]) for x in range(100)) for y in range(100))
 return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',100,100,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b'')
if __name__=='__main__':
 folder=Path('test-output/layer-preview');folder.mkdir(parents=True,exist_ok=True);(folder/'alpha.png').write_bytes(png())
