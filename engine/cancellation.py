"""Cooperative export cancellation; FFmpeg is reaped before temp directory cleanup."""
from pathlib import Path
from threading import Event, Thread

_path = None


class ExportCancelled(Exception):
    pass


def configure(path):
    global _path
    _path = Path(path) if path else None


def check():
    if _path and _path.exists():
        raise ExportCancelled()


def watch(process):
    stop = Event()
    def run():
        while not stop.wait(.1):
            if _path and _path.exists():
                if process.poll() is None:
                    try:
                        process.kill()
                    except ProcessLookupError:
                        pass
                return
    thread = Thread(target=run, daemon=True)
    thread.start()
    return stop, thread
