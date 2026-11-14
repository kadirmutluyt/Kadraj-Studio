$ErrorActionPreference = 'Stop'
$output = Join-Path (Split-Path -Parent $PSScriptRoot) 'test-output/alignment'
New-Item -ItemType Directory -Force $output | Out-Null
Add-Type -AssemblyName System.Speech
$phrases = @(
    'Arda Güler topu aldı ve kaleye doğru ilerliyor.',
    'İlkay Gündoğan çok güzel bir pas verdi.',
    'Fenerbahçe ve Beşiktaş taraftarları büyük bir heyecan yaşıyor.'
)
for ($i = 0; $i -lt $phrases.Count; $i++) {
    $speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
    try {
        $speaker.SelectVoice('Microsoft Tolga')
        $speaker.SetOutputToWaveFile((Join-Path $output "phrase-$i.wav"))
        $speaker.Speak($phrases[$i])
    } finally { $speaker.Dispose() }
}
$phrases | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $output 'phrases.json')
($phrases -join ' ') | Set-Content -Encoding utf8 (Join-Path $output 'script.txt')
