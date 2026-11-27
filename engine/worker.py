"""One request on stdin; JSON-lines progress/result/error on stdout."""
import json
from pathlib import Path
import sys
import traceback

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from engine.media import preview, export
from engine.transcribe import download, transcribe
from engine.subtitles import group_words
from engine.progress import Reporter, error_info

ACTION = None


def send(kind, **data):
    print(json.dumps(dict(type=kind, **data), ensure_ascii=False), flush=True)


def main():
    global ACTION
    request = json.loads(sys.stdin.readline())
    action = request['action']
    ACTION = action
    progress = Reporter(send, request.get('taskId'))
    if action == 'catalog':
        from engine.catalog import catalog
        result = catalog(request['paths'])
    elif action == 'import':
        result = preview(request['path'], Path(request['cache'])/'previews', progress)
    elif action == 'fonts':
        from engine.fonts import families
        result = dict(fonts=families())
    elif action == 'download':
        result = download(request['model'], request['cache'], progress)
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
    elif action in ('load_effects', 'save_effects'):
        from engine.effects import preset_file
        result = preset_file(request['path'], request['effects'] if action == 'save_effects' else None)
    elif action == 'export':
        from engine.cancellation import configure
        configure(request.get('cancelPath'))
        if request.get('sequence') is not None:
            from engine.sequence_export import export_sequence
            result = export_sequence(request['sequence'], request['output'], request['cues'], request['settings'], progress, request.get('effects', []))
        else:
            result = export(request['path'], request['output'], request['cues'], request['settings'], request['kind'], progress, request.get('effects', []))
    else:
        raise ValueError('Bilinmeyen işlem')
    send('result', data=result)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stdin.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')
    try:
        main()
    except Exception as error:
        traceback.print_exc(file=sys.stderr)
        info = error_info(ACTION, error)
        send('error', message=info['summary'], error=info)
        sys.exit(1)
