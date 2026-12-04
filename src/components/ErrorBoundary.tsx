import { Component, type ReactNode } from 'react';
import { downloadBackup } from '../lib/backup';

/**
 * If a screen throws, show a calm recovery card instead of a blank app.
 * Data is never touched here: it is already saved, and the backup button
 * lets you take a copy before anything else.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.warn('FORM screen error:', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="screen">
        <div className="card stack" role="alert">
          <div className="eyebrow">Something went wrong</div>
          <h2>This screen couldn't load</h2>
          <p className="small muted">Your data is safe — everything you've logged is already saved on this phone. Try another tab, or reload FORM.</p>
          <button className="btn primary" onClick={() => location.reload()}>Reload FORM</button>
          <button className="btn secondary" onClick={() => downloadBackup(false).catch(() => {})}>Export a backup</button>
          <p className="tiny muted">Details: {this.state.error.message}</p>
        </div>
      </div>
    );
  }
}
