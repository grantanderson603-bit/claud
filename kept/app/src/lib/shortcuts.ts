/**
 * The full keyboard-shortcut table (Mac and Windows; web variants where a
 * browser reserves the desktop key). The same table drives matching and the
 * Cmd+/ reference panel.
 */

export type ShortcutAction =
  | 'newNote' | 'pasteNote' | 'voiceNote' | 'search' | 'chat' | 'headsUp' | 'shortcuts' | 'organize' | 'autoOrganize' | 'trash'
  | 'back' | 'forward' | 'home' | 'collections' | 'settings' | 'closeTab' | 'tabN' | 'pinnedN' | 'escape' | 'splitPane'
  | 'openInSplit' | 'moveToOtherPane' | 'toggleRight' | 'toggleSidebar' | 'focused'
  | 'listUp' | 'listDown' | 'listSelect' | 'listExtend' | 'listOpen' | 'listPreview' | 'listShiftClick' | 'listChat'
  | 'insertMenu' | 'mentionNote' | 'mentionCollection' | 'cleanUp' | 'toggleVoicePanel' | 'acceptChanges' | 'cleanUpOrganize'
  | 'copyLink' | 'pin' | 'find' | 'findNext' | 'findPrev' | 'bold' | 'italic' | 'strike' | 'link' | 'pasteLink';

export interface ShortcutDef {
  action: ShortcutAction;
  label: string;
  section: 'Essentials' | 'Navigation' | 'Notes list' | 'Editing' | 'With text selected';
  mac: string[];
  /** Mac web variant, when the browser reserves the desktop key. */
  macWeb?: string[];
  win: string[];
  winWeb?: string[];
  /** Display-only rows (handled by the editor, the paste event or the list itself). */
  displayOnly?: boolean;
  /** Phase in which the action works, if not P1. */
  phase?: 'P2';
}

const digits = (prefix: string) => Array.from({ length: 9 }, (_, i) => `${prefix}${i + 1}`);

