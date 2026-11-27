"""Stage progress is measured within a stage, never an invented overall estimate."""
import math


def fraction(done, total):
    if not isinstance(total, (int, float)) or not math.isfinite(total) or total <= 0:
        return None
    if not isinstance(done, (int, float)) or not math.isfinite(done):
        return None
    return min(.99, max(0, done / total))


def report(emit, stage, message, progress=None, **metrics):
    if hasattr(emit, 'stage'):
        emit.stage(stage, message, progress, **metrics)
    else:
        emit(progress, message)  # Existing CLI integrations remain compatible.


class Reporter:
    def __init__(self, send, task_id=None):
        self.send, self.task_id = send, task_id

    def __call__(self, progress, message):
        self.stage('processing', message, progress)

    def stage(self, stage, message, progress=None, **metrics):
        if progress is not None:
            progress = fraction(progress, 1)
        self.send('progress', taskId=self.task_id, stage=stage, message=message,
                  progress=progress, **metrics)


def error_info(action, error):
    if type(error).__name__ == 'ExportCancelled':
        return dict(code='cancelled', summary='Dışa aktarma iptal edildi.', detail='Geçici çıktı temizlendi.')
    summaries = {'download': 'Model indirilemedi veya doğrulanamadı. İnternet bağlantısını ve disk alanını kontrol edin.',
                 'export': 'Çıktı kaydedilemedi. Hedef klasörü ve dosya erişimini kontrol edin.',
                 'import': 'Video açılamadı veya önizlemesi hazırlanamadı.',
                 'transcribe': 'Türkçe altyazı oluşturulamadı. Ses ve yerel model durumunu kontrol edin.',
                 'align': 'Metin konuşmayla eşleştirilemedi. Metin ve yerel model durumunu kontrol edin.',
                 'read_text': 'Metin dosyası okunamadı.'}
    summary = str(error) if isinstance(error, ValueError) else summaries.get(action, 'İşlem tamamlanamadı.')
    return dict(code=type(error).__name__, summary=summary[:500], detail=str(error)[:8000])
