import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onNavigate?: (route: string) => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(_error: Error): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Unhandled view error', error, info);
  }

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF3E8] text-[#FF6A00]">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-bold text-[#222222]">We could not open this product</h2>
        <p className="text-xs text-[#666666]">
          Something went wrong while rendering the details. The storefront is still available.
        </p>
        <button
          type="button"
          onClick={() => this.props.onNavigate?.('/products')}
          className="rounded-lg bg-[#FF6A00] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#FF8A00] cursor-pointer"
        >
          Back to Products
        </button>
      </div>
    );
  }
}
