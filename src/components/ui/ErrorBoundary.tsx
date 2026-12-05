import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error caught by ErrorBoundary:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '60px 24px', maxWidth: '640px', margin: '0 auto', textAlign: 'center' }}>
          <h1 className="title" style={{ fontSize: '3rem' }}>Something paused.</h1>
          <p className="sub" style={{ margin: '14px auto 24px' }}>
            An unexpected error occurred. Your study data is safely saved in the database.
          </p>
          <div className="grp pad" style={{ textAlign: 'left', marginBottom: '24px' }}>
            <span className="sm mute" style={{ wordBreak: 'break-word', color: 'var(--ac)' }}>
              {this.state.error?.message || 'Unknown application error'}
            </span>
          </div>
          <button
            className="btn"
            onClick={() => {
              this.setState({ hasError: false, error: null });
              window.location.reload();
            }}
          >
            Reload Planner
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
