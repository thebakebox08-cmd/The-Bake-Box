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
        <div className="min-h-screen bg-[#EFE8DE] text-[#3D1F16] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#F9F6F1] rounded-[24px] border border-[#E2D7C8] p-7 text-center space-y-4">
            <h1 className="font-heading text-2xl font-extrabold tracking-tight text-[#3D1F16]">
              Something went wrong
            </h1>
            <p className="text-sm text-[#6B5E55] leading-relaxed break-words">{friendlyDetail}</p>
            <button
              type="button"
              onClick={this.handleReset}
              className="px-6 py-2.5 rounded-lg bg-[#6E4A3A] hover:bg-[#4A251B] text-[#F9F6F1] text-sm font-semibold transition-colors"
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
