"""Read Windows font families and metrics through GDI; no font upload/dependency."""
import ctypes as c
from ctypes import wintypes as w
from functools import lru_cache

class LOGFONT(c.Structure):
    _fields_=[('height',w.LONG),('width',w.LONG),('escapement',w.LONG),('orientation',w.LONG),('weight',w.LONG),('italic',w.BYTE),('underline',w.BYTE),('strike',w.BYTE),('charset',w.BYTE),('out',w.BYTE),('clip',w.BYTE),('quality',w.BYTE),('pitch',w.BYTE),('face',w.WCHAR*32)]
g=c.WinDLL('gdi32');g.CreateCompatibleDC.argtypes=[w.HDC];g.CreateCompatibleDC.restype=w.HDC
g.DeleteDC.argtypes=[w.HDC];g.CreateFontIndirectW.argtypes=[c.POINTER(LOGFONT)];g.CreateFontIndirectW.restype=w.HANDLE
g.SelectObject.argtypes=[w.HDC,w.HANDLE];g.SelectObject.restype=w.HANDLE;g.DeleteObject.argtypes=[w.HANDLE]
g.GetTextExtentPoint32W.argtypes=[w.HDC,w.LPCWSTR,c.c_int,c.POINTER(w.SIZE)]

@lru_cache(maxsize=1)
def families():
    dc=g.CreateCompatibleDC(None);font=LOGFONT();font.charset=1;names=set()
    callback=c.WINFUNCTYPE(c.c_int,c.POINTER(LOGFONT),c.c_void_p,w.DWORD,w.LPARAM)
    def collect(log,metric,kind,data):
        name=log.contents.face
        if name and not name.startswith('@'):names.add(name)
        return 1
    cb=callback(collect);g.EnumFontFamiliesExW.argtypes=[w.HDC,c.POINTER(LOGFONT),callback,w.LPARAM,w.DWORD]
    try:g.EnumFontFamiliesExW(dc,c.byref(font),cb,0,0)
    finally:g.DeleteDC(dc)
    return sorted(names,key=str.casefold)

def measure(style):
    dc=g.CreateCompatibleDC(None);f=LOGFONT();f.height=-round(style['fontSize']);f.weight=700 if style['bold'] else 400;f.italic=style['italic'];f.charset=1;f.face=style['fontFamily'][:31]
    font=g.CreateFontIndirectW(c.byref(f));previous=g.SelectObject(dc,font)
    def width(text):
        size=w.SIZE()
        if not g.GetTextExtentPoint32W(dc,text,len(text.encode('utf-16-le'))//2,c.byref(size)):raise RuntimeError('Font ölçülemedi')
        return size.cx+max(0,len(text)-1)*style['letterSpacing']
    def close():g.SelectObject(dc,previous);g.DeleteObject(font);g.DeleteDC(dc)
    return width,close
