"""Sample only the specified process tree, using Windows APIs (no dependency)."""
import ctypes as c
from ctypes import wintypes as w
import json
from pathlib import Path
import sys
import time

class Entry(c.Structure):
    _fields_=[('size',w.DWORD),('usage',w.DWORD),('pid',w.DWORD),('heap',c.c_size_t),('module',w.DWORD),('threads',w.DWORD),('parent',w.DWORD),('priority',w.LONG),('flags',w.DWORD),('name',w.WCHAR*260)]
class Memory(c.Structure):
    _fields_=[('cb',w.DWORD),('faults',w.DWORD),('peak',c.c_size_t),('working',c.c_size_t),('peakPaged',c.c_size_t),('paged',c.c_size_t),('peakNonPaged',c.c_size_t),('nonPaged',c.c_size_t),('pagefile',c.c_size_t),('peakPagefile',c.c_size_t)]
k=c.WinDLL('kernel32',use_last_error=True);ps=c.WinDLL('psapi',use_last_error=True)
k.CreateToolhelp32Snapshot.restype=w.HANDLE;k.OpenProcess.restype=w.HANDLE
k.OpenProcess.argtypes=[w.DWORD,w.BOOL,w.DWORD];k.CloseHandle.argtypes=[w.HANDLE]
k.Process32FirstW.argtypes=[w.HANDLE,c.POINTER(Entry)];k.Process32NextW.argtypes=[w.HANDLE,c.POINTER(Entry)]
ps.GetProcessMemoryInfo.argtypes=[w.HANDLE,c.POINTER(Memory),w.DWORD]
k.GetProcessTimes.argtypes=[w.HANDLE,c.POINTER(w.FILETIME),c.POINTER(w.FILETIME),c.POINTER(w.FILETIME),c.POINTER(w.FILETIME)]

def sample(root):
    h=k.CreateToolhelp32Snapshot(2,0);e=Entry();e.size=c.sizeof(e);parents={}
    try:
        ok=k.Process32FirstW(h,c.byref(e))
        while ok:parents[e.pid]=e.parent;ok=k.Process32NextW(h,c.byref(e))
    finally:k.CloseHandle(h)
    ids={root}
    while True:
        expanded=ids|{pid for pid,parent in parents.items() if parent in ids}
        if expanded==ids:break
        ids=expanded
    total=0;cpu={}
    for pid in ids:
        h=k.OpenProcess(0x410,False,pid)
        if not h:continue
        try:
            memory=Memory();memory.cb=c.sizeof(memory)
            if ps.GetProcessMemoryInfo(h,c.byref(memory),memory.cb):total+=memory.working
            a,b,kernel,user=w.FILETIME(),w.FILETIME(),w.FILETIME(),w.FILETIME()
            if k.GetProcessTimes(h,c.byref(a),c.byref(b),c.byref(kernel),c.byref(user)):
                cpu[pid]=((kernel.dwHighDateTime<<32)+kernel.dwLowDateTime+(user.dwHighDateTime<<32)+user.dwLowDateTime)/1e7
        finally:k.CloseHandle(h)
    return total,cpu

if __name__=='__main__':
    root=int(sys.argv[1]);out=Path(sys.argv[2]);stop=Path(str(out)+'.stop');rows=[];start=time.perf_counter();initial={};latest={}
    while not stop.exists() and time.perf_counter()-start<120:
        memory,cpu=sample(root)
        for pid,value in cpu.items():
            if not rows:initial[pid]=value
            latest[pid]=value
        phase=Path(str(out)+'.phase')
        rows.append(dict(seconds=time.perf_counter()-start,workingSetBytes=memory,phase=phase.read_text() if phase.exists() else 'initial'));time.sleep(.1)
    elapsed=time.perf_counter()-start;cpuSeconds=sum(value-initial.get(pid,0) for pid,value in latest.items())
    out.write_text(json.dumps(dict(samples=rows,peakWorkingSetBytes=max((r['workingSetBytes'] for r in rows),default=0),cpuSeconds=cpuSeconds,elapsedSeconds=elapsed,cpuOneCorePercent=100*cpuSeconds/elapsed),indent=2))
