import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Studio ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-[#0d0f13] text-[#f1f3f7] p-6 text-center">
          <h2 className="text-base font-semibold">3D Studio recovered from an error</h2>
          <p className="text-xs text-[#9aa4b5] max-w-md break-words">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="px-4 py-2 rounded-md bg-[#e11d48] text-white text-xs font-semibold hover:bg-[#f43f5e] cursor-pointer"
          >
            Reload Studio
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
