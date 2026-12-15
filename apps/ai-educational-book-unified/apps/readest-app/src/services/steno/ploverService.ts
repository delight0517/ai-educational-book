import { invoke } from '@tauri-apps/api/core';

export interface StenoChordEntry {
  chord: string;
  translation: string;
  category?: string;
  notes?: string;
  exact?: boolean;
}

export interface StenoKeyMap {
  stenoKey: string;
  qwertyKey: string;
  finger: string;
  side: 'initial' | 'vowel' | 'final' | 'number';
  description: string;
}

export const STENO_KEYBOARD_LAYOUT: StenoKeyMap[] = [
  // Top Row
  { stenoKey: 'S-', qwertyKey: 'Q', finger: 'Left Pinky', side: 'initial', description: '초성 S' },
  { stenoKey: 'T-', qwertyKey: 'W', finger: 'Left Ring', side: 'initial', description: '초성 T' },
  { stenoKey: 'P-', qwertyKey: 'E', finger: 'Left Middle', side: 'initial', description: '초성 P' },
  { stenoKey: 'H-', qwertyKey: 'R', finger: 'Left Index', side: 'initial', description: '초성 H' },
  { stenoKey: '*', qwertyKey: 'T/Y', finger: 'Index / Thumbs', side: 'vowel', description: 'Asterisk / 언두(Undo)' },
  { stenoKey: '-F', qwertyKey: 'U', finger: 'Right Index', side: 'final', description: '종성 F' },
  { stenoKey: '-P', qwertyKey: 'I', finger: 'Right Middle', side: 'final', description: '종성 P' },
  { stenoKey: '-L', qwertyKey: 'O', finger: 'Right Ring', side: 'final', description: '종성 L' },
  { stenoKey: '-T', qwertyKey: 'P', finger: 'Right Pinky', side: 'final', description: '종성 T' },
  { stenoKey: '-D', qwertyKey: '[', finger: 'Right Pinky', side: 'final', description: '종성 D' },
  // Bottom Row
  { stenoKey: 'S-', qwertyKey: 'A', finger: 'Left Pinky', side: 'initial', description: '초성 S (하단)' },
  { stenoKey: 'K-', qwertyKey: 'S', finger: 'Left Ring', side: 'initial', description: '초성 K' },
  { stenoKey: 'W-', qwertyKey: 'D', finger: 'Left Middle', side: 'initial', description: '초성 W' },
  { stenoKey: 'R-', qwertyKey: 'F', finger: 'Left Index', side: 'initial', description: '초성 R' },
  { stenoKey: '*', qwertyKey: 'G/H', finger: 'Center Asterisk', side: 'vowel', description: '중앙 별표 (*)' },
  { stenoKey: '-R', qwertyKey: 'J', finger: 'Right Index', side: 'final', description: '종성 R' },
  { stenoKey: '-B', qwertyKey: 'K', finger: 'Right Middle', side: 'final', description: '종성 B' },
  { stenoKey: '-G', qwertyKey: 'L', finger: 'Right Ring', side: 'final', description: '종성 G' },
  { stenoKey: '-S', qwertyKey: ';', finger: 'Right Pinky', side: 'final', description: '종성 S' },
  { stenoKey: '-Z', qwertyKey: "'", finger: 'Right Pinky', side: 'final', description: '종성 Z' },
  // Thumbs (Vowels)
  { stenoKey: 'A', qwertyKey: 'C', finger: 'Left Thumb', side: 'vowel', description: '모음 A' },
  { stenoKey: 'O', qwertyKey: 'V', finger: 'Left Thumb', side: 'vowel', description: '모음 O' },
  { stenoKey: '-E', qwertyKey: 'N', finger: 'Right Thumb', side: 'vowel', description: '모음 E' },
  { stenoKey: '-U', qwertyKey: 'M', finger: 'Right Thumb', side: 'vowel', description: '모음 U' },
];