export const SHORTCUTS: ShortcutDef[] = [
  // Essentials
  { action: 'newNote', label: 'New note', section: 'Essentials', mac: ['Cmd+N'], macWeb: ['Control+N'], win: ['Ctrl+N'], winWeb: ['Alt+N'] },
  { action: 'pasteNote', label: 'New note via paste', section: 'Essentials', mac: ['Cmd+V'], win: ['Ctrl+V'], displayOnly: true },
  { action: 'voiceNote', label: 'New voice note', section: 'Essentials', mac: ['Cmd+Shift+N'], macWeb: ['Control+Shift+N'], win: ['Ctrl+Shift+N'], winWeb: ['Alt+Shift+N'], phase: 'P2' },
  { action: 'search', label: 'Search', section: 'Essentials', mac: ['Cmd+K'], win: ['Ctrl+K'] },
  { action: 'chat', label: 'Open Chat', section: 'Essentials', mac: ['Cmd+J'], win: ['Ctrl+J'], phase: 'P2' },
  { action: 'headsUp', label: 'Show Heads Up', section: 'Essentials', mac: ['Cmd+Shift+K'], win: ['Ctrl+Shift+K'], phase: 'P2' },
  { action: 'shortcuts', label: 'See keyboard shortcuts', section: 'Essentials', mac: ['Cmd+/'], win: ['Ctrl+/'] },
  { action: 'organize', label: 'Organize note', section: 'Essentials', mac: ['Cmd+O'], win: ['Ctrl+O'] },
  { action: 'autoOrganize', label: 'Auto Organize note', section: 'Essentials', mac: ['Cmd+Shift+O'], macWeb: ['Control+Shift+O'], win: ['Ctrl+Shift+O'], winWeb: ['Alt+O'], phase: 'P2' },
  { action: 'trash', label: 'Move note to trash', section: 'Essentials', mac: ['Cmd+Shift+Backspace'], win: ['Ctrl+Shift+Backspace'] },
  // Navigation
  { action: 'back', label: 'Go back', section: 'Navigation', mac: ['Cmd+['], win: ['Alt+ArrowLeft'] },
  { action: 'forward', label: 'Go forward', section: 'Navigation', mac: ['Cmd+]'], win: ['Alt+ArrowRight'] },
  { action: 'home', label: 'Go to Home', section: 'Navigation', mac: ['Cmd+Shift+H'], win: ['Ctrl+Shift+H'] },
  { action: 'collections', label: 'Go to Collections', section: 'Navigation', mac: ['Cmd+Shift+C'], win: ['Ctrl+Shift+C'] },
  { action: 'settings', label: 'Go to Settings', section: 'Navigation', mac: ['Cmd+,'], win: ['Ctrl+,'] },
  { action: 'closeTab', label: 'Close tab', section: 'Navigation', mac: ['Cmd+W'], macWeb: ['Control+W'], win: ['Ctrl+W'], winWeb: ['Alt+W'] },
  { action: 'tabN', label: 'Go to tab 1–9', section: 'Navigation', mac: digits('Cmd+'), macWeb: digits('Control+'), win: digits('Ctrl+') },
  { action: 'pinnedN', label: 'Go to pinned item 1–9', section: 'Navigation', mac: digits('Cmd+Control+'), win: digits('Ctrl+Shift+') },
  { action: 'escape', label: 'Back or cancel', section: 'Navigation', mac: ['Escape'], win: ['Escape'], displayOnly: true },
  { action: 'splitPane', label: 'Create or switch split pane', section: 'Navigation', mac: ['Cmd+.'], win: ['Ctrl+.'] },
  { action: 'openInSplit', label: 'Open note in split view', section: 'Navigation', mac: ['Cmd+Enter'], win: ['Ctrl+Enter'], displayOnly: true },
  { action: 'moveToOtherPane', label: 'Move note to other split pane', section: 'Navigation', mac: ['Cmd+Option+T'], win: ['Ctrl+Alt+T'] },
  { action: 'toggleRight', label: 'Toggle right panel', section: 'Navigation', mac: ['Cmd+\\'], win: ['Ctrl+\\'] },
  { action: 'toggleSidebar', label: 'Toggle left sidebar', section: 'Navigation', mac: ['Cmd+Shift+\\'], win: ['Ctrl+Alt+-'] },
  { action: 'focused', label: 'Toggle focused view', section: 'Navigation', mac: ['Cmd+Control+\\'], win: ['Ctrl+Alt+\\'] },
  // Notes list
  { action: 'listUp', label: 'Move up', section: 'Notes list', mac: ['ArrowUp', 'K'], win: ['ArrowUp', 'K'], displayOnly: true },
  { action: 'listDown', label: 'Move down', section: 'Notes list', mac: ['ArrowDown', 'J'], win: ['ArrowDown', 'J'], displayOnly: true },
  { action: 'listSelect', label: 'Select note', section: 'Notes list', mac: ['X'], win: ['X'], displayOnly: true },
  { action: 'listExtend', label: 'Extend selection', section: 'Notes list', mac: ['Shift+X'], win: ['Shift+X'], displayOnly: true },
  { action: 'listOpen', label: 'Open highlighted note', section: 'Notes list', mac: ['Enter'], win: ['Enter'], displayOnly: true },
  { action: 'listPreview', label: 'Preview note', section: 'Notes list', mac: ['Space'], win: ['Space'], displayOnly: true },
  { action: 'listShiftClick', label: 'Select multiple notes', section: 'Notes list', mac: ['Shift+Click'], win: ['Shift+Click'], displayOnly: true },
  { action: 'openInSplit', label: 'Open note in split view', section: 'Notes list', mac: ['Cmd+Enter'], win: ['Ctrl+Enter'], displayOnly: true },
  { action: 'organize', label: 'Organize selected notes', section: 'Notes list', mac: ['Cmd+O'], win: ['Ctrl+O'], displayOnly: true },
  { action: 'autoOrganize', label: 'Auto-organize selected notes', section: 'Notes list', mac: ['Cmd+Shift+O'], macWeb: ['Control+Shift+O'], win: ['Ctrl+Shift+O'], winWeb: ['Alt+O'], displayOnly: true, phase: 'P2' },
  { action: 'listChat', label: 'Start a chat with selected notes', section: 'Notes list', mac: ['Cmd+J'], win: ['Ctrl+J'], displayOnly: true, phase: 'P2' },
  { action: 'trash', label: 'Trash selected notes', section: 'Notes list', mac: ['Cmd+Shift+Backspace'], win: ['Ctrl+Shift+Backspace'], displayOnly: true },
  // Editing
  { action: 'insertMenu', label: 'Open insert menu', section: 'Editing', mac: ['/'], win: ['/'], displayOnly: true },
  { action: 'mentionNote', label: 'Mention a note', section: 'Editing', mac: ['@'], win: ['@'], displayOnly: true },
  { action: 'mentionCollection', label: 'Mention a collection', section: 'Editing', mac: ['#'], win: ['#'], displayOnly: true },
  { action: 'trash', label: 'Trash note', section: 'Editing', mac: ['Cmd+Shift+Backspace'], win: ['Ctrl+Shift+Backspace'], displayOnly: true },
  { action: 'organize', label: 'Organize note into collection', section: 'Editing', mac: ['Cmd+O'], win: ['Ctrl+O'], displayOnly: true },
  { action: 'autoOrganize', label: 'Auto-organize note', section: 'Editing', mac: ['Cmd+Shift+O'], macWeb: ['Control+Shift+O'], win: ['Ctrl+Shift+O'], winWeb: ['Alt+O'], displayOnly: true, phase: 'P2' },
  { action: 'cleanUp', label: 'Clean up', section: 'Editing', mac: ['Cmd+Shift+U'], win: ['Ctrl+Shift+U'], phase: 'P2' },
  { action: 'toggleVoicePanel', label: 'Toggle Voice / Clean up panel', section: 'Editing', mac: ['Cmd+Shift+E'], macWeb: ['Control+Shift+E'], win: ['Ctrl+Shift+E'], winWeb: ['Ctrl+Alt+E'], phase: 'P2' },
  { action: 'acceptChanges', label: 'Accept Voice / Clean up changes', section: 'Editing', mac: ['Cmd+Shift+Y'], macWeb: ['Control+Shift+Y'], win: ['Ctrl+Shift+Y'], winWeb: ['Ctrl+Alt+Y'], phase: 'P2' },
  { action: 'cleanUpOrganize', label: 'Clean up and Auto Organize', section: 'Editing', mac: ['Cmd+Shift+M'], win: ['Ctrl+Shift+M'], phase: 'P2' },
  { action: 'copyLink', label: 'Copy note link', section: 'Editing', mac: ['Cmd+L'], macWeb: ['Control+L'], win: ['Ctrl+L'], winWeb: ['Ctrl+Alt+L'] },
  { action: 'pin', label: 'Pin note', section: 'Editing', mac: ['Cmd+Shift+P'], win: ['Ctrl+Shift+P'] },
  { action: 'find', label: 'Find in current note', section: 'Editing', mac: ['Cmd+F'], win: ['Ctrl+F'] },
  { action: 'findNext', label: 'Find next', section: 'Editing', mac: ['Cmd+G'], win: ['Ctrl+G'] },
  { action: 'findPrev', label: 'Find previous', section: 'Editing', mac: ['Cmd+E'], win: ['Ctrl+E'] },
  { action: 'moveToOtherPane', label: 'Move note to split view', section: 'Editing', mac: ['Cmd+Option+T'], win: ['Ctrl+Alt+T'], displayOnly: true },
  // With text selected
  { action: 'bold', label: 'Bold', section: 'With text selected', mac: ['Cmd+B'], win: ['Ctrl+B'], displayOnly: true },
  { action: 'italic', label: 'Italic', section: 'With text selected', mac: ['Cmd+I'], win: ['Ctrl+I'], displayOnly: true },
  { action: 'strike', label: 'Strikethrough', section: 'With text selected', mac: ['Cmd+Shift+X'], win: ['Ctrl+Shift+X'], displayOnly: true },
  { action: 'link', label: 'Create link', section: 'With text selected', mac: ['Cmd+K'], win: ['Ctrl+K'], displayOnly: true },
  { action: 'pasteLink', label: 'Paste link onto selected text', section: 'With text selected', mac: ['Cmd+V'], win: ['Ctrl+V'], displayOnly: true },
];

