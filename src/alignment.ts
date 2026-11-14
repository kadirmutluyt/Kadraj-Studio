import type { Cue, Word } from './types.ts';

export interface AlignmentWord {
  index: number; text: string; start: number | null; end: number | null;
  probability: number | null; issues: string[];
}
export interface AlignmentIssue {
  code: string; message: string; wordIndex: number | null; severity: 'warning' | 'error';
}
export interface AlignmentResult {
  status: 'ok' | 'needs_review' | 'failed'; sourceText: string;
  alignedWords: AlignmentWord[]; words: Word[]; cues: Cue[];
  issues: AlignmentIssue[]; coverage: number; extraSpeech: Word[];
  summary: { total: number; timed: number; confirmed: number };
}

export function canExportAlignment(result: AlignmentResult | undefined, reviewed: boolean, text: string): boolean {
  if (!result) return true; // Existing automatic transcription flow.
  return result.status !== 'failed' && text === result.sourceText && (result.status === 'ok' || reviewed);
}

export function alignmentMessage(result: AlignmentResult): string {
  if (result.status === 'failed') {
    const reasons = [...new Set(result.issues.filter(i => i.severity === 'error').map(i => i.message))];
    return `Altyazı oluşturulamadı: ${reasons.join(' ') || 'Eşleştirme doğrulanamadı.'} (${result.summary.timed}/${result.summary.total} kelime zamanlandı.)`;
  }
  return result.status === 'needs_review'
    ? `${result.cues.length} altyazı bloğu oluşturuldu. Şüpheli eşleşmeleri rapordan dinleyip dışa aktarma onayı verin.`
    : `${result.cues.length} altyazı bloğu oluşturuldu.`;
}
