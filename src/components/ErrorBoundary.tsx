import React, { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Application ErrorBoundary caught error:', error, errorInfo);
  }

  handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      let friendlyDetail = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage) as {
          error?: string;
          operationType?: string;
          path?: string;
        };
        if (parsed?.error) {
          friendlyDetail = `${parsed.error}${parsed.path ? ` (${parsed.operationType ?? 'op'} on ${parsed.path})` : ''}`;
        }
      } catch {
        // Not structured JSON error
      }

      return (
        <div className="min-h-screen bg-vanilla text-espresso flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-cream rounded-[24px] border border-espresso/15 shadow-apple p-7 text-center space-y-4">
            <h1 className="font-display-tight text-2xl text-espresso">Something went wrong</h1>
            <p className="text-sm text-cocoa leading-relaxed break-words">{friendlyDetail}</p>
            <button
              type="button"
              onClick={this.handleReset}
              className="px-6 py-2.5 rounded-lg bg-cherry hover:bg-cherry-dark text-vanilla text-sm font-semibold transition-colors"
            >
              Return to Storefront
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
