import { Component, ReactNode, useState } from 'react';
import { rawSave } from '../profiles/store';

/** Save text to a file on this device. */
export function downloadText(text: string, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
}

const stamp = () => new Date().toISOString().slice(0, 10);

/**
 * Shown when the save can't be opened and there is no good copy to fall back
 * on. Nothing is written until the player picks, so the damaged save stays put.
 */
export function DamagedSave({ raw, onFresh }: { raw: string; onFresh: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <div className="card-panel grid" role="alert" style={{ maxWidth: 560, margin: '40px auto', gap: 14 }}>
      <h1>Your saved progress didn't open</h1>
      <p className="muted">The file on this device is damaged. It hasn't been changed or deleted. Download a copy first, because it may still be repairable. If you have a backup, start fresh and restore it from Parent view.</p>
      <div className="row">
        <button className="btn primary" onClick={() => downloadText(raw, `poker-trainer-damaged-${stamp()}.json`)}>Download the damaged save</button>
        {sure
          ? <button className="btn danger" onClick={onFresh}>Yes, start with no players</button>
          : <button className="btn" onClick={() => setSure(true)}>Start fresh</button>}
      </div>
    </div>
  );
}

/** Catches a crash while drawing any screen, so the player sees a way out instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    const raw = rawSave();
    return (
      <div className="app">
        <div className="card-panel grid" role="alert" style={{ maxWidth: 560, margin: '40px auto', gap: 14 }}>
          <h1>Something went wrong</h1>
          <p className="muted">Your progress is still saved on this device. Reload to carry on. If this keeps happening, download a backup.</p>
          <div className="row">
            <button className="btn primary" onClick={() => location.reload()}>Reload</button>
            {raw && <button className="btn" onClick={() => downloadText(raw, `poker-trainer-backup-${stamp()}.json`)}>Download backup</button>}
          </div>
        </div>
      </div>
    );
  }
}
