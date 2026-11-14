$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$output = Join-Path $project 'test-output'
New-Item -ItemType Directory -Force $output | Out-Null
Add-Type -AssemblyName System.Speech
$speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $speaker.SelectVoice('Microsoft Tolga')
    $speaker.SetOutputToWaveFile((Join-Path $output 'speech.wav'))
    $speaker.Speak('Merhaba arkadaşlar. Bugün harika bir futbol maçı izliyoruz. Oyuncu topu aldı ve kaleye doğru ilerliyor. Çok güzel bir gol oldu. Taraftarlar büyük bir sevinç yaşıyor.')
} finally { $speaker.Dispose() }
& ffmpeg -hide_banner -loglevel error -y -f lavfi -i 'color=c=0x154c35:s=640x360:r=25' -i (Join-Path $output 'speech.wav') -map 0:v:0 -map 1:a:0 -c:v libx264 -c:a aac -shortest (Join-Path $output 'sample-tr.mp4')
if ($LASTEXITCODE -ne 0) { throw 'FFmpeg sample generation failed' }
