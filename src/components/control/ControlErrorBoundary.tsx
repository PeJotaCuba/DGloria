import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ControlErrorBoundaryProps {
  sectionName: string;
  children: React.ReactNode;
}

interface ControlErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ControlErrorBoundary extends React.Component<
  ControlErrorBoundaryProps,
  ControlErrorBoundaryState
> {
  constructor(props: ControlErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ControlErrorBoundaryState {
    return {
      hasError: true,
      errorMessage:
        error?.message?.replace(/^Uncaught Error:\s*/i, '').trim() ||
        'No se pudieron cargar los datos en este momento.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-amber-500/30 bg-[#1A1A1A] p-6 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <h3 className="font-serif text-base font-bold text-[#FFFBF2]">
                No se pudo cargar {this.props.sectionName}
              </h3>
              <p className="text-xs text-[#E9E2D6]/75 leading-relaxed break-words">
                {this.state.errorMessage}
              </p>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E9E2D6]/20 bg-[#121212] hover:bg-[#242424] text-xs font-medium text-[#FFFBF2] transition-colors whitespace-nowrap"
              >
                <RefreshCw size={13} />
                <span>Reintentar</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
