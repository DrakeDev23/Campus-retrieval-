import React from 'react';

/**
 * Last-resort guard against a blank white screen. React unmounts the whole tree when a
 * component throws during render; without a boundary somewhere above it, the user sees nothing
 * and no error reaches the console in production. This logs the error and renders a plain
 * recovery screen instead.
 */
export default class ErrorBoundary extends React.Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled error in the UI:', error, info?.componentStack);
  }

  handleReload = () => {
    this.setState({ error: null });
    window.location.assign('/');
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md bg-white border border-rose-200 rounded-2xl p-6 text-center">
          <h1 className="text-xl font-bold text-slate-900">Something went wrong</h1>
          <p className="mt-2 text-sm text-slate-600">
            This page hit an unexpected error. Try reloading; if it keeps happening, contact the campus lost-and-found office.
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="mt-4 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}