export type Platform = 'mac' | 'win';

export function detectPlatform(): Platform {
  if (typeof navigator === 'undefined') return 'mac';
  const p = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? '';
  return /mac|iphone|ipad|ipod/i.test(p) ? 'mac' : 'win';
}

interface Combo {
  meta: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
}

/** "Cmd+Shift+P" → combo, mapping names to modifier keys for the platform. */
export function parseCombo(s: string, platform: Platform): Combo {
  const parts = s.split('+');
  // A trailing "+" key (none in the table) would split oddly; keys here never contain "+".
  const key = parts.pop() ?? '';
  const c: Combo = { meta: false, ctrl: false, alt: false, shift: false, key };
  for (const p of parts) {
    if (p === 'Cmd') c.meta = true;
    else if (p === 'Control') c.ctrl = true;
    else if (p === 'Ctrl') {
      if (platform === 'mac') c.ctrl = true;
      else c.ctrl = true;
    } else if (p === 'Option' || p === 'Alt') c.alt = true;
    else if (p === 'Shift') c.shift = true;
  }
  return c;
}

const CODE_FOR: Record<string, string> = {
  '[': 'BracketLeft', ']': 'BracketRight', '\\': 'Backslash', '/': 'Slash', '.': 'Period', ',': 'Comma', '-': 'Minus',
};

