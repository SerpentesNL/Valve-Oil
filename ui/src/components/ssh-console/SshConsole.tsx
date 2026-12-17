// The SSH console window's toolbar: copy, paste, and clear; the text size; full screen; and disconnect.
import { ClipboardPaste, Copy, Eraser, Maximize, Minus, Plus, Type, Unplug } from 'lucide-react'
import { t } from '../../i18n'
import { WindowButton } from '../system/floating-window'
import { copyWithToast } from './Surface'
import { FONT_MAX, FONT_MIN, clearTerminal, disconnect, pasteFromClipboard, setFontSize, useSession } from './session'

export function ConsoleToolbar({ onFullScreen }: { onFullScreen: () => void }) {
  const phase = useSession((s) => s.console.phase)
  const hasSelection = useSession((s) => s.hasSelection)
  const fontSize = useSession((s) => s.fontSize)
  const live = phase === 'attached'
  const signedIn = live || phase === 'locked'
  const divider = <span className="mx-0.5 w-px self-stretch bg-line" />
  return (
    <div className="ssh-window-tools">
      <WindowButton label={t('system.ssh.copy')} icon={<Copy size={14} />} onClick={() => void copyWithToast()} disabled={!live || !hasSelection} text />
      <WindowButton label={t('system.ssh.paste')} icon={<ClipboardPaste size={14} />} onClick={() => void pasteFromClipboard()} disabled={!live} text />
      <WindowButton label={t('system.ssh.clear')} icon={<Eraser size={14} />} onClick={clearTerminal} disabled={!live} text />
      {divider}
      <WindowButton label={t('system.ssh.smaller')} icon={<Minus size={14} />} onClick={() => setFontSize(fontSize - 1)} disabled={fontSize <= FONT_MIN} />
      <span className="flex items-center gap-1 text-[12.5px] font-semibold text-ink-2" title={t('system.ssh.text_size')}>
        <Type size={14} />
        <span className="num">{fontSize}</span>
      </span>
      <WindowButton label={t('system.ssh.larger')} icon={<Plus size={14} />} onClick={() => setFontSize(fontSize + 1)} disabled={fontSize >= FONT_MAX} />
      {divider}
      <WindowButton label={t('system.ssh.full_screen')} icon={<Maximize size={14} />} onClick={onFullScreen} />
      <span className="flex-1" />
      {signedIn && <WindowButton label={t('system.ssh.disconnect')} icon={<Unplug size={14} />} onClick={disconnect} danger text />}
    </div>
  )
}
