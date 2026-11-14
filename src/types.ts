export interface Cue { id: string; start: number; end: number; text: string }
export interface Word { start: number; end: number; text: string }
export interface Media { path: string; preview: string; duration: number; width: number; height: number; fps: number; hasAudio: boolean }
export interface Preset { name: string; color: string; fontSize: number; backgroundOpacity: number; wordsPerBlock: 2 | 3; marginBottom: number; fit: 'pad' | 'crop' }
export const initialPreset: Preset = { name: 'Kadraj Yellow', color: '#FFD700', fontSize: 56, backgroundOpacity: .15, wordsPerBlock: 3, marginBottom: 300, fit: 'pad' };
