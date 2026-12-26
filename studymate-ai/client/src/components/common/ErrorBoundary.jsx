import { Component } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Catches render errors in a page so one broken view never blanks the whole app. */
export class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('UI error:', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const chunkFailed = /Loading chunk|dynamically imported module|Failed to fetch/i.test(String(this.state.error?.message));
    return (
      <div role="alert" className="flex flex-col items-center justify-center gap-3 px-6 py-24 text-center">
        <span className="bg-destructive/10 text-destructive-foreground flex size-14 items-center justify-center rounded-2xl">
          <AlertTriangle className="size-6" />
        </span>
        <h2 className="font-display text-lg font-semibold">{chunkFailed ? 'A new version is available' : 'This page hit an unexpected error'}</h2>
        <p className="text-muted-foreground max-w-md text-sm">
          {chunkFailed ? 'Reload to get the latest version of StudyMate AI.' : 'Your data is safe. Try reloading the page; if it keeps happening, go back to the dashboard.'}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => window.location.reload()}>
            <RefreshCw /> Reload
          </Button>
          <Button onClick={() => (window.location.href = '/dashboard')}>Go to dashboard</Button>
        </div>
      </div>
    );
  }
}