/**
 * High-frequency writing, educational book & command steno briefs (built-in offline lookup)
 */
export const CORE_STENO_DICTIONARY: StenoChordEntry[] = [
  // Essential Educational & Writing Briefs
  { chord: 'PWAOBG', translation: 'book', category: 'Education', notes: 'PWAOBG (책)' },
  { chord: 'PWAOBGS', translation: 'books', category: 'Education', notes: 'PWAOBGS (책들)' },
  { chord: 'WRAOEUT', translation: 'write', category: 'Writing', notes: 'WRAOEUT (쓰다/집필)' },
  { chord: 'WRAOEUR', translation: 'writer', category: 'Writing', notes: 'WRAOEUR (작가/필자)' },
  { chord: 'WRAOEUG', translation: 'writing', category: 'Writing', notes: 'WRAOEUG (글쓰기)' },
  { chord: 'ED/KAEUGS', translation: 'education', category: 'Education', notes: 'ED/KAEUGS (교육)' },
  { chord: 'ED/KAEUGS/AL', translation: 'educational', category: 'Education', notes: '교육적인' },
  { chord: 'R-D', translation: 'read', category: 'Reading', notes: 'R-D (읽다)' },
  { chord: 'R-R', translation: 'reader', category: 'Reading', notes: 'R-R (독자)' },
  { chord: 'R-G', translation: 'reading', category: 'Reading', notes: 'R-G (독서)' },
  { chord: 'KHRAPBS', translation: 'learn', category: 'Education', notes: 'KHRAPBS (배우다)' },
  { chord: 'STK-T', translation: 'student', category: 'Education', notes: 'STK-T (학생)' },
  { chord: 'TAOEP', translation: 'teach', category: 'Education', notes: 'TAOEP (가르치다)' },
  { chord: 'TAOEFRPB', translation: 'teacher', category: 'Education', notes: 'TAOEFRPB (선생님)' },
  { chord: 'KHAPT', translation: 'chapter', category: 'Structure', notes: 'KHAPT (장/챕터)' },
  { chord: 'SEBG/SHUPB', translation: 'section', category: 'Structure', notes: 'SEBG/SHUPB (섹션/절)' },
  { chord: 'TPH-T', translation: 'note', category: 'Writing', notes: 'TPH-T (메모/노트)' },
  { chord: 'AOEU/TKEA', translation: 'idea', category: 'Creative', notes: 'AOEU/TKEA (아이디어)' },
  { chord: 'THEUPBG', translation: 'think', category: 'Thinking', notes: 'THEUPBG (생각하다)' },
  { chord: 'THAUT', translation: 'thought', category: 'Thinking', notes: 'THAUT (생각)' },
  { chord: 'KRAET', translation: 'create', category: 'Creative', notes: 'KRAET (창작하다)' },
  { chord: 'SK-L', translation: 'school', category: 'Education', notes: 'SK-L (학교)' },
  { chord: 'KOPB/SEP', translation: 'concept', category: 'Thinking', notes: 'KOPB/SEP (개념)' },
  { chord: 'KWR-LS', translation: 'knowledge', category: 'Thinking', notes: 'KWR-LS (지식)' },
  { chord: 'WEUS/TKOPL', translation: 'wisdom', category: 'Thinking', notes: 'WEUS/TKOPL (지혜)' },

  // Top 50 English Common Words & Briefs
  { chord: '-T', translation: 'the', category: 'Common', notes: '-T (가장 빈번한 정관사)' },
  { chord: 'SKP', translation: 'and', category: 'Common', notes: 'SKP (그리고)' },
  { chord: 'TO', translation: 'to', category: 'Common', notes: 'TO (~로, ~에게)' },
  { chord: 'OF', translation: 'of', category: 'Common', notes: 'OF (~의)' },
  { chord: 'A', translation: 'a', category: 'Common', notes: 'A (부정관사)' },
  { chord: 'EU', translation: 'I', category: 'Common', notes: 'EU (나)' },
  { chord: 'TPH', translation: 'in', category: 'Common', notes: 'TPH (안에)' },
  { chord: 'THA', translation: 'that', category: 'Common', notes: 'THA (저것/접속사)' },
  { chord: 'EUS', translation: 'is', category: 'Common', notes: 'EUS (~이다)' },
  { chord: 'WA', translation: 'was', category: 'Common', notes: 'WA (~였다)' },
  { chord: 'HEU', translation: 'he', category: 'Common', notes: 'HEU (그)' },
  { chord: 'P-B', translation: 'for', category: 'Common', notes: 'P-B (~를 위하여)' },
  { chord: 'ET', translation: 'it', category: 'Common', notes: 'ET (그것)' },
  { chord: 'W-', translation: 'with', category: 'Common', notes: 'W- (~와 함께)' },
  { chord: 'AS', translation: 'as', category: 'Common', notes: 'AS (~처럼)' },
  { chord: 'HEUS', translation: 'his', category: 'Common', notes: 'HEUS (그의)' },
  { chord: 'OPB', translation: 'on', category: 'Common', notes: 'OPB (위에)' },
  { chord: 'PW-', translation: 'be', category: 'Common', notes: 'PW- (되다)' },
  { chord: 'AT', translation: 'at', category: 'Common', notes: 'AT (~에서)' },
  { chord: 'PWEU', translation: 'by', category: 'Common', notes: 'PWEU (~에 의해)' },
  { chord: 'THEU', translation: 'this', category: 'Common', notes: 'THEU (이것)' },
  { chord: 'HAD', translation: 'had', category: 'Common', notes: 'HAD (가졌다)' },
  { chord: 'TP-T', translation: 'not', category: 'Common', notes: 'TP-T (아니다)' },
  { chord: 'AR', translation: 'are', category: 'Common', notes: 'AR (~이다)' },
  { chord: 'PW-T', translation: 'but', category: 'Common', notes: 'PW-T (하지만)' },
  { chord: 'T-Z', translation: 'these', category: 'Common', notes: 'T-Z (이것들)' },
  { chord: 'W-B', translation: 'about', category: 'Common', notes: 'W-B (~에 대해)' },
  { chord: 'WHA', translation: 'what', category: 'Common', notes: 'WHA (무엇)' },
  { chord: 'WHEPB', translation: 'when', category: 'Common', notes: 'WHEPB (언제)' },
  { chord: 'WHR', translation: 'where', category: 'Common', notes: 'WHR (어디)' },
  { chord: 'WHO', translation: 'who', category: 'Common', notes: 'WHO (누구)' },
  { chord: 'WHAOU', translation: 'why', category: 'Common', notes: 'WHAOU (왜)' },
  { chord: 'HOU', translation: 'how', category: 'Common', notes: 'HOU (어떻게)' },
  { chord: 'K-U', translation: 'can', category: 'Common', notes: 'K-U (할 수 있다)' },
  { chord: 'KO', translation: 'could', category: 'Common', notes: 'KO (할 수 있었다)' },
  { chord: 'WO', translation: 'would', category: 'Common', notes: 'WO (~할 것이다)' },
  { chord: 'SHO', translation: 'should', category: 'Common', notes: 'SHO (~해야 한다)' },
  { chord: 'PWAU', translation: 'because', category: 'Common', notes: 'PWAU (왜냐하면)' },
  { chord: 'HOFR', translation: 'however', category: 'Common', notes: 'HOFR (하지만/그러나)' },
  { chord: 'TH-FR', translation: 'therefore', category: 'Common', notes: 'TH-FR (그러므로)' },

  // Punctuation & Formatting Commands
  { chord: 'TP-PL', translation: '.', category: 'Punctuation', notes: 'Period (마침표)' },
  { chord: 'KW-BG', translation: ',', category: 'Punctuation', notes: 'Comma (쉼표)' },
  { chord: 'H-F', translation: '?', category: 'Punctuation', notes: 'Question Mark (물음표)' },
  { chord: 'SKHR-APL', translation: '!', category: 'Punctuation', notes: 'Exclamation Point (느낌표)' },
  { chord: 'AE', translation: "'", category: 'Punctuation', notes: 'Apostrophe (따옴표)' },
  { chord: 'KW-GS', translation: '"', category: 'Punctuation', notes: 'Quote (큰따옴표)' },
  { chord: 'R-R', translation: '{#Return}', category: 'Command', notes: 'Enter / 줄바꿈' },
  { chord: '*', translation: '{#BackSpace}', category: 'Command', notes: 'Undo Word / 단어 삭제' },
  { chord: 'KPA', translation: '{#Caps}', category: 'Command', notes: 'Next Word Capitalized' },
  { chord: 'TK-LS', translation: '{#Space}', category: 'Command', notes: 'Explicit Space' },
];

