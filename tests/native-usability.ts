import {handleEditorShortcut,editAtPlayhead} from '/src/editor/shortcuts';
import {legacySequence} from '/src/editor/sequence';
window.installShortcuts=()=>{window.shortcutState={playing:false,sequence:legacySequence('source.mp4',20),edits:0};const listener=e=>handleEditorShortcut(e,false,()=>{window.shortcutState.playing=!window.shortcutState.playing;},key=>{window.shortcutState.sequence=editAtPlayhead(window.shortcutState.sequence,6,key);window.shortcutState.edits++;});window.addEventListener('keydown',listener);return true;};
