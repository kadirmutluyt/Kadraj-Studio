import yellow from '../presets/kadraj-yellow.json';
export interface Cue { id: string; start: number; end: number; text: string }
export interface Word { start: number; end: number; text: string }
export interface Media { path: string; preview: string; duration: number; width: number; height: number; fps: number; hasAudio: boolean }
export interface Preset { name: string; color: string; fontSize: number; backgroundOpacity: number; wordsPerBlock: 2 | 3; marginBottom: number; fit: 'pad' | 'crop' }
export const initialPreset = yellow as Preset;