/**
 * Check if Plover is currently running in background
 */
export async function checkPloverRunning(): Promise<boolean> {
  try {
    const isRunning = await invoke<boolean>('is_plover_running');
    return Boolean(isRunning);
  } catch {
    // Non-tauri or error fallback
    return false;
  }
}

/**
 * Launch Plover executable or shortcut
 */
export async function launchPloverApp(): Promise<boolean> {
  try {
    const success = await invoke<boolean>('launch_plover');
    return Boolean(success);
  } catch (err) {
    console.error('Failed to launch Plover via Tauri:', err);
    return false;
  }
}

/**
 * Lookup steno chords for a word from local Plover dictionary + memory cache
 */
export async function lookupStenoChords(
  query: string
): Promise<StenoChordEntry[]> {
  const cleanQ = query.trim().toLowerCase();
  if (!cleanQ) return [];

  // 1. Search in-memory curated dictionary first
  const memoryMatches = CORE_STENO_DICTIONARY.filter(
    (item) =>
      item.translation.toLowerCase() === cleanQ ||
      item.chord.toLowerCase() === cleanQ ||
      item.translation.toLowerCase().startsWith(cleanQ)
  );

  // 2. Query Tauri native Plover dictionary lookup if available
  try {
    const tauriMatches = await invoke<
      Array<{ chord: string; translation: string; exact?: boolean }>
    >('lookup_steno_chords', { query: cleanQ });

    if (Array.isArray(tauriMatches) && tauriMatches.length > 0) {
      const merged: StenoChordEntry[] = [...memoryMatches];
      for (const tm of tauriMatches) {
        if (!merged.some((m) => m.chord === tm.chord)) {
          merged.push({
            chord: tm.chord,
            translation: tm.translation,
            category: 'Plover Dict',
            exact: tm.exact,
          });
        }
      }
      return merged.slice(0, 20);
    }
  } catch {
    // Ignore fallback to memory
  }

  return memoryMatches.slice(0, 15);
}

/**
 * Retrieve Plover config status info
 */
export async function getPloverConfigInfo(): Promise<Record<string, unknown> | null> {
  try {
    return await invoke<Record<string, unknown>>('get_plover_config_info');
  } catch {
    return null;
  }
}
export interface ViaPresetSummary {
  displayName: string;
  fileName: string;
  keyboardName: string;
  vendorProductId: string;
  filePath: string;
  modifiedAt: number | null;
}

export async function getViaPresetFolder(): Promise<string | null> {
  return invoke<string | null>('get_via_preset_folder');
}

export async function chooseViaPresetFolder(): Promise<string | null> {
  return invoke<string | null>('choose_via_preset_folder');
}

export async function listViaPresets(): Promise<ViaPresetSummary[]> {
  return invoke<ViaPresetSummary[]>('list_via_presets');
}

export async function importViaPreset(displayName: string): Promise<ViaPresetSummary | null> {
  return invoke<ViaPresetSummary | null>('import_via_preset', { displayName });
}