function keyMatches(key: string, e: KeyboardEvent): boolean {
  if (/^[A-Z]$/.test(key)) return e.code === `Key${key}` || e.key.toUpperCase() === key;
  if (/^[0-9]$/.test(key)) return e.code === `Digit${key}` || e.code === `Numpad${key}` || e.key === key;
  if (CODE_FOR[key]) return e.code === CODE_FOR[key] || e.key === key;
  return e.key === key;
}

export function comboMatches(combo: Combo, e: KeyboardEvent): boolean {
  return (
    e.metaKey === combo.meta &&
    e.ctrlKey === combo.ctrl &&
    e.altKey === combo.alt &&
    e.shiftKey === combo.shift &&
    keyMatches(combo.key, e)
  );
}

export interface Match {
  action: ShortcutAction;
  /** 1–9 for tabN / pinnedN. */
  n?: number;
}

/** Match a key event against the executable rows (desktop and web variants both count). */
export function matchShortcut(e: KeyboardEvent, platform: Platform = detectPlatform()): Match | null {
  for (const def of SHORTCUTS) {
    if (def.displayOnly) continue;
    const combos = platform === 'mac' ? [...def.mac, ...(def.macWeb ?? [])] : [...def.win, ...(def.winWeb ?? [])];
    for (const s of combos) {
      if (comboMatches(parseCombo(s, platform), e)) {
        if (def.action === 'tabN' || def.action === 'pinnedN') return { action: def.action, n: Number(s.slice(-1)) };
        return { action: def.action };
      }
    }
  }
  return null;
}

/** Display a combo with Mac symbols. */
export function prettyCombo(s: string, platform: Platform): string {
  if (platform === 'win') return s.replace('ArrowLeft', '←').replace('ArrowRight', '→').replace('ArrowUp', '↑').replace('ArrowDown', '↓');
  return s
    .replace('Cmd+', '⌘')
    .replace('Control+', '⌃')
    .replace('Ctrl+', '⌃')
    .replace('Option+', '⌥')
    .replace('Shift+', '⇧')
    .replace('Backspace', '⌫')
    .replace('Enter', '↩')
    .replace('ArrowUp', '↑')
    .replace('ArrowDown', '↓')
    .replace('ArrowLeft', '←')
    .replace('ArrowRight', '→');
}

/** The "Mod" key for this platform, for hints in the UI. */
export function modLabel(platform: Platform = detectPlatform()): string {
  return platform === 'mac' ? '⌘' : 'Ctrl+';
}

export function isEditableTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t.isContentEditable) return true;
  const tag = t.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}
