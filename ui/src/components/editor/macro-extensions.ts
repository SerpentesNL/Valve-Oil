// What the macro editor adds to the config editor's CodeMirror: completion of Klipper's commands with their help text,
// of printer.<object>.<field> in templates from the printer's live status, and a paste of a whole [gcode_macro]
// section taken as a macro rather than as text.

import { autocompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { EditorView, placeholder } from '@codemirror/view'
import type { Extension } from '@codemirror/state'

export type MacroCompletions = {
  /** Every command Klipper knows, upper case, with its help text. */
  commands: () => Record<string, string>
  /** The printer's status now, for printer.<object>.<field>. */
  status: () => Record<string, Record<string, unknown> | undefined>
  /** The parameters the macro reads, for params.<NAME>. */
  params: () => string[]
}

function paramCompletions(context: CompletionContext, data: MacroCompletions): CompletionResult | null {
  const word = context.matchBefore(/params\.[A-Za-z0-9_]*$/)
  if (!word) return null
  return { from: word.from + 'params.'.length, options: data.params().map((label) => ({ label, type: 'variable' })), validFor: /^[A-Za-z0-9_]*$/ }
}

function commandCompletions(context: CompletionContext, data: MacroCompletions): CompletionResult | null {
  const word = context.matchBefore(/^\s*[A-Za-z_][A-Za-z0-9_]*$/)
  if (!word || (word.from === word.to && !context.explicit)) return null
  const start = word.from + word.text.length - word.text.trimStart().length
  const options: Completion[] = Object.entries(data.commands()).map(([label, info]) => ({ label, info: info || undefined, type: /^[GM]\d/.test(label) ? 'keyword' : 'function' }))
  return { from: start, options, validFor: /^[A-Za-z0-9_]*$/ }
}

function statusCompletions(context: CompletionContext, data: MacroCompletions): CompletionResult | null {
  const field = context.matchBefore(/printer\.([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z0-9_]*)$/)
  const status = data.status()
  if (field) {
    const [, object, partial] = /printer\.([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z0-9_]*)$/.exec(field.text)!
    const value = status[object]
    if (!value) return null
    return { from: field.to - partial.length, options: Object.keys(value).map((label) => ({ label, type: 'property', detail: preview(value[label]) })), validFor: /^[A-Za-z0-9_]*$/ }
  }
  const object = context.matchBefore(/printer\.([A-Za-z0-9_]*)$/)
  if (!object) return null
  const partial = object.text.slice('printer.'.length)
  // Objects with a space in their name are read as printer["fan_generic cooling_fan"], which this doesn't write.
  const options = Object.keys(status).filter((name) => !name.includes(' ')).map((label) => ({ label, type: 'variable' }))
  return { from: object.to - partial.length, options, validFor: /^[A-Za-z0-9_]*$/ }
}

function preview(v: unknown): string | undefined {
  if (v == null || typeof v === 'object') return undefined
  const text = String(v)
  return text.length > 24 ? `${text.slice(0, 24)}…` : text
}

// The completion list in the app's colors, as the config editor's other panels are.
const completionTheme = EditorView.theme({
  '.cm-tooltip.cm-tooltip-autocomplete': { padding: '4px', minWidth: '220px' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-mono)', fontSize: '12.5px', maxHeight: '16em' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '3px 8px', borderRadius: '6px', color: 'var(--ink)' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--accent-tint)', color: 'var(--ink)' },
  '.cm-completionDetail': { color: 'var(--ink-3)', fontStyle: 'normal', marginLeft: '8px' },
  '.cm-completionMatchedText': { color: 'var(--accent-ink)', textDecoration: 'none', fontWeight: '700' },
  '.cm-tooltip.cm-completionInfo': { backgroundColor: 'var(--surface)', color: 'var(--ink-2)', padding: '8px 10px', maxWidth: '320px', fontFamily: 'var(--font-sans)', fontSize: '12.5px', borderRadius: '10px' },
  '.cm-placeholder': { color: 'var(--ink-3)', fontStyle: 'normal' },
})

/**
 * Completion, a placeholder for an empty macro, and `onPasteMacro` for a paste that holds a [gcode_macro] section: true
 * when it took the paste.
 */
export function macroExtensions(data: MacroCompletions, onPasteMacro: (text: string) => boolean, hint: string): Extension[] {
  return [
    autocompletion({ override: [(c) => paramCompletions(c, data) ?? statusCompletions(c, data) ?? commandCompletions(c, data)], icons: false }),
    completionTheme,
    placeholder(hint),
    EditorView.domEventHandlers({
      paste(event) {
        const text = event.clipboardData?.getData('text/plain') ?? ''
        if (!/^\s*\[gcode_macro\s/m.test(text) || !onPasteMacro(text)) return false
        event.preventDefault()
        return true
      },
    }),
  ]
}
