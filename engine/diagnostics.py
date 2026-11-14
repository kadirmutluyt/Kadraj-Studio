"""Local, bounded alignment diagnostics; never store transcript or video content."""
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import sys


def record_alignment(request, result=None, error=None):
    text = request.get('text', '')
    entry = dict(time=datetime.now(timezone.utc).isoformat(), model=request.get('model'),
                 characters=len(text) if isinstance(text, str) else 0,
                 status='error' if error is not None else result['status'])
    if result is not None:
        entry.update(summary=result['summary'], coverage=result['coverage'],
                     issues=dict(Counter(i['code'] for i in result['issues'])),
                     invalidWordIndices=[w['index'] for w in result['alignedWords'] if w['start'] is None])
    if error is not None:
        entry.update(errorType=type(error).__name__, error=str(error)[:2000])
    try:
        folder = Path(request['cache'])/'diagnostics'
        folder.mkdir(parents=True, exist_ok=True)
        staged = folder/'last-alignment.tmp'
        staged.write_text(json.dumps(entry, ensure_ascii=False, indent=2), encoding='utf-8')
        staged.replace(folder/'last-alignment.json')
    except OSError as exc:
        print(f'Tanılama kaydı yazılamadı: {exc}', file=sys.stderr)
