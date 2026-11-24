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
  summary: { reliable?: number; estimated?: number; untimed?: number; total: number; timed: number; confirmed: number };
}

export function canExportAlignment(result: AlignmentResult | undefined, text: string): boolean {
  if (!result) return true; // Existing automatic transcription flow.
  return result.status !== 'failed' && text === result.sourceText;
}

export function cueWarnings(result: AlignmentResult | undefined, cue: Cue): AlignmentWord[] {
  if (!result || result.status === 'failed') return [];
  return result.alignedWords.filter(word => word.issues.length > 0 && word.start !== null && word.end !== null && word.start < cue.end && word.end > cue.start);
}

export function alignmentMessage(result: AlignmentResult): string {
  if (result.status === 'failed') {
    const reasons = [...new Set(result.issues.filter(i => i.severity === 'error').map(i => i.message))];
    return `Altyazı oluşturulamadı: ${reasons.join(' ') || 'Eşleştirme doğrulanamadı.'} (${result.summary.timed}/${result.summary.total} kelime zamanlandı.)`;
  }
  return result.status === 'needs_review'
    ? `${result.cues.length} altyazı bloğu oluşturuldu. Şüpheli eşleşmeler altyazıların yanında işaretlendi.`
    : `${result.cues.length} altyazı bloğu oluşturuldu.`;
}
