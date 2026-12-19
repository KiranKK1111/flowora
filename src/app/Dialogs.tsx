import { AlertCircle, CheckCircle2, Info, Minus, Plus } from 'lucide-react';
import { FONT_SIZE_MAX, FONT_SIZE_MIN, type NotesFont, type ThemeChoice } from '@/state/settings';
import { dismissToast, setOverlay, updateSettings, useStore } from '@/state/store';
import { Button, IconButton, Segmented, Switch } from '@/ui/controls';
import { Dialog } from '@/ui/Dialog';
import { SHORTCUTS } from './commands';

export function ConfirmDialog() {
  const request = useStore((s) => s.confirm);
  if (!request) return null;
  return (
    <Dialog
      open
      title={request.title}
      onClose={() => request.resolve('cancel')}
      width={430}
      className="confirm"
      footer={request.actions.map((action) => (
        <Button
          key={action.id}
          tone={action.tone ?? 'default'}
          data-action={action.id}
          data-autofocus={action.tone === 'primary' ? '' : undefined}
          onClick={() => request.resolve(action.id)}
        >
          {action.label}
        </Button>
      ))}
    >
      <p>{request.message}</p>
      {request.items && request.items.length > 0 && (
        <ul className="confirm-items">
          {request.items.slice(0, 8).map((item, i) => (
            <li key={i}>{item}</li>
          ))}
          {request.items.length > 8 && <li>and {request.items.length - 8} more</li>}
        </ul>
      )}
    </Dialog>
  );
}

function Stepper({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <IconButton className="fo-ib-sm" tip="Smaller" disabled={value <= FONT_SIZE_MIN} onClick={() => onChange(value - 1)}>
        <Minus size={14} />
      </IconButton>
      <span className="num">{value}px</span>
      <IconButton className="fo-ib-sm" tip="Larger" disabled={value >= FONT_SIZE_MAX} onClick={() => onChange(value + 1)}>
        <Plus size={14} />
      </IconButton>
    </div>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="set-row">
      <div>
        <div className="set-title">{title}</div>
        {hint && <div className="set-hint">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export function SettingsDialog() {
  const open = useStore((s) => s.overlay === 'settings');
  const s = useStore((state) => state.settings);
  return (
    <Dialog open={open} title="Settings" onClose={() => setOverlay(null)} width={520}>
      <h3 className="set-group">Appearance</h3>
      <Row title="Theme" hint="System follows your Windows setting.">
        <Segmented<ThemeChoice>
          label="Theme"
          value={s.theme}
          onChange={(theme) => updateSettings({ theme })}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </Row>
      <Row title="Line numbers" hint="Shown beside notes and code.">
        <Switch label="Line numbers" checked={s.lineNumbers} onChange={(lineNumbers) => updateSettings({ lineNumbers })} />
      </Row>
      <h3 className="set-group">Drafts</h3>
      <Row title="Keep unsaved work when FlowOra closes" hint="Unsaved notes and boards come back next time. Turn this off to be asked to save instead.">
        <Switch label="Keep unsaved work when FlowOra closes" checked={s.keepDrafts} onChange={(keepDrafts) => updateSettings({ keepDrafts })} />
      </Row>
      <h3 className="set-group">Notes</h3>
      <Row title="Typeface">
        <Segmented<NotesFont>
          label="Notes typeface"
          value={s.notesFont}
          onChange={(notesFont) => updateSettings({ notesFont })}
          options={[
            { value: 'sans', label: 'Sans' },
            { value: 'serif', label: 'Serif' },
            { value: 'mono', label: 'Mono' },
          ]}
        />
      </Row>
      <Row title="Text size">
        <Stepper label="Notes text size" value={s.notesFontSize} onChange={(notesFontSize) => updateSettings({ notesFontSize })} />
      </Row>
      <h3 className="set-group">Code</h3>
      <Row title="Text size">
        <Stepper label="Code text size" value={s.fontSize} onChange={(fontSize) => updateSettings({ fontSize })} />
      </Row>
      <Row title="Indent with">
        <Segmented
          label="Indent size"
          value={String(s.tabSize)}
          onChange={(v) => updateSettings({ tabSize: Number(v) })}
          options={[
            { value: '2', label: '2 spaces' },
            { value: '4', label: '4 spaces' },
            { value: '8', label: '8 spaces' },
          ]}
        />
      </Row>
      <Row title="Word wrap" hint="Wrap long lines instead of scrolling sideways.">
        <Switch label="Word wrap" checked={s.wordWrap} onChange={(wordWrap) => updateSettings({ wordWrap })} />
      </Row>
      <p className="set-about">FlowOra 1.0.0. Projects are saved as .prismnote files; notes and code stay in their own formats.</p>
    </Dialog>
  );
}

export function ShortcutsDialog() {
  const open = useStore((s) => s.overlay === 'shortcuts');
  const groups = ['Files', 'Workspace', 'Editing', 'Board'] as const;
  return (
    <Dialog open={open} title="Keyboard shortcuts" onClose={() => setOverlay(null)} width={720}>
      <div className="keys">
        {groups.map((group) => (
          <section key={group}>
            <h3 className="set-group">{group}</h3>
            {SHORTCUTS.filter((sc) => sc.group === group).map((sc) => (
              <div key={sc.keys + sc.label} className="keys-row">
                <span>{sc.label}</span>
                <kbd>{sc.keys}</kbd>
              </div>
            ))}
          </section>
        ))}
      </div>
    </Dialog>
  );
}

const TOAST_ICONS = { error: AlertCircle, success: CheckCircle2, info: Info };

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="fo-toasts" role="status" aria-live="polite">
      {toasts.map((toast) => {
        const Icon = TOAST_ICONS[toast.tone];
        return (
          <div key={toast.id} className="fo-toast" data-tone={toast.tone} onClick={() => dismissToast(toast.id)}>
            <Icon size={16} />
            <span>{toast.message}</span>
          </div>
        );
      })}
    </div>
  );
}
