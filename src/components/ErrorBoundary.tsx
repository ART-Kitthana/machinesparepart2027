import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8F7FC] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E8E5F1] rounded-2xl p-8 text-center">
            <div className="w-12 h-12 rounded-xl bg-[#F7E4E9] text-[#943B52] flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-semibold text-[#333547] mb-2">
              เกิดข้อผิดพลาดในการเชื่อมต่อข้อมูล
            </h2>
            <p className="text-sm text-[#666980] mb-6 break-words">
              {this.state.message || 'กรุณาตรวจสอบสิทธิ์การใช้งานหรือลองใหม่อีกครั้ง'}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#333547] text-white text-sm font-medium hover:bg-[#464961] transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              โหลดหน้าใหม่
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
