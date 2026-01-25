import React, { useState } from 'react';

export default function YouTubeCaptions() {
  const [url, setUrl] = useState('');
  const [captions, setCaptions] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (!url.trim()) {
      setError('Please enter a YouTube URL');
      return;
    }

    setLoading(true);
    setError('');
    setCaptions('');

    try {
      const response = await fetch('http://localhost:8000/get-captions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({ detail: 'Unknown error' }));
        throw new Error(data.detail || 'Failed to get captions');
      }

      const data = await response.json();
      setCaptions(data.captions);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 p-8">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-4xl font-bold text-white mb-8">YouTube Captions</h1>

        <div className="bg-gray-800 rounded-lg p-6 mb-6">
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && handleSubmit()}
            placeholder="Paste YouTube URL here..."
            className="w-full px-4 py-3 bg-gray-700 text-white rounded-lg outline-none focus:ring-2 focus:ring-blue-500 mb-4"
            disabled={loading}
          />

          <button
            onClick={handleSubmit}
            disabled={loading || !url.trim()}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 text-white py-3 rounded-lg flex items-center justify-center gap-2 transition"
          >
            {loading ? (
              <>
                <div className="w-5 h-5 border-t-2 border-white rounded-full animate-spin"></div>
                Getting Captions...
              </>
            ) : (
              <>Get Captions</>
            )}
          </button>
        </div>

        {error && (
          <div className="bg-red-900/50 border border-red-500 text-red-200 p-4 rounded-lg mb-6">
            {error}
          </div>
        )}

        {captions && (
          <div className="bg-gray-800 rounded-lg p-6">
            <h2 className="text-xl font-semibold text-white mb-4">Captions:</h2>
            <div className="bg-gray-900 p-4 rounded text-gray-300 whitespace-pre-wrap max-h-96 overflow-y-auto">
              {captions}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
