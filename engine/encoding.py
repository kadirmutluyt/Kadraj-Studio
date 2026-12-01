"""Final MP4 encoding only. Filters, lossless batches and preview stay unchanged."""
from engine.cancellation import check
from engine.progress import report

NVENC = ['-c:v', 'h264_nvenc', '-preset', 'p6', '-tune', 'hq',
         '-rc', 'vbr', '-cq', '19', '-b:v', '0']


def encoder(settings):
    value = (settings or {}).get('encoder', 'cpu')
    if value not in ('cpu', 'nvenc'):
        raise ValueError('Geçersiz video kodlayıcı seçimi')
    return value


def render_mp4(args, duration, emit, settings, run, *, cwd):
    """Retry only a GPU encoder failure, in the same owned staging transaction.

    CRF and CQ are different quality scales. CPU is the unchanged default.
    Cancellation, invalid filters and filesystem errors must not trigger a retry.
    The caller verifies and atomically publishes the completed file.
    """
    selected = encoder(settings)
    check()
    if selected == 'cpu':
        run(args, duration, emit, cwd=cwd)
        return dict(encoder='libx264', encoderFallback=False)
    accelerated = list(args)
    for flag in ('-c:v', '-threads:v', '-preset', '-crf'):
        index = accelerated.index(flag)
        del accelerated[index:index+2]
    accelerated[-1:-1] = NVENC
    try:
        run(accelerated, duration, emit, cwd=cwd)
        return dict(encoder='h264_nvenc', encoderFallback=False)
    except RuntimeError as error:
        check()
        # FFmpeg prefixes NVENC initialization/encode errors with h264_nvenc.
        # Do not waste a second full render on unrelated filter/disk errors.
        detail = str(error).lower()
        if not any(token in detail for token in ('[h264_nvenc', "unknown encoder 'h264_nvenc'", 'cannot load nvcuda', 'cannot load libcuda')):
            raise
        report(emit, 'retrying', 'NVIDIA kodlayıcı kullanılamadı; CPU ile yeniden işleniyor.', None)
        run(args, duration, emit, cwd=cwd)
        return dict(encoder='libx264', encoderFallback=True)
