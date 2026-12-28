import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './material3.css';

const CHUNK_RELOAD_KEY = 'tocdo_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

function isChunkLoadError(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk \S+ failed|ChunkLoadError/i.test(
    msg,
  );
}

function tryAutoReloadForChunkError(): boolean {
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    if (Date.now() - last < CHUNK_RELOAD_COOLDOWN_MS) return false;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

window.addEventListener('vite:preloadError', (event) => {
  if (tryAutoReloadForChunkError()) {
    event.preventDefault();
  }
});

interface ErrorBoundaryState {
  hasError: boolean;
  reloading: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, reloading: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const chunkErr = isChunkLoadError(error);
    return {
      hasError: true,
      reloading: chunkErr,
      message: error?.message || 'Lỗi hiển thị không xác định.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (isChunkLoadError(error) && tryAutoReloadForChunkError()) {
      return;
    }
    if (this.state.reloading) {
      this.setState({ reloading: false });
    }
    console.error('[AppErrorBoundary]', error, info);
  }

  render() {
    if (this.state.hasError) {
      if (this.state.reloading) {
        return (
          <div
            style={{
              minHeight: '100vh',
              background: '#170e0d',
              color: '#faf5eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '24px',
              fontFamily: 'system-ui, sans-serif',
            }}
          >
            <div
              style={{
                maxWidth: '400px',
                width: '100%',
                background: '#2a1917',
                border: '1px solid rgba(229, 180, 75, 0.45)',
                borderRadius: '16px',
                padding: '24px',
                textAlign: 'center',
              }}
            >
              <h1 style={{ fontSize: '18px', fontWeight: 800, margin: '0 0 8px', color: '#f5c451' }}>
                Đang cập nhật phiên bản mới...
              </h1>
              <p style={{ fontSize: '13px', lineHeight: 1.5, margin: 0, color: '#e5dcd0' }}>
                Trang sẽ tự tải lại để đồng bộ dữ liệu trận đấu.
              </p>
            </div>
          </div>
        );
      }

      return (
        <div
          style={{
            minHeight: '100vh',
            background: '#170e0d',
            color: '#faf5eb',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            fontFamily: 'system-ui, sans-serif',
          }}
        >
          <div
            style={{
              maxWidth: '460px',
              width: '100%',
              background: '#2a1917',
              border: '1px solid rgba(229, 180, 75, 0.45)',
              borderRadius: '16px',
              padding: '24px',
              textAlign: 'center',
            }}
          >
            <h1 style={{ fontSize: '20px', fontWeight: 800, margin: '0 0 10px', color: '#f5c451' }}>
              Đã xảy ra lỗi hiển thị
            </h1>
            <p style={{ fontSize: '14px', lineHeight: 1.5, margin: '0 0 18px', color: '#e5dcd0' }}>
              Ứng dụng gặp sự cố tạm thời ({this.state.message}). Bạn hãy tải lại trang để tiếp tục.
            </p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{
                  padding: '10px 18px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#d92b3a',
                  color: '#fff',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Tải lại trang
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.removeItem('tocdo_profile_v1');
                  } catch {
                    // ignore
                  }
                  window.location.reload();
                }}
                style={{
                  padding: '10px 18px',
                  borderRadius: '10px',
                  border: '1px solid rgba(245, 196, 81, 0.45)',
                  background: 'transparent',
                  color: '#f5c451',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Đặt lại phiên
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
