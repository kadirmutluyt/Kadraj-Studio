"""One request on stdin; JSON-lines progress/result/error on stdout."""
import json
from pathlib import Path
import sys
import traceback

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from engine.media import preview, export
from engine.transcribe import download, transcribe
from engine.subtitles import group_words


def send(kind, **data):
    print(json.dumps(dict(type=kind, **data), ensure_ascii=False), flush=True)


def main():
    request = json.loads(sys.stdin.readline())
    action = request['action']
    progress = lambda value, message: send('progress', progress=value, message=message)
    if action == 'import':
        result = preview(request['path'], Path(request['cache'])/'previews', progress)
    elif action == 'download':
        progress(0, 'Model indiriliyor; video dosyaları gönderilmez')
        result = download(request['model'], request['cache'])
    elif action == 'transcribe':
        result = transcribe(request['path'], request['model'], request['cache'], request.get('count', 3), progress)
    elif action == 'align':
        from engine.alignment import align
        from engine.diagnostics import record_alignment
        try:
            result = align(request['path'], request['text'], request['model'], request['cache'], request.get('count', 3), progress)
        except Exception as error:
            record_alignment(request, error=error)
            raise
        record_alignment(request, result=result)
    elif action == 'read_text':
        from engine.alignment import read_text
        result = read_text(request['path'])
    elif action == 'group':
        result = dict(cues=group_words(request['words'], request['count']))
    elif action == 'export':
        result = export(request['path'], request['output'], request['cues'], request['settings'], request['kind'], progress)
    else:
        raise ValueError('Bilinmeyen işlem')
    send('result', data=result)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stdin.reconfigure(encoding='utf-8')
    try:
        main()
    except Exception as error:
        traceback.print_exc(file=sys.stderr)
        send('error', message=str(error))
        sys.exit(1)
